const test = require('node:test');
const assert = require('node:assert/strict');
const { additive, compute, sources } = require('../assets/nlp-history-bridges.js');
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} ≠ ${b}`);
test('independent equal-score anchor: tanh cancellation gives uniform averaging', () => {
  const result = additive([0, 0], [[1, -1], [-1, 1]]);
  assert.deepEqual(result.scores, [0, 0]);
  assert.deepEqual(result.weights, [.5, .5]);
  assert.deepEqual(result.context, [0, 0]);
});
test('independent analytic anchor: e=[0,tanh(1)], context second coordinate is sigmoid(tanh(1))', () => {
  const r = additive([0, 0], [[0, 0], [0, 1]]);
  const t = (Math.exp(2) - 1) / (Math.exp(2) + 1);
  const p = 1 / (1 + Math.exp(-t));
  close(r.scores[1], t); close(r.weights[1], p); close(r.context[1], p); close(r.context[0], 0);
});
test('decoder-step symmetry swaps first two sources and context coordinates', () => {
  const a = compute(0), b = compute(1);
  close(a.weights[0], b.weights[1]); close(a.weights[1], b.weights[0]);
  close(a.context[0], b.context[1]); close(a.context[1], b.context[0]);
  assert.ok(a.weights[0] > a.weights[1]); assert.ok(b.weights[1] > b.weights[0]);
});
test('all interactive states: convex context, normalization, masked source contributes zero', () => {
  for (let t = 0; t < 3; t++) for (let m = -1; m < 3; m++) {
    const r = compute(t, 'attention', m);
    close(r.weights.reduce((a, b) => a + b), 1);
    assert.ok(r.weights.every(w => w >= 0 && w <= 1));
    if (m >= 0) assert.equal(r.weights[m], 0);
    for (let k = 0; k < 2; k++) {
      const visible = sources.filter((_, j) => j !== m).map(h => h[k]);
      assert.ok(r.context[k] >= Math.min(...visible) - 1e-12 && r.context[k] <= Math.max(...visible) + 1e-12);
    }
  }
});
test('single visible source bypasses relative preference; fixed-state path is step-independent', () => {
  assert.deepEqual(additive([5, -3], [[1, 2], [4, 5]], 0).context, [4, 5]);
  for (let t = 0; t < 3; t++) assert.deepEqual(compute(t, 'fixed').context, [-1, -1]);
  assert.notDeepEqual(compute(0).context, compute(0, 'fixed').context);
});
test('undefined normalization and nonfinite inputs are rejected', () => {
  assert.throws(() => additive([0, 0], [[1, 1]], 0), RangeError);
  assert.throws(() => additive([NaN, 0], sources), RangeError);
  assert.throws(() => compute(3), RangeError);
});
