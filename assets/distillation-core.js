(function(root){
'use strict';
function freeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}
const TEACHERS=freeze({good:{id:'h04-teacher-curved-v1',weights:[[0,-2,0],[Math.log(4),0,-1.2],[0,2,0]]},biased:{id:'h04-teacher-biased-v1',weights:[[3,.2,0],[0,0,0],[-2,0,0]]}});
const TRAIN=freeze([-2,-1.5,-1,-.5,0,.5,1,1.5,2].map((x,i)=>({id:'train-'+i,x,y:x<-.65?0:x>.65?2:1})));
const HOLDOUT=freeze([-1.75,-1.25,-.25,.25,1.25,1.75].map((x,i)=>({id:'holdout-'+i,x,y:x<-.65?0:x>.65?2:1})));
const DEFAULT=freeze({teacher:'good',coverage:'full',capacity:'linear',mode:'mixed',term:'kl',temperature:2,alpha:.7,rate:.15,unit:'nats'});
const MAX_STEPS=240,MAX_BATCH=20;
function scalar(raw,name='数值'){
 if(typeof raw!=='string'&&typeof raw!=='number')throw Error(name+'须为十进制数');
 const s=String(raw).trim();if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s))throw Error(name+'须为有限十进制数，不能留空');
 const n=Number(s);if(!Number.isFinite(n))throw Error(name+'须有限');
 if(n===0&&/[1-9]/.test(s.split(/e/i)[0]))throw Error(name+'非零输入下溢，不能当精确0');return n;
}
function bounded(raw,lo,hi,name){const n=scalar(raw,name);if(n<lo||n>hi)throw Error(name+'须在['+lo+','+hi+']');return n;}
function sum(xs){let s=0,c=0;for(const x of xs){const y=x-c,t=s+y;c=(t-s)-y;s=t;}return s;}
function factor(unit){if(unit==='nats')return 1;if(unit==='bits')return 1/Math.LN2;throw Error('单位须为nats或bits');}
function config(raw={}){
 const c={...DEFAULT,...raw};
 for(const [k,choices] of Object.entries({teacher:['good','biased'],coverage:['full','left'],capacity:['linear','quadratic'],mode:['hard','soft','mixed'],term:['kl','ce'],unit:['nats','bits']}))if(!choices.includes(c[k]))throw Error('无效配置 '+k);
 c.temperature=bounded(c.temperature,.25,8,'温度T');c.alpha=bounded(c.alpha,0,1,'α');c.rate=bounded(c.rate,1e-6,10,'学习率η');return freeze(c);
}
function softmax(raw,T=1){
 if(!Array.isArray(raw)||raw.length!==3)throw Error('logits形状须为[3]');
 const t=bounded(T,.25,8,'温度T'),z=raw.map((x,i)=>bounded(x,-1e6,1e6,'logit'+i)),u=z.map(x=>x/t),m=Math.max(...u),shift=u.map(x=>x-m);
 const maxCount=shift.filter(x=>x===0).length,tail=sum(shift.filter(x=>x<0).map(Math.exp)),normalizer=Math.log(maxCount)+Math.log1p(tail/maxCount);
 const logp=shift.map(x=>x-normalizer),p=logp.map(Math.exp);return freeze({z,T:t,p,logp,underflow:p.map(x=>x===0)});
}
function terms(pDist,qDist,unit='nats'){
 const f=factor(unit),h=sum(pDist.p.map((p,i)=>p===0?0:-p*pDist.logp[i]))*f,ce=sum(pDist.p.map((p,i)=>p===0?0:-p*qDist.logp[i]))*f,kl=sum(pDist.p.map((p,i)=>p===0?0:p*(pDist.logp[i]-qDist.logp[i])))*f;
 return freeze({h,ce,kl,residual:ce-h-kl,rounding:Math.abs(kl)<1e-12*f,underflow:pDist.underflow.some(Boolean)||qDist.underflow.some(Boolean)});
}
function point(teacherZ,studentZ,y,cfg=DEFAULT){
 const c=config(cfg);if(!Number.isInteger(y)||y<0||y>2)throw Error('y须为0/1/2');
 const p=softmax(teacherZ,c.temperature),q=softmax(studentZ,c.temperature),q1=softmax(studentZ),soft=terms(p,q,c.unit),scale=factor(c.unit),a=c.mode==='hard'?0:c.mode==='soft'?1:c.alpha;
 const hard=-q1.logp[y]*scale,softLoss=c.temperature*c.temperature*soft[c.term];
 const gradient=q.p.map((v,k)=>((1-a)*(q1.p[k]-(k===y?1:0))+a*c.temperature*(v-p.p[k]))*scale);
 return freeze({p,q,q1,soft,hard,softLoss,loss:(1-a)*hard+a*softLoss,gradient,alpha:a});
}
function features(x,capacity){const v=bounded(x,-2,2,'x');return capacity==='linear'?[1,v]:capacity==='quadratic'?[1,v,v*v]:(()=>{throw Error('无效学生容量');})();}
function logits(weights,phi){return weights.map(row=>sum(row.map((w,j)=>w*phi[j])));}
function teacherLogits(x,key='good'){if(!TEACHERS[key])throw Error('无效教师');return logits(TEACHERS[key].weights,[1,x,x*x]);}
function trainingData(c){return c.coverage==='left'?TRAIN.filter(r=>r.x<=-1):TRAIN;}
function weights(raw,capacity){const d=capacity==='linear'?2:3;if(raw===undefined)return Array.from({length:3},()=>Array(d).fill(0));if(!Array.isArray(raw)||raw.length!==3||raw.some(row=>!Array.isArray(row)||row.length!==d))throw Error('学生W形状须为[3,'+d+']');return raw.map(row=>row.map(x=>bounded(x,-1e4,1e4,'学生参数安全域')));}
function argmax(xs){let k=0;for(let i=1;i<xs.length;i++)if(xs[i]>xs[k])k=i;return k;}
function evaluate(W,c,rows){
 const details=rows.map(r=>{const z=logits(W,features(r.x,c.capacity)),t=teacherLogits(r.x,c.teacher),p1=softmax(t),q1=softmax(z),calc=point(t,z,r.y,c),kl1=terms(p1,q1,c.unit);return {...r,z,teacherZ:t,pred:argmax(z),teacherPred:argmax(t),p1:p1.p,q1:q1.p,calc,kl1:kl1.kl};});
 const mean=k=>sum(details.map(r=>k(r)))/rows.length;
 return freeze({n:rows.length,loss:mean(r=>r.calc.loss),hard:mean(r=>r.calc.hard),softCE:mean(r=>r.calc.soft.ce),softKL:mean(r=>r.calc.soft.kl),entropy:mean(r=>r.calc.soft.h),kl1:mean(r=>r.kl1),accuracy:mean(r=>r.pred===r.y?1:0),agreement:mean(r=>r.pred===r.teacherPred?1:0),teacherAccuracy:mean(r=>r.teacherPred===r.y?1:0),details});
}
function objective(W,cfg=DEFAULT){const c=config(cfg),w=weights(W,c.capacity),rows=trainingData(c),gradient=w.map(row=>row.map(()=>0));let loss=0;
 for(const r of rows){const phi=features(r.x,c.capacity),v=point(teacherLogits(r.x,c.teacher),logits(w,phi),r.y,c);loss+=v.loss/rows.length;for(let k=0;k<3;k++)for(let j=0;j<phi.length;j++)gradient[k][j]+=v.gradient[k]*phi[j]/rows.length;}
 return freeze({loss,gradient});
}
function snapshot(W,c,step){const train=evaluate(W,c,trainingData(c)),holdout=evaluate(W,c,HOLDOUT);return freeze({step,train,holdout});}
function create(cfg=DEFAULT,initial){const c=config(cfg),W=weights(initial,c.capacity),current=snapshot(W,c,0);return freeze({config:c,teacherId:TEACHERS[c.teacher].id,initial:W,W,steps:0,current,history:[current]});}
function advance(state,count=1){
 if(!Number.isInteger(count)||count<1||count>MAX_BATCH)throw Error('每次执行须为1–20步');if(state.steps>=MAX_STEPS)throw Error('已达240步预算，请重置');
 // All candidate steps are private until the whole requested batch has succeeded.
 let W=state.W,step=state.steps;const history=[...state.history];
 for(let i=0;i<Math.min(count,MAX_STEPS-state.steps);i++){const g=objective(W,state.config).gradient,candidate=W.map((row,k)=>row.map((w,j)=>w-state.config.rate*g[k][j]));W=weights(candidate,state.config.capacity);step++;const entry=snapshot(W,state.config,step);if(!Number.isFinite(entry.train.loss))throw Error('非有限候选，整批拒绝');history.push(entry);}
 return freeze({...state,W,steps:step,current:history.at(-1),history});
}
function compare(cfg=DEFAULT,count=20,start){const c=config(cfg);return freeze(['hard','soft','mixed'].map(mode=>{const initial=create({...c,mode},start);return {mode,state:advance(initial,count)};}));}
function probe(x,state){const v=bounded(x,-2,2,'探针x');return evaluate(state.W,state.config,[{id:'probe',x:v,y:v<-.65?0:v>.65?2:1}]);}
function hand(T=2,student=[0,0,0],unit='nats'){return point(TEACHERS.good.weights.map(row=>row[0]),student,1,{...DEFAULT,temperature:T,unit,mode:'soft'});}
const api=freeze({TEACHERS,TRAIN,HOLDOUT,DEFAULT,MAX_STEPS,MAX_BATCH,scalar,factor,config,softmax,terms,point,features,logits,teacherLogits,trainingData,weights,argmax,evaluate,objective,create,advance,compare,probe,hand});
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.Distillation=api;
})(typeof globalThis!=='undefined'?globalThis:this);
