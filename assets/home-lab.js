// Same five observations and mean squared error as A.01. Only the slope changes.
(() => {
  const $ = id => document.getElementById(id);
  const slider = $('demoSlope');
  const b = 0.7, start = Number(slider.defaultValue);
  const baseline = LinearMath.evaluate(start, b).loss;
  const preview = new URLSearchParams(location.search).get('preview') === '1';
  const x = t => 210 + t * 83, y = t => 90 - (t - b) * 20;
  function draw() {
    const w = Number(slider.value);
    $('demoContinue').href = 'linear-regression.html?slope='+w.toFixed(2)+(preview?'&preview=1':'')+'#slope-lab';
    const {rows,loss} = LinearMath.evaluate(w, b);
    let svg = '';
    for (let i = -2; i <= 2; i++) {
      svg += '<path d="M'+x(i)+' 9V171" stroke="#dce6f2"/><text x="'+x(i)+'" y="187" text-anchor="middle">'+i+'</text>';
    }
    for (let i = -2; i <= 4; i += 2) {
      svg += '<path d="M22 '+y(i)+'H398" stroke="'+(i === 0 ? '#adc2da' : '#dce6f2')+'"/><text x="17" y="'+(y(i)+4)+'" text-anchor="end">'+i+'</text>';
    }
    svg += '<path d="M210 9V171" stroke="#adc2da"/><text x="218" y="14">y</text><text x="405" y="108">x</text>';
    for (const r of rows) svg += '<path d="M'+x(r.x)+' '+y(r.y)+'V'+y(r.prediction)+'" stroke="#b65b29" stroke-width="2" stroke-dasharray="3 3"/>';
    svg += '<path d="M'+x(-2.2)+' '+y(b-2.2*w)+'L'+x(2.2)+' '+y(b+2.2*w)+'" stroke="#2d5ad1" stroke-width="3" stroke-linecap="round"/>';
    for (const r of rows) svg += '<circle cx="'+x(r.x)+'" cy="'+y(r.y)+'" r="5.5" stroke="white" stroke-width="2" fill="#007765"/>';
    $('demoPlot').innerHTML = svg;
    $('demoEquation').textContent = 'ŷ = '+w.toFixed(2)+'x + 0.70';
    $('demoLoss').textContent = loss.toFixed(4);
    const diff = loss - baseline;
    $('demoNote').textContent = w === start ? '拖动斜率，看虚线和均方误差怎么变。' :
      '截距固定为 0.70。均方误差'+(Math.abs(diff)<1e-10?'与初始值相同。':'比初始值'+(diff>0?'增加 ':'减少 ')+Math.abs(diff).toFixed(4)+'。');
  }
  slider.addEventListener('input',draw);
  $('demoReset').onclick = () => { slider.value = slider.defaultValue; draw(); };
  draw();
})();
