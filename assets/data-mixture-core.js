/* DoReMi 域权重更新的局部示意：输入是给定的逐 token loss，无训练。 */
(function(root){
'use strict';
const example={prior:[1/3,1/3,1/3],reference:[[4],[1],[2]],proxy:[[4],[1+Math.log(2)],[2]],budget:120};
function update({prior,reference,proxy,budget},eta=1){
 const excess=proxy.map((losses,d)=>losses.reduce((sum,loss,i)=>sum+Math.max(0,loss-reference[d][i]),0)/losses.length);
 const raw=prior.map((weight,d)=>weight*Math.exp(eta*excess[d]));
 const total=raw.reduce((sum,value)=>sum+value,0),weights=raw.map(value=>value/total);
 return {excess,weights,allocations:weights.map(weight=>weight*budget)};
}
const api={example,update};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.DataMixture=api;
})(typeof globalThis!=='undefined'?globalThis:this);
