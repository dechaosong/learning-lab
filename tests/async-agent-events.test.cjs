'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { replay, original, nextAction } = require('../assets/async-agent-events.js');

test('budget update, execution stop, cancellation and confirmation are separate transitions', () => {
  const { log, state, store } = replay();
  assert.deepEqual(log.map(entry => entry.phase), [
    'idle', 'idle', 'idle', 'idle', 'sent', 'unknown', 'unknown', 'unknown',
    'checking', 'confirmed', 'confirmed', 'confirmed'
  ]);
  assert.equal(log[0].worker, '第 1 版待中止');
  assert.equal(log[2].worker, '第 2 版执行中');
  assert.equal(log[5].worker, '第 2 版待中止');
  assert.equal(log[6].worker, '执行已中止');
  assert.equal(state.cancelled, true);
  assert.equal(store.total, 36);
  assert.deepEqual(state.seen, ['E8']);
  assert.match(nextAction(state), /未执行撤销/);
});

test('moving cancellation before submission blocks the write even before acknowledgement', () => {
  const order = [...original];
  [order[4], order[5]] = [order[5], order[4]];
  const { state, store, log } = replay(order);
  assert.match(log[5].reason, /拦住写入/);
  assert.equal(state.operation, null);
  assert.equal(state.phase, 'idle');
  assert.deepEqual(store, {});
  assert.equal(replay(['cancel', 'restart', 'budget', 'old', 'submit']).state.operation, null);
});

test('versions and budgets are independent checks, and early responses cannot authorize writes', () => {
  for (const order of [['budget', 'old'], ['old', 'budget'], ['budget', 'fresh', 'check']]) {
    assert.equal(replay([...order, 'submit'], { budget: 40 }).state.operation, null);
  }
  assert.equal(replay(original, { budget: 35 }).state.operation, null);
  assert.equal(replay(original, { budget: 36 }).state.operation.total, 36);
});

test('old operation survives budget changes, cancellation and restart, unlike old quotes', () => {
  const { state, store } = replay(['old', 'submit', 'budget', 'cancel', 'restart', 'receipt']);
  assert.equal(state.version, 2);
  assert.equal(state.quote, null);
  assert.equal(state.phase, 'confirmed');
  assert.equal(state.operation.version, 1);
  assert.equal(store.total, 38);
  assert.equal(state.operation.key, store.key);
});

test('receipt identity survives restart, and a stale query cannot undo success', () => {
  const { state, log } = replay(['old', 'submit', 'lookup', 'receipt', 'restart', 'copy', 'result'], { lookup: 'timeout' });
  assert.deepEqual(state.seen, ['E8']);
  assert.match(log[5].reason, /跳过重复/);
  assert.equal(state.phase, 'confirmed');
  assert.equal(state.manual, false);
});

test('no receipt or unrelated evidence after timeout stays unknown and assigned to a human', () => {
  for (const receipt of ['other', 'missing']) {
    const { state, store } = replay(original, { lookup: 'timeout', receipt });
    assert.equal(store.total, 36);
    assert.equal(state.phase, 'unknown');
    assert.deepEqual(state.seen, []);
    assert.equal(state.manual, true);
    assert.match(nextAction(state), /人工接管/);
  }
  const late = replay(original, { lookup: 'timeout' }).state;
  assert.equal(late.phase, 'confirmed');
  assert.equal(late.manual, true);
});

test('restart preserves one pending query and only accepts its matching result', () => {
  const order = [...original];
  [order[7], order[8]] = [order[8], order[7]];
  const pending = replay(order.slice(0, 9)).state;
  assert.equal(pending.phase, 'checking');
  assert.deepEqual(pending.lookup, {id:'T19:lookup:1', key:'T19-R01-2', pending:true});
  const found = replay(order, {receipt:'missing'});
  assert.equal(found.state.phase, 'confirmed');
  assert.equal(found.state.lookup.pending, false);
  assert.equal(found.writes, 1);
  assert.deepEqual(found.state.seen, []);
  const timedOut = replay([...order, 'lookup'], {lookup:'timeout',receipt:'missing'});
  assert.equal(timedOut.state.phase, 'unknown');
  assert.equal(timedOut.state.manual, true);
  assert.equal(timedOut.state.lookup.pending, false);
  assert.match(nextAction(timedOut.state), /人工接管/);
  const { state, log } = replay(['old', 'submit', 'lookup', 'restart', 'result'], {responseId:'other'});
  assert.equal(state.phase, 'checking');
  assert.match(log.at(-1).reason, /回查编号或业务键不匹配/);
  assert.equal(state.lookup.pending, true);
  const early = replay(['old', 'submit', 'restart', 'result']);
  assert.equal(early.state.phase, 'unknown');
  assert.match(early.log.at(-1).reason, /没有待处理的回查/);
  assert.equal(replay(['receipt', 'old', 'submit']).state.phase, 'sent');
});

test('confirmation before cancellation ends the worker and never authorizes a second reservation', () => {
  const { state, log, writes } = replay(['old', 'submit', 'receipt', 'cancel', 'restart', 'submit']);
  assert.equal(log[2].worker, '执行已完成');
  assert.equal(log[3].phase, 'confirmed');
  assert.match(log[3].reason, /已核实预留成功，尚未撤销/);
  assert.equal(state.cancelled, true);
  assert.equal(state.phase, 'confirmed');
  assert.equal(writes, 1);
});

test('the T19 exercise separates ledger effects from receipt knowledge and authorisation', () => {
  const {reservation} = require('../assets/async-agent-events.js');
  for (const late of [true, false]) {
    assert.deepEqual(reservation(true, late), {attempts:0, effects:0, receipt:'none', allowed:false, phase:'idle'});
    assert.deepEqual(reservation(false, late), {attempts:1, effects:1, receipt:late?'E8':'none',
      allowed:false, phase:late?'confirmed':'unknown'});
  }
});
