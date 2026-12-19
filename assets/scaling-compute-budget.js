(function(root){
  'use strict';
  if(typeof document==='undefined')return;
  const C=root.ScalingComputeBudget,$=id=>document.getElementById(id),keys=Object.keys(C.DEFAULT);
  let frozen=null,stage=0;
  const f=x=>Number(x.toPrecision(7)).toString();
  function clearProbe(){ $('scProbeResult').hidden=true;$('scProbeResult').textContent='';$('scProbeError').textContent=''; }
  function clearCompare(){ $('scCompareResult').hidden=true;$('scCompareResult').textContent='';$('scCompareError').textContent=''; }
  function invalidate(){frozen=null;stage=0;$('scResults').hidden=true;$('scError').textContent='';$('scStatus').textContent='0/4 · 输入尚未冻结或刚被编辑；旧曲线、候选表与最优点已隐藏。';$('scNext').disabled=false;$('scAll').disabled=false;clearProbe();clearCompare();}
  function read(){const p={};keys.forEach(k=>p[k]=$('sc-'+k).value);return p;}
  function describe(p){return 'n='+f(p.n)+' B参数；d='+f(p.d)+' B训练Token；D/N='+f(p.ratio)+' Token/参数；假定 L = '+f(p.loss)+' nat/Token';}
  function table(rows){return '<table class="matrix-table"><caption>每行均按当前公式即时计算（连续缩放候选，并非实际已训练的模型）</caption><thead><tr><th>n（十亿参数）</th><th>d（十亿训练 Token）</th><th>D / N</th><th>参数项</th><th>数据项</th><th>L（nat/Token）</th><th>训练 / 推理 / 总计算量（×10¹⁸ FLOPs）</th><th>未用预算</th></tr></thead><tbody>'+rows.map(p=>'<tr><td>'+f(p.n)+'</td><td>'+f(p.d)+'</td><td>'+f(p.ratio)+'</td><td>'+f(p.model)+'</td><td>'+f(p.data)+'</td><td>'+f(p.loss)+'</td><td>'+f(p.training)+' / '+f(p.inference)+' / '+f(p.total)+'</td><td>'+f(p.unused)+'</td></tr>').join('')+'</tbody></table>';}
  function plot(q){
    const rows=q.curve,o=q.optimum,all=rows.concat([o]),ys=all.map(p=>p.loss),min=Math.min(...ys),max=Math.max(...ys),pad=Math.max(.05,(max-min)*.08),ylo=Math.max(0,min-pad),yhi=max+pad;
    const x=n=>q.hi===q.lo?400:70+660*(Math.log(n)-Math.log(q.lo))/(Math.log(q.hi)-Math.log(q.lo)),y=l=>245-185*(l-ylo)/(yhi-ylo);
    const ticks=q.lo===q.hi?[q.lo]:[q.lo,Math.sqrt(q.lo*q.hi),q.hi];
    return '<svg viewBox="0 0 800 325" role="img" aria-label="横轴n为十亿参数，对数刻度；纵轴合成损失为nat每Token，线性刻度；蓝线为'+q.curve.length+'个即时计算点，蓝点为'+q.candidates.length+'个候选，绿点为连续约束最优，橙框为区间端点"><path d="M70 45V245H730" fill="none" stroke="#637a90"/>'+[ylo,(ylo+yhi)/2,yhi].map(v=>'<path d="M70 '+y(v)+'H730" stroke="#d9e5ed"/><text x="4" y="'+(y(v)+4)+'">'+f(v)+'</text>').join('')+'<polyline points="'+rows.map(p=>x(p.n).toFixed(3)+','+y(p.loss).toFixed(3)).join(' ')+'" fill="none" stroke="#3866d9" stroke-width="3"/>'+q.candidates.map(p=>'<circle cx="'+x(p.n)+'" cy="'+y(p.loss)+'" r="4" fill="#3866d9"/>').join('')+q.bounds.map(p=>'<rect x="'+(x(p.n)-6)+'" y="'+(y(p.loss)-6)+'" width="12" height="12" fill="none" stroke="#b46d24" stroke-width="2"/>').join('')+'<circle cx="'+x(o.n)+'" cy="'+y(o.loss)+'" r="7" fill="#188778" stroke="white" stroke-width="2"/>'+ticks.map(v=>'<text text-anchor="middle" x="'+x(v)+'" y="271">'+f(v)+'</text>').join('')+'<text x="70" y="25">L（nat/Token）· 线性轴，显示范围 '+f(ylo)+'—'+f(yhi)+'</text><text text-anchor="middle" x="400" y="299">n=N/10⁹（B参数）· 对数轴，同距离表示相同倍数</text><text x="70" y="319">蓝线/点：本轮计算；绿色：连续最优；橙框：端点。纵轴不一定从0开始。</text></svg>';
  }
  function render(){const q=frozen,p=q.input,o=q.optimum;$('scResults').hidden=false;for(let i=1;i<=4;i++)$('scStage'+i).hidden=i>stage;
    $('scFrozen').textContent='已冻结条件：c = '+f(p.c)+' × 10¹⁸ FLOPs；q = '+f(p.q)+' B 后续推理 Token；n ∈ ['+f(p.nMin)+', '+f(p.nMax)+']，d ∈ ['+f(p.dMin)+', '+f(p.dMax)+']。损失模型 L = '+f(p.E)+' + '+f(p.A)+'/n^'+f(p.alpha)+' + '+f(p.B)+'/d^'+f(p.beta)+'（假定教学曲线）。';
    $('scUnits').textContent='换算关系：N = n × 10⁹ 参数，D = d × 10⁹ 训练 Token，Q = q × 10⁹ 推理 Token。训练约 6nd、推理约 2nq、合计 6nd + 2nq（单位均为 10¹⁸ FLOPs）。可行范围内的最小方案至少需要 '+f(C.cost(p.nMin,p.dMin,p.q).total)+'，当前总预算为 '+f(p.c)+'。';
    $('scFeasible').textContent='在当前预算约束下，可行的参数规模范围为 n ∈ ['+f(q.lo)+', '+f(q.hi)+']。每个 n 取 d = min(d 上界, c / (6n) − q / 3)，确保不超过数据上限。下方列出 '+q.candidates.length+' 个对数等距候选（按未舍入的精确损失挑选最佳）。';
    $('scRows').innerHTML=table(q.candidates);
    $('scBest').textContent='连续约束最优：'+describe(o)+'。求解方式：'+q.method+'；活跃约束：'+q.active.join('、')+'。参数项 = '+f(o.model)+'，数据项 = '+f(o.data)+'；实际花费 = '+f(o.total)+'，未用预算='+f(o.unused)+' × 10¹⁸ FLOPs。';
    $('scGrid').textContent='离散网格最佳：'+describe(q.gridBest)+'；与连续最优的损失差 = '+f(Math.max(0,q.gridBest.loss-o.loss))+' nat/Token。左端点：'+describe(q.bounds[0])+'；右端点：'+describe(q.bounds[1])+'。表格与曲线仅在显示时做了舍入，内部求解全程使用双精度浮点。';
    $('scCurve').innerHTML=plot(q)+`<p>训练 <meter value="${o.training}" max="${p.c}"></meter> ${f(o.training)}　推理 <meter value="${o.inference}" max="${p.c}"></meter> ${f(o.inference)}（均以总预算为满格）</p>`;
    $('scLifecycle').textContent='最优方案中，训练消耗 '+f(o.training)+'、后续推理消耗 '+f(o.inference)+'、合计 '+f(o.total)+' × 10¹⁸ FLOPs。所有候选对比时固定相同的推理总量 q；若直接把忽略推理时的训练最优拿来跑同样的 q，往往会超出总预算。注意 2NQ 只估算稠密矩阵前向主项，未计入注意力、KV Cache 与服务延迟约束。';
    $('scTime').textContent='硬件条件假设：'+p.gpus+' 张 GPU × 单卡峰值 '+f(p.peak)+' TFLOP/s × 综合有效利用率 '+f(p.util)+'。按 C_train / (G × P × η) 粗估，最优方案训练时间约 '+f(q.trainHours)+'小时（约 '+f(q.gpuHours)+' GPU 小时）。真实耗时还取决于精度、通信、批量以及显存是否容纳得下。';
    $('scStatus').textContent=stage+'/4 · 已按当前假设公式实时完成本地计算。';$('scNext').disabled=stage===4;$('scAll').disabled=stage===4;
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
