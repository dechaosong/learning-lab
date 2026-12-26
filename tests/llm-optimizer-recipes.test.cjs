const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const c=require('../assets/llm-optimizer-recipes.js');
test('factor estimate preserves marginals but not general elements',()=>{const r=c.factor([[1,2,0],[0,1,3]]);assert.deepEqual(r.row,[5/3,10/3]);assert.deepEqual(r.col,[.5,2.5,4.5]);assert.equal(r.estimate[0][2],3);assert.equal(r.raw[0][2],0);const a=c.factor([[1,2,3],[2,4,6]]);a.raw.forEach((row,i)=>row.forEach((x,j)=>assert(Math.abs(a.estimate[i][j]-x)<1e-12)));});
test('state bytes include declared scalars and reject invalid dimensions',()=>{assert.deepEqual(c.ledger(32,64),{weight:8192,gradient:8192,adam:16388,adafactor:388,muon:8192});assert.throws(()=>c.ledger(0,32));assert.throws(()=>c.ledger(1.5,32));});
test('actual evidence preserves paired starts/batches and frozen candidate selection',()=>{const r=JSON.parse(fs.readFileSync('labs/llm_optimizers/evidence/report.json'));assert.equal(r.complete,true);assert.equal(r.trials.length,18);assert.equal(r.final_tests.length,9);assert.equal(r.failures.length,0);for(const seed of [11,22,33]){const rows=r.trials.filter(t=>t.seed===seed);for(const key of ['initial_sha256','batch_sha256'])assert.equal(new Set(rows.map(t=>t[key])).size,1);}for(const t of r.trials){assert.equal(t.history.at(-1).targets_read,8000);assert.equal(t.changed.length,15);}for(const method of ['adamw','adafactor','muon']){const rates=r.protocol.candidates[method];const mean=lr=>{const a=r.trials.filter(t=>t.method===method&&t.lr===lr);return a.reduce((s,t)=>s+t.validation.nll,0)/a.length;};assert.equal(r.selection[method],rates.slice().sort((a,b)=>mean(a)-mean(b)||a-b)[0]);assert.equal(c.selectedTrial(r,method,11).lr,r.selection[method]);}assert.equal(r.trials[0].parameters,9824);});
test('Muon parameter ownership table labels Muon weights as Muon rather than Muon + AdamW and shell has topbar/aria-label',()=>{
  assert.equal(c.recipeNames.muon,'Muon + AdamW');
  assert.equal(c.ownerNames.muon,'Muon');
  const html=fs.readFileSync('llm-optimizer-recipes.html','utf8');
  assert.match(html,/<aside id="lessonNav" class="lesson-nav" aria-label="章节导航">/);
  assert.match(html,/<div class="topbar">/);
  assert.match(html,/转置回原形状/);
  const nodes={};for(const id of ['lrFactor','lrFactors','lrApproximation','lrFactorVerdict','lrRows','lrCols','lrMemory','lrMemoryError','lrMethod','lrSeed','lrReset','lrMetrics','lrCandidates','lrGroups','lrCurve','lrRaw','lrStep','lrComparison']){nodes[id]={value:'',innerHTML:'',textContent:'',listeners:{},addEventListener(t,fn){(this.listeners[t]??=[]).push(fn);}};}
  nodes.lrStep.value='1';nodes.lrFactor.value='general';nodes.lrRows.value='32';nodes.lrCols.value='64';nodes.lrMethod.value='muon';nodes.lrSeed.value='11';
  const ctx={document:{getElementById:id=>nodes[id]}};ctx.globalThis=ctx;
  vm.runInNewContext(fs.readFileSync('assets/llm-optimizer-evidence.js','utf8'),ctx);
  vm.runInNewContext(fs.readFileSync('assets/llm-optimizer-recipes.js','utf8'),ctx);
  const max=nodes.lrCurve.innerHTML.match(/y="45">([^<]+)/)[1];
  nodes.lrFactor.value='zero';nodes.lrFactor.listeners.change[0]();
  assert.deepEqual(c.factor([[0,0,0],[0,0,0]]).estimate,[[0,0,0],[0,0,0]]);
  assert.match(nodes.lrFactorVerdict.textContent,/全零/);
  for(const seed of [11,22,33])for(const step of [1,50,100]){
    nodes.lrSeed.value=String(seed);nodes.lrStep.value=String(step);nodes.lrStep.listeners.input[0]();
    assert.equal(nodes.lrCurve.innerHTML.match(/y="45">([^<]+)/)[1],max);
    for(const t of ctx.LLMOptimizerEvidence.trials.filter(t=>t.method==='muon'&&t.seed===seed))
      assert.ok(nodes.lrComparison.textContent.includes(t.history[step-1].loss_before_update.toFixed(6)));
  }
  assert.match(nodes.lrMetrics.innerHTML,/<td>Muon \+ AdamW<\/td>/);
  assert.match(nodes.lrGroups.innerHTML,/<td>Muon<\/td>/);
  assert.doesNotMatch(nodes.lrGroups.innerHTML,/Muon \+ AdamW/);
});
