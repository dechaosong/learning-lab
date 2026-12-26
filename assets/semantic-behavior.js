(function(root){
'use strict';
const freeze=x=>{if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;},clone=x=>JSON.parse(JSON.stringify(x));
const VERSION='qinghe-semantic-behavior-v1',TIME=40,END=50;
const ITEMS=freeze([
 {id:'A',title:'星空散步',text:'星空 入门 散步',at:5,visible:5},
 {id:'B',title:'天体理论',text:'星空 理论 推导',at:5,visible:5},
 {id:'C',title:'抬头找星',text:'观星 轻读 夜行',at:5,visible:5},
 {id:'D',title:'路边绿意',text:'植物 轻读 漫步',at:5,visible:5},
 {id:'E',title:'植物学推演',text:'花草 理论 推导',at:5,visible:5},
 {id:'F',title:'花草散步',text:'花草 入门 散步',at:5,visible:5},
 {id:'G',title:'算法练习',text:'代码 算法 实践',at:5,visible:5},
 {id:'H',title:'口袋星图（新书）',text:'观星 轻读 口袋',at:31,visible:31}
]);
const USERS=freeze(['u0','p1','p2','p3','p4']);
const SAVES=freeze([
 ['s01','u0','A',10,10],['s02','u0','F',20,20],['s03','u0','A',21,21],
 ['s04','p1','A',10,10],['s05','p2','A',11,11],['s06','p1','F',12,12],['s07','p2','F',13,13],
 ['s08','p1','C',14,14],['s09','p2','C',15,15],['s10','p1','D',16,16],['s11','p2','D',17,17],
 ['s12','p3','B',10,10],['s13','p4','B',11,11],['s14','p3','E',12,12],['s15','p4','E',13,13],['s16','p3','G',14,14],
 ['late','u0','E',35,42],['future','u0','G',45,46]
].map(([id,user,item,at,visible])=>({id,user,item,at,visible,type:'save'})));
const REQUEST=freeze({id:'q0',user:'u0',at:TIME,explicit:'星空 花草',explicitAt:30,explicitVisible:30,pool:['B','C','D','E','G','H']});
const OUTCOME=freeze({end:END,observed:50,labels:{C:1,D:1},purchases:[{id:'buyC',item:'C',at:44,visible:44},{id:'buyD',item:'D',at:48,visible:50}]});
const TEACHER=freeze({'星空':[1,0,0],'观星':[1,0,0],'花草':[0,1,0],'植物':[0,1,0],'代码':[0,0,1],'算法':[0,0,1]});
const TOPICS=freeze([{name:'天文',word:'星空'},{name:'自然',word:'花草'},{name:'技术',word:'代码'}]);
const DEFAULT=freeze({alpha:.5,k:2,text:'summary',history:'known',summary:'all',pool:'full',maturity:'mature'});
const METHOD_NAMES=freeze({lexical:'TF-IDF',teacher:'主题均值代理',summary:'规则摘要代理',behavior:'协同行为',fusion:'融合',withoutText:'消融：去文本',withoutBehavior:'消融：去行为'});
function config(raw={}){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!Object.hasOwn(DEFAULT,k)))throw Error('配置必须仅含本页公开字段。');
 const c={...DEFAULT,...raw};
 for(const [key,min,max,int] of [['alpha',0,1,false],['k',1,6,true]]){const v=c[key];if(!['string','number'].includes(typeof v)||!/^\d+(?:\.\d+)?$/.test(String(v).trim()))throw Error(key+' 须为 '+min+'–'+max+' 的'+(int?'整数':'有限数'));c[key]=Number(v);if(!Number.isFinite(c[key])||c[key]<min||c[key]>max||int&&!Number.isInteger(c[key]))throw Error(key+' 超出范围。');}
 for(const [key,values]of Object.entries({text:['lexical','teacher','summary'],history:['known','hidden'],summary:['all','one','future'],pool:['full','missing','empty'],maturity:['mature','open']}))if(!values.includes(c[key]))throw Error('无效的 '+key+' 选项。');
 return c;
}
function tokens(text){if(typeof text!=='string'||text.length>10000)throw Error('文本须为至多10000字符的字符串。');return text.trim()?text.trim().split(/\s+/u):[];}
function validVector(v){if(!Array.isArray(v)||!v.length||v.some(x=>typeof x!=='number'||!Number.isFinite(x)||x<0||x>1e6))throw Error('向量须为同维非负有限数，每项至多1e6。');return v;}
function cosine(a,b){validVector(a);validVector(b);if(a.length!==b.length)throw Error('余弦的维度必须相同。');const products=a.map((x,i)=>x*b[i]),dot=products.reduce((s,x)=>s+x,0),normA=Math.hypot(...a),normB=Math.hypot(...b);return {products,dot,normA,normB,value:normA&&normB?Math.max(0,Math.min(1,a.reduce((s,x,i)=>s+(x/normA)*(b[i]/normB),0))):null};}
function average(vectors,width){if(!Number.isInteger(width)||width<1)throw Error('画像维度无效。');if(!vectors.length)return Array(width).fill(0);vectors.forEach(v=>{validVector(v);if(v.length!==width)throw Error('画像向量维度不一致。');});return Array.from({length:width},(_,i)=>vectors.reduce((s,v)=>s+v[i],0)/vectors.length);}
function fitTfidf(documents){if(!Array.isArray(documents)||!documents.length||documents.some(x=>typeof x!=='string'))throw Error('TF-IDF需要非空文档数组。');const docs=documents.map(tokens),vocabulary=[...new Set(docs.flat())].sort();if(!vocabulary.length)throw Error('词表不能为空。');const df=vocabulary.map(t=>docs.filter(d=>d.includes(t)).length),idf=df.map(n=>1+Math.log((1+docs.length)/(1+n)));return {n:docs.length,vocabulary,df,idf};}
function tfidf(text,fit){const ts=tokens(text);return fit.vocabulary.map((t,i)=>ts.filter(x=>x===t).length*fit.idf[i]);}
function encodeTeacher(text){const ts=tokens(text),terms=ts.map(term=>({term,vector:TEACHER[term]?TEACHER[term].slice():[0,0,0],source:TEACHER[term]?'公开主题表':'表外词→零'}));return {terms,vector:terms.length?average(terms.map(t=>t.vector),3):[0,0,0]};}
function snapshot(history='known'){
 if(!['known','hidden'].includes(history))throw Error('未知历史条件。');
 const items=ITEMS.filter(i=>i.at<=TIME&&i.visible<=TIME).map(clone),audit=SAVES.map(e=>{const reasons=[];if(e.at>TIME)reasons.push('事件晚于40');if(e.visible>TIME)reasons.push('可见时刻晚于40');if(history==='hidden'&&e.user==='u0')reasons.push('模拟画像历史不可用');return {...clone(e),included:!reasons.length,reasons};});
 const accepted=audit.filter(e=>e.included),historyItems=[...new Set(accepted.filter(e=>e.user==='u0').map(e=>e.item))];
 const matrix=Object.fromEntries(items.map(i=>[i.id,USERS.map(u=>accepted.some(e=>e.user===u&&e.item===i.id)?1:0)]));
 return {items,audit,accepted,historyItems,matrix};
}
function makeSummary(snap,mode='all'){
 if(!['all','one','future'].includes(mode))throw Error('未知摘要模式。');
 const byId=Object.fromEntries(snap.items.map(i=>[i.id,i]));
 const evidence=snap.historyItems.map(id=>({source:'history:'+id,text:byId[id].text,at:Math.max(...snap.accepted.filter(e=>e.user==='u0'&&e.item===id).map(e=>e.at)),visible:Math.max(...snap.accepted.filter(e=>e.user==='u0'&&e.item===id).map(e=>e.visible)),vector:encodeTeacher(byId[id].text).vector}));
 // Explicit preferences are a separate request-time source and never a held-out label.
 evidence.push({source:'explicit:q0',text:REQUEST.explicit,at:REQUEST.explicitAt,visible:REQUEST.explicitVisible,vector:encodeTeacher(REQUEST.explicit).vector});
 const allEvidence=clone(evidence);let used=evidence;
 if(mode==='future'){const e=SAVES.find(x=>x.id==='future');used=[{source:'save:future（错误越界）',text:byId[e.item].text,at:e.at,visible:e.visible,vector:encodeTeacher(byId[e.item].text).vector}];allEvidence.push(clone(used[0]));}
 const aggregate=average(used.map(e=>e.vector),3);let selected=aggregate.map((v,i)=>({i,v})).filter(x=>x.v>0).sort((a,b)=>b.v-a.v||a.i-b.i);
 if(mode==='one')selected=selected.slice(0,1);
 const claims=selected.map(({i})=>({topic:TOPICS[i].name,word:TOPICS[i].word,sources:used.filter(e=>e.vector[i]>0).map(e=>e.source),at:Math.max(...used.filter(e=>e.vector[i]>0).map(e=>e.at)),visible:Math.max(...used.filter(e=>e.vector[i]>0).map(e=>e.visible))}));
 const text=claims.map(x=>x.word).join(' '),vector=encodeTeacher(text).vector;
 return {mode,text,display:'有来源支持的兴趣主题：'+claims.map(c=>c.topic).join('、')+'。未推断阅读深度、否定偏好或喜欢程度。',aggregate,vector,evidence:allEvidence,claims,valid:used.every(e=>e.at<=TIME&&e.visible<=TIME),omitted:TOPICS.filter((_,i)=>aggregate[i]>0&&!selected.some(x=>x.i===i)).map(x=>x.name)};
}
function mix(text,behavior,alpha){if(!Number.isFinite(alpha)||alpha<0||alpha>1)throw Error('融合权重须在0到1。');for(const x of [text,behavior])if(x!==null&&(typeof x!=='number'||!Number.isFinite(x)||x<0||x>1))throw Error('相似度须在0到1或为null。');const wt=text===null?0:alpha,wb=behavior===null?0:1-alpha,total=wt+wb;return {score:total?(wt*(text||0)+wb*(behavior||0))/total:null,textWeight:total?wt/total:0,behaviorWeight:total?wb/total:0,reason:!total?'无可用的正权重分量，末尾按ID回退':text===null?'文本缺失，行为权重重归一':behavior===null?'行为缺失，文本权重重归一':'两路可用'};}
function rank(rows,key){return rows.slice().sort((a,b)=>{const x=a[key],y=b[key];return x===null&&y!==null?1:y===null&&x!==null?-1:x===null&&y===null?a.id.localeCompare(b.id):y-x||a.id.localeCompare(b.id);}).map(x=>x.id);}
function metrics(order,labels,k){if(!Array.isArray(order)||new Set(order).size!==order.length||order.some(id=>!ITEMS.some(i=>i.id===id))||!Number.isInteger(k)||k<1||k>6||!labels||typeof labels!=='object'||Array.isArray(labels)||Object.entries(labels).some(([id,v])=>!ITEMS.some(i=>i.id===id)||![0,1].includes(v)))throw Error('评估输入无效。');const positives=Object.values(labels).filter(x=>x===1).length,rows=order.slice(0,k).map((id,j)=>({id,position:j+1,label:labels[id]||0,discount:1/Math.log2(j+2),contribution:(labels[id]||0)/Math.log2(j+2)})),hits=rows.reduce((s,r)=>s+r.label,0),dcg=rows.reduce((s,r)=>s+r.contribution,0),idcg=Array.from({length:Math.min(k,positives)},(_,j)=>1/Math.log2(j+2)).reduce((a,b)=>a+b,0);return {positives,hits,recall:positives?hits/positives:null,dcg,idcg,ndcg:idcg?dcg/idcg:null,rows};}
function run(raw={}){
 const c=config(raw),snap=snapshot(c.history),fit=fitTfidf(snap.items.map(i=>i.text)),itemText=Object.fromEntries(snap.items.map(i=>[i.id,{lexical:tfidf(i.text,fit),teacher:encodeTeacher(i.text).vector}])),summary=makeSummary(snap,c.summary),h=snap.historyItems;
 const lexicalQuery=h.length?average(h.map(id=>itemText[id].lexical),fit.vocabulary.length):tfidf(REQUEST.explicit,fit),teacherQuery=h.length?average(h.map(id=>itemText[id].teacher),3):encodeTeacher(REQUEST.explicit).vector,behaviorQuery=average(h.map(id=>snap.matrix[id]),USERS.length);
 const pool=REQUEST.pool.filter(id=>c.pool==='full'||c.pool==='missing'&&id!=='D'),rows=pool.map(id=>{const calc={lexical:cosine(lexicalQuery,itemText[id].lexical),teacher:cosine(teacherQuery,itemText[id].teacher),summary:cosine(summary.vector,itemText[id].teacher),behavior:cosine(behaviorQuery,snap.matrix[id])},values=Object.fromEntries(Object.entries(calc).map(([key,v])=>[key,v.value])),fusion=mix(values[c.text],values.behavior,c.alpha);return {id,...values,fusion:fusion.score,withoutText:values.behavior,withoutBehavior:values[c.text],mix:fusion,calc};}),orders=Object.fromEntries(Object.keys(METHOD_NAMES).map(key=>[key,rank(rows,key)])),mature=c.maturity==='mature',scores=mature?Object.fromEntries(Object.entries(orders).map(([key,order])=>[key,metrics(order,OUTCOME.labels,c.k)])):null;
 return {version:VERSION,config:c,request:clone(REQUEST),outcome:{...clone(OUTCOME),observed:mature?50:49},snapshot:snap,fit,itemText,summary,queries:{lexical:lexicalQuery,teacher:teacherQuery,behavior:behaviorQuery},pool,rows,orders,scores,valid:summary.valid&&mature,reasons:[...(!summary.valid?['摘要读取t=45/visible=46的未来收藏，违反t=40截止']:[]),...(!mature?['购买标签窗口尚未成熟（49<50），暂停全部指标']:[])],querySource:h.length?'历史去重物品 '+h.join('/'):'历史不可用，词面和主题均值使用显式偏好',neighbors:snap.items.filter(i=>i.id!=='A').map(i=>({id:i.id,lexical:cosine(itemText.A.lexical,itemText[i.id].lexical).value,teacher:cosine(itemText.A.teacher,itemText[i.id].teacher).value,behavior:cosine(snap.matrix.A,snap.matrix[i.id]).value}))};
}
function makeState(){return {config:config(),stage:0,result:null};}
function configure(state,raw){state.stage=0;state.result=null;state.config=config({...state.config,...raw});return state;}
function advance(state,full=false){if(!state.result)state.result=run(state.config);state.stage=full?5:Math.min(5,state.stage+1);return state;}
const api={VERSION,TIME,END,ITEMS,USERS,SAVES,REQUEST,OUTCOME,TEACHER,TOPICS,DEFAULT,METHOD_NAMES,config,tokens,cosine,average,fitTfidf,tfidf,encodeTeacher,snapshot,makeSummary,mix,rank,metrics,run,makeState,configure,advance};
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.SemanticBehavior=api;if(typeof document==='undefined')return;
const $=id=>document.getElementById(id);if(!$('sbNext'))return;
const esc=x=>String(x).replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s])),fmt=x=>x===null?'未定义':Number(x.toFixed(6)).toString(),vec=x=>'['+x.map(fmt).join(', ')+']';
const table=(headers,rows)=>'<table class="matrix-table"><thead><tr>'+headers.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
let state=makeState();
function read(){return {alpha:$('sbAlpha').value,k:$('sbK').value,text:$('sbText').value,history:$('sbHistory').value,summary:$('sbSummary').value,pool:$('sbPool').value,maturity:$('sbMaturity').value};}
function fill(c){for(const [key,id]of Object.entries({alpha:'sbAlpha',k:'sbK',text:'sbText',history:'sbHistory',summary:'sbSummary',pool:'sbPool',maturity:'sbMaturity'}))$(id).value=c[key];}
function render(){
 $('sbStage').textContent=state.stage+'/5 · '+['准备：先预测 B 与 C 谁更相关','固定截止时间与全部可见输入','计算文本向量、用户摘要与证据来源','构造完整协同行为矩阵','在同候选池上计算相似度与融合分数','固定正例分母，比较消融结果'][state.stage];
 ['sbPanel1','sbPanel2','sbPanel3','sbPanel4','sbPanel5'].forEach((id,i)=>$(id).hidden=state.stage<i+1);$('sbNext').disabled=state.stage===5;
 const r=state.result;if(!r)return;
 $('sbContract').textContent=(r.valid?'有效对照。':'仅作协议诊断：'+r.reasons.join('；')+'。')+'请求 u0 @ t = 40；购买窗口 (40, 50]，当前观察到 t = '+r.outcome.observed+'；完整正例为 C / D，分母固定2。所有方法共用候选池：'+(r.pool.join(' / ')||'空')+'；未来收藏不能当作购买标签。';
 $('sbItems').innerHTML=table(['物品','预分词描述（空格分隔）','上架 / 可见时刻','是否在候选池'],r.snapshot.items.map(i=>[i.id+' '+i.title,i.text,i.at+'/'+i.visible,r.pool.includes(i.id)?'是':'否']));
 $('sbAudit').innerHTML=table(['收藏 ID','用户 / 物品','事件 / 可见时刻','截至 t = 40 是否纳入'],r.snapshot.audit.map(e=>[e.id,e.user+'/'+e.item,e.at+'/'+e.visible,e.included?'纳入（按用户×物品去重）':'排除：'+e.reasons.join('；')]));
 $('sbTextFit').innerHTML=table(['词项','文档频率 df（8 篇中出现篇数）','idf = 1 + ln(9 / (1 + df))','历史画像 TF-IDF 分量'],r.fit.vocabulary.map((term,i)=>[term,r.fit.df[i],fmt(r.fit.idf[i]),fmt(r.queries.lexical[i])]));
 $('sbTeacher').innerHTML=table(['词项','手工主题向量 [天文, 自然, 技术]'],Object.entries(TEACHER).map(([term,v])=>[term,vec(v)]).concat([['其他词（含轻读 / 理论 / 推导 / 不）','[0, 0, 0]（不编码深浅、体裁与否定）']]));
 $('sbTextVectors').innerHTML=table(['物品','非零 TF-IDF 分量','主题均值向量'],r.snapshot.items.map(i=>[i.id,r.itemText[i.id].lexical.map((v,j)=>v?r.fit.vocabulary[j]+':'+fmt(v):'').filter(Boolean).join(' / '),vec(r.itemText[i.id].teacher)]));
 $('sbSummaryEvidence').innerHTML=table(['摘要证据来源','文本内容','事件 / 可见时刻','主题向量'],r.summary.evidence.map(e=>[e.source,e.text,e.at+'/'+e.visible,vec(e.vector)]));
 $('sbSummaryClaims').innerHTML=table(['保留主题','支持来源 ID','最晚事件 / 可见时刻'],r.summary.claims.map(e=>[e.topic,e.sources.join(' / '),e.at+'/'+e.visible]));
 $('sbSummaryOutput').textContent='规则摘要：'+r.summary.display+' 编码词串为“'+r.summary.text+'” → '+vec(r.summary.vector)+'。原始证据的主题均值为 '+vec(r.summary.aggregate)+'；压缩删去的主题：'+(r.summary.omitted.join(' / ')||'无')+'。'+(r.summary.valid?'所有证据均在截止前可见。':'包含截止后的未来来源，本次摘要对照无效。');
 $('sbQuery').textContent=r.querySource+'；TF-IDF 画像 '+vec(r.queries.lexical)+'；主题均值画像 '+vec(r.queries.teacher)+'；规则摘要画像 '+vec(r.summary.vector)+'。'+(!r.summary.valid?'故障模式下，规则摘要单独被未来记录 G 覆盖，即使隐藏历史也会违规。':r.snapshot.historyItems.length?'':'三条文本路线都只使用显式偏好“星空 花草”。');
 $('sbBehavior').innerHTML=table(['物品',...USERS,'向量范数'],r.snapshot.items.map(i=>[i.id,...r.snapshot.matrix[i.id],fmt(Math.hypot(...r.snapshot.matrix[i.id]))]));
 $('sbBehaviorQuery').textContent='固定用户坐标轴 '+USERS.join(' / ')+'；去重历史 '+(r.snapshot.historyItems.join('/')||'空')+'，行为画像 qᵇ = '+vec(r.queries.behavior)+'。当历史均值为零向量时没有方向，行为余弦保持未定义，这类物品会排在列表末尾按 ID 顺位补齐。';
 $('sbNeighbors').innerHTML=table(['A 的邻居','词面余弦','主题余弦','行为余弦'],r.neighbors.map(n=>[n.id,fmt(n.lexical),fmt(n.teacher),fmt(n.behavior)]));
 $('sbScores').innerHTML=table(['候选','TF-IDF','主题均值','规则摘要','协同行为','融合分数','有效文本 / 行为权重','缺失处理说明'],r.rows.map(x=>[x.id,fmt(x.lexical),fmt(x.teacher),fmt(x.summary),fmt(x.behavior),fmt(x.fusion),fmt(x.mix.textWeight)+' / '+fmt(x.mix.behaviorWeight),x.mix.reason]));
 const selected=$('sbInspect').value,row=r.rows.find(x=>x.id===selected)||r.rows[0];if(row){const calc=row.calc[r.config.text],b=row.calc.behavior,terms=[],excluded=[];for(const [name,value,weight]of [['文本',calc.value,row.mix.textWeight],['行为',b.value,row.mix.behaviorWeight]]){if(value===null)excluded.push(name+'分量缺失，已排除');else if(weight===0)excluded.push(name+'有效权重为0，未启用');else terms.push(fmt(weight)+'×'+fmt(value));}const expression=terms.length?terms.join(' + ')+' = '+fmt(row.fusion):'无可用且启用的分量，结果未定义';$('sbCalculation').textContent=row.id+'：文本逐维乘积 '+vec(calc.products)+'，点积 '+fmt(calc.dot)+' / (范数 '+fmt(calc.normA)+' × '+fmt(calc.normB)+') = '+fmt(calc.value)+'；行为逐维乘积 '+vec(b.products)+'，'+fmt(b.dot)+' / ('+fmt(b.normA)+' × '+fmt(b.normB)+') = '+fmt(b.value)+'。融合：'+expression+'。'+(excluded.length?excluded.join('；')+'。':'')+row.mix.reason+'。';}else $('sbCalculation').textContent='空候选，无法计算相似度或融合结果。';
 const view=$('sbMixView');
 if(view){
  view.innerHTML='';
  if(row){
   const channel=(name,value,weight)=>'<div class="card"><b>'+name+'</b><p>'+
     (value===null?'□ 缺失':'余弦 '+fmt(value))+'</p><meter min="0" max="1" value="'+weight+
     '" aria-label="'+name+'有效权重"></meter> 权重 '+fmt(weight)+'</div>';
   view.innerHTML='<h4>'+row.id+' 的实际融合权重</h4><div class="cards">'+
     channel('文本',row[r.config.text],row.mix.textWeight)+channel('行为',row.behavior,row.mix.behaviorWeight)+'</div>';
   if(r.config.text==='summary'&&r.pool.includes('D')&&r.config.history==='known'){
    const values=['all','one'].map(summary=>run({...r.config,summary}).rows.find(item=>item.id==='D'));
    view.innerHTML+='<p>将 D 对应的“自然”主题从完整摘要中删去后，摘要余弦从 '+
     values.map(item=>fmt(item.summary)).join(' 变为 ')+'，融合分从 '+values.map(item=>fmt(item.fusion)).join(' 变为 ')+'（其余条件保持不变）。</p>';
   }
  }
 }
 $('sbOrders').innerHTML=table(['方法','完整排序（未定义项排在末尾按 ID 升序）','Top-'+r.config.k],Object.entries(r.orders).map(([key,order])=>[METHOD_NAMES[key],order.join(' → ')||'空',order.slice(0,r.config.k).join(' / ')||'空']));
 $('sbMetrics').innerHTML=r.scores?table(['方法','命中 / 完整正例数','Recall@K','DCG','IDCG','NDCG@K'],Object.entries(r.scores).map(([key,s])=>[METHOD_NAMES[key],s.hits+'/'+s.positives,fmt(s.recall),fmt(s.dcg),fmt(s.idcg),fmt(s.ndcg)])):'<p>购买观察窗口尚未成熟：暂停所有方法评分，不把尚未到达的反馈记为 0。</p>';
 $('sbMetricTerms').innerHTML=r.scores?table(['融合排序位置','物品','购买标签','位置折扣','DCG 贡献'],r.scores.fusion.rows.map(x=>[x.position,x.id,x.label,fmt(x.discount),fmt(x.contribution)])):'';
 $('sbBars').innerHTML=r.scores?Object.entries(r.scores).map(([key,s])=>'<div class="sb-bar"><span>'+esc(METHOD_NAMES[key])+'</span><div class="sb-track"><i style="width:'+Math.max(0,Math.min(100,s.ndcg*100))+'%"></i></div><b>'+fmt(s.ndcg)+'</b></div>').join(''):'';
 $('sbEvaluationNote').textContent='图：各方法的 NDCG@'+r.config.k+'（横向刻度固定为 0–1）。'+(r.valid?'':'当前配置包含时间或窗口违规，数值仅用于错误诊断。')+'完整任务正例始终为 C / D，即使候选池遗漏 D，也不会缩小 Recall 或 IDCG 的分母；“消融：去文本”对应 α = 0 的行为端点，“消融：去行为”对应 α = 1 的文本端点。';
}
function invalidate(){state.stage=0;state.result=null;$('sbError').textContent='';try{state.config=config(read());$('sbRun').disabled=false;}catch(e){$('sbError').textContent=e.message;$('sbRun').disabled=true;}render();if($('sbError').textContent)$('sbNext').disabled=true;}
function execute(full){try{state.config=config(read());advance(state,full);$('sbError').textContent='';render();}catch(e){state.stage=0;state.result=null;render();$('sbError').textContent=e.message;}}
['sbAlpha','sbK'].forEach(id=>$(id).addEventListener('input',invalidate));['sbText','sbHistory','sbSummary','sbPool','sbMaturity'].forEach(id=>$(id).addEventListener('change',invalidate));
$('sbInspect').addEventListener('change',()=>{if(state.result)render();});
$('sbNext').addEventListener('click',()=>execute(false));$('sbRun').addEventListener('click',()=>execute(true));
function demo(patch){state=makeState();state.config=config({...state.config,...patch});fill(state.config);$('sbRun').disabled=false;execute(true);}
$('sbFuture').addEventListener('click',()=>demo({summary:'future'}));$('sbCold').addEventListener('click',()=>demo({history:'hidden'}));$('sbCompress').addEventListener('click',()=>demo({summary:'one'}));
$('sbReset').addEventListener('click',()=>{state=makeState();fill(state.config);$('sbRun').disabled=false;$('sbError').textContent='';render();});
fill(state.config);render();
})(typeof globalThis!=='undefined'?globalThis:window);
