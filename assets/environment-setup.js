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
  const path = document.getElementById('tensorPath');
  function invalidate() { path.replaceChildren(); result.textContent = '输入或轴已更改，请点击“逐项计算”重新计算。'; status.textContent = ''; }
  function draw(matrix, r) {
    const scroll = document.createElement('div');
    scroll.className = 'tensor-scroll';
    scroll.tabIndex = 0;
    scroll.setAttribute('role','region');
    scroll.setAttribute('aria-label','矩阵与均值，点击带箭头的输出追溯输入');
    const grid = document.createElement('div');
    grid.className = 'tensor-grid';
    grid.style.gridTemplateColumns = 'repeat(' + (r.shape[1]+r.axis) + ', minmax(3rem, auto))';
    const detail = document.createElement('p');
    detail.setAttribute('aria-live','polite');
    const cells = [], buttons = [];
    function focus(k) {
      cells.forEach(([cell, index]) => cell.classList.toggle('summed', index===k));
      buttons.forEach((el,i) => el.setAttribute('aria-pressed',String(i===k)));
      detail.textContent = '第 ' + (k+1) + (r.axis?' 行':' 列') + ' → (' + r.terms[k].join(' + ') +
        ') ÷ ' + r.terms[k].length + ' = ' + r.result[k] + '。保留 ' + r.result.length + ' 个输出。';
    }
    function output(k) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = (r.axis?'→ ':'↓ ') + (Number(r.result[k].toPrecision(5))===r.result[k]?'':'≈') + Number(r.result[k].toPrecision(5));
      button.setAttribute('aria-label','输出第 '+k+' 项，均值 '+r.result[k]);
      button.addEventListener('click',()=>focus(k));
      buttons.push(button);
      grid.append(button);
    }
    matrix.forEach((row,i)=>{
      row.forEach((value,j)=>{
        const cell = document.createElement('span');
        cell.textContent = value;
        grid.append(cell);
        cells.push([cell,r.axis?i:j]);
      });
      if (r.axis) output(i);
    });
    if (!r.axis) r.result.forEach((_,k)=>output(k));
    focus(0);
    scroll.append(grid);
    path.replaceChildren(scroll, detail);
  }
  function run() {
    path.replaceChildren();
    try {
      const matrix = JSON.parse(input.value);
      const r = reduce(matrix, Number(axis.value));
      draw(matrix,r);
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
