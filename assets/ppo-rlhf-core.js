(function (root) {
'use strict';
const GRID=4294967296, MAX_ROUNDS=20, MAX_THETA=16, SUCCESS=[[.25,.75],[.5,1]];
const DEFAULT={theta:[0,0,0],gamma:.8,eta:1,valueRate:.25,n:1,seed:5,epochs:4,epsilon:.2,beta:.1,bonus:0};
function number(raw,min,max,name,integer=false){
  if(typeof raw!=='number'&&typeof raw!=='string')throw Error(name+'需要数值');
  const str=String(raw).trim();
  if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(str))throw Error(name+'需要有限十进制数');
  const x=Number(str),mantissa=str.split(/e/i)[0];
  if(!Number.isFinite(x)||(x===0&&/[1-9]/.test(mantissa))||x<min||x>max||(integer&&!Number.isInteger(x)))throw Error(name+'超出范围或非零下溢');
  return x;
}
function validate(c){if(!c||!Array.isArray(c.theta)||c.theta.length!==3)throw Error('需要三个θ');return {theta:c.theta.map(x=>number(x,-6,6,'初始θ')),gamma:number(c.gamma,0,1,'γ'),eta:number(c.eta,0,5,'η'),valueRate:number(c.valueRate,0,1,'价值学习率'),n:number(c.n,1,32,'N',true),seed:number(c.seed,0,GRID-1,'seed',true),epochs:number(c.epochs,1,12,'epoch',true),epsilon:number(c.epsilon,.01,.5,'ε'),beta:number(c.beta,0,10,'β'),bonus:number(c.bonus,0,8,'代理bonus')};}
function softplus(x){return Math.max(x,0)+Math.log1p(Math.exp(-Math.abs(x)));}
function policy(theta){if(!Array.isArray(theta)||theta.length!==3||theta.some(x=>!Number.isFinite(x)||Math.abs(x)>MAX_THETA))throw Error('θ超过±16安全限');return theta.map(x=>({p:Math.exp(-softplus(-x)),log0:-softplus(x),log1:-softplus(-x)}));}
function ratioFromLogs(current,old){if(!Number.isFinite(old))throw Error('旧策略零支持：拒绝ratio，不加ε');if(current===-Infinity)return 0;if(!Number.isFinite(current))throw Error('当前logprob无效');const r=Math.exp(current-old);if(!Number.isFinite(r)||r===0)throw Error('ratio非有限或非零下溢');return r;}
function klProbability(p,q){number(p,0,1,'p');number(q,0,1,'q');if((p>0&&q===0)||(p<1&&q===1))return Infinity;return (p===0?0:p*Math.log(p/q))+(p===1?0:(1-p)*Math.log((1-p)/(1-q)));}
function kl(theta,ref){const p=policy(theta),q=policy(ref);return p.map((x,s)=>x.p*(x.log1-q[s].log1)+(1-x.p)*(x.log0-q[s].log0));}
function clipped(r,A,epsilon){number(r,0,1e16,'ratio');number(A,-1e6,1e6,'优势');number(epsilon,.01,.5,'ε');const cap=Math.max(1-epsilon,Math.min(1+epsilon,r)),flat=A===0||(A>0?r>=1+epsilon:r<=1-epsilon);return {term:Math.min(r*A,cap*A),cap,flat,dRatio:flat?0:A};}
function uniform(r){r.state=(Math.imul(1664525,r.state)+1013904223)>>>0;r.calls++;return r.state/GRID;}
function gridProbability(p){return Math.ceil(p*GRID)/GRID;}
function evaluate(theta,gamma,bonus){const p=policy(theta).map(x=>x.p),vL=1+2*p[1],vR=2+2*p[2],truth=(1-p[0])*(1+gamma*vL)+p[0]*gamma*vR,proxy=truth+gamma*p[0]*(1-p[2])*bonus;return {truth,proxy,p};}
function collect(theta,value,c,rng){const ps=policy(theta),rows=[],trajectories=[];for(let i=0;i<c.n;i++){
  const u0=uniform(rng),a0=u0<ps[0].p?1:0,s1=1+a0,u1=uniform(rng),a1=u1<ps[s1].p?1:0,coin=uniform(rng),r0=a0===0?1:0,r1=coin<SUCCESS[a0][a1]?4:0,proxy1=r1+(s1===2&&a1===0?c.bonus:0),G=[r0+c.gamma*proxy1,proxy1];
  const steps=[{s:0,a:a0,r:r0,proxy:r0,u:u0,coin:null},{s:s1,a:a1,r:r1,proxy:proxy1,u:u1,coin}];
  trajectories.push({i,truth:r0+c.gamma*r1,proxy:G[0]});steps.forEach((x,t)=>rows.push({...x,i,t,G:G[t],oldV:value[x.s],A:G[t]-value[x.s],oldLog:x.a?ps[x.s].log1:ps[x.s].log0,oldP:x.a?ps[x.s].p:1-ps[x.s].p,p1:ps[x.s].p,q1:gridProbability(ps[x.s].p)}));
}return {old:theta.slice(),oldValue:value.slice(),rows,trajectories};}
function objective(theta,value,roll,c,ref=[0,0,0]){const p=policy(theta),refKL=kl(theta,ref),oldKL=kl(roll.old,theta),g=[0,0,0],vg=[0,0,0],rows=[];let surrogate=0,K=0,oldK=0,valueLoss=0;
  for(const x of roll.rows){if(![x.G,x.A,x.oldV,x.oldLog].every(Number.isFinite))throw Error('冻结日志含非有限数值');const currentLog=x.a?p[x.s].log1:p[x.s].log0,r=ratioFromLogs(currentLog,x.oldLog),clip=clipped(r,x.A,c.epsilon),w=c.gamma**x.t/c.n,score=x.a-p[x.s].p,actor=w*clip.dRatio*r*score,penalty=w*c.beta*p[x.s].p*(1-p[x.s].p)*(theta[x.s]-ref[x.s]);g[x.s]+=actor-penalty;vg[x.s]+=(value[x.s]-x.G)/c.n;surrogate+=w*clip.term;K+=w*refKL[x.s];oldK+=w*oldKL[x.s];valueLoss+=(value[x.s]-x.G)**2/(2*c.n);rows.push({...x,currentLog,currentP:Math.exp(currentLog),ratio:r,cap:clip.cap,term:clip.term,flat:clip.flat,weight:w,actor,referenceGradient:-penalty,gradient:actor-penalty});}
  const total=surrogate-c.beta*K;if(![total,K,oldK,valueLoss,...g,...vg].every(Number.isFinite))throw Error('目标或梯度非有限');return {surrogate,K,oldK,valueLoss,total,gradient:g,valueGradient:vg,rows};
}
function create(c=DEFAULT){c=validate(c);return {config:c,theta:c.theta.slice(),value:[2.5,2,3],reference:[0,0,0],rng:{state:c.seed>>>0,calls:0},rounds:0,updates:0,epoch:0,stage:'ready',rollout:null,history:[],stopped:false,failure:null};}
function advance(input){const s=structuredClone(input);if(s.stopped)return s;const c=s.config;
  try{if(s.stage==='ready'||s.stage==='done'){if(s.rounds>=MAX_ROUNDS){s.stopped=true;return s;}s.rollout=collect(s.theta,s.value,c,s.rng);s.rounds++;s.epoch=0;s.stage='frozen';return s;}
    const before=objective(s.theta,s.value,s.rollout,c,s.reference),theta=s.theta.map((x,i)=>x+c.eta*before.gradient[i]),value=s.value.map((x,i)=>x-c.valueRate*before.valueGradient[i]);policy(theta);if(value.some(x=>!Number.isFinite(x)||Math.abs(x)>100))throw Error('价值候选超过±100安全限');
    const after=objective(theta,value,s.rollout,c,s.reference),metrics=evaluate(theta,c.gamma,c.bonus);s.theta=theta;s.value=value;s.epoch++;s.updates++;s.history.push({round:s.rounds,epoch:s.epoch,gradient:before.gradient,before:before.total,after:after.total,K:after.K,oldK:after.oldK,truth:metrics.truth,proxy:metrics.proxy,valueBefore:before.valueLoss,valueAfter:after.valueLoss,minRatio:Math.min(...after.rows.map(x=>x.ratio)),maxRatio:Math.max(...after.rows.map(x=>x.ratio))});
    if(s.epoch>=c.epochs){s.stage='done';if(s.rounds>=MAX_ROUNDS)s.stopped=true;}return s;
  }catch(e){s.stopped=true;s.failure='原子拒绝：'+e.message+'；策略与价值未提交，既有采样预算保留。';return s;}
}
function full(input){let s=input;if(s.stopped)return structuredClone(s);if(s.stage!=='frozen')s=advance(s);for(let k=0;k<12&&s.stage==='frozen'&&!s.stopped;k++)s=advance(s);return s;}
function contrast(input,epsilon,beta){if(!input.rollout)throw Error('先冻结一批rollout');const c={...input.config,epsilon:number(epsilon,.01,.5,'对照ε'),beta:number(beta,0,10,'对照β')};let s={...structuredClone(input),config:c,theta:input.rollout.old.slice(),value:input.rollout.oldValue.slice(),epoch:0,stage:'frozen',updates:0,history:[],stopped:false,failure:null};s=full(s);return {epsilon:c.epsilon,beta:c.beta,theta:s.theta,value:s.value,metrics:evaluate(s.theta,c.gamma,c.bonus),gradients:s.history.map(row=>row.gradient),last:s.history.at(-1)||null,failure:s.failure};}
function probe(raw){const old=number(raw.old,0,1,'旧动作概率'),current=number(raw.current,0,1,'新动作概率'),ref=number(raw.ref,0,1,'参考动作概率'),A=number(raw.A,-100,100,'优势'),epsilon=number(raw.epsilon,.01,.5,'ε');if(old===0)throw Error('旧动作零支持：ratio未定义，不以加ε修补');const r=current/old,K=klProbability(current,ref);if(!Number.isFinite(K))throw Error('参考策略缺支持：KL=∞');return {ratio:r,...clipped(r,A,epsilon),K};}
const api={GRID,MAX_ROUNDS,MAX_THETA,SUCCESS,DEFAULT,number,validate,policy,ratioFromLogs,klProbability,kl,clipped,uniform,gridProbability,evaluate,collect,objective,create,advance,full,contrast,probe};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.PPORLHF=api;
})(typeof globalThis==='undefined'?this:globalThis);
