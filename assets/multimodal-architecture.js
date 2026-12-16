(function(root){'use strict';function inspect(shape='landscape',stage='alignment',text=20){if(!['landscape','portrait','square'].includes(shape)||!['alignment','instruction'].includes(stage)||!Number.isInteger(text)||text<1||text>4096)throw Error('输入配置无效');const dims=shape==='landscape'?[336,504]:shape==='portrait'?[504,336]:[336,336],crop=[(dims[0]-336)/2,(dims[1]-336)/2];return {inputHWC:[...dims,3],resizeHWC:[...dims,3],cropOriginYX:crop,pixelValues:[1,3,336,336],patchGrid:[24,24],visionWithCLS:577,selectedVision:576,projectorShape:[1,576,4096],textPositions:text,mergedPositions:text+576,contextLimit:4096,fitsContext:text+576<=4096,trainable:{vision:0,projector:20979712,language:stage==='instruction'?6738939904:0}};}if(typeof module!=='undefined')module.exports={inspect};root.MultimodalArchitecture={inspect};if(typeof document==='undefined')return;const out=document.getElementById('multiArchitectureOutput');if(!out)return;const summary = document.getElementById('multiArchitectureOutputSummary');
new MutationObserver(() => {
  const r = JSON.parse(out.textContent);
  const remaining = r.contextLimit - r.mergedPositions;
  summary.querySelector('.result-flow li:nth-child(3)').textContent = '24 行 × 24 列，每块 14 × 14 像素 → 576 个视觉位置';
  const budget = summary.querySelector('.result-cards > div:nth-child(2)');
  budget.querySelector('span').textContent = remaining < 0 ? '输入超限' : '可预留输出';
  budget.querySelector('strong').textContent = Math.abs(remaining) + ' 个位置';
  for (const row of summary.querySelectorAll('tbody tr')) {
    if (row.lastElementChild.textContent === '可训练') row.style.background = '#d9eee8';
  }
}).observe(summary, {childList: true});
function render() {
  const r = inspect(document.getElementById('multiInput').value,
    document.getElementById('multiStage').value, Number(document.getElementById('multiText').value));
  const [h, w] = r.inputHWC;
  const [y, x] = r.cropOriginYX;
  const crop = x ? '左右各去 84 列' : y ? '上下各去 84 行' : '保留整图';
  document.getElementById('multiCrop').innerHTML = `<svg width="200" style="max-width:100%" viewBox="0 0 ${w} ${h}" role="img" aria-label="${crop}">
    <rect width="${w}" height="${h}" fill="#f4d4b0"/>
    <rect x="${x}" y="${y}" width="336" height="336" fill="#d9eee8" stroke="#227363" stroke-width="4"/>
    <text x="50%" y="46%" text-anchor="middle" font-size="28" fill="#183a42">336 × 336</text>
    <text x="50%" y="60%" text-anchor="middle" font-size="25" fill="#183a42">${crop}</text></svg>`;
  out.textContent = JSON.stringify(r, null, 2);
}
for(const id of ['multiInput','multiStage','multiText'])document.getElementById(id).addEventListener('change',render);document.getElementById('multiReset').addEventListener('click',()=>{document.getElementById('multiInput').value='landscape';document.getElementById('multiStage').value='alignment';document.getElementById('multiText').value='20';render();});render();})(globalThis);
