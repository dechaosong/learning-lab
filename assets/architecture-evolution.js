(function(root){'use strict';function compare(n=8,w=3){if(!Number.isInteger(n)||n<1||n>32||!Number.isInteger(w)||w<1||w>n)throw Error('需要满足 1 ≤ 窗口 ≤ 长度 ≤ 32');const modes={};for(const kind of ['full','window','sparse']){const mask=Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>j<=i&&(kind==='full'||j>=i-w+1||(kind==='sparse'&&j===0))));modes[kind]={mask,pairs:mask.flat().filter(Boolean).length,lastKeys:mask[n-1].flatMap((v,i)=>v?[i]:[])};}return {modes,anchorBytes:modes.sparse.lastKeys.length*64,bytes:{mha:2*n*2*4*2*4,gqa:2*n*2*2*2*4,mqa:2*n*2*1*2*4,latentPlusRotary:2*n*5*4,windowGQA:2*w*2*2*2*4,recurrentToy:2*3*4}};}if(typeof module!=='undefined')module.exports={compare};root.ArchEvolution={compare};if(typeof document==='undefined')return;const out=document.getElementById('evolutionOutput');if(!out)return;const last = document.getElementById('evolutionLast');
function showLastRows(result, current) {
  const names = {full: '全因果', window: '滑动窗口', sparse: '窗口 + 首位'};
  const rows = Object.entries(result.modes).map(([mode, data]) => {
    const cells = data.mask.at(-1).map((visible, key) => {
      const extra = mode === 'sparse' && key === 0 && !result.modes.window.mask.at(-1)[0];
      const color = extra ? '#ffe0aa' : visible ? '#ccebe0' : '#eef1f4';
      return `<td style="background:${color};color:#173349">${visible ? key : '×'}</td>`;
    });
    return `<tr><th>${mode === current ? '▶ ' : ''}${names[mode]}</th>${cells.join('')}<td>${data.lastKeys.length * 64} B</td></tr>`;
  });
  last.innerHTML = `<table><caption>末行可见性与 GQA 载荷 · 每位置 2 层 × K/V 两份 × 2 头 × 2 维 × 4 B = 64 B</caption>
    <tbody>${rows.join('')}</tbody></table>
    <p>窗口加首位共保留 min(T, W + 1) = ${result.modes.sparse.lastKeys.length} 个位置，占 ${result.anchorBytes} B。</p>`;
}
function render(){try{const r=compare(Number(document.getElementById('evolutionLength').value),Number(document.getElementById('evolutionWindow').value)),kind=document.getElementById('evolutionMode').value;showLastRows(r,kind);out.textContent=JSON.stringify({当前模式:kind,...r.modes[kind],stateBytes:r.bytes,窗口加首位字节:r.anchorBytes},null,2);}catch(e){last.textContent='';out.textContent='错误：'+e.message;}}for(const id of ['evolutionLength','evolutionWindow','evolutionMode'])document.getElementById(id).addEventListener('change',render);document.getElementById('evolutionReset').addEventListener('click',()=>{document.getElementById('evolutionLength').value='8';document.getElementById('evolutionWindow').value='3';document.getElementById('evolutionMode').value='window';render();});render();})(globalThis);
