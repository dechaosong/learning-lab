'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const R=require('../assets/reliability.js');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' != '+b);
const original=JSON.stringify({cases:R.cases,sources:R.sources});
const direct=R.evaluate();
assert.equal(direct.total,12);assert.equal(direct.answered,12);assert.equal(direct.correct,5);
near(direct.coverage,1);near(direct.accuracy,5/12);near(direct.correctShare,5/12);
assert.equal(direct.idChecks+direct.factChecks+direct.mathOps,0);
const cited=R.evaluate(R.cases,'cite');
assert.equal(cited.answered,11);assert.equal(cited.correct,5);assert.equal(cited.idChecks,12);
assert.equal(cited.results[4].answer,true);assert.equal(cited.results[4].correct,false); // citation contradicts answer
assert.equal(cited.results[10].accepted,true);assert.equal(cited.results[10].correct,false); // source lacks duration
const checked=R.evaluate(R.cases,'verify');
assert.equal(checked.answered,9);assert.equal(checked.correct,9);
assert.equal(checked.factChecks,17);assert.equal(checked.mathOps,3);assert.equal(checked.idChecks,0);
near(checked.coverage,3/4);near(checked.accuracy,1);
assert.deepEqual(checked.results.map(r=>r.answer),['14:00','B厅',30,0,false,1,36,24,null,null,null,true]);
assert.deepEqual(checked.results.filter(r=>!r.accepted).map(r=>r.id),[9,10,11]);

// Thresholding can select confident errors; abstention has no artificial accuracy.
const high=R.evaluate(R.cases,'direct',.95),none=R.evaluate(R.cases,'verify',1);
assert.equal(high.answered,2);assert.equal(high.correct,0);near(high.accuracy,0);
assert.equal(none.coverage,0);assert.equal(none.accuracy,null);assert.equal(none.risk,null);
assert.equal(none.correctShare,0);assert.equal(none.factChecks,17); // checking occurs before filtering
const points=R.curve(R.cases,'direct');
for(let i=1;i<points.length;i++)assert.ok(points[i].coverage<=points[i-1].coverage);
assert.ok(points.find(p=>p.threshold===.95).accuracy<points[0].accuracy);
assert.equal(R.evaluate(R.cases,'direct',.8).answered,9); // >= includes exact boundary

// Removing retrieved evidence does not change gold labels or ground truth.
const missing=R.evaluate(R.cases,'verify',0,{hideUpdate:true});
assert.equal(missing.answered,9);assert.equal(missing.correct,6);
assert.deepEqual(missing.results.slice(0,3).map(r=>r.answer),['10:00','A厅',40]);
assert.deepEqual(R.cases.slice(0,3).map(r=>r.gold),['14:00','B厅',30]);
assert.equal(R.evaluate(R.cases,'direct',0,{hideUpdate:true}).results[1].correct,true);
assert.equal(missing.results[1].correct,false); // final truth stays B; retrieved old source now says A
const conflict=R.evaluate(R.cases,'verify',0,{conflict:true});
assert.equal(conflict.answered,8);assert.equal(conflict.correct,8);assert.equal(conflict.results[0].accepted,false);
assert.equal(R.resolveField('brand',R.sources).state,'missing');
assert.equal(R.resolveField('recording',R.sources).state,'conflict');
assert.equal(R.resolveField('time',R.visibleSources({conflict:true})).state,'conflict');
assert.equal(R.resolveField('time',R.sources).value,'14:00');
assert.deepEqual(R.evaluate(R.cases.slice().reverse(),'verify').results.map(r=>r.answer).reverse(),checked.results.map(r=>r.answer));
assert.equal(R.verify(R.cases[6],R.sources.slice().reverse()).value,36);

// Independent scalar references: observed candidates have labels 0,1,0,1,0,1,0,1,0,0,0,1.
const p=[.98,.91,.92,.93,.88,.82,.96,.8,.9,.76,.55,.6],y=[0,1,0,1,0,1,0,1,0,0,0,1];
const brier=p.reduce((s,x,i)=>s+(x-y[i])*(x-y[i]),0)/12;
const cal=R.calibration();near(cal.brier,brier);near(cal.brier,.45319166666666666);near(cal.ece,.4175);
assert.deepEqual(cal.bins.map(b=>b.count),[1,2,9]);
near(cal.bins[2].confidence,.9);near(cal.bins[2].accuracy,4/9);
const hand=[{score:.9,candidate:false,gold:true},{score:.6,candidate:true,gold:true}];
near(R.calibration(hand).brier,.485);
const perfect=[{score:1,candidate:true,gold:true},{score:0,candidate:false,gold:true}];
near(R.calibration(perfect).brier,0);near(R.calibration(perfect).ece,0);
const emptyBins=R.calibration([{score:1,candidate:true,gold:true}]).bins;
assert.equal(emptyBins[0].count,0);assert.equal(emptyBins[0].confidence,null);assert.equal(emptyBins[0].accuracy,null);
const changed=R.cases.map(r=>({...r,score:r.id===1?.2:r.score}));
assert.equal(R.evaluate(changed).correct,direct.correct);
assert.ok(R.calibration(changed).brier<cal.brier); // better honesty of score, same wrong answer
assert.equal(JSON.stringify({cases:R.cases,sources:R.sources}),original);
for(const threshold of [-.01,1.01,NaN,Infinity])assert.throws(()=>R.evaluate(R.cases,'direct',threshold));
assert.throws(()=>R.evaluate([]));assert.throws(()=>R.evaluate(R.cases,'unknown'));
for(const score of [-.1,1.1,NaN,Infinity])assert.throws(()=>R.calibration([{...R.cases[0],score}]));

const html=fs.readFileSync(require.resolve('../reliability.html'),'utf8');
for(const [id,expected] of [['reliability-coverage',75],['reliability-accuracy',100*5/6],['reliability-brier',.485]]){
 const answer=Number(html.match(new RegExp('id="'+id+'" data-answer="([^"]+)"'))[1]);
 assert.ok(Math.abs(answer-expected)<.000001,id);
}
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
console.log('reliability: evidence resolution, missing/conflicting sources, coverage, calibration, costs and independent exercise values passed');

for (const [cutoff, accepted, wrong] of [[.6,11,6],[.7,10,6],[.8,9,5],[1,0,0]]) {
  const result = R.evaluate(R.cases, 'direct', cutoff);
  assert.equal(result.answered, accepted);
  assert.equal(result.answered-result.correct, wrong);
  if (accepted) near(result.risk, wrong/accepted);
  else assert.equal(result.risk, null);
}
