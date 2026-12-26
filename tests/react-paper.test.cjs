'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../assets/react-paper-core.js');
test('tool environment performs search and stateful substring lookup',()=>{
 const env=C.environment();const first=C.execute(env,{tool:'search',argument:'青港馆'});assert.equal(first.result.overview,'青港馆是一座合成展馆。');assert.equal(first.result.text,undefined);
 const found=C.execute(env,{tool:'lookup',argument:'设计者'});assert.equal(found.result.text,'设计者：林禾。');assert.equal(C.execute(env,{tool:'lookup',argument:'设计者'}).result.found,false);assert.equal(env.calls,3);
});
test('the five printed manual actions supply both relations in fourteen advances',()=>{
 const html=require('node:fs').readFileSync(require.resolve('../react-paper.html'),'utf8');
 const actions=html.match(/<pre class="react-output">([^<]+)<\/pre>/)[1].split('\n').map(line=>JSON.parse(line));
 const s=new C.Session();
 for(const action of actions){
   s.step(action);s.step();if(action.tool!=='finish')s.step();
 }
 assert.equal(s.events.length,14);assert.equal(s.verdict.reason,'verified');
 assert.deepEqual(s.observations.filter(o=>o.action.tool==='lookup').map(o=>[o.callId,o.result.text]),
   [['call-2','设计者：林禾。'],['call-4','出生地：白石。']]);
});
test('observation-guided rule changes actions when document relation changes',()=>{
 const a=new C.Session().run(),b=new C.Session({variant:'changed'}).run();assert.equal(a.status,'succeeded');assert.equal(a.verdict.answer,'白石');assert.equal(b.status,'succeeded');assert.equal(b.verdict.answer,'南湾');assert.equal(a.env.calls,4);assert.equal(b.env.calls,4);
 const searches=b.events.filter(e=>e.event==='proposal'&&e.action.tool==='search').map(e=>e.action.argument);assert.deepEqual(searches,['青港馆','周岚']);
});
test('fixed route can succeed in base environment but fails transferred condition',()=>{
 assert.equal(new C.Session({mode:'fixed'}).run().status,'succeeded');const s=new C.Session({mode:'fixed',variant:'changed'}).run();assert.equal(s.status,'failed');assert.equal(s.verdict.reason,'wrong_answer');
});
test('guessing the right text does not satisfy independent evidence contract',()=>{
 const s=new C.Session({mode:'answer-only'}).run();assert.equal(s.verdict.answer,'白石');assert.equal(s.verdict.reason,'missing_evidence_chain');assert.equal(s.env.calls,0);
});
test('independent oracle accepts another valid evidence order, not controller imitation',()=>{
 const s=new C.Session({variant:'changed'});
 for(const action of [{tool:'search',argument:'周岚'},{tool:'lookup',argument:'出生地'},{tool:'search',argument:'青港馆'},{tool:'lookup',argument:'设计者'}]){
  s.step(action);s.step();s.step();
 }
 s.step({tool:'finish',argument:'南湾'});s.step();
 assert.equal(s.status,'succeeded');assert.equal(s.env.calls,4);
 assert.equal(s.events[0].action.argument,'周岚');
});
test('missing source allows explicit abstention, not fabricated success',()=>{
 const s=new C.Session({variant:'missing'}).run();assert.equal(s.status,'abstained');assert.equal(s.verdict.passed,false);assert.equal(s.verdict.reason,'missing_source_fact');
});
test('temporary search error retries from delivered observation; budget caps attempts',()=>{
 const s=new C.Session({fault:'search-error'}).run();assert.equal(s.status,'succeeded');assert.equal(s.env.calls,5);
 const low=new C.Session({budget:0}).run();assert.equal(low.env.calls,0);assert.equal(low.verdict.reason,'budget_exhausted');
});
test('stale and tampered receipts rejected; duplicated receipt not new evidence',()=>{
 const s=new C.Session({fault:'stale'}).run();assert.equal(s.status,'failed');assert.equal(s.observations.length,0);
 const env=C.environment(),r=C.execute(env,{tool:'search',argument:'青港馆'});assert.throws(()=>C.accept(env,{...r,result:{found:true,title:'fake'}},[]));assert.throws(()=>C.accept(env,r,[r]));
});
test('controller has only view inputs and accepts changed observed person',()=>{
 const view={question:'task',observations:[{action:{tool:'lookup',argument:'设计者'},result:{title:'青港馆',text:'设计者：任意新名字。'}}],remaining:4};assert.deepEqual(C.propose(view,'observe',2),{tool:'search',argument:'任意新名字'});
 assert.throws(()=>C.validate({tool:'shell',argument:'delete'}));
});

test('trace separates manual proposals from rule-driven actions and counts finish independently',()=>{
 const session=new C.Session({variant:'changed',fault:'search-error',budget:6});
 session.step({tool:'search',argument:'青港馆'});
 const trace=session.run().trace();
 assert.deepEqual([trace.controller,trace.manualSteps,trace.initialBudget,trace.fault],['mixed',1,6,'search-error']);
 assert.equal(trace.events[0].source,'manual');
 assert.equal(trace.events[3].source,'rule');
 assert.equal(trace.toolCalls,5);
 assert.equal(trace.events.at(-1).event,'finish');
 assert.equal(new C.Session({budget:4,fault:'search-error'}).run().trace().verdict.reason,'budget_exhausted');
});
