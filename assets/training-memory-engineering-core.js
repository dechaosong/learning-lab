(function(root){
'use strict';
const GiB=2**30,MiB=2**20;
const DEFAULT=Object.freeze({nM:500,layers:12,hidden:1024,heads:16,batch:2,seq:1024,micros:4,dp:2,tp:1,pp:2,zero:0,precision:'bf16',checkpoint:'off',schedule:'gpipe',capacity:8,workspace:1,runtime:.25,reserve:.5,commMiB:64,f0:12,bandwidth:1,latency:.05});
const LIMITS={nM:[1,10000],layers:[1,96],hidden:[8,8192],heads:[1,128],batch:[1,16],seq:[16,8192],micros:[1,16],dp:[1,16],tp:[1,8],pp:[1,8],zero:[0,3],capacity:[.1,1024],workspace:[0,32],runtime:[0,16],reserve:[0,32],commMiB:[1,4096],f0:[.01,1000],bandwidth:[.001,1000],latency:[0,10]};
const integers=new Set(['nM','layers','hidden','heads','batch','seq','micros','dp','tp','pp','zero']);
const PROFILES=Object.freeze({fp32:Object.freeze({weight:4,grad:4,master:0,moment:4,act:4}),fp16:Object.freeze({weight:2,grad:4,master:4,moment:4,act:2}),bf16:Object.freeze({weight:2,grad:4,master:4,moment:4,act:2})});
function number(raw,name,min,max){if(typeof raw!=='number'&&typeof raw!=='string')throw Error(name+' 必须是有限十进制数');const s=String(raw).trim();if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s))throw Error(name+' 不能留空或使用非十进制格式');const v=Number(s);if(v===0&&/[1-9]/.test(s.split(/[eE]/)[0]))throw Error(name+' 的非零输入小于 Number 可表示范围');if(!Number.isFinite(v)||v<min||v>max)throw Error(name+' 的取值范围为 '+min+' 至 '+max);return v;}
function freeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}
function config(raw){if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('配置必须是对象');const p={};for(const [key,lim]of Object.entries(LIMITS)){p[key]=number(raw[key],key,...lim);if(integers.has(key)&&!Number.isInteger(p[key]))throw Error(key+' 必须是整数');}for(const [key,options]of Object.entries({precision:['fp32','fp16','bf16'],checkpoint:['off','on'],schedule:['gpipe','serial']})){if(!options.includes(raw[key]))throw Error(key+' 选项无效');p[key]=raw[key];}if(p.layers%p.pp||p.hidden%p.tp||p.heads%p.tp||p.hidden%p.heads||(p.nM*1e6)%(p.pp*p.tp))throw Error('维度需整除：layers/PP、hidden/TP、heads/TP、hidden/heads、参数数/(PP×TP)');if(p.dp*p.tp*p.pp>128)throw Error('总卡数上限为 128 张 GPU');return freeze(p);}
function memory(p){const dtype=PROFILES[p.precision],N=p.nM*1e6,local=N/(p.pp*p.tp),shard=Math.ceil(local/p.dp),count=stage=>p.zero>=stage?shard:local,live=p.schedule==='gpipe'?p.micros:1,l=p.layers/p.pp,layerRemote=p.dp>1?Math.ceil((local-shard)/l):0;
const h=p.batch*p.seq*p.hidden/p.tp,att=p.batch*p.heads*p.seq*p.seq/p.tp,ordinary=(12*h+att)*dtype.act,activation=p.checkpoint==='on'?live*l*h*dtype.act+(11*h+att)*dtype.act:live*l*ordinary;
const rows=[['weights','模型权重',count(3)*dtype.weight],['gradients','持久梯度',count(2)*dtype.grad],['master','FP32 主权重（master）',count(1)*dtype.master],['moment1','Adam 一阶矩 m',count(1)*dtype.moment],['moment2','Adam 二阶矩 v',count(1)*dtype.moment],['activation','保留激活与单层重算临时值',activation],['gather','ZeRO-3 单层远端权重收集暂存',p.zero===3&&p.dp>1?layerRemote*dtype.weight:0],['gradTemp','ZeRO-2/3 单层远端梯度暂存',p.zero>=2&&p.dp>1?layerRemote*dtype.grad:0],['communication','通信流式桶',p.dp*p.tp*p.pp>1?p.commMiB*MiB:0],['workspace','算子工作区（workspace）',p.workspace*GiB],['runtime','运行时与元数据',p.runtime*GiB]].map(([key,name,bytes])=>({key,name,bytes,GiB:bytes/GiB}));
const persistent=rows.slice(0,5).reduce((s,r)=>s+r.bytes,0),peak=rows.reduce((s,r)=>s+r.bytes,0),required=peak+p.reserve*GiB,biggest=rows.reduce((a,b)=>a.bytes>=b.bytes?a:b);
return {N,local,shard,padding:shard*p.dp-local,l,live,dtype,hiddenElements:h,attentionElements:att,ordinaryPerLayer:ordinary,activation,rows,persistent,peak,required,reserve:p.reserve*GiB,capacity:p.capacity*GiB,margin:p.capacity*GiB-required,payloadOOM:peak>p.capacity*GiB,fits:required<=p.capacity*GiB,biggest};}
function timeline(p){
const a=PROFILES[p.precision].act,w=PROFILES[p.precision].weight,local=p.nM*1e6/(p.pp*p.tp),f=p.f0*(p.nM/500)*(p.batch*p.seq/2048)/(p.pp*p.tp),b=f*(p.checkpoint==='on'?3:2),u=.5*(p.nM/500)/(p.pp*p.tp),events=[],available={},ends={},last=Array(p.pp).fill(null),F=Array.from({length:p.micros},()=>Array(p.pp)),B=Array.from({length:p.micros},()=>Array(p.pp));
const waiting=[],successors=new Map(),remaining=new Map();
function emit(kind,stage,micro,resource,duration,deps=[],bytes=0,calls=0){
 const distinct=[...new Set(deps.filter(Boolean))],id='e'+successors.size;
 const event={id,kind,stage,micro,resource,duration,deps:distinct,ready:0,bytes,calls};
 successors.set(id,[]);remaining.set(id,distinct.length);
 for(const dep of distinct)successors.get(dep).push(event);
 if(!distinct.length)waiting.push(event);
 return id;
}
function comm(kind,s,m,bytes,calls,deps){return emit(kind,s,m,'NET',calls*p.latency+bytes/(p.bandwidth*1e9),deps,bytes,calls);}
function phase(s,m,back,deps){let ds=[...deps,last[s]],type=back?'B':'F';
if(p.zero===3&&p.dp>1)ds=[comm('AG',s,m,(p.dp-1)*local*w*p.tp,1,ds)];
let tail=emit(back&&p.checkpoint==='on'?'BR':type,s,m,'S'+s,back?b:f,ds);const compute=tail;
if(p.tp>1){const calls=2*(p.layers/p.pp),bytes=calls*2*(p.tp-1)*p.batch*p.seq*p.hidden*a*p.dp;tail=comm('TP',s,m,bytes,calls,[tail]);}
if(back&&p.zero>=2&&p.dp>1)tail=comm('RS',s,m,(p.dp-1)*local*4*p.tp,1,[tail]);
if((!back&&s<p.pp-1)||(back&&s>0))tail=comm(back?'SEND-B':'SEND-F',s,m,p.batch*p.seq*p.hidden*a*p.dp,1,[tail]);
last[s]=tail;return {compute,tail};}
if(p.schedule==='gpipe'){
for(let m=0;m<p.micros;m++)for(let s=0;s<p.pp;s++)F[m][s]=phase(s,m,false,s?[F[m][s-1].tail]:[]);
const barrier=F.flat().map(e=>e.tail);
for(let m=p.micros-1;m>=0;m--)for(let s=p.pp-1;s>=0;s--)B[m][s]=phase(s,m,true,[F[m][s].compute,...(s<p.pp-1?[B[m][s+1].tail]:[]),...barrier]);
}else{let previous=[];for(let m=0;m<p.micros;m++){for(let s=0;s<p.pp;s++)F[m][s]=phase(s,m,false,[...previous,...(s?[F[m][s-1].tail]:[])]);for(let s=p.pp-1;s>=0;s--)B[m][s]=phase(s,m,true,[F[m][s].compute,...(s<p.pp-1?[B[m][s+1].tail]:[F[m][p.pp-1].tail])]);previous=B[m].map(e=>e.tail);}}
const gradDone=B.flat().map(e=>e.tail),updates=[];
for(let s=0;s<p.pp;s++){let dep=gradDone;if(p.dp>1&&p.zero===0)dep=[comm('DP-AR',s,null,2*(p.dp-1)*local*4*p.tp,1,dep)];else if(p.dp>1&&p.zero===1)dep=[comm('RS',s,null,(p.dp-1)*local*4*p.tp,1,dep)];let tail=emit('U',s,null,'S'+s,u,dep);if(p.dp>1&&(p.zero===1||p.zero===2))tail=comm('WG',s,null,(p.dp-1)*local*w*p.tp,1,[tail]);updates.push(tail);}
// A successor cannot be ready before its parent. Break ties by event number.
while(waiting.length){
 waiting.sort((x,y)=>x.ready-y.ready||Number(x.id.slice(1))-Number(y.id.slice(1)));
 const e=waiting.shift();
 e.start=Math.max(e.ready,available[e.resource]||0);
 e.resourceWait=e.start-e.ready;
 e.end=e.start+e.duration;
 available[e.resource]=ends[e.id]=e.end;
 events.push(e);
 for(const next of successors.get(e.id)){
  next.ready=Math.max(next.ready,e.end);
  remaining.set(next.id,remaining.get(next.id)-1);
  if(!remaining.get(next.id))waiting.push(next);
 }
}
const makespan=Math.max(...updates.map(id=>ends[id])),compute=events.filter(e=>e.resource!=='NET').reduce((v,e)=>v+e.duration,0),network=events.filter(e=>e.resource==='NET').reduce((v,e)=>v+e.duration,0),gpus=p.dp*p.tp*p.pp,busyGPU=compute*p.dp*p.tp,capacityGPU=gpus*makespan,tokens=p.dp*p.batch*p.seq*p.micros;
return {events,ordered:[...events].sort((a,b)=>a.start-b.start||a.end-b.end||Number(a.id.slice(1))-Number(b.id.slice(1))),f,b,u,makespan,compute,network,gpus,busyGPU,capacityGPU,idleGPU:capacityGPU-busyGPU,computeFraction:busyGPU/capacityGPU,tokens,logicalRate:tokens/makespan,F,B};}
function analyze(raw){const p=config(raw);return freeze({input:p,memory:memory(p),timeline:timeline(p)});}
function compare(q){const p=q.input;return freeze({without:analyze({...p,checkpoint:'off'}),with:analyze({...p,checkpoint:'on'}),serial:analyze({...p,schedule:'serial'}),gpipe:analyze({...p,schedule:'gpipe'})});}
function accumulation(raw){if(!raw||typeof raw!=='object')throw Error('梯度配置无效');const theta=number(raw.theta,'θ',-5,5),rate=number(raw.rate,'学习率',0,.5),clip=number(raw.clip,'裁剪阈值',.01,100),split=number(raw.split,'第一个 microbatch 长度',1,3);if(!Number.isInteger(split))throw Error('microbatch 长度必须是整数');const x=[1,2,3,4],y=[0,1,1,2],g=x.map((v,i)=>(theta*v-y[i])*v),groups=[g.slice(0,split),g.slice(split)],means=groups.map(z=>z.reduce((a,b)=>a+b,0)/z.length),full=g.reduce((a,b)=>a+b,0)/4,weighted=means[0]*split/4+means[1]*(4-split)/4,wrong=(means[0]+means[1])/2,clipped=z=>z*Math.min(1,clip/Math.max(Math.abs(z),Number.MIN_VALUE));let sequential=theta;for(const indexes of [x.map((_,i)=>i).slice(0,split),x.map((_,i)=>i).slice(split)]){const v=indexes.reduce((sum,i)=>sum+(sequential*x[i]-y[i])*x[i],0)/indexes.length;sequential-=rate*clipped(v);}const saved=theta*3,recomputed=theta*3;return freeze({theta,rate,clip,split,g,means,full,weighted,wrong,clipScale:full===0?1:Math.min(1,clip/Math.abs(full)),clipped:clipped(full),correctTheta:theta-rate*clipped(full),wrongTheta:theta-rate*clipped(wrong),sequentialTheta:sequential,chainValue:saved*saved,chainGradient:2*saved*3,recomputedGradient:2*recomputed*3,extraMultiplies:1});}
const api={DEFAULT,LIMITS,PROFILES,GiB,MiB,number,config,analyze,compare,accumulation};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.TrainingMemoryEngineering=api;
})(typeof globalThis!=='undefined'?globalThis:window);
