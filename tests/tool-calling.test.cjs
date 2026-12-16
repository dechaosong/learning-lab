'use strict';
const assert = require('node:assert/strict');
const T = require('../assets/tool-calling.js');
const L = require('../assets/lesson.js');
let count = 0;
function test(name, fn) { fn(); count++; console.log('ok ' + count + ' - ' + name); }
const clone = value => JSON.parse(JSON.stringify(value));
function at(phase, options = {}, quantity = 7) { let s = T.initial(quantity); while (s.phase < phase) { s = T.step(s, options); if (s.error) throw new Error(s.error); } return s; }
test('independent reference: default quote is 19 × 7 + 8 = 141', () => {
  assert.deepEqual(T.executeTool('quote', { bookId: 'B01', quantity: 7 }), { ok: true, bookId: 'B01', quantity: 7, unitPrice: 19, subtotal: 133, shipping: 8, total: 141, currency: 'CNY' });
});
test('catalog lookup returns a copy, preserves fixed catalog', () => { const b = T.executeTool('lookup_book', { bookId: 'B01' }); b.price = -10; assert.equal(T.CATALOG.B01.price, 19); });
test('alternate book independently computes 29 × 5 + 8 = 153', () => { assert.equal(T.executeTool('quote', { bookId: 'B02', quantity: 5 }).total, 153); });
test('tool reports explicit stock failure, never decrements stock', () => { assert.deepEqual(T.executeTool('quote', { bookId: 'B02', quantity: 6 }), { ok: false, code: 'INSUFFICIENT_STOCK', bookId: 'B02', available: 5 }); assert.equal(T.CATALOG.B02.stock, 5); });
test('numeric UI rejects blank, whitespace, nonfinite, decimals, range, null', () => { for (const v of ['', ' ', NaN, Infinity, -Infinity, 'Infinity', '1e309', 0, -1, 21, 1.5, null, [], {}, '0x7']) assert.throws(() => T.parseQuantity(v)); assert.equal(T.parseQuantity(' 7 '), 7); });
test('Schema numeric strings are rejected without coercion', () => { assert.throws(() => T.validateArgs('quote', { bookId: 'B01', quantity: '7' }), /整数/); });
test('Schema rejects nonfinite and fractional numeric arguments', () => { for (const v of [NaN, Infinity, 2.5, 0, 21]) assert.throws(() => T.validateArgs('quote', { bookId: 'B01', quantity: v })); });
test('Schema rejects missing, extra, null and inherited tool names', () => { for (const args of [{}, { bookId: 'B01', extra: 1 }, null, []]) assert.throws(() => T.validateArgs('lookup_book', args)); for (const name of ['purchase_book', 'toString', '__proto__']) assert.throws(() => T.validateArgs(name, { bookId: 'B01' }), /未知工具/); });
test('proposals have zero executions; validation still zero', () => { const s = at(1); assert.equal(s.proposedCount, 2); assert.equal(s.executed.length, 0); assert.equal(T.step(s).executed.length, 0); });
test('execution is distinct from accepted results', () => { const s = at(3); assert.equal(s.executed.length, 2); assert.equal(s.accepted.length, 0); assert.equal(s.pending.length, 2); });
test('only accepted results can precede dependent quote', () => { const s = at(4); assert.equal(s.proposedCount, 2); const q = T.step(s); assert.equal(q.phase, 5); assert.equal(q.proposedCount, 3); assert.equal(q.executed.length, 2); assert.deepEqual(q.calls[0].arguments, { bookId: 'B01', quantity: 7 }); });
test('full run completes three actual calls and three accepted results', () => { const s = T.run(); assert.equal(s.phase, 8); assert.equal(s.proposedCount, 3); assert.equal(s.executed.length, 3); assert.equal(s.accepted.length, 3); assert.match(s.final, /141 元/); assert.match(s.final, /未下单/); });
test('reversed results retain identity and produce same final', () => { const s = T.run(7, { reverse: true }); assert.equal(s.accepted[0].output.bookId, 'B02'); assert.equal(s.accepted[0].callId, 'call-lookup-2'); assert.equal(s.final, T.run().final); });
for (const fault of ['missing-arg', 'arg-type', 'unknown-tool', 'duplicate-call']) test('request fault stops before execution: ' + fault, () => { const s = T.run(7, { fault }); assert.equal(s.phase, 1); assert.equal(s.executed.length, 0); assert.ok(s.error); });
for (const fault of ['wrong-id', 'duplicate-result', 'wrong-request', 'missing-result', 'result-type', 'wrong-result']) test('response fault is atomically rejected: ' + fault, () => { const s = T.run(7, { fault }); assert.equal(s.phase, 3); assert.equal(s.executed.length, 2); assert.equal(s.accepted.length, 0); assert.ok(s.error); });
test('invalid JSON and empty edits preserve all completed state', () => { const s = at(3); for (const raw of ['', '{', 'null', '[]']) { const n = T.step(s, { results: raw }); assert.ok(n.error); assert.deepEqual({ ...n, error: '' }, s); } });
test('valid result order and object property order are irrelevant', () => { const s = at(3); const rs = clone(s.transport).reverse().map(r => ({ output: Object.fromEntries(Object.entries(r.output).reverse()), name: r.name, callId: r.callId, requestId: r.requestId })); assert.equal(T.step(s, { results: rs }).phase, 4); });
test('same-shaped result for another book is rejected despite valid JSON', () => { const s = at(3); const rs = clone(s.transport); rs[0].output = rs[1].output; assert.ok(T.step(s, { results: JSON.stringify(rs) }).error); });
test('wrong tool result name and extra result keys are rejected', () => { const s = at(3); for (const change of [r => { r.name = 'quote'; }, r => { r.extra = 1; }, r => { r.output.extra = 1; }]) { const rs = clone(s.transport); change(rs[0]); assert.throws(() => T.validateResults(rs, s.pending, s.requestId)); } });
test('repaired result does not execute queries a second time', () => { let s = T.run(7, { fault: 'wrong-id' }); s = T.step(s, { results: s.pending.map(p => p.result).reverse() }); assert.equal(s.phase, 4); assert.equal(s.executed.length, 2); assert.equal(s.accepted.length, 2); while (s.phase < 8) s = T.step(s); assert.equal(s.executed.length, 3); });
test('duplicate execution IDs already in ledger are rejected', () => { const s = at(3); assert.throws(() => T.executeBatch(s.calls, s, 'lookup_book'), /重复调用 ID/); assert.equal(s.executed.length, 2); });
test('dependent quote cannot enter lookup batch', () => { const s = at(1); const cs = clone(s.calls); cs[0] = { id: 'early-quote', name: 'quote', arguments: { bookId: 'B01', quantity: 7 } }; assert.match(T.step(s, { calls: cs }).error, /此阶段/); });
test('quote remains bound to selected book and requested quantity', () => { const s = at(5); for (const args of [{ bookId: 'B02', quantity: 7 }, { bookId: 'B01', quantity: 6 }]) { const cs = clone(s.calls); cs[0].arguments = args; assert.match(T.step(s, { calls: cs }).error, /不一致/); } });
test('tampered quote price and wrong request are rejected with query results intact', () => { const s = at(7); const rs = clone(s.transport); rs[0].output.total = 140; const n = T.step(s, { results: rs }); assert.ok(n.error); assert.equal(n.accepted.length, 2); assert.equal(n.executed.length, 3); assert.equal(n.final, ''); });
test('unavailable quantity stops with two lookups and no quote', () => { const s = T.run(13); assert.equal(s.phase, 8); assert.equal(s.proposedCount, 2); assert.equal(s.executed.length, 2); assert.match(s.final, /库存都不足/); });
test('quantity one chooses cheaper in-stock book and totals 27', () => { const s = T.run(1); assert.equal(s.selected, 'B01'); assert.equal(s.accepted[2].output.total, 27); });
test('complete state is idempotent and pure input remains unchanged', () => { const s = T.run(); const before = clone(s); assert.deepEqual(T.step(s), s); assert.deepEqual(s, before); const start = T.initial(); T.step(start); assert.equal(start.phase, 0); assert.equal(start.proposedCount, 0); });
test('fresh request rejects previous request receipts', () => { const old = at(3); let fresh = T.initial(7, 'request-2'); for (let i = 0; i < 3; i++) fresh = T.step(fresh); assert.match(T.step(fresh, { results: old.transport }).error, /requestId/); });
test('exercise checker accepts independent answers and rejects blanks, wrong values, nonfinite', () => { for (const answer of [141, 0, 2]) { assert.equal(L.checkNumber(String(answer), answer).correct, true); for (const raw of ['', 'NaN', 'Infinity', String(answer + 1)]) assert.equal(L.checkNumber(raw, answer).correct, false); } });
test('UI preserves user textarea drafts across validation errors and compare toggles', () => {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  class E { constructor() { this.value = ''; this.checked = false; this.disabled = false; this.hidden = false; this.style = {}; this.dataset = {}; this.textContent = ''; this.children = []; this.events = {}; } append(...xs) { this.children.push(...xs); } replaceChildren(...xs) { this.children = xs; } addEventListener(t, f) { (this.events[t] ??= []).push(f); } fire(t) { if (t === 'click' && this.disabled) return; for (const f of this.events[t] || []) f({}); } }
  const ids = ['tcLab', 'tcStage', 'tcCount', 'tcBinding', 'tcError', 'tcCalls', 'tcResults', 'tcNext', 'tcRun', 'tcRepair', 'tcFinal', 'tcTranscript', 'tcComparePanel', 'tcFault', 'tcReverse', 'tcQuantity', 'tcReset', 'tcCompare'];
  const els = Object.fromEntries(ids.map(id => [id, new E()]));
  els.tcQuantity.value = '7'; els.tcFault.value = 'none';
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../assets/tool-calling.js'), 'utf8'), { document: { getElementById: id => els[id], createElement: () => new E() } });
  els.tcNext.fire('click'); // phase 0 -> 1
  els.tcCalls.value = '[{"broken":';
  els.tcNext.fire('click'); // validation error at phase 1
  assert.equal(els.tcCalls.value, '[{"broken":');
  assert.equal(els.tcError.dataset.state, 'incorrect');
  els.tcCompare.fire('click');
  assert.equal(els.tcCalls.value, '[{"broken":');
  // Reset with wrong-id fault and check tcRepair draft survives tcCompare toggle
  els.tcFault.value = 'wrong-id'; els.tcReset.fire('click');
  els.tcNext.fire('click'); els.tcNext.fire('click'); els.tcNext.fire('click'); // phase 3
  els.tcRepair.fire('click');
  const repairedDraft = els.tcResults.value;
  els.tcCompare.fire('click');
  assert.equal(els.tcResults.value, repairedDraft);
});
console.log('\n' + count + ' tool-calling tests passed.');
