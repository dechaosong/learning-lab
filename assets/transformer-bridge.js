(function(root){'use strict';
 const core=typeof module==='object'&&module.exports?require('./decoder-core.js'):root.DecoderCore;
 function probe(position=true){const m=core.createModel(),a=core.forward([0,1,2],m),b=core.forward([0,1,2],m,{position});return {total:core.parameterCount(m),head:m.dModel*m.vocabSize,probabilities:b.probabilities[2],maxLogitChange:Math.max(...a.logits.flatMap((row,i)=>row.map((x,j)=>Math.abs(x-b.logits[i][j]))))};}
 if(typeof module==='object'&&module.exports)module.exports={probe};
 if(typeof document!=='undefined'&&document.getElementById('bridgePosition')){
  const input=document.getElementById('bridgePosition'),out=document.getElementById('bridgeResult');
  const render=()=>{const r=probe(input.checked);out.textContent='总参数量 '+r.total+'（仅微调输出头时更新 '+r.head+' 个参数，全参数训练时更新全部 '+r.total+' 个）。与有位置编码的默认前向相比，logits 最大绝对变化为 '+r.maxLogitChange.toFixed(6)+'；末位预测概率为 ['+r.probabilities.map(x=>x.toFixed(4)).join(', ')+']。'+(input.checked?'当前已加入默认正弦位置编码。':'当前已移除显式位置编码；注意由于因果掩码仍然生效，不同位置可见前缀长度不同，模型并非完全对词序不敏感。');};
  input.addEventListener('change',render);document.getElementById('bridgeReset').addEventListener('click',()=>{input.checked=true;render();});render();
 }
})(typeof globalThis!=='undefined'?globalThis:this);
