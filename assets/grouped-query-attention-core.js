(function(root){
'use strict';
const VERSION='d15-original-v1',HQ=8,D=2,DM=4,MAX_TOKENS=5;
const INPUT=Object.freeze([[1,0,0,0],[0,1,0,0],[1,1,1,0],[0,1,0,1]].map(Object.freeze));
function matrix(x,cols,name='矩阵'){
 if(!Array.isArray(x)||!x.length||x.some(r=>!Array.isArray(r)||r.length!==cols||r.some(v=>!Number.isFinite(v))))throw new RangeError(name+' 必须是非空、等宽、有限数值矩阵');return x;
}
function multiply(a,b){
 if(!Array.isArray(b)||!b.length||!Array.isArray(b[0])||!b[0].length)throw new RangeError('右矩阵无效');matrix(b,b[0].length);matrix(a,b.length);
 const out=a.map(r=>b[0].map((_,j)=>r.reduce((s,x,k)=>s+x*b[k][j],0)));return matrix(out,b[0].length,'乘积');
}
function softmax(row){
 if(!Array.isArray(row)||!row.length||row.some(v=>!Number.isFinite(v)))throw new RangeError('Softmax 需要非空有限分数');
 const m=Math.max(...row),e=row.map(v=>Math.exp(v-m)),s=e.reduce((a,b)=>a+b,0);return e.map(v=>v/s);
}
function headMap(kvHeads,fault='none'){
 if(![1,2,8].includes(kvHeads))throw new RangeError('KV 头数只能为 1、2、8');
 if(!['none','repeat','reshape'].includes(fault))throw new RangeError('未知故障');
 return Array.from({length:HQ},(_,h)=>fault==='repeat'?h%kvHeads:Math.floor(h/(HQ/kvHeads)));
}
function weights(kvHeads){
 headMap(kvHeads);
 const wq=Array.from({length:HQ},(_,h)=>[[1,h/8],[0,1],[h/8,0],[0,-.5]]);
 const ids=Array.from({length:kvHeads},(_,g)=>g*(HQ/kvHeads));
 const wk=ids.map(h=>[[1,h/4],[h/8,1],[h/4,0],[0,-h/8]]);
 const wv=ids.map(h=>[[2,h/4],[-h/4,2],[1,-1+h/8],[-1+h/8,1]]);
 const wo=Array.from({length:HQ},(_,h)=>[[1/8,0,(h%2?-1:1)/8,0],[0,1/8,0,(h%2?-1:1)/8]]).flat();
 return {wq,wk,wv,wo,sourceHeads:ids};
}
function inputRows(x){matrix(x,DM,'输入 X');if(x.length>MAX_TOKENS)throw new RangeError('输入上限为 5 Token');if(x.some(r=>r.some(v=>Math.abs(v)>100)))throw new RangeError('输入坐标绝对值上限为 100');return x;}
function parseInput(raw){if(!String(raw).trim())throw new RangeError('输入不能为空');let x;try{x=JSON.parse(raw);}catch(_){throw new RangeError('输入必须是 JSON 二维数组');}return inputRows(x);}
// A true erroneous reshape: [T,H,d] flat storage is read as [H,T,d] without transpose.
function wrongReshape(heads){const H=heads.length,T=heads[0].length,d=heads[0][0].length,flat=[];for(let t=0;t<T;t++)for(let h=0;h<H;h++)flat.push(...heads[h][t]);return Array.from({length:H},(_,h)=>Array.from({length:T},(_,t)=>flat.slice((h*T+t)*d,(h*T+t+1)*d)));}
function attention(q,k,v){
 matrix(q,D,'Q');matrix(k,D,'K');matrix(v,D,'V');if(q.length!==k.length||k.length!==v.length)throw new RangeError('本章只接受等长因果自注意力');
 const scores=q.map((r,t)=>k.slice(0,t+1).map(s=>r.reduce((a,x,j)=>a+x*s[j],0)/Math.sqrt(D)));
 const probabilities=scores.map(softmax),output=probabilities.map((p,t)=>[0,1].map(j=>p.reduce((s,a,i)=>s+a*v[i][j],0)));
 matrix(output,D,'头输出');return {scores,probabilities,output};
}
function forward(x=INPUT,kvHeads=2,fault='none'){
 inputRows(x);const w=weights(kvHeads),map=headMap(kvHeads,fault);
 let q=w.wq.map(m=>multiply(x,m)),k=w.wk.map(m=>multiply(x,m)),v=w.wv.map(m=>multiply(x,m));
 if(fault==='reshape'){q=wrongReshape(q);k=wrongReshape(k);v=wrongReshape(v);}
 const heads=q.map((r,h)=>attention(r,k[map[h]],v[map[h]]));
 const concat=x.map((_,t)=>heads.flatMap(a=>a.output[t])),output=multiply(concat,w.wo);
 // Teaching display really makes copies; shared projection arrays above are separate.
 const expandedK=map.map(g=>k[g].map(r=>r.slice())),expandedV=map.map(g=>v[g].map(r=>r.slice()));
 return {version:VERSION,kvHeads,fault,input:x.map(r=>r.slice()),weights:w,map,q,k,v,heads,concat,output,expandedK,expandedV,projectedElements:2*x.length*kvHeads*D,expandedElements:2*x.length*HQ*D,scoreElements:HQ*x.length*(x.length+1)/2,work:{qkMultiplies:HQ*x.length*(x.length+1)/2*D,avMultiplies:HQ*x.length*(x.length+1)/2*D,projectionMultiplies:x.length*projectionLedger(kvHeads).total}};
}
function ledger(c){
 for(const key of ['batch','layers','length','kvHeads','headDim','bytes'])if(!Number.isSafeInteger(c[key])||c[key]<(key==='length'?0:1))throw new RangeError(key+' 必须为'+(key==='length'?'非负':'正')+'安全整数');
 const payload=2n*BigInt(c.batch)*BigInt(c.layers)*BigInt(c.length)*BigInt(c.kvHeads)*BigInt(c.headDim)*BigInt(c.bytes);
 return {payload,elements:payload/BigInt(c.bytes),perToken:2n*BigInt(c.batch)*BigInt(c.layers)*BigInt(c.kvHeads)*BigInt(c.headDim)*BigInt(c.bytes)};
}
function projectionLedger(kvHeads){headMap(kvHeads);const q=DM*HQ*D,k=DM*kvHeads*D,v=k,o=HQ*D*DM;return {q,k,v,o,total:q+k+v+o,bias:0,shapes:{q:[DM,HQ*D],k:[DM,kvHeads*D],v:[DM,kvHeads*D],o:[HQ*D,DM]}};}
function maxError(a,b){matrix(a,b[0].length);if(a.length!==b.length)throw new RangeError('比较形状不同');return Math.max(...a.flatMap((r,i)=>r.map((x,j)=>Math.abs(x-b[i][j]))));}
function createState(){return {revision:0,phase:0,result:null,signature:null};}
function invalidate(s){s.revision++;s.phase=0;s.result=null;s.signature=null;return s;}
function advance(s,config,full=false){const signature=JSON.stringify(config);if(s.signature!==signature){invalidate(s);const r=forward(config.input,config.kvHeads,config.fault);s.result=r;s.signature=signature;}s.phase=full?4:Math.min(4,s.phase+1);return s;}
const api={VERSION,HQ,D,DM,MAX_TOKENS,INPUT,matrix,multiply,softmax,headMap,weights,inputRows,parseInput,wrongReshape,attention,forward,ledger,projectionLedger,maxError,createState,invalidate,advance};
if(typeof module==='object'&&module.exports)module.exports=api;root.GroupedAttentionCore=api;
})(typeof globalThis==='undefined'?this:globalThis);
