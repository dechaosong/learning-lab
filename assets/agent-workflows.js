(function (root) {
  'use strict';
  const VERSION = 'qinghe-workflow-v1';
  const BOOKS = [
    {id:'bk-01',title:'数学入门',topic:'math',priceCents:3200,stock:3,rank:3},
    {id:'bk-02',title:'概率小故事',topic:'math',priceCents:2400,stock:5,rank:2},
    {id:'bk-03',title:'数据小实验',topic:'data',priceCents:2800,stock:2,rank:3},
    {id:'bk-04',title:'进阶数学',topic:'math',priceCents:4800,stock:2,rank:1}
  ];
  const SCENARIOS = {normal:'正常库存',stock:'首选书缺货',timeout:'首次报价超时',impossible:'低预算示例（预填 25 元）',repeat:'错误策略：反复搜索'};
  const copy = x => JSON.parse(JSON.stringify(x));
  const money = cents => (cents / 100).toFixed(2);
  function cents(raw) {
    const value=String(raw).trim();
    if(!/^\d+(?:\.\d{1,2})?$/.test(value)) throw Error('预算需填写非负金额，最多两位小数。');
    const [whole,fraction='']=value.split('.'), n=Number(whole)*100+Number(fraction.padEnd(2,'0'));
    if(!Number.isSafeInteger(n)||n>1000000) throw Error('教学预算范围为 0–10000 元。');
    return n;
  }
  function integer(raw,min,max,label) {
    if(String(raw).trim()===''||!Number.isInteger(Number(raw))||Number(raw)<min||Number(raw)>max) throw Error(`${label}必须为 ${min}–${max} 的整数。`);
    return Number(raw);
  }
  function create(options={}) {
    const mode=options.mode===undefined?'adaptive':options.mode;
    const scenario=options.scenario===undefined?'normal':options.scenario;
    if(!['fixed','adaptive'].includes(mode))throw Error('未知控制方式。');
    if(!Object.hasOwn(SCENARIOS,scenario))throw Error('未知场景。');
    const topic=options.topic===undefined?'math':options.topic;
    if(!['math','data','art'].includes(topic))throw Error('未知主题。');
    const budgetCents=cents(options.budget===undefined?(scenario==='impossible'?25:40):options.budget);
    const quantity=integer(options.quantity===undefined?1:options.quantity,1,5,'数量');
    const maxCalls=integer(options.maxCalls===undefined?4:options.maxCalls,1,8,'调用预算');
    const world={version:VERSION,shippingCents:800,books:copy(BOOKS)};
    if(scenario==='stock'){const first=world.books.filter(b=>b.topic===topic).sort((a,b)=>b.rank-a.rank||a.id.localeCompare(b.id))[0];if(first)first.stock=0;}
    return {version:VERSION,mode,scenario,task:{topic,budgetCents,quantity},maxCalls,world,
      phase:'decide',steps:0,decisions:0,calls:0,observations:[],action:null,pending:null,
      trace:[],done:false,outcome:null,result:null,check:null,seen:[],stagnant:0};
  }
  // Controller inputs intentionally exclude the world and future tool outputs.
  function decide(view) {
    const {task,mode,scenario,observations}=view;
    const searches=observations.filter(o=>o.tool==='search'&&o.result.ok);
    if(!searches.length||scenario==='repeat')return {kind:'tool',tool:'search',args:{topic:task.topic},reason:scenario==='repeat'?'故障规则无视已有搜索结果，再次搜索。':'尚无候选；先查询指定主题的目录。'};
    const candidates=searches[searches.length-1].result.items;
    if(!candidates.length)return {kind:'stop',code:'no_candidates',reason:'目录返回空候选；不能编造书籍。'};
    const choices=mode==='fixed'?candidates.slice(0,1):candidates;
    for(const item of choices){
      const quotes=observations.filter(o=>o.tool==='quote'&&o.args.id===item.id&&o.args.quantity===task.quantity);
      if(!quotes.length)return {kind:'tool',tool:'quote',args:{id:item.id,quantity:task.quantity},reason:`候选 ${item.id} 尚无报价与库存证据。`};
      const latest=quotes[quotes.length-1].result;
      if(!latest.ok){
        if(mode==='adaptive'&&latest.error==='timeout'&&quotes.length<2)return {kind:'tool',tool:'quote',args:{id:item.id,quantity:task.quantity},reason:'观察到首次超时；按公开规则最多重试一次。'};
        if(mode==='fixed')return {kind:'stop',code:'tool_error',reason:'固定链在报价失败处停止；此基线没有重试分支。'};
        continue;
      }
      if(latest.stock>=task.quantity&&latest.totalCents<=task.budgetCents)return {kind:'finish',result:{id:item.id,quantity:task.quantity,totalCents:latest.totalCents},reason:'已有同一书籍和数量的有效报价；提出完成，仍须独立检查。'};
      if(mode==='fixed')return {kind:'stop',code:'first_rejected',reason:'首个候选未满足库存或总预算；固定链交给人工处理。'};
    }
    const unresolved=choices.some(item=>{
      const quotes=observations.filter(o=>o.tool==='quote'&&o.args.id===item.id&&o.args.quantity===task.quantity);
      return !quotes.length||!quotes[quotes.length-1].result.ok;
    });
    return {kind:'stop',code:unresolved?'unresolved':'no_feasible',reason:unresolved?'仍有报价失败，现有证据不足以宣布无可行书籍。':'已检查目录中所有候选；本次约束下没有可行报价。'};
  }
  function execute(world,action,history,scenario){
    if(!action||action.kind!=='tool')throw Error('需要有效工具动作。');
    if(action.tool==='search'){
      if(!['math','data','art'].includes(action.args.topic))return {ok:false,error:'invalid_topic'};
      return {ok:true,version:world.version,items:world.books.filter(b=>b.topic===action.args.topic).sort((a,b)=>b.rank-a.rank||a.id.localeCompare(b.id)).map(({id,title,topic,rank})=>({id,title,topic,rank}))};
    }
    if(action.tool==='quote'){
      const b=world.books.find(b=>b.id===action.args.id),q=action.args.quantity;
      if(!b||!Number.isInteger(q)||q<1||q>5)return {ok:false,error:'invalid_args'};
      if(scenario==='timeout'&&!history.some(o=>o.tool==='quote'))return {ok:false,error:'timeout'};
      return {ok:true,version:world.version,id:b.id,quantity:q,priceCents:b.priceCents,shippingCents:world.shippingCents,totalCents:b.priceCents*q+world.shippingCents,stock:b.stock};
    }
    return {ok:false,error:'unknown_tool'};
  }
  function verify(task,result,world,observations){
    const b=result&&world.books.find(b=>b.id===result.id);
    const evidence=Boolean(b&&observations.some(o=>o.tool==='quote'&&o.args&&o.args.id===result.id&&o.args.quantity===result.quantity&&o.result.ok&&o.result.version===world.version&&o.result.id===result.id&&o.result.quantity===result.quantity&&o.result.totalCents===result.totalCents&&o.result.priceCents===b.priceCents&&o.result.shippingCents===world.shippingCents&&o.result.stock===b.stock));
    const gates=[
      {label:'主题匹配',pass:Boolean(b&&b.topic===task.topic)},
      {label:'数量一致',pass:Boolean(result&&result.quantity===task.quantity)},
      {label:'库存足够',pass:Boolean(b&&b.stock>=task.quantity)},
      {label:'金额重算一致',pass:Boolean(b&&Number.isSafeInteger(result.totalCents)&&result.totalCents===b.priceCents*task.quantity+world.shippingCents)},
      {label:'含运费未超预算',pass:Boolean(result&&Number.isSafeInteger(result.totalCents)&&result.totalCents>=0&&result.totalCents<=task.budgetCents)},
      {label:'有本轮匹配报价',pass:evidence}
    ];
    return {ok:gates.every(g=>g.pass),gates};
  }
  function step(input){
    if(input.done)return copy(input);
    const s=copy(input),phase=s.phase;
    s.steps++;
    const log=(kind,text,data)=>s.trace.push({step:s.steps,kind,text,data:data===undefined?null:copy(data)});
    const stop=(code,text)=>{s.done=true;s.outcome=code;s.phase='done';log('停止',text);};
    if(phase==='decide'){
      s.decisions++;
      s.action=decide({task:s.task,mode:s.mode,scenario:s.scenario,observations:s.observations});
      if(s.action.kind==='tool'&&s.calls>=s.maxCalls){stop('budget','下一步需要工具，但调用预算已用完。尚未获得完成证据。');return s;}
      log('选择',s.action.reason,s.action);
      if(s.action.kind==='stop'){s.done=true;s.outcome=s.action.code;s.phase='done';}
      else s.phase=s.action.kind==='finish'?'verify':'act';
    }else if(phase==='act'){
      if(s.calls>=s.maxCalls){stop('budget','调用预算已用完，未执行新工具。');return s;}
      s.calls++;
      s.pending={callId:`call-${s.calls}`,tool:s.action.tool,args:copy(s.action.args),result:execute(s.world,s.action,s.observations,s.scenario)};
      log('执行',`${s.pending.callId} 执行 ${s.action.tool}；结果尚未写入观察。`,s.pending);
      s.phase='observe';
    }else if(phase==='observe'){
      if(!s.pending)throw Error('缺少本步执行结果。');
      s.observations.push(copy(s.pending));
      const signature=JSON.stringify({tool:s.pending.tool,args:s.pending.args,result:s.pending.result});
      if(s.seen.includes(signature))s.stagnant++;else{s.seen.push(signature);s.stagnant=0;}
      log('观察',`按 ${s.pending.callId} 将结果写入状态；下一次决策才能使用。`,s.pending.result);
      s.pending=null;s.phase='verify';
    }else if(phase==='verify'){
      if(s.action.kind==='finish'){
        s.check=verify(s.task,s.action.result,s.world,s.observations);
        if(s.check.ok){s.result=copy(s.action.result);s.done=true;s.outcome='success';s.phase='done';log('核验','六项完成条件通过；输出报价，未下单。',s.check);}
        else stop('verification_failed','完成提议未通过独立验证，停止并保留证据。');
      }else if(s.stagnant>=2)stop('no_progress','连续两次工具观察没有增加新信息，停止重复循环。');
      else{log('检查','尚未交付答案；保留已观察事实，进入下一次选择。',{remaining:s.maxCalls-s.calls,stagnant:s.stagnant});s.phase='decide';}
    }else throw Error('未知执行阶段。');
    return s;
  }
  function run(options={}){
    let s=create(options);
    for(let i=0;i<100&&!s.done;i++)s=step(s);
    if(!s.done)throw Error('超出教学执行边界。');
    return s;
  }
  function compare(options={}){
    const shared={scenario:options.scenario,budget:options.budget,quantity:options.quantity,maxCalls:options.maxCalls,topic:options.topic};
    return {fixed:run({...shared,mode:'fixed'}),adaptive:run({...shared,mode:'adaptive'})};
  }
  function suite(){return ['normal','stock','timeout'].map(scenario=>({scenario,...compare({scenario})}));}
  const api={VERSION,BOOKS:copy(BOOKS),SCENARIOS,create,decide,execute,verify,step,run,compare,suite,cents,money};
  root.AgentWorkflow=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof document==='undefined')return;
  const $=id=>document.getElementById(id),escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  if(!$('awLab'))return;
  const outcomeLabels={success:'报价通过',budget:'预算用尽',no_candidates:'无候选',first_rejected:'首选不可用',tool_error:'工具错误',no_feasible:'已查完，无可行报价',unresolved:'仍有未解错误',no_progress:'没有新信息',verification_failed:'核验失败'};
  let state=create(),timer=null,renderedTraceCount=0;
  const phaseNames={decide:'选择下一步',act:'执行工具',observe:'写回观察',verify:'检查目标',done:'已停止'};
  const reducedMotion=()=>typeof window!=='undefined'&&typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const liveNodes=()=>[document.querySelector('.aw-ledger'),$('awOutcome')].filter(Boolean);
  function setLive(mode){liveNodes().forEach(el=>el.setAttribute('aria-live',mode));}
  function options(){return {mode:$('awMode').value,scenario:$('awScenario').value,topic:$('awTopic').value,budget:$('awBudget').value,quantity:$('awQuantity').value,maxCalls:$('awLimit').value};}
  function pause(){if(timer!==null)clearInterval(timer);timer=null;$('awRun').textContent='连续运行';setLive('polite');}
  function buildTraceItem(t,isCurrent){
    const li=document.createElement('li');if(isCurrent)li.className='current';
    const kind=document.createElement('span');kind.className='aw-trace-kind';kind.textContent=`${t.step} · ${t.kind}`;
    const p=document.createElement('p');p.textContent=t.text;
    li.append(kind,p);
    if(t.data){const details=document.createElement('details'),summary=document.createElement('summary'),pre=document.createElement('pre');summary.textContent='本步数据';pre.textContent=JSON.stringify(t.data,null,2);details.append(summary,pre);li.append(details);}
    return li;
  }
  function syncTrace(){
    const list=$('awTrace');
    if(!state.trace.length){
      const empty=document.createElement('li');empty.className='aw-empty';empty.textContent='执行轨迹从第一次选择开始。当前任务和目录已固定。';
      list.replaceChildren(empty);renderedTraceCount=0;return;
    }
    if(state.trace.length<renderedTraceCount){list.replaceChildren();renderedTraceCount=0;}
    if(state.trace.length===renderedTraceCount)return;
    if(renderedTraceCount===0)list.replaceChildren();
    else if(list.lastElementChild)list.lastElementChild.classList.remove('current');
    for(let i=renderedTraceCount;i<state.trace.length;i++)list.append(buildTraceItem(state.trace[i],i===state.trace.length-1));
    renderedTraceCount=state.trace.length;
    if(typeof list.scrollHeight==='number')list.scrollTop=list.scrollHeight;
  }
  function taskLabel({task,scenario,maxCalls}){
    const topic={math:'数学',data:'数据',art:'艺术'}[task.topic];
    const label=scenario==='impossible' && task.budgetCents!==2500 ? '自定义预算' : SCENARIOS[scenario];
    return `${label} · ${topic}主题，${task.quantity} 本，含运费总预算 ${money(task.budgetCents)} 元，最多调用 ${maxCalls} 次`;
  }
  function render(){
    $('awPhase').textContent=phaseNames[state.phase];$('awCalls').textContent=`${state.calls} / ${state.maxCalls} · 剩 ${state.maxCalls-state.calls} 次`;$('awDecisions').textContent=state.decisions;$('awStepCount').textContent=state.steps;
    document.querySelectorAll('[data-aw-phase]').forEach(el=>{el.classList.toggle('active',el.dataset.awPhase===state.phase);if(el.dataset.awPhase===state.phase)el.setAttribute('aria-current','step');else el.removeAttribute('aria-current');});
    const feasible=state.world.books.some(book=>book.topic===state.task.topic && book.stock>=state.task.quantity
      && book.priceCents*state.task.quantity+state.world.shippingCents<=state.task.budgetCents);
    $('awTask').textContent=taskLabel(state)+'。按库存和价格核对：'+(feasible?'有可行报价':'无可行报价')+'（仅供读者核对）。';
    $('awCatalog').innerHTML=state.world.books.map(b=>`<tr><td>${escape(b.id)}</td><td>${escape(b.title)}</td><td>${b.topic==='math'?'数学':'数据'}</td><td>${money(b.priceCents)}</td><td>${b.stock}</td></tr>`).join('');
    $('awState').textContent=JSON.stringify({goal:state.task,observations:state.observations,remainingCalls:state.maxCalls-state.calls},null,2);
    $('awDecision').textContent=state.action?state.action.reason:'尚未选择动作；点击「单步」先查看决策依据。';
    syncTrace();
    $('awOutcome').textContent=state.done?`${outcomeLabels[state.outcome]||state.outcome}${state.result?`：${state.result.id}，${state.result.quantity} 本，共 ${money(state.result.totalCents)} 元。`:''}`:'任务进行中；停止和完成是不同状态。';
    $('awGates').innerHTML=state.check?state.check.gates.map(g=>`<span class="${g.pass?'passed':'failed'}">${g.pass?'✓':'×'} ${escape(g.label)}</span>`).join(''):'<span>提出完成后，独立核验器再检查六项条件。</span>';
    $('awStep').disabled=state.done;$('awRun').disabled=state.done;
    if(state.done)pause();
  }
  function advance(){try{state=step(state);render();}catch(error){pause();$('awError').textContent=error.message;}}
  $('awConfig').addEventListener('submit',event=>{event.preventDefault();pause();try{const next=create(options());state=next;renderedTraceCount=0;$('awError').textContent='';$('awComparison').innerHTML='';render();}catch(error){$('awError').textContent=error.message;}});
  $('awStep').addEventListener('click',()=>{pause();advance();});
  $('awRun').addEventListener('click',()=>{if(timer!==null){pause();return;}if(reducedMotion()){try{for(let i=0;i<100&&!state.done;i++)state=step(state);render();}catch(error){pause();$('awError').textContent=error.message;}return;}setLive('off');timer=setInterval(advance,350);$('awRun').textContent='暂停';});
  $('awReset').addEventListener('click',()=>{pause();$('awConfig').reset();state=create();renderedTraceCount=0;$('awError').textContent='';$('awComparison').innerHTML='';render();});
  $('awScenario').addEventListener('change',()=>{if($('awScenario').value==='impossible')$('awBudget').value='25';else $('awBudget').value='40';});
  function comparisonRows(rows){return `<div class="table-scroll"><table><thead><tr><th>固定任务</th><th>控制方式</th><th>停止结果</th><th>工具执行</th><th>决策次数</th></tr></thead><tbody>${rows.flatMap(r=>['fixed','adaptive'].map(mode=>{const x=r[mode];return `<tr><td>${escape(taskLabel(x))}</td><td>${mode==='fixed'?'固定链':'观察驱动规则'}</td><td>${escape(outcomeLabels[x.outcome])}${x.result?` · ${money(x.result.totalCents)} 元`:''}</td><td>${x.calls}</td><td>${x.decisions}</td></tr>`;})).join('')}</tbody></table></div>`;}
  $('awCompare').addEventListener('click',()=>{pause();try{const shared={scenario:state.scenario,budget:money(state.task.budgetCents),quantity:state.task.quantity,maxCalls:state.maxCalls,topic:state.task.topic};$('awComparison').innerHTML=comparisonRows([{scenario:state.scenario,...compare(shared)}]);$('awError').textContent='';}catch(error){$('awError').textContent=error.message;}});
  $('awSuite').addEventListener('click',()=>{pause();const rows=suite();$('awSuiteResult').innerHTML=comparisonRows(rows)+`<p class="small">在这 3 项有解任务中：固定链给出合格报价 ${rows.filter(r=>r.fixed.outcome==='success').length}/3，观察驱动规则 ${rows.filter(r=>r.adaptive.outcome==='success').length}/3。这里比较的是两套确定性规则在示例目录上的差异；如果给工作流补上同样的重试和换候选分支，也会得到相同结果。</p>`;});
  if(document.addEventListener)document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  if(typeof window!=='undefined'&&window.addEventListener)window.addEventListener('pagehide',pause);
  render();
})(typeof globalThis!=='undefined'?globalThis:window);
