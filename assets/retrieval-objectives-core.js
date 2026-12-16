/* 两个文档、两个目标 token 的条件概率；只计算边缘似然。 */
(function(root){
'use strict';
const conditional=[[.9,.1],[.1,.9]];
function compare(priorA=.5,probabilities=conditional){
 const prior=[priorA,1-priorA];
 const sequencePaths=prior.map((p,d)=>({from:d,to:d,mass:p*probabilities[d][0]*probabilities[d][1]}));
 const tokenPaths=prior.flatMap((p,from)=>prior.map((q,to)=>({from,to,mass:p*probabilities[from][0]*q*probabilities[to][1]})));
 const sequence=sequencePaths.reduce((sum,path)=>sum+path.mass,0),token=tokenPaths.reduce((sum,path)=>sum+path.mass,0);
 const marginals=[0,1].map(t=>prior.reduce((sum,p,d)=>sum+p*probabilities[d][t],0));
 return {prior,conditional:probabilities,sequencePaths,tokenPaths,sequence,token,marginals};
}
const api={compare,conditional};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.RetrievalObjectives=api;
})(typeof globalThis!=='undefined'?globalThis:this);
