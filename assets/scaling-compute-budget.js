(function(root){
  'use strict';
  if(typeof document==='undefined')return;
  const C=root.ScalingComputeBudget,$=id=>document.getElementById(id),keys=Object.keys(C.DEFAULT);
  let frozen=null,stage=0;
  const f=x=>Number(x.toPrecision(7)).toString();
  function clearProbe(){ $('scProbeResult').hidden=true;$('scProbeResult').textContent='';$('scProbeError').textContent=''; }
  function clearCompare(){ $('scCompareResult').hidden=true;$('scCompareResult').textContent='';$('scCompareError').textContent=''; }
  function invalidate(){frozen=null;stage=0;$('scResults').hidden=true;$('scError').textContent='';$('scStatus').textContent='0/4 · 输入未冻结或已编辑；旧曲线、候选、最优和对照已隐藏。';$('scNext').disabled=false;$('scAll').disabled=false;clearProbe();clearCompare();}
  function read(){const p={};keys.forEach(k=>p[k]=$('sc-'+k).value);return p;}
  function describe(p){return 'n='+f(p.n)+' B参数；d='+f(p.d)+' B训练Token；D/N='+f(p.ratio)+' Token/参数；假定L='+f(p.loss)+' nat/Token';}
  function table(rows){return '<table class="matrix-table"><caption>每行都由当前公式重新计算；这是连续架构教学候选，不是已训练模型</caption><thead><tr><th>n（B参数）</th><th>d（B训练Token）</th><th>D/N</th><th>参数项</th><th>数据项</th><th>L（nat/Token）</th><th>训练 / 推理 / 总计算量（×10¹⁸ FLOPs）</th><th>未用预算</th></tr></thead><tbody>'+rows.map(p=>'<tr><td>'+f(p.n)+'</td><td>'+f(p.d)+'</td><td>'+f(p.ratio)+'</td><td>'+f(p.model)+'</td><td>'+f(p.data)+'</td><td>'+f(p.loss)+'</td><td>'+f(p.training)+' / '+f(p.inference)+' / '+f(p.total)+'</td><td>'+f(p.unused)+'</td></tr>').join('')+'</tbody></table>';}
  function plot(q){
    const rows=q.curve,o=q.optimum,all=rows.concat([o]),ys=all.map(p=>p.loss),min=Math.min(...ys),max=Math.max(...ys),pad=Math.max(.05,(max-min)*.08),ylo=Math.max(0,min-pad),yhi=max+pad;
    const x=n=>q.hi===q.lo?400:70+660*(Math.log(n)-Math.log(q.lo))/(Math.log(q.hi)-Math.log(q.lo)),y=l=>245-185*(l-ylo)/(yhi-ylo);
    const ticks=q.lo===q.hi?[q.lo]:[q.lo,Math.sqrt(q.lo*q.hi),q.hi];
    return '<svg viewBox="0 0 800 325" role="img" aria-label="横轴n为十亿参数，对数刻度；纵轴合成损失为nat每Token，线性刻度；蓝线为'+q.curve.length+'个即时计算点，蓝点为'+q.candidates.length+'个候选，绿点为连续约束最优，橙框为区间端点"><path d="M70 45V245H730" fill="none" stroke="#637a90"/>'+[ylo,(ylo+yhi)/2,yhi].map(v=>'<path d="M70 '+y(v)+'H730" stroke="#d9e5ed"/><text x="4" y="'+(y(v)+4)+'">'+f(v)+'</text>').join('')+'<polyline points="'+rows.map(p=>x(p.n).toFixed(3)+','+y(p.loss).toFixed(3)).join(' ')+'" fill="none" stroke="#3866d9" stroke-width="3"/>'+q.candidates.map(p=>'<circle cx="'+x(p.n)+'" cy="'+y(p.loss)+'" r="4" fill="#3866d9"/>').join('')+q.bounds.map(p=>'<rect x="'+(x(p.n)-6)+'" y="'+(y(p.loss)-6)+'" width="12" height="12" fill="none" stroke="#b46d24" stroke-width="2"/>').join('')+'<circle cx="'+x(o.n)+'" cy="'+y(o.loss)+'" r="7" fill="#188778" stroke="white" stroke-width="2"/>'+ticks.map(v=>'<text text-anchor="middle" x="'+x(v)+'" y="271">'+f(v)+'</text>').join('')+'<text x="70" y="25">L（nat/Token）· 线性轴，显示范围 '+f(ylo)+'—'+f(yhi)+'</text><text text-anchor="middle" x="400" y="299">n=N/10⁹（B参数）· 对数轴，同距离表示相同倍数</text><text x="70" y="319">蓝线/点：本轮计算；绿色：连续最优；橙框：端点。纵轴不一定从0开始。</text></svg>';
  }
  function render(){const q=frozen,p=q.input,o=q.optimum;$('scResults').hidden=false;for(let i=1;i<=4;i++)$('scStage'+i).hidden=i>stage;
    $('scFrozen').textContent='已冻结：c='+f(p.c)+' ×10¹⁸ FLOPs；q='+f(p.q)+' B后续推理Token；n∈['+f(p.nMin)+','+f(p.nMax)+']，d∈['+f(p.dMin)+','+f(p.dMax)+']。L='+f(p.E)+'+'+f(p.A)+'/n^'+f(p.alpha)+'+'+f(p.B)+'/d^'+f(p.beta)+'。全部为假定合成模型，无实测拟合。';
    $('scUnits').textContent='N=n×10⁹参数；D=d×10⁹训练Token；Q=q×10⁹推理Token。训练=6nd，推理=2nq，总计=6nd+2nq（均为×10¹⁸ FLOPs）。最小方案需'+f(C.cost(p.nMin,p.dMin,p.q).total)+'，当前预算'+f(p.c)+'。';
    $('scFeasible').textContent='在预算上限内n∈['+f(q.lo)+','+f(q.hi)+']。每个n取d=min(d上界, c/(6n)−q/3)，不会为了画等预算线越过D上界。9个对数等距候选（单点区间只算1个）；按未舍入损失选最佳。';
    $('scRows').innerHTML=table(q.candidates);
    $('scBest').textContent='连续约束最优：'+describe(o)+'。方法：'+q.method+'；活跃约束：'+q.active.join('、')+'。参数项='+f(o.model)+'，数据项='+f(o.data)+'；实际花费='+f(o.total)+'，未用预算='+f(o.unused)+' ×10¹⁸ FLOPs。';
    $('scGrid').textContent='网格最佳：'+describe(q.gridBest)+'；相对连续最优的损失差='+f(Math.max(0,q.gridBest.loss-o.loss))+' nat/Token。左端点：'+describe(q.bounds[0])+'；右端点：'+describe(q.bounds[1])+'。候选表和图的显示做了舍入，最优计算使用完整Double。';
    $('scCurve').innerHTML=plot(q)+`<p>训练 <meter value="${o.training}" max="${p.c}"></meter> ${f(o.training)}　推理 <meter value="${o.inference}" max="${p.c}"></meter> ${f(o.inference)}（均以总预算为满格）</p>`;
    $('scLifecycle').textContent='最优方案训练='+f(o.training)+'、后续推理='+f(o.inference)+'、合计='+f(o.total)+' ×10¹⁸ FLOPs。q在所有候选间固定；把Q=0的训练最优直接搬到Q>0的同一总预算可能超支。推理2NQ只算dense权重主项，未计Attention/KV与服务约束。';
    $('scTime').textContent='教学硬件假设：'+p.gpus+'张GPU × 每张'+f(p.peak)+' TFLOP/s峰值 × 综合有效比例'+f(p.util)+'。最优方案训练时间估算≈'+f(q.trainHours)+'小时，GPU小时≈'+f(q.gpuHours)+'。这是C_train/(G×P×η)，不是硬件测速、价格、TTFT或吞吐实测。η须与该硬件、精度、批量和通信条件实测校准；显存是否能放下仍未知。';
    $('scStatus').textContent=stage+'/4 · 假定模型的本地真实重算；只揭示计算步骤，不执行语言模型训练。';$('scNext').disabled=stage===4;$('scAll').disabled=stage===4;
  }
  function reveal(all){try{if(!frozen)frozen=C.analyze(read());$('scError').textContent='';stage=all?4:Math.min(4,stage+1);render();}catch(e){invalidate();$('scError').textContent=e.message;}}
  function preset(changes){for(const k of keys)$('sc-'+k).value=String(changes[k]===undefined?C.DEFAULT[k]:changes[k]);invalidate();reveal(true);}
  keys.forEach(k=>$('sc-'+k).addEventListener('input',invalidate));
  ['scProbeN','scProbeD'].forEach(id=>$(id).addEventListener('input',clearProbe));
  $('scNext').addEventListener('click',()=>reveal(false));$('scAll').addEventListener('click',()=>reveal(true));
  $('scReset').addEventListener('click',()=>{for(const k of keys)$('sc-'+k).value=String(C.DEFAULT[k]);$('scProbeN').value='10';$('scProbeD').value='10';invalidate();});
  $('scInfer').addEventListener('click',()=>preset({q:100}));$('scDataCap').addEventListener('click',()=>preset({dMax:10}));$('scUnequal').addEventListener('click',()=>preset({alpha:.3,beta:.7}));$('scSmallBudget').addEventListener('click',()=>preset({c:.1}));$('scSurplus').addEventListener('click',()=>preset({c:1000000}));
  $('scProbe').addEventListener('click',()=>{clearProbe();try{if(!frozen)throw Error('请先冻结主实验输入');const v=C.probe(frozen,$('scProbeN').value,$('scProbeD').value);$('scProbeResult').textContent='独立候选：'+describe(v)+'；训练='+f(v.training)+'、推理='+f(v.inference)+'、总计算量='+f(v.total)+' ×10¹⁸ FLOPs。'+(v.feasible?'在预算内；与最优损失差='+f(v.loss-frozen.optimum.loss)+'。':'预算超支='+f(v.total-frozen.input.c)+'；不能作为本轮可行选择。')+' 主实验、网格和步数不变。';$('scProbeResult').hidden=false;}catch(e){$('scProbeError').textContent=e.message;}});
  $('scCompare').addEventListener('click',()=>{clearCompare();try{if(!frozen)throw Error('请先冻结主实验输入');const b=C.comparison(frozen),cost=C.cost(b.optimum.n,b.optimum.d,frozen.input.q);$('scCompareResult').textContent='独立对照：保持同一c、系数和范围，仅忽略后续推理（q=0）。训练最优：'+describe(b.optimum)+'。再补上本轮q='+f(frozen.input.q)+'后，总计算量='+f(cost.total)+' ×10¹⁸ FLOPs，'+(cost.total>frozen.input.c*(1+2e-12)?'超过同一总预算。':'仍在同一总预算内。')+' 旧点训练 '+f(cost.training)+'、推理 '+f(cost.inference)+'，重算后训练 '+f(frozen.optimum.training)+'、推理 '+f(frozen.optimum.inference)+'。';$('scCompareResult').hidden=false;}catch(e){$('scCompareError').textContent=e.message;}});
  invalidate();
})(typeof globalThis!=='undefined'?globalThis:window);
