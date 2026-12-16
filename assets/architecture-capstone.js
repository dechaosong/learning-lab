(function(g){'use strict';
function budget(blocks){const n=Number(blocks);if(!Number.isInteger(n)||n<1||n>64)throw Error('blocks1..64');return {blocks:n,tokenSlots:n*4,kv:n*4*2*1*32*4,weights:41344,total:41344+n*1024,within64KiB:41344+n*1024<=65536};}
if(typeof module!=='undefined')module.exports={budget};if(typeof document==='undefined')return;
function render(){const b=budget(document.getElementById('capBlocks').value);document.getElementById('capBudgetOutput').textContent=`条件推算：固定L1/D32/MHA/FP32，每块4token\n${b.blocks}块=${b.tokenSlots}槽；KV=${b.kv} B\n权重${b.weights} + KV = ${b.total} B\n64 KiB载荷约束：${b.within64KiB?'满足':'超出'}\n只有16块配置有本页实测；滑块不重新训练、不重测延迟，也不改变下方质量验收。`;}
document.getElementById('capBlocks').addEventListener('input',render);document.getElementById('capReset').addEventListener('click',()=>{document.getElementById('capBlocks').value=16;render();});render();
})(typeof globalThis!=='undefined'?globalThis:this);
