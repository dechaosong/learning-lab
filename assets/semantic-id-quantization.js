(function(root){
'use strict';
const SNAPSHOT='qinghe-rvq-v1', CUTOFF=40, MAX_STEPS=160;
const TRAIN=Object.freeze(['A','B','C','D','E','F','G','H'].map((id,i)=>Object.freeze({id,role:'train',at:i+1,visible:i+1,x:Object.freeze([i<4?1:9,i%4+1])})));
const HOLDOUT=Object.freeze({id:'V',role:'holdout',at:50,visible:50,x:Object.freeze([1,2.2])});
const NEW=Object.freeze({id:'N',role:'new',at:55,visible:55,x:Object.freeze([5,2.5])});
function clone(x){return JSON.parse(JSON.stringify(x));}
function freeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}
function number(raw,name,min=-20,max=20,integer=false){
 if(typeof raw!=='number'&&(typeof raw!=='string'||!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(raw.trim())))throw Error(name+'须为有限十进制数');
 const n=Number(raw);if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw Error(name+'超出允许范围');
 if(typeof raw==='string'&&n===0&&/[1-9]/.test(raw.trim().split(/e/i)[0]))throw Error(name+'非零值下溢');return n;
}
function point(x,name='坐标'){if(!Array.isArray(x)||x.length!==2)throw Error(name+'须有两维');return x.map(v=>{const n=number(v,name);if(n!==0&&Math.abs(n)<1e-6)throw Error(name+'须为0，或非零绝对值在1e−6至20之间');return n;});}
function parsePoints(text){const lines=String(text).trim().split(/\r?\n/);if(lines.length!==8)throw Error('训练目录固定8行，按A–H填写x,y');return lines.map((s,i)=>point(s.trim().split(/[,，\s]+/),'第'+(i+1)+'行'));}
function validate(raw={}){
 const input=raw.train||TRAIN;if(!Array.isArray(input)||input.length!==8)throw Error('训练集必须为固定A–H八项');
 const train=input.map((item,i)=>{
  if(item.id!==TRAIN[i].id||item.role!=='train'||item.at!==TRAIN[i].at||item.visible!==TRAIN[i].visible||item.at>CUTOFF||item.visible>CUTOFF)throw Error('训练身份/角色/时点与固定快照不符');
  return {...TRAIN[i],x:point(item.x,item.id)};
 });
 return {train,k:number(raw.k===undefined?2:raw.k,'K',2,3,true),levels:number(raw.levels===undefined?2:raw.levels,'级数',1,2,true),maxRounds:number(raw.maxRounds===undefined?12:raw.maxRounds,'轮数',1,12,true),init:raw.init===undefined?'farthest':raw.init};
}
function distance2(a,b){return (a[0]-b[0])**2+(a[1]-b[1])**2;}
function assign(points,centers){
 if(!Array.isArray(points)||!points.length||!Array.isArray(centers)||!centers.length)throw Error('非空点与码本必需');
 [...points,...centers].forEach(p=>{if(!Array.isArray(p)||p.length!==2||p.some(v=>!Number.isFinite(v)))throw Error('有限二维点必需');});
 const distances=points.map(p=>centers.map(c=>distance2(p,c)));
 const labels=distances.map(d=>d.reduce((a,v,j)=>v<d[a]?j:a,0));
 return {distances,labels,sse:labels.reduce((s,k,i)=>s+distances[i][k],0)};
}
function means(points,labels,centers){
 const counts=centers.map((_,j)=>labels.filter(k=>k===j).length),empty=[];
 const result=centers.map((c,j)=>{if(!counts[j]){empty.push(j);return c.slice();}return [0,1].map(d=>points.reduce((s,p,i)=>s+(labels[i]===j?p[d]:0),0)/counts[j]);});return {centers:result,empty,counts};
}
function initialize(points,k,mode){
 if(!['farthest','same'].includes(mode))throw Error('未知初始化');
 const centers=[points[0].slice()];let work=0;
 while(centers.length<k){if(mode==='same'){centers.push(points[0].slice());continue;}
  const distances=points.map(p=>Math.min(...centers.map(c=>distance2(p,c))));work+=points.length*centers.length;
  const index=distances.reduce((best,v,i)=>v>distances[best]?i:best,0);centers.push(points[index].slice());
 }return {centers,work};
}
function create(raw={}){
 const config=validate(raw);if(!['farthest','same'].includes(config.init))throw Error('未知初始化');
 return freeze({config,snapshot:SNAPSHOT,phase:'init',level:0,rounds:0,steps:0,work:0,books:[],residuals:config.train.map(i=>i.x.slice()),centers:[],labels:null,history:[],stageErrors:[],done:false,invalid:false,reason:null});
}
function step(state){
 if(state.invalid)throw Error('配置已编辑，先重新应用');if(state.done)return state;if(state.steps>=MAX_STEPS)throw Error('160步预算已用完');
 const s=clone(state);s.steps++;const level=s.level;
 if(s.phase==='init'){
  const init=initialize(s.residuals,s.config.k,s.config.init);s.centers=init.centers;s.work+=init.work;s.labels=null;s.rounds=0;s.phase='assign';
  s.history.push({step:s.steps,level,action:'init',centers:clone(s.centers),sse:null,empty:[]});
 }else if(s.phase==='assign'){
  const a=assign(s.residuals,s.centers);s.work+=s.residuals.length*s.config.k;
  const stable=s.labels!==null&&a.labels.every((v,i)=>v===s.labels[i]);s.labels=a.labels;
  const finish=stable||s.rounds>=s.config.maxRounds;
  s.history.push({step:s.steps,level,action:finish?'assign-freeze':'assign',centers:clone(s.centers),labels:a.labels.slice(),sse:a.sse,empty:[],reason:finish?(stable?'stable':'round-cap'):null});
  if(finish){
   s.books.push(clone(s.centers));s.stageErrors.push(a.sse);s.residuals=s.residuals.map((p,i)=>p.map((v,d)=>v-s.centers[a.labels[i]][d]));
   s.level++;s.phase=s.level===s.config.levels?'done':'init';s.done=s.phase==='done';s.reason=s.done?'fitted':null;
  }else s.phase='update';
 }else if(s.phase==='update'){
  const m=means(s.residuals,s.labels,s.centers);s.centers=m.centers;s.rounds++;s.phase='assign';
  const sse=s.residuals.reduce((sum,p,i)=>sum+distance2(p,s.centers[s.labels[i]]),0);
  s.history.push({step:s.steps,level,action:'update',centers:clone(s.centers),labels:s.labels.slice(),sse,empty:m.empty,counts:m.counts});
 }else throw Error('未知状态');return freeze(s);
}
function run(state){let s=state;while(!s.done)s=step(s);return s;}
function invalidate(state){return freeze({...clone(state),invalid:true,done:false,reason:'edited'});}
function requireModel(s){if(!s||!s.done||s.invalid||s.books.length!==s.config.levels)throw Error('尚无当前配置的完整码本');}
function encodeBooks(books,x){
 const p=point(x);if(!Array.isArray(books)||!books.length)throw Error('码本为空');
 let residual=p.slice(),reconstruction=[0,0];const codes=[],trace=[];
 books.forEach((book,level)=>{const a=assign([residual],book),index=a.labels[0],word=book[index];codes.push(index);const before=residual.slice();reconstruction=reconstruction.map((v,d)=>v+word[d]);residual=residual.map((v,d)=>v-word[d]);trace.push({level,before,distances:a.distances[0],index,word:word.slice(),reconstruction:reconstruction.slice(),residual:residual.slice(),error:distance2(residual,[0,0])});});
 return {x:p,codes,key:codes.join(':'),reconstruction,residual,error:distance2(p,reconstruction),trace,work:books.reduce((s,b)=>s+b.length,0)};
}
function encodingCreate(s,x){requireModel(s);const p=point(x);return freeze({modelVersion:version(s),x:p,residual:p.slice(),reconstruction:[0,0],codes:[],trace:[],work:0,done:false,error:distance2(p,[0,0]),key:''});}
function encodingStep(s,previous){
 requireModel(s);if(previous.modelVersion!==version(s))throw Error('编码状态与码本版本不符');if(previous.done)return previous;
 const p=clone(previous),level=p.trace.length,book=s.books[level],a=assign([p.residual],book),index=a.labels[0],word=book[index];
 const before=p.residual.slice();p.codes.push(index);p.reconstruction=p.reconstruction.map((v,d)=>v+word[d]);p.residual=p.residual.map((v,d)=>v-word[d]);p.error=distance2(p.x,p.reconstruction);p.work+=book.length;
 p.trace.push({level,before,distances:a.distances[0],index,word:word.slice(),reconstruction:p.reconstruction.slice(),residual:p.residual.slice(),error:p.error});p.done=p.trace.length===s.books.length;p.key=p.codes.join(':');return freeze(p);
}
function encode(s,x){let p=encodingCreate(s,x);while(!p.done)p=encodingStep(s,p);return p;}
function version(s){requireModel(s);const text=JSON.stringify(s.config);let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}return SNAPSHOT+'-'+(h>>>0).toString(16).padStart(8,'0');}
function buildMapping(s){
 requireModel(s);const rows=s.config.train.map(item=>({...item,...encode(s,item.x)})),groups={};
 rows.forEach(row=>{(groups[row.key]||(groups[row.key]=[])).push(row.id);});Object.values(groups).forEach(ids=>ids.sort());
 const v=version(s);rows.forEach(row=>row.uniqueID=v+'/'+row.key+'~'+groups[row.key].indexOf(row.id));
 return freeze({version:v,rows,groups,collisions:Object.entries(groups).filter(([,ids])=>ids.length>1),occupied:Object.keys(groups).length,capacity:s.config.k**s.config.levels,meanError:rows.reduce((a,r)=>a+r.error,0)/rows.length});
}
function resolve(s,map,key,suffix=null,expectedVersion=map.version){
 requireModel(s);if(expectedVersion!==map.version||map.version!==version(s))return {status:'version-mismatch',items:[]};
 if(typeof key!=='string'||!/^\d+(?::\d+)*$/.test(key))return {status:'invalid-code',items:[]};
 const codes=key.split(':').map(Number);if(codes.length!==s.config.levels||codes.some(k=>k<0||k>=s.config.k))return {status:'invalid-code',items:[]};
 const ids=(map.groups[codes.join(':')]||[]).slice();
 if(suffix!==null){if(!Number.isInteger(suffix)||suffix<0)return {status:'invalid-suffix',items:[]};return ids[suffix]===undefined?{status:'no-mapping',items:[]}:{status:'unique',items:[ids[suffix]]};}
 return {status:ids.length===0?'no-mapping':ids.length===1?'unique':'collision',items:ids};
}
const API={SNAPSHOT,CUTOFF,MAX_STEPS,TRAIN,HOLDOUT,NEW,number,parsePoints,validate,distance2,assign,means,initialize,create,step,run,invalidate,encodeBooks,encodingCreate,encodingStep,encode,version,buildMapping,resolve};
root.SemanticID=API;if(typeof module!=='undefined'&&module.exports)module.exports=API;
if(typeof document==='undefined')return;
const $=id=>document.getElementById(id);if(!$('sidLab'))return;
let model=null,mapping=null,probe=null,probeStage=0,animStage=0,animPlayer=null;
const fmt=n=>Number(n.toFixed(6)).toString(),vec=p=>'['+p.map(fmt).join(', ')+']';
function el(tag,text){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;}
function setWidth(node,pct){const w=Math.max(0,Math.min(100,pct)).toFixed(1)+'%';if(node.style)node.style.width=w;else node.setAttribute('style','width:'+w);}
function animStagesFor(levels){
 return levels===1
  ?['1. 原始表示 r₀ = z','2. 第 1 层选最近码本 e₁','3. 减出残差 r₁ 与变化对比','4. 完整语义 ID 与碰撞检查']
  :['1. 原始表示 r₀ = z','2. 第 1 层选最近码本 e₁','3. 减出残差 r₁','4. 第 2 层选最近码本 e₂','5. 残差变化对比','6. 完整语义 ID 与碰撞检查'];
}
function animTotal(){return model&&!model.invalid&&model.config.levels===1?4:6;}
function animInput(){
 const mode=$('sidAnimTarget')?$('sidAnimTarget').value:'train0';
 if(mode==='holdout')return {label:'V · 留出对象（不参与码本拟合）',x:HOLDOUT.x,inDir:false};
 if(mode==='new')return {label:'N · 新物品（不参与拟合，也不在当前目录）',x:NEW.x,inDir:false};
 if(mode==='probe'){
  const which=$('sidProbe').value;
  if(which==='holdout')return {label:'V · 留出对象（跟随探针）',x:HOLDOUT.x,inDir:false};
  if(which==='new')return {label:'N · 新物品（跟随探针）',x:NEW.x,inDir:false};
  return {label:'自定义探针（不加入目录）',x:point([$('sidPX').value,$('sidPY').value]),inDir:false};
 }
 const first=model&&!model.invalid?model.config.train[0]:TRAIN[0];
 return {label:first.id+' · 训练目录首项',x:first.x,inDir:true};
}
function decayBar(label,value,maxVal,tone){
 const row=el('div');row.className='sid-decay-row';
 row.append(el('span',label));
 const track=el('div');track.className='sid-decay-track';
 const fill=el('div');fill.className='sid-decay-fill'+(tone?' '+tone:'');
 setWidth(fill,maxVal>0?(value/maxVal)*100:0);
 track.append(fill);row.append(track,el('span',fmt(value)));return row;
}
function renderAnim(){
 const box=$('sidAnimBox'),strip=$('sidAnimStages'),vis=$('sidAnimVisual');
 if(!box||!strip||!vis)return;
 const levels=model&&!model.invalid?model.config.levels:2,stages=animStagesFor(levels),total=stages.length;
 if(animStage>total)animStage=total;
 strip.replaceChildren();
 stages.forEach((name,i)=>{
  const idx=i+1,pill=el('button',name);pill.type='button';
  pill.className='anim-stage-pill'+(animStage===idx?' active':animStage>idx?' done':'');
  pill.setAttribute('role','listitem');
  pill.addEventListener('click',()=>{
   if(animPlayer)animPlayer.stop();
   if(!model||model.invalid)return;
   if(!model.done){model=run(model);error();render();}
   animStage=idx;renderAnim();if(animPlayer)animPlayer.sync();
  });
  strip.append(pill);
 });
 vis.replaceChildren();
 if(!model||model.invalid){
  vis.append(el('p','训练配置已编辑或无效：请先应用有效配置，再播放残差量化演示。'));
  return;
 }
 let target;
 try{target=animInput();}catch(e){vis.append(el('p','演示对象坐标无效：'+e.message));return;}
 const r0Norm=distance2(target.x,[0,0]);
 if(!model.done||animStage===0){
  const card=el('div');card.className='sid-anim-card';
  card.append(el('h5','准备就绪 · '+target.label));
  card.append(el('p','原始输入 r₀ = '+vec(target.x)+'，距原点平方范数 ‖r₀‖² = '+fmt(r0Norm)+'。'+(model.done?'码本已冻结，点击「▶ 自动播放演示」或点击上方任意阶段胶囊逐步观看残差量化。':'点击「▶ 自动播放演示」将自动按当前配置完成真实码本拟合，并逐层播放残差变化与碰撞核验。')));
  vis.append(card);return;
 }
 const enc=encode(model,target.x),t0=enc.trace[0],t1=enc.trace[1]||null,grid=el('div');
 grid.className='sid-anim-grid';
 const maxNorm=Math.max(1e-9,r0Norm,...enc.trace.map(t=>t.error));
 if(animStage===1){
  const c=el('div');c.className='sid-anim-card highlight anim-pulse';
  c.append(el('h5','阶段 1 · 原始表示 r₀ = z'));
  c.append(el('p','对象 '+target.label+' 的连续表示 r₀ = '+vec(target.x)+'；初始平方范数 ‖r₀‖² = '+fmt(r0Norm)+'（欧氏长度 '+fmt(Math.sqrt(r0Norm))+'）。'));
  c.append(decayBar('‖r₀‖²',r0Norm,maxNorm,''));
  c.append(el('p','接下来将把 r₀ 与第 1 层码本的 '+model.books[0].length+' 个码字逐一比较平方欧氏距离。'));
  grid.append(c);
 }else if(animStage===2){
  const c=el('div');c.className='sid-anim-card highlight anim-pulse';
  c.append(el('h5','阶段 2 · 第 1 层选最近码本 e₁'));
  c.append(el('p','输入 r₀ = '+vec(t0.before)+'，在冻结的第 1 层码本中找 argmin ‖r₀ − eₖ⁽⁰⁾‖²（并列选较小索引）：'));
  const chips=el('div');chips.className='sid-cw-list';
  model.books[0].forEach((w,k)=>{
   const chip=el('span','e'+k+'='+vec(w)+' · d²='+fmt(t0.distances[k])+(k===t0.index?' ✓ 选中':''));
   chip.className='sid-cw-chip'+(k===t0.index?' winner':'');chips.append(chip);
  });
  c.append(chips,el('p','选中第 1 级离散码 c⁽⁰⁾ = '+t0.index+'，码字 e₁ = '+vec(t0.word)+'。当前 1 级重构 x̂⁽¹⁾ = '+vec(t0.reconstruction)+'。'));
  grid.append(c);
 }else if(animStage===3&&levels===2){
  const c=el('div');c.className='sid-anim-card highlight anim-pulse';
  c.append(el('h5','阶段 3 · 减出残差 r₁ = r₀ − e₁'));
  c.append(el('p','把已解释的部分减掉：r₁ = '+vec(t0.before)+' − '+vec(t0.word)+' = '+vec(t0.residual)+'。'));
  c.append(decayBar('‖r₀‖² 原始',r0Norm,maxNorm,''));
  c.append(decayBar('‖r₁‖² 残差',t0.error,maxNorm,t0.error<=r0Norm?'teal':'orange'));
  c.append(el('p','第 2 层不会再编码原向量 r₀，而是把残差 r₁ = '+vec(t0.residual)+' 当作输入。'));
  grid.append(c);
 }else if(animStage===4&&levels===2){
  const c=el('div');c.className='sid-anim-card highlight anim-pulse';
  c.append(el('h5','阶段 4 · 第 2 层在残差 r₁ 上选最近码本 e₂'));
  c.append(el('p','输入残差 r₁ = '+vec(t1.before)+'，逐个计算到第 2 层码字的平方距：'));
  const chips=el('div');chips.className='sid-cw-list';
  model.books[1].forEach((w,k)=>{
   const chip=el('span','e'+k+'='+vec(w)+' · d²='+fmt(t1.distances[k])+(k===t1.index?' ✓ 选中':''));
   chip.className='sid-cw-chip'+(k===t1.index?' winner':'');chips.append(chip);
  });
  c.append(chips,el('p','选中 c⁽¹⁾ = '+t1.index+'，e₂ = '+vec(t1.word)+'。叠加重构 x̂⁽²⁾ = e₁ + e₂ = '+vec(t1.reconstruction)+'；剩余残差 r₂ = '+vec(t1.residual)+'。'));
  grid.append(c);
 }else if((animStage===5&&levels===2)||(animStage===3&&levels===1)){
  const c1=el('div');c1.className='sid-anim-card highlight anim-pulse';
  c1.append(el('h5','本对象残差范数变化（实算）'));
  c1.append(decayBar('‖r₀‖² 原始',r0Norm,maxNorm,''));
  c1.append(decayBar('‖r₁‖² 第1层后',t0.error,maxNorm,'teal'));
  if(t1){
   const rose=t1.error>t0.error;
   c1.append(decayBar('‖r₂‖² 第2层后',t1.error,maxNorm,rose?'orange':'teal'));
   c1.append(el('p',rose?'注意跨级非单调：本对象第 2 级平方误差由 '+fmt(t0.error)+' 升至 '+fmt(t1.error)+'（冻结码本优化的是训练集总误差，不保证每个个体跨级必降）。':'第 2 级把残差平方误差从 '+fmt(t0.error)+' 进一步压到 '+fmt(t1.error)+'。'));
  }else c1.append(el('p','当前仅配置 1 级量化，1 级残差平方误差 ‖r₁‖² = '+fmt(t0.error)+'。'));
  const c2=el('div');c2.className='sid-anim-card';
  c2.append(el('h5','训练集 A–H 各级总 SSE 变化（实算）'));
  const initSse=model.history.find(h=>h.level===0&&h.sse!==null)?.sse??model.stageErrors[0]??1;
  const maxSse=Math.max(1e-9,initSse,...model.stageErrors);
  c2.append(decayBar('L1 初始 SSE',initSse,maxSse,''));
  model.stageErrors.forEach((se,idx)=>c2.append(decayBar('L'+(idx+1)+' 冻结 SSE',se,maxSse,'teal')));
  c2.append(el('p','八项训练平均平方误差：'+fmt(mapping.meanError)+'。'));
  const held=encode(model,HOLDOUT.x);
  const vCard=el('div');
  vCard.className='sid-anim-card';
  vCard.append(el('h5','留出 V · 单点平方误差（单独刻度）'));
  const scale=Math.max(...held.trace.map(row=>row.error));
  held.trace.forEach((row,i)=>{
   const worse=i>0&&row.error>held.trace[i-1].error;
   vCard.append(decayBar('L'+(i+1)+' 后',row.error,scale,worse?'orange':'teal'));
  });
  if(held.trace.length===2){
   vCard.append(el('p','若第 2 级另允许零码字，V 可保留一级结果，最小误差为 '+
     fmt(Math.min(...held.trace.map(row=>row.error)))+'。'));
  }
  grid.append(c1,c2,vCard);
 }else{
  const res=resolve(model,mapping,enc.key);
  const c=el('div');c.className='sid-anim-card highlight anim-pulse';
  c.append(el('h5','最终阶段 · 拼接完整语义 ID 与目录碰撞检查'));
  const badge=el('span','语义基础码：'+enc.key);badge.className='sid-id-badge';
  const recBadge=el('span','重构 x̂ = '+vec(enc.reconstruction)+' · ‖r‖² = '+fmt(enc.error));recBadge.className='sid-cw-chip';
  c.append(badge,recBadge);
  const statusText=res.status==='collision'
   ?'发生一对多碰撞：同码目录组包含 '+res.items.join(' / ')+'，必须靠版本内消歧后缀（'+res.items.map((id,i)=>enc.key+'~'+i+'→'+id).join('，')+'）才能唯一查回。'
   :res.status==='unique'?'目录唯一映射：直接指向 '+res.items[0]+'（无碰撞）。'
   :'目录无映射：该离散码在当前版本目录 '+mapping.version+' 中没有对应训练物品。';
  c.append(el('p',statusText+(target.inDir?'':' 注意：当前演示对象不在训练目录 A–H 中，查到的仍是既有训练项映射，不能把新/留出对象等同于它们。')));
  const held=encode(model,HOLDOUT.x);
  const projection=el('p','V ⇢ '+held.key+' ⇢ 同码目录项 '+((mapping.groups[held.key]||[]).join(' / ')||'无')+'。V 未入目录，没有后缀。');
  projection.setAttribute('style','border:2px dashed #9b6337;padding:.6em');
  c.append(projection);
  c.append(el('p','当前目录总计占用 '+mapping.occupied+'/'+mapping.capacity+' 个码，共 '+mapping.collisions.length+' 组碰撞。'));
  grid.append(c);
 }
 vis.append(grid);
}
function table(caption,headers,rows){const wrap=el('div');wrap.className='sid-scroll';wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',caption+'，可横向滚动');const t=el('table');t.className='sid-table';t.append(el('caption',caption));const tr=el('tr');headers.forEach(h=>tr.append(el('th',h)));const head=el('thead');head.append(tr);t.append(head);const body=el('tbody');rows.forEach(row=>{const r=el('tr');row.forEach(v=>r.append(el('td',String(v))));body.append(r);});t.append(body);wrap.append(t);return wrap;}
function error(e){$('sidError').textContent=e?e.message:'';}
function clearProbe(){probe=null;probeStage=0;$('sidProbeResults').replaceChildren();$('sidLookupResult').textContent='';const figure=$('sidResults').lastElementChild;if(model&&!model.invalid&&figure&&figure.querySelector('svg'))figure.replaceWith(draw());}
function dirty(){if(animPlayer)animPlayer.stop();animStage=0;if(model)model=invalidate(model);mapping=null;clearProbe();$('sidResults').hidden=true;$('sidStatus').textContent='训练配置已编辑：旧码本、曲线和映射失效，请重新应用。';buttons();renderAnim();if(animPlayer)animPlayer.sync();}
function buttons(){const valid=model&&!model.invalid;$('sidStep').disabled=!valid||model.done;$('sidRun').disabled=!valid||model.done;$('sidProbeStep').disabled=!valid||!model.done||Boolean(probe&&probe.done);$('sidLookup').disabled=!valid||!model.done;}
function apply(){if(animPlayer)animPlayer.stop();animStage=0;try{const points=parsePoints($('sidPoints').value);model=create({train:TRAIN.map((r,i)=>({...r,x:points[i]})),levels:$('sidLevels').value,k:$('sidK').value,init:$('sidInit').value});mapping=null;clearProbe();error();render();}catch(e){model=null;mapping=null;clearProbe();$('sidResults').hidden=true;error(e);$('sidStatus').textContent='配置未应用；先修正输入。';buttons();renderAnim();if(animPlayer)animPlayer.sync();}}
function draw(){
 const div=el('div');div.className='sid-scroll';div.tabIndex=0;div.setAttribute('role','region');div.setAttribute('aria-label','特征与重构二维图，可横向滚动');
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 720 350');svg.setAttribute('role','img');svg.setAttribute('aria-label','人工特征二维图，蓝点训练，青方框最终重构，橙点为只编码探针，紫圈表示留出 V 与重构的连线');
 const held=mapping?encode(model,HOLDOUT.x):null;
 const points=model.config.train.map(r=>r.x);
 if(held)points.push(held.x,held.reconstruction);
 if(mapping)mapping.rows.forEach(r=>points.push(r.reconstruction));if(probe)points.push(probe.x);
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);let xmin=Math.min(...xs)-1,xmax=Math.max(...xs)+1,ymin=Math.min(...ys)-1,ymax=Math.max(...ys)+1;
 const units=Math.min(610/(xmax-xmin),240/(ymax-ymin)),xmid=(xmin+xmax)/2,ymid=(ymin+ymax)/2;
 xmin=xmid-305/units;xmax=xmid+305/units;ymin=ymid-120/units;ymax=ymid+120/units;
 const X=x=>60+(x-xmin)/(xmax-xmin)*610,Y=y=>295-(y-ymin)/(ymax-ymin)*240;
 function shape(tag,attrs,text){const n=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(text)n.textContent=text;svg.append(n);}
 for(let j=0;j<=4;j++){const x=xmin+(xmax-xmin)*j/4,y=ymin+(ymax-ymin)*j/4;shape('line',{x1:X(x),x2:X(x),y1:55,y2:295,stroke:'#e3eaf2'});shape('text',{x:X(x),y:316,'text-anchor':'middle'},fmt(x));shape('line',{x1:60,x2:670,y1:Y(y),y2:Y(y),stroke:'#e3eaf2'});shape('text',{x:52,y:Y(y)+4,'text-anchor':'end'},fmt(y));}
 shape('text',{x:60,y:25},'蓝圆：训练输入　青框：最终重构　橙圆：只编码探针');
 shape('text',{x:60,y:340},'横轴 x₁ · 纵轴 x₂；两轴每单位等长，人工特征无量纲');
 model.config.train.forEach(r=>{const out=mapping&&mapping.rows.find(o=>o.id===r.id);if(out){shape('line',{x1:X(r.x[0]),y1:Y(r.x[1]),x2:X(out.reconstruction[0]),y2:Y(out.reconstruction[1]),stroke:'#68b4b4','stroke-dasharray':'4 3'});shape('rect',{x:X(out.reconstruction[0])-5,y:Y(out.reconstruction[1])-5,width:10,height:10,fill:'none',stroke:'#138c91','stroke-width':2});}shape('circle',{cx:X(r.x[0]),cy:Y(r.x[1]),r:5,fill:'#3866d9'});shape('text',{x:X(r.x[0])+9,y:Y(r.x[1])-5},r.id);});
 if(held){
  const x=X(held.x[0]),y=Y(held.x[1]);
  shape('line',{x1:x,y1:y,x2:X(held.reconstruction[0]),y2:Y(held.reconstruction[1]),stroke:'#8f4280','stroke-width':2,'stroke-dasharray':'3 3'});
  shape('circle',{cx:x,cy:y,r:9,fill:'none',stroke:'#8f4280','stroke-width':2});
  shape('text',{x:x-13,y:y+5,'text-anchor':'end',fill:'#8f4280'},'V');
  shape('text',{x:458,y:25},'紫圈 V → '+held.key+'（无目录后缀）');
 }
 if(probe)shape('circle',{cx:X(probe.x[0]),cy:Y(probe.x[1]),r:7,fill:'#bb7432'});div.append(svg);return div;
}
function render(){
 $('sidResults').hidden=false;const out=$('sidResults');out.replaceChildren();
 $('sidStatus').textContent=model.done?'码本已冻结，下方展示当前训练得到的码本、重构误差与目录映射。':'下一步操作：第 '+(model.level+1)+' 级 · '+({init:'初始化残差中心',assign:'按最近距离分配码字',update:'固定分配并更新均值中心'}[model.phase])+'。';
 out.append(el('p','已执行操作 '+model.steps+' / '+MAX_STEPS+'；训练期最近距离计算共 '+model.work+' 次（仅计初始化与分配，不含展示重算）。'));
 out.append(table('训练来源：固定 A–H 八项（截止 t = 40），留出 V 与新物品 N 不参与拟合',['物品','二维特征坐标','角色','事件 / 可见时刻'],model.config.train.map(r=>[r.id,vec(r.x),r.role,r.at+'/'+r.visible]).concat([[HOLDOUT.id,vec(HOLDOUT.x),'留出（仅编码）','50/50'],[NEW.id,vec(NEW.x),'新物品（仅编码）','55/55']])));
 if(model.history.length)out.append(table('训练轨迹：每行对应一次实际操作，SSE 为本级固定残差集合上的总平方误差',['步','级','操作','当前码字','本级 SSE','空簇 / 停止说明'],model.history.map(h=>[h.step,h.level+1,h.action,h.centers.map(vec).join(' / '),h.sse===null?'—':fmt(h.sse),h.empty.length?'保留旧中心 '+h.empty.join(','):(h.reason||'—')])));
 if(model.books.length)out.append(table('已冻结码本：完成一级后固定不再回写',['级','码字索引','向量坐标'],model.books.flatMap((b,l)=>b.map((p,k)=>[l+1,k,vec(p)]))));
 if(model.done){mapping=buildMapping(model);out.append(el('p','当前目录版本 '+mapping.version+'；已占用 '+mapping.occupied+'/'+mapping.capacity+' 个基础码；碰撞组 '+mapping.collisions.length+'；训练集平均平方误差 '+fmt(mapping.meanError)+'。'));
 out.append(el('p','各级完成后的训练总 SSE：'+model.stageErrors.map(fmt).join(' → ')+'（不保证单个物品跨级误差单调下降）。'));
 out.append(table('当前目录映射：后缀按同码组内物品 ID 升序分配，仅在当前版本有效',['物品','离散基础码','重构向量','平方误差','组内后缀'],mapping.rows.map(r=>[r.id,r.key,vec(r.reconstruction),fmt(r.error),'~'+mapping.groups[r.key].indexOf(r.id)])));
 out.append(el('p','碰撞组：'+(mapping.collisions.length?mapping.collisions.map(([key,ids])=>key+' → '+ids.join(' / ')).join('；'):'无')+'。'));
 }
 out.append(draw());buttons();renderAnim();if(animPlayer)animPlayer.sync();
}
function probeStep(){try{if(!probe){const which=$('sidProbe').value;const x=which==='holdout'?HOLDOUT.x:which==='new'?NEW.x:[$('sidPX').value,$('sidPY').value];probe=encodingCreate(model,x);probeStage=0;}probe=encodingStep(model,probe);probeStage=probe.trace.length;const output=$('sidProbeResults');output.replaceChildren();output.append(table('逐级编码过程：码本保持冻结，每次只展开一级最近码字选择',['级','输入残差','到各码字平方距','选中索引','累计重构','剩余残差','平方误差'],probe.trace.slice(0,probeStage).map(t=>[t.level+1,vec(t.before),t.distances.map(fmt).join(' / '),t.index,vec(t.reconstruction),vec(t.residual),fmt(t.error)])));
 if(probe.done){const resolved=resolve(model,mapping,probe.key);output.append(el('p','最终离散码 '+probe.key+'；平方误差 '+fmt(probe.error)+'；距离计算 '+probe.work+' 次。在当前目录中查询：'+resolved.status+' '+(resolved.items.join(' / ')||'无')+'（注意：探针本身未加入目录，同码命中不代表探针等同于已有物品）。'));}error();const oldFigure=$('sidResults').lastElementChild;if(oldFigure&&oldFigure.querySelector('svg'))oldFigure.replaceWith(draw());buttons();renderAnim();if(animPlayer)animPlayer.sync();}catch(e){clearProbe();error(e);buttons();}}
 $('sidApply').addEventListener('click',apply);
 $('sidStep').addEventListener('click',()=>{try{model=step(model);error();render();}catch(e){error(e);}});
 $('sidRun').addEventListener('click',()=>{try{model=run(model);error();render();}catch(e){error(e);}});
 ['sidPoints','sidLevels','sidK','sidInit'].forEach(id=>$(id).addEventListener('input',dirty));
 ['sidProbe','sidPX','sidPY'].forEach(id=>$(id).addEventListener('input',()=>{clearProbe();buttons();renderAnim();if(animPlayer)animPlayer.sync();}));
 if($('sidAnimTarget'))$('sidAnimTarget').addEventListener('change',()=>{if(animPlayer)animPlayer.stop();animStage=0;renderAnim();if(animPlayer)animPlayer.sync();});
 $('sidProbeStep').addEventListener('click',probeStep);
 $('sidProbeReset').addEventListener('click',()=>{clearProbe();buttons();renderAnim();});
 $('sidLookup').addEventListener('click',()=>{try{const raw=$('sidCode').value.trim().split('~');if(raw.length>2)throw Error('格式为0:0或0:0~0');const suffix=raw.length===2?number(raw[1],'后缀',0,99,true):null;const r=resolve(model,mapping,raw[0],suffix);const labels={'collision':'一对多碰撞：不能直接选一个物品','no-mapping':'无映射：格式合法但目录无此身份','unique':'唯一映射','invalid-code':'码长度/范围/格式无效','version-mismatch':'目录版本不一致','invalid-suffix':'消歧后缀无效'};$('sidLookupResult').textContent=labels[r.status]+' '+r.items.join(' / ');error();}catch(e){$('sidLookupResult').textContent='';error(e);}});
 $('sidCode').addEventListener('input',()=>{$('sidLookupResult').textContent='';});
 function defaults(){ $('sidPoints').value=TRAIN.map(r=>r.x.join(',')).join('\n');$('sidLevels').value='2';$('sidK').value='2';$('sidInit').value='farthest';$('sidProbe').value='holdout';$('sidPX').value='5';$('sidPY').value='2.5';$('sidCode').value='0:0';if($('sidAnimTarget'))$('sidAnimTarget').value='train0';apply();}
 $('sidReset').addEventListener('click',defaults);
 $('sidFailure').addEventListener('click',()=>{$('sidPoints').value=TRAIN.map(()=>'2,2').join('\n');$('sidK').value='3';$('sidInit').value='same';apply();});
 defaults();
 if(globalThis.Lesson&&typeof globalThis.Lesson.attachPlayer==='function'&&$('sidPlayerMount')){
  animPlayer=globalThis.Lesson.attachPlayer({
   mount:$('sidPlayerMount'),
   label:'残差量化演示播放控制',
   total:()=>animTotal(),
   current:()=>animStage,
   intervalMs:1050,
   stopOnContainer:$('sidLab'),
   reset:()=>{animStage=0;renderAnim();},
   step:()=>{
    if(!model||model.invalid)return false;
    if(!model.done){try{model=run(model);error();render();}catch(e){error(e);return false;}}
    try{animInput();}catch(e){renderAnim();return false;}
    const max=animTotal();if(animStage>=max)return false;
    animStage++;renderAnim();return animStage<max;
   },
   describe:(idx,max)=>{
    const names=animStagesFor(model&&!model.invalid?model.config.levels:2);
    if(!model||model.invalid)return '等待重新应用配置';
    if(idx<=0)return `待播放（共 ${max} 阶段 · 真实码本残差量化）`;
    return `阶段 ${idx}/${max} · ${names[Math.min(idx,max)-1]}`;
   }
  });
 }
})(typeof globalThis!=='undefined'?globalThis:this);
