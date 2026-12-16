(function(root){
'use strict';
const VERSION='h05-fixed-qkv-v1',MAX_STEPS=4,SESSION_BUDGET=160;
const DEFAULT=Object.freeze({length:4,needle:0,distractors:0,strength:1.5,task:'single',mode:'none',scale:2,omega:Math.PI/2,trainLength:4,offset:0,scope:'full',window:4});
const DECIMAL=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
function parseNumber(raw,name='数值'){
 const s=String(raw).trim();if(s.length>80)throw new RangeError(name+'最多80个字符');if(!s||!DECIMAL.test(s))throw new RangeError(name+'需填写有限十进制数');
 const v=Number(s);if(!Number.isFinite(v))throw new RangeError(name+'必须有限');
 const significand=s.split(/e/i)[0];if(v===0&&/[1-9]/.test(significand))throw new RangeError(name+'非零数下溢为0，请提高数量级');return v;
}
function number(v,min,max,name,integer=false){if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max||(integer&&!Number.isSafeInteger(v)))throw new RangeError(name+'必须是'+min+'–'+max+(integer?'的整数':'的有限数'));return v;}
function validate(config={}){
 const c={...DEFAULT,...config};number(c.length,4,64,'记录数T',true);number(c.needle,0,c.length-1,'证据位置p',true);number(c.strength,0,8,'干扰强度a');number(c.scale,1,16,'插值scale');number(c.omega,0,Math.PI*2,'频率ω');number(c.trainLength,2,64,'参考训练长度C₀',true);number(c.offset,0,128,'位置偏移o',true);number(c.window,1,64,'滑窗W',true);
 if(!['single','pair'].includes(c.task)||!['none','rope','pi'].includes(c.mode)||!['full','window'].includes(c.scope))throw new RangeError('未知任务、位置模式或可见范围');
 number(c.distractors,0,c.length-(c.task==='pair'?2:1),'干扰数D',true);return c;
}
const rotate=(v,a)=>[v[0]*Math.cos(a)-v[1]*Math.sin(a),v[0]*Math.sin(a)+v[1]*Math.cos(a)];
function factor(c){return c.mode==='none'?0:c.omega/(c.mode==='pi'?c.scale:1);}
function records(config){
 const c=validate(config),second=(c.needle+Math.floor(c.length/2))%c.length;
 const rows=Array.from({length:c.length},(_,position)=>({position,label:'无关记录',text:'货架'+position+'：日常盘点。',k:[0,0],v:[0,0],kind:'filler'}));
 rows[c.needle]={position:c.needle,label:'青禾密码',text:'青禾密码 = 7',k:[2,0],v:[7,0],kind:'A'};
 if(c.task==='pair')rows[second]={position:second,label:'青禾增量',text:'青禾增量 = 4',k:[0,2],v:[0,4],kind:'B'};
 let left=c.distractors;for(const r of rows)if(left&&r.kind==='filler'){r.kind='distractor';r.label='青禾旧码';r.text='青禾旧码 = −3（与查询不同键）';r.k=[c.strength,c.strength];r.v=[-3,-3];left--;}
 return rows.map(r=>({...r,visible:c.scope==='full'||r.position>=c.length-c.window}));
}
function exactBaseline(rows,task){
 const read=label=>{const r=rows.find(x=>x.label===label);if(!r)return null;const match=/ = (\d+)$/.exec(r.text);return match?Number(match[1]):null;};
 const a=read('青禾密码'),b=task==='pair'?read('青禾增量'):0;return a===null||b===null?null:a+b;
}
function create(config={}){return {version:VERSION,config:validate(config),stage:0,rows:[],queries:[],answer:null};}
function step(state){
 if(!state||state.version!==VERSION||!Number.isInteger(state.stage)||state.stage<0||state.stage>=MAX_STEPS)throw new RangeError('四步已完成或状态无效');
 const c=validate(state.config),s=JSON.parse(JSON.stringify(state));
 if(s.stage===0)s.rows=records(c);
 else if(s.stage===1){
  const f=factor(c),qdefs=c.task==='single'?[[1,0]]:[[1,0],[0,1]],m=c.length+c.offset;
  s.queries=qdefs.map((q,i)=>{const qr=rotate(q,m*f);return {name:i===0?'A':'B',q,qr,rows:s.rows.map(r=>{const kr=rotate(r.k,(r.position+c.offset)*f);return {...r,kr,relative:(r.position-c.length)*(c.mode==='pi'?1/c.scale:1),score:r.visible?(qr[0]*kr[0]+qr[1]*kr[1])/Math.sqrt(2):null};})};});
 }else if(s.stage===2){
  for(const q of s.queries){const visible=q.rows.filter(r=>r.score!==null);if(!visible.length)throw new RangeError('没有可见Key');const max=Math.max(...visible.map(r=>r.score)),den=visible.reduce((a,r)=>a+Math.exp(r.score-max),0);q.rows=q.rows.map(r=>({...r,weight:r.score===null?0:Math.exp(r.score-max)/den}));}
 }else{
  for(const q of s.queries)q.output=[0,1].map(i=>q.rows.reduce((a,r)=>a+r.weight*r.v[i],0));
  const estimate=s.queries[0].output[0]+(c.task==='pair'?s.queries[1].output[1]:0),target=c.task==='pair'?11:7;
  s.answer={estimate,target,error:estimate-target,absoluteError:Math.abs(estimate-target),exactKeyBaseline:exactBaseline(s.rows,c.task)};
 }
 s.stage++;return s;
}
function run(config={}){let s=create(config);while(s.stage<MAX_STEPS)s=step(s);return s;}
function probe(config,position,shift=0){const c=validate(config);number(position,0,c.length-1,'探针证据位置',true);number(shift,0,128-c.offset,'共同平移量',true);return {base:run(c),moved:run({...c,needle:position}),shifted:run({...c,offset:c.offset+shift})};}
function matrix(config){
 const c=validate(config),lengths=[...new Set([c.length,Math.min(64,c.length*2)])],out=[];
 for(const length of lengths)for(const needle of [0,Math.floor(length/2),length-1])for(const distractors of [0,2])for(const task of ['single','pair']){
  const cfg={...c,length,needle,distractors,task},s=run(cfg);out.push({length,needle,distractors,task,state:s});
 }return out;
}
function matrixCost(config){const c=validate(config);return (c.length===64?1:2)*3*2*2*MAX_STEPS;}
const BUDGET_DEFAULT=Object.freeze({batch:1,layers:2,kvHeads:2,queryHeads:4,dim:4,bytes:2,tokens:5});
function budget(config={}){
 const c={...BUDGET_DEFAULT,...config};for(const [k,hi]of Object.entries({batch:64,layers:128,kvHeads:128,queryHeads:128,dim:512,bytes:8,tokens:1000000}))number(c[k],1,hi,k,true);
 if(c.queryHeads%c.kvHeads!==0)throw new RangeError('Hq必须是Hkv的整数倍');
 if(![1,2,4,8].includes(c.bytes))throw new RangeError('元素字节s仅支持1/2/4/8');
 const n=BigInt(c.tokens),b=BigInt(c.batch),l=BigInt(c.layers),hq=BigInt(c.queryHeads),hk=BigInt(c.kvHeads),d=BigInt(c.dim),s=BigInt(c.bytes),pairs=n*(n+1n)/2n;
 return {config:c,kv:2n*b*l*n*hk*d*s,causalPairs:pairs,densePairs:n*n,attentionMultiplies:2n*b*l*hq*pairs*d,denseMultiplies:2n*b*l*hq*n*n*d,decodeMultiplies:2n*b*l*hq*n*d,scoreBufferPerLayer:b*hq*n*n*s};
}
function format(v){if(v===null)return '被遮挡';if(typeof v==='bigint')return v.toString();if(v===0||Object.is(v,-0))return '0';if(Math.abs(v)<1e-5||Math.abs(v)>=1e6)return v.toExponential(6);return Number(v.toFixed(6)).toString();}
const api={VERSION,MAX_STEPS,SESSION_BUDGET,DEFAULT,BUDGET_DEFAULT,parseNumber,validate,rotate,factor,records,exactBaseline,create,step,run,probe,matrix,matrixCost,budget,format};
if(typeof module==='object'&&module.exports)module.exports=api;root.LongContextCore=api;
})(typeof globalThis==='undefined'?this:globalThis);
