(function (root) {
  'use strict';
  const DEFAULT = Object.freeze({s:3, f:1, alpha:2, beta:2});
  function number(raw, name, min, max, integer=false) {
    if (typeof raw !== 'number' && (typeof raw !== 'string' || !/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(raw.trim()))) throw Error(name+'须填写有限十进制数');
    const n = Number(raw);
    if (typeof raw === 'string' && n === 0 && /[1-9]/.test(raw.trim().split(/e/i)[0])) throw Error(name+'非零输入下溢为0，请增大数值');
    if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) throw Error(name+'须在'+min+'–'+max+'内'+(integer?'且为整数':''));
    return n;
  }
  function config(raw) {
    if (!raw || typeof raw !== 'object') throw Error('请提供数据与先验');
    return Object.freeze({s:number(raw.s,'成功数s',0,100000,true), f:number(raw.f,'失败数f',0,100000,true), alpha:number(raw.alpha,'先验α',.25,20), beta:number(raw.beta,'先验β',.25,20)});
  }
  // Positive arguments only. Recurrence to >=8, then the Stirling expansion.
  function correction(x) {const z=1/x, z2=z*z;return z*(1/12+z2*(-1/360+z2*(1/1260+z2*(-1/1680+z2*(1/1188+z2*(-691/360360))))));}
  function logGamma(x) {
    if (!(x>0) || !Number.isFinite(x)) throw Error('Gamma参数须为正有限数');
    let shift=0; while(x<8){shift-=Math.log(x);x++;}
    return shift+(x-.5)*Math.log(x)-x+.5*Math.log(2*Math.PI)+correction(x);
  }
  function logBeta(a,b) {
    if (!(a>0&&b>0) || !Number.isFinite(a+b)) throw Error('Beta形状须为正有限数');
    // Recurrence avoids subtracting enormous logGamma values when counts grow.
    let shift=0;
    while(a<8){shift+=Math.log((a+b)/a);a++;}
    while(b<8){shift+=Math.log((a+b)/b);b++;}
    const t=a+b;
    const la=a<=b?Math.log(a/t):Math.log1p(-b/t), lb=b<=a?Math.log(b/t):Math.log1p(-a/t);
    return shift+(a-.5)*la+(b-.5)*lb-.5*Math.log(t)+.5*Math.log(2*Math.PI)+correction(a)+correction(b)-correction(t);
  }
  const weightedLog=(weight,logValue)=>weight===0?0:weight*logValue;
  function logLikelihood(s,f,theta) {
    return weightedLog(s,Math.log(theta))+weightedLog(f,Math.log1p(-theta));
  }
  function pair(left,right) {
    const total=left+right, distanceTo0=left/total, distanceTo1=right/total;
    return {value:distanceTo0, distanceTo0, distanceTo1,
      logTheta:distanceTo0>.5?Math.log1p(-distanceTo1):Math.log(distanceTo0),
      logOneMinusTheta:distanceTo1>.5?Math.log1p(-distanceTo0):Math.log(distanceTo1),
      roundedToBoundary:distanceTo0===0||distanceTo0===1};
  }
  // Classify by exponent signs, never by a rounded position. u=s+(alpha-1)
  // preserves small shape offsets before a large count can absorb them.
  function modeFromExponents(u,v,normalizer) {
    if(u<0||v<0) return Object.freeze({kind:'unbounded', value:null, sides:Object.freeze([...(u<0?[0]:[]),...(v<0?[1]:[])]), logDensity:Infinity, density:Infinity});
    if(u===0&&v===0) return Object.freeze({kind:'uniform',value:null,sides:Object.freeze([0,1]),logDensity:0,density:1});
    if(u===0||v===0){const value=u===0?0:1,logDensity=-normalizer;return Object.freeze({kind:'boundary',value,sides:Object.freeze([value]),logDensity,density:Math.exp(logDensity)});}
    const position=pair(u,v), logDensity=u*position.logTheta+v*position.logOneMinusTheta-normalizer;
    return Object.freeze({kind:'interior',...position,sides:Object.freeze([]),logDensity,density:Math.exp(logDensity)});
  }
  function logDensity(theta,u,v,normalizer) {
    if(theta===0) return u<0?Infinity:u>0?-Infinity:-normalizer;
    if(theta===1) return v<0?Infinity:v>0?-Infinity:-normalizer;
    return u*Math.log(theta)+v*Math.log1p(-theta)-normalizer;
  }
  function analyze(raw) {
    const input=config(raw), {s,f,alpha,beta}=input, n=s+f;
    const u=s+(alpha-1),v=f+(beta-1),a=s+alpha,b=f+beta, lb=logBeta(a,b), priorLB=logBeta(alpha,beta);
    const mle=n?Object.freeze({kind:s===0||f===0?'boundary':'interior',value:s/n}):Object.freeze({kind:'tied',value:null});
    const bestLogLikelihood=n?logLikelihood(s,f,mle.value):0;
    return Object.freeze({input,n,a,b,u,v,logBeta:lb,priorLogBeta:priorLB,mle,bestLogLikelihood,
      sumNLL:bestLogLikelihood===0?0:-bestLogLikelihood,meanNLL:n?(bestLogLikelihood===0?0:-bestLogLikelihood/n):null,
      map:modeFromExponents(u,v,lb), priorMode:modeFromExponents(alpha-1,beta-1,priorLB),
      posteriorMean:a/(a+b),predictive:a/(a+b),logitMode:Object.freeze({...pair(a,b),z:Math.log(a)-Math.log(b)})});
  }
  function probe(q,rawTheta) {
    const theta=number(rawTheta,'探针θ',0,1), logL=logLikelihood(q.input.s,q.input.f,theta), likelihood=Math.exp(logL);
    const priorLogDensity=logDensity(theta,q.input.alpha-1,q.input.beta-1,q.priorLogBeta);
    const posteriorLogDensity=logDensity(theta,q.u,q.v,q.logBeta);
    return Object.freeze({theta,logL,likelihood,underflow:likelihood===0&&Number.isFinite(logL),sumNLL:logL===0?0:-logL,meanNLL:q.n?(logL===0?0:-logL/q.n):null,
      priorLogDensity,priorDensity:Math.exp(priorLogDensity),posteriorLogDensity,posteriorDensity:Math.exp(posteriorLogDensity),relative:Math.exp(logL-q.bestLogLikelihood)});
  }
  // Interior log-likelihood curvature gives width sqrt(theta*(1-theta)/n).
  // Keep at least 1/n near an endpoint where the peak becomes one-sided.
  function peakWindow(q) {
    const peak=q.mle.value;
    if(peak===null)return {low:0,high:1};
    const width=12*Math.max(1/q.n,Math.sqrt(peak*(1-peak)/q.n));
    return {low:Math.max(0,peak-width),high:Math.min(1,peak+width)};
  }
  function curve(q,probeTheta) {
    const values=Array.from({length:241},(_,i)=>i/240);
    if(probeTheta!==undefined)values.push(number(probeTheta,'探针θ',0,1));
    if(q.mle.value!==null)values.push(q.mle.value);
    if(q.mle.kind==='interior'){
      const {low,high}=peakWindow(q);
      values.push(low,high);
      for(let i=1;i<960;i++)values.push(low+(high-low)*i/960);
    }
    // Resolve a boundary peak in units of 1/n, including the first ten e-folds.
    if(q.mle.kind==='boundary'){
      for(let i=0;i<=240;i++){
        const distance=i/(20*q.n);
        if(distance>1)break;
        values.push(q.mle.value===1?1-distance:distance);
      }
    }
    return Object.freeze([...new Set(values)].sort((a,b)=>a-b).map(theta=>Object.freeze({theta,relative:Math.exp(logLikelihood(q.input.s,q.input.f,theta)-q.bestLogLikelihood)})));
  }
  const API=Object.freeze({DEFAULT,number,config,logGamma,logBeta,logLikelihood,modeFromExponents,logDensity,analyze,probe,curve,peakWindow});
  if(typeof module==='object'&&module.exports)module.exports=API;
  root.LikelihoodMap=API;
})(typeof globalThis!=='undefined'?globalThis:window);
