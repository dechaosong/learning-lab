const test = require('node:test');
const assert = require('node:assert/strict');
const {windowGradient} = require('../assets/distributed-data-parallel.js');

test('window of two microbatches counts valid labels across both ranks', () => {
  assert.deepEqual(windowGradient(false, false), {counts:[2,2], n:4, scaled:[-4,-12], gradient:-8});
  assert.deepEqual(windowGradient(true, false), {counts:[0,2], n:2, scaled:[0,-24], gradient:-12});
  assert.deepEqual(windowGradient(false, true), {counts:[2,0], n:2, scaled:[-8,0], gradient:-4});
  assert.deepEqual(windowGradient(true, true), {counts:[0,0], n:0, gradient:null});
});
