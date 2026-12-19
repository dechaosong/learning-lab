(function () {
  'use strict';
  function vector(v) {
    if (!Array.isArray(v) || !v.length || v.some(x => !Number.isFinite(x))) throw new Error('向量必须包含有限数值。');
    return v;
  }
  function dot(a, b) {
    vector(a); vector(b);
    if (a.length !== b.length) throw new Error('两个向量的维数必须一致。');
    const result = a.reduce((sum, x, i) => sum + x * b[i], 0);
    if (!Number.isFinite(result)) throw new Error('点积超出数值范围。');
    return result;
  }
  function cosine(a, b) {
    vector(a); vector(b);
    if (a.length !== b.length) throw new Error('两个向量的维数必须一致。');
    const sa = Math.max(...a.map(Math.abs)), sb = Math.max(...b.map(Math.abs));
    if (sa === 0 || sb === 0) return null;
    const ua = a.map(x => x / sa), ub = b.map(x => x / sb);
    return Math.max(-1, Math.min(1, dot(ua, ub) / (Math.hypot(...ua) * Math.hypot(...ub))));
  }
  function lookup(table, id) {
    if (!Number.isInteger(id) || id < 0 || id >= table.length) throw new Error('ID 不在词表范围内。');
    return vector(table[id]).slice();
  }
  function bag(tokens, vocabulary) {
    const counts = vocabulary.map(() => 0), unknown = [];
    tokens.forEach(token => {
      const index = vocabulary.indexOf(token);
      if (index < 0) unknown.push(token); else counts[index]++;
    });
    return {counts, unknown};
  }
  function contextual(base, context, alpha) {
    vector(base);
    if (!context.length || !Number.isFinite(alpha)) throw new Error('需要上下文和有限的混合系数。');
    context.forEach(v => { vector(v); if (v.length !== base.length) throw new Error('上下文维数不一致。'); });
    const mean = base.map((_, j) => context.reduce((s, v) => s + v[j] / context.length, 0));
    const result = base.map((x, j) => x + alpha * mean[j]);
    vector(result);
    return {mean, result};
  }
  const api = {dot, cosine, lookup, bag, contextual};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  const $ = id => document.getElementById(id);
  const fmt = n => n === null ? '未定义（零向量）' : Number(n.toFixed(4)).toString();
  const vf = v => '[' + v.map(fmt).join(', ') + ']';
  const words = ['苹果', '果园', '采摘', '芯片', '发布', '梨', '电脑'];
  const table = [[0.8, 0.8], [1.6, 0.2], [1.4, 0], [0.1, 1.5], [0.2, 1.3], [2.5, 0.3], [0.2, 2]];
  let phase = 0;
  $('embeddingTable').innerHTML = '<table class="matrix-table"><caption>示例参数表 E ∈ R⁷ˣ²（ID 从 0 开始）</caption><thead><tr><th>ID</th><th>Token</th><th>坐标 1</th><th>坐标 2</th></tr></thead><tbody>' + table.map((v, i) => '<tr data-id="' + i + '"><th>' + i + '</th><td>' + words[i] + '</td><td>' + v[0] + '</td><td>' + v[1] + '</td></tr>').join('') + '</tbody></table>';
  $('lookupId').innerHTML = words.map((w, i) => '<option value="' + i + '">' + i + ' · ' + w + '</option>').join('');
  function updateLookup() {
    const id = Number($('lookupId').value), hot = words.map((_, i) => i === id ? 1 : 0);
    $('lookupResult').textContent = 'one-hot = ' + vf(hot) + '；one-hot × E = E[' + id + '] = ' + vf(lookup(table, id));
    document.querySelectorAll('#embeddingTable tr[data-id]').forEach(row => row.classList.toggle('selected', Number(row.dataset.id) === id));
  }
  function updateBag() {
    const vocabulary = ['我', '你', '喜欢', '猫', '狗'];
    const tokens = $('bagText').value.trim().split(/\s+/).filter(Boolean), result = bag(tokens, vocabulary);
    $('bagResult').textContent = '词表 [' + vocabulary.join(', ') + '] → 词袋 ' + vf(result.counts) + (result.unknown.length ? '。词表外：' + result.unknown.join('、') + '（未收录在词表中）' : '。');
  }
  function drawVectors(left, right) {
    const p = v => [50 + v[0] * 75, 310 - v[1] * 75];
    const vectors = [{v: table[0], label: '共享 E[0]', color: '#65788c'}];
    if (phase===4 && left.every((v,i)=>v===right[i])) vectors[0].label='双语境重合';
    else if (phase === 4) vectors.push({v: left, label: '果园语境', color: '#188778'}, {v: right, label: '芯片语境', color: '#3866d9'});
    $('vectorPlot').innerHTML = '<title>人工二维向量对照</title><desc>灰色为初始苹果向量，绿色和蓝色为两种语境下的结果，精确数值见旁边表格。</desc><path d="M50 25 V310 H365" fill="none" stroke="#8e9db0"/><text x="330" y="335">坐标 1</text><text x="8" y="20">坐标 2</text>' + [1,2,3].map(n => '<text x="' + (50+n*75) + '" y="330">' + n + '</text><text x="25" y="' + (315-n*75) + '">' + n + '</text>').join('') + vectors.map((o,i) => { const [x,y] = p(o.v); return '<line x1="50" y1="310" x2="' + x + '" y2="' + y + '" stroke="' + o.color + '" stroke-width="3"/><circle cx="' + x + '" cy="' + y + '" r="5" fill="' + o.color + '"/><text x="' + (x+7) + '" y="' + (y + (i === 0 ? 18 : i === 1 ? -8 : -30)) + '" fill="' + o.color + '">' + o.label + '</text>'; }).join('');
  }
  function updateContext() {
    const alpha = Number($('contextMix').value), left = contextual(table[0], [table[1], table[2]], alpha), right = contextual(table[0], [table[3], table[4]], alpha);
    $('mixValue').textContent = alpha.toFixed(1);
    const labels = ['0 / 4 · 先看相同 Token', '1 / 4 · 转为相同 ID', '2 / 4 · 查同一行 Embedding', '3 / 4 · 汇总各自上下文', '4 / 4 · 比较两个结果'];
    $('contextStep').textContent = labels[phase];
    $('contextNext').disabled = phase === 4;
    document.querySelectorAll('[data-rep-stage]').forEach(el => { el.hidden = Number(el.dataset.repStage) > phase; });
    $('meanLeft').textContent = vf(left.mean); $('meanRight').textContent = vf(right.mean);
    $('hiddenLeft').textContent = vf(left.result); $('hiddenRight').textContent = vf(right.result);
    $('contextEquation').textContent = 'h果园 = [0.8, 0.8] + ' + alpha.toFixed(1) + ' × ' + vf(left.mean) + ' = ' + vf(left.result) + '；h芯片 = ' + vf(right.result);
    drawVectors(phase === 4 ? left.result : table[0], phase === 4 ? right.result : table[0]);
    const current = $('contextSide').value === 'left' ? left.result : right.result;
    const metric = $('similarityMetric').value;
    const source = phase === 4 ? current : table[0];
    const rank = source => words.map((word,i) => ({word, value: metric === 'dot' ? dot(source, table[i]) : cosine(source, table[i])})).sort((a,b) => b.value - a.value);
    const ranked=rank(source);
    if(phase===4){
      const same=rank(left.result).every((item,i)=>item.word===rank(right.result)[i].word);
      $('contextEquation').textContent+=(alpha===0?'。邻居均值不同，但乘以 0 后都只剩初始向量。':'。')+'两种语境的邻居排序'+(same?'相同':'不同')+'。';
    }
    $('neighbors').innerHTML = '<table class="matrix-table"><caption>' + (phase === 4 ? '当前语境表示' : '初始苹果向量') + '与静态词表各行比较（包含自身 Token）</caption><thead><tr><th>Token</th><th>' + (metric === 'dot' ? '点积' : '余弦') + '</th></tr></thead><tbody>' + ranked.map(r => '<tr><th>' + r.word + '</th><td>' + fmt(r.value) + '</td></tr>').join('') + '</tbody></table>';
  }
  function updateSimilarity() {
    const ids = ['a1', 'a2', 'b1', 'b2'];
    const values = ids.map(id => $(id).value.trim());
    if (values.some(v => v === '' || !Number.isFinite(Number(v)))) { $('similarityResult').textContent = '请在四个坐标中填写有限数值；空输入不按 0 处理。'; return; }
    const n = values.map(Number), a = n.slice(0,2), b = n.slice(2);
    try {
      $('similarityResult').textContent = '点积 = ' + n[0] + ' × ' + n[2] + ' + ' + n[1] + ' × ' + n[3] + ' = ' + fmt(dot(a,b)) + '；‖a‖ = ' + fmt(Math.hypot(...a)) + '，‖b‖ = ' + fmt(Math.hypot(...b)) + '；余弦 = ' + fmt(cosine(a,b));
    } catch (e) { $('similarityResult').textContent = e.message; }
  }
  $('lookupId').addEventListener('change', updateLookup);
  $('bagText').addEventListener('input', updateBag);
  $('reverseBag').addEventListener('click', () => { $('bagText').value = $('bagText').value.trim().split(/\s+/).reverse().join(' '); updateBag(); });
  $('contextNext').addEventListener('click', () => { phase = Math.min(4, phase + 1); updateContext(); });
  $('contextAll').addEventListener('click', () => { phase = 4; updateContext(); });
  $('contextReset').addEventListener('click', () => { phase = 0; $('contextMix').value = '1'; $('contextSide').value = 'left'; $('similarityMetric').value = 'cosine'; updateContext(); });
  ['contextMix', 'contextSide', 'similarityMetric'].forEach(id => $(id).addEventListener('input', updateContext));
  ['a1','a2','b1','b2'].forEach(id => $(id).addEventListener('input', updateSimilarity));
  $('zeroVector').addEventListener('click', () => { $('a1').value = '0'; $('a2').value = '0'; updateSimilarity(); });
  $('similarityReset').addEventListener('click', () => { ['a1','a2','b1','b2'].forEach((id,i) => { $(id).value = [1,2,2,0][i]; }); updateSimilarity(); });
  const hints = {
    'embedding-count': '这里统计参数表：7 行，每行 2 个数。不要把当前句子的长度当词表大小。',
    'dot-exercise': '把对应坐标配对：第一项是 1 × 3，第二项是 2 × 4，再把两项相加。',
    'context-exercise': '先求邻居的第一坐标均值，再乘 0.5，最后加上苹果初始坐标 0.8。'
  };
  Object.entries(hints).forEach(([id, hint]) => $(id).addEventListener('submit', () => {
    const input = $(id).querySelector('input'), feedback = $(id).querySelector('.feedback');
    if (feedback.dataset.state === 'incorrect' && input.value.trim() && Number.isFinite(Number(input.value))) feedback.textContent += ' ' + hint;
  }));
  updateLookup(); updateBag(); updateContext(); updateSimilarity();
})();
