(function(root){
'use strict';
const clone=x=>JSON.parse(JSON.stringify(x));
const ITEMS=[{id:'A',title:'星空入门',x:[1,0]},{id:'B',title:'城市故事',x:[0,1]},{id:'C',title:'科学小说',x:[1,1]},{id:'D',title:'短篇科普',x:[.6,.2]},{id:'E',title:'故事随笔',x:[.2,.8]},{id:'F',title:'科普合集',x:[2,.2]}];
const USERS=[{id:'U1',x:[1,0],positive:'A'},{id:'U2',x:[0,1],positive:'B'},{id:'U3',x:[.6,.4],positive:'C'}];
const NEW_ITEM={id:'N',title:'新上架科普',x:[1.2,.1]};
function initialModel(){return {user:[[1,.2],[.1,1]],item:[[1,0],[0,1]]};}
function vector(v){if(!Array.isArray(v)||v.length!==2||v.some(x=>!Number.isFinite(x)))throw Error('需要两个有限分量');return v;}
function matrix(w){if(!Array.isArray(w)||w.length!==2)throw Error('编码矩阵必须是 2×2');w.forEach(vector);return w;}
function dot(a,b){vector(a);vector(b);return a[0]*b[0]+a[1]*b[1];}
function encode(w,x){matrix(w);vector(x);return w.map(row=>dot(row,x));}
function normalize(x){vector(x);const scale=Math.max(...x.map(Math.abs));if(scale===0)return null;const scaled=x.map(v=>v/scale),n=Math.hypot(...scaled);return scaled.map(v=>v/n);}
function score(a,b,metric='dot'){if(!['dot','cosine'].includes(metric))throw Error('未知相似度');if(metric==='dot')return dot(a,b);const p=normalize(a),q=normalize(b);return p&&q?Math.max(-1,Math.min(1,dot(p,q))):null;}
function training(model,users=USERS,items=ITEMS){
 matrix(model.user);matrix(model.item);if(!users.length||!items.length)throw Error('训练用户和候选均不能为空');
 const g={user:[[0,0],[0,0]],item:[[0,0],[0,0]]},vs=items.map(i=>encode(model.item,i.x)),rows=[];let loss=0;
 users.forEach(u=>{const target=items.findIndex(i=>i.id===u.positive);if(target<0)throw Error('正例必须在训练候选中');const q=encode(model.user,u.x),scores=vs.map(v=>dot(q,v)),max=Math.max(...scores),exp=scores.map(s=>Math.exp(s-max)),z=exp.reduce((a,b)=>a+b,0),p=exp.map(v=>v/z),ell=Math.log(z)+max-scores[target],ds=p.map((v,j)=>(v-(j===target?1:0))/users.length),dq=[0,0];
  vs.forEach((v,j)=>{for(let a=0;a<2;a++){dq[a]+=ds[j]*v[a];for(let b=0;b<2;b++)g.item[a][b]+=ds[j]*q[a]*items[j].x[b];}});
  for(let a=0;a<2;a++)for(let b=0;b<2;b++)g.user[a][b]+=dq[a]*u.x[b];loss+=ell/users.length;rows.push({id:u.id,q,scores,p,target,loss:ell,ds,dq});
 });if(!Number.isFinite(loss)||Object.values(g).flat(2).some(v=>!Number.isFinite(v)))throw Error('训练数值超出有限范围');return {loss,g,rows};
}
function update(model,eta){if(!Number.isFinite(eta)||eta<=0||eta>.5)throw Error('学习率须在 (0,0.5]');const before=training(model),next=clone(model);for(const key of ['user','item'])for(let a=0;a<2;a++)for(let b=0;b<2;b++)next[key][a][b]-=eta*before.g[key][a][b];return {model:next,before,after:training(next)};}
const dist2=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2;
function clusters(vectors,count=3){
 if(!vectors.length)return {centroids:[],assignments:[]};if(!Number.isInteger(count)||count<1)throw Error('分区数须为正整数');count=Math.min(count,vectors.length);
 const cs=[vectors[0].slice()];while(cs.length<count){let best=-1,k=-1;vectors.forEach((v,i)=>{const d=Math.min(...cs.map(c=>dist2(v,c)));if(d>best){best=d;k=i;}});cs.push(vectors[k].slice());}
 let assignments=[];
 const assign=()=>vectors.map(v=>{let k=0;cs.forEach((c,j)=>{if(dist2(v,c)<dist2(v,cs[k]))k=j;});return k;});
 for(let step=0;step<12;step++){const next=assign();const stable=assignments.length&&next.every((a,i)=>a===assignments[i]);assignments=next;cs.forEach((c,j)=>{const members=vectors.filter((_,i)=>assignments[i]===j);if(members.length)cs[j]=[0,1].map(d=>members.reduce((sum,v)=>sum+v[d],0)/members.length);});if(stable)break;}
 assignments=assign();
 return {centroids:cs,assignments};
}
function buildIndex(model,items,metric,modelVersion=0,catalogVersion=0){if(!['dot','cosine'].includes(metric))throw Error('未知相似度');const ids=items.map(i=>i.id);if(new Set(ids).size!==ids.length)throw Error('物品 ID 重复');const omitted=[],rows=[];items.forEach(i=>{const raw=encode(model.item,i.x),v=metric==='cosine'?normalize(raw):raw;if(v)rows.push({id:i.id,title:i.title,v});else omitted.push(i.id);});const c=clusters(rows.map(r=>r.v));rows.forEach((r,i)=>r.cell=c.assignments[i]);return {rows,omitted,centroids:c.centroids,metric,modelVersion,catalogVersion};}
function rank(rows,q,metric,k){return rows.map(r=>({...r,score:score(q,r.v,metric)})).filter(r=>r.score!==null).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,k);}
function search(index,query,k,nprobe,seen=[],versions){
 if(!Number.isInteger(k)||k<1||k>7||!Number.isInteger(nprobe)||nprobe<1||nprobe>3)throw Error('K 须为 1–7 整数；探测分区数须为 1–3 整数');
 if(versions&&(index.modelVersion!==versions.model||index.catalogVersion!==versions.catalog))throw Error('索引已过期，请重建后检索');
 let q=vector(query);if(index.metric==='cosine'){q=normalize(q);if(!q)throw Error('零查询向量没有余弦方向');}
 const cells=index.centroids.map((c,i)=>({id:i,d:dist2(q,c)})).sort((a,b)=>a.d-b.d||a.id-b.id),visited=cells.slice(0,nprobe).map(c=>c.id),eligible=index.rows.filter(r=>!seen.includes(r.id)),scanned=eligible.filter(r=>visited.includes(r.cell)),exact=rank(eligible,q,index.metric,k),approx=rank(scanned,q,index.metric,k),overlap=exact.filter(r=>approx.some(a=>a.id===r.id)).length;
 return {q,cells,visited,eligible,scanned,exact,approx,overlap,recall:exact.length?overlap/exact.length:null,coarseCost:index.centroids.length,vectorCost:scanned.length,exactCost:eligible.length};
}
function makeState(){return {model:initialModel(),modelVersion:0,catalogVersion:0,items:clone(ITEMS),index:null,steps:0,lastUpdate:null,result:null,stage:0};}
function trainState(s,eta,count=1){if(!Number.isInteger(count)||count<1||count>8)throw Error('一次执行 1–8 步');let m=s.model,last;for(let i=0;i<count;i++){last=update(m,eta);m=last.model;}s.model=m;s.modelVersion+=count;s.steps+=count;s.lastUpdate=last;s.result=null;s.stage=0;return s;}
function addItem(s){if(s.items.some(i=>i.id==='N'))return false;s.items.push(clone(NEW_ITEM));s.catalogVersion++;s.result=null;s.stage=0;return true;}
const api={ITEMS,USERS,NEW_ITEM,initialModel,encode,dot,normalize,score,training,update,clusters,buildIndex,search,makeState,trainState,addItem};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.TwoTowerRetrieval=api;if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),el=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x;},fmt=x=>x===null?'未定义':Number(x.toFixed(6)).toString(),vec=v=>'['+v.map(fmt).join(', ')+']';let state=makeState(),player=null;
function pulseEl(node){if(!node||!node.classList)return;node.classList.remove('anim-pulse');void node.offsetWidth;node.classList.add('anim-pulse');}
function updatePills(){const strip=$('ttStageStrip');if(!strip||typeof strip.querySelectorAll!=='function')return;strip.querySelectorAll('[data-tt-pill]').forEach(pill=>{const n=Number(pill.dataset.ttPill);if(pill.classList){pill.classList.toggle('active',state.stage>0&&n===state.stage);pill.classList.toggle('done',state.stage>0&&n<state.stage);}});}
function table(id,headers,rows){const t=el('table');t.className='matrix-table';const head=el('tr');headers.forEach(h=>head.append(el('th',h)));const th=el('thead');th.append(head);t.append(th);const b=el('tbody');rows.forEach(r=>{const tr=el('tr');r.forEach(c=>tr.append(el('td',c)));b.append(tr);});t.append(b);$(id).replaceChildren(t);}
function num(id,lo,hi,integer=false){const raw=$(id).value.trim(),v=Number(raw);if(!raw||!Number.isFinite(v)||v<lo||v>hi||integer&&!Number.isInteger(v))throw Error($(id).dataset.label+'须为 '+lo+'–'+hi+(integer?' 的整数':' 的有限数'));return v;}
function cfg(){return {metric:$('ttMetric').value,k:num('ttK',1,7,true),nprobe:num('ttProbe',1,3,true),user:USERS.find(u=>u.id===$('ttUser').value),seen:$('ttSeen').checked};}
function stale(){return state.index&&(state.index.modelVersion!==state.modelVersion||state.index.catalogVersion!==state.catalogVersion||state.index.metric!==$('ttMetric').value);}
function clear(){state.result=null;state.stage=0;$('ttError').textContent='';render(false);}
function safe(f){try{$('ttError').textContent='';f();return true;}catch(e){state.result=null;state.stage=0;render(false);$('ttError').textContent=e.message;return false;}}
function projection(points, centerX, centerY, width, height) {
  const xs = points.map(point => point[0]);
  const ys = points.map(point => point[1]);
  const left = Math.min(0,...xs), right = Math.max(0,...xs);
  const bottom = Math.min(0,...ys), top = Math.max(0,...ys);
  const scale = Math.min(width / (right-left+0.2), height / (top-bottom+0.2));
  return {
    X: x => centerX + (x-(left+right)/2)*scale,
    Y: y => centerY - (y-(bottom+top)/2)*scale
  };
}
function graph(result){const box=$('ttPlot');box.replaceChildren();const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 640 370');svg.setAttribute('role','img');svg.setAttribute('aria-label','当前索引二维向量；实心为本次扫描物品，空心为未扫描；菱形是查询');const points=state.index.rows.map(r=>r.v).concat([result.q],state.index.centroids);
 const {X,Y}=projection(points,320,178,490,235);
 const add=(tag,attrs,text)=>{const x=document.createElementNS(svg.namespaceURI,tag);for(const [k,v]of Object.entries(attrs))x.setAttribute(k,v);if(text)x.textContent=text;svg.append(x);};
 add('line',{x1:X(0),x2:X(0),y1:35,y2:325,stroke:'#b7c6dc'});add('line',{x1:45,x2:600,y1:Y(0),y2:Y(0),stroke:'#b7c6dc'});add('text',{x:490,y:355,fill:'#65788c'},'embedding 第 1 维');add('text',{x:10,y:18,fill:'#65788c'},'第 2 维（自适应坐标）');
 const colors=['#3866d9','#188778','#ab6a22'];state.index.centroids.forEach((c,j)=>{add('rect',{x:X(c[0])-6,y:Y(c[1])-6,width:12,height:12,fill:'none',stroke:colors[j],'stroke-dasharray':result.visited.includes(j)?'':'2 2'});add('text',{x:X(c[0])-34,y:Y(c[1])+19,fill:colors[j]},'区'+(j+1));});
 state.index.rows.forEach(r=>{const scanned=result.scanned.some(x=>x.id===r.id);add('circle',{cx:X(r.v[0]),cy:Y(r.v[1]),r:7,fill:scanned?colors[r.cell]:'#fff',stroke:colors[r.cell],'stroke-width':2,opacity:result.eligible.some(x=>x.id===r.id)?1:.35});add('text',{x:X(r.v[0])+10,y:Y(r.v[1])-8,fill:'#23364b'},r.id);});const q=result.q;add('path',{d:'M '+X(q[0])+' '+(Y(q[1])-10)+' l 10 10 l -10 10 l -10 -10 Z',fill:'#23364b'});add('text',{x:X(q[0])-44,y:Y(q[1])+27,fill:'#23364b'},'查询');box.append(svg);
}
function renderLiveVisual(c,animate){
  const panel=$('ttLiveVisual'),box=$('ttLivePlot'),cap=$('ttLiveCaption');
  if(!panel||!box)return;
  if(state.stage<1){panel.hidden=true;box.replaceChildren();if(cap)cap.textContent='';return;}
  panel.hidden=false;
  const rawQ=encode(state.model.user,c.user.x),qVec=c.metric==='cosine'?normalize(rawQ):rawQ;
  const seenList=c.seen?[c.user.positive]:[];
  const rows=state.stage>=2&&state.index?state.index.rows:state.items.map(i=>{const raw=encode(state.model.item,i.x),v=c.metric==='cosine'?normalize(raw):raw;return v?{id:i.id,title:i.title,v,cell:0}:null;}).filter(Boolean);
  const centroids=state.stage>=2&&state.index?state.index.centroids:[];
  const eligible=rows.filter(r=>!seenList.includes(r.id));
  const exactTop=qVec?rank(eligible,qVec,c.metric,c.k):[];
  const res=state.stage>=3&&state.result?state.result:null;
  const pts=rows.map(r=>r.v).concat(qVec?[qVec]:[],centroids,[[0,0]]);
  const {X,Y}=projection(pts,207,162,300,194);
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 640 315');svg.setAttribute('role','img');svg.setAttribute('aria-label','双塔检索四阶段同步向量空间图');
  const add=(tag,attrs,text)=>{const x=document.createElementNS(svg.namespaceURI,tag);for(const [k,v]of Object.entries(attrs))x.setAttribute(k,String(v));if(text!==undefined)x.textContent=text;svg.append(x);};
  const titles=['','① 双塔编码：用户查询 q 与物品向量 vᵢ','② 精确近邻：全量计算全部合格物品，标出精确 Top-'+c.k,'③ 分区探测：按中心距离仅探测前 '+c.nprobe+' 个分区','④ 近似 vs 精确对照：区分命中、替补与漏召回'];
  add('rect',{x:12,y:8,width:616,height:26,rx:6,fill:'#edf3ff',stroke:'#c7d8f5'});
  add('text',{x:22,y:25,'font-size':12,'font-weight':700,fill:'#234ba4'},titles[state.stage]||'');
  add('line',{x1:X(0),x2:X(0),y1:44,y2:282,stroke:'#cfd9e8'});add('line',{x1:48,x2:381,y1:Y(0),y2:Y(0),stroke:'#cfd9e8'});
  const colors=['#3866d9','#188778','#ab6a22'];
  if(state.stage===1&&qVec){
    add('line',{x1:X(0),y1:Y(0),x2:X(qVec[0]),y2:Y(qVec[1]),stroke:'#23364b','stroke-width':2,'stroke-dasharray':'4 3'});
    rows.forEach(r=>add('line',{x1:X(0),y1:Y(0),x2:X(r.v[0]),y2:Y(r.v[1]),stroke:'#9bb4de','stroke-width':1.4,opacity:.7}));
  }
  if(state.stage===2&&qVec){
    eligible.forEach(r=>{const isExact=exactTop.some(e=>e.id===r.id);add('line',{x1:X(qVec[0]),y1:Y(qVec[1]),x2:X(r.v[0]),y2:Y(r.v[1]),stroke:isExact?'#188778':'#cbd7e8','stroke-width':isExact?2.2:1.1,'stroke-dasharray':isExact?'':'3 3'});});
  }
  if(state.stage>=2&&centroids.length){
    centroids.forEach((ctr,j)=>{
      const visited=res?res.visited.includes(j):true;
      if(state.stage===3&&qVec){
        add('line',{x1:X(qVec[0]),y1:Y(qVec[1]),x2:X(ctr[0]),y2:Y(ctr[1]),
          stroke:colors[j],'stroke-width':visited?2.5:1,'stroke-dasharray':visited?'':'3 3'});
      }
      add('rect',{x:X(ctr[0])-6,y:Y(ctr[1])-6,width:12,height:12,fill:visited&&state.stage>=3?colors[j]:'none',stroke:colors[j],'stroke-width':1.8,'stroke-dasharray':visited||state.stage===2?'':'2 2'});
      add('text',{x:X(ctr[0])-24,y:Y(ctr[1])-16,'font-size':11,fill:colors[j],'font-weight':visited&&state.stage>=3?700:500},'区'+(j+1));
    });
  }
  if(state.stage===4&&res&&qVec){
    res.exact.forEach(r=>{
      const hit=res.approx.some(a=>a.id===r.id);
      add('line',{x1:X(qVec[0]),y1:Y(qVec[1]),x2:X(r.v[0]),y2:Y(r.v[1]),stroke:hit?'#188778':'#c93b32','stroke-width':2.4,'stroke-dasharray':hit?'':'5 3'});
    });
  }
  rows.forEach((r,index)=>{
    const isElig=eligible.some(e=>e.id===r.id),isExact=exactTop.some(e=>e.id===r.id);
    const isScanned=res?res.scanned.some(s=>s.id===r.id):false;
    const isApprox=res?res.approx.some(a=>a.id===r.id):false;
    const isMissed=state.stage===4&&isExact&&!isApprox,isHit=state.stage===4&&isExact&&isApprox,isSub=state.stage===4&&isApprox&&!isExact;
    const baseColor=state.stage>=2?colors[r.cell]:'#3866d9';
    let fill='#ffffff',stroke=baseColor,rad=7,badge='';
    if(state.stage===1){fill='#dce8ff';}
    else if(state.stage===2){fill=isExact?'#188778':'#ffffff';stroke=isExact?'#145b4f':baseColor;if(isExact){rad=8.5;badge='精确#'+(exactTop.findIndex(e=>e.id===r.id)+1);}}
    else if(state.stage===3){fill=isScanned?baseColor:'#ffffff';if(isApprox)badge='近似#'+(res.approx.findIndex(a=>a.id===r.id)+1);}
    else if(state.stage===4){
      if(isHit){fill='#188778';stroke='#145b4f';rad=8.5;badge='✓命中';}
      else if(isMissed){fill='#fdecec';stroke='#c93b32';rad=9;badge='✗漏召回';}
      else if(isSub){fill='#fff3e6';stroke='#b96532';rad=8;badge='替补';}
      else{fill=isScanned?'#dbe5f5':'#ffffff';}
    }
    if(isMissed||isHit||(state.stage===2&&isExact)){
      add('circle',{cx:X(r.v[0]),cy:Y(r.v[1]),r:rad+4,fill:'none',stroke:isMissed?'#c93b32':'#188778','stroke-width':1.8,'stroke-dasharray':isMissed?'4 2':''});
    }
    add('circle',{cx:X(r.v[0]),cy:Y(r.v[1]),r:rad,fill,stroke,'stroke-width':2,opacity:isElig?1:.35});
    add('text',{x:X(r.v[0])+11,y:Y(r.v[1])-6,'font-size':12,'font-weight':isMissed||isHit||isExact?700:500,fill:isMissed?'#a3312a':'#23364b'},r.id);
    if(state.stage!==3){
      const showScore = state.stage!==1 && isElig && (state.stage===2 || isScanned || isMissed);
      const value = showScore ? fmt(dot(qVec,r.v)) : state.stage===1 ? vec(r.v) : isElig ? '未扫描' : '已过滤';
      add('text',{x:402,y:92+index*27,'font-size':12,fill:isMissed?'#a3312a':'#23364b'},
        r.id+'   '+value+'   '+badge);
    }
  });
  const metric=c.metric==='cosine'?'余弦':'点积';
  const heading=['','物品向量',metric+' · 全量','到中心的平方距离',metric+' · 扫描与漏召回'][state.stage];
  add('text',{x:402,y:62,'font-size':13,'font-weight':700,fill:'#234ba4'},heading+' · 模型 v'+state.modelVersion);
  if(state.stage===3){
    res.cells.forEach((cell,i)=>add('text',{x:402,y:99+32*i,'font-size':13,fill:colors[cell.id]},
      `区 ${cell.id+1}   ${fmt(cell.d)}   ${res.visited.includes(cell.id)?'已探测':'跳过'}`));
  }
  if(qVec){
    add('path',{d:'M '+X(qVec[0])+' '+(Y(qVec[1])-10)+' l 10 10 l -10 10 l -10 -10 Z',fill:'#23364b'});
    add('text',{x:X(qVec[0])-53,y:Y(qVec[1])+29,'font-size':12,'font-weight':700,fill:'#23364b'},'查询 '+c.user.id);
  }
  add('text',{x:54,y:304,'font-size':11,fill:'#65788c'},'菱形 = 查询 q · 实心 = 扫描/命中 · 红虚圈 = 漏召回的精确近邻 · 淡色 = 已看过滤');
  box.replaceChildren(svg);
  if(cap){
    if(state.stage===1)cap.textContent='① 双塔分别编码：查询 '+c.user.id+' → q='+vec(qVec||rawQ)+'；共编码 '+rows.length+' 个物品向量。';
    else if(state.stage===2)cap.textContent='② 精确全量基准（'+eligible.length+' 个合格候选）：精确 Top-'+c.k+' = '+(exactTop.map(x=>x.id+'('+fmt(x.score)+')').join(' → ')||'空')+'；同时聚类成 '+centroids.length+' 个分区。';
    else if(state.stage===3&&res)cap.textContent='③ 仅探测分区 '+res.visited.map(i=>i+1).join(', ')+'（跳过其余分区）：实际评分 '+res.vectorCost+'/'+res.exactCost+' 个物品，得到近似 Top-'+c.k+' = '+(res.approx.map(x=>x.id).join(' → ')||'空')+'。';
    else if(state.stage===4&&res){
      const hits=res.exact.filter(e=>res.approx.some(a=>a.id===e.id)).map(e=>e.id);
      const missed=res.exact.filter(e=>!res.approx.some(a=>a.id===e.id)).map(e=>e.id);
      cap.textContent='④ 对比结果：命中 ['+(hits.join(', ')||'无')+']；漏召回精确近邻 ['+(missed.join(', ')||'无')+']；ANN 一致率 = '+res.overlap+'/'+res.exact.length+' = '+fmt(res.recall)+'。'+res.exact.filter(e=>missed.includes(e.id)).map(e=>e.id+' 本可得 '+fmt(e.score)).join('，');
    }
  }
  if(animate)pulseEl(panel);
}
function render(animate=false){const data=training(state.model),old=training(initialModel());$('ttVersion').textContent='模型 v'+state.modelVersion+' · 目录 v'+state.catalogVersion+' · 已更新 '+state.steps+' 步 · '+(!state.index?'索引未建立':stale()?'索引已过期，禁止混用':'索引与当前模型、目录、相似度一致');$('ttAdd').disabled=state.items.some(i=>i.id==='N');$('ttTrainSummary').textContent='固定训练集：3 个用户 × 6 个候选，平均 Softmax CE。初始 '+fmt(old.loss)+' → 当前 '+fmt(data.loss)+'；新书 N 不加入训练集，且训练损失下降不代表留出效果提升。';table('ttWeights',['参数','初始','当前','当前梯度'],['user','item'].flatMap(key=>[0,1].flatMap(a=>[0,1].map(b=>[key+'['+a+','+b+']',fmt(initialModel()[key][a][b]),fmt(state.model[key][a][b]),fmt(data.g[key][a][b])]))));
 $('ttUpdate').textContent=state.lastUpdate?'最近一次同时更新：Wu[0,0] = '+fmt(state.lastUpdate.model.user[0][0]+Number($('ttEta').value||0)*state.lastUpdate.before.g.user[0][0])+' − η×('+fmt(state.lastUpdate.before.g.user[0][0])+') → '+fmt(state.model.user[0][0])+'。该步前损失 '+fmt(state.lastUpdate.before.loss)+'，该步后 '+fmt(state.lastUpdate.after.loss)+'。':'先展开当前参数与梯度，再用“训练一步”核对两个塔都在变化。';
 $('ttStage').textContent=state.stage+'/4 · '+['准备编码','编码两个塔','建立索引快照与精确基准','探测分区并评分','对照全量精确结果'][state.stage];$('ttNext').disabled=state.stage===4;
 const panels=['ttEncodingPanel','ttIndexPanel','ttSearchPanel','ttComparePanel'];
 panels.forEach((id,i)=>$(id).hidden=state.stage<i+1);
 let curCfg=null;
 if(state.stage>=1){curCfg=cfg();const q=encode(state.model.user,curCfg.user.x);$('ttQuery').textContent=curCfg.user.id+' 特征 '+vec(curCfg.user.x)+'，q=Wu x='+vec(q)+'。当前物品数 '+state.items.length+'。';table('ttEmbeddings',['物品','输入特征 xᵢ','vᵢ=Wi xᵢ'],state.items.map(i=>[i.id+' '+i.title,vec(i.x),vec(encode(state.model.item,i.x))]));}
 if(state.stage>=2){table('ttCells',['分区','中心（L2 路由）','到查询的平方距离','成员'],state.index.centroids.map((c,j)=>[j+1,vec(c),fmt(dist2(curCfg.metric==='cosine'?normalize(encode(state.model.user,curCfg.user.x)):encode(state.model.user,curCfg.user.x),c)),state.index.rows.filter(r=>r.cell===j).map(r=>r.id).join(', ')||'空']));$('ttIndexNote').textContent='当前索引：模型 v'+state.index.modelVersion+'，目录 v'+state.index.catalogVersion+'，相似度 '+state.index.metric+'。'+(state.index.omitted.length?'零向量余弦未定义，未入库：'+state.index.omitted.join(', '):'所有物品均可入库。');}
 if(state.stage>=3&&state.result){const r=state.result;graph(r);$('ttSearchNote').textContent='探测分区 '+r.visited.map(i=>i+1).join(', ')+'；合格候选 '+r.eligible.length+' 个，实际物品评分 '+r.vectorCost+' 次，另有 '+r.coarseCost+' 次中心距离计算。空心物品未扫描，淡色物品被 seen 过滤。';table('ttScores',['物品','分区','是否扫描','相似度'],r.eligible.map(row=>[row.id,row.cell+1,r.scanned.some(s=>s.id===row.id)?'是':'否',fmt(score(r.q,row.v,state.index.metric))]));$('ttApprox').textContent='近似 Top-'+$('ttK').value+'：'+(r.approx.map(x=>x.id+' ('+fmt(x.score)+')').join(' → ')||'空列表');}
 if(state.stage>=4&&state.result){const r=state.result;$('ttExact').textContent='精确 Top-'+$('ttK').value+'：'+(r.exact.map(x=>x.id+' ('+fmt(x.score)+')').join(' → ')||'空列表');$('ttRecall').textContent='ANN 一致率 = '+r.overlap+' / '+r.exact.length+' = '+fmt(r.recall)+'。精确对照扫描 '+r.exactCost+' 个合格物品；此处为对照额外做了全量计算。';$('ttBoundary').textContent='此分母是同一版本、同一候选池、同一相似度的精确 Top-K 长度，候选少于 K 时取实际长度；空候选时未定义。它衡量搜索近似损失，不是 C.02 对真实正反馈的 Recall。';}
 if(curCfg)renderLiveVisual(curCfg,animate);else if($('ttLiveVisual')){$('ttLiveVisual').hidden=true;if($('ttLivePlot'))$('ttLivePlot').replaceChildren();}
 updatePills();
 if(animate&&state.stage>=1)pulseEl($(panels[state.stage-1]));
 if(player)player.sync();
}
function next(animate=false){const c=cfg();if(state.stage===0)state.stage=1;else if(state.stage===1){state.index=buildIndex(state.model,state.items,c.metric,state.modelVersion,state.catalogVersion);state.stage=2;}else if(state.stage===2){if(stale())throw Error('索引已过期，请重建后检索');state.result=search(state.index,encode(state.model.user,c.user.x),c.k,c.nprobe,c.seen?[c.user.positive]:[],{model:state.modelVersion,catalog:state.catalogVersion});state.stage=3;}else state.stage=4;render(animate);}
$('ttNext').addEventListener('click',()=>{if(player)player.stop();safe(()=>next(true));});$('ttCompare').addEventListener('click',()=>{if(player)player.stop();safe(()=>{cfg();state.stage=0;for(let i=0;i<4;i++)next(i===3);});});$('ttBuild').addEventListener('click',()=>{if(player)player.stop();safe(()=>{const c=cfg();state.index=buildIndex(state.model,state.items,c.metric,state.modelVersion,state.catalogVersion);state.stage=2;state.result=null;render(true);});});$('ttSearch').addEventListener('click',()=>{if(player)player.stop();safe(()=>{const c=cfg();if(!state.index)throw Error('请先建立索引');if(stale())throw Error('索引已过期，请重建后检索');state.result=search(state.index,encode(state.model.user,c.user.x),c.k,c.nprobe,c.seen?[c.user.positive]:[],{model:state.modelVersion,catalog:state.catalogVersion});state.stage=4;render(true);});});
for(const [id,n]of [['ttTrain',1],['ttTrain8',8]])$(id).addEventListener('click',()=>{if(player)player.stop();safe(()=>{const eta=num('ttEta',.001,.5);trainState(state,eta,n);render(false);});});$('ttAdd').addEventListener('click',()=>{if(player)player.stop();addItem(state);clear();});$('ttReset').addEventListener('click',()=>{if(player)player.stop();state=makeState();for(const [id,v]of Object.entries({ttUser:'U1',ttMetric:'dot',ttK:'2',ttProbe:'1',ttEta:'0.1'}))$(id).value=v;$('ttSeen').checked=true;clear();});
for(const id of ['ttUser','ttMetric','ttSeen'])$(id).addEventListener('change',()=>{if(player)player.stop();clear();});for(const id of ['ttK','ttProbe'])$(id).addEventListener('input',()=>{if(player)player.stop();clear();});$('ttEta').addEventListener('input',()=>{$('ttError').textContent='';state.lastUpdate=null;render(false);});
const ttToolbar=$('ttNext')&&$('ttNext').parentNode,ttLab=ttToolbar&&ttToolbar.parentNode;
if(globalThis.Lesson&&typeof globalThis.Lesson.attachPlayer==='function'&&ttToolbar){
  player=globalThis.Lesson.attachPlayer({
    mount:ttToolbar,
    insert:'after',
    label:'双塔召回与近邻检索四阶段自动演示',
    total:4,
    current:()=>state.stage,
    step:()=>{
      if(state.stage>=4)return false;
      const ok=safe(()=>next(true));
      return ok&&state.stage<4;
    },
    reset:()=>{
      clear();
    },
    describe:(idx,max)=>{
      const notes=[
        '准备就绪 · 点击播放演示 编码 → 精确近邻 → 分区探测 → 漏召回对照',
        '① 双塔编码：分别生成用户向量 q 与全部物品向量 vᵢ',
        '② 精确近邻：全量打分标出精确 Top-K，并建立分区中心',
        '③ 分区聚类与部分探测：仅扫描最近 nprobe 个分区内的候选',
        '④ 对比近似召回与漏召回的精确近邻，核对 ANN 一致率'
      ];
      return idx+' / '+max+' · '+(notes[idx]||'');
    },
    intervalMs:1200,
    stopOnContainer:ttLab
  });
}
render(false);
})(typeof globalThis!=='undefined'?globalThis:window);
