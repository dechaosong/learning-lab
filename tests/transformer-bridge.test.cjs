const test=require('node:test'),assert=require('node:assert/strict'),{probe}=require('../assets/transformer-bridge.js');
test('bridge preserves fixed 212/24 contract',()=>{const r=probe();assert.equal(r.total,212);assert.equal(r.head,24);assert.equal(r.maxLogitChange,0);});
test('removing positions recomputes logits and normalized probabilities',()=>{const r=probe(false);assert.ok(r.maxLogitChange>1e-4);assert.ok(Math.abs(r.probabilities.reduce((s,x)=>s+x,0)-1)<1e-12);});
