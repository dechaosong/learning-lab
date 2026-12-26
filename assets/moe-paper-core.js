/* Original scalar teaching example: fixed experts and controlled perturbations, no training. */
(function(root){
'use strict';
function softmax(values){
 const max=Math.max(...values), exps=values.map(value=>Math.exp(value-max));
 const sum=exps.reduce((total,value)=>total+value,0);
 return exps.map(value=>value/sum);
}
function analyze({k=1,gateMode='normalized',noiseScale=0,offset=0,target=0,logits=[Math.log(3),Math.log(2),0]}={}){
 const experts=[2,-1,4], epsilon=[0,1,-1];
 const clean=logits.map((value,index)=>value+(index===0?offset:0));
 const noisyLogits=clean.map((value,index)=>value+noiseScale*epsilon[index]);
 const order=[0,1,2].sort((a,b)=>noisyLogits[b]-noisyLogits[a]||a-b);
 const selected=order.slice(0,k), probabilities=softmax(noisyLogits);
 const weights=[0,0,0];
 if(gateMode==='normalized'){
  const selectedWeights=softmax(selected.map(index=>noisyLogits[index]));
  selected.forEach((index,rank)=>{weights[index]=selectedWeights[rank];});
 }else{
  selected.forEach(index=>{weights[index]=probabilities[index];});
 }
 const output=weights.reduce((total,weight,index)=>total+weight*experts[index],0);
 const error=output-target;
 const gradient=experts.map((expert,index)=>gateMode==='normalized'
  ?error*weights[index]*(expert-output)
  :error*probabilities[index]*((selected.includes(index)?expert:0)-output));
 return {logits:clean,noisyLogits,probabilities,selected,weights,experts,output,loss:error*error/2,gradient,
  boundaryTie:noisyLogits[order[k-1]]===noisyLogits[order[k]]};
}
function cvSquared(values){
 const mean=values.reduce((total,value)=>total+value,0)/values.length;
 if(mean===0)return null;
 return values.reduce((total,value)=>total+(value-mean)**2,0)/values.length/(mean*mean);
}
function balanceCase(name='balanced'){
 const cases={
  balanced:[[.9,.1],[.1,.9],[.9,.1],[.1,.9]],
  tied:[[.5,.5],[.5,.5],[.5,.5],[.5,.5]],
  collapsed:[[.9,.1],[.9,.1],[.9,.1],[.9,.1]],
  'below-uniform':[[.51,.49],[.51,.49],[.51,.49],[.01,.99]]
 };
 const probabilities=cases[name], selected=probabilities.map(row=>row[0]>=row[1]?0:1);
 const hardCounts=[0,0];
 selected.forEach(index=>{hardCounts[index]++;});
 const importance=[0,1].map(index=>probabilities.reduce((total,row)=>total+row[index],0));
 const f=hardCounts.map(count=>count/4), P=importance.map(total=>total/4);
 return {probabilities,selected,hardCounts,importance,f,P,
  scaledLoss:2*(f[0]*P[0]+f[1]*P[1]),cvSquared:cvSquared(hardCounts)};
}
const api={analyze,balanceCase,cvSquared};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.MoEPaper=api;
})(typeof globalThis!=='undefined'?globalThis:this);
