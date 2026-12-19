(function (root) {
'use strict';
// 原创二维查表实验；训练、留出及初始坐标均独立于其他章节。
const ITEMS = Object.freeze([
  ['A','山路徒步','户外','夜行组'],['B','雨天装备','户外','居家组'],
  ['C','咖啡手冲','咖啡','夜行组'],['D','豆子烘焙','咖啡','居家组'],
  ['E','星空观测','天文','夜行组'],['F','星图入门','天文','居家组'],
  ['G','夜景摄影','摄影','夜行组'],['H','相机保养','摄影','居家组']
].map((r,i)=>Object.freeze({id:r[0],name:r[1],topic:r[2],group:r[3],index:i})));
const INITIAL = Object.freeze([[.9,.2],[1,.1],[-.3,.9],[-.2,1],[-1,-.1],[-.9,-.2],[.1,-1],[.2,-.9]].map(Object.freeze));
const TRAIN = Object.freeze([[0,2,1],[2,4,3],[4,6,5],[6,0,7],[1,3,0],[3,5,2],[5,7,4],[7,1,6]].map(Object.freeze));
const HOLDOUT = Object.freeze([[0,4,3],[4,0,7],[2,6,5],[6,2,1],[1,5,4],[5,1,0],[3,7,6],[7,3,2]].map(Object.freeze));
const DEFAULTS = Object.freeze({eta:.6,tau:.5,lambda:.02,fault:'none'});
const clone = x=>JSON.parse(JSON.stringify(x));
function number(raw,name,min,max,integer=false) {
  if(typeof raw!=='string'&&typeof raw!=='number')throw Error(name+'须为有限十进制数');
  const s=String(raw).trim();
  if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s))throw Error(name+'不能为空，须为有限十进制数');
  const n=Number(s);
  if(!Number.isFinite(n)||n<min||n>max||integer&&!Number.isInteger(n)||n===0&&/[1-9]/.test(s.split(/e/i)[0]))throw Error(name+'范围为'+min+'至'+max+(integer?'的整数':'')+'；拒绝溢出或下溢为0');
  return n===0?0:n;
}
function config(raw={}) {
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!Object.hasOwn(DEFAULTS,k)))throw Error('训练配置字段无效');
  const c={...DEFAULTS,...raw};
  c.eta=number(c.eta,'学习率η',.001,2);c.tau=number(c.tau,'温度τ',.1,2);c.lambda=number(c.lambda,'正则λ',0,1);
  if(!['none','swapped'].includes(c.fault))throw Error('正负样本设置无效');return c;
}
function model(raw,limit=100) {
  if(!Array.isArray(raw)||raw.length!==8||raw.some(r=>!Array.isArray(r)||r.length!==2))throw Error('Embedding表须为8行×2列');
  return raw.map((r,i)=>r.map((v,j)=>number(v,ITEMS[i].id+'的第'+(j+1)+'坐标',-limit,limit)));
}
function starting(raw) {
  const m=model(raw,20);if(m.flat().some(v=>v!==0&&Math.abs(v)<1e-100))throw Error('非零起始坐标绝对值须≥1e−100');return m;
}
function vector(v) {if(!Array.isArray(v)||v.length!==2||v.some(n=>typeof n!=='number'||!Number.isFinite(n)||Math.abs(n)>100))throw Error('需要两个绝对值≤100的有限坐标');return v;}
function dot(a,b) {vector(a);vector(b);return a[0]*b[0]+a[1]*b[1];}
function cosine(a,b) {vector(a);vector(b);const x=Math.hypot(...a),y=Math.hypot(...b);return x===0||y===0?null:Math.max(-1,Math.min(1,(a[0]/x)*(b[0]/y)+(a[1]/x)*(b[1]/y)));}
function distance(a,b) {vector(a);vector(b);return Math.hypot(a[0]-b[0],a[1]-b[1]);}
function softplus(x) {return Math.max(0,x)+Math.log1p(Math.exp(-Math.abs(x)));}
function sigmoid(x) {return x>=0?1/(1+Math.exp(-x)):Math.exp(x)/(1+Math.exp(x));}
function triples(raw) {
  if(!Array.isArray(raw)||!raw.length||raw.length>32||raw.some(t=>!Array.isArray(t)||t.length!==3||new Set(t).size!==3||t.some(i=>!Number.isInteger(i)||i<0||i>=8)))throw Error('每个三元组须含三个不同的有效索引，数量1–32');return raw;
}
function trainingRows(c) {return c.fault==='swapped'?TRAIN.map(([a,p,n])=>[a,n,p]):TRAIN;}
function pair(m,t,tau) {
  const [a,p,n]=t,positive=dot(m[a],m[p]),negative=dot(m[a],m[n]),gap=positive-negative,z=-gap/tau;
  return {triple:[...t],positive,negative,gap,z,probability:sigmoid(-z),loss:softplus(z),q:sigmoid(z)/tau};
}
function report(raw,rows=TRAIN,tau=.5) {
  const m=model(raw),ts=triples(rows);tau=number(tau,'温度τ',.1,2);const pairs=ts.map(t=>pair(m,t,tau));
  return {pairs,mean:pairs.reduce((s,r)=>s+r.loss,0)/ts.length,wins:pairs.filter(r=>r.gap>0).length,ties:pairs.filter(r=>r.gap===0).length,total:ts.length,meanGap:pairs.reduce((s,r)=>s+r.gap,0)/ts.length};
}
// 独立数值前向：不读取解析梯度或梯度缓冲。
function objective(raw,rawConfig={},rows) {
  const m=model(raw),c=config(rawConfig),ts=triples(rows||trainingRows(c));let sum=0;
  for(const [a,p,n] of ts){const sp=m[a][0]*m[p][0]+m[a][1]*m[p][1],sn=m[a][0]*m[n][0]+m[a][1]*m[n][1],z=(sn-sp)/c.tau;sum+=Math.max(0,z)+Math.log1p(Math.exp(-Math.abs(z)));}
  const data=sum/ts.length,regularization=c.lambda*m.flat().reduce((s,x)=>s+x*x,0)/(2*16);
  return {data,regularization,loss:data+regularization};
}
function gradients(raw,rawConfig={},rows) {
  const m=model(raw),c=config(rawConfig),ts=triples(rows||trainingRows(c)),g=m.map(r=>r.map(()=>0)),pairs=[];
  for(const t of ts){const r=pair(m,t,c.tau),[a,p,n]=t,w=r.q/ts.length;pairs.push(r);
    for(let j=0;j<2;j++){g[a][j]+=w*(m[n][j]-m[p][j]);g[p][j]-=w*m[a][j];g[n][j]+=w*m[a][j];}}
  for(let i=0;i<8;i++)for(let j=0;j<2;j++)g[i][j]+=c.lambda*m[i][j]/16;
  return {gradient:g,pairs,...objective(m,c,ts)};
}
function finiteDifference(raw,rawConfig={},h=1e-5,rows) {
  const m=model(raw),c=config(rawConfig);h=number(h,'差分间隔h',1e-8,.001);return m.map((r,i)=>r.map((_,j)=>{const hi=clone(m),lo=clone(m);hi[i][j]+=h;lo[i][j]-=h;return(objective(hi,c,rows).loss-objective(lo,c,rows).loss)/(2*h);}));
}
function neighbors(raw,index=0,metric='dot') {
  const m=model(raw);index=number(index,'锚点索引',0,7,true);if(!['dot','cosine'].includes(metric))throw Error('相似度须为点积或余弦');
  return ITEMS.filter(r=>r.index!==index).map(r=>({...r,score:metric==='dot'?dot(m[index],m[r.index]):cosine(m[index],m[r.index])})).sort((a,b)=>a.score===null?b.score===null?a.index-b.index:1:b.score===null?-1:b.score-a.score||a.index-b.index);
}
function measures(m,c) {return {objective:objective(m,c),train:report(m,TRAIN,c.tau),holdout:report(m,HOLDOUT,c.tau)};}
function initialize(raw=INITIAL,rawConfig={}) {
  const m=starting(raw),c=config(rawConfig);return {model:m,initial:clone(m),config:c,steps:0,history:[{step:0,...measures(m,c)}],last:null,failure:''};
}
function advance(state,count=1) {
  count=number(count,'更新步数',1,100,true);if(state.steps+count>1000)throw Error('总预算1000步；本次请求整体拒绝，参数未变');
  for(let k=0;k<count;k++) {
    const before=clone(state.model),r=gradients(before,state.config),candidate=before.map((row,i)=>row.map((v,j)=>v-state.config.eta*r.gradient[i][j]));
    try {model(candidate);const check=measures(candidate,state.config);if(!Number.isFinite(check.objective.loss))throw Error('目标非有限');state.model=candidate;state.steps++;state.last={before,gradient:r.gradient,after:clone(candidate),pairs:r.pairs,lossBefore:r.loss,lossAfter:check.objective.loss};state.history.push({step:state.steps,...check});state.failure='';}
    catch(e){state.failure='拒绝候选更新：'+e.message+'；保留最后完整模型';break;}
  }
  return state;
}
function createExperiment() {
  let state=initialize(),ready=true;
  return {snapshot:()=>({ready,...clone(state)}),invalidate:()=>{ready=false;},apply:(m,c)=>{ready=false;const next=initialize(m,c);state=next;ready=true;return clone(state);},restore:()=>{ready=true;return clone(state);},step:(n=1)=>{if(!ready)throw Error('草稿未应用，禁止训练');return clone(advance(state,n));},check:()=>{if(!ready)throw Error('草稿未应用，禁止核对旧参数');return {analytic:gradients(state.model,state.config).gradient,finite:finiteDifference(state.model,state.config)};}};
}
function rotationCheck(raw,rawConfig={}) {
  const m=model(raw),rotated=m.map(([x,y])=>[-y,x]),c=config(rawConfig);return {before:objective(m,c).loss,after:objective(rotated,c).loss,maxDotError:Math.max(...m.flatMap((v,i)=>m.map((w,j)=>Math.abs(dot(v,w)-dot(rotated[i],rotated[j]))))),rotated};
}
function scaleExample() {
  const a=[1,0],b=[.8,.6],c=[2,3],rows=[['近方向B',b],['长向量C',c]].map(([name,v])=>({name,vector:v,dot:dot(a,v),cosine:cosine(a,v),distance:distance(a,v)}));
  const p=[1,0],n=[0,1],before=softplus(dot(a,n)-dot(a,p)),after=softplus(dot(a.map(x=>2*x),n.map(x=>2*x))-dot(a.map(x=>2*x),p.map(x=>2*x)));
  return {anchor:a,rows,before,after};
}
const api={ITEMS,INITIAL,TRAIN,HOLDOUT,DEFAULTS,number,config,model,starting,dot,cosine,distance,softplus,report,objective,gradients,finiteDifference,neighbors,initialize,advance,createExperiment,rotationCheck,scaleExample};
root.EmbeddingLab=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;if(typeof document==='undefined')return;
const $=id=>document.getElementById(id);if(!$('emApply'))return;
const exp=createExperiment(),el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);return n;};
const fmt=x=>x===null?'未定义':x!==0&&(Math.abs(x)<1e-5||Math.abs(x)>=1e6)?x.toExponential(6):String(Number(x.toFixed(7))),vec=v=>'['+v.map(fmt).join(', ')+']';let stage=0,error='';
function table(id,heads,rows) {const t=el('table'),hr=el('tr'),head=el('thead'),body=el('tbody');t.className='matrix-table';heads.forEach(h=>{const th=el('th',h);th.setAttribute('scope','col');hr.append(th);});head.append(hr);rows.forEach(r=>{const tr=el('tr');
    if(id==='emGradient'&&r[0]===ITEMS[Number($('emAnchor').value)].id){
      tr.setAttribute('style','background:#e0ecff;font-weight:bold');
    }
    r.forEach((v,j)=>{const td=el(j===0?'th':'td',v);if(j===0)td.setAttribute('scope','row');tr.append(td);});body.append(tr);});t.append(head,body);$(id).replaceChildren(t);}
function writeDraft(m,c) {ITEMS.forEach((r,i)=>[0,1].forEach(j=>$('em_'+r.id+'_'+j).value=String(m[i][j])));for(const key of ['eta','tau','lambda'])$('em'+key[0].toUpperCase()+key.slice(1)).value=String(c[key]);$('emFault').value=c.fault;}
function readDraft() {return {m:ITEMS.map(r=>[0,1].map(j=>$('em_'+r.id+'_'+j).value)),c:{eta:$('emEta').value,tau:$('emTau').value,lambda:$('emLambda').value,fault:$('emFault').value}};}
function invalidate() {exp.invalidate();stage=0;error='';$('emCheckResult').replaceChildren();$('emDiagnostic').replaceChildren();render();}
function buttons(ready,s) {for(const id of ['emNext','emAll','emStep','emMany','emCheck','emRotate'])$(id).disabled=!ready||(['emStep','emMany'].includes(id)&&s.steps>=1000);$('emRestore').disabled=ready;}
function plot(s,nn) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 600 410');svg.setAttribute('role','group');svg.setAttribute('aria-label','二维Embedding坐标；Tab到圆点，方向键移动，每次0.1，Shift为0.5。移动会重新应用起点。');
  const bound=Math.max(1.3,...s.model.flat().map(Math.abs))*1.18,px=x=>300+165*x/bound,py=y=>202-165*y/bound;
  const add=(tag,a,text)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v]of Object.entries(a))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;svg.append(n);return n;};
  for(let k=-2;k<=2;k++){const v=bound*k/2;add('line',{x1:px(v),x2:px(v),y1:37,y2:367,stroke:k?'#e3eaf2':'#97abc4'});add('line',{x1:135,x2:465,y1:py(v),y2:py(v),stroke:k?'#e3eaf2':'#97abc4'});add('text',{x:px(v),y:389,'text-anchor':'middle','font-size':11},Number(v.toPrecision(3)));add('text',{x:126,y:py(v)+4,'text-anchor':'end','font-size':11},Number(v.toPrecision(3)));}
  const anchor=Number($('emAnchor').value);for(const [a,p]of TRAIN)if(a===anchor)add('line',{x1:px(s.model[a][0]),y1:py(s.model[a][1]),x2:px(s.model[p][0]),y2:py(s.model[p][1]),stroke:'#188778','stroke-width':2,'stroke-dasharray':'5 4'});
  if(s.config.fault==='swapped'){
    const [,positive]=trainingRows(s.config).find(([a])=>a===anchor);
    add('line',{x1:px(s.model[anchor][0]),y1:py(s.model[anchor][1]),
      x2:px(s.model[positive][0]),y2:py(s.model[positive][1]),
      stroke:'#b85011','stroke-width':3,'stroke-dasharray':'8 3'});
  }
  const peer=$('emPeer'),choice=peer.value;
  const options=[el('option','当前第一名'),...nn.map(row=>el('option',row.id+' '+row.name))];
  options.forEach((opt,i)=>{opt.value=i?String(nn[i-1].index):'top';});
  peer.replaceChildren(...options);
  peer.value=nn.some(item=>String(item.index)===choice)?choice:'top';
  const other=peer.value==='top'?nn[0].index:Number(peer.value);
  const a=s.model[anchor],b=s.model[other],cos=cosine(a,b);
  const angle=cos===null?'未定义（零向量）':fmt(Math.acos(Math.max(-1,Math.min(1,cos)))*180/Math.PI)+'°';
  $('emAngle').textContent=ITEMS[anchor].id+' 与 '+ITEMS[other].id+' 的点积 '+fmt(dot(a,b))+'，余弦 '+fmt(cos)+'，夹角 '+angle;
  [a,b].forEach(([x,y],i)=>add('line',{x1:px(0),y1:py(0),x2:px(x),y2:py(y),
    stroke:i?'#793fa8':'#255fbc','stroke-width':2.5}));
  ITEMS.forEach((r,i)=>{const [x,y]=s.model[i],c=add('circle',{cx:px(x),cy:py(y),r:i===anchor?9:7,fill:i%2?'#b66e32':'#3866d9',stroke:'#fff','stroke-width':2,tabindex:0,role:'button','aria-label':r.id+' '+r.name+' '+vec(s.model[i])+'；方向键移动'});const pick=()=>{
      $('emAnchor').value=String(i);
      if($('emPeer').value===String(i))$('emPeer').value='top';
      stage=4;
      render();
      $('emMap').querySelectorAll('circle')[i].focus();
    };
    c.addEventListener('click',pick);
    c.addEventListener('keydown',ev=>{
      if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();pick();return;}
      const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[ev.key];if(!delta)return;ev.preventDefault();try{const d=clone(s.model),step=ev.shiftKey?.5:.1;d[i]=d[i].map((v,j)=>delta[j]===0?v:v+step*delta[j]);writeDraft(d,s.config);apply();const point=$('emMap').querySelectorAll('circle')[i];if(point)point.focus();}catch(e){error=e.message;render();}});const dx=i%2?11:-11,dy=i%2?18:-13;add('text',{x:px(x)+dx,y:py(y)+dy,'text-anchor':i%2?'start':'end','font-size':13,fill:i%2?'#895020':'#315bb8'},r.id);});
  add('text',{x:60,y:21,'font-size':12},'坐标 2');add('text',{x:520,y:405,'font-size':12},'坐标 1');$('emMap').replaceChildren(svg);
}
function render() {
  const s=exp.snapshot();$('emError').textContent=error;buttons(s.ready,s);$('emResults').hidden=!s.ready;$('emStatus').textContent=!s.ready?'输入草稿已修改，旧结果已隐藏；点击“应用坐标与配置”后即可继续训练。':'当前为第 '+s.steps+'/1000 次完整更新。'+(s.config.fault==='swapped'?'故障模式：训练已交换正负例；正确训练标签与固定留出集仍独立评估。':'训练使用 8 条固定正负三元组。')+(s.failure?' '+s.failure:'');if(!s.ready)return;
  const last=s.history.at(-1),anchor=Number($('emAnchor').value),metric=$('emMetric').value;
  $('emMetrics').textContent='当前优化目标 '+fmt(last.objective.loss)+' = 平均对比损失 '+fmt(last.objective.data)+' + L2 正则 '+fmt(last.objective.regularization)+'；正确标签训练损失 '+fmt(last.train.mean)+'；固定留出损失 '+fmt(last.holdout.mean)+'，严格胜出 '+last.holdout.wins+'/8，并列 '+last.holdout.ties+'/8。';
  const nn=neighbors(s.model,anchor,metric),initialNN=neighbors(s.initial,anchor,metric);table('emNeighbors',['顺位','当前邻居（'+(metric==='dot'?'点积':'余弦')+'）','当前分数','起点时的邻居','起点分数'],nn.map((r,i)=>[i+1,r.id+' '+r.name,fmt(r.score),initialNN[i].id+' '+initialNN[i].name,fmt(initialNN[i].score)]));plot(s,nn);
  const g=gradients(s.model,s.config),r=g.pairs[0];$('emStages').hidden=stage===0;for(let k=1;k<=4;k++)$('emS'+k).hidden=k>stage;
  $('emLookup').textContent='当前 T1 索引 '+r.triple.join(', ')+' → a = '+vec(s.model[r.triple[0]])+'，p = '+vec(s.model[r.triple[1]])+'，n = '+vec(s.model[r.triple[2]])+'；查表只负责按行号读取，索引本身没有数值大小含义。';
  $('emScores').textContent='s+='+fmt(r.positive)+'，s−='+fmt(r.negative)+'，gap='+fmt(r.gap)+'；z = (s− − s+) / τ = '+fmt(r.z)+'。';
  $('emLoss').textContent='二选一模型概率 P+ = '+fmt(r.probability)+'，单条损失 ℓ = softplus(z) = '+fmt(r.loss)+'；导数系数 q = σ(z)/τ = '+fmt(r.q)+'。';
  $('emGradientNote').textContent='上方 q 只对应 T1。下表汇总全部 8 条三元组的共享行梯度、除以 8 取平均，再加上正则梯度 λE/16。右侧候选值尚未写入，点击“训练 1 步”才会同步更新。';
  const terms=g.pairs.flatMap(({triple,q},i)=>{
    const role=triple.indexOf(anchor);
    if(role===-1)return [];
    const [a,p,n]=triple.map(index=>s.model[index]);
    const part=a.map((x,j)=>q*(role===0?n[j]-p[j]:role===1?-x:x)/g.pairs.length);
    return ['T'+(i+1)+['锚点','正例','负例'][role]+vec(part)];
  });
  $('emGradientNote').textContent+=' '+ITEMS[anchor].id+' 行的贡献（各已除以 8）为 '+
    terms.join(' + ')+'，加上正则项 '+vec(s.model[anchor].map(x=>s.config.lambda*x/16))+
    '，合计 '+vec(g.gradient[anchor])+'。';
  table('emGradient',['ID','当前 E','全批梯度 ∂L/∂E','候选更新 E − ηg'],ITEMS.map((r,i)=>[r.id,vec(s.model[i]),vec(g.gradient[i]),vec(s.model[i].map((v,j)=>v-s.config.eta*g.gradient[i][j]))]));
  table('emLast',['ID','更新前','实际梯度','更新后'],ITEMS.map((r,i)=>[r.id,s.last?vec(s.last.before[i]):'尚未更新',s.last?vec(s.last.gradient[i]):'—',s.last?vec(s.last.after[i]):'—']));
  table('emHoldout',['留出三元组 (a, p, n)','s+','s−','gap','对比损失','严格胜出'],last.holdout.pairs.map((r,i)=>['V'+(i+1)+' '+r.triple.map(j=>ITEMS[j].id).join('/'),fmt(r.positive),fmt(r.negative),fmt(r.gap),fmt(r.loss),r.gap>0?'是':r.gap===0?'并列':'否']));
  table('emHistory',['更新步数','优化目标','正确训练对比损失','固定留出对比损失','留出胜出 / 并列'],s.history.filter((_,i)=>i===0||i>=s.history.length-8).map(r=>[r.step,fmt(r.objective.loss),fmt(r.train.mean),fmt(r.holdout.mean),r.holdout.wins+'/8；'+r.holdout.ties+'/8']));
}
function action(fn) {try{fn();error='';}catch(e){error=e.message;}render();}
function apply() {action(()=>{const {m,c}=readDraft();exp.apply(m,c);stage=0;$('emCheckResult').replaceChildren();$('emDiagnostic').replaceChildren();});}
function reset() {writeDraft(INITIAL,DEFAULTS);$('emAnchor').value='0';$('emPeer').value='top';$('emMetric').value='dot';apply();}
function buildEditor() {
  const t=el('table'),head=el('thead'),hr=el('tr'),body=el('tbody');t.className='matrix-table';for(const title of ['索引 / ID','物品 / 主题','坐标 1','坐标 2'])hr.append(el('th',title));head.append(hr);
  ITEMS.forEach(r=>{const tr=el('tr');tr.append(el('th',r.index+' / '+r.id),el('td',r.name+' / '+r.topic));[0,1].forEach(j=>{const td=el('td'),input=el('input');input.id='em_'+r.id+'_'+j;input.setAttribute('aria-label',r.id+' '+r.name+' 坐标 '+(j+1));input.setAttribute('inputmode','decimal');input.addEventListener('input',invalidate);td.append(input);tr.append(td);});body.append(tr);const opt=el('option',r.id+' '+r.name);opt.value=r.index;$('emAnchor').append(opt);});t.append(head,body);$('emEditor').append(t);
  table('emProtocol',['编号','锚点 a','正例 p','负例 n','用途'],[...TRAIN.map((r,i)=>['T'+(i+1),...r.map(j=>ITEMS[j].id),'仅训练']),...HOLDOUT.map((r,i)=>['V'+(i+1),...r.map(j=>ITEMS[j].id),'仅前向留出'])]);
}
$('emPeer').addEventListener('change',render);
buildEditor();for(const id of ['emEta','emTau','emLambda'])$(id).addEventListener('input',invalidate);$('emFault').addEventListener('change',invalidate);for(const id of ['emAnchor','emMetric'])$(id).addEventListener('change',()=>{stage=0;render();});
$('emApply').addEventListener('click',apply);$('emReset').addEventListener('click',reset);$('emRestore').addEventListener('click',()=>action(()=>{const s=exp.restore();writeDraft(s.model,s.config);stage=0;}));$('emNext').addEventListener('click',()=>action(()=>{stage=Math.min(4,stage+1);}));$('emAll').addEventListener('click',()=>action(()=>{stage=4;}));for(const [id,n]of [['emStep',1],['emMany',50]])$(id).addEventListener('click',()=>action(()=>{exp.step(n);stage=0;const s=exp.snapshot();writeDraft(s.model,s.config);$('emCheckResult').replaceChildren();$('emDiagnostic').replaceChildren();}));
$('emCheck').addEventListener('click',()=>action(()=>{const g=exp.check();table('emCheckResult',['参数','解析梯度','中心差分（h = 1e−5）','绝对差'],ITEMS.flatMap((r,i)=>[0,1].map(j=>[r.id+'['+j+']',fmt(g.analytic[i][j]),fmt(g.finite[i][j]),fmt(Math.abs(g.analytic[i][j]-g.finite[i][j]))])));}));
$('emCollapse').addEventListener('click',()=>{writeDraft(INITIAL.map(()=>[0,0]),DEFAULTS);apply();action(()=>{exp.step(1);stage=4;$('emDiagnostic').textContent='全零起点训练 1 步：所有点积与梯度全为 0，平均对比损失保持 ln 2，严格胜出 0/8、并列 8/8，余弦未定义。即便存在负例，全零初始化仍会卡在驻点。';});});
$('emSwap').addEventListener('click',()=>{writeDraft(INITIAL,{...DEFAULTS,fault:'swapped'});apply();action(()=>{exp.step(50);writeDraft(exp.snapshot().model,exp.snapshot().config);stage=0;$('emDiagnostic').textContent='已从默认起点用颠倒的正负例训练 50 步。请并排对比优化目标、正确标签训练损失和固定留出损失：训练目标在下降，但正确评估指标反而恶化。';});});
$('emScale').addEventListener('click',()=>action(()=>{const r=scaleExample();table('emDiagnostic',['尺度反例：锚点 a = '+vec(r.anchor),'向量','点积','余弦','L2 距离'],r.rows.map(x=>[x.name,vec(x.vector),fmt(x.dot),fmt(x.cosine),fmt(x.distance)]));$('emDiagnostic').append(el('p','另取 a = p = [1, 0]、n = [0, 1]、τ = 1、λ = 0：把所有向量统一乘以 2，夹角和点积排序毫无变化，但二选一对比损失却从 '+fmt(r.before)+' 降至 '+fmt(r.after)+'。这只是尺度放大带来的数值效应，并没有学到新信息。'));}));
$('emRotate').addEventListener('click',()=>action(()=>{const s=exp.snapshot(),r=rotationCheck(s.model,s.config);$('emDiagnostic').textContent='将当前全部向量逆时针旋转 90°：两两点积最大差 '+fmt(r.maxDotError)+'；目标值 '+fmt(r.before)+' → '+fmt(r.after)+'。坐标改变而几何关系与损失不变（仅前向验证，不修改当前参数）。';}));
reset();
})(typeof globalThis!=='undefined'?globalThis:this);
