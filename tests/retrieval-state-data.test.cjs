'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../assets/sequence-state-core.js');
const R=require('../assets/retrieval-objectives-core.js');
const D=require('../assets/data-mixture-core.js');
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-12,`${actual} != ${expected}`);

test('two-token outer-product state matches a hand-computed anchor',()=>{
 const r=S.read(S.tokens(),2,[1,1]);
 assert.deepEqual(r.S,[[2,1],[1,2]]);assert.deepEqual(r.z,[3,3]);
 assert.deepEqual(r.write,[[0,1],[0,2]]);assert.deepEqual(r.numerator,[6,6]);
 assert.equal(r.denominator,12);assert.deepEqual(r.output,[.5,.5]);
});
test('a different query changes only reading, with independently calculated weights',()=>{
 const a=S.read(S.tokens(),2,[0,2]),b=S.read(S.tokens(),2,[2,0]);
 assert.deepEqual(a.S,b.S);assert.deepEqual(a.z,b.z);
 near(a.output[0],5/12);near(b.output[0],7/12);
});
test('causal state cannot observe changed future keys or values',()=>{
 const items=S.tokens(),before=S.read(items,2,[2,0]);
 items[2]={key:[100,100],value:[-100,100]};items[3]={key:[-3,-4],value:[100,100]};
 assert.deepEqual(S.read(items,2,[2,0]),before);
});
test('state reading equals explicit kernel-weighted sum for all teaching controls',()=>{
 for(const preset of ['pulse','distractor','collision'])for(let count=1;count<=4;count++)for(let a=0;a<=2;a+=.25){
  const r=S.read(S.tokens(preset),count,[a,2-a]);
  r.output.forEach((x,i)=>near(x,r.explicit[i]));near(r.weights.reduce((x,y)=>x+y,0),1);
  assert.ok(r.denominator>0);
 }
});
test('zero values still increase normalization; coincident keys lose position identity',()=>{
 const pulse=S.read(S.tokens('pulse'),4,[1,1]);near(pulse.output[0],.25);near(pulse.output[1],0);
 for(const q of [[0,2],[1,1],[2,0]]){
  const r=S.read(S.tokens('collision'),4,q);r.weights.forEach(w=>near(w,.25));
  near(r.output[0],.25);near(r.output[1],.75);
 }
});
test('feature map stays positive for negative inputs; empty prefix has no denominator',()=>{
 const mapped=S.phi([-2,0,2]);near(mapped[0],Math.exp(-2));assert.deepEqual(mapped.slice(1),[1,3]);
 assert.throws(()=>S.read(S.tokens(),0,[1,1]),RangeError);
});
test('RAG sequence and token marginals reproduce independent hand calculations',()=>{
 const r=R.compare();near(r.sequence,.09);near(r.token,.25);
 assert.deepEqual(r.sequencePaths.map(p=>[p.from,p.to]),[[0,0],[1,1]]);
 r.tokenPaths.forEach((p,i)=>near(p.mass,[.0225,.2025,.0025,.0225][i]));
 const biased=R.compare(.8);near(biased.sequence,.09);near(biased.token,.1924);
});
test('RAG one-document boundary collapses both mixture objectives',()=>{
 for(const prior of [0,1]){const r=R.compare(prior);near(r.sequence,.09);near(r.token,.09);}
 const equal=R.compare(.3,[[.7,.4],[.7,.4]]);near(equal.sequence,.28);near(equal.token,.28);
});
test('both objectives form a normalized distribution on a two-token binary example',()=>{
 // This independent binary fixture makes step 2 independent of the first token.
 for(const prior of [.1,.5,.9]){
  let sequence=0,token=0;
  for(const y1 of [0,1])for(const y2 of [0,1]){
   const probabilities=[[.9,.1],[.1,.9]].map(row=>[y1?row[0]:1-row[0],y2?row[1]:1-row[1]]);
   const r=R.compare(prior,probabilities);sequence+=r.sequence;token+=r.token;
  }
  near(sequence,1);near(token,1);
 }
});
test('DoReMi local update reallocates, preserving total budget',()=>{
 const r=D.update(D.example);r.weights.forEach((w,i)=>near(w,[.25,.5,.25][i]));
 r.allocations.forEach((n,i)=>near(n,[30,60,30][i]));near(r.allocations.reduce((x,y)=>x+y,0),120);
 assert.ok(D.example.proxy[0][0]>D.example.proxy[1][0]);assert.ok(r.weights[0]<r.weights[1]);
});
test('excess is clipped before averaging token losses, not after domain averaging',()=>{
 const r=D.update({prior:[.5,.5],proxy:[[2,0],[1]],reference:[[1,1],[1]],budget:10});
 assert.deepEqual(r.excess,[.5,0]);near(r.weights[0],Math.exp(.5)/(Math.exp(.5)+1));
});
test('zero update rate keeps the initial mixture and fixed budget',()=>{
 const r=D.update(D.example,0);r.weights.forEach(w=>near(w,1/3));r.allocations.forEach(n=>near(n,40));
});
