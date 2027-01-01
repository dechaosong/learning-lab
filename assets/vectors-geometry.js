(function (root) {
  'use strict';
  const LIMIT = 1e100, MIN = 1e-100;
  function coordinate(raw) {
    if ((typeof raw !== 'number' && typeof raw !== 'string') || (typeof raw === 'string' && !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim()))) throw Error('坐标必须是有限十进制数，不能留空。');
    const x = Number(raw);
    if (!Number.isFinite(x) || Math.abs(x) > LIMIT || (x !== 0 && Math.abs(x) < MIN) || (x === 0 && typeof raw === 'string' && /[1-9]/.test(raw.trim().split(/e/i)[0]))) throw Error('坐标须为 0，或绝对值介于 1e−100 与 1e100 之间的有限数。');
    return x;
  }
  function vector(a) { if (!Array.isArray(a) || a.length !== 2) throw Error('需要恰好两个坐标。'); return a.map(coordinate); }
  function normRaw(a) { return Math.hypot(a[0], a[1]); }
  function norm(a) { return normRaw(vector(a)); }
  function unitRaw(a) {
    const scale = Math.max(Math.abs(a[0]), Math.abs(a[1]));
    if (scale === 0) return null;
    const x = a[0] / scale, y = a[1] / scale, length = Math.hypot(x, y);
    return [x / length, y / length];
  }
  function unit(a) { return unitRaw(vector(a)); }
  function analyze(a, b) { return analyzeRaw(vector(a), vector(b)); }
  function analyzeRaw(a, b) {
    const normA = normRaw(a), normB = normRaw(b), unitA = unitRaw(a), unitB = unitRaw(b);
    const products = [a[0] * b[0], a[1] * b[1]], dot = products[0] + products[1];
    const cosine = unitA && unitB ? Math.max(-1, Math.min(1, unitA[0] * unitB[0] + unitA[1] * unitB[1])) : null;
    // atan2(cross,dot) retains precision near parallel directions; angle is unsigned.
    const angle = cosine === null ? null : Math.atan2(Math.abs(unitA[0] * unitB[1] - unitA[1] * unitB[0]), cosine);
    const projectionLength = unitB ? a[0] * unitB[0] + a[1] * unitB[1] : null;
    return { a, b, normA, normB, squaresA: a.map(x => x * x), squaresB: b.map(x => x * x), squareA: a[0] ** 2 + a[1] ** 2, squareB: b[0] ** 2 + b[1] ** 2, unitA, unitB, products, dot, cosine, angle, angleDegrees: angle === null ? null : angle * 180 / Math.PI, projectionLength, projection: unitB ? unitB.map(x => x * projectionLength) : null };
  }
  function rotate(a, degrees) { return rotateRaw(vector(a), coordinate(degrees)); }
  function rotateRaw(a, degrees) {
    const turn = degrees % 360, r = turn * Math.PI / 180;
    const c = turn % 90 === 0 ? [1, 0, -1, 0][((turn / 90) % 4 + 4) % 4] : Math.cos(r);
    const s = turn % 90 === 0 ? [0, 1, 0, -1][((turn / 90) % 4 + 4) % 4] : Math.sin(r);
    return [a[0] * c - a[1] * s, a[0] * s + a[1] * c];
  }
  function transform(a, b, scale = 1, degrees = 0, mode = 'both') {
    a = vector(a); b = vector(b); scale = coordinate(scale); degrees = coordinate(degrees);
    if (!(scale >= .25 && scale <= 4) || !(degrees >= -180 && degrees <= 180) || !['both', 'a', 'b'].includes(mode)) throw Error('缩放须在 0.25–4，角度须在 −180° 至 180°，旋转对象须有效。');
    const scaledB = b.map(x => x * scale);
    if ([...a, ...scaledB].some(x => Math.abs(x) > LIMIT)) throw Error('缩放后坐标超过 1e100；请减小输入或缩放倍数。');
    const aa = mode === 'both' || mode === 'a' ? rotateRaw(a, degrees) : a.slice();
    const bb = mode === 'both' || mode === 'b' ? rotateRaw(scaledB, degrees) : scaledB;
    // Validate transformed values as well; tiny cancellation is allowed internally.
    if ([...aa, ...bb].some(x => !Number.isFinite(x) || Math.abs(x) > LIMIT)) throw Error('旋转后坐标超出可计算范围；请减小输入。');
    return { a: aa, b: bb, baseline: analyzeRaw(a, scaledB), result: analyzeRaw(aa, bb) };
  }
  function format(x) {
    if (x === null) return '未定义';
    if (x === 0) return '0';
    if (!Number.isFinite(x)) return '超出浮点范围';
    return Math.abs(x) < .0001 || Math.abs(x) >= 1e6 ? x.toExponential(6) : Number(x.toPrecision(7)).toString();
  }
  // Two visible keys, one at the origin. Subtract the larger logit before exp.
  function weights({dot, cosine}) {
    const first = s => {
      const hi = Math.max(s, 0), x = Math.exp(s-hi);
      return x / (x + Math.exp(-hi));
    };
    const score = dot / Math.SQRT2;
    return {score, raw:first(score), normalized:cosine===null ? null : first(cosine / Math.SQRT2)};
  }
  const api = { coordinate, vector, norm, unit, analyze, rotate, transform, format, weights };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.VectorsGeometry = api;
  if (typeof document === 'undefined' || !document.getElementById('vgPlot')) return;
  const $ = id => document.getElementById(id), fields = ['vgAx', 'vgAy', 'vgBx', 'vgBy'], f = format, pair = a => a ? '[' + a.map(f).join(', ') + ']' : '未定义';
  const operand = x => x < 0 ? '(' + f(x) + ')' : f(x);
  const squareTerm = x => (x < 0 || f(x).includes('e') ? '(' + f(x) + ')' : f(x)) + '²';
  const tickFormat = x => x === 0 ? '0' : Math.abs(x) < .001 || Math.abs(x) >= 1e4 ? x.toExponential(1) : Number(x.toFixed(3)).toString();
  let stage = 0, current = null, extent = 6, dragging = null;
  const panels = [1, 2, 3, 4, 5].map(i => $('vgPanel' + i));
  function text(id, value) { $(id).textContent = value; }
  function svg(tag, attrs, content) { const el = document.createElementNS('http://www.w3.org/2000/svg', tag); Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v))); if (content !== undefined) el.textContent = content; return el; }
  function draw(a, b, projection) {
    const plot = $('vgPlot'), grid = $('vgGrid'); grid.replaceChildren();
    if (!dragging) extent = Math.max(...a.map(Math.abs), ...b.map(Math.abs), ...(projection || [0, 0]).map(Math.abs)) * 1.25 || 6;
    const originals = current.mode==='both' && current.degrees ? [current.baseline.a,current.baseline.b] : [];
    if (!dragging && originals.length) extent = Math.max(extent,...originals.flat().map(v=>Math.abs(v)*1.25));
    const toX = x => 210 + 175 * x / extent, toY = y => 210 - 175 * y / extent;
    for (let i = -2; i <= 2; i++) { const v = extent * i / 2; grid.append(svg('line', { x1: 35, x2: 385, y1: toY(v), y2: toY(v), class: i ? 'vg-grid-line' : 'vg-axis' }), svg('line', { x1: toX(v), x2: toX(v), y1: 35, y2: 385, class: i ? 'vg-grid-line' : 'vg-axis' })); if (i) grid.append(svg('text', { x: toX(v), y: 405, 'text-anchor': 'middle', class: 'vg-tick' }, tickFormat(v)), svg('text', { x: 4, y: toY(v) - 5, class: 'vg-tick' }, tickFormat(v))); }
    grid.append(svg('text', { x: 390, y: 205 }, 'x'), svg('text', { x: 216, y: 22 }, 'y'), svg('text', { x: 216, y: 225 }, '0'));
    for (const [name, v] of [['A', a], ['B', b]]) { const line = $('vgLine' + name), handle = $('vgHandle' + name); line.setAttribute('x2', toX(v[0])); line.setAttribute('y2', toY(v[1])); handle.setAttribute('cx', toX(v[0])); handle.setAttribute('cy', toY(v[1])); handle.setAttribute('aria-label', name.toLowerCase() + ' 当前坐标 ' + pair(v) + '。方向键移动，Shift 细调。'); const label = $('vgLabel' + name); label.setAttribute('x', toX(v[0]) + (name === 'A' ? 13 : -25)); label.setAttribute('y', toY(v[1]) - 12); }
    originals.forEach(v=>grid.append(svg('line',{x1:210,y1:210,x2:toX(v[0]),y2:toY(v[1]),stroke:'#738399',opacity:.48,'stroke-width':3,'stroke-dasharray':'6 4'})));
    $('vgNormal').setAttribute('d','');
    $('vgRight').setAttribute('d','');
    if(stage>=5 && projection){
      const x=toX(projection[0]), y=toY(projection[1]);
      const dx=toX(a[0])-x, dy=toY(a[1])-y, length=Math.hypot(dx,dy);
      $('vgNormal').setAttribute('d',`M${x} ${y}l${dx} ${dy}`);
      if(length>8){
        const size=Math.min(10,length/2);
        const u=dx/length*size, v=dy/length*size;
        const sign=(210-x)*(-v)+(210-y)*u>=0?1:-1;
        $('vgRight').setAttribute('d',`M${x+u} ${y+v}l${-sign*v} ${sign*u}l${-u} ${-v}`);
      }
    }
    const p = $('vgProjection'); p.hidden = stage < 5 || !projection; p.setAttribute('visibility', stage < 5 || !projection ? 'hidden' : 'visible');
    if (projection) { p.setAttribute('x2', toX(projection[0])); p.setAttribute('y2', toY(projection[1])); }
    plot.setAttribute('aria-describedby', 'vgCoordinates vgPlotHelp');
  }
  function render() {
    try {
      const a = fields.slice(0, 2).map(id => coordinate($(id).value)), b = fields.slice(2).map(id => coordinate($(id).value));
      const scale = coordinate($('vgScale').value), degrees = coordinate($('vgRotation').value), mode = $('vgRotateMode').value;
      const transformed = transform(a, b, scale, degrees, mode), r = transformed.result; current = { ...transformed, result: r, scale, degrees, mode };
      $('vgError').textContent = ''; $('vgView').hidden = false; $('vgNext').disabled = stage >= 5; $('vgAll').disabled = stage >= 5;
      panels.forEach((p, i) => p.hidden = i >= stage);
      text('vgStage', '已展开 ' + stage + '/5 步；修改任一输入会收起旧推导，图与当前坐标立即更新。');
      text('vgScaleValue', f(scale)); text('vgRotationValue', f(degrees));
      text('vgCoordinates', '当前 a=' + pair(r.a) + '；当前 b=' + pair(r.b) + '。图轴按当前坐标自动缩放，比较长度请以数值为准。');
      text('vgNorm', 'a：' + r.a.map(squareTerm).join(' + ') + ' = ' + r.squaresA.map(f).join(' + ') + ' = ' + f(r.squareA) + '；‖a‖₂=' + f(r.normA) + '。 b：' + r.b.map(squareTerm).join(' + ') + ' = ' + r.squaresB.map(f).join(' + ') + ' = ' + f(r.squareB) + '；‖b‖₂=' + f(r.normB) + '。');
      text('vgDot', '(' + f(r.a[0]) + ')×(' + f(r.b[0]) + ') + (' + f(r.a[1]) + ')×(' + f(r.b[1]) + ') = ' + r.products.map(operand).join(' + ') + ' = ' + f(r.dot) + '。');
      text('vgUnits', 'â = a / ‖a‖₂ = ' + pair(r.unitA) + '；b̂ = b / ‖b‖₂ = ' + pair(r.unitB) + '。' + (!r.unitA || !r.unitB ? '零向量不能归一化。' : '两个单位向量的 L2 范数均为 1（允许微小浮点舍入误差）。'));
      text('vgCosine', r.cosine === null ? '至少一个向量是零向量：余弦与夹角未定义，不能补成 0 或 90°。' : 'cosθ = â·b̂ = ' + f(r.cosine) + '；θ = arccos(cosθ) ≈ ' + f(r.angleDegrees) + '° = ' + f(r.angle) + ' rad。−1 对应平角，−1 < cos θ < 0 对应钝角；本页取 0°–180° 的无符号夹角。');
      text('vgProjectionRead', r.projection === null ? 'b 为零向量，没有可选的单位方向，向 b 方向的投影未定义。' : '带符号投影长度 a·b̂ = ' + f(r.projectionLength) + '；投影向量 (a·b̂)b̂ = ' + pair(r.projection) + '。绿色粗虚线为投影向量，细虚线为垂直余项。即使 a 为零，向非零 b 的投影也仍为 [0, 0]。');
      const rows = $('vgVectorRows'); rows.replaceChildren();
      for (const [name, baseVector, actual, length] of [['a', a, r.a, r.normA], ['b', b, r.b, r.normB]]) {
        const row = document.createElement('tr');
        for (const content of [name, pair(baseVector), pair(actual), stage >= 1 ? f(length) : '展开第 1 步']) { const cell = document.createElement('td'); cell.textContent = content; row.append(cell); }
        rows.append(row);
      }
      const base = transformed.baseline;
      text('vgComparison', '旋转前（已将 b 缩放）：点积 = ' + f(base.dot) + '，范数 = (' + f(base.normA) + ', ' + f(base.normB) + ')，余弦 = ' + f(base.cosine) + '；旋转后：点积 = ' + f(r.dot) + '，范数 = (' + f(r.normA) + ', ' + f(r.normB) + ')，余弦 = ' + f(r.cosine) + '。' + (mode === 'both' ? '双方同角旋转：这些量在理论上保持不变，末位微小差异来自浮点舍入。' : '只旋转一方：长度保持不变，但夹角与点积通常会改变（特殊角度下可能碰巧不变）。'));
      const w = weights(r);
      const pct = probability => {
        const rounded = (100 * probability).toFixed(2);
        return rounded==='100.00'?'超过 99.99%':rounded==='0.00'?'低于 0.01%':rounded+'%';
      };
      text('vgReason', r.cosine===null?'有零向量，无法定义夹角。按坐标计算的点积仍为 0。':
        '点积 = ‖a‖ × ‖b‖ × cos θ ≈ '+f(r.normA)+' × '+f(r.normB)+' × '+operand(r.cosine)+' ≈ '+f(r.dot)+'。');
      text('vgScore', '每个键有两个坐标。第一个分数 s = '+f(r.dot)+' ÷ √2 ≈ '+f(w.score)+'，第二个为 0。');
      text('vgWeight', '第一个键的权重 exp(s) ÷ (exp(s) + 1) 约为 '+pct(w.raw)+'。');
      text('vgContrast', w.normalized===null?'无法把零向量变成单位向量，跳过归一化对照。':
        '先归一化，分数变成 cos θ ÷ √2，第一项权重约为 '+pct(w.normalized)+'。正倍数缩放不改变这个值。');
      draw(r.a, r.b, r.projection);
    } catch (e) {
      current = null; stage = 0; panels.forEach(p => p.hidden = true); $('vgView').hidden = true; text('vgError', e.message); text('vgStage', '输入无效：已隐藏旧图、对照与推导。修正后可以重新计算。'); $('vgNext').disabled = true; $('vgAll').disabled = true;
    }
  }
  function invalidate() { stage = 0; render(); }
  [...fields, 'vgScale', 'vgRotation', 'vgRotateMode'].forEach(id => $(id).addEventListener('input', invalidate));
  $('vgNext').addEventListener('click', () => { if (current) { stage = Math.min(5, stage + 1); render(); } });
  $('vgAll').addEventListener('click', () => { if (current) { stage = 5; render(); } });
  function preset(a, b, scale = 1, angle = 0, mode = 'both') { [...a, ...b].forEach((x, i) => $(fields[i]).value = String(x)); $('vgScale').value = String(scale); $('vgRotation').value = String(angle); $('vgRotateMode').value = mode; invalidate(); }
  $('vgReset').addEventListener('click', () => preset([3, 4], [4, 0]));
  $('vgZero').addEventListener('click', () => preset([0, 0], [4, 0]));
  $('vgNegative').addEventListener('click', () => preset([3, 4], [-4, 0]));
  $('vgParallel').addEventListener('click', () => preset([3, 4], [3, 4]));
  for (const [id,x] of [['vgShort',1],['vgLong',3],['vgReverse',-1]]) {
    $(id).addEventListener('click', () => { preset([1,1], [x,0]); stage=5; render(); });
  }
  function setEndpoint(name, point) {
    if (!current) return;
    let base = point.slice();
    if (current.mode === 'both' || current.mode === name.toLowerCase()) base = rotateRaw(base, -current.degrees);
    if (name === 'B') base = base.map(x => x / current.scale);
    const start = name === 'A' ? 0 : 2;
    base.forEach((x, i) => $(fields[start + i]).value = Number(x.toPrecision(12)).toString()); invalidate();
  }
  function point(event) {
    const box = $('vgPlot').getBoundingClientRect(), size = Math.min(box.width, box.height), left = box.left + (box.width - size) / 2, top = box.top + (box.height - size) / 2;
    if (!(size > 0)) return null;
    const clamp = x => Math.max(-extent, Math.min(extent, x));
    return [clamp(((event.clientX - left) / size * 420 - 210) * extent / 175), clamp((210 - (event.clientY - top) / size * 420) * extent / 175)];
  }
  for (const name of ['A', 'B']) {
    const handle = $('vgHandle' + name);
    handle.addEventListener('pointerdown', event => { if (!current || (event.button !== undefined && event.button !== 0)) return; event.preventDefault(); dragging = { name, id: event.pointerId }; handle.setPointerCapture(event.pointerId); });
    handle.addEventListener('pointermove', event => { if (!dragging || dragging.id !== event.pointerId || dragging.name !== name) return; const p = point(event); if (p) setEndpoint(name, p); });
    const release = event => { if (dragging && dragging.id === event.pointerId) { dragging = null; render(); } };
    handle.addEventListener('pointerup', release); handle.addEventListener('pointercancel', release); handle.addEventListener('lostpointercapture', release);
    handle.addEventListener('keydown', event => { if (!current || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return; event.preventDefault(); const p = current[name.toLowerCase()].slice(), delta = extent / (event.shiftKey ? 100 : 10); p[0] += event.key === 'ArrowRight' ? delta : event.key === 'ArrowLeft' ? -delta : 0; p[1] += event.key === 'ArrowUp' ? delta : event.key === 'ArrowDown' ? -delta : 0; setEndpoint(name, p); });
  }
  render();
})(typeof globalThis !== 'undefined' ? globalThis : this);
