(function (root) {
  'use strict';
  function reduce(matrix, axis) {
    if (!Array.isArray(matrix) || !matrix.length || matrix.length > 32 ||
        !Array.isArray(matrix[0]) || !matrix[0].length || matrix[0].length > 32 ||
        !matrix.every(row => Array.isArray(row) && row.length === matrix[0].length &&
          row.every(x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e6))) {
      throw new Error('请输入非空且每行长度一致的二维数值数组（每维最多 32 项，数值绝对值不超过 1e6）。');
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
  function invalidate() { result.textContent = '输入或轴已更改，请点击“逐项计算”重新计算。'; status.textContent = ''; }
  function run() {
    try {
      const r = reduce(JSON.parse(input.value), Number(axis.value));
      result.textContent = `输入形状 shape = [${r.shape.join(', ')}]\n` +
        `axis = ${r.axis}：沿第 ${r.axis} 轴求平均（合并并去掉该轴）\n` +
        r.terms.map((terms, i) => `输出第 ${i} 项 = (${terms.join(' + ')}) / ${terms.length} = ${r.result[i]}`).join('\n') +
        `\n输出形状 shape = [${r.outputShape.join(', ')}]；结果 = [${r.result.join(', ')}]`;
      status.textContent = r.axis === 0
        ? '沿样本轴（axis 0）求平均：跨样本合并后，每个特征保留一个均值。'
        : '沿特征轴（axis 1）求平均：每条样本内部合并后，每条样本保留一个均值。';
    } catch (error) { result.textContent = '未执行计算，请检查输入格式。'; status.textContent = error.message; }
  }
  input.addEventListener('input', invalidate); axis.addEventListener('change', invalidate);
  document.getElementById('tensorRun').addEventListener('click', run);
  document.getElementById('tensorPractice').addEventListener('click', () => {
    input.value = '[[1, 2], [3, 4], [5, 6]]';
    invalidate();
    status.textContent = '已换成 3 条样本 × 2 个特征（每行一条样本）。先猜猜会剩下几个数，再点击“逐项计算”核对。';
  });
  document.getElementById('tensorReset').addEventListener('click', () => {input.value = initial; axis.value = '0'; run();});
  run();
})(typeof globalThis !== 'undefined' ? globalThis : window);
