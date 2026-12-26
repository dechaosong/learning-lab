'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {evaluate} = require('../assets/jepa.js');

test('the position update halves the residual and leaves copied texture alone', () => {
  const state = evaluate('both', 1, -1, 0.5);
  assert.deepEqual(state.context, [2, 1]);
  assert.deepEqual(state.prediction, [2.5, 1]);
  assert.deepEqual(state.target, [3, -1]);
  assert.equal(state.loss, 4.25);
  assert.equal(state.gradient, -1);
  const weight = 0.5 - 0.25 * state.gradient;
  assert.equal(weight, 0.75);
  assert.equal(evaluate('both', 1, -1, weight).loss, 4.0625);
  assert.equal(evaluate('position', 1, -1, weight).loss, 0.0625);
});

test('changing direction reverses the position error but preserves the gradient', () => {
  const left = evaluate('position', -1, 1, 0.75);
  const right = evaluate('position', 1, -1, 0.75);
  assert.deepEqual(left.error, [0.25, 0]);
  assert.deepEqual(right.error, [-0.25, 0]);
  assert.equal(left.gradient, -0.5);
  assert.equal(left.gradient, right.gradient);
  assert.equal(left.loss, 0.0625);
});

test('zero loss can retain position, retain only texture, or collapse to one vector', () => {
  for (const [mode, states, position] of [
    ['both', 8, true], ['position', 4, true], ['texture', 2, false], ['constant', 1, false]
  ]) {
    const state = evaluate(mode, 1, 1, 1);
    assert.equal(state.states, states);
    assert.equal(state.loss, 0);
    assert.equal(state.position, position);
    if (!position) {
      assert.deepEqual(state.target, evaluate(mode, -1, 1, 0.5).target);
      assert.equal(evaluate(mode, -1, -1, 0.5).gradient, 0);
    }
  }
  assert.equal(evaluate('texture', -1, -1, 0.5).loss, 4);
  assert.equal(evaluate('constant', -1, -1, 0.5).loss, 0);
});

test('冻结编码器后换纹理读位置，非零方差仍可能只靠并列规则命中', () => {
  for (const [mode, variance, readable] of [
    ['both', [1.25,1], true], ['position', [1.25,0], true],
    ['texture', [0,1], false], ['constant', [0,0], false]
  ]) {
    const probe = evaluate(mode, 1, -1, 0.5).probe;
    assert.deepEqual(probe.variance, variance);
    assert.deepEqual(probe.guesses, readable ? [1,2,3,4] : [1,1,1,1]);
    assert.equal(probe.correct, readable ? 4 : 1);
    assert.deepEqual(probe, evaluate(mode, -1, 1, 0.75).probe);
  }
});
