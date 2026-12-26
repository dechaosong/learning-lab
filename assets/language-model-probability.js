(function (root) {
  'use strict';
  const BOS = '<s>', EOS = '</s>', UNK = '<unk>';
  const DEFAULT = '我 喜欢 猫\n我 喜欢 狗\n你 喜欢 猫';
  function split(text) { return text.trim() ? text.trim().split(/\s+/u) : []; }
  function train(text) {
    const lines = text.split(/\r?\n/u).map(split).filter(x => x.length);
    if (!lines.length) throw new Error('语料不能为空。');
    if (lines.flat().some(x => [BOS, EOS, UNK].includes(x))) throw new Error('请勿输入保留符号 <s>、</s>、<unk>。');
    const vocab = [...new Set(lines.flat())].concat([EOS, UNK]);
    const uni = new Map(vocab.map(x => [x, 0])), bi = new Map();
    let total = 0;
    for (const line of lines) {
      let prev = BOS;
      for (const word of [...line, EOS]) {
        uni.set(word, uni.get(word) + 1); total++;
        if (!bi.has(prev)) bi.set(prev, new Map());
        bi.get(prev).set(word, (bi.get(prev).get(word) || 0) + 1); prev = word;
      }
    }
    return {vocab, uni, bi, total, sentenceCount: lines.length};
  }
  function distribution(model, context, order = 2, alpha = 0) {
    if (![1, 2].includes(order) || !Number.isFinite(alpha) || alpha < 0) throw new Error('阶数须为 1 或 2，平滑系数须为非负有限数。');
    const counts = order === 1 ? model.uni : (model.bi.get(context) || new Map());
    const observed = [...counts.values()].reduce((a, b) => a + b, 0);
    const denominator = observed + alpha * model.vocab.length;
    return model.vocab.map(token => ({token, count: counts.get(token) || 0, numerator: (counts.get(token) || 0) + alpha, denominator,
      probability: denominator ? ((counts.get(token) || 0) + alpha) / denominator : null}));
  }
  function score(model, text, order = 2, alpha = 0, includeEOS = true) {
    const raw = split(text);
    if (!raw.length) throw new Error('评估句子不能为空。');
    if (raw.some(x => [BOS, EOS, UNK].includes(x))) throw new Error('评估句子请使用普通词，边界符由实验自动添加。');
    const tokens = raw.map(x => model.vocab.includes(x) ? x : UNK);
    if (includeEOS) tokens.push(EOS);
    let prev = BOS, logProbability = 0;
    const steps = tokens.map((token, i) => {
      const rows = distribution(model, prev, order, alpha);
      const row = rows.find(x => x.token === token);
      const p = row.probability;
      const loss = p === null ? NaN : -Math.log(p);
      // Every continuation of a zero-probability prefix has joint probability zero,
      // even when counts cannot determine a later local conditional.
      if (logProbability !== -Infinity) logProbability -= loss;
      const step = {token, original: raw[i] || EOS, context: prev, rows, p, loss, logProbability};
      prev = token;
      return step;
    });
    return {steps, n: tokens.length, logProbability, probability: Math.exp(logProbability), nll: -logProbability / tokens.length, ppl: Math.exp(-logProbability / tokens.length)};
  }
  const api = {BOS, EOS, UNK, DEFAULT, split, train, distribution, score};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.NGramLab = api;
  if (typeof document === 'undefined') return;
  const $ = id => document.getElementById(id);
  const format = x => Number.isNaN(x) ? '未定义' : x === null ? '未定义' : x === -Infinity ? '−∞' : x === Infinity ? '∞' : x === 0 ? '0' : Math.abs(x) < .00001 ? x.toExponential(4) : x.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
  function probabilityText(log) {
    const p = Math.exp(log);
    return p === 0 && Number.isFinite(log) ? '正数（已下溢）' : format(p);
  }
  function productText(steps, count) {
    if (!count) return '出发时还没有选词，空前缀的概率是 1。点击“单步：计入当前目标”沿一条分支前进。';
    const edge = steps[count - 1];
    if (edge.p === null) return '此前已走过零概率的分支，当前路径的概率仍为 0。此处上下文没有计数，无法估计这个局部条件概率。';
    const previous = count === 1 ? 0 : steps[count - 2].logProbability;
    return '上一前缀的概率 × 这一步的条件概率 ≈ 新前缀的概率：' +
      probabilityText(previous) + ' × ' + format(edge.p) + ' ≈ ' + probabilityText(edge.logProbability);
  }
  const defaultVocab = train(DEFAULT).vocab;
  let result, model, shown = 0;
  function el(tag, content, className) { const x = document.createElement(tag); if (content !== undefined) x.textContent = content; if (className) x.className = className; return x; }
  function render() {
    const step = result.steps[Math.min(shown, result.n - 1)];
    $('probContext').textContent = shown === result.n ? '已走完整句。下表保留最后一次预测。' : `▷ 待预测第 ${shown + 1} 项：${step.original}；条件上下文：${$('ngramOrder').value === '1' ? 'Unigram（忽略上下文）' : step.context}`;
    const tbody = $('distributionBody'); tbody.replaceChildren();
    step.rows.forEach(row => {
      const tr = el('tr'); if (row.token === step.token) tr.className = 'selected-row';
      [row.token, row.count, `${format(row.numerator)} / ${format(row.denominator)}`, format(row.probability)].forEach(value => tr.append(el('td', value)));
      const td = el('td'); const bar = el('span', '', 'prob-bar'); bar.style.width = `${(row.probability || 0) * 100}%`; td.append(bar); tr.append(td); tbody.append(tr);
    });
    const path = $('probPath'); path.replaceChildren(el('span', BOS, 'token'));
    result.steps.slice(0, shown).forEach(s => { path.append(el('span', `${s===result.steps[shown-1]?'✓ 刚计入':'→'} ${s.token} [p=${s.p===null?'0/0 未定义':format(s.p)}]`, 'token')); });
    const logs = $('probSteps'); logs.replaceChildren();
    result.steps.slice(0, shown).forEach((s, i) => logs.append(el('li', `${i + 1}. ${s.original === s.token ? s.token : s.original + ' → ' + s.token}：p = ${format(s.p)}；−ln p = ${format(s.loss)}；累计 ln P = ${format(s.logProbability)}`)));
    const log = shown ? result.steps[shown - 1].logProbability : 0;
    $('probProduct').textContent = (shown?'✓ 第 '+shown+' 项 · ':'')+productText(result.steps, shown);
    $('probReadout').textContent = `已计 ${shown} / ${result.n} 项 · 总损失 = ${format(-log)} · P = ${probabilityText(log)} · 平均 NLL = ${shown ? format(-log / shown) : '—'} nat/token · PPL = ${shown ? format(Math.exp(-log / shown)) : '—'}`;
    $('probNext').disabled = shown >= result.n;
    $('probStatus').textContent = result.steps.some(s => s.p === null) ? '此路径先经过了零概率边，因此整句 P = 0，NLL 与 PPL 均为 ∞。之后的未见上下文没有计数，局部条件概率 0/0 未定义，可开启平滑对照。' : result.steps.some(s => s.p === 0) ? '注意：目标路径存在零概率边。走到该步后 NLL 与 PPL 会变为 ∞，可开启平滑对照。' : `词表大小 V = ${model.vocab.length}（含 EOS、UNK）；训练目标数 = ${model.total}；本次评估 ${result.n} 项。`;
  }
  function rebuild() {
    try {
      model = train($('corpusInput').value);
      const added = model.vocab.filter(t => !defaultVocab.includes(t));
      const removed = defaultVocab.filter(t => !model.vocab.includes(t));
      $('probVocab').textContent = 'V = ' + model.vocab.length + '。与默认训练语料相比，新增 ' +
        (added.join('、') || '无') + '，移除 ' + (removed.join('、') || '无') + '。';
      result = score(model, $('sequenceInput').value, Number($('ngramOrder').value), Number($('smoothing').value), $('includeEOS').checked);
      shown = 0; render();
    } catch (e) { $('probVocab').textContent = ''; result = null; $('probStatus').textContent = e.message; $('probNext').disabled = true; $('probReadout').textContent = '输入无效，未计算。'; $('probProduct').textContent = ''; $('distributionBody').replaceChildren(); $('probPath').replaceChildren(); $('probSteps').replaceChildren(); $('probContext').textContent = '请修正输入。'; }
  }
  $('probApply').addEventListener('click', rebuild);
  $('probNext').addEventListener('click', () => { if (result) { shown++; render(); } });
  $('probAll').addEventListener('click', () => { if (result) { shown = result.n; render(); } });
  $('probRewind').addEventListener('click', () => { if (result) { shown = 0; render(); } });
  $('probReset').addEventListener('click', () => { $('corpusInput').value = DEFAULT; $('sequenceInput').value = '我 喜欢 猫'; $('ngramOrder').value = '2'; $('smoothing').value = '0'; $('includeEOS').checked = true; rebuild(); });
  $('probZero').addEventListener('click', () => { $('corpusInput').value = DEFAULT; $('sequenceInput').value = '我 猫'; $('ngramOrder').value = '2'; $('smoothing').value = '0'; $('includeEOS').checked = true; rebuild(); });
  ['corpusInput', 'sequenceInput', 'ngramOrder', 'smoothing', 'includeEOS'].forEach(id => $(id).addEventListener('input', rebuild));
  rebuild();
})(typeof globalThis !== 'undefined' ? globalThis : this);
