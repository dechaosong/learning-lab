(function (root) {
  'use strict';
  const vocab = ['简', '详', '<EOS>'];
  const initial = [[0.2, -0.1, 0], [0.1, -0.1, 0], [0, 0, 0.2], [0.1, 0, 0.1]];
  const train = { name: '请简短确认', x: 1, chosen: [0, 2], rejected: [1, 0, 2] };
  const held = { name: '请完整解释（留出）', x: -1, chosen: [1, 0, 2], rejected: [0, 2] };
  const clone = a => a.map(r => r.slice());
  const zero = () => Array.from({ length: 4 }, () => [0, 0, 0]);
  function finite(n, name) { if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error(name + '必须为有限数。'); }
  function softplus(x) { finite(x, '输入'); return Math.max(0, x) + Math.log1p(Math.exp(-Math.abs(x))); }
  function sigmoid(x) { return x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x)); }
  function objective(lc, lr, rc, rr, beta) {
    [lc, lr, rc, rr, beta].forEach(n => finite(n, 'logprob / β'));
    if (beta <= 0 || beta > 10) throw new Error('β 需在 (0, 10] 内。');
    const chosenRatio = lc - rc, rejectedRatio = lr - rr;
    const margin = chosenRatio - rejectedRatio, z = beta * margin;
    return { chosenRatio, rejectedRatio, margin, z, loss: softplus(-z), preference: sigmoid(z), factor: -beta * sigmoid(-z) };
  }
  function four(pc, pr, qc, qr, beta) {
    [pc, pr, qc, qr].forEach(p => { finite(p, '概率'); if (p <= 0 || p > 1) throw new Error('四个概率都必须大于 0 且不超过 1。'); });
    if (pc + pr > 1 || qc + qr > 1) throw new Error('同一策略下两个互斥完整响应的概率和不能超过 1。');
    return Object.assign(objective(Math.log(pc), Math.log(pr), Math.log(qc), Math.log(qr), beta), { policyRest: 1 - pc - pr, refRest: 1 - qc - qr });
  }
  function validate(weights) {
    if (!Array.isArray(weights) || weights.length !== 4 || weights.some(r => !Array.isArray(r) || r.length !== 3)) throw new Error('参数形状须为 4×3。');
    weights.flat().forEach(n => finite(n, '参数'));
  }
  function distribution(weights, x, previous) {
    validate(weights); finite(x, 'prompt 特征');
    if (![null, 0, 1].includes(previous)) throw new Error('EOS 后停止，不能继续计算下一 Token。');
    const features = [1, x, previous === 0 ? 1 : 0, previous === 1 ? 1 : 0];
    const logits = vocab.map((_, j) => weights.reduce((v, row, i) => v + row[j] * features[i], 0));
    const max = Math.max(...logits), logDen = Math.log(logits.reduce((s, v) => s + Math.exp(v - max), 0));
    const logs = logits.map(v => v - max - logDen);
    return { features, logits, logs, probs: logs.map(Math.exp) };
  }
  function sequence(weights, pair, tokens) {
    if (!Array.isArray(tokens) || !tokens.length || tokens[tokens.length - 1] !== 2 || tokens.slice(0, -1).some(t => t !== 0 && t !== 1)) throw new Error('完整响应必须仅在末尾包含 EOS。');
    const gradient = zero(), rows = []; let logp = 0, previous = null;
    tokens.forEach((token, index) => {
      const d = distribution(weights, pair.x, previous);
      logp += d.logs[token];
      d.features.forEach((f, i) => vocab.forEach((_, j) => { gradient[i][j] += f * ((j === token ? 1 : 0) - d.probs[j]); }));
      rows.push({ index, previous, token, logp: d.logs[token], cumulative: logp, probs: d.probs });
      previous = token;
    });
    return { logp, probability: Math.exp(logp), gradient, rows };
  }
  function evaluate(weights, reference, pair, beta) {
    const chosen = sequence(weights, pair, pair.chosen), rejected = sequence(weights, pair, pair.rejected);
    const refChosen = sequence(reference, pair, pair.chosen), refRejected = sequence(reference, pair, pair.rejected);
    const o = objective(chosen.logp, rejected.logp, refChosen.logp, refRejected.logp, beta);
    const gradient = chosen.gradient.map((r, i) => r.map((v, j) => o.factor * (v - rejected.gradient[i][j])));
    return Object.assign(o, { chosen, rejected, refChosen, refRejected, gradient });
  }
  function update(weights, reference, pair, beta, rate) {
    finite(rate, '学习率'); if (rate <= 0 || rate > 2) throw new Error('学习率 η 需在 (0, 2] 内。');
    const before = evaluate(weights, reference, pair, beta);
    const next = weights.map((r, i) => r.map((v, j) => v - rate * before.gradient[i][j]));
    return { weights: next, before, after: evaluate(next, reference, pair, beta) };
  }
  function ablation(weights, reference, beta, group) {
    const rows = {both:[0,1], simple:[2], detail:[3]}[group];
    const copy = clone(weights);
    for (const i of rows) copy[i] = reference[i].slice();
    return evaluate(copy, reference, held, beta).loss;
  }
  const ratio = v => v.chosen.probability / v.rejected.probability;
  const display = n => n !== 0 && (Math.abs(n) < 1e-6 || Math.abs(n) >= 1e6) ? n.toExponential(5) : n.toFixed(6);
  function feedback(before, after) {
    function change(name, a, b) {
      const trend = b > a ? '上升' : b < a ? '下降' : '不变';
      const percent = Math.abs((b - a) / a) * 100;
      const format = a !== b && display(a) === display(b) ? String : display;
      return name + ' ' + format(a) + ' → ' + format(b) + '（' + trend + (a === b ? '' : ' ' + Number(percent.toPrecision(5)) + '%') + '）';
    }
    return [
      change('chosen 绝对概率', before.chosen.probability, after.chosen.probability),
      change('rejected 绝对概率', before.rejected.probability, after.rejected.probability),
      change('两者概率比', ratio(before), ratio(after))
    ].join('，');
  }
  const api = { ablation, feedback, vocab, initial: clone(initial), train, held, clone, softplus, sigmoid, objective, four, distribution, sequence, evaluate, update };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DPO = api;
  if (typeof document === 'undefined') return;
  const $ = id => document.getElementById(id), f = (v, n = 6) => v.toFixed(n);
  function number(id) { const raw = $(id).value.trim(); if (!raw) throw new Error('请填写全部数值，不能留空。'); const n = Number(raw); finite(n, '输入'); return n; }
  function hand() {
    try {
      const v = four(number('dpoPc'), number('dpoPr'), number('dpoQc'), number('dpoQr'), number('dpoHandBeta'));
      $('dpoHandError').textContent = '';
      $('dpoHandResult').textContent = 'chosen 对数概率比 = ' + f(v.chosenRatio) + '\nrejected 对数概率比 = ' + f(v.rejectedRatio) + '\n相对优势 Δ = ' + f(v.margin) + '；偏好打分 z = βΔ = ' + f(v.z) + '\n偏好拟合概率 σ(z) = ' + f(v.preference) + '；DPO 损失 = ' + f(v.loss) + '\n其他完整响应的概率余量：当前策略 ' + f(v.policyRest) + '；参考策略 ' + f(v.refRest);
    } catch (e) { $('dpoHandError').textContent = e.message; $('dpoHandResult').textContent = '输入无效，未计算。'; }
  }
  $('dpoHandCalc').addEventListener('click', hand);
  $('dpoHandReset').addEventListener('click', () => { ['dpoPc', 'dpoPr', 'dpoQc', 'dpoQr', 'dpoHandBeta'].forEach((id, i) => { $(id).value = [0.4, 0.2, 0.25, 0.25, 0.1][i]; }); hand(); });
  let weights = clone(initial), reference = clone(initial), step = 0, phase = 0, last = null, beta = 0.5, rate = 0.3;
  const names = ['b（共享偏置）', 'u（prompt 特征）', 'v简（上个 Token = 简）', 'v详（上个 Token = 详）'];
  function rowsHTML(v, label, ref) { return v.rows.map(r => '<tr><td>' + label + '</td><td>' + (r.index + 1) + '</td><td>' + (r.previous === null ? '起始' : vocab[r.previous]) + '</td><td>' + vocab[r.token].replace('<EOS>', '&lt;EOS&gt;') + '</td><td>' + r.probs.map(p => f(p, 4)).join(' / ') + '</td><td>' + f(r.logp) + '</td><td>' + f(r.cumulative) + '</td><td>'+f(ref.rows[r.index].cumulative)+'</td></tr>').join(''); }
  function render() {
    const v = evaluate(weights, reference, train, beta), h = evaluate(weights, reference, held, beta);
    $('dpoState').textContent = '第 ' + step + ' / 60 步 · β = ' + beta + ' · η = ' + rate + ' · 展示阶段 ' + phase + ' / 3';
    $('dpoTokens').hidden = phase < 1; $('dpoMargin').hidden = phase < 2; $('dpoGradient').hidden = phase < 3;
    $('dpoTokenRows').innerHTML = rowsHTML(v.chosen, 'chosen',v.refChosen) + rowsHTML(v.rejected, 'rejected',v.refRejected);
    $('dpoMarginText').textContent = '当前策略：ln π(y⁺|x) = ' + f(v.chosen.logp) + '；ln π(y⁻|x) = ' + f(v.rejected.logp) + '\n固定参考：ln π_ref(y⁺|x) = ' + f(v.refChosen.logp) + '；ln π_ref(y⁻|x) = ' + f(v.refRejected.logp) + '\n相对优势 Δ = (' + f(v.chosenRatio) + ') − (' + f(v.rejectedRatio) + ') = ' + f(v.margin) + '\nz = ' + f(v.z) + '；loss = ' + f(v.loss) + '；梯度系数 −βσ(−z) = ' + f(v.factor);
    $('dpoParameterRows').innerHTML = weights.map((r, i) => r.map((w, j) => '<tr><td>' + names[i] + ' → ' + vocab[j].replace('<EOS>', '&lt;EOS&gt;') + '</td><td>' + f(reference[i][j]) + '</td><td>' + f(w) + '</td><td>' + f(v.gradient[i][j]) + '</td><td>' + f(w - rate * v.gradient[i][j]) + '</td></tr>').join('')).join('');
    $('dpoMetrics').innerHTML = [[v, '训练集'], [h, '留出集']].map(([a, name]) => '<tr><th>' + name + '</th><td>' + display(a.chosen.probability) + '</td><td>' + display(a.rejected.probability) + '</td><td>' + display(ratio(a)) + '</td><td>' + display(a.refChosen.probability/a.refRejected.probability) + '</td><td>' + f(a.margin) + '</td><td>' + f(a.loss) + '</td><td>' + f(1 - a.chosen.probability - a.rejected.probability) + '</td></tr>').join('');
    $('dpoReveal').disabled = phase >= 3; $('dpoUpdate').disabled = phase < 3 || step >= 60; $('dpoRepeat').disabled = step >= 60;
    const restored = ablation(weights, reference, beta, $('dpoAblate').value);
    $('dpoAblation').textContent = '第 ' + step + ' 步，留出 loss ' + display(h.loss) + ' → ' + display(restored) + '（恢复后）。初始 ln 2 ≈ ' + f(Math.LN2) + '。';
    $('dpoLast').textContent = last || '尚未更新。当前策略等于参考策略时，尽管两条响应长度和绝对概率不同，Δ 仍为 0，损失为 ln 2。';
  }
  function takeStep() {
    const oldHeld = evaluate(weights, reference, held, beta), u = update(weights, reference, train, beta, rate);
    weights = u.weights; step++; const newHeld = evaluate(weights, reference, held, beta);
    if(step===30){
      $('dpoPinned').textContent = '第 29 → 30 步现象记录：' + feedback(u.before, u.after) + '。';
    }
    last = '第 ' + (step - 1) + ' → ' + step + ' 步：训练 Δ ' + f(u.before.margin) + ' → ' + f(u.after.margin) + '；训练 loss ' + f(u.before.loss) + ' → ' + f(u.after.loss) + '；' + feedback(u.before, u.after) + '；留出 loss ' + f(oldHeld.loss) + ' → ' + f(newHeld.loss) + '。';
  }
  $('dpoAblate').addEventListener('change',render);
  $('dpoReveal').addEventListener('click', () => { phase = Math.min(3, phase + 1); render(); });
  $('dpoUpdate').addEventListener('click', () => { if (step < 60 && phase === 3) { takeStep(); render(); } });
  $('dpoRepeat').addEventListener('click', () => { for (let i = 0; i < 5 && step < 60; i++) takeStep(); phase = 3; render(); });
  $('dpoApply').addEventListener('click', () => {
    try { const b = number('dpoBeta'), r = number('dpoRate'); update(initial, initial, train, b, r); beta = b; rate = r; reset(); }
    catch (e) { $('dpoError').textContent = e.message; }
  });
  function reset() { $('dpoAblate').value = 'both'; $('dpoPinned').textContent='';weights = clone(initial); reference = clone(initial); step = 0; phase = 0; last = null; $('dpoError').textContent = ''; render(); }
  $('dpoReset').addEventListener('click', () => { beta = 0.5; rate = 0.3; $('dpoBeta').value = beta; $('dpoRate').value = rate; reset(); });
  hand(); render();
})(typeof globalThis !== 'undefined' ? globalThis : this);
