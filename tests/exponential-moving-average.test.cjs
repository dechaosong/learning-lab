const {test}=require('node:test'),assert=require('node:assert/strict'),A=require('../assets/exponential-moving-average.js');
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10);
test('constant bias correction, independent geometric weights and sudden-change lag',()=>{const rows=A.calculate([2,2,2,8],.5);assert.deepEqual(rows.map(r=>r.m),[1,1.5,1.75,4.875]);rows.slice(0,3).forEach(r=>near(r.mhat,2));near(rows[3].mhat,5.2);for(const r of rows){near(r.weights.reduce((a,b)=>a+b,0),1-.5**r.t);near(r.m,rows.slice(0,r.t).reduce((s,q,i)=>s+.5**(r.t-i)*q.x,0));}});
test('weighted raw and centered second moments, beta zero and invalid values',()=>{const r=A.calculate([1,3],.5)[1];near(r.mhat,7/3);near(r.vhat,19/3);near(r.variance,8/9);near(A.calculate([2,2],.8)[1].variance,0);assert.deepEqual(A.calculate([1,3],0).map(x=>x.mhat),[1,3]);for(const b of [-1,1,NaN,Infinity])assert.throws(()=>A.calculate([1],b));assert.throws(()=>A.calculate([],0));assert.throws(()=>A.calculate([NaN],.5));});

test('centered variance survives cancellation of the raw moments',()=>{
  const row=A.calculate([1000000,999999.9999],.5)[1];
  assert.ok(row.rawDifference<0);
  assert.ok(Math.abs(row.variance-2e-8/9)<5e-15);
});

test('negative input, normalized jump weights and the no-memory limit',()=>{
 const x=[-2,-2,-2,4],rows=A.calculate(x,.5),end=rows[3];
 assert.equal(rows[0].m,-1);near(end.mhat,1.2);
 assert.deepEqual(end.weights.map(w=>w/end.weight),[1/15,2/15,4/15,8/15]);
 const instant=A.calculate(x,0)[3];assert.equal(instant.weight,1);assert.equal(instant.mhat,4);
 assert.deepEqual(instant.weights,[0,0,0,1]);
});
