'use strict';
const assert=require('node:assert/strict');
const C=require('../assets/decoder-core.js');
const near=(a,b,t=1e-11)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
const matrixNear=(a,b,t=1e-11)=>a.forEach((row,i)=>row.forEach((x,j)=>near(x,b[i][j],t)));
const m=C.createModel(), untouched=JSON.stringify(m),ids=[0,1,2],r=C.forward(ids,m);
assert.equal(C.parameterCount(m),212);assert.deepEqual(ids,[0,1,2]);assert.equal(JSON.stringify(m),untouched);
assert.deepEqual(C.vocabulary,['<BOS>','我','喜欢','猫','狗','<EOS>']);
assert.deepEqual(r.stages.embedding[1],[.7,.1,-.2,.3]);
matrixNear([r.stages.input[0]],[[.2,.9,.3,1.1]]);
assert.equal(r.hidden.length,3);assert.equal(r.hidden[0].length,4);assert.equal(r.logits[0].length,6);
for(let i=0;i<ids.length;i++){near(r.probabilities[i].reduce((a,b)=>a+b,0),1);near(r.stages.weights[i].reduce((a,b)=>a+b,0),1);for(let j=i+1;j<ids.length;j++){assert.equal(r.stages.scores[i][j],-Infinity);assert.equal(r.stages.weights[i][j],0);}}
assert.deepEqual(r.stages.weights[0],[1,0,0]);
const extended=C.forward([0,1,2,4],m);matrixNear(r.hidden,extended.hidden.slice(0,3));
const other=C.forward([0,1,4],m);matrixNear(r.hidden.slice(0,2),other.hidden.slice(0,2));
const unmasked1=C.forward([0,1,3],m,{causal:false}),unmasked2=C.forward([0,1,4],m,{causal:false});
assert.ok(Math.abs(unmasked1.hidden[0][0]-unmasked2.hidden[0][0])>1e-5);
const newHead=C.createModel();newHead.lmHead[0][0]+=10;const headResult=C.forward(ids,newHead);matrixNear(r.hidden,headResult.hidden);assert.notEqual(headResult.logits[0][0],r.logits[0][0]);
newHead.embedding[0][0]=100;assert.equal(m.embedding[0][0],.2);
const p=C.softmax([1000,1001,999]);near(p[0],1/(1+Math.E+Math.exp(-1)));matrixNear([p],[C.softmax([0,1,-1])]);assert.deepEqual(C.softmax([-Infinity,2]),[0,1]);
for(const a of [[],[NaN],[Infinity],[-Infinity]])assert.throws(()=>C.softmax(a),RangeError);
for(const a of [[],[-1],[6],[1.5],['1'],[NaN],Array(33).fill(0),null])assert.throws(()=>C.forward(a,m),RangeError);
const invalid=C.createModel();invalid.lmHead[0].pop();assert.throws(()=>C.forward(ids,invalid),RangeError);
const one=C.forward([0],m);assert.deepEqual(one.stages.weights,[[1]]);one.hidden.flat().forEach(x=>assert.ok(Number.isFinite(x)));
// Independent analytic fixture: zero sublayer outputs make residual stream exactly X.
const zero=C.createModel();zero.wO=Array.from({length:4},()=>[0,0,0,0]);zero.w2=Array.from({length:8},()=>[0,0,0,0]);zero.b2=[0,0,0,0];
zero.embedding[0]=[1,2,3,4];zero.lmHead=Array.from({length:4},(_,i)=>Array.from({length:6},(_,j)=>i===j?1:0));
const fixture=C.forward([0],zero,{position:false});
const expected=[-1.5,-.5,.5,1.5].map(x=>x/Math.sqrt(1.25+1e-5));
matrixNear(fixture.hidden,[expected]);matrixNear(fixture.logits,[[...expected,0,0]]);matrixNear(fixture.stages.residual1,[[1,2,3,4]]);matrixNear(fixture.stages.residual2,[[1,2,3,4]]);
// Independent attention fixture: Q=K=0 implies uniform over visible positions.
const uniform=C.createModel();uniform.wQ=Array.from({length:4},()=>[0,0,0,0]);uniform.wK=Array.from({length:4},()=>[0,0,0,0]);uniform.wV=Array.from({length:4},(_,i)=>Array.from({length:4},(_,j)=>i===j?1:0));uniform.wO=uniform.wV.map(row=>row.slice());
uniform.embedding[0]=[1,-1,1,-1];uniform.embedding[1]=[1,1,-1,-1];
const u=C.forward([0,1],uniform,{position:false}),scale=1/Math.sqrt(1+1e-5);
matrixNear(u.stages.weights,[[1,0],[.5,.5]]);matrixNear(u.stages.context,[[scale,-scale,scale,-scale],[scale,0,0,-scale]]);
const constant=C.layerNorm([[3,3,3,3]],{gamma:[1,1,1,1],beta:[0,0,0,0]},1e-5);assert.deepEqual(constant,[[0,0,0,0]]);
console.log('decoder-core: shape, parameters, analytic forward fixtures, stable softmax, causality, isolation and input contracts passed');
