(function () {
  'use strict';

  // A single value coordinate makes the d_v × d_k state one row.
  function gatedDeltaStep(previous, key, target, alpha, beta) {
    const retained = previous.map(coordinate => alpha * coordinate);
    const prediction = retained.reduce((sum, coordinate, i) => sum + coordinate * key[i], 0);
    const error = target - prediction;
    const correction = key.map(component => beta * error * component);
    const updated = retained.map((coordinate, i) => coordinate + correction[i]);
    return { retained, prediction, error, correction, updated };
  }

  if (typeof module !== 'undefined') module.exports = { gatedDeltaStep };
  if (typeof document === 'undefined') return;

  const lab = document.querySelector('#gatedDeltaLab');
  if (!lab) return;

  const previous = [2, 4];
  const scenarios = {
    first: { key: [1, 0], target: 6 },
    second: { key: [0, 1], target: 6 },
    overlap: { key: [0.6, 0.8], target: 6 },
    lower: { key: [1, 0], target: 1 }
  };
  const input = id => lab.querySelector('#' + id);
  const scale = coordinate => [50 + 29 * coordinate[0], 218 - 29 * coordinate[1]];
  const format = value => String(Number(value.toFixed(3)));
  const row = coordinates => '[' + coordinates.map(format).join(', ') + ']';

  function arrow(element, from, to) {
    const start = scale(from), end = scale(to);
    const dx = end[0] - start[0], dy = end[1] - start[1], length = Math.hypot(dx, dy);
    // Leave the endpoint marker visible, including for a zero-length update.
    element.setAttribute('visibility', length > 8 ? 'visible' : 'hidden');
    if (length > 8) {
      const endX = end[0] - 5 * dx / length, endY = end[1] - 5 * dy / length;
      element.setAttribute('d', 'M' + start.join(' ') + 'L' + endX + ' ' + endY);
    }
  }

  function render() {
    const alpha = Number(input('gdrAlpha').value), beta = Number(input('gdrBeta').value);
    const { key, target } = scenarios[input('gdrScenario').value];
    const { retained, prediction, error, correction, updated } = gatedDeltaStep(previous, key, target, alpha, beta);
    input('gdrAlphaValue').textContent = format(alpha);
    input('gdrBetaValue').textContent = format(beta);
    input('gdrRetainPoint').setAttribute('transform', 'translate(' + scale(retained).join(' ') + ')');
    input('gdrWritePoint').setAttribute('transform', 'translate(' + scale(updated).join(' ') + ')');
    arrow(input('gdrRetainArrow'), previous, retained);
    arrow(input('gdrWriteArrow'), retained, updated);
    const state = '保留后的状态 ' + row(retained) + '，写入后的状态 ' + row(updated) + '。';
    input('gdrPlotDescription').textContent = state;
    input('gdrRetained').textContent = row(retained);
    input('gdrPrediction').textContent = row(retained) + ' · ' + row(key) + ' = ' + format(prediction);
    input('gdrCorrection').textContent = format(beta) + ' × (' + format(target) + ' − ' + format(prediction) + ') × ' + row(key) + ' = ' + row(correction);
    input('gdrUpdated').textContent = row(updated);
    input('gdrResult').textContent = '衰减后，目标减去旧预测得到 ' + format(error) + '。纠错这一步让 e₁ 的读数变化 ' + format(correction[0]) + '，e₂ 的读数变化 ' + format(correction[1]) + '。';
  }

  for (const slider of ['gdrAlpha', 'gdrBeta']) input(slider).addEventListener('input', render);
  input('gdrScenario').addEventListener('change', render);
  render();
})();
