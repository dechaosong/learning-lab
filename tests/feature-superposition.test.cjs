const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../assets/feature-superposition-core.js');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} != ${b}`);
const nearVector = (a, b) => { assert.equal(a.length, b.length); a.forEach((value, i) => near(value, b[i])); };

test('three unit feature directions have the declared nonorthogonal geometry', () => {
  for (const f of F.features) near(F.dot(f.vector, f.vector), 1);
  near(F.dot(F.features[0].vector, F.features[1].vector), 0.5);
  near(F.dot(F.features[0].vector, F.features[2].vector), 0.5);
  near(F.dot(F.features[1].vector, F.features[2].vector), -0.5);
});

test('one active feature produces nonzero readouts on inactive features', () => {
  const r = F.simulate([1, 0, 0]);
  nearVector(r.before, [1, 0]);
  nearVector(r.beforeScores, [1, 0.5, 0.5]);
  nearVector(r.afterScores, r.beforeScores);
});

test('B plus C and A alone collide exactly in the two-dimensional representation', () => {
  nearVector(F.encode([0, 1, 1]), F.encode([1, 0, 0]));
  nearVector(F.simulate([0, 1, 1]).beforeScores, [1, 0.5, 0.5]);
});

test('removing B from a known B plus C mixture leaves C and changes multiple readouts', () => {
  const r = F.simulate([0, 1, 1], 'remove-b');
  nearVector(r.after, [0.5, -Math.sqrt(3) / 2]);
  nearVector(r.afterScores, [0.5, -0.5, 1]);
  assert.ok(r.afterScores.every((value, i) => Math.abs(value - r.beforeScores[i]) > 0.1));
});

test('feature removal and coordinate ablation are distinct interventions', () => {
  nearVector(F.simulate([0, 1, 1], 'zero-x').after, [0, 0]);
  nearVector(F.simulate([0, 1, 1], 'zero-y').after, [1, 0]);
  nearVector(F.simulate([1, 0, 0], 'remove-b').after, [1, 0]);
  assert.notDeepEqual(F.simulate([0, 1, 1], 'remove-b').after, F.simulate([0, 1, 1], 'zero-x').after);
});

test('all binary mixtures satisfy the intervention cross-talk formula without mutating input', () => {
  for (let mask = 0; mask < 8; mask++) {
    const active = [0, 1, 2].map(i => (mask >> i) & 1), original = active.slice();
    F.features.forEach((removed, i) => {
      const r = F.simulate(active, 'remove-' + removed.id);
      F.features.forEach((read, j) => near(r.afterScores[j] - r.beforeScores[j], -active[i] * F.dot(read.vector, removed.vector)));
      nearVector(r.before, F.encode(active));
    });
    assert.deepEqual(active, original);
  }
});
