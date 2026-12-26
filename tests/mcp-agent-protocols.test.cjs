'use strict';const test=require('node:test'),assert=require('node:assert/strict');const C=require('../assets/mcp-agent-protocols-core.js');
test('MCP lifecycle has one-way initialized and real filtering in browser simulation',()=>{const s=new C.McpDemo().run();assert.equal(s.status,'succeeded');assert.equal(s.calls,1);assert.equal(s.messages.length,7);assert.equal(s.messages[2].message.method,'notifications/initialized');assert.equal('id'in s.messages[2].message,false);assert.deepEqual(s.result.structuredContent.items.map(x=>x.id),['A','B','C']);});
test('version and initialization failures stop before any tool execution',()=>{for(const mode of ['preinit','version']){const s=new C.McpDemo(mode).run();assert.equal(s.status,'failed');assert.equal(s.calls,0);}assert.match(new C.McpDemo('version').run().reason,/disconnect/);});
test('host refusal, server input error and mismatched response remain distinct',()=>{const h=new C.McpDemo('forbidden').run(),r=new C.McpDemo('scope').run(),i=new C.McpDemo('wrong-id').run();assert.equal(h.calls,0);assert.equal(h.messages.length,5);assert.equal(r.calls,0);assert.equal(r.result.isError,true);assert.equal(i.calls,1);assert.equal(i.reason,'response_identity_mismatch');assert.equal(i.status,'failed');});
test('A2A child completion is independently checked, not accepted by status alone',()=>{assert.equal(new C.Handoff().run().status,'succeeded');const bad=new C.Handoff('bad-artifact').run();assert.equal(bad.child.status.state,'TASK_STATE_COMPLETED');assert.equal(bad.parent.status.state,'TASK_STATE_FAILED');assert.equal(bad.reason,'artifact_rejected');});
test('cancel observation and cancel/completion race have different results',()=>{const c=new C.Handoff('cancel').run();assert.equal(c.status,'canceled');assert.equal(c.child.artifacts.length,0);const race=new C.Handoff('cancel-race').run();assert.equal(race.status,'succeeded');assert.equal(race.events.find(x=>x.kind==='cancel_error').data.name,'TaskNotCancelableError');assert.throws(()=>C.cancel(race.child),/TaskNotCancelableError/);});
test('child failure and mismatched context do not produce parent artifacts',()=>{for(const mode of ['failure','wrong-context']){const s=new C.Handoff(mode).run();assert.equal(s.status,'failed');assert.equal(s.parent.status.state,'TASK_STATE_FAILED');assert.equal(s.child.artifacts.length,0);}});
test('JSON-RPC invalid requests include id:null and version mismatch sends client version to older server',()=>{
 const demo=new C.McpDemo('version').run();
 assert.equal(demo.messages[0].message.params.protocolVersion,C.VERSION);
 assert.equal(demo.messages[1].message.result.protocolVersion,'2024-11-05');
 assert.equal(demo.status,'failed');assert.equal(demo.calls,0);
 const invalid=new C.McpDemo().handle({bad:true});
 assert.equal(invalid.error.code,-32600);assert.equal('id' in invalid,true);assert.equal(invalid.id,null);
 const ready=new C.McpDemo();ready.step();ready.step();
 const badShape=ready.handle({jsonrpc:'2.0',id:9,method:'tools/call',params:{name:'catalog_query',arguments:[]}});
 assert.equal(badShape.error.code,-32602);assert.equal(badShape.id,9);
 for(const args of [{wrong:1},{max_price:'20'},{max_price:30},{}]){
  const invalidInput=ready.handle({jsonrpc:'2.0',id:10,method:'tools/call',params:{name:'catalog_query',arguments:args}});
  assert.equal(invalidInput.id,10);assert.equal(invalidInput.result.isError,true);
  assert.equal(invalidInput.error,undefined);assert.equal(ready.calls,0);
 }
});

test('received responses only become evidence after identity and catalog verification',()=>{
 for(const [scenario,matched,calls] of [['scope',true,0],['tool-error',true,1],['wrong-id',false,1]]){
  const demo=new C.McpDemo(scenario).run();
  const result=demo.evidence();
  assert.ok(result.reply);
  assert.deepEqual([demo.messages.length,result.matched,demo.calls,result.data],[7,matched,calls,null]);
  assert.ok(result.error);
 }
 const run=new C.Handoff('cancel-bad-artifact').run();
 assert.ok(run.events.some(e=>e.kind==='cancel_error'));
 assert.equal(run.reason,'artifact_rejected');
 assert.equal(run.parent.status.state,'TASK_STATE_FAILED');
});
