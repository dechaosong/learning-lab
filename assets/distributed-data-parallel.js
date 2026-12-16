(function () {
  'use strict';
  const byId = id => document.getElementById(id);
  function explain() {
    const uneven = byId('ddpSplit').value === 'unequal';
    const sums = uneven ? [-2, -30] : [-8, -24];
    const counts = uneven ? [1, 3] : [2, 2];
    const weighted = byId('ddpWeight').value === 'tokens';
    const factors = counts.map(n => weighted ? 2 * n / 4 : 1);
    const gradients = sums.map((s, i) => s / counts[i] * factors[i]);
    const rule = weighted ? '各乘 2/4' : '各除以本地目标数';
    byId('ddpArithmetic').textContent = '本地梯度和 ' + sums.join(' 和 ') + '，' + rule +
      ' 得 ' + gradients.join(' 和 ') + '。DDP 平均后得到 ' + (gradients[0] + gradients[1]) / 2 +
      '。等价地，本地均值分别乘 ' + factors.join(' 和 ') + ' 后再平均。';
    const row = JSON.parse(byId('samplerResult').textContent);
    byId('tailCounts').innerHTML = `共读取 ${row.observed_count} 次，去重后 ${row.unique_count} 个样本。
      <mark>重复 ID ${row.duplicates.join('、') || '无'}，遗漏 ID ${row.omitted.join('、') || '无'}</mark>`;
  }
  for (const id of ['ddpSplit', 'ddpWeight', 'ddpTail', 'ddpEpoch']) byId(id).addEventListener('change', explain);
  byId('ddpReset').addEventListener('click', explain);
  explain();
})();
