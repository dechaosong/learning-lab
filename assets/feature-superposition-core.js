(function (root) {
  'use strict';
  const features = [
    { id: 'a', label: 'A · 红色', vector: [1, 0], color: '#be4e49' },
    { id: 'b', label: 'B · 条纹', vector: [0.5, Math.sqrt(3) / 2], color: '#2e6fb3' },
    { id: 'c', label: 'C · 圆形', vector: [0.5, -Math.sqrt(3) / 2], color: '#2e8063' }
  ];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  function encode(active) {
    return features.reduce((h, f, i) => [h[0] + Number(active[i]) * f.vector[0], h[1] + Number(active[i]) * f.vector[1]], [0, 0]);
  }
  function readout(h) { return features.map(f => dot(f.vector, h)); }
  function simulate(active = [1, 0, 0], intervention = 'none') {
    if (!Array.isArray(active) || active.length !== 3 || !active.every(x => x === 0 || x === 1)) throw Error('三个特征需取 0 或 1');
    const before = encode(active), after = before.slice();
    if (intervention.startsWith('remove-')) {
      const index = features.findIndex(f => f.id === intervention.slice(7));
      if (index < 0) throw Error('未知特征方向');
      after[0] -= active[index] * features[index].vector[0];
      after[1] -= active[index] * features[index].vector[1];
    } else if (intervention === 'zero-x') after[0] = 0;
    else if (intervention === 'zero-y') after[1] = 0;
    else if (intervention !== 'none') throw Error('未知干预');
    return { active: active.slice(), before, after, beforeScores: readout(before), afterScores: readout(after), intervention };
  }
  const api = { features, dot, encode, readout, simulate };
  root.FeatureSuperposition = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
