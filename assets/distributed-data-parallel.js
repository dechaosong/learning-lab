(function () {
  'use strict';
  function windowGradient(ignore0, ignore1) {
    const rows = [ignore0 ? [] : [1, 3], ignore1 ? [] : [5, 7]];
    const counts = rows.map(row => row.length);
    const n = counts[0] + counts[1];
    if (n === 0) return {counts, n, gradient: null};
    const scaled = rows.map(row => row.reduce((sum, y) => sum - 2 * y, 0) * 2 / n);
    return {counts, n, scaled, gradient: (scaled[0] + scaled[1]) / 2};
  }
  if (typeof module !== 'undefined') module.exports = {windowGradient};
  if (typeof document === 'undefined') return;
  const byId = id => document.getElementById(id);
  function explain() {
    const uneven = byId('ddpSplit').value === 'unequal';
    const sums = uneven ? [-2, -30] : [-8, -24];
    const counts = uneven ? [1, 3] : [2, 2];
    const weighted = byId('ddpWeight').value === 'tokens';
    const factors = counts.map(n => weighted ? 2 * n / 4 : 1);
    const gradients = sums.map((s, i) => s / counts[i] * factors[i]);
    const rule = weighted ? '各乘 2 / 4' : '各除以本地目标数';
    byId('ddpArithmetic').textContent = '各进程本地梯度和为 ' + sums.join(' 与 ') + '，' + rule +
      ' 后得到 ' + gradients.join(' 与 ') + '，再经 DDP 求平均得到 ' + (gradients[0] + gradients[1]) / 2 +
      '。换算成本地均值写法，等价于两个本地均值分别乘以权重 ' + factors.join(' 与 ') + ' 后再平均。';
    const row = JSON.parse(byId('samplerResult').textContent);
    byId('tailCounts').innerHTML = `本轮共读取 ${row.observed_count} 次样本，去重后覆盖 ${row.unique_count} 个独立样本。
      <mark>重复样本 ID：${row.duplicates.join('、') || '无'}；遗漏样本 ID：${row.omitted.join('、') || '无'}</mark>`;
  }
  for (const id of ['ddpSplit', 'ddpWeight', 'ddpTail', 'ddpEpoch']) byId(id).addEventListener('change', explain);
  byId('ddpReset').addEventListener('click', explain);
  function renderWindow() {
    const r = windowGradient(byId('ddpIgnore0').checked, byId('ddpIgnore1').checked);
    byId('ddpWindow').textContent = '两卡有效目标数为 ' + r.counts.join('、') + '，N = ' + r.n +
      (r.n === 0 ? '。全组跳过本次更新，不能除以 0。' :
        '。按 2/N 缩放的局部梯度和为 ' + r.scaled.join('、') +
        '，两卡都参与同步，平均梯度为 ' + r.gradient + '。');
  }
  for (const id of ['ddpIgnore0', 'ddpIgnore1']) byId(id).addEventListener('change', renderWindow);
  byId('ddpReset').addEventListener('click', () => {
    byId('ddpIgnore0').checked = byId('ddpIgnore1').checked = false;
    renderWindow();
  });
  renderWindow();
  explain();
})();
