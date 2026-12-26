(function(){
  'use strict';
  const $ = id => document.getElementById('warm'+id);
  function bind(keys, draw) {
    if (!$(keys[0])) return;
    keys.forEach(key=>$(key).addEventListener('change',draw));
    draw();
  }
  bind(['Conditional'],()=>{
    const p=Number($('Conditional').value), hits=p*4;
    $('Coin').innerHTML=`<p>第一枚 → 正面 4/8，背面 4/8 到此停止</p>
      <div class="warm-line"><b style="flex:${hits}">正正</b><span style="flex:${4-hits}">正反</span><i style="flex:4">第一枚反面</i></div>
      <p>前四格中有 ${hits} 格再中。P(正正) = 0.5 × ${p} = ${p/2}。<br>ln(0.5) + ln(${p}) = ln(${p/2}) ≈ ${Math.log(p/2).toFixed(3)}。</p>`;
  });
  bind(['Query'],()=>{
    const q=[[1,1],[2,0],[0,2]][Number($('Query').value)];
    const ex=q.map(x=>Math.exp(x/Math.sqrt(2)));
    const w=ex.map(v=>v/(ex[0]+ex[1]));
    $('Values').innerHTML=`<p>qKᵀ = [${q.join(', ')}] → 除以 √2 → Softmax</p>
      <div class="warm-line"><b style="flex:${w[0]}">V₁</b><span style="flex:${w[1]}">V₂</span></div>
      <p>输出 ≈ ${w[0].toFixed(3)} × 2 + ${w[1].toFixed(3)} × 8 ≈ ${(w[0]*2+w[1]*8).toFixed(2)}。图中长度表示权重。</p>`;
  });
  bind(['Route','Clean'],()=>{
    const key=$('Route').value, old=$('Clean').checked?null:-5;
    const grad={live:3,zero:0,cut:null,freeze:null}[key];
    const sum=grad===null?old:(old??0)+grad;
    const value=2-0.1*(sum??0);
    $('Update').innerHTML=`<p>旧值 ${old??'None'}　→　本批 ${grad??'无新梯度'}　→　梯度缓冲 ${sum??'None'}</p>
      <div class="warm-axis"><b style="left:${(value-1.5)*100}%"></b></div>
      <p>中线 w=2。${sum===null?'优化器跳过该参数。':`w ← 2 − 0.1 × (${sum}) = ${value.toFixed(1)}。`}
      ${old!==null?'旧梯度仍参与了本次更新。':grad===0?'梯度为数值零，优化器仍执行这一步。':''}</p>`;
  });
})();
