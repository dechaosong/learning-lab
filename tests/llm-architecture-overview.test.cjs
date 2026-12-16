'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {inventory}=require('../assets/llm-architecture-overview.js');
test('training and decoding count different states, while weights stay fixed',()=>{
  const train=inventory('train',1,4,4),infer=inventory('infer',1,4,4);
  assert.equal(train.weights,848);assert.equal(train.gradients,848);assert.equal(train.moments,1696);
  assert.equal(train.cache,0);assert.equal(train.accountedBytes,3392);
  assert.equal(infer.weights,848);assert.equal(infer.gradients,0);assert.equal(infer.moments,0);
  assert.equal(infer.cache,128);assert.equal(infer.accountedBytes,976);
});
test('KV grows with batch, length and element bytes, not parameter count',()=>{
  assert.equal(inventory('infer',2,4,4).cache,256);
  assert.equal(inventory('infer',1,8,4).cache,256);
  assert.equal(inventory('infer',1,4,8).cache,256);
  assert.equal(inventory('infer',1,0,4).cache,0);
  assert.equal(inventory('train',32,32,4).weights,848);
  for(const args of [['other',1,4,4],['infer',0,4,4],['infer',1,-1,4],['infer',1,33,4],['train',1,4,2],['infer',1,NaN,4]])assert.throws(()=>inventory(...args));
});
