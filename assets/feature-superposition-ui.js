(function (root) {
  'use strict';
  if (typeof document === 'undefined') return;
  const F = root.FeatureSuperposition, $ = id => document.getElementById(id);
  if (!$('fs-graph')) return;
  const esc = root.Lesson.escape, fmt = n => (Math.abs(n) < 1e-10 ? 0 : n).toFixed(2);
  const point = ([x, y]) => [110 + x * 130, 250 - y * 130];
  function arrow(start, end, color, width, dashed = false) {
    const [x1, y1] = point(start), [x2, y2] = point(end), angle = Math.atan2(y2 - y1, x2 - x1);
    if (Math.hypot(x2 - x1, y2 - y1) < 0.1) return '<circle cx="' + x2 + '" cy="' + y2 + '" r="5" fill="' + color + '"/>';
    const tip = [x2 - 11 * Math.cos(angle - 0.42), y2 - 11 * Math.sin(angle - 0.42), x2 - 11 * Math.cos(angle + 0.42), y2 - 11 * Math.sin(angle + 0.42)];
    return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + color + '" stroke-width="' + width + '"' + (dashed ? ' stroke-dasharray="6 5"' : '') + '/><path d="M' + tip[0] + ' ' + tip[1] + 'L' + x2 + ' ' + y2 + 'L' + tip[2] + ' ' + tip[3] + '" fill="none" stroke="' + color + '" stroke-width="' + width + '"/>';
  }
  function render() {
    const active = F.features.map(f => Number($('fs-' + f.id).checked)), r = F.simulate(active, $('fs-intervention').value);
    const changed = r.before.some((x, i) => Math.abs(x - r.after[i]) > 1e-10);
    let s = '<svg viewBox="0 0 790 460" role="img" aria-labelledby="fs-plot-title fs-plot-desc"><title id="fs-plot-title">三个特征方向叠加到两个坐标，并比较干预前后的读出</title><desc id="fs-plot-desc">启用 ' + active.reduce((a, b) => a + b, 0) + ' 个特征；干预前表示为 ' + r.before.map(fmt).join(', ') + '，干预后为 ' + r.after.map(fmt).join(', ') + '。右侧每条读出由方向与表示的点积计算。</desc><text x="25" y="29" class="fs-strong">特征箭头 → 向量相加 → 表示 h</text><text x="467" y="29" class="fs-strong">读出 r = Wᵀh（不是概率）</text>';
    for (const x of [0, 0.5, 1, 1.5, 2]) {
      const px = point([x, 0])[0];
      s += '<line x1="' + px + '" y1="77" x2="' + px + '" y2="409" stroke="#eef1f5"/><text x="' + px + '" y="274" text-anchor="middle" class="fs-small">' + x + '</text>';
    }
    for (const y of [-1, -0.5, 0.5, 1]) {
      const py = point([0, y])[1];
      s += '<line x1="49" y1="' + py + '" x2="414" y2="' + py + '" stroke="#eef1f5"/><text x="98" y="' + (py + 4) + '" text-anchor="end" class="fs-small">' + y + '</text>';
    }
    s += '<path d="M49 250H425M110 411V67" stroke="#9aa7b8" fill="none"/><text x="388" y="293" class="fs-small">h₁ 坐标</text><text x="78" y="57" class="fs-small">h₂ 坐标</text>';
    F.features.forEach((f, i) => {
      s += arrow([0, 0], f.vector, active[i] ? f.color : '#b2bdca', active[i] ? 3 : 2, !active[i]);
      const [x, y] = point(f.vector);
      s += '<text x="' + (x + 9) + '" y="' + (y + (i === 0 ? -12 : i === 1 ? -11 : 19)) + '" class="fs-strong">' + esc(f.label) + (active[i] ? ' · 开' : ' · 关') + '</text>';
    });
    let total = [0, 0];
    F.features.forEach((f, i) => {
      if (active[i]) {
        const next = [total[0] + f.vector[0], total[1] + f.vector[1]];
        if (total.some(x => x !== 0)) s += arrow(total, next, f.color, 2, true);
        total = next;
      }
    });
    s += arrow([0, 0], r.before, '#26364d', 4, changed);
    if (changed) s += arrow([0, 0], r.after, '#c27522', 4);
    s += '<text x="25" y="435" class="fs-small">虚线首尾相接：相加过程；两个坐标不是三个特征。</text>';
    const barX = n => 545 + n * 102;
    F.features.forEach((f, i) => {
      const y = 89 + i * 111, before = r.beforeScores[i], after = r.afterScores[i];
      s += '<text x="467" y="' + y + '" class="fs-strong">' + esc(f.label) + ' · 输入 x = ' + active[i] + '</text><line x1="490" y1="' + (y + 31) + '" x2="755" y2="' + (y + 31) + '" stroke="#d5dde7"/><line x1="545" y1="' + (y + 15) + '" x2="545" y2="' + (y + 50) + '" stroke="#8b9aab"/><rect x="' + Math.min(545, barX(before)) + '" y="' + (y + 19) + '" width="' + Math.abs(before * 102) + '" height="10" fill="#52647d"/><rect x="' + Math.min(545, barX(after)) + '" y="' + (y + 33) + '" width="' + Math.abs(after * 102) + '" height="10" fill="#c27522"/><text x="467" y="' + (y + 72) + '" class="fs-small">点积：' + fmt(before) + ' → ' + fmt(after) + '；变化 ' + fmt(after - before) + '</text>';
    });
    s += '<text x="545" y="420" class="fs-small" text-anchor="middle">0</text><text x="647" y="420" class="fs-small" text-anchor="middle">1</text><text x="749" y="420" class="fs-small" text-anchor="middle">2</text></svg>';
    $('fs-graph').innerHTML = s;
    const interventionLabel = $('fs-intervention').selectedOptions[0].textContent;
    $('fs-pair').innerHTML = [[1,0,0], [0,1,1]].map((inputs, i) => {
      const sample = F.simulate(inputs, r.intervention);
      const name = i === 0 ? '只开 A' : '开 B 和 C';
      const path = i === 0 ? arrow([0,0], sample.before, F.features[0].color, 4) :
        arrow([0,0], F.features[1].vector, F.features[1].color, 4) +
        arrow(F.features[1].vector, sample.before, F.features[2].color, 4);
      return `<article class="card"><strong>${name}</strong>
        <svg viewBox="75 105 205 285" role="img" aria-label="${name}的表示向量">
          <path d="M80 250H265 M110 115V380" stroke="#aab8c8"/>${path}
          <circle cx="240" cy="250" r="6" fill="#253653"/>
          ${arrow([0,0], sample.after, '#c27522', 3, true)}
        </svg><p>起始表示 (1, 0)。橙色虚线为${esc(interventionLabel)}后的位置 (${sample.after.map(fmt).join(', ')})。</p></article>`;
    }).join('');

    $('fs-result').textContent = '启用 [' + active.join(', ') + ']，相加表示 h = (' + r.before.map(fmt).join(', ') + ')。' + interventionLabel + '后 h′ = (' + r.after.map(fmt).join(', ') + ')；读出 [A, B, C] 从 [' + r.beforeScores.map(fmt).join(', ') + '] 变为 [' + r.afterScores.map(fmt).join(', ') + ']。' + (r.intervention !== 'none' && !changed ? '干预没有改变表示：该特征未启用，或所选坐标本来为零。' : '') + (active[0] === 0 && active[1] === 1 && active[2] === 1 ? '特别地，B + C 与只开 A 的表示完全相同；仅观察 h 不能区分这两种输入。' : '未启用特征的点积仍可能非零，因为这些方向并不正交。');
  }
  function preset(active) {
    F.features.forEach((f, i) => { $('fs-' + f.id).checked = Boolean(active[i]); });
    $('fs-intervention').value = 'none'; render();
  }
  ['fs-a', 'fs-b', 'fs-c', 'fs-intervention'].forEach(id => $(id).addEventListener('change', render));
  $('fs-sparse').addEventListener('click', () => preset([1, 0, 0]));
  $('fs-collision').addEventListener('click', () => preset([0, 1, 1]));
  $('fs-dense').addEventListener('click', () => preset([1, 1, 1]));
  render();
})(typeof globalThis !== 'undefined' ? globalThis : window);
