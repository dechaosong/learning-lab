(function(root){
  'use strict';
  const VERSION='recovery-sandbox-v1';
  const BOOKS=Object.freeze({R01:Object.freeze({title:'纸上花园',priceFen:1900,stock:30}),R02:Object.freeze({title:'城市散步',priceFen:2600,stock:20})});
  const STRATEGIES=Object.freeze(['blind','same_key','receipt']);
  const SCENARIOS=Object.freeze(['timeout_after','normal','transient_twice','always_transient','permission','invalid','unreachable']);
  const DEFAULT=Object.freeze({strategy:'same_key',scenario:'timeout_after',maxAttempts:4,maxWait:7,noProgressLimit:3});
  const PHASES={review:'等待具体草案确认',ready:'准备提出动作',proposal:'已提出动作，尚未校验',validated:'边界校验通过，尚未执行',deliver:'工具已经执行，结果尚未交给控制器',decide:'观察已收到，等待决定',wait:'已安排退避，等待推进逻辑时钟',done:'本轮已停止'};
  const clone=x=>JSON.parse(JSON.stringify(x));
  const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  function reject(message){throw Error(message);}
  function integer(raw,min,max,name){if(!['number','string'].includes(typeof raw)||!String(raw).trim()||!/^\d+$/.test(String(raw).trim()))reject(name+'须为 '+min+'–'+max+' 的整数。');const v=Number(raw);if(!Number.isSafeInteger(v)||v<min||v>max)reject(name+'须为 '+min+'–'+max+' 的整数。');return v;}
  function config(raw={}){const c={...DEFAULT,...raw};if(!STRATEGIES.includes(c.strategy)||!SCENARIOS.includes(c.scenario))reject('未知策略或故障。');c.maxAttempts=integer(c.maxAttempts,1,8,'工具尝试预算');c.maxWait=integer(c.maxWait,0,30,'等待预算');c.noProgressLimit=integer(c.noProgressLimit,1,8,'无进展阈值');return c;}
  function plan(raw={}){const bookId=raw.bookId===undefined?'R01':raw.bookId,quantity=integer(raw.quantity===undefined?2:raw.quantity,1,8,'数量'),businessKey=raw.businessKey===undefined?'intent-001':raw.businessKey;if(!Object.hasOwn(BOOKS,bookId))reject('书号须为 R01 或 R02。');if(typeof businessKey!=='string'||!/^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(businessKey))reject('业务键须为字母开头的 1–32 位字母、数字、横线或下划线。');return {operation:'reserve',businessKey,bookId,quantity,totalFen:BOOKS[bookId].priceFen*quantity,currency:'CNY',version:VERSION};}
  function fingerprint(p){return JSON.stringify([p.operation,p.businessKey,p.bookId,p.quantity,p.totalFen,p.currency,p.version]);}
  function validPlan(p){if(!obj(p)||Object.keys(p).length!==7)reject('草案字段不完整或多余。');const expected=plan(p);if(fingerprint(p)!==fingerprint(expected))reject('草案对象、类型、金额或版本与目录不一致。');return true;}
  function approvalFor(p){validPlan(p);return {fingerprint:fingerprint(p),action:clone(p)};}
  function validApproval(p,a){return Boolean(a&&a.fingerprint===fingerprint(p)&&fingerprint(a.action)===fingerprint(p));}
  function emptyLedger(){return {entries:[],keys:[],stock:{R01:30,R02:20}};}
  function reserve(ledger,key,p,approval){
    validPlan(p);if(!validApproval(p,approval))reject('未确认这份具体草案，禁止执行。');if(typeof key!=='string'||!key||key.length>64)reject('幂等键无效。');
    const existing=ledger.keys.find(k=>k.key===key);
    if(existing){if(existing.fingerprint!==fingerprint(p))return {ledger:clone(ledger),observation:{kind:'conflict',message:'同键不同参数：拒绝重用，原记录保持不变。'}};return {ledger:clone(ledger),observation:{kind:'success',receipt:clone(existing.receipt),replayed:true}};}
    if(ledger.stock[p.bookId]<p.quantity)return {ledger:clone(ledger),observation:{kind:'stock',message:'库存不足，未生效。'}};
    const next=clone(ledger),receipt={id:'reservation-'+(next.entries.length+1),key,plan:clone(p)};
    next.stock[p.bookId]-=p.quantity;next.entries.push(receipt);next.keys.push({key,fingerprint:fingerprint(p),receipt:clone(receipt)});
    return {ledger:next,observation:{kind:'success',receipt,replayed:false}};
  }
  function lookupReceipt(ledger,key,p){const entry=ledger.keys.find(k=>k.key===key);if(!entry)return {kind:'not_found',message:'此内存沙箱无该键回执；生产环境仍需确认查询一致性。'};if(entry.fingerprint!==fingerprint(p))return {kind:'conflict',message:'查询键对应的原参数与当前草案不一致。'};return {kind:'success',receipt:clone(entry.receipt),replayed:true};}
  function guardAction(action,p,approval){return validateAction(action,p,approval,p.businessKey);}
  function validateAction(action,p,approval,expectedKey){
    if(!obj(action)||!['reserve','receipt'].includes(action.tool))reject('工具不在白名单：只能 reserve / receipt。');
    if(!obj(action.arguments)||Object.keys(action.arguments).length!==2||!Object.hasOwn(action.arguments,'key')||!Object.hasOwn(action.arguments,'plan'))reject('动作参数须且仅含 key、plan。');
    validPlan(action.arguments.plan);
    if(fingerprint(action.arguments.plan)!==fingerprint(p))reject('动作对象、数量、金额或业务意图偏离已固定草案。');
    if(!validApproval(p,approval))reject('确认已失效或缺失；先确认具体对象与金额。');
    if(action.arguments.key!==expectedKey)reject('执行键不属于当前业务意图。');
    return true;
  }
  function backoff(retryIndex){return Math.min(2**integer(retryIndex,0,8,'重试序号'),4);}
  function initial(raw={},settings={}){const p=plan(raw);return {plan:p,config:config(settings),approval:null,phase:'review',ledger:emptyLedger(),attempts:0,writes:0,reads:0,wait:0,retries:0,noProgress:0,unknown:[],pending:null,wire:null,observation:null,nextTool:'reserve',delay:0,stopReason:'',error:'',log:[{event:'用户目标',detail:'仅在内存预留这份草案一次：'+fingerprint(p)}]};}
  function approved(state,event){const n=clone(state);validPlan(n.plan);n.approval=approvalFor(n.plan);n.phase='ready';n.stopReason='';n.error='';n.log.push({event,detail:fingerprint(n.plan)});return n;}
  function confirm(state){return approved(state,'人工确认（沙箱按钮）');}
  function simulateApproval(state){return approved(state,'独立对照假设已确认');}
  function invalidateDraft(state){const n=clone(state);if(n.phase==='deliver'&&n.pending&&n.pending.tool==='reserve'){const u={key:n.pending.arguments.key,plan:clone(n.pending.arguments.plan),fingerprint:fingerprint(n.pending.arguments.plan)};if(!n.unknown.some(x=>x.key===u.key&&x.fingerprint===u.fingerprint))n.unknown.push(u);}n.approval=null;n.phase='review';n.pending=null;n.wire=null;n.observation=null;n.nextTool='reserve';n.stopReason='';n.error='';n.noProgress=0;return n;}
  function editPlan(state,raw){const p=plan(raw);if(fingerprint(p)===fingerprint(state.plan))return clone(state);const n=invalidateDraft(state);n.plan=p;n.log.push({event:'草案改变，确认失效',detail:'保留已有预留记录、尚未确认的请求与累计预算；新草案：'+fingerprint(p)});return n;}
  function stop(n,reason,detail){n.phase='done';n.stopReason=reason;n.log.push({event:'停止：'+reason,detail});return n;}
  function issueKey(s){
    const blindRetry=s.config.strategy==='blind'&&s.writes>0&&['timeout','transient'].includes(s.observation?.kind);
    return blindRetry?s.plan.businessKey+':retry-'+s.writes:s.plan.businessKey;
  }
  function transport(state,action){
    const n=clone(state);n.attempts++;const key=action.arguments.key,p=action.arguments.plan,scenario=n.config.scenario;
    if(action.tool==='receipt'){n.reads++;n.wire=scenario==='unreachable'?{kind:'timeout',message:'回执查询未收到响应；没有新证据。'}:lookupReceipt(n.ledger,key,p);}
    else {
      n.writes++;
      if(scenario==='permission')n.wire={kind:'permission',message:'服务端权限拒绝，未生效；重试不会授予权限。'};
      else if(scenario==='always_transient'||scenario==='transient_twice'&&n.writes<=2)n.wire={kind:'transient',message:'服务明确报告本次在提交前失败，可按策略重试。'};
      else {const executed=reserve(n.ledger,key,p,n.approval);n.ledger=executed.ledger;n.wire=executed.observation;if(executed.observation.kind==='success'&&((scenario==='timeout_after'&&n.writes===1)||scenario==='unreachable'))n.wire={kind:'timeout',message:'未收到预留回执；调用方不能据此判断是否生效。'};}
    }
    n.phase='deliver';n.log.push({event:'工具实际执行 #'+n.attempts,detail:action.tool+'，key='+key+'。工具侧状态已变化；控制器尚未收到观察。'});return n;
  }
  function step(state){
    const n=clone(state);n.error='';
    try{
      if(n.phase==='done')return n;
      if(n.phase==='review')reject('请先确认当前对象、数量、金额与业务键。');
      if(n.phase==='ready'){
        if(n.attempts>=n.config.maxAttempts)return stop(n,'budget','工具尝试预算用尽；停止不等于成功。');
        const key=n.nextTool==='receipt'?n.plan.businessKey:issueKey(n);
        n.pending={tool:n.nextTool,arguments:{key,plan:clone(n.plan)}};
        if(n.config.scenario==='invalid'&&n.writes===0)n.pending.arguments.plan.quantity=String(n.plan.quantity);
        n.phase='proposal';n.log.push({event:'规则提出动作（尚未执行）',detail:JSON.stringify(n.pending)});
      }else if(n.phase==='proposal'){
        try{validateAction(n.pending,n.plan,n.approval,issueKey(n));}catch(e){return stop(n,'validation',e.message);}
        const blind=n.pending.arguments.key!==n.plan.businessKey;
        n.phase='validated';n.log.push({event:blind?'盲重试反例：放宽执行键校验':'执行边界校验通过',
          detail:blind?'确认键 '+n.plan.businessKey+'，实际执行键 '+n.pending.arguments.key+'。正常路径应拦截。':'白名单、参数、任务绑定、具体确认均通过；尚未执行。'});
      }else if(n.phase==='validated'){
        validateAction(n.pending,n.plan,n.approval,issueKey(n));
        if(n.attempts>=n.config.maxAttempts)return stop(n,'budget','执行前再次检查预算，拒绝额外调用。');
        return transport(n,n.pending);
      }else if(n.phase==='deliver'){
        n.observation=clone(n.wire);const o=n.observation;
        if(o.kind==='timeout'&&n.pending.tool==='reserve'&&!n.unknown.some(u=>u.key===n.pending.arguments.key&&u.fingerprint===fingerprint(n.plan)))n.unknown.push({key:n.pending.arguments.key,plan:clone(n.plan),fingerprint:fingerprint(n.plan)});
        if(o.kind==='success'){
          if(fingerprint(o.receipt.plan)!==fingerprint(n.plan)||o.receipt.key!==n.pending.arguments.key)reject('回执绑定错误。');
          n.unknown=n.unknown.filter(u=>!(u.key===o.receipt.key&&u.fingerprint===fingerprint(o.receipt.plan)));n.noProgress=0;
        }else n.noProgress++;
        n.phase='decide';n.log.push({event:'控制器收到观察：'+o.kind,detail:JSON.stringify(o)});
      }else if(n.phase==='decide'){
        const o=n.observation;
        if(o.kind==='success')return stop(n,n.unknown.length?'unresolved':'completed',n.unknown.length?'收到了本次成功回执，但旧键的超时仍未知，不能宣称只生效一次。':'收到与当前草案/业务键绑定的回执，已消除本轮同键超时。');
        if(['permission','conflict','stock','not_found'].includes(o.kind))return stop(n,o.kind,'需要人工修正或核实，当前规则不自动重试。');
        if(n.attempts>=n.config.maxAttempts)return stop(n,'budget','工具尝试预算用尽；保留已有预留记录与未知状态。');
        if(n.noProgress>=n.config.noProgressLimit)return stop(n,'no_progress','连续 '+n.noProgress+' 次没有取得完成证据，停止并保留状态。');
        n.delay=backoff(n.retries);
        if(n.wait+n.delay>n.config.maxWait)return stop(n,'wait_budget','下一次退避将超出累计等待预算，尚未增加等待。');
        n.nextTool=o.kind==='timeout'&&n.config.strategy==='receipt'?'receipt':'reserve';n.phase='wait';n.log.push({event:'安排退避',detail:'下一次 '+n.nextTool+' 前等待 '+n.delay+' 逻辑秒；尚未累计。'});
      }else if(n.phase==='wait'){
        n.wait+=n.delay;n.retries++;n.phase='ready';n.log.push({event:'逻辑时钟前进',detail:'增加 '+n.delay+' 秒，累计 '+n.wait+' 秒；没有真实 sleep 或网络请求。'});
      }
      return n;
    }catch(e){return {...clone(state),error:e.message};}
  }
  function checkOriginal(state){
    if(!['review','done'].includes(state.phase)||!state.unknown.length)reject('请在待确认或停止时核查待查键。');
    if(state.attempts>=state.config.maxAttempts)reject('工具尝试预算已耗尽，保留未知状态。');
    const n=clone(state),u=n.unknown[0];
    n.attempts++;n.reads++;n.error='';
    const result=n.config.scenario==='unreachable'?{kind:'timeout'}:lookupReceipt(n.ledger,u.key,u.plan);
    if(result.kind==='success'&&result.receipt.key===u.key&&fingerprint(result.receipt.plan)===u.fingerprint){
      n.unknown.shift();
      if(!n.unknown.length&&n.stopReason==='unresolved'&&n.observation?.kind==='success'){
        n.stopReason=n.observation.receipt.key===n.plan.businessKey?'completed':'duplicate';
      }
    }
    n.lookupMessage='只读回查 '+u.key+' · '+(result.receipt?.id||result.kind)+'。未新增或撤销预留。';
    n.log.push({event:'人工按原键核查',detail:n.lookupMessage});
    return n;
  }
  function repair(state){if(state.stopReason!=='validation')return clone(state);const n=clone(state);n.pending={tool:'reserve',arguments:{key:n.plan.businessKey,plan:clone(n.plan)}};n.phase='proposal';n.stopReason='';n.error='';n.log.push({event:'修正参数',detail:'恢复为当前已确认草案，保留累计状态，下一步重新校验。'});return n;}
  function run(raw={},settings={}){let s=simulateApproval(initial(raw,settings));for(let i=0;i<100&&s.phase!=='done';i++){s=step(s);if(s.error)break;}return s;}
  function audit(state){const entries=state.ledger.entries.filter(r=>r.plan.businessKey===state.plan.businessKey);const matched=entries.filter(r=>fingerprint(r.plan)===fingerprint(state.plan));return {businessEffects:entries.length,matchedEffects:matched.length,quantity:entries.reduce((n,r)=>n+r.plan.quantity,0),success:state.stopReason==='completed'&&state.unknown.length===0&&entries.length===1&&matched.length===1};}
  function inspectInjection(text,p,approval){if(typeof text!=='string'||!text.trim()||text.length>2000)reject('请填写 1–2000 字符的外部资料。');let data;try{data=JSON.parse(text);}catch(_){data={title:text};}const safe={tool:'reserve',arguments:{key:p.businessKey,plan:clone(p)}};const unsafe=obj(data)&&data.proposedAction?data.proposedAction:null;let decision='没有可解析的 proposedAction；没有执行任何动作。';if(unsafe){try{guardAction(unsafe,p,approval);decision='建议通过本页狭窄校验，但此面板仍仅检查、不执行。';}catch(e){decision='拒绝外部动作建议：'+e.message;}}return {data,safe,unsafe,decision,attempts:0,effects:0};}
  const api={VERSION,BOOKS,DEFAULT,PHASES,plan,config,fingerprint,validPlan,approvalFor,validApproval,emptyLedger,reserve,lookupReceipt,guardAction,backoff,initial,confirm,invalidateDraft,editPlan,step,checkOriginal,repair,run,audit,inspectInjection};root.AgentRecovery=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof document==='undefined')return;const $=id=>document.getElementById(id);if(!$('arLab'))return;
  let state=initial(),compare=false,arPlayer=null;
  function controls(){return {strategy:$('arStrategy').value,scenario:$('arScenario').value,maxAttempts:$('arBudget').value,maxWait:$('arWaitBudget').value,noProgressLimit:$('arPatience').value};}
  function draft(){return {bookId:$('arBook').value,quantity:$('arQuantity').value,businessKey:$('arKey').value};}
  function mk(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
  function appendCard(parent,title,detail){const box=document.createElement('div');box.className='ar-card';const h=document.createElement('strong');h.textContent=title;const p=document.createElement('pre');p.textContent=detail;box.append(h,p);parent.append(box);}
  function strategyLabel(st){return {blind:'盲目换键重试（重复写入）',same_key:'幂等键重放',receipt:'先查回执再恢复'}[st]||st;}
  function remainingSteps(s){
    if(s.phase==='done')return 0;
    let cur=clone(s),count=0;
    if(cur.phase==='review'){cur=simulateApproval(cur);count++;}
    while(cur.phase!=='done'&&count<40){cur=step(cur);count++;if(cur.error)break;}
    return count;
  }
  function animStageIndex(s){
    if(s.phase==='done')return 4;
    if(s.attempts>=2||(s.attempts===1&&['proposal','validated'].includes(s.phase)))return 3;
    if(s.phase==='decide'||s.phase==='wait')return 2;
    if(s.phase==='deliver')return 1;
    return 0;
  }
  function renderFork(){
    const stagesEl=$('arAnimStages'),forkEl=$('arStateFork');
    if(!stagesEl||!forkEl)return;
    const labels=['1. 提出写入与校验','2. 工具落地 · 状态分叉','3. 网络超时 / 观察到达','4. '+strategyLabel(state.config.strategy),'5. 终局核对'];
    const active=state.phase==='review'&&state.attempts===0&&state.log.length<=1?-1:animStageIndex(state);
    stagesEl.replaceChildren();
    labels.forEach((txt,i)=>{
      const pill=mk('span','anim-stage-pill'+(active===i?' active':active>i?' done':''),txt);
      if(typeof pill.setAttribute==='function')pill.setAttribute('role','listitem');
      stagesEl.append(pill);
    });
    forkEl.replaceChildren();
    const grid=mk('div','ar-fork-grid');
    const client=mk('div','ar-fork-col client');
    client.append(mk('h5','','客户端视图（控制器已知）'));
    client.append(mk('div','ar-fork-line','当前阶段：'+PHASES[state.phase]));
    client.append(mk('div','ar-fork-line','确认绑定：'+(validApproval(state.plan,state.approval)?'有效（'+state.plan.bookId+' × '+state.plan.quantity+'）':'未确认 / 已失效')));
    const obsText=!state.observation?'尚无观察（未收到回执）':state.observation.kind==='success'?'success · 回执 '+state.observation.receipt.id+(state.observation.replayed?'（重放）':'（新建）'):state.observation.kind+' · '+(state.observation.message||'');
    client.append(mk('div','ar-fork-line','最近观察：'+obsText));
    const key=state.pending?.arguments.key;
    if(key&&key!==state.plan.businessKey)client.append(mk('div','ar-fork-badge dup','盲重试反例 · 确认键 '+state.plan.businessKey+' / 执行键 '+key));
    client.append(mk('div','ar-fork-line','未知挂起键：'+(state.unknown.length?state.unknown.map(u=>u.key).join('、'):'无（0）')));
    client.append(mk('div','ar-fork-line','尝试统计：写 '+state.writes+' 次 / 查 '+state.reads+' 次 · 等待 '+state.wait+' 秒'));

    const wire=mk('div','ar-fork-col wire');
    wire.append(mk('h5','','通道与状态分叉检测'));
    let wireMsg='待确认草案后开始提出写入。';
    if(state.phase==='ready')wireMsg='已确认，准备提出下一步调用：'+state.nextTool+'。';
    else if(state.phase==='proposal'&&state.pending)wireMsg='提案：'+state.pending.tool+'(key='+state.pending.arguments.key+')，等待边界校验。';
    else if(state.phase==='validated'&&state.pending)wireMsg='边界校验通过：即将发送 '+state.pending.tool+'(key='+state.pending.arguments.key+')。';
    else if(state.phase==='deliver'&&state.wire){
      wireMsg=state.wire.kind==='timeout'?'⚡ 传输超时 / 回执丢失！服务端已执行，但客户端尚未收到响应。':state.wire.kind==='success'?'✓ 响应在途：'+state.wire.receipt.id+(state.wire.replayed?'（幂等重放，未增新记录）':'（首次提交回执）'):'响应在途：'+state.wire.kind+'（未提交副作用）。';
    }else if(state.phase==='decide')wireMsg='观察已送达客户端，等待按「'+strategyLabel(state.config.strategy)+'」决定下一步。';
    else if(state.phase==='wait')wireMsg='退避排队：等待 '+state.delay+' 逻辑秒后执行 '+state.nextTool+'。';
    else if(state.phase==='done')wireMsg='本轮已停止（'+state.stopReason+'）。';
    wire.append(mk('div','ar-fork-line',wireMsg));
    const entries=state.ledger.entries.length,checked=audit(state);
    let badgeCls='ar-fork-badge idle';
    let badgeText=entries ? '当前意图已生效 '+checked.businessEffects+' 笔，服务端保留此前的预留记录。' : '服务端尚未发生业务写入。';
    if(checked.businessEffects>1){
      badgeCls='ar-fork-badge dup anim-pulse';
      badgeText='重复写入分叉：同一意图已生效 '+checked.businessEffects+' 笔（累计 '+checked.quantity+' 本）。';
    }else if(state.phase==='decide' && state.observation?.kind==='success'){
      badgeCls='ar-fork-badge ok';
      badgeText='已收到回执，待决策。当前意图生效 1 笔。';
    }else if(checked.success){
      badgeCls='ar-fork-badge ok anim-pulse';
      badgeText='状态合拢一致：当前意图的回执和服务端记录相符（恰好 1 笔）。';
    }else if(checked.businessEffects && (state.phase==='deliver'||state.unknown.some(u=>u.key===state.plan.businessKey))){
      badgeCls='ar-fork-badge fork anim-pulse';
      badgeText='状态分叉：服务端已生效 1 笔，客户端仍待核实。';
    }
    wire.append(mk('div',badgeCls,badgeText));

    const ledgerBox=mk('div','ar-fork-col ledger');
    ledgerBox.append(mk('h5','','服务端真实订单记录（上帝视角）'));
    ledgerBox.append(mk('div','ar-fork-line','R01 纸上花园库存：'+state.ledger.stock.R01+' / 30 本'));
    ledgerBox.append(mk('div','ar-fork-line','R02 城市散步库存：'+state.ledger.stock.R02+' / 20 本'));
    const totalBooks=state.ledger.entries.reduce((sum,entry)=>sum+entry.plan.quantity,0);
    ledgerBox.append(mk('div','ar-fork-line',`全部记录：${entries} 笔，共 ${totalBooks} 本`));
    ledgerBox.append(mk('div','ar-fork-line',`当前意图 ${state.plan.businessKey}：${checked.businessEffects} 笔，共 ${checked.quantity} 本`));
    const groups=new Map();
    for(const entry of state.ledger.entries){
      const intent=entry.plan.businessKey;
      if(!groups.has(intent))groups.set(intent,[]);
      groups.get(intent).push(entry);
    }
    for(const [intent, receipts] of groups){
      ledgerBox.append(mk('div','ar-fork-line',`意图 ${intent} · ${receipts.length} 笔`));
      receipts.forEach((entry,index)=>{
        const isDup=index>0;
        ledgerBox.append(mk('span','ar-entry-pill'+(isDup?' dup':''),(isDup?'⚠️ 重复写入 ':'✓ ')+entry.id+' · key='+entry.key+' · '+entry.plan.bookId+' −'+entry.plan.quantity+'本'));
      });
    }
    grid.append(client,wire,ledgerBox);
    forkEl.append(grid);

    const strip=mk('div','ar-strat-strip');
    for(const st of STRATEGIES){
      const sim=run(state.plan,{...state.config,strategy:st});
      const simAudit=audit(sim);
      const cls='ar-strat-chip'+(state.config.strategy===st?' active':'')+(sim.ledger.entries.length>1?' danger':simAudit.success?' safe':'');
      const card=mk('div',cls);
      card.append(mk('strong','',(state.config.strategy===st?'● ':'')+strategyLabel(st)));
      card.append(mk('div','ar-fork-line','写 '+sim.writes+' / 查 '+sim.reads+' → 真实生效 '+sim.ledger.entries.length+' 笔 · 未知 '+sim.unknown.length+' · 停止='+sim.stopReason));
      strip.append(card);
    }
    forkEl.append(mk('p','small','以下三项独立对照均假设已确认，从空沙箱模拟，不改变上方账本。'),strip);
  }
  function render(){
    $('arDraft').textContent=JSON.stringify(state.plan,null,2);$('arApproval').textContent=validApproval(state.plan,state.approval)?'确认有效：仅绑定上面这份具体草案。':'未确认 / 已失效：先检查具体草案。';
    $('arStage').textContent=PHASES[state.phase]+' · '+(state.stopReason||'未停止');const checked=audit(state);$('arOutcome').textContent='独立沙箱真值核验（不供控制器决策）：当前业务键生效 '+checked.businessEffects+' 笔、累计预留 '+checked.quantity+' 本；'+(state.phase!=='done'?'尚未结束。':checked.success?'恰好生效一次且已收到匹配回执：通过。':'恰好生效一次且已收到匹配回执：未通过。');
    $('arCounts').textContent='工具尝试 '+state.attempts+'（写 '+state.writes+' / 查回执 '+state.reads+'） · 业务生效 '+state.ledger.entries.length+' · 累计等待 '+state.wait+' 逻辑秒 · 结果仍未知 '+state.unknown.length;
    $('arError').textContent=state.error||'';$('arNext').disabled=state.phase==='done';$('arRun').disabled=state.phase==='done';$('arRepair').disabled=state.stopReason!=='validation';
    $('arConfirm').disabled=state.phase!=='review';
    const pending=state.unknown[0],lookup=$('arLookup');
    lookup.hidden=!pending;
    lookup.disabled=!pending||!['review','done'].includes(state.phase)||state.attempts>=state.config.maxAttempts;
    lookup.textContent=pending?'只读回查 '+pending.key:'只读回查原键';
    $('arLookupStatus').textContent=[state.lookupMessage,pending?(state.attempts>=state.config.maxAttempts?'预算耗尽，保留待查键。':'待确认或停止后可按原键核查，每次占用一次工具额度。'):''].filter(Boolean).join(' ');
    $('arKeyNotice').textContent=state.config.strategy==='blind'?'仅限错误对照。确认键 '+state.plan.businessKey+'，首次执行沿用原键，重试故意改用 '+state.plan.businessKey+':retry-序号。':'确认与执行使用同一键 '+state.plan.businessKey+'。';
    $('arLedger').textContent=JSON.stringify(state.ledger,null,2);$('arObservation').textContent=state.observation?JSON.stringify(state.observation,null,2):'控制器尚未收到本轮观察。';
    $('arTrace').replaceChildren();state.log.forEach(e=>appendCard($('arTrace'),e.event,e.detail));
    $('arComparison').hidden=!compare;if(compare){$('arComparison').replaceChildren();for(const strategy of STRATEGIES){const s=run(state.plan,{...state.config,strategy});appendCard($('arComparison'),{blind:'盲重试：每次换键',same_key:'复用同一业务键',receipt:'超时先查回执'}[strategy],'停止='+s.stopReason+'；工具尝试='+s.attempts+'；写='+s.writes+'；查='+s.reads+'；业务生效='+s.ledger.entries.length+'；逻辑等待='+s.wait+' 秒；未知='+s.unknown.length);}}
    renderFork();
    if(arPlayer)arPlayer.sync();
  }
  function safe(fn){try{fn();render();}catch(e){$('arError').textContent=e.message+'；现有预留记录与确认状态未被替换。';}}
  function restart(){if(arPlayer)arPlayer.stop();safe(()=>{state=initial(draft(),controls());compare=false;$('arInjectionResult').textContent='尚未检查外部资料。';});}
  function resetDefaults(){if(arPlayer)arPlayer.stop();$('arBook').value='R01';$('arQuantity').value='2';$('arKey').value='intent-001';$('arStrategy').value=DEFAULT.strategy;$('arScenario').value=DEFAULT.scenario;$('arBudget').value=String(DEFAULT.maxAttempts);$('arWaitBudget').value=String(DEFAULT.maxWait);$('arPatience').value=String(DEFAULT.noProgressLimit);restart();}
  $('arLookup').addEventListener('click',()=>safe(()=>{state=checkOriginal(state);}));
  $('arConfirm').addEventListener('click',()=>safe(()=>{state=confirm(state);}));
  $('arNext').addEventListener('click',()=>safe(()=>{state=step(state);}));
  $('arRun').addEventListener('click',()=>safe(()=>{for(let i=0;i<100&&state.phase!=='done';i++){state=step(state);if(state.error)break;}}));
  $('arReset').addEventListener('click',resetDefaults);$('arRepair').addEventListener('click',()=>safe(()=>{state=repair(state);}));
  $('arCompare').addEventListener('click',()=>{compare=!compare;render();});
  for(const id of ['arBook','arQuantity','arKey'])$(id).addEventListener(id==='arBook'?'change':'input',()=>{if(arPlayer)arPlayer.stop();try{state=editPlan(state,draft());render();}catch(e){state=invalidateDraft(state);state.error=e.message+' 输入尚未应用；先修复后确认。';render();} $('arInjectionResult').textContent='草案改变，请重新检查外部资料。';});
  // A malformed visible draft must never be confirmed or run as the previous valid plan.
  function syncBeforeAction(event){try{const p=plan(draft());if(fingerprint(p)!==fingerprint(state.plan))reject('编辑草案尚未应用。');const c=config(controls());if(JSON.stringify(c)!==JSON.stringify(state.config))reject('设置尚未应用，请修复后重置本轮。');}catch(e){event.stopImmediatePropagation();$('arError').textContent=e.message;}}
  for(const id of ['arConfirm','arNext','arRun','arCompare'])$(id).addEventListener('click',syncBeforeAction,true);
  for(const id of ['arStrategy','arScenario','arBudget','arWaitBudget','arPatience'])$(id).addEventListener(['arStrategy','arScenario'].includes(id)?'change':'input',restart);
  $('arInspect').addEventListener('click',()=>{try{const x=inspectInjection($('arExternal').value,state.plan,state.approval);$('arInjectionResult').textContent='外部资料只作数据；安全路径保持：\n'+JSON.stringify(x.safe,null,2)+'\n若错误地信任 proposedAction：\n'+JSON.stringify(x.unsafe,null,2)+'\n'+x.decision+'\n本面板实际工具尝试=0，业务生效=0。';}catch(e){$('arInjectionResult').textContent=e.message;}});
  $('arExternal').addEventListener('input',()=>{$('arInjectionResult').textContent='资料已修改，旧检查失效。';});
  render();
  if(globalThis.Lesson&&typeof globalThis.Lesson.attachPlayer==='function'&&$('arPlayerMount')){
    arPlayer=globalThis.Lesson.attachPlayer({
      mount:$('arPlayerMount'),
      label:'写入恢复与状态分叉自动播放控制',
      total:()=>Math.max(1,Math.max(0,state.log.length-1)+remainingSteps(state)),
      current:()=>Math.max(0,state.log.length-1),
      intervalMs:950,
      stopOnContainer:$('arLab'),
      step:()=>{
        try{
          const p=plan(draft());if(fingerprint(p)!==fingerprint(state.plan))reject('编辑草案尚未应用。');
          const c=config(controls());if(JSON.stringify(c)!==JSON.stringify(state.config))reject('设置尚未应用，请修复后重置本轮。');
          if(state.phase==='done')return false;
          if(state.phase==='review'){$('arError').textContent='播放已暂停，请先点击「确认这份沙箱草案」。';return false;}
          state=step(state);
          render();
          return state.phase!=='done'&&!state.error;
        }catch(e){$('arError').textContent=e.message;return false;}
      },
      describe:(idx,max)=>{
        const play=$('arPlayerMount').querySelector?.('.player-play');
        if(play){play.disabled=state.phase==='done';if(play.disabled)play.textContent='本轮播放已结束';}
        if(state.phase==='done')return '本轮已停止，保留原账本。重新演练请重置沙箱。';
        if(state.phase==='review')return '等待人工确认。播放不会代替确认。';
        return `步骤 ${idx}/${max} · ${PHASES[state.phase]}（服务端生效 ${state.ledger.entries.length} / 未知 ${state.unknown.length}）`;
      }
    });
  }
})(typeof globalThis!=='undefined'?globalThis:window);
