'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {evaluate} = require('../assets/recommendation-benchmark.js');

test('the two models see the same distinct candidates in every equally weighted subset', () => {
  const counts = [5, 10, 10, 5, 1];
  for (const [index, count] of counts.entries()) {
    const result = evaluate(index + 1, 1);
    assert.equal(result.count, 4 * count);
    for (const {pairs, target} of result.rows) {
      assert.equal(new Set(pairs.map(pair => pair.candidates.join(''))).size, count);
      for (const {candidates, first, second} of pairs) {
        assert.equal(new Set(candidates).size, index + 2);
        assert.ok(candidates.includes(target));
        assert.deepEqual(first.order.slice().sort(), candidates);
        assert.deepEqual(second.order.slice().sort(), candidates);
      }
    }
  }
});

test('enumerating all draws reverses the full-catalog winner at two negatives', () => {
  // Full ranks are [1, 1, 5, 6] and [2, 2, 2, 2]. In the second ranking
  // every draw missing the sole higher-scored book gives a hit at K=1.
  const expectedHits = [[11, 16], [20, 24], [20, 16], [10, 4], [2, 0]];
  for (const [index, hits] of expectedHits.entries()) {
    const {first, second} = evaluate(index + 1, 1);
    assert.deepEqual([first.hits, second.hits], hits);
    assert.equal(first.ndcg, first.recall);
    assert.equal(second.ndcg, second.recall);
  }
});

test('at two slots a hit at rank two still costs position discount', () => {
  const full = evaluate(5, 2);
  assert.equal(full.first.recall, 0.5);
  assert.equal(full.first.ndcg, 0.5);
  assert.equal(full.second.recall, 1);
  assert.equal(full.second.ndcg, 1 / Math.log2(3));
  for (const row of full.rows) {
    assert.equal(row.pairs[0].first.order.join(''), row.first);
    assert.equal(row.pairs[0].second.order.join(''), row.second);
  }
  const sample = evaluate(2, 2);
  assert.ok(Math.abs(sample.second.ndcg - (0.6 + 0.4 / Math.log2(3))) < 1e-12);
});

test('invalid negative counts and cutoffs cannot silently change the denominator', () => {
  for (const n of [0, -1, 1.5, 6, NaN]) assert.throws(() => evaluate(n, 1), RangeError);
  for (const k of [0, 1.5, 7]) assert.throws(() => evaluate(2, k));
});
