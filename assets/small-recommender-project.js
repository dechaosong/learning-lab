(function(root){
'use strict';
const c=root.SmallRecommenderProject;if(!c||typeof document==='undefined')return;
const $=id=>document.getElementById(id);if(!$('pLab'))return;
let state=c.makeState();
const fmt=v=>v===null||v===undefined?'未定义':typeof v==='number'?v!==0&&Math.abs(v)<1e-5?v.toExponential(6):String(+v.toFixed(9)):String(v),short=id=>id.replace('P01-',''),list=ids=>ids.length?ids.map(short).join(' → '):'空',vec=v=>v?'['+v.map(fmt).join(', ')+']':'—';
const names={popular:'热门基线',cf:'仅CF召回',mf:'仅MF召回',unionMF:'合并池＋MF排序',ranked:'合并池＋排序（去MMR）',final:'完整链',fullRank:'完整八候选排序诊断',noCF:'去CF召回（同ranker）',noMF:'去MF召回（同ranker）',noContent:'去内容，独立重训200步'};
function el(tag,value){const e=document.createElement(tag);if(value!==undefined)e.textContent=String(value);return e;}
function text(id,v){$(id).textContent=v;}
function table(target,heads,rows,wide=false){const host=typeof target==='string'?$(target):target;host.replaceChildren();if(!rows.length)return;const wrap=el('div');wrap.className='table-scroll';wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',heads.join('、')+'，可用键盘横向滚动');const t=el('table');if(wide)t.className='p-wide';const h=el('thead'),hr=el('tr');heads.forEach(v=>{const th=el('th',v);th.setAttribute('scope','col');hr.append(th);});h.append(hr);t.append(h);const b=el('tbody');rows.forEach(row=>{const tr=el('tr');row.forEach(v=>tr.append(el('td',v)));b.append(tr);});t.append(b);wrap.append(t);host.append(wrap);}
function curve(id,history,maxStep,label){const host=$(id);host.replaceChildren();if(!history.length)return;const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 700 255');svg.setAttribute('role','img');svg.setAttribute('aria-label',label+'，横轴真实更新步数，纵轴训练目标，0起点');const max=Math.max(.7,...history.map(h=>h.loss))*1.05,X=step=>62+step/maxStep*600,Y=loss=>205-loss/max*160;function add(tag,attrs,value){const e=document.createElementNS(svg.namespaceURI,tag);Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,v));if(value!==undefined)e.textContent=value;svg.append(e);}add('path',{d:'M62 40V205H665',fill:'none',stroke:'#a9bad2'});for(const y of [0,max/2,max]){add('line',{x1:62,x2:665,y1:Y(y),y2:Y(y),stroke:'#e0e8f3'});add('text',{x:9,y:Y(y)+4},y.toFixed(3));}for(const x of [0,maxStep/2,maxStep])add('text',{x:X(x)-10,y:224},String(x));add('polyline',{points:history.map(h=>X(h.step)+','+Y(h.loss)).join(' '),fill:'none',stroke:'#3866d9','stroke-width':2.5});if(history.length===1)add('circle',{cx:X(history[0].step),cy:Y(history[0].loss),r:4.5,fill:'#3866d9'});add('text',{x:64,y:23},label+'（无量纲；纵轴0起按当前历史最大值缩放）');add('text',{x:510,y:247},'已接受更新数 / 步');host.append(svg);}
function validIndex(){try{c.requireIndex(state);return true;}catch(_){return false;}}
function ready(){try{c.requireRanker(state);return true;}catch(_){return false;}}
function staticData(){table('pCatalog',['独立ID / 短名','原创音频','人工三维内容坐标','主题 / 发布者','上架 / 特征可见'],c.ITEMS.map(i=>[i.id+' / '+short(i.id),i.title,vec(i.x),i.topic+' / '+i.publisher,i.availableAt+' / '+i.featuresKnownAt]));table('pExposureData',['曝光ID','用户 / 物品','曝光 / 窗口结束 / 可见','目标事件时刻','成熟标签y'],c.EXPOSURES.map(e=>[e.id,short(e.user)+' / '+short(e.item),[e.at,e.end,e.knownAt].join(' / '),e.eventAt===null?'窗口内无已记录目标事件':e.eventAt,e.y]));table('pRequestData',['请求 / 用户','请求 / 结束 / 可见','固定候选全集','完整正例','原始标签行数'],c.REQUESTS.map(q=>[q.id+' / '+short(q.user),q.at+' / '+q.end+' / 50',list(c.IDS),q.positive.length?list(q.positive):'空（不是删掉此请求）',q.exposures.length]));table('pReplayData',['原始回放曝光ID','请求 / 物品','曝光 / end / known','目标事件时刻','成熟y'],c.REQUESTS.flatMap(q=>q.exposures.map(e=>[e.id,q.id+' / '+short(e.item),e.at+' / '+q.end+' / '+e.knownAt,e.eventAt===null?'窗口内无已记录目标事件':e.eventAt,e.y])));}
function render(){
 const s=state,idx=validIndex(),done=ready();text('pStatus',c.VERSION+' · 修订 '+s.revision+' · MF '+(s.mf?s.mf.steps:0)+'/400 · ranker '+(s.ranker?s.ranker.steps:0)+'/200'+(s.source&&!s.source.valid?' · 无效未来泄漏配方':'')+(s.recipe==='zero'?' · 全零退化边界':''));$('pStatus').className='readout'+(s.source&&!s.source.valid?' p-invalid':'');text('pSeen',s.seenEvaluation?'本会话已揭示公开评价/完整回放标签；后续变更属于探索。恢复默认保留此标记。':'本会话尚未揭示报告/完整回放标签；数据与源码已公开，不是盲测。');
 $('pApply').disabled=s.applied;$('pBuild').disabled=!s.applied||Boolean(s.source);['pMFStep','pMFBatch','pMFAll'].forEach(id=>$(id).disabled=!s.mf||s.mf.steps>=400);$('pIndex').disabled=!s.mf||s.mf.steps!==400||idx;$('pRecallNow').disabled=!idx;$('pStale').disabled=!idx;$('pRankInit').disabled=!idx||Boolean(s.ranker);['pRankStep','pRankBatch','pRankAll'].forEach(id=>$(id).disabled=!idx||!s.ranker||s.ranker.steps>=200);$('pServe').disabled=!done;['pMMRStep','pMMRAll'].forEach(id=>$(id).disabled=!done||!s.route||Boolean(s.mmr&&s.mmr.done));$('pReport').disabled=!done||!s.mmr||!s.mmr.done;$('pCompare').disabled=!done||!s.mmr||!s.mmr.done||s.config.observed!==50;$('pCopy').disabled=!s.applied;
 text('pProtocol',s.applied?'表示截止20；排序训练截止30；请求40；成熟结束50。目录p01-catalog-v1；曝光p01-rank-exposures-v1；标签p01-replay-labels-v1。':'尚未冻结；配方编辑后旧模型与所有派生结果已清除。');table('pAudit',['事件ID','用户 / 物品','eventAt / knownAt','表示训练纳入？','时点检查'],s.audit?s.audit.map(a=>[a.event.id,short(a.event.user)+' / '+short(a.event.item),a.event.eventAt+' / '+a.event.knownAt,a.included?'是':'否',a.reasons.length?a.reasons.join('；')+(a.included?'；故障强行纳入，无效':''):'满足两项截止']):[]);
 table('pHistory',['用户',...c.IDS.map(short)],s.source?s.source.R.map((r,u)=>[short(c.USERS[u]),...r]):[]);table('pCF',['物品','完整图邻居（最多3）','U1分子 / 分母','U1分数'],s.source?s.source.displayCF.details.map(d=>[short(d.id),d.neighbors.map(n=>short(n.id)+':'+fmt(n.sim)).join('；'),fmt(d.numerator)+' / '+fmt(d.denominator),fmt(d.score)]):[]);text('pCFNote',s.source?'热门计数 '+vec(s.source.popularity)+'；热门Top3 '+list(c.sorted(s.source.popularity).slice(0,3))+'。上表是图构建诊断；服务成本另计实际回放。':'尚未建图。');
 text('pMFInfo',s.mf?'真实已更新 '+s.mf.steps+' 步；目标 '+fmt(s.mf.history[0].loss)+' → '+fmt(s.mf.history.at(-1).loss)+'；梯度训练项 '+s.mf.gradientTerms+'；监控前向项 '+s.mf.monitorTerms+'（初始化48＋每次更新后48）。'+(s.mf.last?' 最近gP(U1)='+vec(s.mf.last.before.gradient.P[0])+'；两表从同一旧参数同步更新。':''):'尚未初始化。');table('pMFModel',['参数行','第1维','第2维'],s.mf?[...s.mf.model.P.map((r,i)=>['P / '+short(c.USERS[i]),...r.map(fmt)]),...s.mf.model.Q.map((r,i)=>['Q / '+short(c.IDS[i]),...r.map(fmt)])]:[]);curve('pMFCurve',s.mf?s.mf.history:[],400,'MF加权BCE＋正则');
 text('pIndexInfo',s.index?'索引模型 '+s.index.modelId+'；当前模型 '+s.mf.id+'；目录 '+s.index.catalogId+'。'+(idx?'版本一致，可检索。':'陈旧：必须重建；旧服务结果已隐藏。'):'MF完成400步后才能冻结索引。');table('pIndexTable',['索引物品','冻结Q向量','来源模型'],s.index?s.index.rows.map(r=>[short(r.id),vec(r.v),s.index.modelId]):[]);
 text('pRankInfo',s.ranker?'真实已更新 '+s.ranker.steps+' 步；目标 '+fmt(s.ranker.history[0].loss)+' → '+fmt(s.ranker.history.at(-1).loss)+'；冻结MF '+s.ranker.mfId+'。训练标签12正/36零；只从48曝光拟合标准化。':'索引有效后，先建立排序训练特征。');table('pRankModel',['项','CF','MF点积','内容余弦','热门/6'],s.ranker?[['训练均值',...s.ranker.mean.map(fmt)],['总体std',...s.ranker.sd.map(fmt)],['斜率W',...s.ranker.W.slice(1).map(fmt)],['截距W₀',fmt(s.ranker.W[0]),'不正则','来源'+s.ranker.sourceId,'常量列std0→特征0']]:[]);table('pRankTrain',['U1训练曝光 / y','原始4特征','标准化5维x','冻结MF'],s.ranker?s.ranker.rows.slice(0,8).map(r=>[r.id+' / '+r.y,vec(r.raw),vec(r.x),s.ranker.mfId]):[],true);curve('pRankCurve',s.ranker?s.ranker.history:[],200,'曝光BCE＋斜率正则');
 const rec=s.route||s.recall;text('pRouteInfo',s.route?'已实际回放 '+s.route.request+'；'+(s.route.fallback?'整路回退：'+s.route.fallback:'召回→排序使用同一冻结模型')+'。完整合法全集8项，召回池'+s.route.pool.length+'项。':rec?'已真实检索 '+rec.request+'，尚未回放排序。':'当前请求尚未检索/排序；请求、池或R修改会隐藏旧输出。');table('pRecall',['当前请求','CF召回来源','MF召回来源','合并去重池','完整合法全集'],rec?[[rec.request,rec.cold?'cold，整路热门回退':list(rec.cf),rec.cold?'无ID向量':list(rec.mf),list(rec.pool),list(rec.eligible)]]:[]);table('pScores',['物品 / 排名','原始CF/MF/内容/热门','标准化x（含截距）','逐项logit贡献','logit / sigmoid效用'],s.route?s.route.ranked.map((r,i)=>[short(r.id)+' / '+(i+1),vec(r.raw),vec(r.x),vec(r.contributions),r.logit===undefined?'热门回退 '+fmt(r.score):fmt(r.logit)+' / '+fmt(r.score)]):[],true);
 text('pMMRInfo',s.mmr?'已交付 '+list(s.mmr.selected)+'（'+s.mmr.selected.length+'/3）· '+(s.mmr.done?'已结束':'可继续单步')+(s.mmr.fallback?'；cold/缺失整路回退，未调用MMR':''):'尚未重排；λ或发布者上限编辑后旧重排和报告已清除。');$('pMMRTrace').replaceChildren();if(s.mmr)s.mmr.steps.forEach((st,j)=>{const panel=el('div'),title=el('p','第'+(j+1)+'步：'+(st.chosen?'选择'+short(st.chosen):'无可行项，停止'));panel.append(title);const host=el('div');host.className='p-table';panel.append(host);table(host,['候选','排序效用','最大同主题冗余','MMR增量','约束检查'],st.rows.map(r=>[short(r.id),fmt(r.score),r.redundancy,fmt(r.increment),r.reason]));$('pMMRTrace').append(panel);});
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
 text('pReportInfo',s.report?reportText(s.report.final):s.config.observed===49?'观察49：完整窗口尚未成熟。允许重放模型，但评价与消融评分暂停。':'完成重排后生成六请求报告；未生成时不显示旧成绩。');table('pReportTable',['请求 / cold','完整正例数','热门列表','热门Recall / NDCG','完整链列表','链Recall / NDCG','检索Recall / 状态'],s.report?s.report.final.rows.map((r,i)=>{const b=s.report.popular.rows[i],m=r.metric;return [r.request+(r.cold?' / cold':''),m?m.positives:'未成熟',list(b.order),m?fmt(b.metric.recall)+' / '+fmt(b.metric.ndcg):'暂停',list(r.order),m?fmt(m.recall)+' / '+fmt(m.ndcg):'暂停',fmt(r.retrieval)+' / '+(r.valid?'有效':'无效，仅诊断')];}):[],true);
 table('pCompareTable',['固定协议方法','total / scored / zero / cold','有效宏Recall / NDCG','诊断Recall / NDCG','回放成本：点积/CF边/特征行/排序行/主题对'],s.comparison?s.comparison.methods.map(r=>[names[r.method],[r.summary.total,r.summary.scored,r.summary.zeroPositive,r.summary.cold].join(' / '),fmt(r.summary.macro.recall)+' / '+fmt(r.summary.macro.ndcg),fmt(r.summary.diagnostic.recall)+' / '+fmt(r.summary.diagnostic.ndcg),costInline(r.cost)+'；热门评分'+(r.cost.popularityReads||0)+'条']):[],true);text('pAblationInfo',s.comparison?'去内容排序器独立从全零训练200步：梯度项 '+s.comparison.ablation.gradientTerms+'，监控项 '+s.comparison.ablation.monitorTerms+'，特征构造48行；内容mean/std=0/0，W='+vec(s.comparison.ablation.W)+'。主模型和当前重排不被覆盖。':'对照固定合法全集、完整正例与训练预算；去内容必须重训，不能只把现有系数归零。');
 const costs=[];if(s.source)costs.push(['协同图构建','8×8物品对，每对6维','64个列点积＋'+s.source.displayCF.edges+'条U1诊断邻边','固定图诊断；不是一次服务延迟']);if(s.mf)costs.push(['MF梯度训练','48项/步 × '+s.mf.steps,s.mf.gradientTerms+'项','28参数同步写入 '+s.mf.steps*28+'次'],['MF监控','初始化48＋每接受步后48',s.mf.monitorTerms+'项','曲线真实重算；不免费']);if(s.ranker)costs.push(['排序梯度训练','48曝光/步 × '+s.ranker.steps,s.ranker.gradientTerms+'项','5参数同步写入 '+s.ranker.steps*5+'次'],['排序监控','初始化48＋每接受步后48',s.ranker.monitorTerms+'项','独立于梯度训练'],['训练特征/标准化','48行 × 4特征',s.ranker.featureRows+'行','只fit训练；特征行不是全部标量运算']);costs.push(['交互累计服务（可重复）','召回点积 / CF边 / 特征行 / 排序行 / 主题对',costInline(s.serviceCost)+'；热门评分 '+(s.serviceCost.popularityReads||0)+'条','每次实际操作累加，重建图清零']);if(s.report)costs.push(['报告：热门','仅热门计数读取',s.report.popular.cost.popularityReads+'项','报告单独回放，不混训练'],['报告：完整链','召回点积 / CF边 / 特征行 / 排序行 / 主题对',costInline(s.report.final.cost)+'；热门评分 '+(s.report.final.cost.popularityReads||0)+'条','六请求真实执行']);if(s.comparison)costs.push(['去内容追加训练','200步 × 48',s.comparison.ablation.gradientTerms+'梯度项 / '+s.comparison.ablation.monitorTerms+'监控项','另加48训练特征行；不并入主训练预算']);table('pCost',['阶段','计数口径','实际数量','解释边界'],costs,true);text('pJSON',JSON.stringify(c.artifact(s),null,2));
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
staticData();fill();render();
const BUDGET_POPULAR_TOP3=c.freeze(['P01-B','P01-A','P01-D']);
const BUDGET_K_RANK=4,BUDGET_K_DELIVER=3;
const BUDGET_STRATEGIES=c.freeze({
 global:'① 统一按粗排分截断（Top 4 进精排）',
 quota:'② 分路保送配额（每路至少保送 2 条进精排）',
 learned:'③ 学习型粗排打分（精排对齐轻量分 Top 4）'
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
function evaluateBudgetSlate(strategy='global',timeoutEnabled=false){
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
  const normalFineOrder=scoreSort(preSelected,req.fine);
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
   if(deliveredRank>0)reason=degraded?'入选交付（热门兜底）':'入选交付';
   else if(!inRecall)reason='召回未进';
   else if(!inPreRank)reason='粗排截断';
   else if(degraded)reason='超时降级';
   else reason='精排落选';
   const positive=req.positives.includes(id);
   if(positive){
    const bucketKey=deliveredRank>0?'入选交付':reason;
    reasonBuckets[bucketKey].push(req.id+'-'+short(id));
   }
   return {id,title:item.title,positive,channel,channelLabel:BUDGET_CHANNEL_LABEL[channel],inRecall,coarseScore,coarseRank,inPreRank,fineScore:req.fine[id],fineRank,deliveredRank,reason};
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
 const stratEl=$('pBudgetStrategy'),reqEl=$('pBudgetRequest'),timeoutEl=$('pBudgetTimeout'),guessEl=$('pBudgetGuess'),detailsEl=$('pBudgetReplayDetails');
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
  const res=evaluateBudgetSlate(strategy,timeout);
  const b=res.reasonBuckets;
  text('pBudgetStatus',res.strategyLabel+' · 超时降级 '+(timeout?'开启（2/6 请求回退热门兜底）':'关闭')+' · 6 请求宏 Recall@3='+res.macroRecall.toFixed(4)+'（'+res.totalHits+'/'+res.totalPositives+'）· 宏 NDCG@3='+res.macroNdcg.toFixed(4));
  const missing=res.totalPositives-res.totalHits;
  const shownBreakdown=bState.revealed||Boolean(detailsEl.open);
  text('pBudgetLossSummary',shownBreakdown?'正例流失拆解（共 12 个正例）：入选交付 '+b.入选交付.length+' ｜ 粗排截断 '+b.粗排截断.length+' ｜ 超时降级 '+b.超时降级.length+' ｜ 召回未进 '+b.召回未进.length+' ｜ 精排落选 '+b.精排落选.length+(timeout?'。相对无超时状态，宏 Recall@3 变化 '+res.timeoutRecallDrop.toFixed(4)+'。':'。可勾选上方超时开关观察 2/6 降级影响。'):'当前 6 请求共命中 '+res.totalHits+'/'+res.totalPositives+' 个正例（流失 '+missing+' 个正例）；先在下方猜总收益损失来自哪些请求与阶段，再展开同请求重放核对。');
  const cur=res.requests.find(r=>r.id===reqId);
  text('pBudgetReplayNote','当前重放：'+cur.id+'（'+cur.label+'），完整正例 '+list(cur.positives)+'；精排预算 K_rank=4 → 进精排池 '+list(cur.preSelected)+'；最终交付 '+list(cur.delivered)+'（Recall@3='+cur.metric.recall.toFixed(2)+'，NDCG@3='+cur.metric.ndcg.toFixed(4)+'）'+(cur.degraded?'；本请求触发精排超时，已回退热门兜底 B → A → D！':'。'));
  table('pBudgetOverviewTable',['请求 / 场景','完整正例','无超时交付','当前交付','Recall@3 / NDCG@3','降级状态','正例流失原因'],res.requests.map(r=>[r.id+' · '+r.label,list(r.positives),list(r.normalDelivered),list(r.delivered),r.metric.recall.toFixed(2)+' / '+r.metric.ndcg.toFixed(4),r.degraded?'超时回退热门':'正常精排',r.lostSummary]),true);
  text('pBudgetCandidateTitle',cur.id+'（'+cur.label+'）8 候选逐阶段重放明细');
  table('pBudgetCandidateTable',['候选音频 / 正例','召回通道','粗排分 / 名次','进精排 (K=4)?','精排参考分 / 精排名次','最终交付名次','精确淘汰原因'],cur.candidates.map(row=>[short(row.id)+' · '+row.title+(row.positive?'（正例）':''),row.channelLabel,row.inRecall?row.coarseScore.toFixed(2)+' / 第'+row.coarseRank+'名':'—',row.inPreRank?'进入':'未进入',cur.degraded?row.fineScore.toFixed(2)+' / 超时未执行':row.inPreRank?row.fineScore.toFixed(2)+' / 第'+row.fineRank+'名':row.fineScore.toFixed(2)+' / 未达精排',row.deliveredRank>0?(cur.degraded?'兜底第'+row.deliveredRank+'名':'第'+row.deliveredRank+'名'):'未交付',row.reason]),true);
  if(bState.revealed)text('pBudgetGuessFeedback',budgetFeedback(res,guessEl.value));
 }
 stratEl.addEventListener('change',renderBudget);
 reqEl.addEventListener('change',renderBudget);
 guessEl.addEventListener('change',renderBudget);
 timeoutEl.addEventListener('change',renderBudget);
 detailsEl.addEventListener('toggle',renderBudget);
 $('pBudgetReveal').addEventListener('click',()=>{
  bState.revealed=true;
  if(bState.strategy==='learned'&&!bState.timeout)reqEl.value='R6';
  detailsEl.open=true;
  const res=evaluateBudgetSlate(bState.strategy,bState.timeout);
  text('pBudgetGuessFeedback',budgetFeedback(res,guessEl.value));
  renderBudget();
 });
 $('pBudgetReset').addEventListener('click',()=>{
  stratEl.value='global';reqEl.value='R1';timeoutEl.checked=false;guessEl.value='';
  bState.revealed=false;detailsEl.open=false;
  text('pBudgetGuessFeedback','');
  renderBudget();
 });
 renderBudget();
}
// 供无浏览器测试读取真实UI状态；不包含学习记录写入，也不向远端发送。
root.SmallRecommenderProjectUI={snapshot:()=>state,budgetReplay:{REQUESTS:BUDGET_REQUESTS,STRATEGIES:BUDGET_STRATEGIES,POPULAR_TOP3:BUDGET_POPULAR_TOP3,evaluate:evaluateBudgetSlate}};
})(typeof globalThis!=='undefined'?globalThis:this);
