(function () {
  'use strict';

  // Four scalar latent sites and a two-entry visual codebook for the course demonstration.
  const patterns = {rows: [1, 1, -1, -1], columns: [1, -1, 1, -1]};
  const initialNoise = [0.4, -0.4, -0.2, 0.2];
  const laterDraws = [0.45, 0.55, 0.35];

  function brightProbability(pattern, prefix) {
    const site = prefix.length;
    if (site === 0) return 0.8;
    const repeat = patterns[pattern][site] === patterns[pattern][site - 1];
    const preferred = repeat ? prefix[site - 1] : 1 - prefix[site - 1];
    return preferred === 1 ? 0.8 : 0.2;
  }

  function discreteFrame(pattern, firstDraw, count) {
    const codes = [];
    const choices = [];
    for (const u of [firstDraw, ...laterDraws].slice(0, count)) {
      const p = brightProbability(pattern, codes);
      const code = u < p ? 1 : 0;
      choices.push({p, u, code});
      codes.push(code);
    }
    return {codes, choices, next: count < 4 ? brightProbability(pattern, codes) : null};
  }

  // X0 ~ N(0,I), X1 | c ~ N(mu,I), independently. This is the exact conditional
  // mean E[X1-X0 | Zt=z,c] for the straight interpolation, not a trained model.
  function velocity(pattern, t, z) {
    const coefficient = (2 * t - 1) / ((1 - t) ** 2 + t ** 2);
    return z.map((value, i) => {
      const mu = patterns[pattern][i];
      return mu + coefficient * (value - t * mu);
    });
  }

  function flowFrame(pattern, steps, count) {
    let z = initialNoise.slice();
    let last = null;
    for (let i = 0; i < count; i++) {
      const v = velocity(pattern, i / steps, z);
      last = {z, v};
      z = z.map((value, j) => value + v[j] / steps);
    }
    const t = count / steps;
    return {z, t, next: count < steps ? velocity(pattern, t, z) : null, last};
  }

  function gray(value) {
    return Math.round(255 * Math.min(1, Math.max(0, (value + 2) / 4)));
  }
  if (typeof module !== 'undefined') module.exports = {brightProbability, discreteFrame, velocity, flowFrame, gray};
  if (typeof document === 'undefined') return;
  const el = id => document.getElementById(id);
  let count = 0;
  const places = ['左上', '右上', '左下', '右下'];
  const fmt = n => String(Number(n.toFixed(3)));

  function tile(i, value, label, detail, active) {
    const box = document.createElement('div');
    box.className = 'mg-tile';
    if (active) box.classList.add('mg-active');
    if (value === null) box.classList.add('mg-unset');
    else {
      const level = gray(value);
      box.style.backgroundColor = 'rgb(' + [level,level,level].join(',') + ')';
      box.style.color = level < 118 ? 'white' : 'black';
    }
    for (const [tag, str] of [['small', places[i]], ['strong', label], ['small', detail]]) {
      const text = document.createElement(tag);
      text.textContent = str;
      box.append(text);
    }
    return box;
  }

  function render() {
    const pattern = el('mgPattern').value;
    const discrete = el('mgRoute').value === 'codes';
    const limit = discrete ? 4 : Number(el('mgSteps').value);
    el('mgDiscreteControl').hidden = !discrete;
    el('mgFlowControl').hidden = discrete;
    el('mgNext').disabled = count >= limit;
    el('mgNext').textContent = discrete ? '抽出下一枚图码' : '整张潜变量走一步';
    el('mgProgress').textContent = discrete ? '已生成 ' + count + ' / 4 枚图码' :
      '已更新 ' + count + ' / ' + limit + ' 步';
    const tiles = [];
    if (discrete) {
      const firstDraw = Number(el('mgDraw').value);
      const frame = discreteFrame(pattern, firstDraw, count);
      for (let i = 0; i < 4; i++) {
        const code = frame.codes[i];
        tiles.push(code === undefined ?
          tile(i, null, i === count ? '下一格' : '待生成', '', i === count) :
          tile(i, code === 1 ? 1 : -1, 'ID ' + code, code === 1 ? '亮码' : '暗码', false));
      }
      const last = frame.choices[count - 1];
      const history = last ? '刚才在' + places[count - 1] + '，P(亮)=' + fmt(last.p) +
        '、u=' + fmt(last.u) + '，选中 ID ' + last.code + '。' : '';
      const next = count < 4 ? '下一格是' + places[count] + '，P(亮)=' + fmt(frame.next) +
        '，待用 u=' + fmt([firstDraw,...laterDraws][count]) + '。' : '四枚 ID 已齐，按码本可还原整张灰度图。';
      el('mgReadout').textContent = history + next;
      const second = brightProbability(pattern, [firstDraw < 0.8 ? 1 : 0]);
      el('mgCompare').innerHTML = count === 0
        ? `<p>先预测第二格：若第一格抽到亮码（u₁ &lt; 0.8）与暗码（u₁ ≥ 0.8），第二格亮的条件概率会如何变化？点“抽出下一枚图码”核对。</p>`
        : `<p>↶ 刚抽到 ID ${last.code}，加入前缀 [${frame.codes.join(', ')}]</p><p>按当前首格结果，第二格亮的条件概率为 <mark>${fmt(second)}</mark>。把首格抽样点换成 ${firstDraw < 0.8 ? '0.9' : '0.2'}，再走一步核对。</p>`;
    } else {
      const frame = flowFrame(pattern, limit, count);
      el('mgCompare').innerHTML = frame.next ? '' : '<table><caption>终点潜变量与解析精确值对照</caption><thead><tr><th>位置</th><th>欧拉近似值</th><th>解析精确值</th><th>绝对误差</th></tr></thead><tbody>' +
        frame.z.map((value, i) => {
          const exact = patterns[pattern][i] + initialNoise[i];
          return `<tr><th>${places[i]}</th><td>${value.toFixed(3)}</td><td>${fmt(exact)}</td><td>${Math.abs(value-exact).toFixed(3)}</td></tr>`;
        }).join('') + '</tbody></table>';
      for (let i = 0; i < 4; i++) {
        const detail = frame.next ? '下一步 v = ' + fmt(frame.next[i]) : '终点潜变量';
        tiles.push(tile(i, frame.z[i], 'z = ' + fmt(frame.z[i]), detail, false));
      }
      const history = frame.last ? '左上格上一步：' + fmt(frame.last.z[0]) + ' + ' + fmt(1 / limit) +
        ' × (' + fmt(frame.last.v[0]) + ') = ' + fmt(frame.z[0]) + '（显示值最多保留三位小数）。' : '';
      el('mgReadout').textContent = 't = ' + fmt(frame.t) + '。' + history +
        (frame.next ? ' 当前四格共同作为输入，下一步每个位置都会收到一次速度更新。' : ' 抵达终点 t = 1，将当前整张潜变量送入解码器还原图像。');
    }
    el('mgGrid').replaceChildren(...tiles);
  }
  function reset() { count = 0; render(); }
  for (const id of ['mgRoute','mgPattern','mgDraw','mgSteps']) el(id).addEventListener('change', reset);
  el('mgNext').addEventListener('click', () => { count++; render(); });
  el('mgReset').addEventListener('click', reset);
  render();
})();
