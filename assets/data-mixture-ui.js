(function(){
'use strict';
const panel=document.getElementById('dataMixtureLab');if(!panel)return;
const $=id=>document.getElementById(id),core=window.DataMixture;
let applied=false;
function render(){
 const weights=applied?core.update(core.example).weights:core.example.prior;
 const labels=['域 A','域 B','域 C'],colors=['#3866d9','#188778','#b96532'];let x=80;
 const bars=weights.map((weight,i)=>{const width=600*weight,left=x;x+=width;return `<rect x="${left}" y="94" width="${width}" height="54" fill="${colors[i]}"/><text x="${left+width/2}" y="126" text-anchor="middle" style="fill:white">${labels[i]}：${Math.round(weight*120)} 次</text><text x="${left+width/2}" y="174" text-anchor="middle">${(weight*100).toFixed(1)}%</text>`;}).join('');
 $('dmDiagram').innerHTML=`<svg viewBox="0 0 760 215" role="img" aria-labelledby="dmTitle dmDesc"><title id="dmTitle">固定 120 个 Token 读取预算的${applied?'一步重分配':'初始均匀分配'}</title><desc id="dmDesc">${labels.map((label,i)=>label+' '+Math.round(weights[i]*120)+' 次').join('，')}。三域总和仍为 120 次。</desc><text x="380" y="32" text-anchor="middle">${applied?'超额损失 → 指数更新 → 归一化':'初始配比：三域各占 1/3'}</text><text x="380" y="63" text-anchor="middle">总预算 120 次 Token 读取 · 整条宽度不变</text>${bars}<text class="m-small" x="380" y="203" text-anchor="middle">按比例展示各域期望读取次数，不增加唯一文本数量。</text></svg>`;
 $('dmResult').textContent=applied?'域 A 与域 C 各让出 10 次，域 B 从 40 次增至 60 次。虽然域 A 的原始损失最大（4），但相对参照模型的超额损失为 0，因此不会被优先加权。':'先做个预测：域 A 的原始损失最大，域 B 的超额损失最大。点击“执行一次重加权”，看看哪一块会变宽。';
 $('dmApply').disabled=applied;
}
$('dmApply').addEventListener('click',()=>{applied=true;render();});$('dmReset').addEventListener('click',()=>{applied=false;render();});render();
})();
