(function(root){
'use strict';
const clone=x=>JSON.parse(JSON.stringify(x));
const FEATURES=['兴趣 u','科普 s','折扣 d','热度 p'];
const ITEMS=[{id:'A',title:'看见星空',x:[1,0,.2]},{id:'B',title:'街角故事',x:[0,1,1]},{id:'C',title:'科学漫游',x:[.6,.5,.6]},{id:'D',title:'午后札记',x:[.2,.2,.4]}];
const PROTOCOL={id:'qinghe-ranking-v1',cutoff:'2026-10-20 00:00',leaveout:'2026-10-21',mature:'2026-10-23',fit:'无训练集；权重由作者手工指定，非拟合产物',requests:[{id:'H1',u:.8,positive:'A'},{id:'H2',u:.2,positive:'B'}]};
function model(){return {bias:-1,w:[.2,.3,.2,.8],v:[[1,0],[1,0],[0,.5],[0,-.5]]};}
function finite(x,label){if(!Number.isFinite(x))throw Error(label+'必须是有限数值');return x;}
function parseNumber(raw,lo,hi,label='输入'){const s=String(raw).trim();if(!s||! /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s))throw Error(label+'请输入有限十进制数，不能留空');const v=Number(s);if(!Number.isFinite(v)||v<lo||v>hi)throw Error(label+'须在 '+lo+'–'+hi+' 之间');return v;}
function vector(x,n,label){if(!Array.isArray(x)||x.length!==n||x.some(v=>!Number.isFinite(v)))throw Error(label+'需要 '+n+' 个有限分量');return x;}
function sigmoid(z){finite(z,'logit');return z>=0?1/(1+Math.exp(-z)):Math.exp(z)/(1+Math.exp(z));}
function expand(x,m=model(),alpha=1){vector(x,4,'特征');vector(m.w,4,'一次权重');finite(m.bias,'偏置');if(!Array.isArray(m.v)||m.v.length!==4)throw Error('隐向量矩阵需要 4 行');const k=m.v[0]&&m.v[0].length;if(!k)throw Error('隐向量维数不能为空');m.v.forEach(v=>vector(v,k,'隐向量'));if(!Number.isFinite(alpha)||alpha<0||alpha>3)throw Error('交互强度须在 0–3 之间');
 const linear=x.map((value,i)=>({i,value,weight:m.w[i],contribution:value*m.w[i]}));const pairs=[];for(let i=0;i<4;i++)for(let j=i+1;j<4;j++){const coefficient=m.v[i].reduce((s,v,f)=>s+v*m.v[j][f],0);pairs.push({i,j,coefficient,product:x[i]*x[j],raw:coefficient*x[i]*x[j],contribution:alpha*coefficient*x[i]*x[j]});}
 const base=m.bias+linear.reduce((s,r)=>s+r.contribution,0),cross=pairs.reduce((s,r)=>s+r.contribution,0),fm=base+cross;if(![base,cross,fm,...pairs.map(p=>p.contribution)].every(Number.isFinite))throw Error('评分超出有限范围');return {x:x.slice(),bias:m.bias,linear,pairs,base,cross,fm,pLinear:sigmoid(base),pFM:sigmoid(fm)};
}
function fastInteraction(x,m=model()){vector(x,4,'特征');if(!Array.isArray(m.v)||m.v.length!==4)throw Error('隐向量矩阵需要 4 行');const k=m.v[0]&&m.v[0].length;if(!k)throw Error('隐向量维数不能为空');m.v.forEach(v=>vector(v,k,'隐向量'));let total=0;for(let f=0;f<k;f++){let sum=0,squares=0;for(let i=0;i<4;i++){const a=m.v[i][f]*x[i];sum+=a;squares+=a*a;}total+=(sum*sum-squares)/2;}return finite(total,'交互结果');}
function rank(u,alpha=1,items=ITEMS){finite(u,'兴趣');const ids=new Set();return items.map(i=>{if(!i.id||ids.has(i.id))throw Error('候选 ID 需要非空且唯一');ids.add(i.id);vector(i.x,3,'物品特征');return {id:i.id,title:i.title,...expand([u,...i.x],model(),alpha)};});}
function ordered(rows,key){if(!['base','fm'].includes(key))throw Error('未知评分');return rows.slice().sort((a,b)=>b[key]-a[key]||a.id.localeCompare(b.id));}
function ndcg(rows,positive,key){if(!rows.length)return null;const i=ordered(rows,key).findIndex(r=>r.id===positive);return i<0?0:1/Math.log2(i+2);}
function evaluate(alpha){const rows=PROTOCOL.requests.map(q=>{const candidates=rank(q.u,alpha);return {...q,linear:ordered(candidates,'base').map(x=>x.id),fm:ordered(candidates,'fm').map(x=>x.id),ndcgLinear:ndcg(candidates,q.positive,'base'),ndcgFM:ndcg(candidates,q.positive,'fm')};});return {rows,linear:rows.reduce((s,r)=>s+r.ndcgLinear,0)/rows.length,fm:rows.reduce((s,r)=>s+r.ndcgFM,0)/rows.length};}
function defaults(){return {u:.8,alpha:1,focus:'A',features:[1,0,.2]};}
function validateConfig(c){if(!c||!ITEMS.some(i=>i.id===c.focus))throw Error('请选择固定候选');if(!Number.isFinite(c.u)||c.u<0||c.u>1)throw Error('兴趣须在 0–1 之间');vector(c.features,3,'物品特征');if(c.features.some(v=>v<0||v>1))throw Error('物品特征须在 0–1 之间');if(!Number.isFinite(c.alpha)||c.alpha<0||c.alpha>3)throw Error('交互强度须在 0–3 之间');return c;}
function makeState(){return {config:defaults(),version:0,stage:0,result:null};}
function configure(s,c){validateConfig(c);s.config=clone(c);s.version++;s.stage=0;s.result=null;return s;}
function advance(s,complete=false){validateConfig(s.config);if(!s.result){const items=clone(ITEMS);items.find(i=>i.id===s.config.focus).x=s.config.features.slice();const rows=rank(s.config.u,s.config.alpha,items);s.result={version:s.version,rows,focus:rows.find(i=>i.id===s.config.focus),evaluation:evaluate(s.config.alpha)};}if(s.result.version!==s.version)throw Error('评分快照已过期');s.stage=complete?10:Math.min(10,s.stage+1);return s;}
function bidValue(keep, bid) {
  if (![.1,.5,1].includes(keep) || ![1,2,5].includes(bid)) throw Error('请选择给定的出价和保留率。');
  const negatives = 990*keep;
  const q = 10/(10+negatives);
  const p = q/(q+(1-q)/keep);
  return {negatives,q,p,impression:p*bid,ecpm:1000*p*bid,uncorrected:1000*q*bid};
}
const api={bidValue,FEATURES,ITEMS,PROTOCOL,model,parseNumber,sigmoid,expand,fastInteraction,rank,ordered,ndcg,evaluate,defaults,validateConfig,makeState,configure,advance};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.RankingFeatureInteractions=api;if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;},fmt=x=>Number(x.toFixed(6)).toString(),vec=x=>'['+x.map(fmt).join(', ')+']';let state=makeState();
function showBid() {
  const r=bidValue(Number($('rfKeepRate').value),Number($('rfCpc').value));
  $('rfBidNote').textContent='保留 10 次点击、'+r.negatives+' 次未点击。直接用样本点击率 '+(r.q*100).toFixed(3)
    +'% 会算出 '+r.uncorrected.toFixed(2)+' 元/千次曝光。按保留率还原后点击率为 '+fmt(r.p*100)
    +'%，每次曝光估值 '+r.impression.toFixed(2)+' 元，出价 eCPM 为 '+r.ecpm.toFixed(2)+' 元/千次曝光。';
}
for (const id of ['rfKeepRate','rfCpc']) $(id).addEventListener('change',showBid);
$('rfBidReset').addEventListener('click',()=>{ $('rfKeepRate').value='0.1'; $('rfCpc').value='2'; showBid(); });
showBid();
function table(id,headers,rows){const t=el('table');t.className='matrix-table';const h=el('thead'),hr=el('tr');headers.forEach(v=>hr.append(el('th',v)));h.append(hr);t.append(h);const b=el('tbody');rows.forEach(row=>{const tr=el('tr');row.forEach(v=>tr.append(el('td',v)));b.append(tr);});t.append(b);$(id).replaceChildren(t);}
function config(){return {u:parseNumber($('rfInterest').value,0,1,'兴趣'),alpha:parseNumber($('rfAlpha').value,0,3,'交互强度'),focus:$('rfItem').value,features:['rfScience','rfDiscount','rfPopular'].map(id=>parseNumber($(id).value,0,1,$(id).dataset.label))};}
function fill(c){$('rfInterest').value=c.u;$('rfAlpha').value=c.alpha;$('rfItem').value=c.focus;['rfScience','rfDiscount','rfPopular'].forEach((id,i)=>$(id).value=c.features[i]);}
function drawEdges(focus, count) {
  const points = [[60,32],[220,32],[60,132],[220,132]];
  const current = focus.pairs[count-1];
  const edges = focus.pairs.map(({i,j},index) => {
    const active = index === count-1;
    const color = active ? '#188778' : index < count ? '#90aadd' : '#dae3ed';
    return `<line x1="${points[i][0]}" y1="${points[i][1]}" x2="${points[j][0]}" y2="${points[j][1]}" stroke="${color}" stroke-width="${active?5:2}"/>`;
  });
  const nodes = points.map(([x,y],i) => `<g transform="translate(${x},${y})">
    <rect x="-34" y="-16" width="68" height="32" rx="6" fill="#edf2ff"/>
    <text y="5" text-anchor="middle" font-size="14" fill="#234ba4">${FEATURES[i]}</text></g>`);
  $('rfEdges').innerHTML = `<svg viewBox="0 0 280 164" style="max-width:340px;width:100%" role="img" aria-label="四个特征的六条交叉边">${edges.join('')}${nodes.join('')}</svg>
    <p>绿色边 ${FEATURES[current.i]} × ${FEATURES[current.j]}，隐向量内积 ${fmt(current.coefficient)}，特征乘积 ${fmt(current.product)}，乘上 α 后对 ${focus.id} 的贡献为 ${fmt(current.contribution)}。</p>`;
}
function drawLines(rows, alpha) {
  const books = ['A','C'].map(id => {
    const row = rows.find(book => book.id === id);
    return {id, ...expand(row.x)};
  });
  const [a,c] = books;
  const score = (book,x) => book.base + x*book.cross;
  const values = books.flatMap(book => [book.base, score(book,3)]);
  const low = Math.min(...values), high = Math.max(...values);
  const X = x => 46 + 106*x;
  const Y = y => 155 - 125*(y-low)/(high-low || 1);
  const crossing = (c.base-a.base)/(a.cross-c.cross);
  const inRange = crossing >= 0 && crossing <= 3;
  const lines = books.map((book,i) => `<g stroke="${i?'#188778':'#3866d9'}">
    <line x1="46" y1="${Y(book.base)}" x2="364" y2="${Y(score(book,3))}" stroke-width="3"/>
    <circle cx="${X(alpha)}" cy="${Y(score(book,alpha))}" r="4" fill="white"/></g>`);
  const marker = inRange ? `<circle cx="${X(crossing)}" cy="${Y(score(a,crossing))}" r="4" fill="#b96532"/>` : '';
  const note = inRange ? '交点 α ≈ '+fmt(crossing) : high===low || (a.base===c.base && a.cross===c.cross) ? '两线重合' : '区间内没有交点';
  $('rfLines').innerHTML = `<svg viewBox="0 0 400 187" role="img" aria-label="沙盒分数随交互强度变化" style="width:100%;max-width:580px">
    <g fill="#23364b" font-size="12"><text x="46" y="14">分数 · A 蓝线 / C 绿线</text><text x="3" y="34">${high.toFixed(2)}</text>
    <text x="3" y="159">${low.toFixed(2)}</text><text x="46" y="176">0</text><text x="162" y="176">交互强度 α</text><text x="360" y="176">3</text></g>
    <path d="M46 30 V155 H364" stroke="#8194aa" fill="none"/>
    <line x1="${X(alpha)}" x2="${X(alpha)}" y1="30" y2="155" stroke="#65788c" stroke-dasharray="4 3"/>
    ${lines.join('')}${marker}</svg><p>沙盒 · ${note}。虚线是当前 α = ${fmt(alpha)}，圆点标出对应分数。</p>`;
}
function render(){const stage=state.stage,r=state.result;['rfFeaturesPanel','rfLinearPanel','rfCrossPanel','rfRankPanel','rfEvalPanel'].forEach((id,i)=>$(id).hidden=stage<[1,2,3,9,10][i]);$('rfStage').textContent=stage===0?'尚未运行 · 修改输入后请重新评分':stage<=2?['','1/10 · 拼接请求与物品特征','2/10 · 一次项评分'][stage]:stage<=8?(stage+'/10 · 已展开 '+(stage-2)+'/6 个二阶项'):stage===9?'9/10 · 同候选完整排序':'10/10 · 固定留出对照完成';$('rfNext').disabled=stage===10;$('rfSnapshot').textContent='当前输入版本 v'+state.version+' · 固定权重前向演示（不更新参数）';if(!r)return;
 const f=r.focus;table('rfFeatureTable',['候选','x=[u,s,d,p]','沙盒属性'],r.rows.map(x=>[x.id+' · '+x.title,vec(x.x),x.id===state.config.focus?'当前可编辑':'固定原值']));table('rfLinearTable',['项','特征值','权重','贡献'],[['偏置','1','−1','−1'],...f.linear.map(t=>[FEATURES[t.i],fmt(t.value),fmt(t.weight),fmt(t.contribution)])]);$('rfLinearTotal').textContent=state.config.focus+' 的 zLR = '+fmt(f.base)+'；σ(zLR) = '+fmt(f.pLinear);
 const visible=f.pairs.slice(0,Math.max(0,stage-2));if(stage>=3) drawEdges(f,visible.length);
 if(stage>=9) drawLines(r.rows,state.config.alpha);
 table('rfCrossTable',['交叉','隐向量点积','特征乘积','α × 点积 × 乘积'],visible.map(p=>[FEATURES[p.i]+' × '+FEATURES[p.j],fmt(p.coefficient),fmt(p.product),fmt(p.contribution)]));$('rfCrossTotal').textContent='已揭示贡献之和 = '+fmt(visible.reduce((s,p)=>s+p.contribution,0))+(visible.length===6?'；全部交互 = '+fmt(f.cross)+'；zFM = '+fmt(f.fm)+'；σ(zFM) = '+fmt(f.pFM):'（尚不完整，不作为最终 FM 分数）');
 table('rfRankTable',['候选','zLR','交互合计','zFM','σ(zFM)'],r.rows.map(x=>[x.id,fmt(x.base),fmt(x.cross),fmt(x.fm),fmt(x.pFM)]));$('rfRank').textContent='LR：'+ordered(r.rows,'base').map(x=>x.id).join(' → ')+'；FM：'+ordered(r.rows,'fm').map(x=>x.id).join(' → ');
 const e=r.evaluation;table('rfEvalTable',['固定请求 / 兴趣 / 唯一正例','正例名次 LR → FM','LR 次序','FM 次序','LR NDCG@4','FM NDCG@4'],e.rows.map(q=>[q.id+' / '+q.u+' / '+q.positive,(q.linear.indexOf(q.positive)+1)+' → '+(q.fm.indexOf(q.positive)+1),q.linear.join(' → '),q.fm.join(' → '),fmt(q.ndcgLinear),fmt(q.ndcgFM)]));$('rfEval').textContent='宏平均 NDCG@4：LR '+fmt(e.linear)+'；FM '+fmt(e.fm)+'。这里只使用 α = '+fmt(state.config.alpha)+'，沙盒兴趣与物品编辑不进入固定留出。';}
function error(e){state.result=null;state.stage=0;render();$('rfError').textContent=e.message;}
function changed(){state.result=null;state.stage=0;try{configure(state,config());$('rfError').textContent='输入已改变，旧评分已清除。';render();}catch(e){error(e);}}
['rfInterest','rfAlpha','rfScience','rfDiscount','rfPopular'].forEach(id=>$(id).addEventListener('input',changed));$('rfItem').addEventListener('change',()=>{const item=ITEMS.find(i=>i.id===$('rfItem').value);['rfScience','rfDiscount','rfPopular'].forEach((id,i)=>$(id).value=item.x[i]);changed();});
function run(full){try{const c=config();if(JSON.stringify(c)!==JSON.stringify(state.config))configure(state,c);advance(state,full);$('rfError').textContent='';render();}catch(e){error(e);}}
$('rfNext').addEventListener('click',()=>run(false));$('rfRun').addEventListener('click',()=>run(true));$('rfReset').addEventListener('click',()=>{state=makeState();fill(state.config);$('rfError').textContent='';render();});$('rfFailure').addEventListener('click',()=>{state=makeState();const c=defaults();c.alpha=3;configure(state,c);fill(c);run(true);});fill(state.config);render();
})(typeof globalThis!=='undefined'?globalThis:window);
