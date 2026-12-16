'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {reduce} = require('../assets/environment-setup.js');

test('axis is the dimension removed, not the index of the returned values', () => {
  const x = [[1,2,3],[4,5,6]];
  assert.deepEqual(reduce(x,0).result,[2.5,3.5,4.5]);
  assert.deepEqual(reduce(x,1).result,[2,5]);
  assert.deepEqual(reduce(x,0).outputShape,[3]);
  assert.deepEqual(reduce(x,1).outputShape,[2]);
  assert.deepEqual(x,[[1,2,3],[4,5,6]]);
});
test('rectangular numeric input is required before doing a teaching calculation', () => {
  for (const x of [[],[[]],[[1],[2,3]],[['1']],[[NaN]],[[Infinity]],[[1e8]],null]) {
    assert.throws(()=>reduce(x,0));
  }
  assert.throws(()=>reduce([[1]],2));
  assert.deepEqual(reduce([[0]],0).result,[0]);
});
