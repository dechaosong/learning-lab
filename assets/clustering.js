(function (root) {
'use strict';
// qinghe-clusters-v1: all observations are original, public, unlabeled teaching data.
const PRESETS = Object.freeze({
  books: Object.freeze([[1,1],[1,3],[3,2],[7,6],[8,5],[9,7]].map(Object.freeze)),
  rectangle: Object.freeze([[0,0],[0,2],[6,0],[6,2]].map(Object.freeze)),
  duplicate: Object.freeze([[2,2],[2,2],[2,2],[2,2]].map(Object.freeze))
});
function number(raw, name, min, max, integer) {
  if (typeof raw !== 'number' && (typeof raw !== 'string' || !raw.trim() || !/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(raw.trim()))) throw Error(name+'须填写有限十进制数');
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) throw Error(name+'须为'+min+'至'+max+'的'+(integer?'整数':'有限数值'));
  if (typeof raw === 'string' && value === 0 && /[1-9]/.test(raw.trim().split(/e/i)[0])) throw Error(name+'非零数值下溢，不能当作0');
  return value;
}
function parsePoints(text) {
  if (typeof text !== 'string') throw Error('点坐标须为文本');
  const rows = text.trim().split(/\r?\n/);
  if (!text.trim() || rows.length < 2 || rows.length > 12) throw Error('输入2至12行点坐标，每行x,y');
  return rows.map((line,i) => {
    const fields = line.trim().split(/[,，\s]+/);
    if (fields.length !== 2) throw Error('P'+(i+1)+'须恰有x、y两个坐标');
    return fields.map((v,j) => number(v,'P'+(i+1)+'的'+(j?'y':'x'),-20,20));
  });
}
function validate(raw) {
  if (!raw || !Array.isArray(raw.points) || raw.points.length < 2 || raw.points.length > 12) throw Error('需要2至12个二维点');
  const points = raw.points.map((point,i) => {
    if (!Array.isArray(point) || point.length !== 2) throw Error('P'+(i+1)+'须有两个坐标');
    return point.map((v,j) => number(v,'P'+(i+1)+'的'+(j?'y':'x'),-20,20));
  });
  const k = number(raw.k === undefined ? 2 : raw.k,'K',1,Math.min(3,points.length),true);
  const scale = (raw.scale === undefined ? [1,1] : raw.scale);
  if (!Array.isArray(scale) || scale.length !== 2) throw Error('须提供两个正尺度');
  const scales = scale.map((v,i) => number(v,(i?'y':'x')+'尺度',0.1,10));
  const mode = raw.mode || 'farthest';
  if (!['farthest','first','same','seeded','d2'].includes(mode)) throw Error('未知初始化方式');
  return {points,k,scale:scales,mode,seed:number(raw.seed===undefined?20261025:raw.seed,'种子',0,4294967295,true),maxRounds:number(raw.maxRounds===undefined?20:raw.maxRounds,'更新轮数上限',1,20,true)};
}
function distance2(a,b) { return (a[0]-b[0])**2+(a[1]-b[1])**2; }
// Compare every candidate to the same minimum, so near ties cannot form a chain.
function nearest(row) {
  const min=Math.min(...row);
  return row.map(d=>d-min<=8*Number.EPSILON*min);
}
function assign(points,centers) {
  if (!points.length || !centers.length || [...points,...centers].some(p => !Array.isArray(p) || p.length !== 2 || p.some(v => !Number.isFinite(v)))) throw Error('距离需要非空有限二维点与中心');
  const distances = points.map(p => centers.map(c => distance2(p,c)));
  const labels = distances.map(row => nearest(row).indexOf(true));
  const contributions = labels.map((label,i) => distances[i][label]);
  return {labels,distances,contributions,sse:contributions.reduce((a,b)=>a+b,0)};
}
function score(points,labels,centers) {
  return points.reduce((total,p,i) => total+distance2(p,centers[labels[i]]),0);
}
function update(points,labels,oldCenters) {
  const counts = oldCenters.map(()=>0), sums = oldCenters.map(()=>[0,0]);
  points.forEach((p,i) => { const j=labels[i]; counts[j]++; sums[j][0]+=p[0]; sums[j][1]+=p[1]; });
  const centers = oldCenters.map((old,j) => {
    if (!counts[j]) return [...old];
    const members=points.filter((_,i)=>labels[i]===j);
    // Center the sum on one member to preserve constant coordinates exactly.
    return members[0].map((base,axis)=>base+members.reduce((total,p)=>total+(p[axis]-base),0)/counts[j]);
  });
  return {centers,counts,empty:counts.flatMap((n,j)=>n?[]:[j]),sums,sse:score(points,labels,centers)};
}
function initialize(points,k,mode,seed) {
  let indices=[],state=seed,draws=0;
  const trace=[];
  function draw() {
    state=(Math.imul(1664525,state)+1013904223)>>>0; draws++;
    return state/4294967296;
  }
  if (mode==='d2') {
    indices.push(Math.floor(draw()*points.length));
    while(indices.length<k) {
      const weights=points.map(p=>Math.min(...indices.map(j=>distance2(p,points[j]))));
      const total=weights.reduce((a,b)=>a+b,0);
      if (!total) {
        const chosen=points.findIndex((_,i)=>!indices.includes(i));
        indices.push(chosen);
        trace.push({weights,probabilities:null,u:null,chosen});
        continue;
      }
      const u=draw(),probabilities=weights.map(w=>w/total);
      let sum=0;
      const chosen=weights.findIndex(w=>(sum+=w)/total>u);
      indices.push(chosen);
      trace.push({weights,probabilities,u,chosen});
    }
  }
  if (mode==='same') indices=Array(k).fill(0);
  if (mode==='first') indices=Array.from({length:k},(_,i)=>i);
  if (mode==='seeded') {
    const order=points.map((_,i)=>i);
    for (let i=order.length-1;i>0;i--) {
      const j=Math.floor(draw()*(i+1));
      [order[i],order[j]]=[order[j],order[i]];
    }
    indices=order.slice(0,k);
  }
  if (mode==='farthest') {
    indices=[0];
    while(indices.length<k) {
      let best=-1,bestDistance=-1;
      points.forEach((p,i)=> {
        if(indices.includes(i)) return;
        const d=Math.min(...indices.map(j=>distance2(p,points[j])));
        if(d>bestDistance) { best=i; bestDistance=d; }
      });
      indices.push(best);
    }
  }
  return {indices,centers:indices.map(i=>[...points[i]]),state,draws,trace};
}
function create(raw) {
  const config=validate(raw),points=config.points.map(p=>p.map((v,j)=>v*config.scale[j]));
  const init=initialize(points,config.k,config.mode,config.seed);
  return {config,points,init,centers:init.centers.map(p=>[...p]),labels:null,distances:null,contributions:null,counts:null,empty:[],history:[],round:0,phase:'assign',done:false,reason:null,sse:null};
}
function step(state) {
  if (state.done) return state;
  if (state.phase==='assign') {
    const a=assign(state.points,state.centers),stable=state.labels!==null && a.labels.every((label,i)=>label===state.labels[i]);
    const done=stable || state.round>=state.config.maxRounds;
    const counts=state.centers.map((_,j)=>a.labels.filter(label=>label===j).length);
    return {...state,...a,counts,empty:counts.flatMap((n,j)=>n?[]:[j]),phase:done?'done':'update',done,reason:stable?'stable':done?'limit':null,
      lastAction:'assign',history:[...state.history,{action:'assign',round:state.round,sse:a.sse,labels:[...a.labels],centers:state.centers.map(p=>[...p])}]};
  }
  const u=update(state.points,state.labels,state.centers),round=state.round+1;
  const distances=state.points.map(p=>u.centers.map(c=>distance2(p,c)));
  const contributions=state.labels.map((j,i)=>distances[i][j]);
  return {...state,...u,distances,contributions,round,phase:'assign',lastAction:'update',
    history:[...state.history,{action:'update',round,sse:u.sse,labels:[...state.labels],centers:u.centers.map(p=>[...p])}]};
}
function run(state) {
  let next=state;
  for(let i=0;i<=2*state.config.maxRounds+1 && !next.done;i++) next=step(next);
  if(!next.done) throw Error('内部阶段超过声明上限');
  return next;
}
function probe(state,rawPoint) {
  if(!state || !state.labels) throw Error('先完成一次分配');
  if(!Array.isArray(rawPoint) || rawPoint.length!==2) throw Error('探针须有两个坐标');
  const original=rawPoint.map((v,j)=>number(v,'探针'+(j?'y':'x'),-20,20));
  const point=original.map((v,j)=>v*state.config.scale[j]);
  return {original,point,...assign([point],state.centers)};
}
const API={PRESETS,number,parsePoints,validate,distance2,assign,score,update,initialize,create,step,run,probe};
if(typeof module==='object' && module.exports) module.exports=API;
root.Clustering=API;
if(typeof document==='undefined') return;
const $=id=>document.getElementById(id),fmt=x=>Number(x.toFixed(6)).toString();
const axis=x=>Number(x.toPrecision(3)).toString();
const colors=['#3866d9','#188778','#b96532'];
let state=null;
function table(headers,rows,caption) {
  return '<table class="cl-table"><caption>'+caption+'</caption><thead><tr>'+headers.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(cell=>'<td>'+cell+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
function read() {
  return {points:parsePoints($('clPoints').value),k:$('clK').value,scale:[$('clScaleX').value,$('clScaleY').value],mode:$('clInit').value,seed:$('clSeed').value,maxRounds:$('clMax').value};
}
function invalidate() {
  state=null; $('clResults').hidden=true; $('clComparison').hidden=true;
  $('clError').textContent=''; $('clProbeError').textContent=''; $('clProbeResult').textContent='';
  $('clNext').disabled=false; $('clAll').disabled=false;
  $('clNext').textContent='① 分配所有点';
  $('clStatus').textContent='配置尚未运行。下一次分配将从当前输入重新初始化；旧结果已隐藏。';
}
function grouped(coordinates) {
  const groups=new Map();
  coordinates.forEach((p,i)=>{
    const key=p.join(',');
    if (!groups.has(key)) groups.set(key,{p,indices:[]});
    groups.get(key).indices.push(i);
  });
  return [...groups.values()];
}
function distanceCells(row) {
  const tied=nearest(row), multiple=tied.filter(Boolean).length>1;
  return row.map((d,i)=>{
    const ambiguous=row.some(other=>other!==d && fmt(other)===fmt(d));
    return (ambiguous || (d>0 && !Number(fmt(d))) ? String(d) : fmt(d))+(multiple && tied[i]?'（并列）':'');
  });
}
function scatter(s) {
  const all=[...s.points,...s.centers],xs=all.map(p=>p[0]),ys=all.map(p=>p[1]);
  let loX=Math.min(...xs),hiX=Math.max(...xs),loY=Math.min(...ys),hiY=Math.max(...ys);
  const padX=Math.max(1,(hiX-loX)*.12),padY=Math.max(1,(hiY-loY)*.12);
  loX-=padX; hiX+=padX; loY-=padY; hiY+=padY;
  // Identical plot scale in both axes preserves the geometry of squared Euclidean distance.
  const ratio=Math.min(500/(hiX-loX),300/(hiY-loY));
  const midX=(loX+hiX)/2,midY=(loY+hiY)/2;
  const x=v=>320+(v-midX)*ratio,y=v=>190-(v-midY)*ratio;
  const ticks=[0,.25,.5,.75,1];
  let svg='<svg viewBox="0 0 640 400" role="img" aria-label="当前变换空间中的样本与中心；两轴每单位等长。圆为样本，叉为中心，颜色是簇号。"><rect x="0" y="0" width="640" height="400" fill="#fff"/><text x="20" y="24">x′='+fmt(s.config.scale[0])+'x，y′='+fmt(s.config.scale[1])+'y；单位等长</text>';
  svg+='<path d="M70 40 V340 H570" fill="none" stroke="#9baec2"/>';
  const boundX=250/ratio,boundY=150/ratio;
  ticks.forEach(t=>{const vx=midX-boundX+2*boundX*t,vy=midY-boundY+2*boundY*t;svg+='<text x="'+(x(vx)-12)+'" y="360">'+axis(vx)+'</text><text x="7" y="'+(y(vy)+4)+'">'+axis(vy)+'</text>';});
  if(s.labels) s.points.forEach((p,i)=>{const c=s.centers[s.labels[i]];svg+='<line x1="'+x(p[0])+'" y1="'+y(p[1])+'" x2="'+x(c[0])+'" y2="'+y(c[1])+'" stroke="'+colors[s.labels[i]]+'" opacity=".27"/>';});
  for (const {p,indices} of grouped(s.points)) {
    const i=indices[0],label=indices.length>1?'P × '+indices.length:'P'+(i+1);
    svg+='<circle cx="'+x(p[0])+'" cy="'+y(p[1])+'" r="6" fill="'+colors[s.labels?s.labels[i]:0]+'" stroke="white"><title>'+indices.map(j=>'P'+(j+1)).join('、')+' ('+p.map(fmt).join(',')+')</title></circle><text x="'+(x(p[0])+8)+'" y="'+(y(p[1])-8)+'">'+label+'</text>';
  }
  if(s.history.at(-1)?.action==='update'){
    s.history.at(-2).centers.forEach((p,j)=>{
      const next=s.centers[j];
      svg+=`<circle cx="${x(p[0])}" cy="${y(p[1])}" r="10" fill="none" stroke="${colors[j]}"/>
        <path d="M${x(p[0])} ${y(p[1])}L${x(next[0])} ${y(next[1])}" stroke="${colors[j]}" stroke-dasharray="5 3"/>`;
    });
  }
  grouped(s.centers).forEach(({p:c,indices})=>{
    const j=indices[0],label=indices.length>1?'C × '+indices.length:'C'+(j+1);
    const cx=x(c[0]),cy=y(c[1]);svg+='<path d="M'+(cx-8)+' '+(cy-8)+'L'+(cx+8)+' '+(cy+8)+'M'+(cx+8)+' '+(cy-8)+'L'+(cx-8)+' '+(cy+8)+'" stroke="'+colors[j]+'" stroke-width="3"/><text x="'+(cx+9)+'" y="'+(cy+17)+'" fill="'+colors[j]+'">'+label+'</text>';});
  return svg+'<text x="70" y="386">空心圈为更新前中心，叉为当前中心，重合点见表</text></svg>';
}
function curve(s) {
  const max=Math.max(1,...s.history.map(v=>v.sse)),x=i=>64+i*500/Math.max(1,s.history.length-1),y=v=>192-v/max*145;
  let svg='<svg viewBox="0 0 640 250" role="img" aria-label="按实际分配、更新顺序记录的SSE折线。每个点对应历史表中的同一状态。"><path d="M64 40V192H585" fill="none" stroke="#9baec2"/><text x="8" y="24">SSE</text><text x="8" y="51">'+fmt(max)+'</text><text x="34" y="196">0</text><polyline fill="none" stroke="#3866d9" stroke-width="2" points="'+s.history.map((h,i)=>x(i)+','+y(h.sse)).join(' ')+'"/>';
  s.history.forEach((h,i)=>{svg+='<circle cx="'+x(i)+'" cy="'+y(h.sse)+'" r="4" fill="'+(h.action==='assign'?'#3866d9':'#188778')+'"><title>事件'+(i+1)+' '+(h.action==='assign'?'分配':'更新')+'，SSE='+fmt(h.sse)+'</title></circle><text x="'+(x(i)-4)+'" y="213">'+(i+1)+'</text>';});
  return svg+'<text x="64" y="239">横轴：实际事件编号；蓝=分配，绿=更新（不是轮数）</text></svg>';
}
function corners(scale){
  const points=PRESETS.rectangle.map(p=>p.map((v,j)=>v*scale[j]));
  return [[0,1,0,1],[0,0,1,1]].map((labels,i)=>{
    const fit=update(points,labels,[points[0],points[3]]);
    const check=assign(points,fit.centers);
    const stable=labels.every((v,j)=>v===check.labels[j]);
    return '<h4>'+(i?'左右分':'上下分')+' · SSE='+fmt(fit.sse)+(stable?'，重新分配稳定':'，归属改变')+'</h4>'+
      scatter({points,labels,centers:fit.centers,config:{scale},history:[]});
  }).join('');
}
function render() {
  const s=state;$('clResults').hidden=false;$('clCorners').innerHTML=corners(s.config.scale);
  $('clNext').disabled=s.done;$('clAll').disabled=s.done;
  $('clNext').textContent=s.done?'已停止':s.phase==='assign'?'① 重新分配所有点':'② 更新所有中心';
  $('clStatus').textContent='已更新 '+s.round+' 轮（上限 '+s.config.maxRounds+' 轮）；最近一步：'+(s.lastAction==='assign'?'分配':'更新中心')+'。'+(s.reason==='stable'?'归属与上一轮相同，已达归属稳定（不保证全局最优）。':s.reason==='limit'?'已达更新轮数上限并完成末次分配，尚未收敛（中心未必等于最新簇均值）。':s.phase==='update'?'归属已确定，下一步固定归属计算新中心。':'中心已更新，暂保留旧归属，下一步重新分配。');
  $('clInitReadout').textContent='初始中心依次取自 '+s.init.indices.map(i=>'P'+(i+1)).join(' → ')+'，变换后坐标 '+s.init.centers.map((p,j)=>'C'+(j+1)+' = ('+p.map(fmt).join(', ')+')').join('，')+'。'+(['seeded','d2'].includes(s.config.mode)?'LCG 种子 = '+s.config.seed+'，共调用 '+s.init.draws+' 次，末状态 = '+s.init.state+'（无放回抽行，坐标仍可能重复）。':'当前初始化方式不使用随机数，种子项不参与计算。');
  $('clD2').hidden=!s.init.trace.length;
  $('clD2').innerHTML=s.init.trace.map(({weights,probabilities,u,chosen},i)=>
    table(['行号','到最近已选中心的 D²','目标概率','抽取结果'],
      weights.map((w,j)=>['P'+(j+1),String(w),probabilities?String(probabilities[j]):'未定义',j===chosen?'选中':'']),
      'C'+(i+2)+' · '+(probabilities?'随机数 u = '+u+'，选累计概率首次超过 u 的行':'总权重为零，按行号用首个未选行占位'))
  ).join('');
  $('clSummary').textContent='当前 SSE='+fmt(s.sse)+'；每样本平均平方距离 = SSE / '+s.points.length+' = '+fmt(s.sse/s.points.length)+'；非空簇 '+s.counts.filter(n=>n>0).length+'/'+s.config.k+'。';
  $('clDiagnostic').textContent=(s.empty.length?'空簇 '+s.empty.map(j=>'C'+(j+1)).join('、')+'：更新时保留旧中心，不凭空新增样本。':'当前没有空簇。')+(new Set(s.points.map(p=>p.join(','))).size<s.config.k?' 互异坐标数少于 K，按本页并列规则无法填满所有簇。':'')+(s.lastAction==='update'?' 下表中的平方距离基于刚更新的新中心，而归属仍沿用更新前结果。':' 下表中的归属均为距当前中心最近的簇（数值并列时取较小簇号）。');
  $('clScatter').innerHTML=scatter(s);$('clCurve').innerHTML=curve(s);
  $('clCenters').innerHTML=table(['中心','当前 x′','当前 y′','已分配行数','当前成员'],s.centers.map((c,j)=>['<span style="color:'+colors[j]+'">C'+(j+1)+'</span>',fmt(c[0]),fmt(c[1]),s.counts[j],s.labels.flatMap((label,i)=>label===j?['P'+(i+1)]:[]).join('、')||'空']),'当前中心与归属（更新阶段暂保留旧归属）');
  $('clDistances').innerHTML=table(['样本','原坐标 (x, y)','变换坐标 (x′, y′)',...s.centers.map((_,j)=>'到 C'+(j+1)+' 的 d²'),'当前归属','SSE 贡献'],s.points.map((p,i)=>['P'+(i+1),'('+s.config.points[i].map(fmt).join(', ')+')','('+p.map(fmt).join(', ')+')',...distanceCells(s.distances[i]),'C'+(s.labels[i]+1),fmt(s.contributions[i])]),'逐点平方距离明细；SSE 为最后一列总和（不开平方）');
  $('clHistory').innerHTML=table(['事件','动作','已更新轮数','SSE','SSE / n','中心快照'],s.history.map((h,i)=>[i+1,h.action==='assign'?'分配':'更新',h.round,fmt(h.sse),fmt(h.sse/s.points.length),h.centers.map((p,j)=>'C'+(j+1)+' = ('+p.map(fmt).join(', ')+')').join('；')]),'上方曲线与本表共享同一历史记录，显示保留 6 位小数');
  $('clProbeResult').textContent='';$('clProbeError').textContent='';
}
function advance(all) {
  try { $('clError').textContent='';if(!state)state=create(read());state=all?run(state):step(state);render(); }
  catch(e) { invalidate();$('clError').textContent=e.message; }
}
function setPreset(name) {
  const points=PRESETS[name];$('clPoints').value=points.map(p=>p.join(', ')).join('\n');
  $('clPreset').value=name;$('clK').value=name==='duplicate'?'3':'2';$('clInit').value='farthest';$('clScaleX').value='1';$('clScaleY').value='1';$('clMax').value='20';$('clSeed').value='20261025';invalidate();
}
function compare() {
  try {
    const raw=read(),base=validate(raw),modes=['first','farthest','seeded','same','d2'];
    const runs=modes.map(mode=>run(create({...base,mode})));
    $('clComparison').innerHTML=table(['初始化方式','初始行序','最终 SSE','SSE / n','更新轮数','最终空簇数','停止原因'],runs.map((s,i)=>[{'first':'前 K 行','farthest':'确定性最远点','seeded':'固定种子抽行','same':'全部取 P1','d2':'K-means++（D²）'}[modes[i]],s.init.indices.map(j=>'P'+(j+1)).join(' → '),fmt(s.sse),fmt(s.sse/s.points.length),s.round,s.empty.length,s.reason==='stable'?'归属稳定':'达上限（未收敛）']),'在相同点集、尺度、K 与轮数上限下独立运行 5 种初始化（不覆盖上方当前实验状态）');
    $('clComparison').hidden=false;$('clError').textContent='';
  } catch(e) { $('clComparison').hidden=true;$('clError').textContent=e.message; }
}
['clPoints','clK','clScaleX','clScaleY','clInit','clSeed','clMax'].forEach(id=>$(id).addEventListener('input',invalidate));
['clK','clInit'].forEach(id=>$(id).addEventListener('change',invalidate));
$('clPreset').addEventListener('change',()=>setPreset($('clPreset').value));
$('clNext').addEventListener('click',()=>advance(false));$('clAll').addEventListener('click',()=>advance(true));
$('clReset').addEventListener('click',()=>{setPreset('books');$('clProbeX').value='4';$('clProbeY').value='4';});
$('clCompare').addEventListener('click',compare);
$('clRectangle').addEventListener('click',()=>{setPreset('rectangle');$('clInit').value='first';});
$('clDuplicate').addEventListener('click',()=>setPreset('duplicate'));
['clProbeX','clProbeY'].forEach(id=>$(id).addEventListener('input',()=>{$('clProbeResult').textContent='';$('clProbeError').textContent='';}));
function showProbe(){
  try {const p=probe(state,[$('clProbeX').value,$('clProbeY').value]);$('clProbeError').textContent='';$('clProbeResult').textContent='探针变换坐标 = ('+p.point.map(fmt).join(', ')+')；到各当前中心 d² = ['+distanceCells(p.distances[0]).join(', ')+']；最近C'+(p.labels[0]+1)+'（探针不加入训练集，也不改变中心或 SSE）。';}
  catch(e){$('clProbeResult').textContent='';$('clProbeError').textContent=e.message;}
}
$('clPredict').addEventListener('click',showProbe);
['clProbeX','clProbeY'].forEach(id=>$(id).addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();showProbe();}}));
invalidate();
})(typeof globalThis!=='undefined'?globalThis:window);
