/* 原创小矩阵：固定输入与正特征映射；不包含模型或训练。 */
(function(root){
'use strict';
const phi=vector=>vector.map(x=>x>=0?1+x:Math.exp(x));
const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0);
function tokens(preset='distractor'){
 return Array.from({length:4},(_,i)=>({
  key:i===0||preset==='collision'?[1,0]:[0,1],
  value:i===0?[1,0]:preset==='pulse'?[0,0]:[0,1]
 }));
}
function read(items,count,query){
 const S=[[0,0],[0,0]],z=[0,0],q=phi(query);
 const prefix=items.slice(0,count);
 for(const item of prefix){
  const k=phi(item.key);
  for(let row=0;row<2;row++){
   z[row]+=k[row];
   for(let col=0;col<2;col++)S[row][col]+=k[row]*item.value[col];
  }
 }
 const denominator=dot(q,z);
 if(!(denominator>0))throw new RangeError('读取需要非空前缀与正分母');
 const numerator=[0,1].map(col=>q[0]*S[0][col]+q[1]*S[1][col]);
 const weights=prefix.map(item=>dot(q,phi(item.key))/denominator);
 const explicit=[0,1].map(col=>prefix.reduce((sum,item,i)=>sum+weights[i]*item.value[col],0));
 const latest=prefix[prefix.length-1],k=phi(latest.key);
 const write=k.map(value=>latest.value.map(v=>value*v));
 return {S,z,q,write,denominator,numerator,weights,explicit,output:numerator.map(x=>x/denominator)};
}
const api={phi,tokens,read};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SequenceState=api;
})(typeof globalThis!=='undefined'?globalThis:this);
