(function () {
  'use strict';
  function score(outputs, reference, limit) {
    const ids = outputs.slice(0, limit);
    const stop = ids.indexOf(1) + 1;
    if (stop) ids.length = stop;
    const prefix = ids.every((id, i) => id === reference[i]);
    const timing = stop ? (stop < reference.length ? '提前' : '按时')
      : limit < reference.length ? '预算截断' : '到期未停';
    return { ids, prefix, timing, exact: prefix && ids.length === reference.length };
  }
  if (typeof module !== 'undefined') module.exports = { score };
  if (typeof document === 'undefined') return;
  const $ = id => document.getElementById(id);
  function render() {
    const data = generationBudgetData;
    const rows = data.trials.filter(r => r.mode === $('ifSelect').value);
    const limit = Number($('budgetLimit').value);
    const example = data.expected['start2-step1'].slice();
    if ($('budgetFault').value === 'early') example[4] = 1;
    if ($('budgetFault').value === 'late') example[7] = 2;
    const simulated = score(example, data.expected['start2-step1'], limit);
    $('budgetExample').textContent = '用 start2-step1 真值构造，沿用 ' + limit + ' 步预算。输出 ID [' +
      simulated.ids.join(', ') + ']，' + simulated.timing + '。本例不计入实测。';
    const results = rows.map(r => score(r.outputs, data.expected[r.template], limit));
    const stops = ['预算截断', '提前', '按时', '到期未停'].map(key =>
      key + ' ' + results.filter(x => x.timing === key).length);
    $('budgetCounts').textContent = '输出前缀全对 ' + results.filter(x => x.prefix).length +
      '/9，整句完全匹配（含 EOS）' + results.filter(x => x.exact).length + '/9。' + stops.join('，') + '。';
    $('budgetRows').innerHTML = rows.map((r, i) => {
      const target = data.expected[r.template], result = results[i];
      const cells = target.map((id, j) => {
        const token = result.ids[j];
        return '<td>' + (token == null ? '—' : token === id ? '✓ ' + id : '✗ ' + token) + '</td>';
      }).join('');
      return '<tr><th scope="row">' + r.template + ' / ' + r.seed + '</th>' + cells +
        '<td>' + result.timing + '</td><td>' + target.join(' ') + '</td></tr>';
    }).join('');
  }
  $('budgetFault').addEventListener('change', render);
  $('budgetLimit').addEventListener('change', render);
  $('ifSelect').addEventListener('change', render);
  $('ifReset').addEventListener('click', () => { $('budgetLimit').value = '6'; $('budgetFault').value = 'none'; render(); });
  render();
})();
