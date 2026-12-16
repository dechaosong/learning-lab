/* Original teaching implementation; binary64, two coordinates, no framework dependency. */
(function(root){'use strict';
const METHODS=['sgd','momentum','nag','adagrad','rmsprop','adam','adamw','adam-l2'];
const DEFAULT={eta:.05,mu:.8,beta1:.9,beta2:.99,eps:1e-8,decay:.1,decaySecond:true,target:'valley',start:[-2,2]};
function finite(x,name){if(typeof x!=='number'||!Number.isFinite(x))throw Error(name+'必须为有限数');return x;}
function vec(a){if(!Array.isArray(a)||a.length!==2||!(0 in a)||!(1 in a))throw Error('需要二维向量');a.forEach(x=>finite(x,'向量'));return a;}
function config(raw={}){const c={...DEFAULT,...raw};for(const k of ['eta','mu','beta1','beta2','eps','decay'])finite(c[k],k);if(c.eta<=0||c.eta>2||c.mu<0||c.mu>=1||c.beta1<0||c.beta1>=1||c.beta2<0||c.beta2>=1||c.eps<=0||c.eps>1||c.decay<0||c.decay>2)throw Error('η∈(0,2]，β/μ∈[0,1)，ε∈(0,1]，λ∈[0,2]');if(!['circle','valley','double','noisy'].includes(c.target))throw Error('未知目标');vec(c.start);if(c.start.some(x=>Math.abs(x)>100))throw Error('教学初值绝对值不得超过100');return {...c,start:c.start.slice()};}
function initial(theta=[-2,2]){vec(theta);return {theta:theta.slice(),m:[0,0],v:[0,0],velocity:[0,0],t:0};}
function objective(theta,kind='valley',t=0){vec(theta);let [x,y]=theta;let loss,g;if(kind==='double'){loss=(x*x-1)**2/4+y*y/2;g=[x*(x*x-1),y];}else{const k=kind==='circle'?1:16;const z=kind==='noisy'?[.3,-.3,.1,-.1][t%4]:0;loss=.5*((x-1-z)**2+k*(y+1+z)**2);g=[x-1-z,k*(y+1+z)];}return {loss,g};}
function step(method,s,gradient,cfg={}){const c=config(cfg);if(!METHODS.includes(method))throw Error('未知方法');[s.theta,s.m,s.v,s.velocity].forEach(vec);if(!Number.isInteger(s.t)||s.t<0||s.v.some(x=>x<0))throw Error('非法状态');if(gradient===null)return {...s,theta:s.theta.slice(),m:s.m.slice(),v:s.v.slice(),velocity:s.velocity.slice(),skipped:true};
const before=s.theta.slice(),point=method==='nag'?before.map((x,j)=>x+c.mu*s.velocity[j]):before.slice();
if(method==='nag'&&typeof gradient!=='function')throw Error('NAG需要在前瞻点求导的函数，不能传固定梯度');
const dataG=vec(typeof gradient==='function'?gradient(point):gradient).slice(),g=dataG.map((x,j)=>x+(method==='adam-l2'&&(j===0||c.decaySecond)?c.decay*before[j]:0));
const t=s.t+1;let m=s.m.slice(),v=s.v.slice(),velocity=[0,0],mh=[0,0],vh=[0,0],den=[1,1],direction=g.slice();
if(method==='momentum'){m=g.map((x,j)=>c.mu*m[j]+x);direction=m.slice();}
if(method==='nag'){velocity=g.map((x,j)=>c.mu*s.velocity[j]-c.eta*x);direction=velocity.map(x=>-x/c.eta);}
if(method==='adagrad'){v=g.map((x,j)=>v[j]+x*x);den=v.map(x=>Math.sqrt(x)+c.eps);direction=g.map((x,j)=>x/den[j]);}
if(method==='rmsprop'){v=g.map((x,j)=>c.beta2*v[j]+(1-c.beta2)*x*x);den=v.map(x=>Math.sqrt(x)+c.eps);direction=g.map((x,j)=>x/den[j]);}
if(['adam','adamw','adam-l2'].includes(method)){m=g.map((x,j)=>c.beta1*m[j]+(1-c.beta1)*x);v=g.map((x,j)=>c.beta2*v[j]+(1-c.beta2)*x*x);mh=m.map(x=>x/(1-c.beta1**t));vh=v.map(x=>x/(1-c.beta2**t));den=vh.map(x=>Math.sqrt(x)+c.eps);direction=mh.map((x,j)=>x/den[j]);}
const theta=before.map((x,j)=>(method==='adamw'&&(j===0||c.decaySecond)?(1-c.eta*c.decay)*x:x)-c.eta*direction[j]);[theta,m,v,velocity,den,direction].forEach(vec);
return {theta,m,v,velocity,t,last:{before,point,dataG,g,mh,vh,den,direction,delta:theta.map((x,j)=>x-before[j])}};
}
function fullLoss(theta,kind){return kind==='noisy'?[0,1,2,3].reduce((sum,t)=>sum+objective(theta,kind,t).loss,0)/4:objective(theta,kind).loss;}
function trajectory(method,cfg={},count=40){const c=config(cfg);if(!Number.isInteger(count)||count<0||count>100)throw Error('步数0–100');let s=initial(c.start),history=[{...s,loss:fullLoss(s.theta,c.target)}],error='';for(let i=0;i<count;i++){try{const next=step(method,s,p=>objective(p,c.target,i).g,c);const loss=fullLoss(next.theta,c.target);if(!Number.isFinite(loss)||loss>1e12)throw Error('损失超过教学安全阈值10¹²');s=next;history.push({...s,loss});}catch(e){error='第'+(i+1)+'步失败：'+e.message;break;}}return {method,history,error};}
const api={METHODS,DEFAULT,config,initial,objective,fullLoss,step,trajectory};root.OptimizerCore=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
