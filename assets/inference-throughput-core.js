(function(root){
'use strict';
const VERSION='h02-synthetic-trace-v1',MAX_EVENTS=256,KV_ROW_BYTES=16;
const TRACE=Object.freeze([{id:'A',arrival:0,prompt:4,output:4},{id:'B',arrival:0,prompt:2,output:2},{id:'C',arrival:2,prompt:3,output:3},{id:'D',arrival:6,prompt:1,output:1},{id:'E',arrival:7,prompt:6,output:2}].map(Object.freeze));
const DEFAULT=Object.freeze({policy:'continuous',maxBatch:2,pageSize:4,pageCount:4});
const clone=x=>JSON.parse(JSON.stringify(x));
function integer(v,low,high,name){if(!Number.isSafeInteger(v)||v<low||v>high)throw new RangeError(name+' 必须是 '+low+'–'+high+' 的整数');}
function validate(config){
 const c={...DEFAULT,...config};if(!['serial','batch','continuous'].includes(c.policy))throw new RangeError('未知调度策略');
 integer(c.maxBatch,1,4,'最大batch');integer(c.pageSize,1,8,'每页位置数');integer(c.pageCount,1,32,'物理页数');
 if(!Array.isArray(c.trace)||c.trace.length<1||c.trace.length>8)throw new RangeError('请求trace必须有1–8条');
 const seen=new Set();c.trace=c.trace.map((r,index)=>{if(!r||typeof r!=='object'||typeof r.id!=='string'||!/^[A-Z][A-Z0-9_-]{0,7}$/.test(r.id)||seen.has(r.id))throw new RangeError('请求ID必须唯一，使用大写字母开头的1–8位字母/数字/_/-');seen.add(r.id);integer(r.arrival,0,60,'到达时刻');integer(r.prompt,1,16,'提示长度');integer(r.output,1,12,'输出长度');return {id:r.id,arrival:r.arrival,prompt:r.prompt,output:r.output,index};});return c;
}
function parseTrace(raw){if(!String(raw).trim())throw new RangeError('请求trace不能为空');let t;try{t=JSON.parse(raw);}catch(_){throw new RangeError('trace必须是JSON对象数组');}return validate({trace:t}).trace.map(({index,...r})=>r);}
function rank(kind){return kind==='finish'?0:kind==='arrival'?1:2;}
function enqueue(s,event){s.events.push({...event,sequence:s.nextSequence++});s.events.sort((a,b)=>a.time-b.time||rank(a.kind)-rank(b.kind)||a.sequence-b.sequence);}
function schedule(s){if(s.busy===null&&!s.events.some(e=>e.kind==='dispatch'&&e.time===s.now))enqueue(s,{kind:'dispatch',time:s.now});}
function terminal(r){return r.status==='complete'||r.status==='rejected';}
function memory(s){
 const active=s.requests.filter(r=>!terminal(r)&&r.status!=='pending'&&r.status!=='queued'),liveTokens=active.reduce((v,r)=>v+r.length,0),allocatedPages=s.owners.filter(x=>x!==null).length,committedPages=active.reduce((v,r)=>v+r.peakPages,0),internalSlots=allocatedPages*s.config.pageSize-liveTokens;
 return {liveTokens,allocatedPages,committedPages,freePages:s.config.pageCount-allocatedPages,freeCredits:s.config.pageCount-committedPages,internalSlots,payloadBytes:liveTokens*KV_ROW_BYTES,allocatedBytes:allocatedPages*s.config.pageSize*KV_ROW_BYTES,internalBytes:internalSlots*KV_ROW_BYTES,capacityBytes:s.config.pageCount*s.config.pageSize*KV_ROW_BYTES};
}
function peaks(s){const m=memory(s);for(const key of ['liveTokens','allocatedPages','committedPages','internalSlots','payloadBytes','allocatedBytes','internalBytes'])s.peak[key]=Math.max(s.peak[key],m[key]);}
function create(config={}){
 const c=validate({...config,trace:config.trace===undefined?TRACE:config.trace});
 const s={version:VERSION,config:c,signature:JSON.stringify(c),now:Math.min(...c.trace.map(r=>r.arrival)),requests:c.trace.map(r=>({...r,status:'pending',maxKV:r.prompt+r.output-1,peakPages:Math.ceil((r.prompt+r.output-1)/c.pageSize),length:0,pages:[],emissions:[],intervals:[],start:null,completion:null,rejection:null,reason:''})),owners:Array(c.pageCount).fill(null),events:[],nextSequence:0,busy:null,operations:[],log:[],count:0,done:false,peak:{liveTokens:0,allocatedPages:0,committedPages:0,internalSlots:0,payloadBytes:0,allocatedBytes:0,internalBytes:0}};
 for(const r of s.requests)enqueue(s,{kind:'arrival',time:r.arrival,id:r.id});return s;
}
function grow(s,r,target,actions){
 if(target>r.maxKV)throw new Error('KV位置超出请求上限');const wanted=Math.ceil(target/s.config.pageSize);
 while(r.pages.length<wanted){const physical=s.owners.indexOf(null);if(physical<0)throw new Error('资源守恒失败：缺少已承诺的页');const logical=r.pages.length;r.pages.push(physical);s.owners[physical]={id:r.id,logical};actions.push({kind:'allocate',id:r.id,logical,physical});}
 actions.push({kind:'bind',id:r.id,from:r.length,to:target});r.length=target;
}
function release(s,r,actions){for(const [logical,physical]of r.pages.entries()){if(!s.owners[physical]||s.owners[physical].id!==r.id)throw new Error('页所有权不匹配');s.owners[physical]=null;actions.push({kind:'free',id:r.id,logical,physical});}r.pages=[];r.length=0;}
function startOperation(s,kind,rows,actions){
 const duration=kind==='prefill'?2+rows.reduce((v,r)=>v+r.prompt,0):1+rows.length;
 const op={id:s.operations.length,kind,start:s.now,end:s.now+duration,ids:rows.map(r=>r.id),finished:false};
 for(const r of rows){r.status=kind;if(kind==='prefill'){r.start=s.now;grow(s,r,r.prompt,actions);}else grow(s,r,r.length+1,actions);r.intervals.push({kind,start:op.start,end:op.end,operation:op.id});}
 s.busy=op.id;s.operations.push(op);enqueue(s,{kind:'finish',time:op.end,operation:op.id});peaks(s);return op;
}
function dispatch(s,actions){
 if(s.busy!==null)throw new Error('禁止重叠启动操作');
 const active=s.requests.filter(r=>r.status==='ready').sort((a,b)=>a.index-b.index),limit=s.config.policy==='serial'?1:s.config.maxBatch,chosen=[];
 if(s.config.policy==='continuous'||!active.length){let committed=memory(s).committedPages;
  const queue=s.requests.filter(r=>r.status==='queued').sort((a,b)=>a.arrival-b.arrival||a.index-b.index);
  for(const r of queue){if(active.length+chosen.length>=limit)break;if(committed+r.peakPages>s.config.pageCount)break;chosen.push(r);committed+=r.peakPages;}
 }
 if(chosen.length)return startOperation(s,'prefill',chosen,actions);
 if(active.length)return startOperation(s,'decode',active,actions);
 if(s.requests.some(r=>r.status==='queued'))throw new Error('无在途请求但队首不能进入：调度死锁');return null;
}
function assertState(s){
 const seen=new Set();let count=0;for(const r of s.requests){if(r.pages.length!==Math.ceil(r.length/s.config.pageSize))throw new Error('页表与逻辑长度不匹配');for(const [logical,physical]of r.pages.entries()){if(seen.has(physical))throw new Error('物理页被重复占用');seen.add(physical);const owner=s.owners[physical];if(!owner||owner.id!==r.id||owner.logical!==logical)throw new Error('反向页表错误');count++;}if(terminal(r)&&r.pages.length)throw new Error('终止请求仍持有页');if(r.emissions.length>r.output)throw new Error('发射Token越界');}
 if(count!==s.owners.filter(x=>x!==null).length)throw new Error('存在孤儿页');const m=memory(s);if(m.freePages<0||m.freeCredits<0||m.internalSlots<0||m.allocatedPages>m.committedPages)throw new Error('页/承诺/载荷守恒错误');if(s.count>MAX_EVENTS)throw new Error('事件预算超限');return true;
}
function step(state){
 if(state.done)throw new RangeError('所有请求已终止');if(state.count>=MAX_EVENTS)throw new RangeError('事件预算256已到上限');
 const s=clone(state),event=s.events.shift();if(!event)throw new Error('非终止状态没有事件');s.now=event.time;const before=memory(s),actions=[];let detail='';
 if(event.kind==='arrival'){
  const r=s.requests.find(r=>r.id===event.id);
  if(r.peakPages>s.config.pageCount){r.status='rejected';r.rejection=s.now;r.reason='单请求峰值需要'+r.peakPages+'页，超过总容量'+s.config.pageCount+'页';detail=r.id+' 拒绝：'+r.reason;actions.push({kind:'reject',id:r.id});}
  else{r.status='queued';detail=r.id+' 到达并排队';}schedule(s);
 }else if(event.kind==='finish'){
  const op=s.operations[event.operation];if(s.busy!==op.id)throw new Error('操作结束身份错误');op.finished=true;s.busy=null;
  for(const id of op.ids){const r=s.requests.find(r=>r.id===id);r.emissions.push(s.now);actions.push({kind:'emit',id,number:r.emissions.length});if(r.emissions.length===r.output){r.status='complete';r.completion=s.now;release(s,r,actions);}else r.status='ready';}
  detail=op.kind+'结束并发射：'+op.ids.join(', ');schedule(s);
 }else if(event.kind==='dispatch'){
  const op=dispatch(s,actions);detail=op?op.kind+'启动：'+op.ids.join(', ')+'；区间['+op.start+','+op.end+']':'设备空闲，等待后续到达';
 }else throw new Error('未知事件');
 s.count++;peaks(s);s.done=s.events.length===0&&s.busy===null&&s.requests.every(terminal);
 s.log.push({index:s.count,time:s.now,kind:event.kind,detail,actions,before,after:memory(s)});assertState(s);return s;
}
function run(config={}){let s=create(config);while(!s.done)s=step(s);return s;}
function quantile(values,p){if(!Array.isArray(values)||values.some(v=>!Number.isFinite(v))||!Number.isFinite(p)||p<=0||p>1)throw new RangeError('分位数需要有限样本和0<p≤1');if(!values.length)return null;const sorted=values.slice().sort((a,b)=>a-b);return sorted[Math.ceil(p*sorted.length)-1];}
function requestStats(r){const first=r.emissions[0],last=r.emissions[r.emissions.length-1];return {id:r.id,status:r.status,arrival:r.arrival,queue:r.start===null?null:r.start-r.arrival,first:first===undefined?null:first,last:last===undefined?null:last,ttft:first===undefined?null:first-r.arrival,tpot:r.status==='complete'&&r.output>1?(last-first)/(r.output-1):null,e2e:r.status==='complete'?r.completion-r.arrival:null,emitted:r.emissions.length};}
function summary(s){
 const rows=s.requests.map(requestStats),completed=rows.filter(r=>r.status==='complete'),rejected=rows.filter(r=>r.status==='rejected'),start=Math.min(...s.requests.map(r=>r.arrival)),end=s.done?Math.max(...s.requests.map(r=>r.completion===null?r.rejection:r.completion)):s.now,window=end-start,tokens=rows.reduce((v,r)=>v+r.emitted,0),tpots=completed.filter(r=>r.tpot!==null).map(r=>r.tpot);
 return {window,tokens,ttftSamples:completed.length,tpotSamples:tpots.length,submitted:rows.length,completed:completed.length,rejected:rejected.length,throughput:window>0?tokens/window:null,requestThroughput:window>0?completed.length/window:null,ttftP50:quantile(completed.map(r=>r.ttft),.5),ttftP95:quantile(completed.map(r=>r.ttft),.95),e2eP95:quantile(completed.map(r=>r.e2e),.95),meanTPOT:tpots.length?tpots.reduce((u,v)=>u+v,0)/tpots.length:null,rows};
}
function compare(config={}){return ['serial','batch','continuous'].map(policy=>{const state=run({...config,policy});return {policy,state,summary:summary(state)};});}
const api={VERSION,MAX_EVENTS,KV_ROW_BYTES,TRACE,DEFAULT,validate,parseTrace,create,step,run,memory,assertState,quantile,requestStats,summary,compare};
if(typeof module==='object'&&module.exports)module.exports=api;root.InferenceThroughputCore=api;
})(typeof globalThis==='undefined'?this:globalThis);
