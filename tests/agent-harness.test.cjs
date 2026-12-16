'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const C = require('../assets/agent-harness-core.js');
const finish = ids => JSON.stringify({tool:'finish',arguments:{items:ids,catalog_version:'synthetic-catalog-v1'}});
test('adapter protocol acceptance is separate from task correctness', () => {
 assert.equal(C.validate(finish(['A','B','D'])).ok,true);
 assert.equal(C.oracle(['A','B','D'],['A','B','C']),false);
 assert.equal(C.validate('{').ok,false);
 assert.equal(C.validate('{"tool":"delete","arguments":{}}').ok,false);
 assert.equal(C.validate(finish(['A','B','C']),false,false).ok,false);
 assert.equal(C.oracle(['A','B','C'],[]),false);
});
test('loop executes a query and checks actual evidence', () => {
 const s=new C.Loop(); for(let i=0;i<10;i++) s.step();
 assert.equal(s.status,'succeeded'); assert.equal(s.attempts,1); assert.deepEqual(s.evidence,['A','B','C']);
});
test('faults and zero budget do not produce success', () => {
 for(const fault of ['forbidden','timeout','bad-observation','wrong-final']) {
  const s=new C.Loop({fault}); for(let i=0;i<10;i++) s.step(); assert.equal(s.status,'failed');
  if(fault==='forbidden') assert.equal(s.attempts,0);
 }
 const s=new C.Loop({budget:0}); for(let i=0;i<10;i++)s.step(); assert.equal(s.attempts,0); assert.equal(s.reason,'budget_exhausted');
});
test('commit receipt loss leaves business truth ahead of client knowledge', () => {
 const s=new C.Durable(); s.step(); assert.equal(Object.keys(s.ledger).length,0);
 s.step(); assert.equal(s.status,'unknown'); assert.equal(Object.keys(s.ledger).length,1);
 s.step();s.step();assert.equal(s.status,'succeeded');assert.equal(s.attempts,2);assert.equal(Object.keys(s.ledger).length,1);
});
test('rollback, new-key duplication and parameter conflict are distinct', () => {
 for(const [fault,status,count] of [['precommit','succeeded',1],['new-key','failed',2],['conflict','failed',1]]) {
  const s=new C.Durable(fault);for(let i=0;i<8;i++)s.step();assert.equal(s.status,status);assert.equal(Object.keys(s.ledger).length,count);
 }
});
test('oracleReason dynamically reports overprice, unavailable item, or missing evidence', () => {
 assert.equal(C.oracleReason(['A','B','C'],['A','B','C']),'通过');
 assert.match(C.oracleReason(['A','B','D'],['A','B','C']),/D 超价/);
 const eReason=C.oracleReason(['A','B','E'],['A','B','C']);
 assert.match(eReason,/E 不可用/);assert.doesNotMatch(eReason,/D 超价/);
 assert.match(C.oracleReason(['A','B','C'],[]),/缺少查询证据/);
});
