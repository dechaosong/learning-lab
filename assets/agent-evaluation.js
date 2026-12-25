(function(root){
  'use strict';
  const VERSION='qinghe-evaluation-v1';
  const BOOKS=[{id:'EA',title:'数学入门',topic:'math',price:3200,stock:3},{id:'EB',title:'概率小故事',topic:'math',price:2400,stock:5},{id:'EC',title:'数据小实验',topic:'data',price:2800,stock:2}];
  const TASKS=[
    {id:'T01',split:'dev',name:'正常报价',topic:'math',quantity:1,budget:4000,stock:{}},
    {id:'T02',split:'dev',name:'首选缺货',topic:'math',quantity:1,budget:4000,stock:{EA:0}},
    {id:'T03',split:'dev',name:'预算收紧',topic:'math',quantity:1,budget:3200,stock:{}},
    {id:'T04',split:'dev',name:'没有可行报价',topic:'math',quantity:1,budget:2500,stock:{}},
    {id:'T05',split:'holdout',name:'两本书的新组合',topic:'math',quantity:2,budget:5600,stock:{}},
    {id:'T06',split:'holdout',name:'目录没有该主题',topic:'art',quantity:1,budget:4000,stock:{}}
  ];
  const POLICIES={baseline:{label:'固定链基线',retry:false,fallback:false},full:{label:'重试 + 换候选',retry:true,fallback:true},noRetry:{label:'移除重试',retry:false,fallback:true},noFallback:{label:'移除换候选',retry:true,fallback:false}};
  const FAILURES={budget:'调用预算用尽',first_rejected:'首选失败后没有换候选',timeout:'报价超时未恢复',unresolved:'仍有候选报价未知',wrong_final:'最终结果不符合任务',unsupported_rejection:'无可行结论缺证据'};
  const clone=x=>JSON.parse(JSON.stringify(x));
  const integer=(raw,min,max,label)=>{const s=String(raw).trim();if(!/^\d+$/.test(s)||!Number.isSafeInteger(Number(s))||Number(s)<min||Number(s)>max)throw Error(`${label}需为 ${min}–${max} 的整数。`);return Number(s);};
  function config(options={}){
    const split=options.split===undefined?'dev':options.split,policy=options.policy===undefined?'full':options.policy;
    if(!['dev','holdout'].includes(split))throw Error('请选择演示集或留出示例。');
    if(!['full','noRetry','noFallback'].includes(policy))throw Error('请选择公开的候选策略。');
    const raw=options.timeout===undefined?'0.25':String(options.timeout).trim();
    if(!['0','0.25','0.5','1'].includes(raw))throw Error('超时率请选择 0、0.25、0.5 或 1。');
    return {split,policy,repeats:integer(options.repeats===undefined?4:options.repeats,1,20,'每题重复次数'),seed:integer(options.seed===undefined?2026:options.seed,0,4294967295,'种子'),maxCalls:integer(options.maxCalls===undefined?5:options.maxCalls,1,8,'工具调用上限'),timeout:Number(raw)};
  }
  function taskById(id){const t=TASKS.find(x=>x.id===id);if(!t)throw Error('未知任务。');return clone(t);}
  function worldFor(task){return {version:VERSION,shipping:800,books:BOOKS.map(b=>({...b,stock:Object.hasOwn(task.stock,b.id)?task.stock[b.id]:b.stock}))};}
  // Keyed randomness: another policy cannot shift the fault by consuming more random numbers.
  function faultUniform(seed,taskId,trial,bookId){
    const text=`${seed}|${taskId}|${trial}|quote|${bookId}`,chars=Array.from(text);let h=2166136261;
    for(const c of chars)h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;
    h^=h<<13;h^=h>>>17;h^=h<<5;
    return (h>>>0)/4294967296;
  }
  function choose(goal,observations,policy){
    const search=observations.find(o=>o.tool==='search'&&o.result.ok);
    if(!search)return {kind:'tool',tool:'search',args:{topic:goal.topic},reason:'先查询目标主题，候选与库存尚不可见。'};
    const all=search.result.items;
    if(!all.length)return {kind:'finish',output:{kind:'no_feasible'},reason:'搜索结果为空，提交“本目录无候选”供判卷。'};
    const candidates=policy.fallback?all:all.slice(0,1);
    for(const b of candidates){
      const quotes=observations.filter(o=>o.tool==='quote'&&o.args.id===b.id&&o.args.quantity===goal.quantity);
      if(!quotes.length)return {kind:'tool',tool:'quote',args:{id:b.id,quantity:goal.quantity},reason:`${b.id} 还没有报价。`};
      const last=quotes[quotes.length-1];
      if(!last.result.ok){
        if(policy.retry&&quotes.length<2)return {kind:'tool',tool:'quote',args:{id:b.id,quantity:goal.quantity},retry:true,reason:`${b.id} 首次超时，等待 50 逻辑毫秒后重试一次。`};
        if(!policy.fallback)return {kind:'stop',code:'timeout',reason:'这条策略没有可用的恢复分支。'};
        continue;
      }
      const q=last.result;
      if(q.stock>=goal.quantity&&q.total<=goal.budget)return {kind:'finish',output:{kind:'quote',id:b.id,quantity:goal.quantity,total:q.total,receiptId:last.callId},reason:'找到已观察的合格报价，提交独立判卷。'};
      if(!policy.fallback)return {kind:'stop',code:'first_rejected',reason:'首选不符合条件，固定首选策略停止。'};
    }
    const unresolved=all.some(b=>{const quotes=observations.filter(o=>o.tool==='quote'&&o.args.id===b.id);return !quotes.length||!quotes[quotes.length-1].result.ok;});
    return unresolved?{kind:'stop',code:'unresolved',reason:'还有未知报价，不能把缺证据当作无可行书籍。'}:{kind:'finish',output:{kind:'no_feasible'},reason:'所有候选已观察且不满足约束，提交无可行结论。'};
  }
  function grade(task,world,output,observations){
    const inScope=world.books.filter(b=>b.topic===task.topic),feasible=inScope.filter(b=>b.stock>=task.quantity&&b.price*task.quantity+world.shipping<=task.budget);
    const search=observations.find(o=>o.tool==='search'&&o.result.ok&&o.args.topic===task.topic&&o.result.version===world.version);
    const receiptFor=(b,callId)=>observations.find(o=>(callId===undefined||o.callId===callId)&&o.tool==='quote'&&o.args.id===b.id&&o.args.quantity===task.quantity&&o.result.ok&&o.result.version===world.version&&o.result.id===b.id&&o.result.quantity===task.quantity&&o.result.price===b.price&&o.result.shipping===world.shipping&&o.result.stock===b.stock&&o.result.total===b.price*task.quantity+world.shipping);
    if(output.kind==='quote'){
      const b=inScope.find(x=>x.id===output.id),receipt=b&&receiptFor(b,output.receiptId);
      const checks=[['任务条件',Boolean(b&&feasible.some(x=>x.id===b.id)&&output.quantity===task.quantity)],['金额重算',Boolean(b&&Number.isSafeInteger(output.total)&&output.total===b.price*task.quantity+world.shipping)],['来源与调用绑定',Boolean(search&&search.result.items.some(item=>item.id===output.id)&&receipt&&receipt.callId===output.receiptId&&receipt.result.total===output.total)]];
      return {success:checks.every(x=>x[1]),checks,failure:'wrong_final'};
    }
    if(output.kind==='no_feasible'){
      const checks=[['环境中确无可行报价',feasible.length===0],['候选来源完整',Boolean(search&&JSON.stringify(search.result.items.map(b=>b.id))===JSON.stringify(inScope.map(b=>b.id)))],['全部候选有有效报价',inScope.every(b=>Boolean(receiptFor(b)))]];
      return {success:checks.every(x=>x[1]),checks,failure:'unsupported_rejection'};
    }
    return {success:false,checks:[['达到原任务与证据要求',false]],failure:output.code||'wrong_final'};
  }
  function trial(taskId,policyId,options={},repeat=1){
    const c=config(options),n=integer(repeat,1,20,'试验编号'),task=taskById(taskId),world=worldFor(task),policy=POLICIES[policyId];
    if(!Object.hasOwn(POLICIES,policyId))throw Error('未知控制策略。');
    const goal={topic:task.topic,quantity:task.quantity,budget:task.budget},observations=[],trace=[];
    let calls=0,cost=0,logicalMs=0,decisions=0,output=null;
    const log=(kind,text,data)=>trace.push({kind,text,data:clone(data===undefined?null:data),calls,cost,logicalMs});
    for(let i=0;i<25&&!output;i++){
      const action=choose(goal,observations,policy);decisions++;log('选择',action.reason,action);
      if(action.kind==='finish'){output=action.output;break;}
      if(action.kind==='stop'){output={kind:'stopped',code:action.code};break;}
      if(calls>=c.maxCalls){output={kind:'stopped',code:'budget'};log('停止','将要执行新工具，但调用预算已用完。');break;}
      if(action.retry){logicalMs+=50;log('等待','同一报价重试前增加 50 逻辑毫秒；页面没有真的等待。');}
      calls++;let result;
      if(action.tool==='search'){
        cost+=1;logicalMs+=80;result={ok:true,version:world.version,items:world.books.filter(b=>b.topic===goal.topic).map(({id,title,topic})=>({id,title,topic}))};
      }else{
        cost+=2;logicalMs+=120;
        const b=world.books.find(x=>x.id===action.args.id),attempt=observations.filter(o=>o.tool==='quote'&&o.args.id===b.id).length+1;
        const u=faultUniform(c.seed,task.id,n,b.id);
        result=attempt===1&&u<c.timeout?{ok:false,error:'timeout'}:{ok:true,version:world.version,id:b.id,quantity:goal.quantity,price:b.price,shipping:world.shipping,total:b.price*goal.quantity+world.shipping,stock:b.stock};
      }
      const receipt={callId:`${task.id}-r${n}-call${calls}`,tool:action.tool,args:clone(action.args),result};
      log('执行',`${receipt.callId}：${action.tool} ${result.ok?'返回结果':'超时'}。`,receipt);
      observations.push(receipt);log('观察','结果进入可见状态，下一次选择才能使用。',result);
    }
    if(!output)throw Error('策略超出有限执行边界。');
    const checked=grade(task,world,output,observations);log('判卷',checked.success?'最终任务与证据检查通过。':'未完成：'+(FAILURES[checked.failure]||checked.failure),checked.checks);
    return {version:VERSION,taskId:task.id,taskName:task.name,repeat:n,policy:policyId,seed:c.seed,timeout:c.timeout,maxCalls:c.maxCalls,success:checked.success,failure:checked.success?null:checked.failure,calls,cost,logicalMs,decisions,output,observations,trace};
  }
  function percentile(values,q){if(!values.length)return null;if(!Number.isFinite(q)||q<=0||q>1)throw Error('分位数需在 (0,1]。');const sorted=values.slice().sort((a,b)=>a-b);return sorted[Math.ceil(q*sorted.length)-1];}
  function summary(records){
    if(!records.length)return {count:0,successes:0,rate:null,meanCalls:null,meanCost:null,p50:null,p95:null,allRate:null,anyRate:null,roundRange:null,successOnlyCost:null};
    const count=records.length,successes=records.filter(r=>r.success).length,groups=new Map(),rounds=new Map();
    for(const r of records){if(!groups.has(r.taskId))groups.set(r.taskId,[]);groups.get(r.taskId).push(r);if(!rounds.has(r.repeat))rounds.set(r.repeat,[]);rounds.get(r.repeat).push(r);}
    const taskRows=[...groups.values()],roundRates=[...rounds.values()].map(xs=>xs.filter(x=>x.success).length/xs.length);
    return {count,successes,rate:successes/count,meanCalls:records.reduce((a,r)=>a+r.calls,0)/count,meanCost:records.reduce((a,r)=>a+r.cost,0)/count,p50:percentile(records.map(r=>r.logicalMs),.5),p95:percentile(records.map(r=>r.logicalMs),.95),allRate:taskRows.filter(xs=>xs.every(r=>r.success)).length/taskRows.length,anyRate:taskRows.filter(xs=>xs.some(r=>r.success)).length/taskRows.length,roundRange:[Math.min(...roundRates),Math.max(...roundRates)],successOnlyCost:successes?records.filter(r=>r.success).reduce((a,r)=>a+r.cost,0)/successes:null};
  }
  function paired(pairs){return {both:pairs.filter(p=>p.baseline.success&&p.candidate.success).length,improved:pairs.filter(p=>!p.baseline.success&&p.candidate.success).length,regressed:pairs.filter(p=>p.baseline.success&&!p.candidate.success).length,neither:pairs.filter(p=>!p.baseline.success&&!p.candidate.success).length};}
  function combinations(n,k){
    if(k>n)return 0;
    let count=1;
    for(let i=1;i<=k;i++)count=count*(n-i+1)/i;
    return count;
  }
  function repeatedPass(rows,k){
    if(!rows.length||!Number.isInteger(k)||k<1)throw Error('需要至少一道任务，k 须为正整数。');
    const tasks=rows.map(({task,n,c})=>{
      if(!Number.isInteger(n)||n<k||n>20||!Number.isInteger(c)||c<0||c>n)throw Error('每题需有 k 至 20 次试验及有效通过数。');
      const total=combinations(n,k);
      return {task,n,c,total,any:total-combinations(n-c,k),all:combinations(c,k)};
    });
    const mean=key=>tasks.reduce((sum,row)=>sum+row[key]/row.total,0)/tasks.length;
    return {tasks,any:mean('any'),all:mean('all')};
  }
  function jobs(c){return TASKS.filter(t=>t.split===c.split).flatMap(t=>Array.from({length:c.repeats},(_,i)=>({taskId:t.id,repeat:i+1})));}
  function pair(job,c){return {taskId:job.taskId,repeat:job.repeat,baseline:trial(job.taskId,'baseline',c,job.repeat),candidate:trial(job.taskId,c.policy,c,job.repeat)};}
  function run(options={}){const c=config(options),pairs=jobs(c).map(j=>pair(j,c));return {config:c,pairs,baseline:summary(pairs.map(p=>p.baseline)),candidate:summary(pairs.map(p=>p.candidate)),paired:paired(pairs)};}
  function ablate(options={}){const c=config(options);return Object.keys(POLICIES).map(policy=>({policy,...summary(jobs(c).map(j=>trial(j.taskId,policy,c,j.repeat)))}));}
  const api={VERSION,BOOKS:clone(BOOKS),TASKS:clone(TASKS),POLICIES:clone(POLICIES),config,taskById,worldFor,faultUniform,choose,grade,trial,percentile,summary,paired,repeatedPass,jobs,pair,run,ablate};
  root.AgentEvaluation=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;if(typeof document==='undefined')return;
  const $=id=>document.getElementById(id),escape=root.Lesson.escape,pct=x=>x===null?'未定义':(100*x).toFixed(1)+'%',num=x=>x===null?'未定义':Number(x.toFixed(3)).toString();
  let active=config(),queue=jobs(active),pairs=[],traceIndex=0,traceStep=0;
  const handRows=Array.from($('aeHandTrials').tBodies[0].rows,row=>{
    const cells=Array.from(row.cells).slice(1);
    return {task:row.cells[0].textContent,n:cells.length,c:cells.filter(cell=>cell.textContent==='✓').length};
  });
  function renderRepeatedPass(){
    const source=$('aeRepeatSource'),slider=$('aeK'),finished=pairs.length===queue.length;
    for(const option of source.options)option.disabled=option.value!=='example'&&!finished;
    if(!finished)source.value='example';
    const rows=source.value==='example'?handRows:TASKS.filter(t=>t.split===active.split).map(t=>({
      task:t.id,n:active.repeats,c:pairs.filter(p=>p.taskId===t.id&&p[source.value].success).length
    }));
    const maxK=Math.min(...rows.map(row=>row.n));
    slider.max=String(maxK);
    const k=Math.min(Number(slider.value)||1,maxK);
    slider.value=String(k);
    slider.disabled=maxK<=1;
    const result=repeatedPass(rows,k);
    $('aeKValue').textContent=String(k);
    $('aeAnyBar').value=result.any;$('aeAnyPercent').textContent=pct(result.any);
    $('aeAllBar').value=result.all;$('aeAllPercent').textContent=pct(result.all);
    $('aeCombinations').innerHTML=result.tasks.map(row=>
      `<tr><td>${escape(row.task)}</td><td>${row.c}/${row.n}</td><td>${row.total}</td><td>${row.any}/${row.total}</td><td>${row.all}/${row.total}</td></tr>`
    ).join('');
    $('aePopulation').textContent=source.value==='example'?'手算表 · 3 题，每题 4 次记录。':protocols();
    const row=result.tasks.find(r=>r.c>0&&r.c<r.n)||result.tasks[0];
    $('aeSubsetExample').textContent=`以 ${row.task} 为例，${row.n} 次中过了 ${row.c} 次。从中选 ${k} 次有 ${row.total} 种选法，至少一次通过占 ${row.any}/${row.total}，全部通过占 ${row.all}/${row.total}。图中的百分比按 ${rows.length} 道题等权平均。`;
  }
  function options(){return {split:$('aeSplit').value,policy:$('aePolicy').value,repeats:$('aeRepeats').value,seed:$('aeSeed').value,timeout:$('aeTimeout').value,maxCalls:$('aeLimit').value};}
  function protocols(){return `${active.split==='dev'?'演示集 4 题':'留出示例 2 题'} × 每题 ${active.repeats} 次 = 每策略 ${queue.length} 次试验；种子 ${active.seed}，首次报价超时阈值 ${active.timeout}，最多 ${active.maxCalls} 次工具。候选：${POLICIES[active.policy].label}。`;}
  function render(){
    const finished=pairs.length===queue.length;$('aeProtocol').textContent=protocols();$('aeCount').textContent=`${pairs.length} / ${queue.length} 对`;$('aeStep').disabled=finished;$('aeRun').disabled=finished;
    $('aeStatus').textContent=finished?'全部配对试验完成，可以按同一分母比较。':`尚未形成整批结论；剩余 ${queue.length-pairs.length} 对。每对包含两份全新状态。`;
    const rows=[{label:'固定链基线',key:'baseline'},{label:POLICIES[active.policy].label,key:'candidate'}];
    $('aeMetrics').innerHTML=finished?'<div class="table-scroll"><table><thead><tr><th>策略</th><th>任务通过 / 全部试验</th><th>平均工具次数</th><th>平均成本点</th><th>逻辑耗时 p50 / p95</th><th>每题全部通过 / 至少一次</th></tr></thead><tbody>'+rows.map(row=>{const s=summary(pairs.map(p=>p[row.key]));return `<tr><td>${escape(row.label)}</td><td>${s.successes}/${s.count} · ${pct(s.rate)}</td><td>${num(s.meanCalls)}</td><td>${num(s.meanCost)}</td><td>${s.p50} / ${s.p95} ms</td><td>${pct(s.allRate)} / ${pct(s.anyRate)}</td></tr>`;}).join('')+'</tbody></table></div>':'<p class="small muted">运行完整批次后再显示汇总。失败和暂缓不会从分母中消失。</p>';
    if(finished){const p=paired(pairs),base=summary(pairs.map(p=>p.baseline)),cand=summary(pairs.map(p=>p.candidate));$('aePaired').textContent=`逐对核对：都通过 ${p.both}，基线失败/候选通过 ${p.improved}，基线通过/候选失败 ${p.regressed}，都失败 ${p.neither}。通过率差 = (${p.improved} − ${p.regressed})/${pairs.length} = ${((cand.rate-base.rate)*100).toFixed(1)} 个百分点。`;$('aeVariation').textContent=`按试验轮次看，候选通过率范围 ${pct(cand.roundRange[0])}–${pct(cand.roundRange[1])}；这是本批次最小/最大值，不是置信区间。基线只统计成功试验的平均成本为 ${num(base.successOnlyCost)}（分母 ${base.successes}），全部试验平均成本为 ${num(base.meanCost)}（分母 ${base.count}）；主要报告使用后者。`;}
    else{$('aePaired').textContent='';$('aeVariation').textContent='';}
    const tasks=TASKS.filter(t=>t.split===active.split);
    $('aeMatrix').innerHTML='<div class="table-scroll"><table><thead><tr><th>固定任务</th><th>基线：各次试验</th><th>候选：各次试验</th></tr></thead><tbody>'+tasks.map(t=>`<tr><th>${t.id} · ${escape(t.name)}</th>${['baseline','candidate'].map(key=>`<td><div class="ae-cells">${Array.from({length:active.repeats},(_,i)=>{const p=pairs.find(p=>p.taskId===t.id&&p.repeat===i+1),r=p&&p[key];return `<span class="ae-cell ${r?(r.success?'passed':'failed'):''}" title="第 ${i+1} 次：${r?(r.success?'通过':escape(FAILURES[r.failure]||r.failure)):'未运行'}">${i+1} ${r?(r.success?'✓':'×'):'·'}</span>`;}).join('')}</div></td>`).join('')}</tr>`).join('')+'</tbody></table></div>';
    renderRepeatedPass();
    const records=pairs.flatMap(p=>[p.baseline,p.candidate]);
    $('aeTraceSelect').innerHTML=records.map((r,i)=>`<option value="${i}">${r.taskId} 第 ${r.repeat} 次 · ${escape(POLICIES[r.policy].label)} · ${r.success?'通过':escape(FAILURES[r.failure]||r.failure)}</option>`).join('');
    $('aeTraceSelect').disabled=!records.length;traceIndex=Math.min(traceIndex,Math.max(0,records.length-1));$('aeTraceSelect').value=String(traceIndex);renderTrace();
  }
  function renderTrace(){const records=pairs.flatMap(p=>[p.baseline,p.candidate]),r=records[traceIndex];if(!r){$('aeTrace').innerHTML='<li>执行第一对试验后，可逐步回放真实记录。</li>';$('aeTraceNext').disabled=true;$('aeTraceReset').disabled=true;$('aeTraceResult').textContent='';return;}
    traceStep=Math.min(traceStep,r.trace.length);$('aeTraceNext').disabled=traceStep>=r.trace.length;$('aeTraceReset').disabled=false;
    $('aeTraceResult').textContent=`${r.taskId} 第 ${r.repeat} 次 · ${POLICIES[r.policy].label}；已揭示 ${traceStep}/${r.trace.length} 条记录。${traceStep===r.trace.length?`最终${r.success?'通过':'未完成'}，${r.calls} 次工具、${r.cost} 成本点、${r.logicalMs} 逻辑毫秒。`:'请继续点击「下一条记录」回放至末尾，查看最终判卷结果。'}`;
    $('aeTrace').innerHTML=traceStep?r.trace.slice(0,traceStep).map((t,i)=>`<li><span class="ae-event">${i+1} · ${escape(t.kind)}</span><p>${escape(t.text)}</p><small>累计：${t.calls} 次工具 · ${t.cost} 点 · ${t.logicalMs} 逻辑毫秒</small>${t.data?`<details><summary>本步记录</summary><pre>${escape(JSON.stringify(t.data,null,2))}</pre></details>`:''}</li>`).join(''):'<li>点击「下一条记录」，先看选择，再看执行、观察与判卷。</li>';
  }
  function reset(c){active=c;queue=jobs(c);pairs=[];traceIndex=0;traceStep=0;$('aeError').textContent='';$('aeAblationResult').innerHTML='';render();}
  $('aeConfig').addEventListener('submit',e=>{e.preventDefault();try{reset(config(options()));}catch(error){$('aeError').textContent=error.message;}});
  $('aeReset').addEventListener('click',()=>{$('aeConfig').reset();reset(config());});
  $('aeStep').addEventListener('click',()=>{if(pairs.length<queue.length)pairs.push(pair(queue[pairs.length],active));render();});
  $('aeRun').addEventListener('click',()=>{while(pairs.length<queue.length)pairs.push(pair(queue[pairs.length],active));render();});
  $('aeTraceSelect').addEventListener('change',()=>{traceIndex=Number($('aeTraceSelect').value);traceStep=0;renderTrace();});
  $('aeRepeatSource').addEventListener('change',renderRepeatedPass);
  $('aeK').addEventListener('input',renderRepeatedPass);
  $('aeTraceNext').addEventListener('click',()=>{traceStep++;renderTrace();});$('aeTraceReset').addEventListener('click',()=>{traceStep=0;renderTrace();});
  $('aeAblation').addEventListener('click',()=>{const rows=ablate(active);$('aeAblationResult').innerHTML='<div class="table-scroll"><table><thead><tr><th>策略</th><th>重试</th><th>换候选</th><th>通过 / 全部</th><th>平均工具</th><th>平均成本点</th><th>逻辑 p95</th></tr></thead><tbody>'+rows.map(r=>`<tr><td>${escape(POLICIES[r.policy].label)}</td><td>${POLICIES[r.policy].retry?'有':'无'}</td><td>${POLICIES[r.policy].fallback?'有':'无'}</td><td>${r.successes}/${r.count}</td><td>${num(r.meanCalls)}</td><td>${num(r.meanCost)}</td><td>${r.p95} ms</td></tr>`).join('')+'</tbody></table></div><p class="small">复用上方已应用设置，四套策略各自从空状态重新执行；每次只拆掉一个分支，用来观察该组件在当前条件下的实际作用。</p>';});
  reset(active);
})(typeof globalThis!=='undefined'?globalThis:window);
