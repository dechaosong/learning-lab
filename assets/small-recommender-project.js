(function(root){
'use strict';
const c=root.SmallRecommenderProject;if(!c||typeof document==='undefined')return;
const $=id=>document.getElementById(id);if(!$('pLab'))return;
let state=c.makeState();
const fmt=v=>v===null||v===undefined?'未定义':typeof v==='number'?v!==0&&Math.abs(v)<1e-5?v.toExponential(6):String(+v.toFixed(9)):String(v),short=id=>id.replace('P01-',''),list=ids=>ids.length?ids.map(short).join(' → '):'空',vec=v=>v?'['+v.map(fmt).join(', ')+']':'—';
const names={popular:'热门基线',cf:'仅 CF 召回',mf:'仅 MF 召回',unionMF:'合并池＋MF 排序',ranked:'合并池＋排序（去 MMR）',final:'完整流水线',fullRank:'完整 8 候选排序诊断',noCF:'去 CF 召回（同排序器）',noMF:'去 MF 召回（同排序器）',noContent:'去内容特征（独立重训 200 步）'};
function el(tag,value){const e=document.createElement(tag);if(value!==undefined)e.textContent=String(value);return e;}
function text(id,v){$(id).textContent=v;}
function table(target,heads,rows,wide=false){const host=typeof target==='string'?$(target):target;host.replaceChildren();if(!rows.length)return;const wrap=el('div');wrap.className='table-scroll';wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',heads.join('、')+'，可用键盘横向滚动');const t=el('table');if(wide)t.className='p-wide';const h=el('thead'),hr=el('tr');heads.forEach(v=>{const th=el('th',v);th.setAttribute('scope','col');hr.append(th);});h.append(hr);t.append(h);const b=el('tbody');rows.forEach(row=>{const tr=el('tr');row.forEach(v=>tr.append(el('td',v)));b.append(tr);});t.append(b);wrap.append(t);host.append(wrap);}
function curve(id,history,maxStep,label){const host=$(id);host.replaceChildren();if(!history.length)return;const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 700 255');svg.setAttribute('role','img');svg.setAttribute('aria-label',label+'，横轴真实更新步数，纵轴训练目标，0起点');const max=Math.max(.7,...history.map(h=>h.loss))*1.05,X=step=>62+step/maxStep*600,Y=loss=>205-loss/max*160;function add(tag,attrs,value){const e=document.createElementNS(svg.namespaceURI,tag);Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,v));if(value!==undefined)e.textContent=value;svg.append(e);}add('path',{d:'M62 40V205H665',fill:'none',stroke:'#a9bad2'});for(const y of [0,max/2,max]){add('line',{x1:62,x2:665,y1:Y(y),y2:Y(y),stroke:'#e0e8f3'});add('text',{x:9,y:Y(y)+4},y.toFixed(3));}for(const x of [0,maxStep/2,maxStep])add('text',{x:X(x)-10,y:224},String(x));add('polyline',{points:history.map(h=>X(h.step)+','+Y(h.loss)).join(' '),fill:'none',stroke:'#3866d9','stroke-width':2.5});if(history.length===1)add('circle',{cx:X(history[0].step),cy:Y(history[0].loss),r:4.5,fill:'#3866d9'});add('text',{x:64,y:23},label+'（纵轴从 0 起按当前最大值缩放）');add('text',{x:510,y:247},'已完成更新步数');host.append(svg);}
function validIndex(){try{c.requireIndex(state);return true;}catch(_){return false;}}
function ready(){try{c.requireRanker(state);return true;}catch(_){return false;}}
function staticData(){table('pCatalog',['编号 / 短名','音频标题','三维内容特征','主题 / 发布者','上架 / 特征可见'],c.ITEMS.map(i=>[i.id+' / '+short(i.id),i.title,vec(i.x),i.topic+' / '+i.publisher,i.availableAt+' / '+i.featuresKnownAt]));table('pExposureData',['曝光 ID','用户 / 物品','曝光 / 窗口结束 / 可见','目标事件时刻','成熟标签 y'],c.EXPOSURES.map(e=>[e.id,short(e.user)+' / '+short(e.item),[e.at,e.end,e.knownAt].join(' / '),e.eventAt===null?'窗口内无已记录目标事件':e.eventAt,e.y]));table('pRequestData',['请求 / 用户','请求 / 结束 / 可见','合法候选全集','完整正例','回放曝光条数'],c.REQUESTS.map(q=>[q.id+' / '+short(q.user),q.at+' / '+q.end+' / 50',list(c.IDS),q.positive.length?list(q.positive):'空（仍保留在报告中）',q.exposures.length]));table('pReplayData',['回放曝光 ID','请求 / 物品','曝光 / 结束 / 可见','目标事件时刻','成熟标签 y'],c.REQUESTS.flatMap(q=>q.exposures.map(e=>[e.id,q.id+' / '+short(e.item),e.at+' / '+q.end+' / '+e.knownAt,e.eventAt===null?'窗口内无已记录目标事件':e.eventAt,e.y])));}
function render(){
 const s=state,idx=validIndex(),done=ready();text('pStatus',c.VERSION+' · 修订 '+s.revision+' · MF '+ (s.mf?s.mf.steps:0)+'/400 · 排序器 '+(s.ranker?s.ranker.steps:0)+'/200'+(s.source&&!s.source.valid?' · 无效未来泄漏配方':'')+(s.recipe==='zero'?' · 全零初始化边界':''));$('pStatus').className='readout'+(s.source&&!s.source.valid?' p-invalid':'');text('pSeen',s.seenEvaluation?'本会话已查看公开评测报告或回放标签；后续调参属于公开数据上的探索，恢复默认仍保留此记录。':'本会话尚未展开完整评测报告；展开上方公开数据或生成阶段 8 报告后，将标记为已查看。');
 $('pApply').disabled=s.applied;$('pBuild').disabled=!s.applied||Boolean(s.source);['pMFStep','pMFBatch','pMFAll'].forEach(id=>$(id).disabled=!s.mf||s.mf.steps>=400);$('pIndex').disabled=!s.mf||s.mf.steps!==400||idx;$('pRecallNow').disabled=!idx;$('pStale').disabled=!idx;$('pRankInit').disabled=!idx||Boolean(s.ranker);['pRankStep','pRankBatch','pRankAll'].forEach(id=>$(id).disabled=!idx||!s.ranker||s.ranker.steps>=200);$('pServe').disabled=!done;['pMMRStep','pMMRAll'].forEach(id=>$(id).disabled=!done||!s.route||Boolean(s.mmr&&s.mmr.done));$('pReport').disabled=!done||!s.mmr||!s.mmr.done;$('pCompare').disabled=!done||!s.mmr||!s.mmr.done||s.config.observed!==50;$('pCopy').disabled=!s.applied;
 text('pProtocol',s.applied?'时间规则已冻结：历史表示截止 20，排序训练截止 30，请求时刻 40，评测窗口成熟时刻 50。':'尚未冻结；修改上游配方后，旧模型与下游派生结果已清除。');table('pAudit',['事件 ID','用户 / 物品','发生时刻 / 可见时刻','纳入表示训练？','时间检查'],s.audit?s.audit.map(a=>[a.event.id,short(a.event.user)+' / '+short(a.event.item),a.event.eventAt+' / '+a.event.knownAt,a.included?'是':'否',a.reasons.length?a.reasons.join('；')+(a.included?'；故障强行纳入，评测失效':''):'满足两项截止条件']):[]);
 table('pHistory',['用户',...c.IDS.map(short)],s.source?s.source.R.map((r,u)=>[short(c.USERS[u]),...r]):[]);table('pCF',['物品','完整图邻居（最多 3 个）','U1 分子 / 分母','U1 分数'],s.source?s.source.displayCF.details.map(d=>[short(d.id),d.neighbors.map(n=>short(n.id)+':'+fmt(n.sim)).join('；'),fmt(d.numerator)+' / '+fmt(d.denominator),fmt(d.score)]):[]);text('pCFNote',s.source?'热门计数 '+vec(s.source.popularity)+'；热门 Top 3：'+list(c.sorted(s.source.popularity).slice(0,3))+'。上表为建图诊断，在线服务工作量另计实际回放。':'尚未建图。');
 text('pMFInfo',s.mf?'已完成 '+s.mf.steps+' 步真实更新；损失 '+fmt(s.mf.history[0].loss)+' → '+fmt(s.mf.history.at(-1).loss)+'；梯度训练项 '+s.mf.gradientTerms+'；监控前向项 '+s.mf.monitorTerms+'（初始化 48 ＋ 每次更新后 48）。'+(s.mf.last?' 最近一步 gP(U1) = '+vec(s.mf.last.before.gradient.P[0])+'；P 与 Q 从同一旧参数同步更新。':''):'尚未初始化。');table('pMFModel',['参数行','第 1 维','第 2 维'],s.mf?[...s.mf.model.P.map((r,i)=>['P / '+short(c.USERS[i]),...r.map(fmt)]),...s.mf.model.Q.map((r,i)=>['Q / '+short(c.IDS[i]),...r.map(fmt)])]:[]);curve('pMFCurve',s.mf?s.mf.history:[],400,'MF 加权 BCE ＋ 正则');
 text('pIndexInfo',s.index?'索引绑定模型 '+s.index.modelId+'；当前模型 '+s.mf.id+'；目录版本 '+s.index.catalogId+'。'+(idx?'版本一致，可用于检索。':'索引已陈旧，必须重建；旧服务结果已隐藏。'):'MF 完成 400 步后才能冻结索引。');table('pIndexTable',['索引物品','冻结向量 Q','来源模型'],s.index?s.index.rows.map(r=>[short(r.id),vec(r.v),s.index.modelId]):[]);
 text('pRankInfo',s.ranker?'已完成 '+s.ranker.steps+' 步真实更新；损失 '+fmt(s.ranker.history[0].loss)+' → '+fmt(s.ranker.history.at(-1).loss)+'；冻结 MF '+s.ranker.mfId+'。训练样本共 48 条（12 正 / 36 零），仅在训练集上拟合标准化参数。':'索引就绪后，请先构建 48 条排序训练特征。');table('pRankModel',['统计量 / 权重','CF 分数','MF 点积','内容余弦','热门计数 / 6'],s.ranker?[['训练均值',...s.ranker.mean.map(fmt)],['总体标准差',...s.ranker.sd.map(fmt)],['权重 W',...s.ranker.W.slice(1).map(fmt)],['截距 W₀',fmt(s.ranker.W[0]),'不正则化','数据版本 '+s.ranker.sourceId,'标准差为 0 时特征置 0']]:[]);table('pRankTrain',['U1 训练曝光 / 标签 y','原始 4 维特征','标准化 5 维 x','冻结 MF'],s.ranker?s.ranker.rows.slice(0,8).map(r=>[r.id+' / '+r.y,vec(r.raw),vec(r.x),s.ranker.mfId]):[],true);curve('pRankCurve',s.ranker?s.ranker.history:[],200,'曝光 BCE ＋ 权重正则');
 const rec=s.route||s.recall;text('pRouteInfo',s.route?'已回放请求 '+s.route.request+'；'+(s.route.fallback?'整条路径回退：'+s.route.fallback:'召回与排序使用同一冻结模型')+'。合法候选全集 8 项，本次召回池 '+s.route.pool.length+' 项。':rec?'已检索请求 '+rec.request+'，尚未执行排序回放。':'当前请求尚未检索或排序；修改请求、召回池或召回数 R 会清除旧结果。');table('pRecall',['当前请求','CF 召回','MF 召回','合并去重池','合法候选全集'],rec?[[rec.request,rec.cold?'冷启动，整路回退热门':list(rec.cf),rec.cold?'无用户向量':list(rec.mf),list(rec.pool),list(rec.eligible)]]:[]);table('pScores',['物品 / 排名','原始 CF / MF / 内容 / 热门','标准化 x（含截距）','逐项 logit 贡献','logit / sigmoid 效用'],s.route?s.route.ranked.map((r,i)=>[short(r.id)+' / '+(i+1),vec(r.raw),vec(r.x),vec(r.contributions),r.logit===undefined?'热门回退 '+fmt(r.score):fmt(r.logit)+' / '+fmt(r.score)]):[],true);
 text('pMMRInfo',s.mmr?'已交付 '+list(s.mmr.selected)+'（'+s.mmr.selected.length+'/3）· '+(s.mmr.done?'已完成':'可继续单步选择')+(s.mmr.fallback?'；冷启动或缺失时整路回退热门，跳过 MMR':''):'尚未重排；调整 λ 或发布者上限后，旧重排与报告已清除。');$('pMMRTrace').replaceChildren();if(s.mmr)s.mmr.steps.forEach((st,j)=>{const panel=el('div'),title=el('p','第 '+(j+1)+' 步：'+(st.chosen?'选择 '+short(st.chosen):'无满足约束的候选项，停止'));panel.append(title);const host=el('div');host.className='p-table';panel.append(host);table(host,['候选','排序效用','最大同主题冗余','MMR 增量','约束检查'],st.rows.map(r=>[short(r.id),fmt(r.score),r.redundancy,fmt(r.increment),r.reason]));$('pMMRTrace').append(panel);});
 const picked=[],seenPublishers=new Map(),decisions=[];
 if(s.route?.cold){
  for(const row of s.route.ranked){
   const publisher=c.ITEMS.find(item=>item.id===row.id).publisher;
   const count=seenPublishers.get(publisher)||0;
   const skip=count>=s.config.cap;
   decisions.push(short(row.id)+'('+publisher+')'+(skip?'跳过':'保留'));
   if(skip)continue;
   seenPublishers.set(publisher,count+1);
   picked.push(row.id);
   if(picked.length===3)break;
  }
 }
 text('coldAlternative',s.route?.cold?'假设对当前热门池也执行上限 '+s.config.cap+'，逐项检查 '+decisions.join(' → ')+'。结果 '+list(picked)+'。':'选择 Qcold 并回放排序后，可在这里比较两种上限规则。');
 $('pFindDifference').disabled=!s.report||s.config.observed!==50||!s.source.valid;
 if(!s.report)text('pDifference','');
 text('pReportInfo',s.report?reportText(s.report.final):s.config.observed===49?'观察时刻 49：完整评测窗口尚未成熟，允许回放模型，但暂停打分与消融比较。':'完成重排后可生成 6 请求完整报告；未生成前不展示旧成绩。');table('pReportTable',['请求 / 冷启动','完整正例数','热门列表','热门 Recall / NDCG','完整链列表','完整链 Recall / NDCG','召回 Recall / 状态'],s.report?s.report.final.rows.map((r,i)=>{const b=s.report.popular.rows[i],m=r.metric;return [r.request+(r.cold?' / 冷启动':''),m?m.positives:'未成熟',list(b.order),m?fmt(b.metric.recall)+' / '+fmt(b.metric.ndcg):'暂停',list(r.order),m?fmt(m.recall)+' / '+fmt(m.ndcg):'暂停',fmt(r.retrieval)+' / '+(r.valid?'有效':'无效（仅作诊断）')];}):[],true);
 table('pCompareTable',['对比方案','总数 / 可评 / 零正例 / 冷启动','有效宏 Recall / NDCG','诊断 Recall / NDCG','回放工作量：点积 / CF 边 / 特征行 / 排序行 / 主题对'],s.comparison?s.comparison.methods.map(r=>[names[r.method],[r.summary.total,r.summary.scored,r.summary.zeroPositive,r.summary.cold].join(' / '),fmt(r.summary.macro.recall)+' / '+fmt(r.summary.macro.ndcg),fmt(r.summary.diagnostic.recall)+' / '+fmt(r.summary.diagnostic.ndcg),costInline(r.cost)+'；热门读取 '+(r.cost.popularityReads||0)+' 条']):[],true);text('pAblationInfo',s.comparison?'去内容排序器从零权重独立重训 200 步：梯度项 '+s.comparison.ablation.gradientTerms+'，监控项 '+s.comparison.ablation.monitorTerms+'，特征构造 48 行；内容均值 / 标准差 = 0 / 0，权重 W = '+vec(s.comparison.ablation.W)+'。主模型与当前重排不受影响。':'所有方案共享同一合法候选全集、完整正例分母与训练预算；消融内容特征时必须重新训练排序器，不能只把现有权重归零。');
 const costs=[];if(s.source)costs.push(['协同图构建','8 × 8 物品对，每对 6 维','64 次列点积 ＋ '+s.source.displayCF.edges+' 条 U1 诊断邻边','离线建图诊断，不等同于单次在线延迟']);if(s.mf)costs.push(['MF 梯度训练','48 项 / 步 × '+s.mf.steps,s.mf.gradientTerms+' 项','28 参数同步写入 '+s.mf.steps*28+' 次'],['MF 监控前向','初始化 48 ＋ 每步更新后 48',s.mf.monitorTerms+' 项','曲线逐点实算，本身也有计算开销']);if(s.ranker)costs.push(['排序器梯度训练','48 曝光 / 步 × '+s.ranker.steps,s.ranker.gradientTerms+' 项','5 参数同步写入 '+s.ranker.steps*5+' 次'],['排序器监控前向','初始化 48 ＋ 每步更新后 48',s.ranker.monitorTerms+' 项','独立于梯度训练统计'],['训练特征与标准化','48 行 × 4 特征',s.ranker.featureRows+' 行','仅在训练集拟合均值与标准差']);costs.push(['交互服务累计（可重复）','点积 / CF 边 / 特征行 / 排序行 / 主题对',costInline(s.serviceCost)+'；热门读取 '+(s.serviceCost.popularityReads||0)+' 条','每次在线回放累加，重建图后清零']);if(s.report)costs.push(['报告：热门基线','仅读取热门计数',s.report.popular.cost.popularityReads+' 项','报告单独回放，不与训练混淆'],['报告：完整流水线','点积 / CF 边 / 特征行 / 排序行 / 主题对',costInline(s.report.final.cost)+'；热门读取 '+(s.report.final.cost.popularityReads||0)+' 条','6 条请求全部真实回放']);if(s.comparison)costs.push(['去内容消融重训','200 步 × 48',s.comparison.ablation.gradientTerms+' 梯度项 / '+s.comparison.ablation.monitorTerms+' 监控项','另计 48 行训练特征，不混入主训练预算']);table('pCost',['阶段','统计方式','实际数量','说明'],costs,true);text('pJSON',JSON.stringify(c.artifact(s),null,2));
}
function costInline(v){return ['vectorDots','cfEdges','featureRows','rankScores','topicPairs'].map(k=>v[k]||0).join(' / ');}
function reportText(r){const s=r.summary,m=s.valid?s.macro:s.diagnostic;return (s.pending?'窗口未成熟：':'')+'total '+s.total+' / scored '+s.scored+' / zeroPositive '+s.zeroPositive+' / cold '+s.cold+' / pending '+s.pending+' / invalid '+s.invalid+'；'+(s.valid?'有效宏':'无效泄漏，仅诊断宏')+'Recall='+fmt(m.recall)+'，NDCG='+fmt(m.ndcg)+'。零正例不混宏均值。';}
function act(fn){try{state=fn(state);text('pError','');if($('pCopyStatus'))text('pCopyStatus','');render();}catch(e){if($('pCopyStatus'))text('pCopyStatus','');text('pError',e.message);render();}}
function bind(id,fn){$(id).addEventListener('click',()=>act(fn));}
bind('pApply',s=>c.apply(s,$('pRecipe').value));bind('pBuild',c.build);bind('pMFStep',s=>c.trainMF(s,1));bind('pMFBatch',s=>c.trainMF(s,Math.min(40,400-s.mf.steps)));bind('pMFAll',s=>c.trainMF(s,400-s.mf.steps));bind('pIndex',c.buildIndex);bind('pRecallNow',c.recall);bind('pStale',c.staleIndex);bind('pRankInit',c.initRanker);bind('pRankStep',s=>c.trainRanker(s,1));bind('pRankBatch',s=>c.trainRanker(s,Math.min(20,200-s.ranker.steps)));bind('pRankAll',s=>c.trainRanker(s,200-s.ranker.steps));bind('pServe',c.serve);bind('pMMRStep',s=>c.stepMMR(s,false));bind('pMMRAll',s=>c.stepMMR(s,true));bind('pReport',c.report);bind('pCompare',c.compare);
const fields={pRequest:'request',pObserved:'observed',pWidth:'width',pPool:'pool',pLambda:'lambda',pCap:'cap'};for(const [id,key]of Object.entries(fields))$(id).addEventListener('change',()=>act(s=>c.configure(s,{[key]:['request','pool'].includes(key)?$(id).value:Number($(id).value)})));
function fill(){ $('pRecipe').value=state.recipe;for(const [id,key]of Object.entries(fields))$(id).value=String(state.config[key]);}
bind('pReset',s=>{const n=c.reset(s);state=n;fill();return n;});$('pRecipe').addEventListener('change',()=>act(s=>c.freeze({...c.reset(s),recipe:$('pRecipe').value,config:s.config})));
if($('pDataDisclosure'))$('pDataDisclosure').addEventListener('toggle',()=>{if($('pDataDisclosure').open)act(c.markSeen);});
$('pCopy').addEventListener('click',async()=>{const value=JSON.stringify(c.artifact(state),null,2);try{if(!root.navigator||!root.navigator.clipboard)throw Error('当前环境没有剪贴板权限');await root.navigator.clipboard.writeText(value);text('pError','');if($('pCopyStatus'))text('pCopyStatus','JSON已复制到本机剪贴板。');}catch(_){if($('pCopyStatus'))text('pCopyStatus','');text('pError','剪贴板不可用；展开第8阶段的结果JSON后手动复制。');}});
$('pReflection').addEventListener('click',()=>{const raw=$('pA10').value.trim();text('pReflectionFeedback',raw?'请展开参考，逐项核对：训练拟合、召回遗漏、固定评价与业务验证。开放解释不自动判掌握，也不写“通过”记录。':'请先写出你的解释；可展开参考要点再自主核对。');});
$('pFindDifference').addEventListener('click',()=>{
 const {popular,final}=state.report;
 const gaps=final.rows.map((row,i)=>({row,base:popular.rows[i]}))
   .filter(x=>x.row.metric.recall!==null)
   .map(x=>({...x,delta:x.row.metric.recall-x.base.metric.recall}))
   .sort((a,b)=>a.delta-b.delta);
 const {row,base,delta}=gaps[0];
 const q=c.REQUESTS.find(x=>x.id===row.request);
 const describe=r=>'候选 '+list(r.pool)+'，交付 '+list(r.order)+'，命中 '+r.metric.hits+'/'+q.positive.length;
 text('pDifference',(delta<0?'最大损失（并列取首条）':'没有损失，最小差值')+' · '+q.id+'，相关项 '+list(q.positive)+'。热门'+describe(base)+'。完整链'+describe(row)+'。对宏 Recall@3 差值贡献 '+fmt(delta)+' / '+gaps.length+' = '+fmt(delta/gaps.length)+'。');
});
const logQuestion=c.REQUESTS.find(q=>q.id==='Q2');
function showLog(reveal){
 $('pShowLabels').setAttribute('aria-expanded',String(reveal));
 text('pShowLabels',reveal?'重新遮住未展示项':'揭开未展示项标签');
 text('pLogLabels',c.IDS.map(id=>short(id)+' = '+(reveal||BUDGET_POPULAR_TOP3.includes(id)?Number(logQuestion.positive.includes(id)):'？')).join(' · '));
}
staticData();fill();render();
const BUDGET_POPULAR_TOP3=c.freeze(['P01-B','P01-A','P01-D']);
let labelsVisible=false;
showLog(false);
$('pShowLabels').addEventListener('click',()=>{
 labelsVisible=!labelsVisible;
 showLog(labelsVisible);
 act(c.markSeen);
});
const BUDGET_K_RANK=4,BUDGET_K_DELIVER=3;
const BUDGET_STRATEGIES=c.freeze({
 global:'① 统一按粗排分截断（Top 4 进精排）',
 quota:'② 分路保送配额（每路至少保送 2 条进精排）',
 learned:'③ 学习型粗排打分（贴近精排的轻量分 Top 4）'
});
const BUDGET_CHANNEL_LABEL=c.freeze({cf:'协同召回',semantic:'语义/冷启召回',none:'未召回'});
const BUDGET_REQUESTS=c.freeze([
 {id:'R1',label:'科普长尾偏好',positives:['P01-C','P01-G'],timeoutTarget:false,
  channels:{'P01-B':'cf','P01-A':'cf','P01-D':'cf','P01-E':'cf','P01-C':'semantic','P01-G':'semantic','P01-F':'semantic','P01-H':'none'},
  coarse:{'P01-B':.86,'P01-A':.81,'P01-D':.77,'P01-E':.74,'P01-C':.58,'P01-G':.54,'P01-F':.49,'P01-H':null},
  learned:{'P01-C':.89,'P01-G':.83,'P01-A':.75,'P01-B':.69,'P01-D':.62,'P01-E':.54,'P01-F':.46,'P01-H':null},
  fine:{'P01-C':.92,'P01-G':.87,'P01-A':.72,'P01-B':.65,'P01-D':.61,'P01-E':.52,'P01-F':.48,'P01-H':.30}},
 {id:'R2',label:'自然探索偏好',positives:['P01-E','P01-F'],timeoutTarget:true,
  channels:{'P01-E':'cf','P01-F':'cf','P01-B':'cf','P01-A':'cf','P01-C':'semantic','P01-G':'semantic','P01-D':'none','P01-H':'none'},
  coarse:{'P01-E':.85,'P01-F':.82,'P01-B':.78,'P01-A':.75,'P01-C':.56,'P01-G':.51,'P01-D':null,'P01-H':null},
  learned:{'P01-E':.88,'P01-F':.85,'P01-B':.71,'P01-A':.66,'P01-C':.52,'P01-G':.47,'P01-D':null,'P01-H':null},
  fine:{'P01-E':.91,'P01-F':.88,'P01-B':.70,'P01-A':.64,'P01-C':.55,'P01-G':.49,'P01-D':.44,'P01-H':.35}},
 {id:'R3',label:'温热协同主导（配额挤出对照）',positives:['P01-A','P01-D'],timeoutTarget:false,
  channels:{'P01-B':'cf','P01-H':'cf','P01-A':'cf','P01-D':'cf','P01-C':'semantic','P01-G':'semantic','P01-F':'semantic','P01-E':'none'},
  coarse:{'P01-B':.84,'P01-H':.80,'P01-A':.78,'P01-D':.75,'P01-C':.62,'P01-G':.57,'P01-F':.48,'P01-E':null},
  learned:{'P01-A':.87,'P01-D':.84,'P01-B':.72,'P01-H':.67,'P01-C':.53,'P01-G':.45,'P01-F':.39,'P01-E':null},
  fine:{'P01-A':.90,'P01-D':.86,'P01-B':.73,'P01-H':.68,'P01-C':.54,'P01-G':.46,'P01-F':.40,'P01-E':.32}},
 {id:'R4',label:'冷热混合偏好',positives:['P01-B','P01-C'],timeoutTarget:false,
  channels:{'P01-B':'cf','P01-D':'cf','P01-H':'cf','P01-E':'cf','P01-C':'semantic','P01-G':'semantic','P01-A':'none','P01-F':'none'},
  coarse:{'P01-B':.87,'P01-D':.81,'P01-H':.76,'P01-E':.73,'P01-C':.59,'P01-G':.50,'P01-A':null,'P01-F':null},
  learned:{'P01-C':.88,'P01-B':.84,'P01-D':.70,'P01-H':.61,'P01-E':.54,'P01-G':.45,'P01-A':null,'P01-F':null},
  fine:{'P01-C':.91,'P01-B':.85,'P01-D':.69,'P01-H':.60,'P01-E':.55,'P01-G':.47,'P01-A':.41,'P01-F':.33}},
 {id:'R5',label:'故事冷热混合',positives:['P01-H','P01-G'],timeoutTarget:true,
  channels:{'P01-H':'cf','P01-B':'cf','P01-D':'cf','P01-E':'cf','P01-G':'semantic','P01-C':'semantic','P01-F':'semantic','P01-A':'none'},
  coarse:{'P01-H':.83,'P01-B':.79,'P01-D':.76,'P01-E':.72,'P01-G':.60,'P01-C':.53,'P01-F':.47,'P01-A':null},
  learned:{'P01-G':.86,'P01-H':.82,'P01-B':.69,'P01-D':.61,'P01-C':.54,'P01-E':.50,'P01-F':.42,'P01-A':null},
  fine:{'P01-G':.89,'P01-H':.84,'P01-B':.68,'P01-D':.62,'P01-C':.56,'P01-E':.51,'P01-F':.43,'P01-A':.37}},
 {id:'R6',label:'召回盲区上限对照',positives:['P01-F','P01-C'],timeoutTarget:false,
  channels:{'P01-B':'cf','P01-A':'cf','P01-D':'cf','P01-H':'cf','P01-F':'semantic','P01-G':'semantic','P01-C':'none','P01-E':'none'},
  coarse:{'P01-B':.85,'P01-A':.80,'P01-D':.77,'P01-H':.74,'P01-F':.61,'P01-G':.52,'P01-C':null,'P01-E':null},
  learned:{'P01-F':.87,'P01-A':.72,'P01-B':.68,'P01-D':.61,'P01-H':.54,'P01-G':.45,'P01-C':null,'P01-E':null},
  fine:{'P01-F':.90,'P01-C':.88,'P01-A':.71,'P01-B':.66,'P01-D':.60,'P01-H':.55,'P01-G':.46,'P01-E':.34}}
]);
function scoreSort(ids,map){return ids.slice().sort((a,b)=>Math.round(map[b]*1e12)-Math.round(map[a]*1e12)||a.localeCompare(b,'en'));}
function evaluateBudgetSlate(strategy='global',timeoutEnabled=false,fineFailure=false){
 if(!BUDGET_STRATEGIES[strategy])throw Error('未知粗排策略：'+String(strategy));
 const degradedFlag=Boolean(timeoutEnabled);
 const reasonBuckets={入选交付:[],召回未进:[],粗排截断:[],超时降级:[],精排落选:[]};
 const requests=BUDGET_REQUESTS.map(req=>{
  const scoreMap=strategy==='learned'?req.learned:req.coarse;
  const recalled=c.IDS.filter(id=>req.channels[id]!=='none');
  const coarseOrdered=scoreSort(recalled,scoreMap);
  let preSelected;
  if(strategy==='quota'){
   const cfTop=scoreSort(recalled.filter(id=>req.channels[id]==='cf'),scoreMap).slice(0,2);
   const semTop=scoreSort(recalled.filter(id=>req.channels[id]==='semantic'),scoreMap).slice(0,2);
   preSelected=[...cfTop,...semTop];
   for(const id of coarseOrdered){if(preSelected.length>=BUDGET_K_RANK)break;if(!preSelected.includes(id))preSelected.push(id);}
  }else{
   preSelected=coarseOrdered.slice(0,BUDGET_K_RANK);
  }
  const fine=fineFailure&&req.id==='R2'?{...req.fine,'P01-F':.40}:req.fine;
  const normalFineOrder=scoreSort(preSelected,fine);
  const normalDelivered=normalFineOrder.slice(0,BUDGET_K_DELIVER);
  const degraded=degradedFlag&&req.timeoutTarget;
  const delivered=degraded?BUDGET_POPULAR_TOP3.slice():normalDelivered.slice();
  const metric=c.metrics(delivered,req.positives,BUDGET_K_DELIVER,c.IDS);
  const normalMetric=c.metrics(normalDelivered,req.positives,BUDGET_K_DELIVER,c.IDS);
  const candidates=c.IDS.map(id=>{
   const item=c.ITEMS[c.IDS.indexOf(id)],channel=req.channels[id],inRecall=channel!=='none',inPreRank=preSelected.includes(id);
   const coarseScore=inRecall?scoreMap[id]:null,coarseRank=inRecall?coarseOrdered.indexOf(id)+1:null;
   const fineRank=!degraded&&inPreRank?normalFineOrder.indexOf(id)+1:null;
   const deliveredRank=delivered.indexOf(id)+1;
   let reason;
   if(deliveredRank>0)reason=degraded?'入选交付（热门回退）':'入选交付';
   else if(!inRecall)reason='召回未进';
   else if(!inPreRank)reason='粗排截断';
   else if(degraded)reason='超时降级';
   else reason='精排落选';
   const positive=req.positives.includes(id);
   if(positive){
    const bucketKey=deliveredRank>0?'入选交付':reason;
    reasonBuckets[bucketKey].push(req.id+'-'+short(id));
   }
   return {id,title:item.title,positive,channel,channelLabel:BUDGET_CHANNEL_LABEL[channel],inRecall,coarseScore,coarseRank,inPreRank,fineScore:fine[id],fineRank,deliveredRank,reason};
  });
  const lostSummary=candidates.filter(row=>row.positive&&row.deliveredRank===0).map(row=>short(row.id)+':'+row.reason).join('；')||'无正例流失';
  return {id:req.id,label:req.label,positives:req.positives,timeoutTarget:req.timeoutTarget,degraded,preSelected,normalDelivered,delivered,metric,normalMetric,lostSummary,candidates};
 });
 const macroRecall=requests.reduce((s,r)=>s+r.metric.recall,0)/requests.length;
 const macroNdcg=requests.reduce((s,r)=>s+r.metric.ndcg,0)/requests.length;
 const normalMacroRecall=requests.reduce((s,r)=>s+r.normalMetric.recall,0)/requests.length;
 const normalMacroNdcg=requests.reduce((s,r)=>s+r.normalMetric.ndcg,0)/requests.length;
 const totalHits=requests.reduce((s,r)=>s+r.metric.hits,0);
 const totalPositives=requests.reduce((s,r)=>s+r.positives.length,0);
 const degradedCount=requests.filter(r=>r.degraded).length;
 return c.freeze({strategy,strategyLabel:BUDGET_STRATEGIES[strategy],timeoutEnabled:degradedFlag,kRank:BUDGET_K_RANK,kDeliver:BUDGET_K_DELIVER,macroRecall,macroNdcg,normalMacroRecall,normalMacroNdcg,timeoutRecallDrop:macroRecall-normalMacroRecall,totalHits,totalPositives,degradedCount,reasonBuckets,requests});
}
if($('pBudgetLab')){
 const stratEl=$('pBudgetStrategy'),reqEl=$('pBudgetRequest'),timeoutEl=$('pBudgetTimeout'),fineEl=$('pBudgetFine'),guessEl=$('pBudgetGuess'),detailsEl=$('pBudgetReplayDetails');
 const bState={strategy:'global',request:'R1',timeout:false,revealed:false};
 stratEl.value=bState.strategy;reqEl.value=bState.request;timeoutEl.checked=bState.timeout;guessEl.value='';detailsEl.open=false;
 function formatBucket(arr){return arr.length?arr.length+'（'+arr.join('、')+'）':'0';}
 function budgetFeedback(res,guess){
  const b=res.reasonBuckets;
  const detail='当前 12 个正例去向：入选交付 '+b.入选交付.length+'；粗排截断 '+formatBucket(b.粗排截断)+'；超时降级 '+formatBucket(b.超时降级)+'；召回未进 '+formatBucket(b.召回未进)+'；精排落选 '+formatBucket(b.精排落选)+'。';
  if(!guess)return '已展开同请求重放对照表（未提前选择猜测）。'+detail;
  const stages=['召回未进','粗排截断','超时降级','精排落选'].filter(name=>b[name].length);
  const single={'召回未进':'only-recall','粗排截断':'only-coarse','超时降级':'only-timeout','精排落选':'fine-ranker'};
  const answer=stages.length>1?'mixed-stages':single[stages[0]];
  const verdict=guess===answer?'判断正确。':'请再核对各阶段。';
  return verdict+'实际有损失的阶段为 '+stages.join('、')+'。'+detail+
    ' 选择 R6，沿 C 的空分数格回看召回通道，定位最早的遗漏。';
 }
 function renderBudget(){
  const strategy=BUDGET_STRATEGIES[stratEl.value]?stratEl.value:'global';
  const reqId=BUDGET_REQUESTS.some(r=>r.id===reqEl.value)?reqEl.value:'R1';
  const timeout=Boolean(timeoutEl.checked);
  bState.strategy=strategy;bState.request=reqId;bState.timeout=timeout;
  const res=evaluateBudgetSlate(strategy,timeout,fineEl.checked);
  const b=res.reasonBuckets;
  text('pBudgetStatus',res.strategyLabel+' · 超时降级 '+(timeout?'开启（2/6 请求回退热门）':'关闭')+' · 6 请求宏 Recall@3 = '+res.macroRecall.toFixed(4)+'（'+res.totalHits+'/'+res.totalPositives+'）· 宏 NDCG@3 = '+res.macroNdcg.toFixed(4));
  const missing=res.totalPositives-res.totalHits;
  const shownBreakdown=bState.revealed||Boolean(detailsEl.open);
  text('pBudgetLossSummary',shownBreakdown?'正例流失拆解（共 12 个正例）：入选交付 '+b.入选交付.length+' ｜ 粗排截断 '+b.粗排截断.length+' ｜ 超时降级 '+b.超时降级.length+' ｜ 召回未进 '+b.召回未进.length+' ｜ 精排落选 '+b.精排落选.length+(timeout?'。相对无超时状态，宏 Recall@3 变化 '+res.timeoutRecallDrop.toFixed(4)+'。':'。可勾选上方超时开关观察 2/6 降级影响。'):'当前 6 请求共命中 '+res.totalHits+'/'+res.totalPositives+' 个正例（流失 '+missing+' 个正例）；先在下方判断损失来自哪些阶段，再展开同请求重放逐条核对。');
  const cur=res.requests.find(r=>r.id===reqId);
  text('pBudgetReplayNote','当前重放：'+cur.id+'（'+cur.label+'），完整正例 '+list(cur.positives)+'；精排预算 K_rank = 4 → 进精排池 '+list(cur.preSelected)+'；最终交付 '+list(cur.delivered)+'（Recall@3 = '+cur.metric.recall.toFixed(2)+'，NDCG@3 = '+cur.metric.ndcg.toFixed(4)+'）'+(cur.degraded?'；本请求触发精排超时，已回退热门列表 B → A → D！':'。'));
  table('pBudgetOverviewTable',['请求 / 场景','完整正例','无超时交付','当前交付','Recall@3 / NDCG@3','降级状态','正例流失原因'],res.requests.map(r=>[r.id+' · '+r.label,list(r.positives),list(r.normalDelivered),list(r.delivered),r.metric.recall.toFixed(2)+' / '+r.metric.ndcg.toFixed(4),r.degraded?'超时回退热门':'正常精排',r.lostSummary]),true);
  text('pBudgetCandidateTitle',cur.id+'（'+cur.label+'）8 候选逐阶段重放明细');
  table('pBudgetCandidateTable',['候选音频 / 正例','召回通道','粗排分 / 名次','进精排 (K = 4)?','精排参考分 / 精排名次','最终交付名次','精确淘汰原因'],cur.candidates.map(row=>[short(row.id)+' · '+row.title+(row.positive?'（正例）':''),row.channelLabel,row.inRecall?row.coarseScore.toFixed(2)+' / 第 '+row.coarseRank+' 名':'—',row.inPreRank?'进入':'未进入',cur.degraded?row.fineScore.toFixed(2)+' / 超时未执行':row.inPreRank?row.fineScore.toFixed(2)+' / 第 '+row.fineRank+' 名':row.fineScore.toFixed(2)+' / 未达精排',row.deliveredRank>0?(cur.degraded?'回退第 '+row.deliveredRank+' 名':'第 '+row.deliveredRank+' 名'):'未交付',row.reason]),true);
  if(bState.revealed)text('pBudgetGuessFeedback',budgetFeedback(res,guessEl.value));
 }
 stratEl.addEventListener('change',renderBudget);
 reqEl.addEventListener('change',renderBudget);
 guessEl.addEventListener('change',renderBudget);
 timeoutEl.addEventListener('change',renderBudget);
 fineEl.addEventListener('change',()=>{if(fineEl.checked)reqEl.value='R2';renderBudget();});
 detailsEl.addEventListener('toggle',renderBudget);
 $('pBudgetReveal').addEventListener('click',()=>{
  bState.revealed=true;
  if(!fineEl.checked&&bState.strategy==='learned'&&!bState.timeout)reqEl.value='R6';
  detailsEl.open=true;
  const res=evaluateBudgetSlate(bState.strategy,bState.timeout,fineEl.checked);
  text('pBudgetGuessFeedback',budgetFeedback(res,guessEl.value));
  renderBudget();
 });
 $('pBudgetReset').addEventListener('click',()=>{
  stratEl.value='global';reqEl.value='R1';timeoutEl.checked=false;fineEl.checked=false;guessEl.value='';
  bState.revealed=false;detailsEl.open=false;
  text('pBudgetGuessFeedback','');
  renderBudget();
 });
 renderBudget();
}
// 供无浏览器测试读取真实UI状态；不包含学习记录写入，也不向远端发送。
root.SmallRecommenderProjectUI={snapshot:()=>state,budgetReplay:{REQUESTS:BUDGET_REQUESTS,STRATEGIES:BUDGET_STRATEGIES,POPULAR_TOP3:BUDGET_POPULAR_TOP3,evaluate:evaluateBudgetSlate}};
})(typeof globalThis!=='undefined'?globalThis:this);
