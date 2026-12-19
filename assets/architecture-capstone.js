(function(g){'use strict';
function budget(blocks){const n=Number(blocks);if(!Number.isInteger(n)||n<1||n>64)throw Error('blocks1..64');return {admitsLongest:n*4>=13,blocks:n,tokenSlots:n*4,kv:n*4*2*1*32*4,weights:41344,total:41344+n*1024,within64KiB:41344+n*1024<=65536};}
if(typeof module!=='undefined')module.exports={budget};if(typeof document==='undefined')return;
function render(){const b=budget(document.getElementById('capBlocks').value);
  const slots = [4, 4, 4, 1].map((used, index) => {
    const present = index < b.blocks;
    return `<span class="token">${present ? '✓' : '缺'} 块 ${index + 1} · 需 ${used}/4 槽</span>`;
  });
  document.getElementById('capAdmission').innerHTML = `<div class="token-strip">${slots.join('')}</div>
    <p>最长请求 R5 单独${b.admitsLongest ? '可以' : '无法'}准入；64 KiB 预算最多容纳 ⌊(65536 − 41344) / 1024⌋ = 23 块。
    <strong>${b.admitsLongest && b.within64KiB ? '同时满足两项约束' : '超出可行范围'}（可行区间为 4～23 块）</strong>。其中 16 块配置已实测延迟。</p>`;
  document.getElementById('capBudgetOutput').textContent=`条件推算：固定 1 层 / 隐藏宽 32 / MHA / FP32，每块 4 个 token\n${b.blocks} 块 = ${b.tokenSlots} 槽；逻辑 KV = ${b.kv} B\n权重 ${b.weights} B + 预留 KV = ${b.total} B\n64 KiB 载荷约束：${b.within64KiB?'满足':'超出'}\n仅 16 块配置带有本地实测延迟；拖动滑块仅推算静态载荷上限，不重新训练或重测延迟。`;}
document.getElementById('capBlocks').addEventListener('input',render);document.getElementById('capReset').addEventListener('click',()=>{document.getElementById('capBlocks').value=16;render();});render();
})(typeof globalThis!=='undefined'?globalThis:this);
