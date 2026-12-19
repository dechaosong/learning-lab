(function(root){
'use strict';
const VERSION='qinghe-comparison-v1', CUT=30, REQUEST=40, END=50;
const ITEMS=[
{id:'A',title:'畅销故事',available:0,text:[{version:'A1',event:5,visible:6,value:.1}]},
{id:'B',title:'旅行随笔',available:0,text:[{version:'B1',event:6,visible:7,value:.2}]},
{id:'C',title:'星空科普',available:0,text:[{version:'C1',event:7,visible:8,value:.9}]},
{id:'D',title:'实验手册',available:0,text:[{version:'D1',event:8,visible:9,value:.6}]},
{id:'E',title:'深海观察',available:0,text:[{version:'E1',event:9,visible:10,value:.3},{version:'E2',event:38,visible:55,value:1}]},
{id:'F',title:'城市图册',available:0,text:[{version:'F1',event:10,visible:11,value:0}]}];
const EVENTS=[{id:'H1',item:'A',time:10,visible:11,count:9},{id:'H2',item:'B',time:12,visible:13,count:8},{id:'H3',item:'C',time:15,visible:16,count:4},{id:'H4',item:'D',time:18,visible:19,count:3},{id:'H5',item:'E',time:20,visible:21,count:1},{id:'H6',item:'F',time:22,visible:23,count:2},{id:'L1',item:'C',time:44,visible:45,count:3},{id:'L2',item:'E',time:48,visible:49,count:9}];
const LABELS={C:1,E:1};
const LOGS={baseline:[8,9,10,10,11,11,12,12,13,30],cached:[9,10,11,11,12,12,13,13,14,35],call:[50,55,60,65,70,75,80,85,90,200]};
const copy=x=>JSON.parse(JSON.stringify(x));
function defaults(){return {k:3,alpha:.6,pool:'full',split:'fair',text:'asof',maturity:'closed',costMode:'cached',requests:1000};}
function decimal(value,name,min,max,integer){
 if(typeof value!=='number'&&typeof value!=='string')throw Error(name+'必须为有限数值。');
 if(typeof value==='string'&&!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim()))throw Error(name+'格式无效。');
 const n=Number(value);if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw Error(name+'范围为 '+min+'–'+max+(integer?'，且为整数。':'。'));return n;
}
function config(patch={}){
 if(!patch||typeof patch!=='object'||Array.isArray(patch))throw Error('配置必须是对象。');
 for(const key of Object.keys(patch))if(!Object.hasOwn(defaults(),key))throw Error('未知配置项：'+key);
 const c=Object.assign(defaults(),patch);c.k=decimal(c.k,'K',1,6,true);c.alpha=decimal(c.alpha,'α',0,1,false);c.requests=decimal(c.requests,'请求量',1,100000,true);
 for(const [key,values] of Object.entries({pool:['full','sampled','missing','empty'],split:['fair','mismatch'],text:['asof','future'],maturity:['closed','open'],costMode:['cached','online']}))if(!values.includes(c[key]))throw Error('无效设置：'+key);return c;
}
function train(cutoff){
 const rows=EVENTS.filter(x=>x.time<=cutoff&&x.visible<=cutoff).map(copy),counts=Object.fromEntries(ITEMS.map(x=>[x.id,0]));
 rows.forEach(x=>counts[x.item]+=x.count);const scale=Math.max(1,...Object.values(counts));return {cutoff,rows,counts,scale};
}
function rank(ids,scores){return ids.slice().sort((a,b)=>scores[b]-scores[a]||a.localeCompare(b,'en'));}
function metrics(order,labels,k){
 k=decimal(k,'K',1,6,true);if(!Array.isArray(order)||new Set(order).size!==order.length||order.some(id=>!ITEMS.some(x=>x.id===id)))throw Error('排序含重复或未知物品。');
 if(!labels||typeof labels!=='object'||Array.isArray(labels))throw Error('标签必须为对象。');
 for(const [id,y] of Object.entries(labels))if(!ITEMS.some(x=>x.id===id)||![0,1].includes(y))throw Error('标签必须为已知目录的二元值。');
 const positives=Object.values(labels).filter(x=>x===1).length,rows=order.map((id,i)=>({id,position:i+1,label:labels[id]||0,discount:1/Math.log2(i+2),contribution:i<k?(labels[id]||0)/Math.log2(i+2):0}));
 const hits=rows.slice(0,k).reduce((s,x)=>s+x.label,0),dcg=rows.reduce((s,x)=>s+x.contribution,0),idcg=Array.from({length:Math.min(k,positives)},(_,i)=>1/Math.log2(i+2)).reduce((s,x)=>s+x,0);
 return {k,effectiveK:Math.min(k,order.length),positives,hits,recall:positives?hits/positives:null,dcg,idcg,ndcg:idcg?dcg/idcg:null,rows};
}
function percentile(values,p){
 if(!Array.isArray(values)||!values.length||values.some(x=>!Number.isFinite(x)||x<0)||!Number.isFinite(p)||p<=0||p>1)throw Error('分位数需要非空非负日志及 0<p≤1。');
 const sorted=values.slice().sort((a,b)=>a-b);return sorted[Math.ceil(p*sorted.length)-1];
}
function costs(mode='cached',requests=1000){
 if(!['cached','online'].includes(mode))throw Error('成本模式无效。');requests=decimal(requests,'请求量',1,100000,true);
 const base=LOGS.baseline.slice(),times=LOGS.cached.map((x,i)=>x+(mode==='online'?LOGS.call[i]:0)),stats=x=>({p50:percentile(x,.5),p95:percentile(x,.95),mean:x.reduce((a,b)=>a+b,0)/x.length});
 const offline=mode==='cached'?6000:0,serving=stats(times);
 return {mode,requests,logs:times.map((time,i)=>({id:'R'+(i+1),baseline:base[i],rank:LOGS.cached[i],call:mode==='online'?LOGS.call[i]:0,time})),baseline:stats(base),enhanced:serving,offline,amortized:offline/requests,workPerRequest:serving.mean+offline/requests,offlineCalls:mode==='cached'?6:0,onlineCalls:mode==='online'?requests:0,cachedValues:mode==='cached'?6:0};
}
function run(patch={}){
 const c=config(patch),baseline=train(CUT),enhanced=train(c.split==='mismatch'?60:CUT),eligible=ITEMS.filter(x=>x.available<=REQUEST).map(x=>x.id);
 let pool=eligible.slice();if(c.pool==='sampled')pool=['C','E','F'];if(c.pool==='missing')pool=pool.filter(id=>id!=='E');if(c.pool==='empty')pool=[];
 const pending=c.maturity==='open'&&c.pool==='sampled';if(pending)pool=[];
 const baseScores={},mixedScores={},features=ITEMS.map(item=>{
 const asof=item.text.filter(t=>t.event<=REQUEST&&t.visible<=REQUEST).at(-1),chosen=c.text==='future'?item.text.at(-1):asof;
 const b=enhanced.counts[item.id]/enhanced.scale,s=c.alpha*chosen.value+(1-c.alpha)*b;
 baseScores[item.id]=baseline.counts[item.id]/baseline.scale;mixedScores[item.id]=s;
 return {id:item.id,title:item.title,version:chosen.version,event:chosen.event,visible:chosen.visible,semantic:chosen.value,behavior:b,baseline:baseScores[item.id],mixed:s,leaked:chosen.event>REQUEST||chosen.visible>REQUEST};
 });
 const baseOrder=rank(pool,baseScores),enhancedOrder=rank(pool,mixedScores),closed=c.maturity==='closed';
 const reasons=[];if(c.split==='mismatch')reasons.push('增强方法使用截止60的记录，基线截止30；L1/L2晚于请求40。');if(features.some(x=>x.leaked))reasons.push('E2在55才可见，晚于请求40；文本事件38并不代表当时可读。');if(!closed)reasons.push('观察至49，标签窗口(40,50]未成熟，暂停指标。');if(pending)reasons.push('基于完整标签构造的离线采样池暂不冻结。');
 const scoreBase=closed?metrics(baseOrder,LABELS,c.k):null,scoreEnhanced=closed?metrics(enhancedOrder,LABELS,c.k):null;
 return {version:VERSION,config:c,query:{id:'Q1',user:'U1',at:REQUEST,end:END,observed:closed?50:49,labels:copy(LABELS)},baseline,enhanced,eligible,pool,pending,features,baseOrder,enhancedOrder,scoreBase,scoreEnhanced,reasons,valid:closed&&c.split==='fair'&&!features.some(x=>x.leaked),scope:c.pool==='sampled'?'标签辅助构造的固定小候选集；不是全目录估计':c.pool==='missing'?'有召回遗漏的五项池；完整正例分母不变':c.pool==='empty'?'空候选池；返回空列表并按完整任务判分':'六项全目录',cost:costs(c.costMode,c.requests)};
}
function makeState(){return {config:defaults(),stage:0,result:null};}
function configure(state,patch){state.stage=0;state.result=null;state.config=config(patch);return state;}
function advance(state,full=false){const r=run(state.config);state.result=r;state.stage=full?4:Math.min(4,state.stage+1);return state;}
const api={VERSION,defaults,config,train,rank,metrics,percentile,costs,run,makeState,configure,advance};
Object.defineProperties(api,{ITEMS:{get:()=>copy(ITEMS)},EVENTS:{get:()=>copy(EVENTS)},LABELS:{get:()=>copy(LABELS)},LOGS:{get:()=>copy(LOGS)}});
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.RecommendationComparison=api;
if(typeof document==='undefined')return;
const $=id=>document.getElementById(id);if(!$('rcNext'))return;let state=makeState();
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(x,d=6)=>x===null?'未定义':Number(x).toFixed(d).replace(/\.?0+$/,'');
const table=(head,rows)=>'<table class="matrix-table"><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
function read(){return {k:$('rcK').value,alpha:$('rcAlpha').value,pool:$('rcPool').value,split:$('rcSplit').value,text:$('rcText').value,maturity:$('rcMaturity').value,costMode:$('rcCostMode').value,requests:$('rcRequests').value};}
function fill(c){for(const [key,id] of Object.entries({k:'rcK',alpha:'rcAlpha',pool:'rcPool',split:'rcSplit',text:'rcText',maturity:'rcMaturity',costMode:'rcCostMode',requests:'rcRequests'}))$(id).value=c[key];}
function bars(r){const entries=[['基线 Recall',r.scoreBase&&r.scoreBase.recall],['增强 Recall',r.scoreEnhanced&&r.scoreEnhanced.recall],['基线 NDCG',r.scoreBase&&r.scoreBase.ndcg],['增强 NDCG',r.scoreEnhanced&&r.scoreEnhanced.ndcg]];return entries.map(([name,value],i)=>'<div class="rc-bar"><span>'+name+'</span><div class="rc-track"><i class="'+(i%2?'enhanced':'')+'" style="width:'+((value===null?0:value)*100)+'%"></i></div><b>'+fmt(value)+'</b></div>').join('');}
function render(){
 for(let i=1;i<=4;i++)$('rcPanel'+i).hidden=state.stage<i||!state.result;
 $('rcStage').textContent=state.stage+'/4 · '+['冻结比较设置','核对输入版本和时间','同候选独立排序','按完整任务标签判分','并列报告合成成本'][state.stage];$('rcNext').disabled=state.stage===4;
 const r=state.result;if(!r){$('rcSummary').textContent='更改设置会隐藏旧结果。点击下一步或完整运行，冻结本次公开协议。';return;}
 $('rcSummary').textContent=r.version+' · '+r.scope+'；同一请求Q1@40、标签窗口(40,50]、K='+r.config.k+'、α='+r.config.alpha+'；同分按字母ID。'+(r.valid?'本次时序与双方训练输入一致；结果仅描述本合成任务。':'仅作诊断：'+r.reasons.join(' '));
 $('rcTraining').innerHTML=table(['方法','训练截止','记录','计数A/B/C/D/E/F','归一化除数'],[['行为基线',r.baseline.cutoff,r.baseline.rows.map(x=>x.id).join('、'),Object.values(r.baseline.counts).join('/'),r.baseline.scale],['人工语义增强',r.enhanced.cutoff,r.enhanced.rows.map(x=>x.id).join('、'),Object.values(r.enhanced.counts).join('/'),r.enhanced.scale]]);
 $('rcFeatures').innerHTML=table(['物品','文本版本','内容时刻','可见时刻','人工语义值','状态'],r.features.map(x=>[x.id+' '+x.title,x.version,x.event,x.visible,x.semantic,x.leaked?'越过请求时间':'请求前可见']));
 $('rcCandidate').textContent=r.pending?'观察 49 → 等待标签成熟 → 暂停构造采样池':
  (r.config.pool==='sampled'?'观察 50 → 成熟正例 C、E → 加入 F → 离线采样池：':'候选：')+(r.pool.join('、')||'空')+'。'+(r.pending?'未成熟标签不能用来冻结采样候选。':'完整任务正例始终为C/E；标签仅用于判分或已标明的离线采样，排序函数不读标签。');
 $('rcScores').innerHTML=table(['候选','基线 b','增强所用 b','人工语义 m','融合 αm+(1−α)b'],r.features.filter(x=>r.pool.includes(x.id)).map(x=>[x.id,fmt(x.baseline),fmt(x.behavior),fmt(x.semantic),fmt(x.mixed)]));
 $('rcOrders').innerHTML='<p><b>基线：</b>'+esc(r.baseOrder.join(' → ')||'空列表')+'</p><p><b>增强：</b>'+esc(r.enhancedOrder.join(' → ')||'空列表')+'</p>';
 $('rcBars').innerHTML=r.pending?'<p>观察到 49，采样池尚未冻结。</p>':
  '<p>候选 '+r.pool.length+' 项，K='+r.config.k+'，实际取 '+Math.min(r.pool.length,r.config.k)+' 项。</p>'+bars(r);
 $('rcMetrics').innerHTML=r.scoreBase?table(['方法','Top-K','命中/完整正例数','Recall','DCG','IDCG','NDCG'],[['基线',r.baseOrder.slice(0,r.config.k).join('、')||'空',r.scoreBase.hits+'/'+r.scoreBase.positives,fmt(r.scoreBase.recall),fmt(r.scoreBase.dcg),fmt(r.scoreBase.idcg),fmt(r.scoreBase.ndcg)],['增强',r.enhancedOrder.slice(0,r.config.k).join('、')||'空',r.scoreEnhanced.hits+'/'+r.scoreEnhanced.positives,fmt(r.scoreEnhanced.recall),fmt(r.scoreEnhanced.dcg),fmt(r.scoreEnhanced.idcg),fmt(r.scoreEnhanced.ndcg)]]):'<p>标签尚未成熟；不填零、不补标签、不计算指标。</p>';
 $('rcTerms').innerHTML=r.scoreBase?table(['方法','位置','物品','二元标签','折扣','计入DCG'],[['基线',r.scoreBase],['增强',r.scoreEnhanced]].flatMap(([name,s])=>s.rows.map(x=>[name,x.position,x.id,x.label,fmt(x.discount),fmt(x.contribution)]))):'';
 $('rcMetricNote').textContent=r.scoreBase?'完整正例分母=2；IDCG使用完整任务的正例，即使E被候选过滤也不缩小分母。当前是单请求示例，没有总体置信区间或真实业务结论。':'等待观察到时刻 50 后，才能按本页标准评分。';
 const c=r.cost;$('rcCostSummary').innerHTML=table(['方法','合成p50 / ms','合成p95 / ms','合成平均在线时长 / ms'],[['基线',c.baseline.p50,c.baseline.p95,c.baseline.mean],['增强',c.enhanced.p50,c.enhanced.p95,c.enhanced.mean]])+'<p>本版本服务 '+c.requests+' 次请求：离线预处理 '+c.offline+' 服务工作毫秒，摊销 '+fmt(c.amortized,3)+' /请求；在线均值+摊销='+fmt(c.workPerRequest,3)+' 工作毫秒/请求。离线调用 '+c.offlineCalls+' 次，在线调用 '+c.onlineCalls+' 次；缓存 '+c.cachedValues+' 个合成标量。</p>';
 const ordered=key=>c.logs.map(row=>row[key]).sort((a,b)=>a-b).map((ms,i)=>
  i===9?'<mark>第 10 项 '+ms+' ms</mark>':ms).join(' → ');
 $('rcLogs').innerHTML='<p>基线升序 '+ordered('baseline')+'</p><p>增强升序 '+ordered('time')+'</p>'+table(['请求','基线合成时长/ms','增强排序/ms','增强在线语言阶段/ms','增强合成在线时长/ms'],c.logs.map(x=>[x.id,x.baseline,x.rank,x.call,x.time]));
 $('rcCostNote').textContent='全部数字来自公开合成日志；p95 取升序第 ceil(0.95×10)=10 项，恰好是最大值，不是实测延迟。离线摊销不加进请求p95；不估算真实费用、显存或并发吞吐。切换成本架构不改变本页固定分数。';
}
function invalidate(){state.stage=0;state.result=null;$('rcError').textContent='';try{state.config=config(read());$('rcNext').disabled=false;$('rcRun').disabled=false;}catch(e){$('rcError').textContent=e.message;$('rcNext').disabled=true;$('rcRun').disabled=true;}render();if($('rcError').textContent)$('rcNext').disabled=true;}
function execute(full){try{state.config=config(read());advance(state,full);$('rcError').textContent='';render();}catch(e){state.stage=0;state.result=null;render();$('rcError').textContent=e.message;}}
['rcK','rcAlpha','rcRequests'].forEach(id=>$(id).addEventListener('input',invalidate));['rcPool','rcSplit','rcText','rcMaturity','rcCostMode'].forEach(id=>$(id).addEventListener('change',invalidate));
$('rcNext').addEventListener('click',()=>execute(false));$('rcRun').addEventListener('click',()=>execute(true));$('rcReset').addEventListener('click',()=>{state=makeState();fill(state.config);$('rcRun').disabled=false;$('rcError').textContent='';render();});
$('rcFutureDemo').addEventListener('click',()=>{state=makeState();state.config.text='future';fill(state.config);$('rcRun').disabled=false;execute(true);});
$('rcSampleDemo').addEventListener('click',()=>{state=makeState();state.config.pool='sampled';fill(state.config);$('rcRun').disabled=false;execute(true);});
fill(state.config);render();
})(typeof globalThis!=='undefined'?globalThis:window);
