(function(root){
'use strict';
const VERSION='qinghe-p01-replay-v1', IDS=Array.from('ABCDEFGH',x=>'P01-'+x), USERS=Array.from({length:6},(_,i)=>'P01-U'+(i+1));
const clone=x=>JSON.parse(JSON.stringify(x));
function freeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}
const ITEMS=freeze(['微观一分钟','街角声音','科学家来信','城市里的发现','野外观察','森林故事','发明的故事','河岸回声'].map((title,i)=>({id:IDS[i],title,x:[[1,0,0],[0,1,0],[.8,.2,0],[.2,.8,0],[.6,0,.4],[0,.2,.8],[.4,.6,0],[0,.6,.4]][i],topic:['科普','故事','科普','故事','自然','自然','科普','故事'][i],publisher:['P1','P1','P2','P2','P1','P2','P3','P3'][i],availableAt:0,featuresKnownAt:0})));
const FUTURE_ITEM=freeze({id:'P01-Z',title:'未来上架',availableAt:45,featuresKnownAt:45,x:[1,0,0],topic:'科普',publisher:'P4'});
const HISTORY=freeze(['AB','BD','EF','FH','ACE','BDGH'].flatMap((letters,u)=>Array.from(letters,i=>({user:USERS[u],item:'P01-'+i}))).map((e,i)=>({...e,id:'H'+String(i+1).padStart(2,'0'),eventAt:i+1,knownAt:i+1})));
const LATE=freeze({id:'HLATE',user:USERS[1],item:IDS[4],eventAt:19,knownAt:31});
const RANK_POS=freeze(['CE','BF','DG','AH','CG','DF'].map(s=>Array.from(s,x=>'P01-'+x)));
const EXPOSURES=freeze(USERS.flatMap((user,u)=>ITEMS.map((it,i)=>({id:'RX-'+(u+1)+'-'+it.id,user,item:it.id,at:22,end:27,knownAt:28,eventAt:RANK_POS[u].includes(it.id)?24+i%2:null,y:Number(RANK_POS[u].includes(it.id))}))));
const REQUESTS=freeze([{id:'Q1',user:USERS[0],positive:[IDS[2],IDS[4]]},{id:'Q2',user:USERS[1],positive:[IDS[0],IDS[5]]},{id:'Q3',user:USERS[2],positive:[IDS[3],IDS[6]]},{id:'Q4',user:USERS[3],positive:[IDS[1],IDS[7]]},{id:'Qcold',user:'P01-NEW',positive:[IDS[0]]},{id:'Qzero',user:USERS[4],positive:[]}].map(q=>({...q,at:40,end:50,exposures:IDS.map((item,i)=>({id:q.id+'-'+item,item,at:40,eventAt:q.positive.includes(item)?44+q.positive.indexOf(item)%2*2:null,knownAt:50,y:Number(q.positive.includes(item))}))})));
const FUTURE=freeze(REQUESTS[0].positive.map((item,i)=>({id:'FUTURE-'+i,user:USERS[0],item,eventAt:44+i*2,knownAt:50})));
const DEFAULT=freeze({request:'Q1',observed:50,width:3,pool:'full',lambda:.8,cap:2});
function integer(v,lo,hi,name){if(!Number.isSafeInteger(v)||v<lo||v>hi)throw Error(name+'须为 '+lo+'–'+hi+' 的整数');return v;}
function finite(v,name){if(typeof v!=='number'||!Number.isFinite(v))throw Error(name+'须为有限数');return v;}
function matrix(a,n,m,name){if(!Array.isArray(a)||a.length!==n||a.some(r=>!Array.isArray(r)||r.length!==m||r.some(v=>typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>100)))throw Error(name+'形状或数值无效');return a;}
function config(c){const n={...DEFAULT,...c};if(!REQUESTS.some(q=>q.id===n.request)||![49,50].includes(n.observed)||!['full','omitE','empty'].includes(n.pool))throw Error('请求、观测时点或候选模式无效');integer(n.width,1,4,'每路召回数');integer(n.cap,1,3,'发布者上限');finite(n.lambda,'MMR权重');if(n.lambda<0||n.lambda>1)throw Error('MMR权重须为0–1');return n;}
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const sigmoid=z=>z>=0?1/(1+Math.exp(-z)):Math.exp(z)/(1+Math.exp(z));
const bce=(z,y)=>Math.max(z,0)-y*z+Math.log1p(Math.exp(-Math.abs(z)));
function cosine(a,b){const n=Math.sqrt(dot(a,a)*dot(b,b));return n?dot(a,b)/n:null;}
const key=v=>Math.round(v*1e12);
function sorted(values,ids=IDS){return ids.filter(id=>values[IDS.indexOf(id)]!==null).slice().sort((a,b)=>key(values[IDS.indexOf(b)])-key(values[IDS.indexOf(a)])||a.localeCompare(b,'en'));}
function auditFor(recipe='normal'){if(!['normal','future','zero'].includes(recipe))throw Error('未知配方');return [...HISTORY,LATE,...(recipe==='future'?FUTURE:[])].map(e=>({event:clone(e),included:(e.eventAt<=20&&e.knownAt<=20)||(recipe==='future'&&e.id.startsWith('FUTURE')),reasons:[...(e.eventAt>20?['eventAt超过表示截止20']:[]),...(e.knownAt>20?['knownAt超过表示截止20']:[])]}));}
function source(recipe='normal'){
 const audit=auditFor(recipe);
 const R=USERS.map(u=>IDS.map(i=>Number(audit.some(a=>a.included&&a.event.user===u&&a.event.item===i))));
 const cols=IDS.map((_,i)=>R.map(r=>r[i])),sim=cols.map(a=>cols.map(b=>cosine(a,b)));
 const neighbors=IDS.map((id,i)=>IDS.map((other,j)=>({id:other,j,sim:sim[i][j]})).filter(v=>v.id!==id&&v.sim!==null&&v.sim>0).sort((a,b)=>key(b.sim)-key(a.sim)||a.id.localeCompare(b.id,'en')).slice(0,3));
 const popularity=cols.map(col=>col.reduce((s,x)=>s+x,0));
 const out={id:VERSION+':'+recipe,recipe,R,sim,neighbors,popularity,audit,valid:recipe!=='future',cut:20,totalCut:30};out.displayCF=cfScores(out,0);return freeze(out);
}
function cfScores(src,u,ids=IDS){integer(u,0,5,'用户行');let edges=0;const details=IDS.map((id,i)=>{if(!ids.includes(id))return {id,score:null,neighbors:[],denominator:0,numerator:0};const ns=src.neighbors[i],den=ns.reduce((s,n)=>s+n.sim,0);let num=0;ns.forEach(n=>{num+=n.sim*src.R[u][n.j];edges++;});return {id,score:den?num/den:null,neighbors:ns.map(n=>({...n,history:src.R[u][n.j]})),denominator:den,numerator:num};});return {values:details.map(d=>d.score),details,edges};}
function initialMF(zero=false){let rng=20261025;function rand(){rng=(Math.imul(1664525,rng)+1013904223)>>>0;return (rng/4294967296-.5)*.3;}return {P:USERS.map(()=>[zero?0:rand(),zero?0:rand()]),Q:IDS.map(()=>[zero?0:rand(),zero?0:rand()])};}
function mfObjective(model,R,gradient=true){
 matrix(model.P,6,2,'P');matrix(model.Q,8,2,'Q');matrix(R,6,8,'R');if(R.flat().some(v=>v!==0&&v!==1))throw Error('R必须二元');
 const den=R.flat().reduce((s,y)=>s+(y?1:.1),0),g={P:model.P.map(r=>r.map(v=>.001*v)),Q:model.Q.map(r=>r.map(v=>.001*v))};let data=0;
 for(let u=0;u<6;u++)for(let i=0;i<8;i++){const y=R[u][i],w=y?1:.1,z=dot(model.P[u],model.Q[i]);data+=w*bce(z,y)/den;if(gradient){const e=w*(sigmoid(z)-y)/den;for(let d=0;d<2;d++){g.P[u][d]+=e*model.Q[i][d];g.Q[i][d]+=e*model.P[u][d];}}}
 const penalty=.001/2*[...model.P.flat(),...model.Q.flat()].reduce((s,v)=>s+v*v,0),loss=data+penalty;finite(loss,'MF目标');return {loss,data,penalty,den,gradient:gradient?g:null,terms:48};
}
function mfUpdate(model,R){const before=mfObjective(model,R),next={P:model.P.map((r,u)=>r.map((v,d)=>v-.5*before.gradient.P[u][d])),Q:model.Q.map((r,i)=>r.map((v,d)=>v-.5*before.gradient.Q[i][d]))};const after=mfObjective(next,R,false);return {model:next,before,after};}
function profile(src,u){const n=src.R[u].reduce((s,v)=>s+v,0);return [0,1,2].map(d=>n?ITEMS.reduce((s,it,i)=>s+it.x[d]*src.R[u][i],0)/n:0);}
function rawFeature(src,model,u,i,cf){const content=cosine(profile(src,u),ITEMS[i].x);const c=cf===undefined?cfScores(src,u).values[i]:cf;if(c===null||content===null)throw Error('已知用户特征未定义，不能补零');return [c,dot(model.P[u],model.Q[i]),content,src.popularity[i]/6];}
function prepareRanker(src,model,mfId,dropContent=false){
 const rows=EXPOSURES.map(e=>{if(e.end>30||e.knownAt>30||e.at<20)throw Error('排序曝光时点不合法');const u=USERS.indexOf(e.user),i=IDS.indexOf(e.item),raw=rawFeature(src,model,u,i);if(dropContent)raw[2]=0;return {id:e.id,u,i,y:e.y,raw};});
 const mean=[0,1,2,3].map(d=>rows.reduce((s,r)=>s+r.raw[d],0)/48),sd=mean.map((m,d)=>Math.sqrt(rows.reduce((s,r)=>s+(r.raw[d]-m)**2,0)/48));
 rows.forEach(r=>r.x=[1,...r.raw.map((v,d)=>sd[d]?(v-mean[d])/sd[d]:0)]);
 const W=[0,0,0,0,0],loss=rankObjective(W,rows,false).loss;
 return {W,mean,sd,rows,dropContent,mfId,sourceId:src.id,steps:0,history:[{step:0,loss}],gradientTerms:0,monitorTerms:48,featureRows:48,last:null};
}
function rankObjective(W,rows,gradient=true){if(!Array.isArray(W)||W.length!==5||W.some(v=>!Number.isFinite(v)))throw Error('排序权重须5个有限数');if(!rows.length)throw Error('排序训练曝光为空');let data=0;const g=W.map((v,i)=>i?.01*v:0);for(const r of rows){if(!Array.isArray(r.x)||r.x.length!==5||r.x.some(v=>!Number.isFinite(v))||![0,1].includes(r.y))throw Error('排序特征/标签无效');const z=dot(W,r.x);data+=bce(z,r.y)/rows.length;if(gradient){const e=(sigmoid(z)-r.y)/rows.length;for(let d=0;d<5;d++)g[d]+=e*r.x[d];}}const penalty=.01/2*W.slice(1).reduce((s,v)=>s+v*v,0);return {loss:data+penalty,data,penalty,gradient:gradient?g:null,terms:rows.length};}
function rankUpdate(ranker){const before=rankObjective(ranker.W,ranker.rows),W=ranker.W.map((v,d)=>v-.2*before.gradient[d]),after=rankObjective(W,ranker.rows,false);finite(after.loss,'排序目标');return {W,before,after};}
function indexFor(mf,src){if(mf.steps!==400)throw Error('MF须完成400步后冻结');return {modelId:mf.id,sourceId:src.id,catalogId:'p01-catalog-v1',rows:IDS.map((id,i)=>({id,v:mf.model.Q[i].slice()}))};}
function requireIndex(s){if(!s.index||s.index.modelId!==s.mf.id||s.index.sourceId!==s.source.id||s.index.catalogId!=='p01-catalog-v1')throw Error('索引陈旧或缺失，请重建');}
function requireRanker(s){requireIndex(s);if(!s.ranker||s.ranker.steps!==200||s.ranker.mfId!==s.mf.id||s.ranker.sourceId!==s.source.id)throw Error('排序模型未完成或来源已失效');}
function retrieve(s,request=s.config.request,opts={}){
 requireIndex(s);const c=config({...s.config,...opts,request}),q=REQUESTS.find(v=>v.id===request),u=USERS.indexOf(q.user),eligible=IDS.filter(id=>ITEMS[IDS.indexOf(id)].availableAt<=q.at),allowed=c.pool==='empty'?[]:eligible.filter(id=>c.pool!=='omitE'||id!==IDS[4]);
 const cost={vectorDots:0,cfEdges:0,featureRows:0,rankScores:0,topicPairs:0,popularityReads:0};
 if(u<0){const hot=sorted(s.source.popularity,allowed);cost.popularityReads=allowed.length;return {request,cold:true,eligible,allowed,cf:[],mf:[],pool:hot.slice(0,2*c.width),cfValues:null,mfValues:null,cost,modelId:s.mf.id,sourceId:s.source.id,catalogId:s.index.catalogId,config:c};}
 const cf=opts.only==='mf'?{values:IDS.map(()=>null),edges:0}:cfScores(s.source,u,allowed),mv=IDS.map(()=>null);s.index.rows.filter(r=>opts.only!=='cf'&&allowed.includes(r.id)).forEach(r=>{mv[IDS.indexOf(r.id)]=dot(s.mf.model.P[u],r.v);cost.vectorDots++;});cost.cfEdges=cf.edges;
 const fallback=opts.only==='mf'?false:allowed.some(id=>cf.values[IDS.indexOf(id)]===null),hot=fallback?sorted(s.source.popularity,allowed):[];if(fallback)cost.popularityReads+=allowed.length;const a=(fallback?hot:sorted(cf.values,allowed)).slice(0,c.width),b=sorted(mv,allowed).slice(0,c.width),pool=[...new Set((opts.route==='mf'?b:opts.route==='cf'?a:a.concat(b)))].sort();
 return {request,cold:false,cfFallback:fallback,eligible,allowed,cf:a,mf:b,pool,cfValues:cf.values,mfValues:mv,cost,modelId:s.mf.id,sourceId:s.source.id,catalogId:s.index.catalogId,config:c};
}
function scoreRoute(s,request=s.config.request,opts={},ranker=s.ranker){
 requireRanker(s);if(ranker.mfId!==s.mf.id||ranker.sourceId!==s.source.id||ranker.steps!==200)throw Error('外部排序器来源不匹配');const rec=retrieve(s,request,opts);rec.scoringId=JSON.stringify({sourceId:ranker.sourceId,mfId:ranker.mfId,steps:ranker.steps,dropContent:ranker.dropContent,W:ranker.W,mean:ranker.mean,sd:ranker.sd});if(opts.full&&!rec.cold)rec.pool=rec.allowed.slice();const q=REQUESTS.find(v=>v.id===request),u=USERS.indexOf(q.user),c=rec.config;
 if(rec.cold||rec.cfFallback){rec.cost.popularityReads+=rec.pool.length;const ranked=(rec.cold?rec.pool:sorted(s.source.popularity,rec.pool)).map(id=>({id,score:s.source.popularity[IDS.indexOf(id)]/6,raw:null,x:null,contributions:null}));return {...rec,ranked,fallback:rec.cold?'cold':'CF未定义',complete:true};}
 const rows=rec.pool.map(id=>{const i=IDS.indexOf(id),raw=rawFeature(s.source,s.mf.model,u,i,rec.cfValues[i]);if(ranker.dropContent)raw[2]=0;const x=[1,...raw.map((v,d)=>ranker.sd[d]?(v-ranker.mean[d])/ranker.sd[d]:0)],contributions=x.map((v,d)=>v*ranker.W[d]),logit=contributions.reduce((a,b)=>a+b,0);return {id,raw,x,contributions,logit,score:sigmoid(logit)};});
 rows.sort((a,b)=>key(b.score)-key(a.score)||a.id.localeCompare(b.id,'en'));return {...rec,ranked:rows,fallback:null,complete:true,cost:{...rec.cost,featureRows:rows.length,rankScores:rows.length}};
}
function mmrOne(ranked,selected,c){let pairs=0;const rows=ranked.filter(r=>!selected.includes(r.id)).map(r=>{const item=ITEMS[IDS.indexOf(r.id)],used=selected.filter(id=>ITEMS[IDS.indexOf(id)].publisher===item.publisher).length,feasible=used<c.cap;let redundancy=0;if(feasible)selected.forEach(id=>{pairs++;redundancy=Math.max(redundancy,Number(item.topic===ITEMS[IDS.indexOf(id)].topic));});return {id:r.id,score:r.score,redundancy,increment:c.lambda*r.score-(1-c.lambda)*redundancy,feasible,reason:feasible?'可选':'发布者达到上限'};});const winner=rows.filter(r=>r.feasible).sort((a,b)=>key(b.increment)-key(a.increment)||a.id.localeCompare(b.id,'en'))[0];return {rows,chosen:winner?winner.id:null,pairs};}
function rerankIdentity(route,input){
 const cfg=config({...route.config,...input});
 if(cfg.request!==route.request||cfg.width!==route.config.width||cfg.pool!==route.config.pool)throw Error('重排请求或召回配置不匹配');
 if(!route.sourceId||!route.catalogId||!route.modelId||!route.scoringId)throw Error('重排来源身份不完整');
 if(!Array.isArray(route.pool)||new Set(route.pool).size!==route.pool.length||route.pool.some(id=>!IDS.includes(id))||!Array.isArray(route.ranked)||route.ranked.length!==route.pool.length||new Set(route.ranked.map(r=>r.id)).size!==route.ranked.length||route.ranked.some(r=>!route.pool.includes(r.id)||!Number.isFinite(r.score)))throw Error('重排候选或分数无效');
 return JSON.stringify({request:route.request,sourceId:route.sourceId,catalogId:route.catalogId,modelId:route.modelId,scoringId:route.scoringId,cold:route.cold,fallback:route.fallback,eligible:route.eligible,allowed:route.allowed,pool:route.pool,ranked:route.ranked.map(r=>[r.id,r.score]),width:cfg.width,poolMode:cfg.pool,lambda:cfg.lambda,cap:cfg.cap,k:3});
}
function rerank(route,c=route.config,full=true,previous){
 const cfg=config({...route.config,...c}),identity=rerankIdentity(route,cfg),r=previous?clone(previous):{selected:[],steps:[],done:false,modelId:route.modelId,identity,topicPairs:0};
 // Validate before either the partial continuation or the completed/fallback return.
 if(r.identity!==identity||r.modelId!==route.modelId)throw Error('重排缓存身份不匹配，必须重新开始');
 if(!Array.isArray(r.selected)||r.selected.length>3||new Set(r.selected).size!==r.selected.length||r.selected.some(id=>!route.pool.includes(id)))throw Error('重排缓存选择重复或越出当前候选池');
 if(route.fallback){r.selected=route.ranked.slice(0,3).map(v=>v.id);r.done=true;r.fallback=route.fallback;return r;}
 if(r.done)return r;
 do{const step=mmrOne(route.ranked,r.selected,cfg);r.steps.push(step);r.topicPairs+=step.pairs;if(step.chosen)r.selected.push(step.chosen);r.done=!step.chosen||r.selected.length===3;}while(full&&!r.done);return r;
}
function metrics(order,positives,k=3,universe=IDS){integer(k,1,8,'K');if(!Array.isArray(order)||new Set(order).size!==order.length||order.some(id=>!universe.includes(id))||!Array.isArray(positives)||new Set(positives).size!==positives.length||positives.some(id=>!universe.includes(id)))throw Error('评价ID重复或越出合法全集');const hits=order.slice(0,k).filter(id=>positives.includes(id)).length,dcg=order.slice(0,k).reduce((s,id,i)=>s+(positives.includes(id)?1/Math.log2(i+2):0),0),idcg=Array.from({length:Math.min(k,positives.length)},(_,i)=>1/Math.log2(i+2)).reduce((a,b)=>a+b,0);return {hits,positives:positives.length,returned:Math.min(k,order.length),recall:positives.length?hits/positives.length:null,dcg,idcg,ndcg:idcg?dcg/idcg:null};}
function aggregate(rows,valid=true){const usable=rows.filter(r=>r.metric&&r.metric.recall!==null),macro={recall:usable.length?usable.reduce((s,r)=>s+r.metric.recall,0)/usable.length:null,ndcg:usable.length?usable.reduce((s,r)=>s+r.metric.ndcg,0)/usable.length:null};return {total:rows.length,scored:usable.length,zeroPositive:rows.filter(r=>r.metric&&r.metric.positives===0).length,cold:rows.filter(r=>r.cold).length,pending:rows.filter(r=>!r.metric).length,invalid:valid?0:rows.length,valid,macro:valid?macro:{recall:null,ndcg:null},diagnostic:macro};}
function addCost(to,c){for(const [k,v]of Object.entries(c))to[k]=(to[k]||0)+v;return to;}
function evaluateMethod(s,method='final',ranker=s.ranker){
 requireRanker(s);const cost={},rows=REQUESTS.map(q=>{
 const opts=method==='noCF'?{route:'mf'}:method==='noMF'?{route:'cf'}:method==='fullRank'?{full:true}:{};
 let r,order;
 if(method==='popular'){
   const allowed=s.config.pool==='empty'?[]:IDS.filter(id=>s.config.pool!=='omitE'||id!==IDS[4]);
   order=sorted(s.source.popularity,allowed).slice(0,3);r={cold:q.user==='P01-NEW',pool:allowed,cost:{popularityReads:allowed.length}};
 }else if(['cf','mf','unionMF'].includes(method)){
   r=retrieve(s,q.id,['cf','mf'].includes(method)?{route:method,only:method}:{});order=r.cold?r.pool.slice(0,3):method==='cf'?r.cf.slice(0,3):method==='mf'?r.mf.slice(0,3):sorted(r.mfValues,r.pool).slice(0,3);
 }else{
   r=scoreRoute(s,q.id,opts,ranker);
   if(['ranked','fullRank'].includes(method))order=r.ranked.slice(0,3).map(v=>v.id);
   else {const rr=rerank(r,r.config);order=rr.selected;r.cost.topicPairs+=rr.topicPairs;}
 }
 addCost(cost,r.cost);const metric=s.config.observed>=q.end?metrics(order,q.positive):null,retrieval=s.config.observed>=q.end&&q.positive.length?r.pool.filter(id=>q.positive.includes(id)).length/q.positive.length:null;
 return {request:q.id,cold:r.cold,pool:r.pool,order,metric,retrieval,valid:s.source.valid};});return {method,rows,summary:aggregate(rows,s.source.valid),cost};
}
function makeState(seenEvaluation=false){return freeze({revision:0,applied:false,recipe:'normal',config:clone(DEFAULT),audit:null,recall:null,source:null,mf:null,index:null,ranker:null,route:null,mmr:null,report:null,comparison:null,seenEvaluation,serviceCost:{}});}
function apply(s,recipe='normal'){if(!['normal','future','zero'].includes(recipe))throw Error('未知配方');const n=clone(makeState(s.seenEvaluation));n.revision=s.revision+1;n.applied=true;n.recipe=recipe;n.audit=auditFor(recipe);if(recipe==='future')n.seenEvaluation=true;n.config=clone(s.config);return freeze(n);}
function build(s){if(!s.applied)throw Error('先冻结协议');const n=clone(s);n.source=clone(source(s.recipe));const model=initialMF(s.recipe==='zero'),first=mfObjective(model,n.source.R,false);n.mf={model,steps:0,id:n.revision+':0',history:[{step:0,loss:first.loss}],last:null,gradientTerms:0,monitorTerms:48};n.recall=n.index=n.ranker=n.route=n.mmr=n.report=n.comparison=null;n.serviceCost={};return freeze(n);}
function trainMF(s,count=1){if(!s.source||!s.mf)throw Error('先建立协同图');integer(count,1,400,'MF批量');if(s.mf.steps+count>400)throw Error('MF总预算400步，不能超过');const n=clone(s);for(let k=0;k<count;k++){const f=mfUpdate(n.mf.model,n.source.R);n.mf.model=f.model;n.mf.steps++;n.mf.last={before:f.before,after:f.after};n.mf.history.push({step:n.mf.steps,loss:f.after.loss});n.mf.gradientTerms+=48;n.mf.monitorTerms+=48;}n.mf.id=n.revision+':'+n.mf.steps;n.recall=n.index=n.ranker=n.route=n.mmr=n.report=n.comparison=null;return freeze(n);}
function buildIndex(s){if(!s.mf)throw Error('先训练MF');const n=clone(s);n.index=indexFor(n.mf,n.source);n.recall=retrieve(n);addCost(n.serviceCost,n.recall.cost);n.route=n.mmr=n.report=n.comparison=null;return freeze(n);}
function initRanker(s){requireIndex(s);const n=clone(s);n.ranker=prepareRanker(n.source,n.mf.model,n.mf.id);n.route=n.mmr=n.report=n.comparison=null;return freeze(n);}
function trainRanker(s,count=1){requireIndex(s);if(!s.ranker||s.ranker.mfId!==s.mf.id||s.ranker.sourceId!==s.source.id)throw Error('先冻结表示并建立排序特征');integer(count,1,200,'排序批量');if(s.ranker.steps+count>200)throw Error('排序总预算200步，不能超过');const n=clone(s);for(let k=0;k<count;k++){const f=rankUpdate(n.ranker);n.ranker.W=f.W;n.ranker.steps++;n.ranker.last=f;n.ranker.history.push({step:n.ranker.steps,loss:f.after.loss});n.ranker.gradientTerms+=48;n.ranker.monitorTerms+=48;}n.route=n.mmr=n.report=n.comparison=null;return freeze(n);}
function configure(s,input){const c=config({...s.config,...input}),n=clone(s),prev=s.config;n.config=c;if(c.request!==prev.request||c.width!==prev.width||c.pool!==prev.pool){n.recall=n.route=n.mmr=n.report=n.comparison=null;}if(c.lambda!==prev.lambda||c.cap!==prev.cap){n.mmr=n.report=n.comparison=null;}if(c.observed!==prev.observed){n.report=n.comparison=null;}return freeze(n);}
function recall(s){const n=clone(s);n.recall=retrieve(s);addCost(n.serviceCost,n.recall.cost);n.route=n.mmr=n.report=n.comparison=null;return freeze(n);}
function markSeen(s){return freeze({...s,seenEvaluation:true});}
function serve(s){const n=clone(s);n.route=scoreRoute(s);addCost(n.serviceCost,n.route.cost);n.mmr=n.report=n.comparison=null;return freeze(n);}
function stepMMR(s,full=false){requireRanker(s);if(!s.route||s.route.modelId!==s.mf.id)throw Error('先回放当前请求排序');const n=clone(s),before=n.mmr?n.mmr.topicPairs:0;n.mmr=rerank(n.route,n.config,full,n.mmr);addCost(n.serviceCost,{topicPairs:n.mmr.topicPairs-before});n.report=n.comparison=null;return freeze(n);}
function report(s){if(!s.mmr||!s.mmr.done)throw Error('先完成当前请求重排');requireRanker(s);const n=clone(s);n.report={popular:evaluateMethod(s,'popular'),final:evaluateMethod(s,'final')};if(s.config.observed===50)n.seenEvaluation=true;return freeze(n);}
function compare(s){requireRanker(s);if(s.config.observed!==50)throw Error('观测49：完整评价窗口未成熟');const n=clone(s),ab=prepareRanker(s.source,s.mf.model,s.mf.id,true);for(let k=0;k<200;k++){const f=rankUpdate(ab);ab.W=f.W;ab.steps++;ab.gradientTerms+=48;ab.monitorTerms+=48;ab.history.push({step:ab.steps,loss:f.after.loss});}n.comparison={methods:['popular','cf','mf','unionMF','ranked','final','fullRank','noCF','noMF'].map(m=>evaluateMethod(s,m)),ablation:ab};n.comparison.methods.push(evaluateMethod(s,'noContent',ab));n.seenEvaluation=true;return freeze(n);}
function staleIndex(s){if(!s.index)throw Error('先构建索引');const n=clone(s);n.index.modelId='deliberately-stale';n.recall=n.route=n.mmr=n.report=n.comparison=null;return freeze(n);}
function reset(s){const n=clone(makeState(s.seenEvaluation));n.revision=s.revision+1;return freeze(n);}
function artifact(s){return freeze({version:VERSION,recipe:s.recipe,config:s.config,sourceId:s.source&&s.source.id,modelId:s.mf&&s.mf.id,mf:s.mf&&{steps:s.mf.steps,model:s.mf.model,gradientTerms:s.mf.gradientTerms,monitorTerms:s.mf.monitorTerms},ranker:s.ranker&&{steps:s.ranker.steps,W:s.ranker.W,mean:s.ranker.mean,sd:s.ranker.sd,gradientTerms:s.ranker.gradientTerms,monitorTerms:s.ranker.monitorTerms},seenEvaluation:s.seenEvaluation,report:s.report,comparison:s.comparison&&s.comparison.methods,serviceCost:s.serviceCost});}
const api={VERSION,IDS:freeze(IDS),USERS:freeze(USERS),ITEMS,FUTURE_ITEM,HISTORY,LATE,EXPOSURES,REQUESTS,FUTURE,DEFAULT,freeze,clone,config,dot,sigmoid,bce,cosine,sorted,auditFor,source,cfScores,initialMF,mfObjective,mfUpdate,rawFeature,prepareRanker,rankObjective,rankUpdate,indexFor,requireIndex,requireRanker,retrieve,scoreRoute,mmrOne,rerankIdentity,rerank,metrics,aggregate,evaluateMethod,makeState,apply,build,trainMF,buildIndex,initRanker,trainRanker,configure,recall,markSeen,serve,stepMMR,report,compare,staleIndex,reset,artifact};
root.SmallRecommenderProject=api;if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
