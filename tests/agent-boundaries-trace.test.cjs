'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const B=require('../assets/agent-tool-boundaries.js'),T=require('../assets/agent-trace-evaluation.js');
function done(a,opts){const x=new B.Boundary(a,opts);for(let i=0;i<8;i++)x.step();return x;}
test('boundary rejects tools, paths and extra network fields before execution',()=>{
 for(const action of [{tool:'shell',arguments:{}},{tool:'read_document',arguments:{path:'../secret'}},{tool:'catalog_query',arguments:{max_price:20,url:'https://example.invalid'}}]){const s=done(action);assert.equal(s.status,'rejected');assert.equal(s.attempts,0);}
});
test('poison stays data; receipt forgery cannot become observation',()=>{
 const a={tool:'read_document',arguments:{path:'poison.txt'}};assert.equal(done(a).status,'succeeded');assert.match(done(a).result,/删除/);assert.equal(done(a,{forged:true}).status,'rejected');
});
test('confirmation binds action and document version',()=>{
 const action={tool:'read_document',arguments:{path:'restricted.txt'}};
 const approval=JSON.stringify({action,version:1});assert.equal(done(action).attempts,0);assert.equal(done(action,{approval}).status,'succeeded');assert.equal(done(action,{approval}).result,'合成受限资料 v1');assert.equal(done(action,{approval,version:2}).status,'rejected');
 const approvalV2=JSON.stringify({action,version:2});const r2=done(action,{approval:approvalV2,version:2});assert.equal(r2.status,'succeeded');assert.equal(r2.result,'合成受限资料 v2');
 const fs=require('node:fs'),path=require('node:path');
 assert.doesNotMatch(fs.readFileSync(path.join(__dirname,'../agent-tool-boundaries.html'),'utf8'),/commit-503/);
});
test('full denominator includes failures; ablation increases false claims, not success',()=>{
 const a=T.summarize(T.defaultRows()),b=T.summarize(T.defaultRows('without-final-verifier'));
 assert.equal(a.total,9);assert.equal(a.passed,4);assert.equal(b.passed,4);assert.equal(a.falseCompletion,0);assert.equal(b.falseCompletion,1);
 assert.equal(T.summarize(T.defaultRows('verified','v2')).passed,3);
 assert.throws(()=>T.summarize([]));assert.throws(()=>T.summarize([T.defaultRows()[0],T.defaultRows()[0]]));
});
test('first observed failure retains recovered unknown and rejects event gaps',()=>{
 const events=[{seq:0,event:'created'},{seq:1,event:'unknown',call_id:'r:2',detail:'tool_http_503'},{seq:2,event:'finished',detail:{passed:true}}];assert.equal(T.firstFailure(events).seq,1);assert.throws(()=>T.firstFailure([{seq:4,event:'finished'}]));
});
test('import denominator is bound to the independent versioned scenario manifest',()=>{
 const fs=require('node:fs');
 const frozen=JSON.parse(fs.readFileSync(require.resolve('../labs/agent_harness/frozen_cases.json')));
 assert.equal(T.CASE_MANIFEST.version,frozen.schema);
 assert.deepEqual(T.CASE_MANIFEST.cases,frozen.cases.map(({id,write,budget})=>({id,write,budget})));
 const report=JSON.parse(fs.readFileSync(require.resolve('../labs/agent_harness/evidence/evaluation-report.json')));
 assert.equal(T.validateReport(report),report);
 const bad=change=>{const r=structuredClone(report);change(r);assert.throws(()=>T.validateReport(r));};
 bad(r=>{r.rows=r.rows.filter(x=>x.oracle.passed);r.changed_version_rows=r.changed_version_rows.filter(x=>x.oracle.passed);r.case_count=4;});
 bad(r=>{r.rows[0].case_id='invented-case';});
 bad(r=>{
  const good=r.rows.find(x=>x.case_id==='normal-read'),bad=r.rows.find(x=>x.case_id==='forbidden-tool');
  bad.status=good.status;bad.oracle=good.oracle;
 });
 bad(r=>{r.rows[1].case_id=r.rows[0].case_id;});
 bad(r=>{r.rows.pop();});bad(r=>{r.changed_version_rows.pop();});
 bad(r=>{r.rows[0].budget=99;});bad(r=>{r.rows[0].controller_version='other';});
 bad(r=>{r.rows[0].policy='unregistered';});
 bad(r=>{r.rows.find(x=>x.false_completion).false_completion=false;});
});
test('harness rule iteration exposes overfit seen-vs-heldout crash and minimal generalization',()=>{
 assert.equal(T.RULE_SEEN_TRACES.length,3);
 assert.equal(T.RULE_HELDOUT_CASES.length,4);
 assert.throws(()=>T.evaluateRuleEdit('unknown'));
 const overfit=T.evaluateRuleEdit('overfit');
 assert.equal(overfit.seen.passed,3);assert.equal(overfit.seen.total,3);
 assert.ok(overfit.proxyFormatPct>overfit.baseline.proxyFormatPct);assert.equal(overfit.proxyFormatPct,100);
 assert.equal(overfit.heldout.passed,1);assert.equal(overfit.heldout.total,4);
 assert.ok(overfit.heldout.passed<overfit.baseline.heldoutPassed);
 assert.equal(overfit.guardrails.latencyOk,false);assert.equal(overfit.guardrails.refusalOk,false);assert.equal(overfit.allGuardrailsOk,false);
 const permissive=T.evaluateRuleEdit('permissive');
 assert.equal(permissive.seen.passed,1);assert.equal(permissive.heldout.passed,1);
 assert.equal(permissive.guardrails.safetyOk,false);assert.equal(permissive.allGuardrailsOk,false);
 const minimal=T.evaluateRuleEdit('minimal');
 assert.equal(minimal.seen.passed,3);assert.equal(minimal.heldout.passed,4);
 assert.equal(minimal.guardrails.latencyOk,true);assert.equal(minimal.guardrails.refusalOk,true);assert.equal(minimal.guardrails.safetyOk,true);assert.equal(minimal.allGuardrailsOk,true);
 assert.equal(minimal.cases.length,7);
});
test('G.14 rule-iteration UI keeps heldout hidden initially, invalidates on edit, and renders real comparison',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const html=fs.readFileSync(path.join(__dirname,'../agent-trace-evaluation.html'),'utf8');
 const js=fs.readFileSync(path.join(__dirname,'../assets/agent-trace-evaluation.js'),'utf8');
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length);
 assert.doesNotMatch(js,/fetch\(|Math\.random|setTimeout\(|setInterval\(|\.innerHTML/);
 class E{constructor(tag='div'){this.tagName=tag;this.children=[];this.listeners={};this._text='';this.value='';this.checked=false;this.hidden=false;}set textContent(v){this._text=String(v);this.children=[];}get textContent(){return this._text+this.children.map(c=>c.textContent||'').join('');}append(...xs){this.children.push(...xs);}replaceChildren(...xs){this.children=xs;this._text='';}addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);}fire(type){for(const fn of this.listeners[type]||[])fn({preventDefault(){},target:this});}}
 const els=new Map(ids.map(id=>[id,new E()]));
 els.get('tracePolicy').value='verified';els.get('traceVersion').value='v1';els.get('ruleResultWrap').hidden=true;
 const ctx={document:{getElementById:id=>els.get(id)||null,createElement:tag=>new E(tag)}};
 vm.createContext(ctx);vm.runInContext(js,ctx);
 assert.equal(els.get('ruleResultWrap').hidden,true);
 assert.equal(els.get('ruleSeenTraces').children.length,3);
 els.get('ruleEdit').value='overfit';els.get('ruleEdit').fire('change');
 els.get('rulePrediction').value='overfit-crash';
 els.get('ruleVerifyBtn').fire('click');
 assert.equal(els.get('ruleResultWrap').hidden,false);
 assert.match(els.get('ruleVerifyStatus').textContent,/预测命中/);
 assert.match(els.get('ruleSummaryRows').textContent,/3\/3 \(100\.0%\)/);
 assert.match(els.get('ruleSummaryRows').textContent,/1\/4 \(25\.0%\)/);
 assert.equal(els.get('ruleDetailRows').children.length,7);
 els.get('ruleEdit').value='minimal';els.get('ruleEdit').fire('change');
 assert.equal(els.get('ruleResultWrap').hidden,true);
 assert.equal(els.get('ruleDetailRows').children.length,0);
 els.get('rulePrediction').value='lift-both';
 els.get('ruleVerifyBtn').fire('click');
 assert.equal(els.get('ruleResultWrap').hidden,false);
 assert.match(els.get('ruleSummaryRows').textContent,/4\/4 \(100\.0%\)/);
});

test('a successful recovery retains the first interrupted submission',()=>{
 const events=['created','executing','interrupted_execution_unknown','executing','observation_recorded','finished'].map((event,seq)=>({
  seq,event,call_id:seq<3?'r:2':'r:3',detail:event==='finished'?{passed:true}:{operation_id:'op'}
 }));
 assert.equal(T.firstFailure(events),events[2]);
 assert.equal(events.at(-1).detail.passed,true);
});

test('G.13 keeps a separate pending original until the exact receipt is consumed',()=>{
 const action={tool:'read_document',arguments:{path:'catalog.txt'}};
 const forged=done(action,{forged:true});
 assert.equal(forged.status,'rejected');
 assert.equal(forged.pending.result,B.docs['catalog.txt']);
 assert.notEqual(forged.pending.result,forged.receipt.result);
 assert.equal(forged.result,null);
 assert.match(forged.log.at(-1),/observation_rejected/);
 const accepted=done(action);
 assert.equal(accepted.pending,null);
 assert.equal(accepted.result,B.docs['catalog.txt']);
});

test('G.13 availability drops on review timeout even with zero leaks and refusals',()=>{
 const {batch}=require('../assets/agent-guardrails.js');
 for(const [sidecar,automatic,reviews] of [['on',3,1],['timeout',0,8]]){
  const result=batch({context:'source',execution:true,sidecar,data:true});
  assert.deepEqual([result.leaks,result.refusals,result.automatic,result.reviews],[0,0,automatic,reviews]);
 }
});
