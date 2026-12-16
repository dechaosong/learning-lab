(function(root){
  'use strict';
  // All sizes are normalized: n=N/1e9, d=D/1e9, q=Q/1e9, c=C/1e18.
  // Coefficients are assumed synthetic values, never a fit to real runs.
  const DEFAULT=Object.freeze({c:600,E:1.5,A:4,B:8,alpha:.5,beta:.5,nMin:.25,nMax:100,dMin:1,dMax:1000,q:0,gpus:8,peak:100,util:.4});
  const LIMITS=Object.freeze({c:[.01,1e7],E:[0,20],A:[.01,100],B:[.01,100],alpha:[.1,1],beta:[.1,1],nMin:[.01,1000],nMax:[.01,1000],dMin:[.01,100000],dMax:[.01,100000],q:[0,1e6],gpus:[1,4096],peak:[1,10000],util:[.01,1]});
  function number(raw,name,min,max){
    if(typeof raw!=='number'&&typeof raw!=='string')throw Error(name+'必须是有限十进制数');
    const s=String(raw).trim();
    if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s))throw Error(name+'必须是有限十进制数，不能留空');
    const x=Number(s);if(x===0&&/[1-9]/.test(s.split(/[eE]/)[0]))throw Error(name+'非零输入小于Number可表示范围');if(!Number.isFinite(x)||x<min||x>max)throw Error(name+'范围为'+min+'至'+max);return x;
  }
  function config(raw){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('配置必须是对象');
    const p={};for(const key of Object.keys(DEFAULT))p[key]=number(raw[key],key,...LIMITS[key]);
    if(!Number.isInteger(p.gpus))throw Error('gpus必须是整数');
    if(p.nMin>p.nMax||p.dMin>p.dMax)throw Error('范围下界不能大于上界');
    return Object.freeze(p);
  }
  function loss(p,n,d){return p.E+p.A/Math.pow(n,p.alpha)+p.B/Math.pow(d,p.beta);}
  function cost(n,d,q){return {training:6*n*d,inference:2*n*q,total:6*n*d+2*n*q};}
  function point(p,n,d){
    const costs=cost(n,d,p.q),model=p.A/Math.pow(n,p.alpha),data=p.B/Math.pow(d,p.beta);
    return {n,d,N:n*1e9,D:d*1e9,Q:p.q*1e9,loss:p.E+model+data,model,data,ratio:d/n,...costs,unused:Math.max(0,p.c-costs.total),feasible:costs.total<=p.c*(1+2e-12)};
  }
  // For each N use the largest affordable D, limited by the declared data cap.
  function frontier(p,n){return point(p,n,Math.max(p.dMin,Math.min(p.dMax,p.c/(6*n)-p.q/3)));}
  function gradient(p,n){const d=p.c/(6*n)-p.q/3;return -p.alpha*p.A/Math.pow(n,p.alpha)+p.beta*p.B/Math.pow(d,p.beta)*(1+p.q/(3*d));}
  function near(x,y){return Math.abs(x-y)<=2e-10*Math.max(1,Math.abs(y));}
  function freeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}
  function analyze(raw){
    const p=config(raw),minimum=cost(p.nMin,p.dMin,p.q).total;
    if(p.c<minimum)throw Error('预算不可行：最小N与最小D也需'+minimum+' ×10¹⁸ FLOPs（含声明的推理Token）');
    const lo=p.nMin,hi=Math.max(lo,Math.min(p.nMax,p.c/(6*p.dMin+2*p.q))),knee=p.c/(6*p.dMax+2*p.q);
    let n,method;
    if(hi<=knee){n=hi;method='数据上限区，增大N仍降低假定损失';}
    else {
      const left=Math.max(lo,knee);
      if(gradient(p,left)>=0){n=left;method='有效边界最优';}
      else if(gradient(p,hi)<=0){n=hi;method='有效边界最优';}
      else if(p.q===0){n=Math.exp((Math.log(p.alpha*p.A/(p.beta*p.B))+p.beta*Math.log(p.c/6))/(p.alpha+p.beta));n=Math.max(left,Math.min(hi,n));method='训练预算内部解析解';}
      else {let a=Math.log(left),b=Math.log(hi);for(let i=0;i<100;i++){const m=(a+b)/2;if(gradient(p,Math.exp(m))>0)b=m;else a=m;}n=Math.exp((a+b)/2);method='生命周期预算导数二分100次';}
    }
    const optimum=frontier(p,n),active=[];
    if(near(n,p.nMin))active.push('N下界');if(near(n,p.nMax))active.push('N上界');
    if(near(optimum.d,p.dMin))active.push('D下界');if(near(optimum.d,p.dMax))active.push('D上界');
    if(near(optimum.total,p.c))active.push('预算上限');
    const makeGrid=count=>{const arr=[];if(lo===hi)return [frontier(p,lo)];for(let i=0;i<count;i++)arr.push(frontier(p,i===0?lo:i===count-1?hi:Math.exp(Math.log(lo)+(Math.log(hi)-Math.log(lo))*i/(count-1))));return arr;};
    const candidates=makeGrid(9),curve=makeGrid(121),gridBest=candidates.reduce((a,b)=>a.loss<=b.loss?a:b),bounds=[frontier(p,lo),frontier(p,hi)];
    const trainHours=optimum.training*1e6/(p.gpus*p.peak*p.util*3600);
    return freeze({input:p,lo,hi,knee,optimum,active,method,candidates,curve,gridBest,bounds,trainHours,gpuHours:trainHours*p.gpus});
  }
  function probe(q,n,d){const p=q.input;return point(p,number(n,'候选n（B参数）',p.nMin,p.nMax),number(d,'候选d（B训练Token）',p.dMin,p.dMax));}
  function comparison(q){return analyze({...q.input,q:0});}
  const api={DEFAULT,LIMITS,number,config,loss,cost,analyze,probe,comparison};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;root.ScalingComputeBudget=api;
})(typeof globalThis!=='undefined'?globalThis:window);
