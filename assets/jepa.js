(function () {
  'use strict';

  // One coordinate for position, one for texture. Both branches use the same fixed mask.
  function evaluate(mode, action, texture, weight) {
    const position = mode === 'both' || mode === 'position';
    const pattern = mode === 'both' || mode === 'texture';
    const encode = (p, s) => [position ? p : 0, pattern ? s : 0];
    const context = encode(2, 1);
    const target = encode(2 + action, texture);
    const prediction = [context[0] + (position ? weight * action : 0), context[1]];
    const error = prediction.map((value, i) => value - target[i]);
    const loss = error[0] ** 2 + error[1] ** 2;
    const gradient = position ? 2 * error[0] * action : 0;

    const states = new Set();
    for (let p = 1; p <= 4; p++) {
      states.add(encode(p, 1).join(','));
      states.add(encode(p, -1).join(','));
    }
    return {context, target, prediction, error, loss, gradient, states: states.size, position};
  }

  if (typeof module === 'object' && module.exports) module.exports = {evaluate};
  if (typeof document === 'undefined') return;

  const byId = id => document.getElementById(id);
  const mode = byId('jepaMode');
  const action = byId('jepaAction');
  const texture = byId('jepaTexture');
  const format = value => Number(value.toFixed(6)).toString();
  const vector = values => '[' + values.map(format).join(', ') + ']';
  let weight = 0.5;
  let steps = 0;

  function render() {
    const move = Number(action.value);
    const stripe = Number(texture.value);
    const result = evaluate(mode.value, move, stripe, weight);
    const future = byId('jepaFuture');
    future.style.setProperty('--position', 2 + move);
    future.classList.toggle('horizontal', stripe < 0);
    byId('jepaScene').textContent = '第 2 格，竖纹 → 第 ' + (2 + move) +
      ' 格，' + (stripe > 0 ? '竖纹' : '横纹') + '。';
    byId('jepaContext').textContent = vector(result.context);
    byId('jepaPrediction').textContent = vector(result.prediction);
    byId('jepaTarget').textContent = vector(result.target);
    byId('jepaDistance').textContent = vector(result.error) + '　→　' +
      format(result.error[0] ** 2) + ' + ' + format(result.error[1] ** 2) + ' = ' + format(result.loss);
    byId('jepaGradient').textContent = '更新 ' + steps + ' 次　w = ' + format(weight) +
      '　∂L/∂w = ' + format(result.gradient);
    byId('jepaStates').textContent = result.states + ' / 8';
    byId('jepaLocation').textContent = result.position ? '第 ' + result.target[0] + ' 格' : '位置已丢失';
    byId('jepaStep').disabled = !result.position || steps === 4;
    let reading;
    if (result.states === 1) {
      reading = '八幅图全映到原点，动作和纹理怎样改变都能得零损失。两个分支一起坍塌了。';
    } else if (!result.position) {
      reading = '同纹理的四个位置共用一个向量，位置任务仍会失败。' +
        (stripe < 0 ? '把下一帧改为竖纹，观察损失怎样变化。' : '纹理预测正确，损失已经降到零。');
    } else {
      reading = '位置坐标可读。' + (result.error[1] === 0
        ? '本次只剩位移误差，试着单步更新并观察它怎样缩小。'
        : '复制旧纹理产生了 4 的损失。更新位移权重只能减少第一项。');
      if (steps === 4) reading += ' 已走完四步，恢复示例可重做。';
    }
    byId('jepaMeaning').textContent = reading;
  }

  function restart() {
    weight = 0.5;
    steps = 0;
    render();
  }
  for (const control of [mode, action, texture]) control.addEventListener('change', restart);
  byId('jepaStep').addEventListener('click', () => {
    const state = evaluate(mode.value, Number(action.value), Number(texture.value), weight);
    weight -= 0.25 * state.gradient;
    steps++;
    render();
  });
  byId('jepaReset').addEventListener('click', () => {
    mode.value = 'both';
    action.value = '1';
    texture.value = '-1';
    restart();
  });
  render();
})();
