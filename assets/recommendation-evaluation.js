(function(root){
  'use strict';
  const VERSION='rec-protocol-v1',CUT=30;
  const ITEMS=[{id:'A',title:'山间笔记',available:0},{id:'B',title:'城市地图',available:0},{id:'C',title:'星空入门',available:0},{id:'D',title:'河岸故事',available:0},{id:'E',title:'植物观察',available:0},{id:'F',title:'新刊：海边',available:60}];
  const EVENTS=[['H1','U1','A',10],['H2','U2','A',12],['H3','U3','A',14],['H4','U1','B',18],['H5','U4','B',20],['H6','U2','C',22],['H7','U3','D',24],['H8','U4','E',28],['L1','U1','D',42],['L2','U1','E',44],['L3','U2','C',42],['L4','U2','D',43],['L5','U3','F',72],['L6','U3','B',74],['L7','U4','E',72],['L8','U4','F',74]].map(([id,user,item,time])=>({id,user,item,time}));
  const QUERIES=[{id:'Q1',user:'U1',at:40,end:50,labels:{D:2,E:1}},{id:'Q2',user:'U2',at:40,end:50,labels:{C:1,D:2}},{id:'Q3',user:'U3',at:70,end:80,labels:{F:2,B:1}},{id:'Q4',user:'U4',at:70,end:80,labels:{E:2,F:1}},{id:'Q0',user:'U0',at:70,end:80,labels:{}}];
  const clone=x=>JSON.parse(JSON.stringify(x));
  function integer(raw,min,max,label){if(!['string','number'].includes(typeof raw)||!/^\d+$/.test(String(raw).trim()))throw Error(label+'需为 '+min+'–'+max+' 的整数。');const n=Number(raw);if(!Number.isSafeInteger(n)||n<min||n>max)throw Error(label+'需为 '+min+'–'+max+' 的整数。');return n;}
  function query(id){const q=QUERIES.find(q=>q.id===id);if(!q)throw Error('未知查询。');return clone(q);}
  function allowedQueries(split){return split==='user'?QUERIES.filter(q=>['U3','U4','U0'].includes(q.user)):QUERIES;}
  function fold(q,split){return split==='user'?(q.user==='U3'?'验证':'测试'):(q.at===40?'验证':'测试');}
  function config(raw={}){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('协议配置需为对象。');
    const c={split:'time',queryId:'Q1',candidateMode:'full',negatives:1,seed:42,k:3,leak:false,maturity:'closed',...raw};
    if(!['time','user'].includes(c.split)||!['full','sampled'].includes(c.candidateMode)||!['closed','open'].includes(c.maturity)||typeof c.leak!=='boolean')throw Error('协议选项无效。');
    if(!allowedQueries(c.split).some(q=>q.id===c.queryId))throw Error('此查询不在当前协议的评估用户中。');
    c.negatives=integer(c.negatives,0,4,'采样非正反馈项数');c.seed=integer(c.seed,0,999999,'种子');c.k=integer(c.k,1,6,'K');return c;
  }
  function fit(split,leak){
    if(!['time','user'].includes(split)||typeof leak!=='boolean')throw Error('训练协议无效。');
    const selected=EVENTS.filter(e=>(split==='time'||['U1','U2'].includes(e.user))&&(leak||e.time<=CUT));
    const counts=Object.fromEntries(ITEMS.map(i=>[i.id,0]));selected.forEach(e=>counts[e.item]++);
    return {records:clone(selected),counts,future:selected.filter(e=>e.time>CUT).map(e=>e.id),users:[...new Set(selected.map(e=>e.user))]};
  }
  function shuffled(ids,seed){let state=(seed+1)>>>0;const a=ids.slice();for(let i=a.length-1;i>0;i--){state=(Math.imul(state,1664525)+1013904223)>>>0;const j=Math.floor(state/4294967296*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
  function candidates(q,c){
    const eligible=ITEMS.filter(i=>i.available<=q.at).map(i=>i.id);
    if(c.candidateMode==='full')return {eligible,selected:eligible.slice(),sample:[],pending:false};
    // Labels define the offline sampled evaluation pool only; they never enter the scoring function.
    if(c.maturity==='open')return {eligible,selected:[],sample:[],pending:true};
    const positives=eligible.filter(id=>(q.labels[id]||0)>0),pool=eligible.filter(id=>!positives.includes(id));
    const sample=shuffled(pool,c.seed).slice(0,c.negatives);
    return {eligible,selected:eligible.filter(id=>positives.includes(id)||sample.includes(id)),sample,pending:false};
  }
  function rank(ids,counts){return ids.slice().sort((a,b)=>counts[b]-counts[a]||a.localeCompare(b,'en'));}
  function validateOrder(order,universe){if(!Array.isArray(order)||new Set(order).size!==order.length||order.length!==universe.length||order.some(id=>!universe.includes(id)))throw Error('排序须恰好包含当前候选一次。');}
  function metrics(order,labels,k,universe=order){
    k=integer(k,1,6,'K');validateOrder(order,universe);
    for(const [id,r] of Object.entries(labels)){if(!universe.includes(id)||!Number.isInteger(r)||r<0||r>2)throw Error('标签必须绑定当前候选且为 0、1、2。');}
    const positives=universe.filter(id=>(labels[id]||0)>0).length,limit=Math.min(k,order.length),rows=order.map((id,i)=>{const relevance=labels[id]||0,gain=2**relevance-1,discount=1/Math.log2(i+2);return {id,position:i+1,relevance,gain,discount,contribution:i<k?gain*discount:0,inTopK:i<k};});
    const hits=rows.filter(r=>r.inTopK&&r.relevance>0).length,dcg=rows.reduce((n,r)=>n+r.contribution,0);
    const ideal=universe.map(id=>labels[id]||0).sort((a,b)=>b-a).slice(0,k),idcg=ideal.reduce((n,r,i)=>n+(2**r-1)/Math.log2(i+2),0);
    return {k,effectiveK:limit,hits,positives,recall:positives?hits/positives:null,dcg,idcg,ndcg:idcg?dcg/idcg:null,rows};
  }
  function run(raw={},manualOrder){
    const c=config(raw),q=query(c.queryId),training=fit(c.split,c.leak),pool=candidates(q,c),order=manualOrder===undefined?rank(pool.selected,training.counts):manualOrder.slice();validateOrder(order,pool.selected);
    const mature=c.maturity==='closed',score=mature?metrics(order,q.labels,c.k,pool.selected):null;
    return {version:VERSION,config:c,query:q,fold:fold(q,c.split),observedAt:mature?q.end:q.end-1,training,pool,order,score,mature,valid:!training.future.length&&mature,manual:manualOrder!==undefined};
  }
  function move(order,from,to){integer(from,0,Math.max(0,order.length-1),'原位置');integer(to,0,Math.max(0,order.length-1),'新位置');if(!order.length)throw Error('没有可移动候选。');const a=order.slice(),[item]=a.splice(Number(from),1);a.splice(Number(to),0,item);return a;}
  function summarize(rows){const usable=rows.filter(r=>r.score&&r.score.recall!==null);return {total:rows.length,scored:usable.length,zeroPositive:rows.filter(r=>r.score&&r.score.positives===0).length,pending:rows.filter(r=>!r.score).length,invalid:rows.filter(r=>r.training.future.length>0).length,macroRecall:usable.length?usable.reduce((n,r)=>n+r.score.recall,0)/usable.length:null,macroNdcg:usable.length?usable.reduce((n,r)=>n+r.score.ndcg,0)/usable.length:null};}
  function batch(raw={}){const c=config(raw),selected=query(c.queryId),group=fold(selected,c.split),rows=allowedQueries(c.split).filter(q=>fold(q,c.split)===group).map(q=>run({...c,queryId:q.id}));return {fold:group,rows,summary:summarize(rows)};}
  const GAUC_ITEM_NAMES=['I1 深度长文','I2 实用攻略','I3 热门快讯','I4 泛娱乐图文'];
  const GAUC_FIXTURE={
    normal:{
      name:'正常模型（用户内排序准确）',
      U1:[0.56,0.52,0.46,0.36],
      U2:[0.58,0.64,0.45,0.38],
      U3:{all_neg:[0.37,0.60,0.35,0.34],mixed:[0.37,0.60,0.35,0.34],all_pos:[0.37,0.60,0.35,0.34]}
    },
    bias_inverted:{
      name:'反例模型（拉大用户基线偏置，但用户内排错）',
      U1:[0.94,0.84,0.80,0.90],
      U2:[0.50,0.60,0.56,0.46],
      U3:{all_neg:[0.24,0.20,0.16,0.12],mixed:[0.16,0.24,0.20,0.12],all_pos:[0.99,0.98,0.97,0.96]}
    }
  };
  function computeAuc(items){
    if(!Array.isArray(items))throw Error('样本列表须为数组。');
    const pos=[],neg=[];
    for(const it of items){
      if(!it||(it.label!==0&&it.label!==1)||typeof it.score!=='number'||!Number.isFinite(it.score))throw Error('每条样本须含 0/1 标签与有限分数。');
      if(it.label===1)pos.push(it.score);else neg.push(it.score);
    }
    const pairs=pos.length*neg.length;
    let strictWins=0, ties=0;
    for(const p of pos)for(const n of neg){
      if(p>n)strictWins++;
      else if(p===n)ties++;
    }
    const wins=strictWins+0.5*ties;
    return {auc:pairs?wins/pairs:null,wins,strictWins,ties,pairs,positives:pos.length,negatives:neg.length};
  }
  function computeGaucMetrics(userGroups){
    if(!Array.isArray(userGroups)||!userGroups.length)throw Error('用户分组不能为空。');
    const allItems=[];
    const perUser=userGroups.map(g=>{
      if(!g||typeof g.user!=='string'||!Array.isArray(g.items)||!g.items.length)throw Error('用户分组格式无效。');
      const r=computeAuc(g.items);
      g.items.forEach(it=>allItems.push({...it,user:g.user}));
      const singleLabelType=r.positives===0?'全负（无正例）':r.negatives===0?'全正（无负例）':null;
      return {user:g.user,role:g.role||'',sampleCount:g.items.length,...r,valid:r.auc!==null,singleLabelType,items:clone(g.items)};
    });
    const global=computeAuc(allItems);
    const validRows=perUser.filter(u=>u.valid);
    const excludedSingleLabel=perUser.length-validRows.length;
    const totalValidSamples=validRows.reduce((s,u)=>s+u.sampleCount,0);
    const macroGauc=validRows.length?validRows.reduce((s,u)=>s+u.auc,0)/validRows.length:null;
    const sampleWeightedGauc=totalValidSamples?validRows.reduce((s,u)=>s+u.sampleCount*u.auc,0)/totalValidSamples:null;
    const within={wins:0,pairs:0,ties:0,strictWins:0};
    const across={};
    for(const key of Object.keys(within)){
      within[key]=perUser.reduce((sum,user)=>sum+user[key],0);
      across[key]=global[key]-within[key];
    }
    return {global,within,across,perUser,totalUsers:perUser.length,validUsers:validRows.length,excludedSingleLabel,totalValidSamples,macroGauc,sampleWeightedGauc};
  }
  function evaluateGaucDemo(raw={}){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('GAUC 实验配置无效。');
    const model=raw.model===undefined?'normal':raw.model;
    const u3Mode=raw.u3Mode===undefined?'all_neg':raw.u3Mode;
    if(!['normal','bias_inverted'].includes(model))throw Error('模型选项须为 normal 或 bias_inverted。');
    if(!['all_neg','mixed','all_pos'].includes(u3Mode))throw Error('U3 标签模式须为 all_neg、mixed 或 all_pos。');
    const m=GAUC_FIXTURE[model];
    const u3Labels=u3Mode==='all_neg'?[0,0,0,0]:u3Mode==='all_pos'?[1,1,1,1]:[1,0,0,0];
    const u3Role=u3Mode==='all_neg'?'低活跃 · 全负单标签':u3Mode==='all_pos'?'高频点击 · 全正单标签':'低活跃 · 混合标签';
    const groups=[
      {user:'U1',role:'高活跃用户（3 正 1 负）',items:[1,1,1,0].map((label,i)=>({item:'I'+(i+1),title:GAUC_ITEM_NAMES[i],label,score:m.U1[i]}))},
      {user:'U2',role:'中低活跃用户（1 正 3 负）',items:[1,0,0,0].map((label,i)=>({item:'I'+(i+1),title:GAUC_ITEM_NAMES[i],label,score:m.U2[i]}))},
      {user:'U3',role:u3Role,items:u3Labels.map((label,i)=>({item:'I'+(i+1),title:GAUC_ITEM_NAMES[i],label,score:m.U3[u3Mode][i]}))}
    ];
    return {model,modelName:m.name,u3Mode,...computeGaucMetrics(groups)};
  }
  const api={VERSION,CUT,ITEMS:clone(ITEMS),EVENTS:clone(EVENTS),QUERIES:clone(QUERIES),GAUC_FIXTURE:clone(GAUC_FIXTURE),config,query,allowedQueries:split=>clone(allowedQueries(split)),fold,fit,shuffled,candidates,rank,validateOrder,metrics,run,move,summarize,batch,computeAuc,computeGaucMetrics,evaluateGaucDemo};
  root.RecommendationEvaluation=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof document==='undefined')return;const $=id=>document.getElementById(id),esc=root.Lesson.escape,num=x=>x===null?'未定义':Number(x.toFixed(6)).toString();
  let stage=0,result=null,manual=null;
  function read(){return {split:$('ceSplit').value,queryId:$('ceQuery').value,candidateMode:$('ceCandidates').value,negatives:$('ceNegatives').value,seed:$('ceSeed').value,k:$('ceK').value,leak:$('ceLeak').checked,maturity:$('ceMaturity').value};}
  function table(headers,rows){return '<div class="table-scroll"><table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(String(x))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';}
  function queries(){const old=$('ceQuery').value,rows=allowedQueries($('ceSplit').value);$('ceQuery').innerHTML=rows.map(q=>`<option value="${q.id}">${q.id} · ${q.user} · t=${q.at} · ${fold(q,$('ceSplit').value)}${q.id==='Q0'?' · 无已记录正反馈':''}</option>`).join('');if(rows.some(q=>q.id===old))$('ceQuery').value=old;}
  function clear(){stage=0;manual=null;result=null;$('ceError').textContent='';$('ceBatchResult').innerHTML='';render();}
  function render(){
    ['ceFitPanel','ceCandidatePanel','ceRankPanel','ceScorePanel'].forEach((id,i)=>{$(id).hidden=stage<i+1;});
    let r;try{r=run(read(),manual||undefined);$('ceError').textContent='';}catch(e){stage=0;result=null;$('ceStage').textContent='0/4 · 配置无效，旧结果已隐藏。';$('ceError').textContent=e.message;$('ceProtocol').textContent='修正配置后重新冻结协议。';$('ceTimeline').innerHTML='';['ceFitPanel','ceCandidatePanel','ceRankPanel','ceScorePanel'].forEach(id=>{$(id).hidden=true;});$('ceNext').disabled=true;$('ceAll').disabled=true;$('ceBack').disabled=true;$('ceBatch').disabled=true;return;}
    result=r;$('ceNext').disabled=stage===4;$('ceAll').disabled=false;$('ceBack').disabled=stage===0;$('ceBatch').disabled=false;
    $('ceStage').textContent=stage+'/4 · '+['冻结协议','选择训练记录','冻结候选并计分','检查排序','独立计算指标'][stage];
    $('ceProtocol').textContent=`${r.config.split==='time'?'按时间切分：训练用户可在后续评估中再次出现':'按用户切分：仅 U1、U2 参与训练，U3 验证，U4、U0 测试'}；训练截止 t = 30；当前查询 ${r.query.id}（${r.query.user}，请求时刻 t = ${r.query.at}，标签窗口 (${r.query.at}, ${r.query.end}]，观察至 t = ${r.observedAt}）。${r.config.leak?'注意：已开启未来日志泄漏故障，以下指标仅作诊断，不可作为有效结论。':''}`;
    const x=t=>45+t*7,ys={U1:55,U2:85,U3:115,U4:145},used=new Set(r.training.records.map(e=>e.id));
    $('ceTimeline').innerHTML=`<svg viewBox="0 0 650 200" role="img" aria-label="横轴逻辑时刻，纵轴用户；实心点是本次训练使用的记录，橙色点是越过截止的泄漏。"><title>训练记录与查询时间轴</title><rect x="45" y="32" width="210" height="125" fill="#eaf6f2"/>${Object.entries(ys).map(([u,y])=>`<text x="8" y="${y+4}">${u}</text><path d="M45 ${y}H605" stroke="#dae3ed"/>`).join('')}<path d="M255 25V166" stroke="#188778" stroke-dasharray="4 3"/><path d="M${x(r.query.at)} 25V166" stroke="#3866d9"/>${EVENTS.map(e=>`<circle cx="${x(e.time)}" cy="${ys[e.user]}" r="5" fill="${used.has(e.id)?e.time>CUT?'#b96532':'#188778':'#fff'}" stroke="${used.has(e.id)?'#566a80':'#a5b1c0'}"><title>${e.id} ${e.item} t=${e.time} ${used.has(e.id)?'进入训练':'未进入训练'}</title></circle>`).join('')}${[0,10,20,30,40,50,60,70,80].map(t=>`<text x="${x(t)}" y="185" text-anchor="middle">${t}</text>`).join('')}<text x="255" y="18" text-anchor="middle">训练截止 30</text><text x="${x(r.query.at)}" y="18" text-anchor="middle">请求 ${r.query.at}</text></svg>`;
    $('ceFit').innerHTML=table(['进入训练的记录','用户','物品','时刻'],r.training.records.map(e=>[e.id,e.user,e.item,e.time]))+`<p class="small">本次 ${r.training.records.length} 条；训练用户 ${esc(r.training.users.join('、')||'无')}。超过训练截止的记录：${esc(r.training.future.join('、')||'无')}。分数只来自这些计数，不接收查询标签。</p>`;
    $('ceCandidateNote').textContent=r.pool.pending?'窗口尚未结束，无法冻结“全部正反馈 + 采样项”的候选；采样与判分均暂缓。':`请求时可用 ${r.pool.eligible.join('、')}；实际候选 ${r.pool.selected.join('、')||'空'}。${r.config.candidateMode==='sampled'?'保留全部已标正反馈，额外采样 '+r.pool.sample.join('、')+'；这不是全目录评估。':'未做候选采样；本章允许再次推荐历史物品。'}`;
    $('ceCandidatesTable').innerHTML=table(['候选 ID','训练计数 / 排序分数'],r.pool.selected.map(id=>[id,r.training.counts[id]]));
    $('ceRanking').innerHTML=r.order.map((id,i)=>`<li><span class="ce-place">${i+1}</span><div><strong>${id} · ${esc(ITEMS.find(x=>x.id===id).title)}</strong><small>分数 ${r.training.counts[id]}${stage===4&&r.score?' · 标签 '+(r.query.labels[id]||0):''}${i<r.config.k?' · Top-K':''}</small></div><button class="btn" data-from="${i}" data-to="${i-1}" ${i===0?'disabled':''} aria-label="上移 ${id}">↑</button><button class="btn" data-from="${i}" data-to="${i+1}" ${i===r.order.length-1?'disabled':''} aria-label="下移 ${id}">↓</button></li>`).join('')||'<li>当前没有已冻结的候选排序。</li>';
    $('ceOrderMode').textContent=manual?'当前为手动次序；计分仍用同一候选与标签。换设置将恢复计数基线。':'当前为计数基线：分数降序，并列按字母 ID。';
    const s=r.score;$('ceScores').innerHTML=s?`<div class="ce-score"><p>Recall@${s.k}<strong>${num(s.recall)}</strong><small>${s.hits} / ${s.positives} 个已记录正反馈命中</small></p><p>NDCG@${s.k}<strong>${num(s.ndcg)}</strong><small>${num(s.dcg)} / ${num(s.idcg)}</small></p></div><p>${s.positives?'使用 '+s.effectiveK+' 个返回位置；标签 0 只表示本窗口没有记录正反馈。':'没有已记录正反馈：Recall 分母与 IDCG 都是 0，本页保留该查询，指标记未定义。'}</p>`:'<p>标签窗口未结束，暂不计分。即使已经看到一些反馈，也不能当作完整评估。</p>';
    $('ceTerms').innerHTML=s?table(['位置','物品','相关等级 r','增益 2^r−1','折扣 1/log₂(i+1)','计入 DCG'],s.rows.map(x=>[x.position,x.id,x.relevance,x.gain,num(x.discount),num(x.contribution)])):'';
    $('ceValidity').textContent=r.training.future.length?'无效实验：训练阶段混入了未来记录，以下指标仅用于观察泄漏的影响，不能作为改进依据。':r.mature?'时序检查通过：训练、候选与标签边界均未越界。':'标签尚未成熟：需等到观察窗口结束后再统一计分。';
  }
  $('ceSplit').addEventListener('change',()=>{queries();clear();});
  ['ceQuery','ceCandidates','ceMaturity','ceLeak'].forEach(id=>$(id).addEventListener('change',clear));['ceNegatives','ceSeed','ceK'].forEach(id=>$(id).addEventListener('input',clear));
  $('ceNext').addEventListener('click',()=>{stage=Math.min(4,stage+1);render();});$('ceAll').addEventListener('click',()=>{stage=4;render();});$('ceBack').addEventListener('click',()=>{stage=Math.max(0,stage-1);render();});
  $('ceRanking').addEventListener('click',e=>{const b=e.target.closest('button[data-from]');if(!b||b.disabled||!result)return;manual=move(result.order,b.dataset.from,b.dataset.to);stage=Math.max(stage,3);$('ceBatchResult').innerHTML='';render();});
  $('ceOriginal').addEventListener('click',()=>{manual=null;stage=Math.max(stage,3);render();});
  $('ceBatch').addEventListener('click',()=>{try{const b=batch(read()),s=b.summary;$('ceBatchResult').innerHTML=table(['查询','用户','候选数','Recall','NDCG','协议'],b.rows.map(r=>[r.query.id,r.query.user,r.pool.selected.length,r.score?num(r.score.recall):'未成熟',r.score?num(r.score.ndcg):'未成熟',r.training.future.length?'未来泄漏':'无未来训练记录']))+`<p>${b.fold}组：保留 ${s.total} 条查询，正反馈非空可计分 ${s.scored} 条，零正反馈 ${s.zeroPositive} 条，未成熟 ${s.pending} 条；存在泄漏 ${s.invalid} 条。宏平均 Recall = ${num(s.macroRecall)}，NDCG = ${num(s.macroNdcg)}（分母 ${s.scored}）。${s.invalid?'存在时间泄漏，平均数不能作为有效评估结果。':''}</p><p class="small">本表始终运行计数基线，不包含上方的手动调序。</p>`;}catch(e){$('ceError').textContent=e.message;}});
  $('ceReset').addEventListener('click',()=>{$('ceSplit').value='time';queries();$('ceQuery').value='Q1';$('ceCandidates').value='full';$('ceNegatives').value='1';$('ceSeed').value='42';$('ceK').value='3';$('ceLeak').checked=false;$('ceMaturity').value='closed';clear();});
  queries();render();
  const fmt4=x=>x===null?'未定义':x.toFixed(4);
  function renderGauc(){
    const model=$('ceGaucModel').value||'normal';
    const u3Mode=$('ceGaucU3Mode').value||'all_neg';
    const cur=evaluateGaucDemo({model,u3Mode});
    const base=evaluateGaucDemo({model:'normal',u3Mode});
    const inv=evaluateGaucDemo({model:'bias_inverted',u3Mode});
    const isInv=model==='bias_inverted';
    $('ceGaucToggleModel').textContent=isInv?'切回正常模型对比':'一键切换到反例模型（看全局 AUC 虚涨）';
    const dGlobal=inv.global.auc-base.global.auc,dGauc=inv.macroGauc-base.macroGauc;
    const counts = group => group.pairs ? `${group.wins}/${group.pairs}` : '无配对';
    $('cePairs').innerHTML=table(['模型','用户内合并','跨用户','全局'],[base,inv].map(row=>[
      row.modelName, counts(row.within), counts(row.across), counts(row.global)
    ]));
    $('ceGaucCards').innerHTML=
      `<div class="ce-gauc-card ${isInv?'warn':''}"><small>全局 AUC（Global AUC）</small><strong>${fmt4(cur.global.auc)}</strong><small>${cur.global.wins} / ${cur.global.pairs} （同分算半对）</small></div>`+
      `<div class="ce-gauc-card ${isInv?'warn':'good'}"><small>Macro GAUC（有效用户等权 UAUC）</small><strong>${fmt4(cur.macroGauc)}</strong><small>有效用户 ${cur.validUsers} / ${cur.totalUsers} 位</small></div>`+
      `<div class="ce-gauc-card ${isInv?'warn':'good'}"><small>Sample-weighted GAUC（样本量加权）</small><strong>${fmt4(cur.sampleWeightedGauc)}</strong><small>有效样本分母 ${cur.totalValidSamples} 条</small></div>`+
      `<div class="ce-gauc-card"><small>剔除单标签用户数</small><strong>${cur.excludedSingleLabel} 位</strong><small>${cur.excludedSingleLabel?'全正或全负用户不计入 GAUC 分母':'全部 3 位用户均有正负对'}</small></div>`;
    $('ceGaucVerdict').className='ce-gauc-alert'+(isInv?'':' ok');
    $('ceGaucVerdict').textContent=isInv
      ?`反例警报：相比正常模型，全局 AUC 从 ${fmt4(base.global.auc)} 虚涨到 ${fmt4(inv.global.auc)}（+${dGlobal.toFixed(4)}），但每位有效用户的内部 AUC 全部跌至 0.3333（低于随机猜测 0.50），Macro GAUC 暴跌 ${dGauc.toFixed(4)}！原因：反例靠“按用户活跃度抬高/压低整体基线”赢下了大量跨用户正负对，却把单次请求内部的排序彻底排错。`
      :`正常模型基线：全局 AUC = ${fmt4(base.global.auc)}，Macro GAUC = ${fmt4(base.macroGauc)}（U1 排对 3/3 = 1.0000，U2 排对 2/3 = 0.6667${u3Mode==='mixed'?'，U3 排对 2/3 = 0.6667':'，U3 为单标签用户已剔除'}）。点击上方按钮切到反例模型，观察全局 AUC 上涨与 GAUC 暴跌的背离。`;
    $('ceGaucUserTable').innerHTML=table(['用户','画像与标签构成','用户样本数','正例 / 负例','正负对数 (P×N)','折算胜对 / 总对数','用户内 AUC','GAUC 状态'],cur.perUser.map(u=>[u.user,u.role,u.sampleCount,`${u.positives} 正 / ${u.negatives} 负`,u.pairs,u.valid?`${u.wins} / ${u.pairs}`:'0 / 0（无正负对）',fmt4(u.auc),u.valid?'计入有效分母':'剔除：'+u.singleLabelType]));
    const flatRows=[];
    cur.perUser.forEach(u=>{
      const sorted=u.items.slice().sort((a,b)=>b.score-a.score||a.item.localeCompare(b.item,'en'));
      sorted.forEach((it,idx)=>flatRows.push([u.user,`第 ${idx+1} 位`,it.title,it.score.toFixed(2),it.label===1?'1（正例）':'0（负例）']));
    });
    $('ceGaucItemTable').innerHTML='<details><summary>展开 3 位用户 × 4 个物品（12 行）按当前模型分数排序明细</summary>'+table(['用户','用户内名次','物品','预测分','真实标签 y'],flatRows)+'</details>';
    const wExpr=cur.perUser.filter(u=>u.valid).map(u=>`${u.sampleCount}×${u.auc.toFixed(4)}`).join(' + ');
    $('ceGaucWeightNote').textContent=`样本加权公式核对：(${wExpr}) ÷ ${cur.totalValidSamples} = ${fmt4(cur.sampleWeightedGauc)}。本例每位用户恰好各有 4 条曝光，所以样本加权 GAUC 与用户等权 Macro GAUC 数值一致；当线上重度用户曝光量远高于轻度用户时，样本加权 GAUC 会更偏向重度用户的排序体验，而 Macro GAUC（UAUC）让每位有效用户权重相同。`;
  }
  ['ceGaucModel','ceGaucU3Mode'].forEach(id=>$(id).addEventListener('change',renderGauc));
  $('ceGaucToggleModel').addEventListener('click',()=>{$('ceGaucModel').value=($('ceGaucModel').value||'normal')==='normal'?'bias_inverted':'normal';renderGauc();});
  $('ceTie').addEventListener('click',()=>{
    const pair=computeAuc([{label:1,score:0.5},{label:0,score:0.5}]);
    $('ceTieAnswer').textContent=`严格胜出 ${pair.strictWins} 对，同分 ${pair.ties} 对。AUC = (0 + 0.5 × 1) / 1 = ${pair.auc}。若拿走负例，分母为 0，AUC 无定义。`;
  });
  $('ceGaucReset').addEventListener('click',()=>{$('ceTieAnswer').textContent='';$('ceGaucModel').value='normal';$('ceGaucU3Mode').value='all_neg';renderGauc();});
  renderGauc();
})(typeof globalThis!=='undefined'?globalThis:window);
