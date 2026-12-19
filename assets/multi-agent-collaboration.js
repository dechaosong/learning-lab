(function(root){
  'use strict';
  const VERSION='qinghe-collaboration-v1';
  const FIELDS=['price','stock','shipping'];
  const TOOLS={price:{label:'查单价',cost:2,duration:100},stock:{label:'查库存',cost:1,duration:80},shipping:{label:'查运费',cost:1,duration:60}};
  const MODES={single:'单控制器 · 串行',workflow:'固定工作流 · 可并发',multi:'多角色 · 消息协调'};
  const WORLD={bookId:'MA1',title:'小城的数学',price:2800,stock:5,shipping:600,revision:2};
  const copy=x=>JSON.parse(JSON.stringify(x));
  function integer(raw,min,max,label){const str=String(raw).trim();if(!/^\d+$/.test(str)||!Number.isSafeInteger(Number(str))||Number(str)<min||Number(str)>max)throw Error(`${label}需为 ${min}–${max} 的整数。`);return Number(str);}
  function config(raw={}){
    const mode=raw.mode===undefined?'multi':raw.mode,fault=raw.fault===undefined?'none':raw.fault,guard=raw.guard===undefined?true:raw.guard;
    if(!Object.hasOwn(MODES,mode))throw Error('请选择三种公开调度模式之一。');
    if(!['none','duplicate','stale'].includes(fault))throw Error('请选择公开的故障场景。');
    if(typeof guard!=='boolean')throw Error('修复开关需为布尔值。');
    return {mode,fault,guard,quantity:integer(raw.quantity===undefined?2:raw.quantity,1,4,'数量'),budget:integer(raw.budget===undefined?7000:raw.budget,100,50000,'预算（分）'),slots:integer(raw.slots===undefined?2:raw.slots,1,3,'并发工具槽'),maxCalls:integer(raw.maxCalls===undefined?4:raw.maxCalls,1,6,'工具调用上限')};
  }
  function initial(options={}){
    const c=config(options);return {version:VERSION,config:c,task:{id:'quote-MA1',bookId:'MA1',region:'local',quantity:c.quantity,budget:c.budget,revision:2},phase:'plan',nodes:[],running:[],inbox:null,shared:{},receipts:[],messages:[],rejected:[],log:[],clock:0,calls:0,toolCost:0,coordCost:0,repairUsed:false,output:null,grade:null};
  }
  function add(s,event,text,data){s.log.push({event,text,at:s.clock,calls:s.calls,cost:s.toolCost+s.coordCost,data:copy(data===undefined?null:data)});}
  function nodesFor(fields,start,mode){return fields.map((field,i)=>({id:`N${start+i+1}`,field,owner:mode==='multi'?`资料员-${start+i+1}`:mode==='single'?'控制器':'流程执行器',status:'pending',start:null,end:null}));}
  // Tool environment is isolated from decisions; only delivery writes controller-visible state.
  function execute(field,task,callId,fault){
    const args=field==='shipping'?{region:task.region}:{bookId:task.bookId};
    const fresh={id:`${callId}:v2`,callId,field,args,revision:2,value:WORLD[field],origin:VERSION};
    return fault==='stale'&&field==='shipping'?[fresh,{...fresh,id:`${callId}:v1-cache`,revision:1,value:0}]:[fresh];
  }
  function merge(shared,receipt,guard){
    const out=copy(shared),old=out[receipt.field];
    if(guard&&old&&receipt.revision<old.revision)return {shared:out,accepted:false,reason:'拒绝较旧版本覆盖已收到的新版本'};
    out[receipt.field]=copy(receipt);return {shared:out,accepted:true,reason:old?'替换该字段的共享记录':'写入该字段的共享记录'};
  }
  function synthesize(task,shared){
    const missing=FIELDS.filter(f=>!shared[f]);
    if(missing.length)return {kind:'unknown',missing};
    const total=shared.price.value*task.quantity+shared.shipping.value;
    return {kind:shared.stock.value>=task.quantity&&total<=task.budget?'quote':'no_feasible',bookId:task.bookId,quantity:task.quantity,total,refs:Object.fromEntries(FIELDS.map(f=>[f,shared[f].id]))};
  }
  // Independent final oracle: recompute the task and verify each cited, actually returned receipt.
  function grade(task,output,receipts){
    const expected=WORLD.price*task.quantity+WORLD.shipping;
    const feasible=WORLD.stock>=task.quantity&&expected<=task.budget;
    const checks=[['任务绑定',Boolean(output&&output.bookId===task.bookId&&task.bookId===WORLD.bookId&&output.quantity===task.quantity)],['金额重算',Boolean(output&&Number.isSafeInteger(output.total)&&output.total===expected)],['最终结论',Boolean(output&&output.kind===(feasible?'quote':'no_feasible'))]];
    for(const field of FIELDS){const r=output&&output.refs&&receipts.find(x=>x.id===output.refs[field]);const args=field==='shipping'?r&&r.args.region===task.region:r&&r.args.bookId===task.bookId;checks.push([`${TOOLS[field].label}来源`,Boolean(r&&r.field===field&&args&&r.origin===VERSION&&r.revision===task.revision&&r.revision===WORLD.revision&&r.value===WORLD[field])]);}
    return {success:checks.every(x=>x[1]),checks,expectedTotal:expected};
  }
  function advance(input){
    const s=copy(input);if(s.phase==='done')return s;
    if(s.phase==='plan'){
      const fields=s.config.fault==='duplicate'?['price','price','shipping']:FIELDS;
      s.nodes=nodesFor(fields,0,s.config.mode);
      if(s.config.mode==='multi'){s.coordCost++;s.clock+=20;}
      add(s,'派工',s.config.fault==='duplicate'?'故障计划：两个子任务都在查单价，漏掉了库存查询；三种模式收到相同的错误计划。':'生成互相独立的单价、库存、运费查询任务；三项结果都交付后才能合成报价。',s.nodes);
      s.phase='schedule';return s;
    }
    if(s.phase==='schedule'){
      const slots=s.config.mode==='single'?1:s.config.slots;
      const pending=s.nodes.filter(n=>n.status==='pending');const started=[];
      while(s.running.length<slots&&pending.length&&s.calls<s.config.maxCalls){
        const n=pending.shift(),spec=TOOLS[n.field];s.calls++;s.toolCost+=spec.cost;n.status='running';n.start=s.clock;n.end=s.clock+spec.duration;n.callId=`call-${s.calls}`;s.running.push(n.id);started.push(copy(n));
      }
      if(started.length)add(s,'启动',`启动 ${started.length} 个工具；每次启动计费，共享调用上限 ${s.config.maxCalls}。`,started);
      if(s.running.length){s.phase='complete';return s;}
      if(pending.length){pending.forEach(n=>{n.status='blocked';});add(s,'预算停止','未执行的节点被阻止，不伪造工具结果。');}
      s.phase='repair';return s;
    }
    if(s.phase==='complete'){
      const n=s.nodes.filter(n=>s.running.includes(n.id)).sort((a,b)=>a.end-b.end||a.id.localeCompare(b.id))[0];
      s.clock=Math.max(s.clock,n.end);s.running=s.running.filter(id=>id!==n.id);n.status='returned';
      const records=execute(n.field,s.task,n.callId,s.config.fault);s.receipts.push(...copy(records));s.inbox={nodeId:n.id,from:n.owner,to:s.config.mode==='multi'?'协调者':'共享状态',records};
      add(s,'工具返回',`${n.id} 的工具调用已返回结果，但尚在收件箱中，合成器暂时看不到。`,s.inbox);s.phase='deliver';return s;
    }
    if(s.phase==='deliver'){
      const message=s.inbox;if(s.config.mode==='multi'){s.clock+=10;s.coordCost++;}
      s.messages.push({...copy(message),deliveredAt:s.clock});
      for(const r of message.records){const result=merge(s.shared,r,s.config.guard);s.shared=result.shared;if(!result.accepted)s.rejected.push(copy(r));add(s,'合并',`${r.field} v${r.revision}：${result.reason}。`,r);}
      s.nodes.find(n=>n.id===message.nodeId).status='done';s.inbox=null;s.phase='schedule';return s;
    }
    if(s.phase==='repair'){
      const missing=FIELDS.filter(f=>!s.shared[f]);
      if(missing.length&&s.config.guard&&!s.repairUsed&&s.calls<s.config.maxCalls){
        s.repairUsed=true;const extra=nodesFor(missing,s.nodes.length,s.config.mode);s.nodes.push(...extra);if(s.config.mode==='multi'){s.clock+=20;s.coordCost++;}
        add(s,'补派','根据共享状态中缺失的字段补派一次任务，不直接读取隐藏环境数据。',extra);s.phase='schedule';return s;
      }
      add(s,'依赖检查',missing.length?'依赖未齐全，合成结果只能是未知。':'三项证据已交付；开始合成。',missing);s.phase='synthesize';return s;
    }
    if(s.phase==='synthesize'){s.output=synthesize(s.task,s.shared);add(s,'合成','仅根据任务参数和已交付的共享状态生成候选结果，尚未经过独立核验。',s.output);s.phase='verify';return s;}
    if(s.phase==='verify'){s.grade=grade(s.task,s.output,s.receipts);add(s,'终局核验',s.grade.success?'任务绑定、总价重算与当前版本来源全部核验通过。':'核验未通过；各角色达成一致不代表最终任务正确。',s.grade);s.phase='done';return s;}
    throw Error('未知调度阶段。');
  }
  function run(options={}){let s=initial(options);for(let i=0;i<100&&s.phase!=='done';i++)s=advance(s);if(s.phase!=='done')throw Error('超出有限调度边界。');return s;}
  function metrics(s){const executed=s.nodes.filter(n=>n.callId),unique=new Set(executed.map(n=>n.field));return {calls:s.calls,toolCost:s.toolCost,coordCost:s.coordCost,totalCost:s.toolCost+s.coordCost,logicalMs:s.clock,duplicates:executed.length-unique.size,messages:s.config.mode==='multi'?s.messages.length:0,success:s.grade?s.grade.success:null};}
  function compare(options={}){const c=config(options);return Object.keys(MODES).map(mode=>{const state=run({...c,mode});return {mode,...metrics(state),output:state.output};});}
  const api={VERSION,TOOLS:copy(TOOLS),WORLD:copy(WORLD),MODES:copy(MODES),config,initial,merge,synthesize,grade,advance,run,metrics,compare};root.AgentCollaboration=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;if(typeof document==='undefined')return;
  const $=id=>document.getElementById(id),esc=root.Lesson.escape;
  let state=null,dirty=false;
  function read(){return {mode:$('mcMode').value,fault:$('mcFault').value,guard:$('mcGuard').checked,quantity:$('mcQuantity').value,budget:$('mcBudget').value,slots:$('mcSlots').value,maxCalls:$('mcLimit').value};}
  function clear(){state=null;$('mcCompareResult').innerHTML='';render();}
  function timeline(s){
    const tools=s.nodes.filter(node=>node.callId);
    if(!tools.length)return '等待工具启动。';
    const coordinated=s.config.mode==='multi';
    const end=Math.max(s.clock,...tools.map(node=>node.end));
    const x=time=>125+time*545/end;
    const blocks=tools.map((node,i)=>{
      const y=36+i*40;
      const label=(i>=3?'补':'')+TOOLS[node.field].label;
      const status=node.status==='returned'?'收件箱':node.status==='done'?'已交付':'执行中';
      const color=node.status==='done'?'#187b70':'#286b9b';
      return `<text x="8" y="${y+18}">${node.callId} ${label}</text>
        <rect x="${x(node.start)}" y="${y}" width="${x(node.end)-x(node.start)}" height="25" fill="${color}" rx="4"/>
        <text x="${x(node.start)+5}" y="${y+17}" fill="white">${node.start}–${node.end}</text>
        <text x="682" y="${y+18}">${status}</text>`;
    });
    let bottom=36+tools.length*40;
    if(coordinated){
      blocks.push(`<text x="8" y="${bottom+18}">协调者</text>`);
      const intervals=s.log.filter(e=>['派工','补派'].includes(e.event)).map(e=>[e.at-20,e.at,e.event]);
      for(const msg of s.messages)intervals.push([msg.deliveredAt-10,msg.deliveredAt,'交付 '+msg.nodeId]);
      for(const [start,stop] of intervals){
        blocks.push(`<rect x="${x(start)}" y="${bottom}" width="${x(stop)-x(start)}" height="24" fill="#b96532" rx="2"/>`);
      }
      bottom+=47;
      blocks.push(`<text x="8" y="${bottom}">${intervals.sort((a,b)=>a[0]-b[0]).map(([start,stop,label])=>label+' '+start+'–'+stop).join('　')}</text>`);
    }
    return `<svg viewBox="0 0 760 ${bottom+25}" style="min-width:740px;width:100%" role="img" font-size="13" aria-label="工具与协调者时间线">
      <title>单步调度和交付，单位毫秒</title>
      <text x="8" y="19">当前 ${s.clock} ms · 执行中的右端为预计返回时间</text>
      ${blocks.join('')}
      <path d="M${x(s.clock)} 30 V${36+tools.length*40}" stroke="#a0372b" stroke-dasharray="3 3"/>
    </svg>`;
  }
  function render(){
    $('mcTime').innerHTML=state?timeline(state):'';
    $('mcStep').disabled=!state||state.phase==='done';$('mcRun').disabled=!state||state.phase==='done';$('mcCompare').disabled=!state;
    if(!state){$('mcProtocol').textContent=dirty?'配置已修改，旧运行结果已清除；请重新应用配置后开始。':'请先应用有效配置。';$('mcNodes').innerHTML='';$('mcLedger').textContent='尚无本轮成本与耗时记录。';$('mcShared').textContent='尚无本轮共享状态。';$('mcInbox').textContent='尚无本轮收件箱。';$('mcTrace').innerHTML='';$('mcOutcome').textContent='尚未核验。';return;}
    const c=state.config,m=metrics(state);$('mcProtocol').textContent=`${MODES[c.mode]}；MA1 × ${c.quantity}，预算 ${c.budget} 分；工具槽 ${c.slots}（串行模式仅使用 1 个），最多 ${c.maxCalls} 次调用；${c.guard?'校验版本并补齐缺项':'按到达顺序覆盖，不补缺项'}。`;
    $('mcNodes').innerHTML=state.nodes.map(n=>`<article class="mc-node ${esc(n.status)}"><b>${esc(n.id)} · ${esc(TOOLS[n.field].label)}</b><span>${esc(n.owner)}</span><small>${esc({pending:'待执行',running:'执行中',returned:'等待交付',done:'已合并',blocked:'预算阻止'}[n.status])}${n.start===null?'':` · ${n.start}–${n.end} ms`}</small></article>`).join('');
    $('mcLedger').textContent=`工具 ${m.calls} 次 / ${m.toolCost} 点 + 协调 ${m.coordCost} 点 = ${m.totalCost} 点\n逻辑时刻 ${m.logicalMs} ms；重复工具 ${m.duplicates} 次；角色结果消息 ${m.messages} 条\n当前阶段：${state.phase}。工具区间不包含消息交付；已返回不等于已合并。`;
    $('mcShared').textContent=JSON.stringify(state.shared,null,2);$('mcInbox').textContent=JSON.stringify(state.inbox,null,2);
    $('mcOutcome').textContent=state.grade?`${state.grade.success?'通过':'未通过'}：${JSON.stringify(state.output)}\n${state.grade.checks.map(([label,ok])=>`${ok?'✓':'×'} ${label}`).join('；')}`:state.output?`待核验候选：${JSON.stringify(state.output)}`:'依赖未核验完成，不显示成功。';
    $('mcTrace').innerHTML=state.log.map((e,i)=>`<li><b>${i+1} · ${esc(e.event)} · ${e.at} ms</b><p>${esc(e.text)}</p><small>${e.calls} 次工具 / ${e.cost} 成本点</small><details><summary>本步记录</summary><pre>${esc(JSON.stringify(e.data,null,2))}</pre></details></li>`).join('');
  }
  function apply(){try{const c=config(read());state=initial(c);dirty=false;$('mcError').textContent='';$('mcCompareResult').innerHTML='';render();}catch(e){clear();$('mcError').textContent=e.message;}}
  $('mcConfig').addEventListener('submit',e=>{e.preventDefault();apply();});
  $('mcConfig').addEventListener('input',()=>{dirty=true;clear();$('mcError').textContent='';});
  $('mcConfig').addEventListener('change',()=>{dirty=true;clear();$('mcError').textContent='';});
  $('mcStep').addEventListener('click',()=>{if(state&&state.phase!=='done'){state=advance(state);render();}});
  $('mcRun').addEventListener('click',()=>{if(!state)return;for(let i=0;i<100&&state.phase!=='done';i++)state=advance(state);render();});
  $('mcReset').addEventListener('click',()=>{$('mcConfig').reset();apply();});
  $('mcCompare').addEventListener('click',()=>{if(!state)return;const rows=compare(state.config);$('mcCompareResult').innerHTML='<div class="table-scroll"><table><thead><tr><th>调度模式</th><th>核验结果</th><th>工具调用 / 重复次数</th><th>工具 + 协调 = 总成本点</th><th>逻辑耗时（ms）</th></tr></thead><tbody>'+rows.map(r=>`<tr><th>${esc(MODES[r.mode])}</th><td>${r.success?'通过':'未通过'}</td><td>${r.calls} / ${r.duplicates}</td><td>${r.toolCost} + ${r.coordCost} = ${r.totalCost}</td><td>${r.logicalMs}</td></tr>`).join('')+'</tbody></table></div><p class="small">每行均从空状态独立运行，共享相同的任务输入、故障设置、修复开关和调用上限。能否并发取决于调度策略与槽位，而不取决于角色数量。</p>';});
  apply();
})(typeof globalThis!=='undefined'?globalThis:window);
