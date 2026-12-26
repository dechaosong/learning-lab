(function(root){'use strict';const sigmoid=x=>x>=0?1/(1+Math.exp(-x)):Math.exp(x)/(1+Math.exp(x));
function rnn(xs,w=.8,u=.5,h0=0){if(!Array.isArray(xs)||!xs.length||xs.length>40||xs.some(x=>!Number.isFinite(x)||Math.abs(x)>10)||![w,u,h0].every(Number.isFinite)||Math.abs(w)>3||Math.abs(u)>3||Math.abs(h0)>1)throw Error('序列1–40项且|x|≤10，|w/u|≤3，|h₀|≤1');let h=h0;const rows=xs.map((x,t)=>{const previous=h,a=w*h+u*x;h=Math.tanh(a);return {t:t+1,x,previous,a,h,local:w*(1-h*h)};});let adj=1;for(let i=rows.length-1;i>=0;i--){rows[i].terminalGradient=adj;adj*=rows[i].local;}return {rows,dhLastDh0:adj};}
function lstm(x,h,c){const f=sigmoid(.5*h+.4*x+1),i=sigmoid(-.3*h+.6*x),o=sigmoid(.2*h+.5*x),g=Math.tanh(.7*x+.2*h);const nextC=f*c+i*g;return {f,i,o,g,c:nextC,h:o*Math.tanh(nextC)};}
function gru(x,h){const r=sigmoid(.4*x+.3*h),z=sigmoid(.2*x+.5*h),n=Math.tanh(.6*x+r*(.8*h+.1));return {r,z,n,h:(1-z)*n+z*h};}
// Hold the forward values fixed. Detach only h1, leaving the direct cell path intact.
function twoStepPaths(detach=false){
  const w=.8,h0=.5,[a,b]=rnn([1,0],w,.5,h0).rows;
  const direct=(1-b.h*b.h)*a.h;
  const throughH=detach?0:b.local*(1-a.h*a.h)*h0;
  const first=lstm(1,h0,0),second=lstm(0,first.h,first.c);
  const {f,i,g}=second;
  const dc2dh1=.5*f*(1-f)*first.c-.3*i*(1-i)*g+.2*i*(1-g*g);
  const viaGates=detach?0:dc2dh1*first.o*(1-Math.tanh(first.c)**2);
  return [
    {start:a.h,end:b.h,direct,via:throughH,total:direct+throughH},
    {start:first.c,end:second.c,direct:f,via:viaGates,total:f+viaGates}
  ];
}
const api={sigmoid,rnn,lstm,gru,twoStepPaths};root.RNNLab=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;if(typeof document==='undefined')return;const $=id=>document.getElementById(id);let count=1,total=1;const fmt=(v,col)=>typeof v!=='number'?String(v):col===0||Number.isInteger(v)?String(v===0?0:v):Number(v.toPrecision(6)).toString();function table(id,heads,rows){const t=document.createElement('table'),thead=document.createElement('thead'),hr=document.createElement('tr'),tbody=document.createElement('tbody');t.className='matrix-table';for(const h of heads){const th=document.createElement('th');th.setAttribute('scope','col');th.textContent=String(h);hr.append(th);}thead.append(hr);for(const row of rows){const tr=document.createElement('tr');row.forEach((value,col)=>{const td=document.createElement('td');td.textContent=fmt(value,col);tr.append(td);});tbody.append(tr);}t.append(thead,tbody);$(id).replaceChildren(t);}
function showPaths(){
  const detach=$('detachFirst').checked;
  const [r,l]=twoStepPaths(detach);
  $('pathVia').setAttribute('stroke-dasharray',detach?'5 4':'none');
  $('pathLegend').textContent=detach?'经 h₁ 的反向路径已断开':'两条路径的梯度相加';
  $('directRnn').textContent=r.direct.toFixed(5);
  $('directCell').textContent=l.direct.toFixed(5);
  $('viaRnn').textContent=r.via.toFixed(5);
  $('viaCell').textContent=l.via.toFixed(5);
  table('pathTable',['求导目标','第一步状态','第二步状态','直接贡献','经 h₁ 的贡献','合计'],[
    ['∂h₂/∂w',r.start,r.end,'w → h₂  '+fmt(r.direct,1),'w → h₁ → h₂  '+fmt(r.via,1),r.total],
    ['d c₂ / d c₁',l.start,l.end,'c₁ → c₂  '+fmt(l.direct,1),'c₁ → h₁ → c₂  '+fmt(l.via,1),l.total]
  ]);
  $('pathStatus').textContent=detach?'两行前向值都不变。现在只剩第二步直接使用 w 的贡献与遗忘门 f₂ 的直通贡献。':'两路都参与求导。先预测断开 h₁ 后哪一列会变为零，再勾选验证。';
}
$('detachFirst').addEventListener('change',showPaths);
$('pathsReset').addEventListener('click',()=>{$('detachFirst').checked=false;showPaths();});
showPaths();
function render(){try{const parts=$('rnnX').value.split(',');if(parts.some(x=>!x.trim()))throw Error('输入序列不可留空');const xs=parts.map(Number),result=rnn(xs,Number($('rnnW').value||NaN),.5,Number($('rnnH').value||NaN));total=xs.length;count=Math.max(1,Math.min(count,total));$('rnnStep').disabled=count>=total;const visible=result.rows.slice(0,count),last=visible.at(-1);table('rnnTable',['t','输入 xₜ','前态 hₜ₋₁','激活前 aₜ','隐藏态 hₜ','局部导数 ∂hₜ/∂hₜ₋₁','末态导数 ∂h末/∂hₜ（T = '+total+'）'],visible.map(r=>[r.t,r.x,r.previous,r.a,r.h,r.local,r.terminalGradient]));let h=Number($('rnnH').value),c=0;const gated=[];for(const x of xs.slice(0,count)){const l=lstm(x,h,c);gated.push([gated.length+1,l.f,l.i,l.o,l.g,l.c,l.h]);h=l.h;c=l.c;}table('rnnLSTM',['t','遗忘门 f','输入门 i','输出门 o','候选值 g','细胞态 c','隐藏态 h'],gated);h=Number($('rnnH').value);table('rnnGRU',['t','重置门 r','更新门 z','候选值 n','隐藏态 h'],xs.slice(0,count).map((x,i)=>{const g=gru(x,h);h=g.h;return [i+1,g.r,g.z,g.n,g.h];}));$('rnnStatus').textContent=`展示 ${visible.length}/${xs.length} 步；完整序列 ∂h末/∂h₀ = ${result.dhLastDh0.toExponential(6)}（反向列始终针对完整序列末端 T = ${xs.length}，而非当前展开前缀）。当前 h = ${fmt(last.h,1)}。`;$('rnnError').textContent='';$('rnnResult').hidden=false;}catch(e){$('rnnError').textContent=e.message;$('rnnResult').hidden=true;$('rnnStep').disabled=true;}}
$('rnnStep').addEventListener('click',()=>{if(count<total){count++;render();}});$('rnnAll').addEventListener('click',()=>{count=40;render();});$('rnnReset').addEventListener('click',()=>{count=1;render();});$('rnnDefault').addEventListener('click',()=>{$('rnnX').value='1,0,0,0,0,0';$('rnnW').value='.8';$('rnnH').value='0';count=1;render();});for(const id of ['rnnX','rnnW','rnnH'])$(id).addEventListener('input',()=>{count=1;render();});render();
})(typeof globalThis!=='undefined'?globalThis:this);
