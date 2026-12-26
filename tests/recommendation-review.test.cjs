'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const protocol = require('../assets/recommendation-evaluation.js');
const baseline = require('../assets/recommendation-baselines.js');
const objectives = require('../assets/recommendation-objectives.js');
const ranking = require('../assets/ranking-feature-interactions.js');
const sequence = require('../assets/sequence-recommendation.js');
const exploration = require('../assets/feedback-exploration.js');
const scaling = require('../assets/industrial-rec-scaling.js');
const diagnostics = require('../assets/online-experiment-diagnostics.js');

function near(actual, expected, tolerance = 1e-10) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) < tolerance, actual + ' vs ' + expected);
}

test('C.02 positive-only Recall is truncated and the GAUC averages separate at unequal sizes', () => {
  for (const k of [1, 2, 3]) {
    const {score} = protocol.run({candidateMode:'sampled', negatives:0, k});
    assert.equal(score.recall, Math.min(2,k)/2);
    assert.equal(score.ndcg, 1);
  }
  const groups = protocol.evaluateGaucDemo().perUser;
  groups[1].items = groups[1].items.concat(groups[1].items);
  const result = protocol.computeGaucMetrics(groups);
  near(result.macroGauc, 5/6);
  near(result.sampleWeightedGauc, 7/9);
  assert.equal(result.totalValidSamples,12);
});

test('C.03 event time excludes the cutoff while arrival time includes it', () => {
  const event = {...baseline.EVENTS[0], time:9, knownAt:10};
  assert.equal(baseline.observed(baseline.ITEMS,[event]).events.length,1);
  for (const changed of [{time:10},{knownAt:11}]) {
    assert.equal(baseline.observed(baseline.ITEMS,[{...event,...changed}]).events.length,0);
  }
  for (const [window,expected] of [[1,'BEA'],[3,'BCD']]) {
    assert.equal(baseline.run({user:'new',window}).lists.content.map(book=>book.id).join(''), expected);
  }
});

test('C.06 unbiased denominator, biased loss and gradient, exact proportional proposal', () => {
  const [b,c,mean,full] = objectives.sampledContrast(.5);
  assert.deepEqual([b[1],c[1],mean[1],full[1]], [3,7,5,5]);
  near(mean[2],Math.log(21)/2);
  near(mean[3],5/21);
  near(mean[4],-16/21);
  near(full[4],-.8);
  assert.deepEqual(objectives.sampledContrast(.25)[2], full);
  for (const q of [0,1,NaN]) assert.throws(()=>objectives.sampledContrast(q));
});

test('C.08 recover 1% CTR before scaling the CPC bid to 1000 impressions', () => {
  for (const keep of [.1,.5,1]) for (const bid of [1,2,5]) {
    const value = ranking.bidValue(keep,bid);
    near(value.q,10/(10+990*keep));
    near(value.impression,bid/100);
    near(value.ecpm,10*bid);
    assert.equal(value.uncorrected > value.ecpm,keep<1);
  }
  assert.throws(()=>ranking.bidValue(0,2));
});

test('C.09 reversing the last query and swapping the prefix are different interventions', () => {
  const last = (history, positions) => sequence.compute({...sequence.DEFAULTS,history,positions}).causal.output.at(-1);
  for (const [history,positions,expected] of [
    ['A B C',true,[1.081072,.622821]],['C B A',true,[1.104574,.329601]],
    ['A B C',false,[.751745,.751745]],['B A C',false,[.751745,.751745]]
  ]) last(history,positions).forEach((x,i)=>near(x,expected[i],.00000051));
});

test('C.11 distinguish expectation-matched counts, a rare observed action and zero support', () => {
  const balanced = exploration.contextValue('balanced').estimates;
  near(balanced.naive,.44);
  for (const key of ['ips','snips','dr']) near(balanced[key],.6);
  const few = exploration.contextValue('few').estimates;
  near(few.naive,40/95);
  near(few.ips,80/200);
  near(few.snips,80/150);
  near(few.dr,105/200);
  near(exploration.contextValue('few',true).estimates.dr,.6);
  for (const oracle of [true,false]) {
    const unsupported = exploration.contextValue('none',oracle);
    assert.equal(unsupported.estimates,null);
    assert.equal(unsupported.rows[0].clicks,null);
  }
  const once = exploration.experiment(400,2026,1);
  assert.deepEqual(once.click,once.naiveClick);
});

test('C.12 replicated evidence scales Z but LayerNorm nearly cancels the scale', () => {
  const first = scaling.copyContrast(1,1), copies = scaling.copyContrast(20,20);
  near(copies.share,.5);
  near(first.weight,2/(1+Math.exp(-1)));
  first.z.forEach((x,i)=>near(copies.z[i],20*x));
  first.normalized.forEach((x,i)=>near(copies.normalized[i],x,.0001));
  near(scaling.copyContrast(20,1).share,20/21);
  const winner = scaling.rankCandidates('mtgr').ranked[0];
  assert.match(winner.breakdown,/常数 1/);
  near(winner.score,1+.284+.826+.115,.0015);
});

test('C.12 and C.15 SRM refuses small expectations, empty values and unsafe totals', () => {
  for (const lab of [scaling,diagnostics]) {
    const result = lab.computeSrm({controlCount:1,treatmentCount:2,expectedTreatmentRatio:.05});
    assert.equal(result.status,'insufficient');
    assert.equal(result.pValue,null);
    assert.equal(result.chi2,null);
    assert.equal(lab.computeSrm({controlCount:5,treatmentCount:5}).status,'pass');
    for (const treatmentCount of ['',null,Number.MAX_SAFE_INTEGER]) assert.throws(()=>lab.computeSrm({treatmentCount}));
  }
  assert.throws(()=>scaling.computeCuped({nPerGroup:100.5}));
  assert.throws(()=>scaling.computeCuped({rho:''}));
  near(scaling.computeCuped().rawMde,.002126,.0000005);
  near(scaling.computeCuped().cupedMde,.001518,.0000005);
});

test('C.12 same users across looks, metrics and naive fourfold replication', () => {
  const end = scaling.stoppingStudy();
  assert.equal(end.first,undefined);
  const all = scaling.stoppingStudy(false,true,true);
  assert.equal(all.first.n,500);
  near(all.first.p,.02869069,1e-6);
  near(end.rows[2].p,.17157145,1e-6);
  near(all.cutoff,.0125);
  assert.equal(all.corrected,undefined);
  assert.equal(scaling.stoppingStudy(false,false,true).first.metric,'回访');
  const wrong = scaling.stoppingStudy(true);
  assert.equal(wrong.first.metric,'点击');
  wrong.rows.forEach((row,i)=>{
    near(row.delta,end.rows[i].delta);
    near(row.se,end.rows[i].se/2);
  });
});

test('C.15 PSI warning and known time leakage are independent, balanced loss escapes SRM', () => {
  for (const leakageRatio of [0,.2,1]) {
    const result = diagnostics.evaluateFeatureLeakage({leakageRatio});
    const table = diagnostics.buildEvidenceTableHtml('feature_leakage','stream_feature',result,result);
    assert.equal((table.match(/含未来信息/g)||[]).length,leakageRatio===0?0:2);
    if (leakageRatio===.2) {
      assert.equal((table.match(/未达警戒线/g)||[]).length,4);
      assert.deepEqual(result.features.slice(-2).map(f=>f.psi),[.09,.07]);
    }
  }
  const equal = diagnostics.reportingLoss('equal');
  near(equal.delta,-1/9);
  assert.equal(equal.srm.status,'pass');
  assert.equal(diagnostics.reportingLoss('unequal').srm.status,'fail');
  near(diagnostics.reportingLoss('clean').delta,0);
});
