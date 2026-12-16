(function(){
'use strict';
const panel=document.getElementById('dataMixtureLab');if(!panel)return;
const $=id=>document.getElementById(id),core=window.DataMixture;
let applied=false;
function render(){
 const weights=applied?core.update(core.example).weights:core.example.prior;
 const labels=['域 A','域 B','域 C'],colors=['#3866d9','#188778','#b96532'];let x=80;
 const bars=weights.map((weight,i)=>{const width=600*weight,left=x;x+=width;return `<rect x="${left}" y="94" width="${width}" height="54" fill="${colors[i]}"/><text x="${left+width/2}" y="126" text-anchor="middle" style="fill:white">${labels[i]}：${Math.round(weight*120)} 次</text><text x="${left+width/2}" y="174" text-anchor="middle">${(weight*100).toFixed(1)}%</text>`;}).join('');
 $('dmDiagram').innerHTML=`<svg viewBox="0 0 760 215" role="img" aria-labelledby="dmTitle dmDesc"><title id="dmTitle">固定 120 个 token 读取预算的${applied?'一步重分配':'初始均匀分配'}</title><desc id="dmDesc">${labels.map((label,i)=>label+' '+Math.round(weights[i]*120)+' 次').join('，')}。三域总和仍为 120 次。</desc><text x="380" y="32" text-anchor="middle">${applied?'excess loss → 指数更新 → 归一化':'初始配比：三域各 1/3'}</text><text x="380" y="63" text-anchor="middle">总预算 120 次 token 读取 · 整条宽度不变</text>${bars}<text class="m-small" x="380" y="203" text-anchor="middle">按比例展示期望读取次数；不是新增唯一文本。</text></svg>`;
 $('dmResult').textContent=applied?'A 与 C 各让出 10 次，B 从 40 次变为 60 次。A 的原始 loss 最大（4），但相对 reference 没有差额，因此没有被优先加权。':'先预测：A 的原始 loss 最大，B 的 excess loss 最大。点击一次更新，观察哪一块变宽。';
 $('dmApply').disabled=applied;
}
$('dmApply').addEventListener('click',()=>{applied=true;render();});$('dmReset').addEventListener('click',()=>{applied=false;render();});render();
})();
