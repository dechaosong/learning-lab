'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const shift = require('../assets/distribution-shift.js');
const token = require('../assets/token-journey.js');
const evidence = require('../assets/evidence-journey.js');
const report = require('../labs/evaluation_probes/evidence/report.json');
const probes = require('../labs/generative_recommendation/evidence/history-probes.json');
const bookstore = require('../assets/bookstore.js');
const near = (a,b) => assert(Math.abs(a-b)<1e-8, a+' != '+b);

test('old rates, new mix, actual rates and decomposition order',()=>{
  for (const [share,rate,base,actual,first,second] of [
    [50,25,15,15,6,0],[50,35,15,20,6,5],[40,35,13,17,4,4],
    [20,35,9,11,0,2],[0,25,5,5,-4,0],[100,35,25,35,16,10]
  ]) {
    const a=shift.bridge(share,rate), b=shift.bridge(share,rate,true);
    assert.equal(a.forecast.percent,base);
    assert.equal(a.steps[2].percent,actual);
    assert.equal(a.composition,first);
    assert.equal(a.within,second);
    assert.equal(a.composition+a.within,b.composition+b.within);
  }
  const reversed=shift.bridge(50,35,true);
  assert.deepEqual(reversed.steps.map(v=>v.errors),[180,220,400]);
  assert.throws(()=>shift.cohort(-5,25),RangeError);
  assert.throws(()=>shift.cohort(34,35),RangeError);
});
test('causal links versus direct target losses, every head gradient by finite differences',()=>{
  const a=token.batch(true,false), b=token.batch(false,false), c=token.batch(true,true);
  assert.deepEqual(a.rows.map(r=>r.keys),[[0],[0,1],[0,1,2]]);
  assert.deepEqual(a.rows.map(r=>r.use?r.target:null),[null,2,3]);
  assert.deepEqual(a.rows.map(r=>r.p),b.rows.map(r=>r.p));
  assert.deepEqual(c.rows[1].h,[0,1]);
  assert.deepEqual(c.rows.map(r=>r.use),a.rows.map(r=>r.use));
  assert.deepEqual(c.rows[2],a.rows[2]);
  near(a.rows[1].p[2],Math.exp(.5)/(1+2*Math.exp(.5)+Math.E));
  for(const answer of [true,false]) for(const cut of [true,false]){
    const {grad,next,loss}=token.batch(answer,cut);
    for(let j=0;j<4;j++)for(let d=0;d<2;d++){
      const perturb=scale=>{
        const w=token.initial.map(row=>row.slice());
        w[j][d]+=scale;
        return token.batch(answer,cut,w).loss;
      };
      near(grad[j][d],(perturb(1e-5)-perturb(-1e-5))/2e-5);
      near(next[j][d],token.initial[j][d]-.5*grad[j][d]);
    }
    assert(token.batch(answer,cut,next).loss<loss);
  }
});
test('two facts on the same prompt, stored answer and three distinct zero-score mechanisms',()=>{
  const pairs=report.matrix.filter(x=>x.task==='pair').map(x=>x.retrieved);
  assert.equal(pairs.length,12);
  assert.equal(new Set(pairs.map(p=>JSON.stringify(p.messages))).size,1);
  for(const r of pairs){
    assert.deepEqual(r.retrieved_records,['Item TARGET is RED.','Item SECOND is BLUE.']);
    assert.equal(r.text,'Item TARGET is RED.');
    const t=evidence.trace(r,'saved');
    assert.deepEqual(t.facts,[[true,true,true,false],[true,true,false,false]]);
    assert.equal(t.failure,2);
    assert.equal(t.score,Number(r.correct));
  }
  for(const [i,v] of ['missing','cut','saved','format','ok'].entries()){
    const t=evidence.trace(pairs[0],v);
    assert.equal(t.failure,i);
    assert.equal(t.score,Number(i===4));
  }
});
test('raw first place and deliverable hit differ on a closed candidate set',()=>{
  const r=bookstore.checkAnswer(false,'ok');
  assert.equal(r.hit,true);
  assert.equal(r.validHit,false);
  assert.equal(bookstore.checkAnswer(true,'ok').validHit,true);
});
test('new-history diagnostics use independent denominators and recomputed top-two hits',()=>{
  assert.equal(probes.trials.length,9);
  assert.equal(probes.adaptation.length,9);
  for(const row of probes.adaptation){
    assert.equal(row.reference_unchanged,true);
    for(const p of [row.probes_before,row.probes_after]){
      assert.equal(p.known_history_new_pair.n,1);
      assert.equal(p.new_history.n,4);
      const g=p.new_history;
      const hits=g.requests.filter((q,i)=>g.orders[i].slice(0,2).includes(q.target)).length;
      assert.equal(g.hits,hits);
      near(g.macro_recall_at_2,hits/4);
    }
  }
  const example=probes.adaptation.find(r=>r.seed===11 && r.objective==='dpo');
  assert.deepEqual(example.probes_before.new_history.orders[3].slice(0,2),['C','D']);
  assert.deepEqual(example.probes_after.new_history.orders[3].slice(0,2),['C','E']);
});
test('every choice has local help, unique answer and a usable distribution of answer positions',()=>{
  const status = require('../chapter-status.json');
  const counts = new Map();
  for(const {href} of Object.values(status).filter(r=>r.status==='ready')){
    const html=fs.readFileSync(path.resolve(__dirname,'..',href),'utf8');
    for (const [form] of html.matchAll(/<form\b[^>]*choice-exercise[^>]*>[\s\S]*?<\/form>/g)) {
      const answer=/data-answer="([^"]+)"/.exec(form)[1];
      const options=[...form.matchAll(/<input\b(?=[^>]*type="radio")[^>]*value="([^"]+)"[^>]*>/g)].map(m=>m[1]);
      assert.equal(options.filter(v=>v===answer).length,1,href);
      assert.match(form,/<details\b|data-explanation="[^"]+"/,href);
      if(!counts.has(options.length)) counts.set(options.length,Array(options.length).fill(0));
      counts.get(options.length)[options.indexOf(answer)]++;
    }
  }
  for (const [n,values] of counts) {
    const size=values.reduce((a,b)=>a+b,0);
    if(size>=50) assert(Math.max(...values)/size<=1/n+.15,values.join(','));
  }
});
