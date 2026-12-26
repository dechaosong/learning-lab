'use strict';
const assert=require('node:assert/strict');
const m=require('../assets/llm-evaluation.js');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`);
assert.deepEqual(m.splitAudit(m.samples),{counts:{train:4,dev:2,test:2},leaks:[],empty:[]});
const changed=m.samples.map(r=>({...r}));changed[0].split='test';assert.deepEqual(m.splitAudit(changed).leaks,['A']);
assert.deepEqual(m.splitAudit([]).empty,['train','dev','test']);
assert.throws(()=>m.splitAudit([{split:'unknown'}]));
const all=m.score(m.cases);near(all.a,5/8);near(all.b,6/8);near(all.delta,1/8);near(all.fa,7/8);near(all.fb,1);
near(m.score(m.cases.filter(r=>r.group==='short')).delta,.5);
near(m.score(m.cases.filter(r=>r.group==='long')).delta,-.25);
assert.equal(m.score([]).delta,null);assert.throws(()=>m.score([{a:2}]));
const loss=m.sequenceLoss([[.8],[.5,.5,.5]]);near(loss.tokenMean,(-Math.log(.8)-3*Math.log(.5))/4);near(loss.sampleMean,(-Math.log(.8)-Math.log(.5))/2);near(loss.ppl,Math.pow(10,1/4));
assert.equal(m.sequenceLoss([[0]]).ppl,Infinity);assert.throws(()=>m.sequenceLoss([[]]));assert.throws(()=>m.sequenceLoss([[NaN]]));
const row={a:0,b:1,fa:1,fb:1};assert.deepEqual(m.pairedBootstrap([row]),{low:1,high:1,observed:1});
const pair=[{a:1,b:0,fa:1,fb:1},row];assert.deepEqual(m.pairedBootstrap(pair),{low:-1,high:1,observed:0});
assert.deepEqual(m.pairedBootstrap(m.cases),m.pairedBootstrap(m.cases));assert.throws(()=>m.pairedBootstrap([]));
assert.equal(m.judge(m.answers,'left'),'A');assert.equal(m.judge([...m.answers].reverse(),'left'),'B');assert.equal(m.judge(m.answers,'long'),'B');assert.equal(m.judge([...m.answers].reverse(),'reference'),'A');
const fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../llm-evaluation.html'),'utf8');
const judgeMatch=html.match(/<section[^>]*id="judge"[\s\S]*?<\/section>/);
assert.ok(judgeMatch,'#judge section must exist');
assert.match(judgeMatch[0],/<aside class="warning" id="informalBenchmarkWarning">[\s\S]*警惕非严谨自建 Benchmark 与草率模型排名[\s\S]*快速找错（错误分析）[\s\S]*样本量与分布代表性[\s\S]*盲测与顺序随机化[\s\S]*固定模型版本与提示预算[\s\S]*留出集防泄漏[\s\S]*<\/aside>/);
const basicsBlock=html.slice(html.indexOf('id="basics"'),html.indexOf('id="basic-end"'));
assert.ok(!basicsBlock.includes('informalBenchmarkWarning'),'basic focus mode (#basics..#basic-end) must stay clean');
console.log('evaluation: split leakage, grouped metrics, loss weighting, paired bootstrap, judge probes and informal benchmark warning passed');

assert.doesNotMatch(basicsBlock, /pass@k|maj@k|McNemar|Bootstrap/);
assert.match(html.slice(html.indexOf('id="extended"')), /pass@k[\s\S]*maj@3/);
const evidencePath = path.join(__dirname, '../labs/evaluation_probes/evidence');
const original = JSON.parse(fs.readFileSync(path.join(evidencePath,'report.json'))).matrix;
const facts = JSON.parse(fs.readFileSync(path.join(evidencePath,'diagnostic.json'))).matrix;
assert.equal(new Set(original.map(r => JSON.stringify(r.retrieved.prompt_ids))).size, 2);
for (const [task, fullCount, retrievedCount] of [['single',3,12], ['pair',4,0]]) {
  const rows = original.filter(r => r.task === task);
  assert.equal(rows.length, 12);
  assert.equal(new Set(rows.map(r => JSON.stringify(r.retrieved.prompt_ids))).size, 1);
  for (const mode of ['full', 'retrieved']) {
    assert.equal(rows.filter(r => r[mode].correct).length, 0);
    assert.equal(rows.filter(r => facts.find(f => f.id === r.id).modes[mode].all_requested_facts_present).length,
      mode === 'full' ? fullCount : retrievedCount);
  }
  if (task === 'pair') for (const {retrieved:r} of rows) {
    assert.deepEqual(r.retrieved_records, ['Item TARGET is RED.', 'Item SECOND is BLUE.']);
    assert.deepEqual(r.messages[1].content.split('\n').slice(0,2), r.retrieved_records);
    assert.equal(r.text, 'Item TARGET is RED.');
  }
}
