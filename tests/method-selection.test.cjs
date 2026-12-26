'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {preset,normalize,audit,stageNext,card,compare}=require('../assets/method-selection.js');
const {checkNumber}=require('../assets/lesson.js');
let checks=0;
function test(name,fn){fn();checks++;console.log('PASS '+name);}
function ids(a){return a.issues.map(i=>i.id);}
function complete(id){const p=preset(id);p.resources.baseline=true;p.resources.retention=true;return p;}

test('default case explicitly lacks baseline and retention, with no performance result',()=>{
  const a=audit(preset('combined'));
  assert.deepEqual(a.gaps.map(i=>i.id),['baseline','retention']);
  assert.deepEqual(a.flows.map(f=>f.key),['prompt','rag']);
  assert.equal(a.training,false);
  assert.equal('score' in a,false);
});
test('five scenarios have distinct dependency and mechanism expectations',()=>{
  const expected={combined:['prompt','rag'],domain:['prompt','cpt'],fresh:['prompt','rag'],format:['prompt','sft'],arithmetic:['prompt','tool']};
  for(const [id,methods] of Object.entries(expected)){
    const a=audit(complete(id));assert.deepEqual(a.flows.map(f=>f.key),methods);assert.equal(a.gaps.length,0);
    assert.equal(a.training,id==='domain'||id==='format');
  }
});
test('CPT requires corpus, SFT requires demonstrations, neither substitutes for the other',()=>{
  const p=complete('domain');p.resources.corpus=false;p.resources.demos=true;
  assert(ids(audit(p)).includes('cpt-data'));
  p.methods=['sft'];p.resources.corpus=true;p.resources.demos=false;
  assert(ids(audit(p)).includes('sft-data'));assert(!ids(audit(p)).includes('cpt-data'));
});
test('RAG reports unavailable evidence and unverified provenance separately',()=>{
  const p=complete('fresh');p.resources.docs=false;p.resources.provenance=false;
  assert.deepEqual(audit(p).gaps.map(i=>i.id),['rag-data','rag-source']);
});
test('unresolved source conflict stays a gap even with all methods and material declarations',()=>{
  const p=complete('combined');p.methods=['prompt','rag','cpt','sft','tool'];p.resources.corpus=true;p.resources.conflict=true;
  assert.deepEqual(audit(p).gaps.map(i=>i.id),['evidence-conflict']);
  assert(ids(audit(p)).includes('sequence'));
});
test('fresh facts with training are not declared impossible, but require an update path',()=>{
  const p=complete('fresh');p.methods=['sft'];p.resources.demos=true;
  const a=audit(p);assert(ids(a).includes('fresh-path'));assert(ids(a).includes('stale-training'));
  assert.equal(a.issues.find(i=>i.id==='fresh-path').level,'question');assert.equal(a.gaps.length,0);
});
test('format and domain needs do not force training',()=>{
  const p=complete('domain');p.needs.format=true;p.methods=['prompt'];p.resources.corpus=false;
  const a=audit(p);assert.equal(a.gaps.length,0);assert(ids(a).includes('domain-check'));assert(ids(a).includes('format-check'));
});
test('arithmetic needs independent checking even when RAG, CPT and SFT are selected',()=>{
  const p=complete('arithmetic');p.methods=['prompt','rag','cpt','sft'];p.resources.docs=true;p.resources.provenance=true;p.resources.corpus=true;
  assert.deepEqual(audit(p).gaps.map(i=>i.id),['arithmetic-check']);
  p.methods.push('tool');const a=audit(p);assert.equal(a.gaps.length,0);assert(ids(a).includes('tool-scope'));
});
test('LoRA without training is inert; LoRA with SFT changes effective parameters',()=>{
  const p=complete('combined');p.update='lora';
  assert(ids(audit(p)).includes('lora-unused'));assert(card(p).includes('没有训练，参数不变'));
  p.methods.push('sft');assert(!ids(audit(p)).includes('lora-unused'));assert(card(p).includes('LoRA 适配器更新'));
});
test('combined CPT and SFT require order and ablation review',()=>{
  const p=complete('domain');p.methods=['cpt','sft'];p.resources.demos=true;
  assert(ids(audit(p)).includes('sequence'));assert(ids(audit(p)).includes('training-risk'));
});
test('missing plan sections and missing materials are independently diagnosed',()=>{
  const p=complete('format');p.baseline=' ';p.hypothesis='';p.validation='';p.retention='';
  assert.deepEqual(audit(p).gaps.map(i=>i.id),['baseline-spec','validation','hypothesis','retention']);
});
test('empty and malformed input cannot masquerade as a complete plan',()=>{
  const a=audit();assert(ids(a).includes('task'));assert(ids(a).includes('method'));assert(ids(a).includes('baseline'));
  assert.deepEqual(normalize({methods:'sft'}).methods,[]);
  assert.deepEqual(normalize({methods:['prompt','prompt','unknown','toString']}).methods,['prompt']);
  assert.throws(()=>preset('unknown'),/未知场景/);
});
test('four-step progression clamps and can be reset externally',()=>{
  let s=0;assert.equal(s,0);for(let i=0;i<4;i++)s=stageNext(s);assert.equal(s,4);assert.equal(stageNext(s),4);
  s=0;assert.equal(stageNext(s),1);assert.equal(stageNext(undefined),1);
});
test('comparison uses same task and resources but separately audits Prompt-only',()=>{
  const p=complete('arithmetic'),before=JSON.stringify(p),c=compare(p);
  assert.equal(c.candidate.gaps.length,0);assert(c.baseline.gaps.some(i=>i.id==='arithmetic-check'));
  assert.equal(c.baseline.plan.task,p.task);assert.equal(JSON.stringify(p),before);
});
test('editable plan card preserves the review fields and does not claim measured improvement',()=>{
  const p=complete('combined');p.hypothesis='若新版本问题仍错误，则撤回预期。';
  Object.assign(p,{source:'公告第 3 版',budget:'每次最多 500 词元',rollback:'低于 95% 切回 v2'});
  const s=card(p);for(const value of [p.source,p.budget,p.rollback])assert.ok(s.includes(value));
  for(const label of ['基线：','候选：','可证伪预期：','独立验证：','能力保持：','退化风险：','证据缺口：'])assert(s.includes(label));
  assert(s.includes(p.hypothesis));assert(s.includes('本页未测量收益、成本或模型能力'));
  const p2=preset('combined');p2.methods.push('sft');assert.deepEqual(preset('combined').methods,['prompt','rag']);
});
test('numeric exercises reject empty, invalid and wrong values with independent expected arithmetic',()=>{
  assert.equal(checkNumber('',141).correct,false);assert.equal(checkNumber('NaN',141).correct,false);
  assert.equal(checkNumber('140',141).correct,false);assert.equal(checkNumber('141',141).correct,true);
  assert.equal(checkNumber('2',2).correct,true);assert.equal(checkNumber('4',2).correct,false);
});
test('HTML control contract and exercises are complete; all local links exist',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../method-selection.html'),'utf8');
  const declared=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(declared).size,declared.length);
  for(const id of ['msCase','msEditor','msTask','msUpdate','msBaseline','msHypothesis','msValidation','msRetention','msStage','msNext','msBack','msRun','msReset','msCompare','msCard','ms-data-conflict'])assert(declared.includes(id),id);
  const forms=[...html.matchAll(/<form\b([^>]+)>([\s\S]*?)<\/form>/g)];assert(forms.length>=6);
  for(const [,attrs,body] of forms){assert(/data-answer="[^"]+"/.test(attrs));assert(body.includes('aria-live="polite"'));if(attrs.includes('choice-exercise')){const answer=attrs.match(/data-answer="([^"]+)"/)[1];assert(body.includes(`value="${answer}"`));}}
  for(const [,href] of html.matchAll(/(?:href|src)="([^"]+)"/g)){if(/^(https?:|#)/.test(href))continue;assert(fs.existsSync(path.join(__dirname,'..',href.split(/[?#]/)[0])),href);}
});
console.log(`method-selection: ${checks} checks passed`);
