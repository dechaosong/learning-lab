(function(){
  'use strict';
  const names=['BOS','A','B','EOS'];
  const values=[[1,0],[0,1],[1,1]];
  const initial=[[0,0],[1,0],[0,1],[1,1]];
  const eta=0.5;
  function batch(answerOnly, cutEdge, W=initial) {
    const count=answerOnly?2:3;
    const rows=values.map((_,i)=>{
      const keys=values.map((_,k)=>k).filter(k=>k<=i && !(cutEdge && i===1 && k===0));
      const h=[0,1].map(d=>keys.reduce((s,k)=>s+values[k][d],0)/keys.length);
      const z=W.map(w=>w[0]*h[0]+w[1]*h[1]);
      const e=z.map(x=>Math.exp(x-Math.max(...z)));
      const sum=e.reduce((a,b)=>a+b,0);
      const p=e.map(x=>x/sum), target=i+1, use=!answerOnly || i>0;
      const g=p.map((prob,j)=>h.map(v=>use?(prob-Number(j===target))*v/count:0));
      return {keys,h,z,p,target,use,g,loss:-Math.log(p[target])};
    });
    const grad=W.map((w,j)=>w.map((_,d)=>rows.reduce((s,r)=>s+r.g[j][d],0)));
    const next=W.map((w,j)=>w.map((v,d)=>v-eta*grad[j][d]));
    const loss=rows.reduce((s,r)=>s+(r.use?r.loss:0),0)/count;
    return {rows,count,grad,next,loss};
  }
  if (typeof module!=='undefined') module.exports={batch,initial,eta};
  if (typeof document==='undefined') return;
  const $=key=>document.getElementById('tj'+key);
  const f=n=>Number(n.toFixed(4)).toString().replace('-','−');
  let row=1,j=2,d=0,applied=false;
  function render() {
    const aligned=$('Shift').value==='1', answer=$('Answer').checked, cut=$('Edge').checked;
    const {rows,count,grad,next,loss}=batch(answer,cut);
    $('Align').textContent=aligned?'左移 1 格，预测下一词':'未移位，目标就是当前词';
    $('Answer').disabled=!aligned;
    $('Rows').innerHTML=rows.map((r,i)=>`<button class="tj-row" type="button" data-row="${i}" aria-pressed="${row===i}">
      <b>${names[i]}</b><span>${r.keys.map(k=>names[k]).join(' · ')}</span>
      <b>→ ${names[aligned?r.target:i]}</b><span>${!aligned?'待对齐':r.use?f(r.loss):'忽略'}</span></button>`).join('');
    $('Calculation').hidden=!aligned;
    if(!aligned){
      $('Info').textContent='这一行能看到自己的输入。若把输入本身当成目标，就可能学会照抄，而且最后的 EOS 没被预测。拖动滑块试试。';
      return;
    }
    const r=rows[row], W=applied?next:initial;
    $('Info').textContent=`${names[row]} 行预测 ${names[r.target]}。${r.use?'计入本批 '+count+' 行直接损失的平均。':'这条损失被忽略，BOS 仍是输入。'}${row===1?'A 是提示的末词，却负责预测回答的第一个词。':''} 更新前 h = [${r.h.map(f).join(', ')}]，四个概率依次是 [${r.p.map(f).join(', ')}]。`;
    $('Weights').innerHTML=`<span>输出词 ↓</span><b>d=0</b><b>d=1</b>`+W.map((w,k)=>`<b>${names[k]}</b>`+
      w.map((v,a)=>`<button type="button" data-cell="${k}-${a}" aria-label="W[${k},${a}] = ${f(v)}" aria-pressed="${j===k&&a===d}" class="${applied?(v>initial[k][a]?'raised':v<initial[k][a]?'lowered':''):''}">${applied?(v>initial[k][a]?'↑ ':v<initial[k][a]?'↓ ':'= '):''}${f(v)}</button>`).join('')).join('');
    const terms=rows.map((x,t)=>`<div class="${t===row?'tj-selected':''}">${names[t]} → ${names[x.target]}　${!x.use?'忽略，贡献 0':`(${f(x.p[j])} − ${Number(x.target===j)}) × ${f(x.h[d])} ÷ ${count} ≈ ${f(x.g[j][d])}`}</div>`);
    $('Why').innerHTML=`<p>沿更新前的同一批数据，追踪 <strong>W[${j},${d}]</strong>（输出 ${names[j]}，分量 ${d}）。每行用“该词概率减目标指示量”，乘对应分量，再除以 ${count}。</p>${terms.join('')}
      <p>合计梯度 ≈ ${f(grad[j][d])}。更新后 W[${j},${d}] ≈ ${f(initial[j][d])} − 0.5 × (${f(grad[j][d])}) ≈ ${f(next[j][d])}。显示值有舍入。</p>`;
    $('Step').disabled=applied;
    $('Undo').disabled=!applied;
    const changes=grad.flat().filter(g=>g!==0).length;
    $('StepNote').textContent=applied?
      `已按同一批梯度更新。↑ 增大，↓ 减小，共 ${changes}/8 格改变。平均损失 ${f(loss)} → ${f(batch(answer,cut,next).loss)}。上方各行保留更新前的计算。`:
      `平均损失 ${f(loss)}。先猜 W 的哪几格会变，再点更新。切换监督或可见边会回到更新前。`;
  }
  function budget(){
    const done=$('Budget').value==='2';
    $('Output').innerHTML=`<div class="journey-seq"><span>BOS</span><span>A</span><b>B</b><b class="${done?'':'tj-skipped'}">EOS</b></div>
      <p>${done?'第 2 步生成 EOS 并停止。实际模型是否选中 EOS 还要看预测。':'第 1 步得到 B，预算用尽。灰色虚线表示下一步没有执行，无法据此判断模型是否会停止。'}</p>`;
  }
  function choose(id,attr,action) {
    $(id).addEventListener('click',e=>{
      const btn=e.target.closest('button');
      if(!btn) return;
      action(btn.dataset[attr]);
      render();
      $(id).querySelector('[aria-pressed="true"]').focus({preventScroll:true});
    });
  }
  choose('Rows','row',v=>{row=Number(v);});
  choose('Weights','cell',v=>{[j,d]=v.split('-').map(Number);});
  for(const id of ['Shift','Answer','Edge']) $(id).addEventListener('input',()=>{
    applied=false;
    if(id==='Edge') row=1;
    render();
  });
  $('Step').onclick=()=>{applied=true;render();};
  $('Undo').onclick=()=>{applied=false;render();};
  $('Budget').onchange=budget;
  $('Reset').onclick=()=>{
    $('Budget').value='1'; $('Answer').checked=true; $('Edge').checked=false; $('Shift').value='0';
    row=1; j=2; d=0; applied=false; render(); budget();
  };
  render(); budget();
})();
