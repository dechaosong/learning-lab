(function(root){'use strict';
 const core=typeof module==='object'&&module.exports?require('./decoder-core.js'):root.DecoderCore;
 function probe(position=true){const m=core.createModel(),a=core.forward([0,1,2],m),b=core.forward([0,1,2],m,{position});return {total:core.parameterCount(m),head:m.dModel*m.vocabSize,probabilities:b.probabilities[2],maxLogitChange:Math.max(...a.logits.flatMap((row,i)=>row.map((x,j)=>Math.abs(x-b.logits[i][j]))))};}
 if(typeof module==='object'&&module.exports)module.exports={probe};
 if(typeof document!=='undefined'&&document.getElementById('bridgePosition')){
  const input=document.getElementById('bridgePosition'),out=document.getElementById('bridgeResult');
  const render=()=>{const r=probe(input.checked);out.textContent='总参数 '+r.total+'；head-only 可训练 '+r.head+'；全参数可训练 '+r.total+'。与有位置编码的默认前向相比，logits 最大变化 '+r.maxLogitChange.toFixed(6)+'；末位概率 ['+r.probabilities.map(x=>x.toFixed(4)).join(', ')+']。'+(input.checked?'使用本站默认正弦位置。':'这是移除显式位置的结构对照；因果掩码仍在，不能因此声称模型完全对排列不敏感。');};
  input.addEventListener('change',render);document.getElementById('bridgeReset').addEventListener('click',()=>{input.checked=true;render();});render();
 }
})(typeof globalThis!=='undefined'?globalThis:this);
