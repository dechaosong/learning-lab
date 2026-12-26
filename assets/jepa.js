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

    const reference = [1,2,3,4].map(p => encode(p, 1));
    const guesses = [1,2,3,4].map(p => {
      const [x, y] = encode(p, -1);
      const distances = reference.map(([a,b]) => (a - x) ** 2 + (b - y) ** 2);
      return distances.indexOf(Math.min(...distances)) + 1;
    });
    const vectors = reference.concat([1,2,3,4].map(p => encode(p,-1)));
    const variance = [0,1].map(i => {
      const mean = vectors.reduce((s,v) => s + v[i], 0) / vectors.length;
      return vectors.reduce((s,v) => s + (v[i] - mean) ** 2, 0) / vectors.length;
    });
    const probe = {variance, guesses, correct: guesses.filter((p,i) => p === i+1).length};
    const states = new Set();
    for (let p = 1; p <= 4; p++) {
      states.add(encode(p, 1).join(','));
      states.add(encode(p, -1).join(','));
    }
    return {context, target, prediction, error, loss, gradient, states: states.size, position, probe};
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
    const {variance, guesses, correct} = result.probe;
    byId('jepaProbe').textContent = '八幅图的逐维总体方差 ' + vector(variance) +
      '。真实位置 [1, 2, 3, 4]，读出 ' + vector(guesses) + '，命中 ' + correct + '/4。' +
      (!result.position ? '四个参考向量相同，唯一命中来自并列规则。' : '换纹理后仍能定位。');
    byId('jepaStates').textContent = result.states + ' / 8';
    byId('jepaLocation').textContent = result.position ? '第 ' + result.target[0] + ' 格' : '位置已丢失';
    byId('jepaStep').disabled = !result.position || steps === 4;
    let reading;
    if (result.states === 1) {
      reading = '八幅画面全被映射到了原点 [0, 0]，无论动作和纹理怎样变化，损失都恒为零——这就是典型的表示坍塌。';
    } else if (!result.position) {
      reading = '同一纹理下的四个位置共用了同一个向量，下游定位任务依然会失败。' +
        (stripe < 0 ? '试着把下一帧纹理改成“竖纹”，看看损失会发生什么变化。' : '此时纹理预测恰好命中，损失已经降到了零，但位置信息完全丢失。');
    } else {
      reading = '位置坐标被完整保留下来，可以准确读出小车所在格子。' + (result.error[1] === 0
        ? '当前只剩下位移预测误差，试着点击更新按钮，观察误差如何一步步缩小。'
        : '由于预测器直接沿用了旧纹理，纹理变化带来了 4 的不可消除误差；更新位移权重 w 只能压低第一项误差。');
      if (steps === 4) reading += ' 已完成 4 步演示，点击“恢复示例”即可重新开始。';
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
