(function(){
'use strict';
if(typeof document==='undefined')return;
const M=globalThis.PCACore,$=id=>document.getElementById(id);if(!$('pcNext')||!M)return;
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>v===null?'未定义':v===0?'0':Math.abs(v)<1e-5||Math.abs(v)>1e7?v.toExponential(5):Number(v.toFixed(6)).toString();
const axis=v=>Number(v.toPrecision(3)).toString();
const vec=p=>'('+p.map(fmt).join(', ')+')';
const table=(hs,rs)=>'<table class="pc-table"><thead><tr>'+hs.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rs.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
let state=null,currentProjection=null;
function number(id,label,lo,hi){
 const raw=$(id).value.trim(),v=Number(raw);
 if(!raw||!Number.isFinite(v)||v<lo||v>hi)throw new Error(label+'须为'+lo+'至'+hi+'的有限数值。');
 if(v===0&&/[1-9]/.test(raw.split(/[eE]/)[0]))throw new Error(label+'非零数值发生下溢。');
 return v;
}
function read(){
 let points;try{points=M.parsePoints($('pcPoints').value);}catch(_){throw new Error('请输入2–12个二维点，每行x,y；坐标须为0或绝对值在10⁻⁶至20之间的有限十进制数。');}
 return {points,scale:[number('pcScaleX','x乘数',.1,10),number('pcScaleY','y乘数',.1,10)],center:$('pcCenter').value==='yes',standardize:$('pcStandardize').value==='yes'};
}
function clearProbe(){$('pcProbeResult').hidden=true;$('pcProbeResult').textContent='';$('pcProbeError').textContent='';}
function invalidate(){
 state=null;currentProjection=null;$('pcResults').hidden=true;$('pcProjection').hidden=true;$('pcError').textContent='';$('pcAngleError').textContent='';clearProbe();
 for(let i=1;i<=4;i++)$('pcStage'+i).hidden=true;
 $('pcNext').disabled=false;$('pcAll').disabled=false;$('pcStatus').textContent='配置已编辑，旧统计、方向和投影全部隐藏。下一步从当前训练点重新计算。';
}
function scatter(proj){
 const points=state.prepared.points,all=points.concat(proj.reconstructed,[[0,0]]);
 let loX=Math.min(...all.map(p=>p[0])),hiX=Math.max(...all.map(p=>p[0])),loY=Math.min(...all.map(p=>p[1])),hiY=Math.max(...all.map(p=>p[1]));
 const dx=Math.max(1e-6,hiX-loX),dy=Math.max(1e-6,hiY-loY),padding=Math.max(dx,dy,.1)*.15;
 loX-=padding;hiX+=padding;loY-=padding;hiY+=padding;
 const ratio=Math.min(570/(hiX-loX),330/(hiY-loY)),mx=(loX+hiX)/2,my=(loY+hiY)/2;
 const x=v=>380+(v-mx)*ratio,y=v=>235-(v-my)*ratio,extent=Math.max(hiX-loX,hiY-loY)*3;
 let s='<defs><clipPath id="pcPlotClip"><rect x="85" y="65" width="590" height="340"/></clipPath></defs><path d="M85 65V405H675" fill="none" stroke="#adbed4"/>';
 for(let i=0;i<=4;i++){const vx=mx+(i/4-.5)*590/ratio,vy=my+(i/4-.5)*340/ratio;s+='<text text-anchor="middle" x="'+x(vx)+'" y="425">'+axis(vx)+'</text><text text-anchor="end" x="76" y="'+(y(vy)+4)+'">'+axis(vy)+'</text>';}
 s+='<g clip-path="url(#pcPlotClip)">';
 if(proj.dimensions===1){
  const best=state.eigen.vectors[0],u=proj.axis;
  s+='<path d="M'+x(-best[0]*extent)+' '+y(-best[1]*extent)+'L'+x(best[0]*extent)+' '+y(best[1]*extent)+'" stroke="#9eacc0" stroke-dasharray="6 5"/>';
  s+='<path d="M'+x(-u[0]*extent)+' '+y(-u[1]*extent)+'L'+x(u[0]*extent)+' '+y(u[1]*extent)+'" stroke="#3866d9" stroke-width="1.8"/>';
 }
 points.forEach((p,i)=>{const q=proj.reconstructed[i];s+='<path d="M'+x(p[0])+' '+y(p[1])+'L'+x(q[0])+' '+y(q[1])+'" stroke="#b87747" stroke-width="'+(i===0?3:1)+'" stroke-dasharray="3 3" /><rect x="'+(x(q[0])-4)+'" y="'+(y(q[1])-4)+'" width="8" height="8" fill="#188778"/><circle cx="'+x(p[0])+'" cy="'+y(p[1])+'" r="5" fill="#3866d9" stroke="white"><title>P'+(i+1)+' '+esc(vec(p))+' → '+esc(vec(q))+'</title></circle><text x="'+(x(p[0])+8)+'" y="'+(y(p[1])-8)+'">P'+(i+1)+'</text>';});
 s+='</g><text x="85" y="27">输入蓝圆 / 重构绿方；当前轴蓝线 / 第一主轴灰虚线</text><text x="85" y="48">分析空间 · 两轴每单位等长；保留'+proj.dimensions+'维</text><text x="85" y="454">分析坐标1 →，分析坐标2 ↑；误差虚线对应当前SSE</text>';
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 740 475" role="img" aria-label="当前分析点与正交投影重构">'+s+'</svg>';
}
function curve(proj){
 const samples=Array.from({length:37},(_,i)=>({angle:i*5,sse:M.project(state,i*5,1).sse}));
 const max=Math.max(.001,...samples.map(p=>p.sse))*1.1,x=a=>70+a/180*600,y=v=>240-v/max*170;
 let s='<path d="M70 60V240H680" fill="none" stroke="#adbed4"/>';
 for(let i=0;i<=4;i++){const v=max*i/4;s+='<path d="M70 '+y(v)+'H680" stroke="#e7edf5"/><text x="5" y="'+(y(v)+4)+'">'+axis(v)+'</text>';}
 for(const a of [0,45,90,135,180])s+='<text text-anchor="middle" x="'+x(a)+'" y="261">'+a+'°</text>';
 s+='<polyline points="'+samples.map(p=>x(p.angle)+','+y(p.sse)).join(' ')+'" fill="none" stroke="#3866d9" stroke-width="2"/>';
 const hasBest=!state.eigen.zeroSpread&&state.eigen.unique;
 const bestAngle=state.eigen.angle,bestSse=hasBest?M.project(state,bestAngle,1).sse:null;
 if(hasBest)s+='<circle cx="'+x(bestAngle)+'" cy="'+y(bestSse)+'" r="8" stroke="#326b9d" fill="none"/>';
 s+='<circle cx="'+x(proj.angle)+'" cy="'+y(proj.sse)+'" r="5" fill="#b87747"/><text x="70" y="27">一维重构SSE / 轴角度；橙点为当前角度'+(hasBest?' · 第一主轴 '+fmt(bestAngle)+'° SSE='+fmt(bestSse):'')+'</text><text x="70" y="292">同一训练变换与输入，逐5°计算；表中保留当前角度的实际值</text>';
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 740 310" role="img" aria-label="旋转一维单位轴的实际重构误差">'+s+'</svg>';
}
function view(){
 const dimensions=Number($('pcDims').value);
 if(!Number.isInteger(dimensions)||dimensions<0||dimensions>2)throw new Error('保留维数须为0、1或2。');
 return {dimensions,angle:dimensions===1?number('pcAngle','轴角度',0,180):0};
}
function project(){
 if(!state||state.stage<4)return;
 currentProjection=null;$('pcProjection').hidden=true;$('pcAngleError').textContent='';clearProbe();
 const dims=Number($('pcDims').value);
 ['pcAngle','pcSlider','pcBest','pcPerpendicular'].forEach(id=>$(id).disabled=dims!==1);
 try{
  const v=view(),p=M.project(state,v.angle,v.dimensions);currentProjection=p;
  $('pcMetrics').textContent='保留 '+p.dimensions+' 维'+(p.dimensions===1?'，轴角度 θ = '+fmt(p.angle)+'°':'')+'；保留能量 '+fmt(p.retainedEnergy)+' / 总能量 '+fmt(p.totalEnergy)+'，'+(state.config.center?'解释方差比例':'原点能量比例')+' = '+fmt(p.ratio)+'。分析空间 SSE='+fmt(p.sse)+'（每样本均值 SSE / '+state.prepared.points.length+' = '+fmt(p.mse)+'，每元素 MSE = '+fmt(p.mse/2)+'）；保留坐标去均值后的样本方差和 = '+fmt(p.trueVariance)+'；恢复原单位后的 SSE = '+fmt(p.originalErrors.reduce((a,b)=>a+b,0))+'。';
  $('pcScatter').innerHTML=scatter(p);
  $('pcProjectionTable').innerHTML=table(['样本','分析坐标','保留坐标 z','分析空间重构','还原原单位','分析误差²','原单位误差²'],state.prepared.points.map((row,i)=>['P'+(i+1),vec(row),'['+p.scores[i].slice(0,p.dimensions).map(fmt).join(', ')+']',vec(p.reconstructed[i]),vec(p.restored[i]),fmt(p.errors[i]),fmt(p.originalErrors[i])]));
  $('pcCurveArea').hidden=p.dimensions!==1;if(p.dimensions===1)$('pcCurve').innerHTML=curve(p);
  $('pcProjection').hidden=false;
 }catch(e){$('pcAngleError').textContent=e.message;}
}
function best(perp=false){
 if(!state||state.stage<4||Number($('pcDims').value)!==1)return;
 const angle=(state.eigen.angle+(perp?90:0))%180;
 $('pcAngle').value=String(angle);$('pcSlider').value=String(angle);project();
}
function render(){
 $('pcResults').hidden=false;$('pcNext').disabled=state.done;$('pcAll').disabled=state.done;
 $('pcStatus').textContent='已完成 '+state.stage+'/4 阶段：'+['尚未计算','训练预处理','计算散度矩阵','求正交主方向','投影与重构'][state.stage]+'。'+(state.done?'拟合阶段已完成，可在下方自由旋转投影轴或切换维数。':'可继续点击计算下一阶段。');
 for(let i=1;i<=4;i++)$('pcStage'+i).hidden=state.stage<i;
 if(state.stage>=1){
  const p=state.prepared;
  $('pcPreprocess').textContent='训练样本数 n = '+p.raw.length+'；缩放后均值 = '+vec(p.mean)+'；减去平移量 offset = '+vec(p.offset)+'；样本标准差 std = '+vec(p.std)+'，实际除数 = '+vec(p.divisors)+'。'+(state.config.center?'已完成中心化（减去训练均值）。':'未中心化对照：下面的矩阵保留均值偏移。')+(p.zeroStd.some(Boolean)?' 第 '+p.zeroStd.flatMap((zero,j)=>zero?[j+1]:[]).join('、')+' 列为常量（标准差 0），除数按约定取 1。':'');
  $('pcData').innerHTML=table(['样本','原坐标','缩放后坐标','分析坐标'],p.raw.map((row,i)=>['P'+(i+1),vec(row),vec(p.scaled[i]),vec(p.points[i])]));
 }
 if(state.stage>=2){
  const a=state.moments,n=state.prepared.points.length;
  $('pcMatrixNote').textContent=(state.config.center?'中心化样本协方差 C':'缩放后的未中心化散度矩阵 M')+' = YᵀY / '+(n-1)+'；分析空间总能量 = '+fmt(a.totalEnergy)+'。'+(state.config.center?'矩阵迹即总样本方差。':'M 是经验原点二阶矩的 '+n+'/'+(n-1)+' 倍。以左上角为例，M₁₁ = '+fmt(a.matrix[0][0])+'，经验二阶矩为 '+fmt(a.empiricalMoment[0][0])+'。M 的迹不是样本方差之和。');
  $('pcMatrix').innerHTML=table(['矩阵','第 1 行','第 2 行'],[['YᵀY',vec(a.scatter[0]),vec(a.scatter[1])],[state.config.center?'C':'M',vec(a.matrix[0]),vec(a.matrix[1])]]);
 }
 if(state.stage>=3){
  const e=state.eigen;
  $('pcEigenNote').textContent='数值秩 = '+e.rank+'（相对容差 128 × Number.EPSILON）；第一主轴角度 = '+fmt(e.angle)+'°。'+(e.zeroSpread?'当前矩阵全零，方向不唯一，中心化解释方差比例未定义。':!e.unique?'两个特征值在容差内相等，第一主轴方向不唯一（此处取确定性参考轴）。':'两条主轴互相正交；轴向量取反（u → −u）不改变重构结果。')+(!state.config.center?' 当前方向基于未中心化的原点能量，不是中心化 PCA 主轴。':'');
  $('pcEigen').innerHTML=table(['方向','特征值','单位向量','含义'],e.values.map((v,i)=>['u'+(i+1),fmt(v),vec(e.vectors[i]),state.config.center?'该主方向的样本方差':'沿这条轴的原点能量 / (n−1)']));
 }
 if(state.stage>=4)project();
}
function advance(all){
 try{$('pcError').textContent='';if(!state)state=M.create(read());state=all?M.run(state):M.step(state);render();}
 catch(e){invalidate();$('pcError').textContent=e.message;}
}
function defaults(){
 $('pcPreset').value='default';$('pcPoints').value=M.PRESETS.default.map(p=>p.join(', ')).join('\n');$('pcCenter').value='yes';$('pcStandardize').value='no';$('pcScaleX').value='1';$('pcScaleY').value='1';$('pcDims').value='1';$('pcAngle').value='0';$('pcSlider').value='0';$('pcProbeX').value='6';$('pcProbeY').value='6';invalidate();$('pcStatus').textContent='尚未计算。先逐阶段核对训练统计，再旋转投影轴。';
}
function predict(){
 clearProbe();if(!state||state.stage<4||!currentProjection){$('pcProbeError').textContent='先得到有效投影，再计算新点。';return;}
 try{
  const v=view(),raw=[number('pcProbeX','探针x',-20,20),number('pcProbeY','探针y',-20,20)];
  if(raw.some(v=>v!==0&&Math.abs(v)<1e-6))throw new Error('探针非零坐标的绝对值须至少为10⁻⁶。');
  const p=M.probe(state,raw,v.angle,v.dimensions);
  $('pcProbeResult').textContent='新样本 '+vec(raw)+' → 经训练变换后 '+vec(p.analysisPoint)+' → 保留坐标 ['+p.scores.slice(0,v.dimensions).map(fmt).join(', ')+'] → 原单位还原 '+vec(p.restored)+'。分析误差² = '+fmt(p.error)+'，原单位误差² = '+fmt(p.errorOriginal)+'（未更新任何训练统计）。';$('pcProbeResult').hidden=false;
 }catch(e){$('pcProbeError').textContent=e.message;}
}
$('pcNext').addEventListener('click',()=>advance(false));$('pcAll').addEventListener('click',()=>advance(true));$('pcReset').addEventListener('click',defaults);
['pcPoints','pcScaleX','pcScaleY'].forEach(id=>$(id).addEventListener('input',invalidate));['pcCenter','pcStandardize'].forEach(id=>$(id).addEventListener('change',invalidate));
$('pcPreset').addEventListener('change',()=>{$('pcPoints').value=M.PRESETS[$('pcPreset').value].map(p=>p.join(', ')).join('\n');invalidate();});
$('pcAngle').addEventListener('input',()=>{$('pcSlider').value=$('pcAngle').value;project();});
$('pcAngle').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();project();}});
$('pcSlider').addEventListener('input',()=>{$('pcAngle').value=$('pcSlider').value;project();});
$('pcDims').addEventListener('change',project);$('pcBest').addEventListener('click',()=>best(false));$('pcPerpendicular').addEventListener('click',()=>best(true));
$('pcUncentered').addEventListener('click',()=>{defaults();$('pcCenter').value='no';advance(true);best();});
$('pcUnits').addEventListener('click',()=>{defaults();$('pcScaleX').value='10';advance(true);best();});
['pcProbeX','pcProbeY'].forEach(id=>{$(id).addEventListener('input',clearProbe);$(id).addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();predict();}});});
$('pcPredict').addEventListener('click',predict);defaults();
})();
