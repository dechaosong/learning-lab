(function(root){
'use strict';
const VERSION='qinghe-training-v1',SOURCE='qinghe-comparison-v1',CUT=30,REQUEST=40,END=50,MAX_STEPS=60,OBJECTIVES=['sft','bpr','dpo'];
const ITEMS=[
{id:'A',title:'畅销故事',available:0,text:[{version:'A1',event:5,visible:6,value:.1}]},
{id:'B',title:'旅行随笔',available:0,text:[{version:'B1',event:6,visible:7,value:.2}]},
{id:'C',title:'星空科普',available:0,text:[{version:'C1',event:7,visible:8,value:.9}]},
{id:'D',title:'实验手册',available:0,text:[{version:'D1',event:8,visible:9,value:.6}]},
{id:'E',title:'深海观察',available:0,text:[{version:'E1',event:9,visible:10,value:.3},{version:'E2',event:38,visible:55,value:1}]},
{id:'F',title:'城市图册',available:0,text:[{version:'F1',event:10,visible:11,value:0}]}];
const EVENTS=[['A',10,11,9],['B',12,13,8],['C',15,16,4],['D',18,19,3],['E',20,21,1],['F',22,23,2]].map(([item,event,visible,count])=>({item,event,visible,count}));
const TRAIN=[
{id:'T1',request:24,q:1,chosen:'C',rejected:'A',event:25,visible:26},
{id:'T2',request:25,q:1,chosen:'E',rejected:'B',event:26,visible:27},
{id:'T3',request:26,q:1,chosen:'D',rejected:'A',event:27,visible:28},
{id:'T4',request:27,q:-1,chosen:'A',rejected:'C',event:28,visible:29},
{id:'T5',request:28,q:-1,chosen:'B',rejected:'D',event:29,visible:35}].map(r=>({...r,shown:['A','B','C','D','E','F'],source:'原创配对标注；chosen同时作为示范'}));
const LABELS={C:1,E:1},INITIAL=[0,1];
const clone=x=>JSON.parse(JSON.stringify(x));
function freeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}
function finite(x,name='数值',min=-100,max=100){if(typeof x!=='number'||!Number.isFinite(x)||x<min||x>max)throw Error(name+'须为'+min+'–'+max+'内的有限数');return x;}
function number(raw,name,min,max,integer=false){if(typeof raw!=='number'&&(typeof raw!=='string'||!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(raw.trim())))throw Error(name+'须为有限十进制数');const n=finite(Number(raw),name,min,max);if(integer&&!Number.isInteger(n))throw Error(name+'须为整数');return n;}
function config(raw={}){if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('配置须为对象');const c={rate:.5,beta:1,batchSteps:10,negative:'annotated',features:'both',reference:'initial',clock:'fair',text:'asof',...raw};for(const k of Object.keys(c))if(!['rate','beta','batchSteps','negative','features','reference','clock','text'].includes(k))throw Error('未知配置项 '+k);c.rate=number(c.rate,'η',.01,1);c.beta=number(c.beta,'β',.1,5);c.batchSteps=number(c.batchSteps,'小批步数',1,10,true);for(const [key,values]of Object.entries({negative:['annotated','easy','hard'],features:['both','text','behavior'],reference:['initial','uniform','fixedBoth'],clock:['fair','eventOnly'],text:['asof','future']}))if(!values.includes(c[key]))throw Error('无效配置 '+key);return c;}
function weights(w){if(!Array.isArray(w)||w.length!==2||Array.from(w).some(v=>typeof v!=='number'))throw Error('参数须为两个有限数');w.forEach(v=>finite(v,'参数'));return w;}
function featureMatrix(q=1,at=REQUEST,mode='both',text='asof'){
 finite(q,'q',-1,1);if(q!==0&&Math.abs(q)<1e-6)throw Error('非零q绝对值至少1e−6');finite(at,'时点',24,40);if(!['both','text','behavior'].includes(mode)||!['asof','future'].includes(text))throw Error('特征协议无效');
 const counts=Object.fromEntries(ITEMS.map(i=>[i.id,0]));EVENTS.filter(e=>e.event<=Math.min(at,CUT)&&e.visible<=Math.min(at,CUT)).forEach(e=>counts[e.item]+=e.count);const scale=Math.max(1,...Object.values(counts));
 return ITEMS.map(i=>{const t=text==='future'?i.text.at(-1):i.text.filter(t=>t.event<=at&&t.visible<=at).at(-1);if(!t)throw Error('尚无可见文本');return {id:i.id,q,at,version:t.version,event:t.event,visible:t.visible,semantic:t.value,behavior:counts[i.id]/scale,x:[mode==='behavior'?0:q*t.value,mode==='text'?0:counts[i.id]/scale],leaked:t.event>at||t.visible>at};});
}
function dot(w,x){return w[0]*x[0]+w[1]*x[1];}
function softplus(x){finite(x,'softplus输入',-10000,10000);return Math.max(0,x)+Math.log1p(Math.exp(-Math.abs(x)));}
function sigmoid(x){finite(x,'sigmoid输入',-10000,10000);return x>=0?1/(1+Math.exp(-x)):Math.exp(x)/(1+Math.exp(x));}
function validateMatrix(matrix){if(!Array.isArray(matrix)||matrix.length!==6||Array.from(matrix).some((r,i)=>!r||r.id!==ITEMS[i].id||!Array.isArray(r.x)||r.x.length!==2||Array.from(r.x).some(v=>typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>1)))throw Error('特征须按A–F提供六行二维有限值（±1）');}
function forward(w,matrix){weights(w);validateMatrix(matrix);const scores=matrix.map(r=>dot(w,r.x)),max=Math.max(...scores),logDen=Math.log(scores.reduce((a,s)=>a+Math.exp(s-max),0)),logs=scores.map(s=>s-max-logDen);return {scores,logs,probs:logs.map(Math.exp),scoredItems:6};}
function prepare(raw={}){
 const c=config(raw),used=[],excluded=[],reasons=[];
 for(const row of TRAIN){if(row.event>CUT||(c.clock==='fair'&&row.visible>CUT)){excluded.push({id:row.id,reason:row.event>CUT?'事件晚于截止':'反馈在35才可见，晚于30'});continue;}
  const matrix=featureMatrix(row.q,row.request,c.features,c.text),chosen=ITEMS.findIndex(i=>i.id===row.chosen);let rejected=row.rejected;
  if(c.negative!=='annotated'){const pool=matrix.filter(r=>r.id!==row.chosen&&row.shown.includes(r.id)).sort((a,b)=>(c.negative==='hard'?b.behavior-a.behavior:a.behavior-b.behavior)||a.id.localeCompare(b.id));rejected=pool[0].id;}
  const r={...clone(row),rejected,chosenIndex:chosen,rejectedIndex:ITEMS.findIndex(i=>i.id===rejected),matrix,negativeSource:c.negative==='annotated'?'配对偏好标注':'从已曝光未选项按历史热度固定选取；偏好是额外假设'};used.push(r);
  if(row.visible>CUT)reasons.push(row.id+'反馈在'+row.visible+'才可见；事件时间不能代替可见时间');
  if(matrix.some(f=>f.leaked))reasons.push(row.id+'读取未来E2：event38 / visible55晚于请求'+row.request);
 }
 if(!used.length)throw Error('没有可用监督');return freeze({config:c,rows:used,excluded,valid:!reasons.length,reasons});
}
function rowObjective(w,row,objective,beta=1,referenceLogs=null){
 weights(w);if(!OBJECTIVES.includes(objective))throw Error('未知目标');number(beta,'β',.1,5);if(!row||!Array.isArray(row.matrix))throw Error('监督行无效');validateMatrix(row.matrix);const a=number(row.chosenIndex,'正例索引',0,5,true),b=number(row.rejectedIndex,'负例索引',0,5,true);if(a===b)throw Error('正负例不能相同');const plus=row.matrix[a].x,minus=row.matrix[b].x,difference=plus.map((v,i)=>v-minus[i]);
 let loss,gradient,detail,scoredItems;
 if(objective==='bpr'){const delta=dot(w,plus)-dot(w,minus),factor=-sigmoid(-delta);loss=softplus(-delta);gradient=difference.map(v=>factor*v);detail={delta,z:delta,preference:sigmoid(delta),factor};scoredItems=2;
 }else{const d=forward(w,row.matrix);scoredItems=6;
  if(objective==='sft'){loss=-d.logs[a];gradient=[0,1].map(j=>row.matrix.reduce((s,r,i)=>s+d.probs[i]*r.x[j],0)-plus[j]);detail={logp:d.logs[a],probability:d.probs[a],distribution:d};
  }else{if(!Array.isArray(referenceLogs)||referenceLogs.length!==6||Array.from(referenceLogs).some(v=>typeof v!=='number'||!Number.isFinite(v)||v>0||v< -500))throw Error('DPO需要冻结参考的六项log概率（−500至0）');if(Math.abs(referenceLogs.reduce((sum,v)=>sum+Math.exp(v),0)-1)>1e-10)throw Error('参考log概率必须归一化且全支持');const policyMargin=d.logs[a]-d.logs[b],referenceMargin=referenceLogs[a]-referenceLogs[b],delta=policyMargin-referenceMargin,z=beta*delta,factor=-beta*sigmoid(-z);loss=softplus(-z);gradient=difference.map(v=>factor*v);detail={policyMargin,referenceMargin,delta,z,preference:sigmoid(z),factor,distribution:d};}
 }return {loss,gradient,detail,scoredItems};
}
function batchObjective(w,prepared,objective,referenceCache){
 if(!prepared||!Array.isArray(prepared.rows)||!prepared.rows.length)throw Error('监督集为空');const rows=prepared.rows.map((r,i)=>({id:r.id,...rowObjective(w,r,objective,prepared.config.beta,referenceCache&&referenceCache[i])}));return {loss:rows.reduce((a,r)=>a+r.loss,0)/rows.length,gradient:[0,1].map(i=>rows.reduce((a,r)=>a+r.gradient[i],0)/rows.length),rows,count:rows.length,scoredItems:rows.reduce((a,r)=>a+r.scoredItems,0)};
}
function metrics(order,k=3){number(k,'K',1,6,true);if(!Array.isArray(order)||new Set(order).size!==order.length||Array.from(order).some(id=>!ITEMS.some(i=>i.id===id)))throw Error('排序含未知/重复物品');const positives=2,rows=order.map((id,i)=>({id,rank:i+1,label:LABELS[id]||0,contribution:i<k?(LABELS[id]||0)/Math.log2(i+2):0})),hits=rows.slice(0,k).reduce((a,r)=>a+r.label,0),dcg=rows.reduce((a,r)=>a+r.contribution,0),idcg=Array.from({length:Math.min(k,positives)},(_,i)=>1/Math.log2(i+2)).reduce((a,v)=>a+v,0);return {hits,positives,recall:hits/positives,dcg,idcg,ndcg:dcg/idcg,rows};}
function evaluateModel(w,prepared,probe={}){
 // Feature ablations remain in force during serving; only the text-version probe changes the source.
 const {pool='full',maturity='closed',text='asof'}=probe;if(!['full','missing','empty'].includes(pool)||!['closed','open'].includes(maturity)||!['asof','future'].includes(text))throw Error('评价协议无效');
 const matrix=featureMatrix(1,REQUEST,prepared.config.features,text),d=forward(w,matrix),ids=matrix.filter(r=>pool!=='empty'&&(pool!=='missing'||r.id!=='E')).map(r=>r.id),order=ids.sort((a,b)=>d.scores[ITEMS.findIndex(i=>i.id===b)]-d.scores[ITEMS.findIndex(i=>i.id===a)]||a.localeCompare(b));const reasons=[...prepared.reasons,...(maturity==='open'?['观察49，窗口(40,50]未成熟；暂停指标']:[]),...(matrix.some(r=>r.leaked)?['E2可见55晚于请求40；仅作诊断']:[])];return {order,top:order.slice(0,3),matrix,distribution:d,metric:maturity==='closed'?metrics(order):null,valid:prepared.valid&&maturity==='closed'&&!matrix.some(r=>r.leaked),reasons,scoredItems:6};
}
function snapshot(s){const objectives={},evaluation={};let monitoring=0;for(const name of OBJECTIVES){objectives[name]=batchObjective(s.models[name],s.prepared,name,s.referenceCache);monitoring+=objectives[name].scoredItems;evaluation[name]=evaluateModel(s.models[name],s.prepared);}return {step:s.steps,objectives,evaluation,monitoring,evaluationScores:18};}
function create(raw={}){const prepared=prepare(raw);
 const reference=prepared.config.reference==='uniform'?[0,0]:INITIAL.slice();
 const referenceCache=prepared.rows.map(row=>{
  const inputs=prepared.config.reference==='fixedBoth'
   ?featureMatrix(row.q,row.request,'both',prepared.config.text):row.matrix;
  return forward(reference,inputs).logs;
 });
 const s={version:VERSION,source:SOURCE,prepared,reference,referenceCache,baseline:evaluateModel(INITIAL,prepared),models:Object.fromEntries(OBJECTIVES.map(n=>[n,INITIAL.slice()])),steps:0,last:null,history:[],work:{baselineScores:6,referenceScores:prepared.rows.length*6,trainingScores:{sft:0,bpr:0,dpo:0},monitorScores:0,evaluationScores:0}};const first=snapshot(s);s.history.push(first);s.work.monitorScores=first.monitoring;s.work.evaluationScores=18;return freeze(s);}
function step(state){if(!state||state.version!==VERSION)throw Error('训练状态无效');if(state.steps>=MAX_STEPS)throw Error('已达60步上限，请重置或重新应用');const n=clone(state),before={};for(const name of OBJECTIVES){const g=batchObjective(n.models[name],n.prepared,name,n.referenceCache);before[name]=g;n.models[name]=n.models[name].map((v,i)=>v-n.prepared.config.rate*g.gradient[i]);weights(n.models[name]);n.work.trainingScores[name]+=g.scoredItems;}n.steps++;n.last={step:n.steps,before};const next=snapshot(n);n.history.push(next);n.work.monitorScores+=next.monitoring;n.work.evaluationScores+=next.evaluationScores;return freeze(n);}
function run(state,count=state.prepared.config.batchSteps){number(count,'运行步数',1,MAX_STEPS,true);let s=state;for(let i=0;i<count&&s.steps<MAX_STEPS;i++)s=step(s);return s;}
const API={VERSION,SOURCE,CUT,REQUEST,END,MAX_STEPS,OBJECTIVES:freeze(OBJECTIVES),ITEMS:freeze(ITEMS),EVENTS:freeze(EVENTS),TRAIN:freeze(TRAIN),LABELS:freeze(LABELS),INITIAL:freeze(INITIAL),clone,freeze,finite,number,config,weights,featureMatrix,forward,softplus,sigmoid,prepare,rowObjective,batchObjective,metrics,evaluateModel,create,step,run};root.RecommendationTrainingCore=API;if(typeof module!=='undefined'&&module.exports)module.exports=API;
})(typeof globalThis!=='undefined'?globalThis:this);
