(function(root){
  'use strict';
  const VERSION='qinghe-memory-v1',TASK_ID='quote-M1',RESERVED=12;
  const KEYS=['bookId','quantity','budgetCents','priceCents','shippingCents','stock'];
  const LABELS={bookId:'书号',quantity:'数量/本',budgetCents:'含运费预算/分',priceCents:'单价/分',shippingCents:'每单运费/分',stock:'库存/本'};
  const clone=x=>JSON.parse(JSON.stringify(x));
  function freeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}
  const RECORDS=freeze([
    {id:'E1',version:VERSION,role:'user',units:6,text:'请报 M1 两本的价格，含运费预算 75 元；只报价，不下单。',facts:{bookId:'M1',quantity:2,budgetCents:7500}},
    {id:'E2',version:VERSION,role:'tool',units:5,text:'目录 M1：每本 35 元，每单运费 8 元；库存 3 本。仅本教学快照有效。',facts:{priceCents:3500,shippingCents:800,stock:3}},
    {id:'E3',version:VERSION,role:'assistant',units:4,text:'封面颜色不改变本题书号；这条是闲聊记录。',facts:{}},
    {id:'E4',version:VERSION,role:'user',units:4,text:'先不讨论封面，介绍一下书店的阅读角。',facts:{}},
    {id:'E5',version:VERSION,role:'assistant',units:4,text:'阅读角介绍结束；本题没有新增报价事实。',facts:{}}
  ]);
  function integer(raw,min,max,label){if((typeof raw!=='number'&&typeof raw!=='string')||String(raw).trim()===''||!/^\d+$/.test(String(raw).trim())||!Number.isSafeInteger(Number(raw))||Number(raw)<min||Number(raw)>max)throw Error(`${label}须为 ${min}–${max} 的整数。`);return Number(raw);}
  function config(raw={}){const strategy=raw.strategy===undefined?'recent':raw.strategy,query=raw.query===undefined?'all':raw.query;if(!['recent','summary','retrieve'].includes(strategy))throw Error('未知上下文选择方式。');if(!['all','request','quote'].includes(query))throw Error('未知检索字段。');return {strategy,query,window:integer(raw.window===undefined?24:raw.window,12,80,'总窗口'),topK:integer(raw.topK===undefined?2:raw.topK,1,2,'检索条数')};}
  function ledger(records){const values={},origins={};for(const r of records)for(const [k,v] of Object.entries(r.facts)){values[k]=v;origins[k]=r.id;}return {values,origins};}
  function makeSummary(records,kind='faithful'){
    if(!['faithful','lossy','distorted'].includes(kind))throw Error('未知摘要方式。');
    const {values,origins}=ledger(records);if(KEYS.some(k=>values[k]===undefined))throw Error('原始 E1/E2 不齐，不能重新生成摘要；请先恢复完整快照。');
    const claims=clone(values),sources=clone(origins);
    if(kind==='lossy'){delete claims.shippingCents;delete claims.stock;delete sources.shippingCents;delete sources.stock;}
    if(kind==='distorted')claims.budgetCents=9000;
    return {kind,units:kind==='lossy'?5:8,claims,sources};
  }
  function initial(){const records=clone(RECORDS);return {schemaVersion:1,datasetVersion:VERSION,taskId:TASK_ID,records,summary:makeSummary(records)};}
  function restart(){return {schemaVersion:1,datasetVersion:VERSION,taskId:TASK_ID,records:[],summary:null};}
  function summaryBlock(summary){return {id:'S',kind:'summary',units:summary.units,text:'摘要（'+summary.kind+'）',facts:clone(summary.claims),sources:clone(summary.sources)};}
  function originalBlock(record){return {...clone(record),kind:'original',sources:Object.fromEntries(Object.keys(record.facts).map(k=>[k,record.id]))};}
  function selectContext(state,raw={}){
    const c=config(raw),available=c.window-RESERVED,blocks=[],skipped=[];let used=0;
    if(c.strategy==='recent'){
      for(let i=state.records.length-1;i>=0;i--){const r=state.records[i];if(used+r.units>available){skipped.push(...state.records.slice(0,i+1).map(x=>x.id));break;}blocks.unshift(originalBlock(r));used+=r.units;}
    }else if(c.strategy==='summary'){
      if(state.summary){if(state.summary.units<=available){blocks.push(summaryBlock(state.summary));used=state.summary.units;}else skipped.push('S');}
    }else{
      const desired=c.query==='request'?KEYS.slice(0,3):c.query==='quote'?KEYS.slice(3):KEYS;
      const ranked=state.records.map((record,index)=>({record,index,matches:desired.filter(k=>Object.hasOwn(record.facts,k)).length})).filter(x=>x.matches>0).sort((a,b)=>b.matches-a.matches||a.index-b.index).slice(0,c.topK);
      for(const {record} of ranked){if(used+record.units<=available){blocks.push(originalBlock(record));used+=record.units;}else skipped.push(record.id);}
    }
    return {config:c,reserved:RESERVED,available,used,remaining:available-used,blocks,skipped};
  }
  // This rule receives only selected blocks. It never reads the process state or RECORDS.
  function infer(blocks){
    const facts={},conflicts=[];for(const b of blocks)for(const [k,v] of Object.entries(b.facts)){if(Object.hasOwn(facts,k)&&facts[k]!==v)conflicts.push(k);facts[k]=v;}
    const missing=KEYS.filter(k=>!Object.hasOwn(facts,k)||facts[k]===null);
    if(missing.length||conflicts.length)return {complete:false,facts,missing,conflicts,totalCents:null,withinBudget:null,inStock:null};
    const totalCents=facts.priceCents*facts.quantity+facts.shippingCents;
    if(!Number.isSafeInteger(totalCents))throw Error('报价计算不是安全整数。');
    return {complete:true,facts,missing,conflicts,totalCents,withinBudget:totalCents<=facts.budgetCents,inStock:facts.stock>=facts.quantity};
  }
  function auditSources(state,blocks){
    const checks=[];for(const b of blocks)for(const [key,value] of Object.entries(b.facts)){
      const sourceId=b.sources[key],source=state.records.find(r=>r.id===sourceId);
      const status=!source?'missing':!Object.hasOwn(source.facts,key)?'missing':source.facts[key]!==value?'conflict':'verified';
      checks.push({key,value,sourceId:sourceId||null,status,original:source&&Object.hasOwn(source.facts,key)?source.facts[key]:null});
    }return checks;
  }
  function analyze(state,options={}){const context=selectContext(state,options),answer=infer(context.blocks),checks=auditSources(state,context.blocks);return {context,answer,checks,confirmed:answer.complete&&checks.length>0&&checks.every(x=>x.status==='verified')};}
  function ownKeys(value,allowed,label){if(value===null||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==allowed.length||allowed.some(k=>!Object.hasOwn(value,k)))throw Error(label+' 字段不符合快照格式规范。');}
  function validateSummary(s){
    if(s===null)return;
    ownKeys(s,['kind','units','claims','sources'],'摘要');if(!['faithful','lossy','distorted'].includes(s.kind)||s.units!==(s.kind==='lossy'?5:8))throw Error('摘要类型或槽位数无效。');
    if(!s.claims||typeof s.claims!=='object'||Array.isArray(s.claims)||!s.sources||typeof s.sources!=='object'||Array.isArray(s.sources))throw Error('摘要事实和来源必须是对象。');
    const keys=Object.keys(s.claims);if(!keys.length||keys.some(k=>!KEYS.includes(k))||Object.keys(s.sources).length!==keys.length)throw Error('摘要含未知字段或来源数量不匹配。');
    for(const k of keys){const v=s.claims[k];if(!Object.hasOwn(s.sources,k)||!RECORDS.some(r=>r.id===s.sources[k]))throw Error('摘要来源 ID 无效。');if(v===null)continue;if(k==='bookId'){if(v!=='M1')throw Error('本案例仅允许书号 M1。');}else if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0||v>1000000||k==='quantity'&&(v<1||v>5)||k==='stock'&&v>20)throw Error('摘要数值类型或范围无效。');}
  }
  function validateState(s){
    ownKeys(s,['schemaVersion','datasetVersion','taskId','records','summary'],'快照');
    if(s.schemaVersion!==1||s.datasetVersion!==VERSION||s.taskId!==TASK_ID)throw Error('快照版本或任务 ID 不匹配。');
    if(!Array.isArray(s.records)||s.records.length>RECORDS.length)throw Error('原始记录列表无效。');
    const ids=new Set();let last=-1;
    for(const r of s.records){const index=RECORDS.findIndex(x=>x.id===r?.id);if(index<0||ids.has(r.id)||index<=last)throw Error('原始记录 ID 重复、未知或顺序错误。');ids.add(r.id);last=index;const canonical=RECORDS[index];ownKeys(r,['id','version','role','units','text','facts'],'原始记录');if(r.version!==canonical.version||r.role!==canonical.role||r.units!==canonical.units||r.text!==canonical.text||!r.facts||typeof r.facts!=='object'||Array.isArray(r.facts)||Object.keys(r.facts).length!==Object.keys(canonical.facts).length||Object.entries(canonical.facts).some(([k,v])=>!Object.hasOwn(r.facts,k)||r.facts[k]!==v))throw Error('原始记录与本章固定数据不一致。');}
    validateSummary(s.summary);return s;
  }
  function serialize(state,scope='full'){if(!['full','summary'].includes(scope))throw Error('未知保存范围。');validateState(state);if(scope==='summary'&&!state.summary)throw Error('没有可保存的摘要。');return JSON.stringify({...clone(state),records:scope==='summary'?[]:clone(state.records)},null,2);}
  function restore(raw){if(typeof raw!=='string'||!raw.trim()||raw.length>50000)throw Error('请提供非空且不超过 50000 字符的快照 JSON。');let s;try{s=JSON.parse(raw);}catch(_){throw Error('快照 JSON 无法解析。');}return clone(validateState(s));}
  function nextStage(n){return Math.min(4,Math.max(0,Number.isInteger(n)?n:0)+1);}
  const api={VERSION,TASK_ID,RESERVED,RECORDS,KEYS,LABELS,config,ledger,makeSummary,initial,restart,selectContext,infer,auditSources,analyze,serialize,restore,nextStage};
  root.AgentMemory=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof document==='undefined'||!document.getElementById('amLab'))return;
  const $=id=>document.getElementById(id),el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);return n;};
  let state=initial(),stage=0,comparison=false;
  function opts(){return {strategy:$('amStrategy').value,window:$('amWindow').value,topK:$('amTopK').value,query:$('amQuery').value};}
  function desc(a){if(!a.answer.complete)return '信息不足：缺 '+a.answer.missing.map(k=>LABELS[k]).join('、')+(a.answer.conflicts.length?'；可见事实有冲突':'');return `${a.answer.totalCents} 分；${a.answer.withinBudget?'在可见预算内':'超过可见预算'}；${a.answer.inStock?'库存足够':'库存不足'}。${a.confirmed?'原始来源复核通过。':'尚不能确认：来源缺失或摘要与原文冲突。'}`;}
  function table(parent,headers,rows){const wrap=el('div');wrap.className='table-scroll';const t=el('table'),head=el('thead'),hr=el('tr');headers.forEach(x=>hr.append(el('th',x)));head.append(hr);t.append(head);const body=el('tbody');rows.forEach(row=>{const tr=el('tr');row.forEach(v=>tr.append(el('td',v)));body.append(tr);});t.append(body);wrap.append(t);parent.append(wrap);}
  function invalidateView(message){
    stage=0;comparison=false;$('amStage').textContent='0/4 · 配置无效，等待修正';
    ['amNext','amBack','amAll','amCompare'].forEach(id=>{$(id).disabled=true;});
    ['amStatePanel','amContextPanel','amAnswerPanel','amSourcePanel','amComparison'].forEach(id=>{$(id).hidden=true;});
    ['amSelection','amAnswer','amConclusion'].forEach(id=>{$(id).textContent='';});
    ['amVisible','amSources','amComparison'].forEach(id=>$(id).replaceChildren());
    $('amCounts').textContent='当前配置无效，旧窗口配额与结果已失效；运行状态及快照未改变。';$('amError').textContent=message;
  }
  function render(){
    let a;try{a=analyze(state,opts());$('amError').textContent='';}catch(e){invalidateView(e.message);return;}
    const ctx=a.context;$('amStage').textContent=`${stage}/4 · ${['等待推进','查看系统记录','组装可见上下文','仅据可见内容计算','核对原始来源'][stage]}`;$('amNext').disabled=stage===4;$('amBack').disabled=stage===0;
    $('amAll').disabled=false;$('amCompare').disabled=false;
    $('amLedger').textContent=JSON.stringify({taskId:state.taskId,originalRecordIds:state.records.map(r=>r.id),originalFacts:ledger(state.records),summary:state.summary},null,2);
    $('amCounts').textContent=`原始记录 ${state.records.length} 条；摘要 ${state.summary?'1':'0'} 条；窗口 ${ctx.config.window} − 指令 4 − 当前问题 4 − 输出预留 4 = 历史容量 ${ctx.available}；本次装入 ${ctx.used}，空余 ${ctx.remaining}。`;
    ['amStatePanel','amContextPanel','amAnswerPanel','amSourcePanel'].forEach((id,i)=>{$(id).hidden=stage<i+1;});
    const visible=$('amVisible');visible.replaceChildren();if(!ctx.blocks.length)visible.append(el('p','没有历史块进入本次上下文。'));
    for(const block of ctx.blocks){const item=el('div');item.className='am-memory-card';item.append(el('strong',`${block.id} · ${block.units} 槽位 · ${block.kind==='summary'?'派生摘要':'原始记录'}`),el('p',block.text),el('pre',JSON.stringify(block.facts,null,2)));visible.append(item);}
    $('amSelection').textContent=`已选：${ctx.blocks.map(b=>b.id).join('、')||'无'}；因容量被排除：${ctx.skipped.join('、')||'无'}。检索按字段交集排序，匹配数并列时按原记录顺序；前 k 条再按容量装入。`;
    $('amAnswer').textContent=a.answer.complete?`${a.answer.facts.priceCents} × ${a.answer.facts.quantity} + ${a.answer.facts.shippingCents} = ${a.answer.totalCents} 分；可见预算 ${a.answer.facts.budgetCents} 分。候选判断：${a.answer.withinBudget?'预算满足':'超过预算'}，${a.answer.inStock?'库存满足':'库存不足'}。`:'候选规则暂停计算：'+a.answer.missing.map(k=>LABELS[k]).join('、')+' 未进入上下文；未知不能补为 0。';
    const source=$('amSources');source.replaceChildren();table(source,['字段','可见值','引用来源','原文值','检查'],a.checks.map(x=>[LABELS[x.key],x.value===null?'null':x.value,x.sourceId||'无',x.original===null?'未知':x.original,{verified:'一致',conflict:'冲突',missing:'来源缺失或未含此字段'}[x.status]]));
    $('amConclusion').textContent=desc(a);
    $('amComparison').hidden=!comparison;if(comparison){const out=$('amComparison');out.replaceChildren(el('h4','同一系统状态与窗口，只更换选择策略'));table(out,['策略','已选记录','槽位','候选与来源检查'],['recent','summary','retrieve'].map(strategy=>{const x=analyze(state,{...opts(),strategy});return [{recent:'最近历史',summary:'当前摘要',retrieve:'原文检索'}[strategy],x.context.blocks.map(b=>b.id).join('、')||'无',x.context.used,desc(x)];}));out.append(el('p','此处对比的是三种选择策略在当前状态与窗口下的差异；检索列沿用当前字段设置与 top-k，原文缺失也不会被悄悄补齐。'));}
  }
  function guarded(fn){try{fn();render();}catch(e){$('amError').textContent=e.message;}}
  $('amNext').addEventListener('click',()=>guarded(()=>{config(opts());stage=nextStage(stage);}));$('amBack').addEventListener('click',()=>{stage=Math.max(0,stage-1);render();});
  $('amAll').addEventListener('click',()=>guarded(()=>{config(opts());stage=4;}));
  ['amStrategy','amQuery','amTopK','amWindow'].forEach(id=>$(id).addEventListener('change',()=>{stage=0;render();}));
  $('amWindow').addEventListener('input',()=>{stage=0;render();});
  $('amSummaryKind').addEventListener('change',()=>{try{const summary=makeSummary(state.records,$('amSummaryKind').value);state={...state,summary};stage=0;render();}catch(e){$('amSummaryKind').value=state.summary?.kind||'faithful';$('amError').textContent=e.message;}});
  $('amCompare').addEventListener('click',()=>{comparison=!comparison;render();});
  $('amSaveFull').addEventListener('click',()=>guarded(()=>{$('amSnapshot').value=serialize(state,'full');$('amStorageStatus').textContent='已编码当前状态，原始记录 '+state.records.length+' 条，摘要 '+(state.summary?1:0)+' 条。'+(state.records.length?'':'没有原文可供核实。');}));
  $('amSaveSummary').addEventListener('click',()=>guarded(()=>{$('amSnapshot').value=serialize(state,'summary');$('amStorageStatus').textContent='只编码摘要；来源 ID 仍在，但原始记录未写入这份快照。';}));
  $('amRestart').addEventListener('click',()=>{state=restart();stage=0;$('amStorageStatus').textContent='运行中的原始记录与摘要已清空；固定案例标识和页面外置文本框仍保留。真实刷新可能丢失快照。';render();});
  $('amRestore').addEventListener('click',()=>guarded(()=>{const restored=restore($('amSnapshot').value);state=restored;stage=0;$('amSummaryKind').value=state.summary?.kind||'faithful';const ids=[...new Set(Object.values(state.summary?.sources||{}))];
    const available=ids.filter(id=>state.records.some(record=>record.id===id));
    $('amStorageStatus').textContent=`恢复完成。摘要来源 ID：${ids.join('、')||'无'} ｜ 可读原文：${available.join('、')||'无'}。原文还需逐字段核对。`;}));
  $('amReset').addEventListener('click',()=>{state=initial();stage=0;comparison=false;$('amStrategy').value='recent';$('amWindow').value='24';$('amTopK').value='2';$('amQuery').value='all';$('amSummaryKind').value='faithful';$('amSnapshot').value='';$('amStorageStatus').textContent='未保存模拟快照。';render();});
  render();
})(typeof globalThis!=='undefined'?globalThis:window);
