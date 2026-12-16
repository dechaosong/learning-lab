(function(root){
'use strict';
if(typeof document==='undefined')return;const C=root.InferenceThroughputCore,$=id=>document.getElementById(id);if(!$('ipLab'))return;
const esc=root.Lesson.escape,fmt=x=>x===null?'未定义':Number(x.toFixed(6)).toString(),names={serial:'串行',batch:'固定batch',continuous:'continuous batching'},statuses={pending:'未到达',queued:'排队',prefill:'Prefill中',decode:'Decode中',ready:'等待下一次操作',complete:'完成',rejected:'拒绝'};
let state=null,comparison=null;
function table(headers,rows,label){return '<div class="table-scroll" tabindex="0" role="region" aria-label="'+esc(label)+'"><table class="matrix-table"><caption>'+esc(label)+'</caption><thead><tr>'+headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+(typeof v === 'object' && v?.peakButton ? v.peakButton : esc(v))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';}
function read(){const number=id=>{const raw=$(id).value.trim();if(!raw)throw new Error('配置不能为空');return Number(raw);};return C.validate({policy:$('ipPolicy').value,maxBatch:number('ipBatch'),pageSize:number('ipPageSize'),pageCount:number('ipPages'),trace:C.parseTrace($('ipTrace').value)});}
function clear(){$('ipSnapshot').innerHTML='';state=null;comparison=null;$('ipResults').hidden=true;$('ipCompare').hidden=true;$('ipComparison').innerHTML='';$('ipError').textContent='';$('ipStep').disabled=false;$('ipRun').disabled=false;$('ipStatus').textContent='配置已编辑，旧调度与对照失效；下一次从相同trace空状态重新开始。';}
function bar(x,y,w,kind,label){return '<rect x="'+x+'" y="'+y+'" width="'+Math.max(.8,w)+'" height="22" class="ip-'+kind+'"><title>'+esc(label)+'</title></rect>';}
function timeline(s){
 const horizon=Math.max(1,s.now,...s.config.trace.map(r=>r.arrival),...s.operations.map(o=>o.end)),left=85,unit=830/horizon,height=85+s.requests.length*55;
 let svg='<svg viewBox="0 0 960 '+height+'" role="img" aria-label="请求调度时间线：横轴合成时间u，逐行请求"><title>真实离散事件产生的区间与Token发射时刻</title>';
 for(let tick=0;tick<=8;tick++){const t=horizon*tick/8,x=left+t*unit;svg+='<line x1="'+x+'" x2="'+x+'" y1="24" y2="'+(height-35)+'" class="ip-gridline"/><text x="'+x+'" y="18" text-anchor="middle">'+fmt(t)+'</text>';}
 s.requests.forEach((r,i)=>{const y=42+i*55,end=r.completion===null?(r.rejection===null?s.now:r.rejection):r.completion;svg+='<text x="12" y="'+(y+16)+'">'+esc(r.id)+'</text>';
  if(r.arrival<=s.now){svg+=bar(left+r.arrival*unit,y,(Math.max(r.arrival,end)-r.arrival)*unit,'waiting',r.id+' 已到达后的等待区间底色');const until=r.start===null?end:r.start;svg+=bar(left+r.arrival*unit,y,(until-r.arrival)*unit,'queue',r.id+' 排队');}
  r.intervals.forEach(op=>{svg+=bar(left+op.start*unit,y,(op.end-op.start)*unit,op.kind,r.id+' '+op.kind+' ['+op.start+','+op.end+']（进行中时右端为已知计划结束）');});
  svg+='<path d="M '+(left+r.arrival*unit)+' '+(y+27)+' l -4 7 h 8 z" class="ip-arrival"/>';
  r.emissions.forEach((t,j)=>{svg+='<circle cx="'+(left+t*unit)+'" cy="'+(y+11)+'" r="4" class="ip-token"><title>'+esc(r.id)+' Token '+(j+1)+' @ '+t+'u</title></circle>';});if(r.status==='rejected')svg+='<text x="'+(left+r.arrival*unit+8)+'" y="'+(y+16)+'" class="ip-reject-text">拒绝</text>';
 });return svg+'<text x="915" y="'+(height-9)+'" text-anchor="end">合成时间 u；每次运行按实际窗口重新缩放</text></svg>';
}
function pageGrid(s) {
  return s.owners.map((owner,p)=>{if(!owner)return '<div class="ip-page free"><b>物理页 '+p+'</b><span>空闲</span></div>';const r=s.requests.find(r=>r.id===owner.id),used=Math.max(0,Math.min(s.config.pageSize,r.length-owner.logical*s.config.pageSize));return '<div class="ip-page"><b>物理页 '+p+'</b><span>'+esc(owner.id)+'：逻辑页 '+owner.logical+'</span><span>使用 '+used+' / '+s.config.pageSize+' 槽</span></div>';}).join('');
}

function peakCell(run, key, index) {
  const value = run.peak[key];
  const event = run.log.find(e => e.after[key] === value && e.kind === 'dispatch');
  if (!event || !value) return String(value);
  return `<button type="button" class="btn" data-run="${index}" data-event="${event.index}">${value} B · ${event.time}u · ${esc(event.detail.split('启动')[0])} 派发后</button>`;
}

$('ipComparison').addEventListener('click', event => {
  const button = event.target.closest('button[data-event]');
  if (!button || !comparison) return;
  const run = comparison[Number(button.dataset.run)].state;
  let snapshot = C.create(run.config);
  while (snapshot.count < Number(button.dataset.event)) snapshot = C.step(snapshot);
  const m = C.memory(snapshot);
  $('ipSnapshot').innerHTML = `<p>${names[run.config.policy]}，${snapshot.now}u，${esc(snapshot.log.at(-1).detail)}。
    载荷 ${m.payloadBytes} B + 空槽 ${m.internalBytes} B = 分配 ${m.allocatedBytes} B。</p>
    <div class="ip-timeline" tabindex="0">${timeline(snapshot)}</div><div class="ip-pages">${pageGrid(snapshot)}</div>`;
});
function render(){
 if(!state)return;const s=state,m=C.memory(s),sum=C.summary(s);$('ipResults').hidden=false;$('ipStep').disabled=s.done;$('ipRun').disabled=s.done;
 $('ipStatus').textContent=C.VERSION+' · '+names[s.config.policy]+' · 事件 '+s.count+'/'+C.MAX_EVENTS+' · t='+s.now+'u · '+(s.done?'全部请求已完成或明确拒绝':s.busy===null?'设备空闲 / 等待派发':'正在执行 '+s.operations[s.busy].kind+'，计划t='+s.operations[s.busy].end+'结束');
 $('ipMetrics').textContent='截至当前已发射 '+sum.tokens+' Token；完成 '+sum.completed+'/'+sum.submitted+'；拒绝 '+sum.rejected+'。窗口 '+sum.window+'u，输出吞吐 '+fmt(sum.throughput)+' Token/u（合成）。仅完成请求 TTFT p50='+fmt(sum.ttftP50)+'u，p95='+fmt(sum.ttftP95)+'u（n='+sum.ttftSamples+'）；端到端p95='+fmt(sum.e2eP95)+'u；定义了TPOT的完成请求平均='+fmt(sum.meanTPOT)+'u/间隔（n='+sum.tpotSamples+'）。';
 $('ipTimeline').innerHTML=timeline(s);
 const intervals=(r,kind)=>r.intervals.filter(o=>o.kind===kind).map(o=>'['+o.start+','+o.end+']').join(' ')||'—';
 $('ipRequests').innerHTML=table(['请求/状态','到达','排队u','Prefill区间','Decode区间','Token发射时刻','TTFT u','TPOT u/间隔','完成延迟u'],s.requests.map((r,i)=>{const a=sum.rows[i];return [r.id+' / '+statuses[r.status]+(r.reason?'；'+r.reason:''),r.arrival,fmt(a.queue),intervals(r,'prefill'),intervals(r,'decode'),r.emissions.join(', ')||'尚无',fmt(a.ttft),fmt(a.tpot),fmt(a.e2e)];}),'真实请求记录；进行中请求TPOT留空为未定义');
 $('ipMemory').textContent='当前KV位置 '+m.liveTokens+'，理论载荷 '+m.payloadBytes+' B；已分配 '+m.allocatedPages+'/'+s.config.pageCount+' 页 = '+m.allocatedBytes+' B；页内空槽 '+m.internalSlots+' = '+m.internalBytes+' B；物理空闲 '+m.freePages+' 页。已承诺峰值额度 '+m.committedPages+' 页，未承诺额度 '+m.freeCredits+' 页。KV池容量 '+m.capacityBytes+' B。各项独立峰值：载荷 '+s.peak.payloadBytes+' B、页分配 '+s.peak.allocatedBytes+' B、页内空槽 '+s.peak.internalBytes+' B、承诺 '+s.peak.committedPages+' 页；这些峰值不保证发生在同刻。';
 $('ipPageGrid').innerHTML=pageGrid(s);
 $('ipPageTable').innerHTML=table(['请求','已登记KV位置','逻辑页→物理页','峰值额度（活动时）'],s.requests.map(r=>[r.id,r.length,r.pages.map((p,i)=>i+'→'+p).join(', ')||'无',!['pending','queued','complete','rejected'].includes(r.status)?r.peakPages:0]),'页表与所有权；不创建Token向量或GPU内存');
 const action=a=>a.kind==='allocate'?a.id+' 分配 L'+a.logical+'→P'+a.physical:a.kind==='free'?a.id+' 释放 P'+a.physical:a.kind==='bind'?a.id+' 登记KV ['+a.from+','+a.to+')':a.kind==='emit'?a.id+' 发射#'+a.number:a.id+' 拒绝';
 $('ipEvents').innerHTML=table(['序号','时刻u','事件','实际动作','事件后页/载荷'],s.log.map(e=>[e.index,e.time,e.detail,e.actions.map(action).join('；')||'无页动作',e.after.allocatedPages+'页 / '+e.after.payloadBytes+' B']),'全部实际事件日志（有界256）');
}
function execute(full){try{const c=read(),signature=JSON.stringify(c);if(!state||state.signature!==signature){if(state){comparison=null;$('ipCompare').hidden=true;$('ipComparison').innerHTML='';}state=C.create(c);}if(full){while(!state.done)state=C.step(state);}else if(!state.done)state=C.step(state);$('ipError').textContent='';render();}catch(e){state=null;$('ipResults').hidden=true;$('ipStep').disabled=false;$('ipRun').disabled=false;$('ipError').textContent=e.message;$('ipStatus').textContent='未运行：修复配置后重试。';}}
function compare(){try{$('ipSnapshot').innerHTML='';const c=read();comparison=C.compare(c);$('ipComparison').innerHTML=table(['策略','完成/拒绝','窗口u','输出Token/u（合成）','TTFT p50/p95 u','TPOT均值u/间隔（样本数）','峰值KV载荷','峰值页分配','峰值页内空槽'],comparison.map((r,index)=>{const a=r.summary;return [names[r.policy],a.completed+'/'+a.rejected,a.window,fmt(a.throughput),fmt(a.ttftP50)+' / '+fmt(a.ttftP95),fmt(a.meanTPOT)+'（n='+a.tpotSamples+'）',...['payloadBytes','allocatedBytes','internalBytes'].map(key => ({peakButton:peakCell(r.state,key,index)}))];}),'同一trace、容量与batch上限；三次独立空状态完整运行');$('ipCompare').hidden=false;$('ipError').textContent='';}catch(e){comparison=null;$('ipCompare').hidden=true;$('ipComparison').innerHTML='';$('ipError').textContent=e.message;}}
function reset(){for(const [id,v]of Object.entries({ipPolicy:'continuous',ipBatch:'2',ipPageSize:'4',ipPages:'4'}))$(id).value=v;$('ipTrace').value=JSON.stringify(C.TRACE,null,2);clear();$('ipStatus').textContent='默认trace已恢复；尚未处理事件。无后台任务。';}
$('ipStep').addEventListener('click',()=>execute(false));$('ipRun').addEventListener('click',()=>execute(true));$('ipReset').addEventListener('click',reset);$('ipCompareRun').addEventListener('click',compare);
$('ipRejectDemo').addEventListener('click',()=>{reset();$('ipPages').value='1';clear();$('ipStatus').textContent='容量挑战：总共1页。先预测哪些请求会在到达时拒绝，再运行。';});
for(const id of ['ipPolicy','ipBatch','ipPageSize','ipPages','ipTrace'])for(const event of ['input','change'])$(id).addEventListener(event,clear);
reset();
})(typeof globalThis==='undefined'?this:globalThis);
