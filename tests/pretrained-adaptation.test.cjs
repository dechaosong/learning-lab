'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {audit, choose} = require('../assets/pretrained-adaptation.js');
const evidence = JSON.parse(fs.readFileSync(path.join(__dirname, '../labs/pretrained_adaptation/evidence/summary.json')));
test('crossed K/Z pairs expose the question-blind shortcut', () => {
  const pairs = require('../assets/pretrained-adaptation.js').pairedCases();
  assert.equal(new Set(pairs.map(p=>p.facts)).size,48);
  for(const p of pairs){
    assert.notEqual(p.k,p.z);
    assert.ok(p.facts.includes('K'+p.id+': '+p.k) && p.facts.includes('Z'+p.id+': '+p.z));
    assert.equal(Number(p.guess===p.k)+Number(p.guess===p.z),1);
  }
  for(let i=0;i<8;i++){
    const colors=['red','blue','green','yellow'];
    const p=pairs.find(x=>x.k===colors[i%4]&&x.z===colors[(i+1)%4]&&x.facts.startsWith(i%2?'Z':'K'));
    assert.equal(p.guess,colors[i%4]);
  }
});
test('supervision audit keeps the first target and predictor distinct', () => {
  const normal = audit(evidence.audit.tokens, evidence.audit.prefix_length, 'normal');
  assert.equal(normal.count, 3); assert.equal(normal.first, 54); assert.equal(normal.predictor, 53);
  assert(Math.abs(normal.mean - 2.13564229) < 1e-6);
  assert.equal(audit(evidence.audit.tokens, 54, 'prompt').count, 56);
  assert.equal(audit(evidence.audit.tokens, 54, 'stop').count, 1);
  const wrong = audit(evidence.audit.tokens, 54, 'shift');
  assert.equal(wrong.count, 3); assert.equal(wrong.predictor, 52); assert(wrong.mean > 12);
  assert.throws(() => audit(evidence.audit.tokens, 54, 'unknown'));
});
test('selection uses validation while every test and retention response remains visible', () => {
  assert.equal(choose(evidence.trials, 'full').lr, .00008);
  assert.equal(choose(evidence.trials, 'lora').lr, .0008);
  assert.equal(choose([{mode:'full',lr:.2,validation_nll:1},{mode:'full',lr:.1,validation_nll:1}], 'full').lr,.1);
  for (const mode of ['frozen','full','lora']) {
    for (const [split, total] of [['test',8],['retention',6]]) {
      const score=evidence.evaluations[mode].evaluation[split];
      assert.equal(score.total,total); assert.equal(score.generation.length,total);
      assert.equal(score.correct,score.generation.filter(x=>x.response.trim()===x.answer).length);
    }
  }
  assert.equal(evidence.evaluations.full.reload_max_abs, 0);
  assert.equal(evidence.evaluations.lora.reload_max_abs, 0);
  assert(evidence.evaluations.lora.merge_max_abs <= evidence.protocol.merge_atol);
});
test('HTML title has E.16 prefix and each inline SVG defines its own arrow marker', () => {
  const html = fs.readFileSync(path.join(__dirname, '../pretrained-adaptation.html'), 'utf8');
  assert.match(html, /<title>E\.16 /);
  const svgs = [...html.matchAll(/<svg\b[\s\S]*?<\/svg>/g)].map(m => m[0]);
  assert.equal(svgs.length, 3);
  for (const svg of svgs) {
    const refs = [...svg.matchAll(/marker-end="url\(#([^)]+)\)"/g)].map(m => m[1]);
    assert.ok(refs.length >= 1);
    for (const id of refs) assert.ok(svg.includes(`id="${id}"`), `SVG missing local marker #${id}`);
  }
  assert.match(svgs[1], /id="pa-arrow-mask"[\s\S]*fill="#2e7a58"/);
});
