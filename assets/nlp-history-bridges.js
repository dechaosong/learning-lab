(function (root) {
  'use strict';
  // Original two-dimensional teaching parameters, not trained language features.
  const sources = [[1, 0], [0, 1], [-1, -1]];
  const states = [[-1, 1], [1, -1], [0, 0]];
  function additive(state, memory, masked = -1) {
    if (!Array.isArray(state) || state.length !== 2 || !state.every(Number.isFinite) ||
      !Array.isArray(memory) || !memory.length || memory.some(h => !Array.isArray(h) || h.length !== 2 || !h.every(Number.isFinite)) ||
      !Number.isInteger(masked) || masked < -1 || masked >= memory.length || (memory.length === 1 && masked === 0)) {
      throw new RangeError('需要二维有限状态、至少一个可见来源和合法遮挡位置');
    }
    // Ws = Wh = I_2, v = [1, 1]. Mask removes a stored annotation, not an input token.
    const scores = memory.map(h => Math.tanh(state[0] + h[0]) + Math.tanh(state[1] + h[1]));
    const max = Math.max(...scores.filter((_, j) => j !== masked));
    const exp = scores.map((e, j) => j === masked ? 0 : Math.exp(e - max));
    const denominator = exp.reduce((a, b) => a + b, 0);
    const weights = exp.map(e => e / denominator);
    const context = [0, 1].map(k => memory.reduce((sum, h, j) => sum + weights[j] * h[k], 0));
    return { scores, weights, context };
  }
  function compute(step = 0, mode = 'attention', masked = -1) {
    if (!Number.isInteger(step) || step < 0 || step >= states.length || !['attention', 'fixed'].includes(mode)) throw new RangeError('未知解码步或路径');
    if (mode === 'fixed') return { scores: null, weights: [0, 0, 1], context: sources[2].slice() };
    return additive(states[step], sources, masked);
  }
  const api = { additive, compute, sources, states };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.NLPHistoryBridges = api;
  if (typeof document === 'undefined') return;
  const lab = document.getElementById('nh-alignment-lab');
  if (!lab) return;
  const step = document.getElementById('nh-step');
  const mode = document.getElementById('nh-mode');
  const mask = document.getElementById('nh-mask');
  const f = x => x.toFixed(3);
  const vector = x => '[' + x.map(f).join(', ') + ']';
  function render() {
    const t = Number(step.value), fixed = mode.value === 'fixed';
    mask.disabled = fixed;
    const masked = fixed ? -1 : Number(mask.value);
    const r = compute(t, mode.value, masked);
    const arrow = 'marker-end="url(#nh-dynamic-arrow)"';
    let content = '<title id="nh-path-title">' + (fixed ? '固定摘要模式：直接读取末状态 h₃，不计算注意力分数或权重' : '来源表示分别用于加性打分与内容加权，得到上下文') + '</title><defs><marker id="nh-dynamic-arrow" markerUnits="userSpaceOnUse" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="context-stroke"/></marker></defs>';
    content += '<text x="22" y="24" class="nh-label">' + (fixed ? '① 保存的来源表示：只读取固定末状态 h₃' : '① 每个 hⱼ 同时参与“打分”与“内容汇总”两条路径') + '</text>';
    content += '<rect class="nh-teal" x="16" y="150" width="150" height="66" rx="9"/><text x="28" y="174">上一步 s' + t + '</text><text x="28" y="199">' + vector(states[t]) + '</text>';
    if (!fixed) {
      content += '<rect class="nh-box" x="16" y="260" width="150" height="70" rx="9"/><text x="91" y="282" text-anchor="middle">② Softmax</text><text x="91" y="303" text-anchor="middle" class="nh-small">分数向量 [e₁, e₂, e₃]</text><text x="91" y="322" text-anchor="middle" class="nh-small">沿所有可见来源归一化</text><path class="nh-back" d="M91 330V350H745"/>';
    } else content += '<text x="22" y="270" class="nh-small">固定末状态：不打分、不归一化</text>';
    [265, 505, 745].forEach((x, j) => {
      const visible = masked !== j, weight = r.weights[j];
      content += '<g data-nh-source="' + j + '" opacity="' + (visible ? 1 : .36) + '"><rect class="nh-box" x="' + (x - 82) + '" y="48" width="164" height="56" rx="9"/><text text-anchor="middle" x="' + x + '" y="70">来源 ' + (j + 1) + ' · h' + (j + 1) + '</text><text text-anchor="middle" x="' + x + '" y="92">' + vector(sources[j]) + '</text>';
      if (!fixed) {
        content += '<path class="nh-line" d="M' + x + ' 104V145" ' + arrow + '/><path class="nh-back" d="M95 150V126H' + (x - 92) + 'V180H' + (x - 82) + '" ' + arrow + '/>';
        content += '<rect class="nh-box" x="' + (x - 80) + '" y="147" width="160" height="66" rx="8"/><text text-anchor="middle" x="' + x + '" y="174">e' + (j + 1) + ' = ' + f(r.scores[j]) + '</text><text text-anchor="middle" x="' + x + '" y="198" class="nh-small">' + (visible ? '标量分数，不是内容' : '遮挡：不进归一化分母') + '</text>';
        if (visible) content += '<path class="nh-line" d="M' + x + ' 213V238H91V258" ' + arrow + '/>';
        content += '<path class="nh-back" d="M' + x + ' 350V369" ' + arrow + '/><text x="' + x + '" y="341" text-anchor="middle" class="nh-small">α' + (j + 1) + ' = ' + f(weight) + '</text>';
        if (visible) content += '<path d="M' + (x + 82) + ' 76H' + (x + 103) + 'V398H' + (x + 90) + '" fill="none" stroke="#247d6b" stroke-width="2.5" ' + arrow + '/>';
        content += '<rect class="nh-teal" x="' + (x - 90) + '" y="372" width="180" height="58" rx="8"/><text text-anchor="middle" x="' + x + '" y="395">α' + (j + 1) + ' × 原 h' + (j + 1) + '</text><text text-anchor="middle" x="' + x + '" y="418" class="nh-small">' + vector(sources[j].map(value => value * weight)) + '</text>';
      }
      const y = fixed ? 104 : 430;
      if (weight > 0) content += '<path data-nh-weight="' + weight + '" d="M' + x + ' ' + y + 'Q' + x + ' 447 490 468" fill="none" stroke="#247d6b" stroke-width="' + (2 + 14 * weight) + '" opacity=".68" ' + arrow + '/>';
      content += '</g>';
    });
    content += '<rect class="nh-teal" x="340" y="470" width="300" height="64" rx="10"/><text text-anchor="middle" x="490" y="494">③ ' + (fixed ? 'c = 末状态 h₃' : 'cₜ = Σ αₜⱼ hⱼ') + '</text><text text-anchor="middle" x="490" y="519">' + vector(r.context) + '</text><path class="nh-line" d="M640 502H703" ' + arrow + '/><rect class="nh-box" x="710" y="473" width="132" height="60" rx="9"/><text x="724" y="497">交给 Decoder</text><text x="724" y="520" class="nh-small">供下一步生成使用</text><text x="22" y="568" class="nh-small">' + (fixed ? '这里只画末状态的读取；它已汇总过整个源序列，不等于只看最后一个词。' : '绿色实线传内容 h；虚线传状态 / 权重。输出是向量加权和，不能把标量分数直接相加当成 c。') + '</text>';
    document.getElementById('nh-path').innerHTML = content;
    const top = r.weights.indexOf(Math.max(...r.weights)) + 1;
    document.getElementById('nh-status').textContent = fixed
      ? '固定状态路径：切换解码步仍读取 c = [−1, −1]。不同解码步仍可有不同输出；这里只比较读取的来源信息。'
      : '第 ' + (t + 1) + ' 步：最大权重来源 ' + top + (masked < 0 ? '；全部来源可见' : '；遮掉已存表示 h' + (masked + 1)) + '。权重和 = ' + r.weights.reduce((a, b) => a + b, 0).toFixed(6) + '，上下文 c = ' + vector(r.context) + '。';
    document.getElementById('nh-numbers').innerHTML = '<dt>给定状态</dt><dd>' + vector(states[t]) + '</dd><dt>加性分数</dt><dd>' + (r.scores ? r.scores.map(f).join(' / ') : '未计算') + '</dd><dt>读取系数</dt><dd>' + r.weights.map(f).join(' / ') + '</dd><dt>上下文</dt><dd>' + vector(r.context) + '</dd>';
  }
  [step, mode, mask].forEach(control => control.addEventListener('change', render));
  document.getElementById('nh-reset').addEventListener('click', () => { step.value = '0'; mode.value = 'attention'; mask.value = '-1'; render(); });
  render();
})(typeof globalThis !== 'undefined' ? globalThis : this);
