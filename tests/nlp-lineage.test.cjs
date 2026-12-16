const test=require('node:test'),assert=require('node:assert/strict');
const {represent,compare}=require('../assets/nlp-lineage.js');
test('swapping agent and patient is invisible to bag counts but changes adjacent pairs',()=>{
 assert.equal(compare('bag').same,true);assert.equal(compare('bigram').same,false);
 assert.equal(compare('bigram').left['猫 → 追'],1);assert.equal(compare('bigram').right['狗 → 追'],1);
});
test('local pair counts conserve n-1 transitions including repeated pairs',()=>{
 assert.deepEqual(represent(['猫','追','猫','追'],'bigram'),{'猫 → 追':2,'追 → 猫':1});
 assert.deepEqual(represent(['猫'],'bigram'),{});assert.deepEqual(represent([],'bag'),{});
});
