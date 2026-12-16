const test = require('node:test');
const assert = require('node:assert/strict');
const {conditional, trainingExample, denoiseStep} = require('../assets/diffusion-language-models.js');

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-12, actual + ' vs ' + expected);
}

test('两格必须根据同一张卡片的联合计数计算条件分布', () => {
  const cards = [
    ...Array(20).fill([0, 0]), ...Array(40).fill([0, 1]),
    ...Array(35).fill([1, 0]), ...Array(5).fill([1, 1])
  ];
  for (const position of [0, 1]) {
    for (const other of [null, 0, 1]) {
      const canvas = [null, null];
      canvas[1-position] = other;
      const pool = cards.filter(card => other === null || card[1-position] === other);
      const distribution = conditional(position, canvas);
      for (const word of [0, 1]) {
        close(distribution[word], pool.filter(card => card[position] === word).length / pool.length);
      }
    }
  }
});

test('一次训练遮挡对所有掩码项求加权和，保留未遮挡的条件', () => {
  const clean = [0, 1], draws = [.22, .72];
  const empty = trainingExample(clean, .1, draws);
  assert.deepEqual(empty.input, clean);
  assert.deepEqual(empty.terms, [null, null]);
  assert.equal(empty.loss, 0);

  const one = trainingExample(clean, .5, draws);
  assert.deepEqual(one.input, [null, 1]);
  close(one.terms[0].probability, 40/45);
  assert.equal(one.terms[1], null);
  close(one.loss, -2 * Math.log(40/45));

  const flipped = trainingExample(clean, .5, draws.slice().reverse());
  close(flipped.terms[1].probability, 40/60);
  const all = trainingExample(clean, .8, draws);
  assert.deepEqual(all.input, [null, null]);
  close(all.loss, -(Math.log(.6) + Math.log(.45))/.8);
  assert.throws(() => trainingExample(clean, 0, draws), /遮挡率/);
});

test('同轮读取旧画布，先写晴后右格重算，暂缓的候选不会泄漏', () => {
  const initial = Object.freeze([null, null]);
  const one = denoiseStep(initial, 'confidence'), pair = denoiseStep(initial, 'parallel');
  assert.deepEqual(one.proposals, pair.proposals);
  assert.deepEqual(one.proposals.map(p => p.confidence), [.6, .55]);
  assert.deepEqual(one.after, [0, null]);
  assert.deepEqual(pair.after, [0, 0]);
  const second = denoiseStep(one.after, 'confidence');
  assert.deepEqual(second.after, [0, 1]);
  assert.equal(second.proposals[0], null);
  close(second.proposals[1].confidence, 2/3);
  close(.6*.55, .33); // Two independent first-round draws versus 20/100 for this pair.
  assert.throws(() => denoiseStep(second.after, 'confidence'), /完成/);
});

test('更换写回顺序后右边的可见词能改变左边条件', () => {
  const first = denoiseStep([null, null], 'right');
  assert.deepEqual(first.after, [null, 0]);
  const second = denoiseStep(first.after, 'right');
  assert.deepEqual(second.after, [1, 0]);
  close(second.proposals[0].confidence, 35/55);
});
