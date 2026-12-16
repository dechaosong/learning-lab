'use strict';const test=require('node:test'),assert=require('node:assert/strict');const C=require('../assets/typed-decisions-core.js'),D=require('../assets/typed-decisions-data.js');
test('official example formulas and Noul field boundary',()=>{assert.ok(Math.abs(C.choice([.6,.3,.1]).confidence-.4)<1e-12);const s=C.score([0,.57,.43]);assert.ok(Math.abs(s.score-1.43)<1e-12);assert.ok(Math.abs(s.confidence-.355)<1e-12);assert.equal(C.score([.5,0,.5]).confidence,0);assert.deepEqual(C.noul(.2),{type:'noul',noul:.2});});
test('invalid probability input is rejected, not silently renormalized',()=>{for(const p of [[.6,.3,.2],[1],[NaN,.5],[-.1,1.1]])assert.throws(()=>C.choice(p));assert.throws(()=>C.noul(Infinity));});
test('validation freezes threshold; held-out test and shift retain full denominators',()=>{const v=D.rows.filter(x=>x.split==='validation'),t=C.freeze(v,D.labels);assert.equal(t,.5);assert.throws(()=>C.freeze(D.rows,D.labels));const a=C.evaluate(D.rows.filter(x=>x.split==='test'),D.labels,t),b=C.evaluate(D.rows.filter(x=>x.split==='shift'),D.labels,t);assert.deepEqual([a.total,a.accepted,a.errors,a.risk],[8,5,1,.2]);assert.deepEqual([b.total,b.accepted,b.errors,b.risk],[8,5,3,.6]);assert.equal(C.evaluate(v,D.labels,1).risk,null);});
test('probability diagnostics and permission guard are independent of confidence',()=>{const s=C.calibration(D.rows.filter(x=>x.split==='shift'),D.labels);assert.ok(Math.abs(s.binary_brier-.64)<1e-12);assert.ok(Math.abs(s.ece_three_fixed_bins-.8)<1e-12);assert.match(C.compose('catalog',false,1,false),/^denied/);assert.match(C.compose('catalog',true,1,true),/^manual_review/);});
test('browser fixture identities and distributions equal executable frozen dataset',()=>{const fs=require('node:fs'),path=require('node:path');const file=JSON.parse(fs.readFileSync(path.join(__dirname,'../labs/typed_decisions/fixtures.json'),'utf8')),labels=JSON.parse(fs.readFileSync(path.join(__dirname,'../labs/typed_decisions/labels.json'),'utf8')).labels;assert.deepEqual(D.rows,file.rows);assert.deepEqual(D.labels,labels);});
test('manual route returns manual_review, confidence errors do not leak Noul, and Choice/Score toggle preserves input',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 assert.match(C.compose('manual',false,1,true),/^manual_review/);
 assert.match(C.compose('manual',false,1,false),/^manual_review/);
 assert.match(C.compose('summary',false,1,true),/^denied/);
 assert.throws(()=>C.compose('catalog',false,1.5,true),err=>/confidence/.test(err.message)&&!/Noul/.test(err.message));
 class E{constructor(v=''){this.value=v;this.checked=false;this.disabled=false;this.textContent='';this.style={};this.children=[];this.events={};}append(...xs){this.children.push(...xs);}replaceChildren(...xs){this.children=xs;}addEventListener(t,f){(this.events[t]??=[]).push(f);}fire(t){for(const f of this.events[t]||[])f({});}}
 const ids=['decisionKind','probabilityInput','decisionOutput','decisionPrecision','probabilityBars','decisionCalculate','decisionReset','routeFromChoice','gateComparison','gateDataset','gateThreshold','gateFreeze','gateEvaluate','gateReset','gateStatus','gateMetrics','gateMetricRows','gateCurve','routeChoice','routeConfidence','requiresWrite','routeAllowed','routeCheck','routeReset','routeOutput'];
 const els=Object.fromEntries(ids.map(id=>[id,new E()]));
 els.decisionKind.value='choice';els.probabilityInput.value='0.6,0.3,0.1';els.gateDataset.value='validation';els.gateThreshold.value='0';els.routeChoice.value='catalog';els.routeConfidence.value='1';
 const ctx={window:{TypedDecisions:C,TypedDecisionData:D},document:{getElementById:id=>els[id],createElement:()=>new E()}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../assets/typed-decisions.js'),'utf8'),ctx);
 els.probabilityInput.value='0.5,0.3,0.2';
 els.decisionKind.value='score';els.decisionKind.fire('change');
 assert.equal(els.probabilityInput.value,'0.5,0.3,0.2');
 assert.match(els.decisionOutput.textContent,/"uniform_mad"/);
 els.decisionKind.value='choice';els.decisionKind.fire('change');
 assert.equal(els.probabilityInput.value,'0.5,0.3,0.2');
 assert.match(els.decisionOutput.textContent,/"top_probability": 0.5/);
});

test('Choice routing and evaluation agree at the floating point boundary and below it',()=>{
 for(const [p,accepted] of [[[2/3,1/5,2/15],1],[[.66666,.2,.13334],0]]){
  const score=C.choice(p).confidence;
  assert.equal(C.evaluate([{id:'edge',choice_probabilities:p}],{edge:'catalog'},.5).accepted,accepted);
  assert.match(C.compose('catalog',false,score,true),accepted?/^read_proposal/:/^abstain/);
 }
});
