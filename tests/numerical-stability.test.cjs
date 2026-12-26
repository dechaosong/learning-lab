const {test}=require('node:test'),assert=require('node:assert/strict'),A=require('../assets/numerical-stability.js');
const near=(x,y,t=1e-12)=>assert.ok(Math.abs(x-y)<t);
test('zero-reference tolerance exercise rejects zero and twice the bound',()=>{
 const html=require('node:fs').readFileSync(require.resolve('../numerical-stability.html'),'utf8');
 const form=html.match(/<form\b[^>]*id="num-abs"[^>]*>/)[0];
 const answer=Number(form.match(/data-answer="([^"]+)"/)[1]);
 const tolerance=Number(form.match(/data-tolerance="([^"]+)"/)[1]);
 const {checkNumber}=require('../assets/lesson.js');
 for(const raw of ['0.001','1e-3'])assert.equal(checkNumber(raw,answer,tolerance,0).correct,true);
 for(const raw of ['0','0.002'])assert.equal(checkNumber(raw,answer,tolerance,0).correct,false);
});
test('stable softmax is invariant to large common shifts; log probabilities survive underflow',()=>{const base=A.softmax([0,-1,-2]);for(const o of [1000,-1000,10000]){const r=A.softmax([o,o-1,o-2]);r.p.forEach((x,i)=>near(x,base.p[i]));near(r.p.reduce((a,b)=>a+b,0),1);}const r=A.softmax([10000,0,-10000]);assert.equal(r.p[2],0);assert.equal(r.logp[2],-20000);assert.throws(()=>A.softmax([-Infinity,-Infinity]));});
test('known reduction and cancellation invariants; avoid overflowing norm squares',()=>{const r=A.experiment(1000,1e-4);assert.ok(r.naive.every(Number.isNaN));assert.equal(r.sum32,0);assert.equal(r.sum64,1);assert.equal(r.reorder32,1);assert.equal(r.subtract32,0);assert.equal(r.normNaive,Infinity);near(r.normStable/1e200,Math.sqrt(2));near(r.diff,3,1e-7);assert.equal(A.experiment(0,1e-18).diff,0);assert.throws(()=>A.experiment(0,0));});

test('grouping with fixed summand order and finite exponentials with overflowing sum',()=>{
 const r=A.experiment(709.5,1e-5);
 assert.equal(r.reorder32,1);assert.equal(r.rightGrouped32,0);
 assert.ok(r.exps.every(Number.isFinite));assert.equal(r.exps[0]+r.exps[1],Infinity);
 assert.equal(r.den,Infinity);assert.deepEqual(r.naive,[0,0,0]);
 near(r.stable.p[0],1/(1+1/Math.E+1/Math.E**2));
 assert.ok(Number.isFinite(Math.log(Number.MIN_VALUE)));assert.equal(Math.log(0),-Infinity);
});
