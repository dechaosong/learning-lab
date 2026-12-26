const test = require('node:test');
const assert = require('node:assert/strict');
const { comparePrefixes } = require('../assets/frontier-on-policy-distillation.js');
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-12, x + ' ≠ ' + y);

test('同一随机数遇上不同前缀分布，两模型在相同历史处比较', () => {
  const teacher = comparePrefixes('teacher', 'forward', 0.50);
  const student = comparePrefixes('student', 'forward', 0.50);
  assert.equal(teacher.branches[teacher.visited].token, 'A');
  assert.equal(student.branches[student.visited].token, 'B');
  near(teacher.branches[0].loss, 0);
  const bLoss = 0.8 * Math.log(1.6) + 0.2 * Math.log(0.4);
  near(teacher.branches[1].loss, bLoss);
  near(student.branches[1].loss, bLoss);
  near(teacher.expected, bLoss / 4);
  near(student.expected, 3 * bLoss / 4);
});

test('换 KL 方向只改变给定历史的损失；游标的边界遵从半开区间', () => {
  for (const [source, cutoff] of [['teacher', 75], ['student', 25]]) {
    const visits = [0, 0];
    let lossSum = 0;
    for (let point = 0; point < 100; point++) {
      const forward = comparePrefixes(source, 'forward', point / 100);
      const reverse = comparePrefixes(source, 'reverse', point / 100);
      assert.equal(reverse.visited, point < cutoff ? 0 : 1);
      assert.equal(forward.visited, reverse.visited);
      near(reverse.branches[1].loss, Math.log(1.25));
      visits[reverse.visited]++;
      lossSum += reverse.branches[reverse.visited].loss;
    }
    assert.deepEqual(visits, [cutoff, 100 - cutoff]);
    near(lossSum / 100, comparePrefixes(source, 'reverse', 0).expected);
  }
});

test('第二轮局部 KL 下降，重新采样可逆转期望损失方向', () => {
  const {twoRounds} = require('../assets/frontier-on-policy-distillation.js');
  const [before, frozen] = twoRounds(false, 95, 10);
  const [, moved] = twoRounds(true, 95, 10);
  const kl = 0.8 * Math.log(0.8 / 0.53) + 0.2 * Math.log(0.2 / 0.47);
  near(frozen.expected, 0.75 * kl);
  near(moved.expected, 0.95 * kl);
  assert.ok(moved.local < before.local);
  assert.ok(frozen.expected < before.expected && moved.expected > before.expected);
  assert.equal(frozen.token, 'A');
  assert.equal(moved.token, 'B');
  for (let b = 5; b <= 95; b += 5) {
    const visits = Array.from({length:100}, (_,u) => twoRounds(true,b,u)[1]);
    assert.equal(visits.filter(r => r.token === 'B').length, b);
    assert.equal(visits[100-b].token, 'B');
    near(visits.reduce((sum,r) => sum + r.observed, 0)/100, kl*b/100);
  }
});
