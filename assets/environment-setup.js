(function (root) {
  'use strict';
  function reduce(matrix, axis) {
    if (!Array.isArray(matrix) || !matrix.length || matrix.length > 32 ||
        !Array.isArray(matrix[0]) || !matrix[0].length || matrix[0].length > 32 ||
        !matrix.every(row => Array.isArray(row) && row.length === matrix[0].length &&
          row.every(x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e6))) {
      throw new Error('请输入非空、等长的二维数值数组；每轴最多 32 项，数值绝对值不超过 1e6。');
    }
    if (axis !== 0 && axis !== 1) throw new Error('axis 只能为 0 或 1。');
    const shape = [matrix.length, matrix[0].length];
    const result = axis === 0
      ? matrix[0].map((_, j) => matrix.reduce((sum, row) => sum + row[j], 0) / shape[0])
      : matrix.map(row => row.reduce((sum, x) => sum + x, 0) / shape[1]);
    return {shape, axis, result, outputShape: [shape[1 - axis]],
      terms: axis === 0 ? matrix[0].map((_, j) => matrix.map(row => row[j])) : matrix.map(row => row.slice())};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = {reduce};
  root.EnvironmentSetup = {reduce};
  if (typeof document === 'undefined') return;
  const input = document.getElementById('tensorInput'), axis = document.getElementById('tensorAxis');
  const result = document.getElementById('tensorResult'), status = document.getElementById('tensorStatus');
  const initial = '[[1, 2, 3], [4, 5, 6]]';
  function invalidate() { result.textContent = '输入已改变；请重新计算。'; status.textContent = ''; }
  function run() {
    try {
      const r = reduce(JSON.parse(input.value), Number(axis.value));
      result.textContent = `输入 shape = [${r.shape}]\naxis = ${r.axis}：沿该轴归约，去掉该轴\n` +
        r.terms.map((terms, i) => `输出 ${i} = (${terms.join(' + ')}) / ${terms.length} = ${r.result[i]}`).join('\n') +
        `\n输出 shape = [${r.outputShape}]；值 = [${r.result.join(', ')}]`;
      status.textContent = r.axis === 0 ? '此例按样本求平均，每个特征保留一个值。' : '此例在每个样本内求特征均值，每个样本保留一个值。';
    } catch (error) { result.textContent = '未执行计算。'; status.textContent = error.message; }
  }
  input.addEventListener('input', invalidate); axis.addEventListener('change', invalidate);
  document.getElementById('tensorRun').addEventListener('click', run);
  document.getElementById('tensorPractice').addEventListener('click', () => {
    input.value = '[[1, 2], [3, 4], [5, 6]]';
    invalidate();
    status.textContent = '每行是一个样本。先猜这次保留几个数，再逐项计算。下一个梯度实验里每个样本只有一个数。';
  });
  document.getElementById('tensorReset').addEventListener('click', () => {input.value = initial; axis.value = '0'; run();});
  run();
})(typeof globalThis !== 'undefined' ? globalThis : window);
