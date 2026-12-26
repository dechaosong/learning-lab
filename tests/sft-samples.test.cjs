'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const s = require('../assets/sft-samples.js');
const { checkNumber } = require('../assets/lesson.js');
let checks = 0;
function test(name, fn) { fn(); checks++; console.log('✓ ' + name); }
const refText = '<BOS><SYS>简答<EOT><USR>1+1?<EOT><AST>2<EOT><USR>再加1?<EOT><AST>3<EOT><EOS>';
// Independent hand-written sequence: UTF-8 bytes plus 32; structural IDs 0..5.
const refIDs = [0,1,263,206,160,263,205,180,4,2,81,75,81,95,4,3,82,4,2,261,166,173,261,170,192,81,95,4,3,83,4,5];
const normal = s.build(s.samples[0]);
test('mapping reports dropped field names and the single-byte cut breaks UTF-8',()=>{
  const raw=JSON.parse(JSON.stringify(s.samples[0]));
  raw.turns[0].tool_calls=[];raw.source='private metadata';
  const mapped=s.build(raw);
  assert.deepEqual(mapped.messages,normal.messages);
  assert.match(mapped.issues.join(' '),/source、turns\[0\]\.tool_calls/);
  assert.doesNotMatch(mapped.issues.join(' '),/private metadata/);
  assert.match(s.build(s.samples[1],{maxTokens:16}).decoded,/无法无损解码/);
  assert.match(s.build(s.samples[1]).decoded,/猫/);
});
test('default messages preserve role and turn order', () => {
  assert.deepEqual(normal.messages.map(m => m.role), ['system','user','assistant','user','assistant']);
  assert.deepEqual(normal.messages.map(m => m.content), ['简答','1+1?','2','再加1?','3']);
  assert.equal(normal.issues.length, 0);
});
test('independent exact text / token / ID reference', () => {
  assert.equal(normal.text, refText);
  assert.deepEqual(normal.tokens.map(t => t.id), refIDs);
  assert.equal(normal.tokens.length, 32);
  assert.equal(normal.tokens.filter(t => t.special).length, 12);
  assert.equal(normal.decoded, refText);
});
test('assistant content and closing markers keep independent ownership', () => {
  assert.deepEqual(normal.tokens.filter(t => t.answer).map(t => t.index), [16,29]);
  assert.deepEqual(normal.tokens.filter(t => t.role === 'assistant' && t.kind === 'eot').map(t => t.index), [17,30]);
  assert.equal(normal.tokens[31].kind, 'eos');
  assert.equal(normal.tokens[31].answer, false);
  assert.deepEqual(normal.answerRanges.map(r => [r.start,r.end,r.closed]), [[16,16,true],[29,29,true]]);
});
test('second original template changes only the protocol IDs', () => {
  const b = s.build(s.samples[0], { template: 'b', expected: 'b' });
  assert.deepEqual(b.tokens.map(t => t.id), refIDs.map(id => id < 6 ? id + 6 : id));
  assert.equal(b.issues.length, 0);
  assert.equal(b.decoded, b.text);
  assert.ok(s.build(s.samples[0], { template: 'b' }).issues.some(x => x.includes('期望协议')));
});
test('byte encoding verified independently with Node Buffer, including Unicode', () => {
  for (const text of ['2','猫','再加1?','a\nb\t', '🎈é中']) {
    const expected = [...Buffer.from(text, 'utf8')].map(byte => byte + 32);
    assert.deepEqual(s.tokenize(text).map(t => t.id), expected);
    assert.equal(s.decode(expected), text);
  }
  assert.deepEqual(s.tokenize('猫').map(t => t.id), [263,172,203]);
});
test('UTF-8 BOM is preserved as content, including after special-token boundaries', () => {
  for (const text of ['\uFEFFa', 'x\uFEFFa', '\uFEFF猫']) {
    const ids = s.tokenize(text).map(t => t.id);
    assert.deepEqual(ids, [...Buffer.from(text, 'utf8')].map(byte => byte + 32));
    assert.equal(s.decode(ids), text);
  }
  const bom = s.build({ instruction: '\uFEFF规则', turns: [{ question: '\uFEFFQ', answer: '\uFEFFa' }] });
  assert.equal(bom.decoded, bom.text);
  assert.equal(bom.issues.length, 0);
  assert.equal(bom.tokens.filter(t => t.answer).length, 4);
});
test('role fault reports no applicable target for a normal single-turn generation prefix', () => {
  const raw = { turns: [{ question: 'Q', answer: 'A' }] };
  const normal = s.build(raw, { mode: 'generate' });
  const skipped = s.build(raw, { mode: 'generate', fault: 'role' });
  assert.equal(normal.issues.length, 0);
  assert.equal(skipped.text, normal.text);
  assert.deepEqual(skipped.tokens, normal.tokens);
  assert.equal(skipped.issues.length, 1);
  assert.match(skipped.issues[0], /角色错误未注入/);
  assert.match(skipped.issues[0], /正常情况/);
  assert.ok(!skipped.issues.some(x => x.includes('应为') || x.includes('没有 assistant 正文')));
  const applied = s.build(raw, { fault: 'role' });
  assert.ok(applied.issues.some(x => x.includes('应为 assistant')));
  assert.ok(!applied.issues.some(x => x.includes('未注入')));
});
test('unknown IDs and broken Unicode cannot silently decode or encode', () => {
  for (const ids of [[12],[-1],[288],[1.5],[NaN],[undefined]]) assert.throws(() => s.decode(ids));
  assert.throws(() => s.decode([263]));
  assert.throws(() => s.tokenize('\uD800'));
  assert.throws(() => s.toMessages({ turns: [{ question: '\uD800', answer: 'a' }] }));
  assert.throws(() => s.toMessages({ turns: [{ question: '<BOS>', answer: 'a' }] }));
});
test('input contracts reject empty targets, invalid limits and unsupported roles', () => {
  for (const raw of [null, [], {}, { turns: [] }, { turns: [null] }, { instruction: 3, turns: s.samples[0].turns }, { turns: [{question:'q',answer:''}] }]) assert.throws(() => s.build(raw));
  for (const cap of [0, -1, 2.5, NaN, 2001]) assert.throws(() => s.build(s.samples[0], { maxTokens: cap }));
  assert.throws(() => s.serialize([{role:'tool',content:'result'}], 'a', 'train', 'none'), /不支持角色/);
  assert.throws(() => s.build(s.samples[0], {template:'unknown'}));
  assert.throws(() => s.build(s.samples[0], {mode:'unknown'}));
});
test('role injection changes target ownership and is diagnosed', () => {
  const bad = s.build(s.samples[0], { fault: 'role' });
  assert.equal(bad.messages[2].role, 'user');
  assert.equal(bad.tokens[15].id, 2);
  assert.equal(bad.tokens[16].answer, false);
  assert.deepEqual(bad.tokens.filter(t => t.answer).map(t => t.index), [29]);
  assert.ok(bad.issues.some(x => x.includes('应为 assistant')));
});
test('repeated BOS and repeated separator are real extra tokens', () => {
  const bos = s.build(s.samples[0], { fault: 'bos' });
  assert.deepEqual(bos.tokens.map(t => t.id), [0,...refIDs]);
  assert.deepEqual(bos.tokens.filter(t => t.answer).map(t => t.index), [17,30]);
  const sep = s.build(s.samples[0], { fault: 'separator' });
  assert.deepEqual(sep.tokens.map(t => t.id), [...refIDs.slice(0,9),4,...refIDs.slice(9)]);
  assert.ok(sep.issues.some(x => x.includes('重复消息结束符')));
});
test('truncation checks exact retained range, answer count and end boundaries', () => {
  const cut = s.build(s.samples[0], { maxTokens: 29 });
  assert.deepEqual(cut.tokens.map(t => t.id), refIDs.slice(0,29));
  assert.deepEqual(cut.dropped.map(t => t.id), [83,4,5]);
  assert.deepEqual(cut.answerRanges[1], {message:4,start:null,end:null,kept:0,original:1,closed:false});
  const fault = s.build(s.samples[0], { fault:'truncate' });
  assert.equal(fault.tokens.length, 29);
  assert.deepEqual(fault.dropped.map(t => t.id), [83,4,5]);
  const prefix = s.build(s.samples[1], { mode:'generate' });
  const skipped = s.build(s.samples[1], { mode:'generate', fault:'truncate' });
  assert.deepEqual(skipped.tokens, prefix.tokens);
  assert.deepEqual(skipped.dropped, []);
  assert.equal(s.build(s.samples[0], { maxTokens:32 }).dropped.length, 0);
  const byteCut = s.build(s.samples[0], {maxTokens:3});
  assert.ok(byteCut.issues.some(x => x.includes('不完整 UTF-8')));
  assert.match(byteCut.decoded, /无法无损解码/);
});
test('generation and prefill have distinct exact suffixes without synthetic answers', () => {
  const gen = s.build(s.samples[0], {mode:'generate'});
  assert.deepEqual(gen.tokens.map(t => t.id), refIDs.slice(0,29));
  assert.equal(gen.tokens.at(-1).kind, 'generation-header');
  assert.equal(gen.messages.length, 4);
  assert.equal(gen.issues.length, 0);
  const pre = s.build(s.samples[0], {mode:'prefill'});
  assert.deepEqual(pre.tokens.map(t => t.id), refIDs.slice(0,30));
  assert.equal(pre.answerRanges[1].closed, false);
  const long = s.build({turns:[{question:'Q',answer:'猫咪'}]}, {mode:'prefill'});
  assert.equal(long.messages.at(-1).content, '猫');
  assert.ok(long.text.endsWith('<AST>猫'));
  assert.equal(long.issues.length, 0);
});
test('packing visibility is independent of target ownership and respects every boundary', () => {
  const a = s.build(s.samples[2]);
  const b = s.build({turns:[{question:'1+1?',answer:'2'}]});
  assert.equal(a.tokens.length, 11); assert.equal(b.tokens.length, 11);
  const isolated = s.pack([a,b],true), naive = s.pack([a,b],false);
  for (let q=0;q<22;q++) for (let k=0;k<22;k++) {
    assert.equal(isolated.allowed(q,k), k<=q && Math.floor(q/11)===Math.floor(k/11));
    assert.equal(naive.allowed(q,k), k<=q);
  }
  assert.equal(isolated.tokens.filter((_,k) => isolated.allowed(13,k)).length, 3);
  assert.equal(naive.tokens.filter((t,k) => t.sample===0 && naive.allowed(13,k)).length, 11);
  assert.equal(isolated.tokens[11].position, 0);
  assert.equal(naive.tokens[11].position, 11);
  assert.deepEqual(isolated.tokens.map(t=>t.supervisionOwner), [null,null,null,null,null,null,null,null,0,0,null,null,null,null,null,null,null,null,null,1,1,null]);
  assert.equal(isolated.allowed(-1,0), false);
  assert.equal(isolated.allowed(22,0), false);
  assert.equal(isolated.allowed(0,1), false);
});
test('rebuilding after repairs is deterministic and does not mutate source samples', () => {
  const before = JSON.stringify(s.samples[0]);
  for (const fault of ['role','bos','separator','truncate']) s.build(s.samples[0], {fault});
  assert.equal(JSON.stringify(s.samples[0]), before);
  assert.deepEqual(s.build(s.samples[0]).tokens.map(t => t.id), refIDs);
});
test('page controls, accessible labels and seven checkable exercises exist', () => {
  const html = fs.readFileSync(path.join(__dirname,'../sft-samples.html'),'utf8');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size, ids.length);
  const js = fs.readFileSync(path.join(__dirname,'../assets/sft-samples.js'),'utf8');
  for (const match of js.matchAll(/\$\('([^']+)'\)/g)) assert.ok(ids.includes(match[1]), 'Missing DOM ID: '+match[1]);
  assert.equal((html.match(/class="quiz (?:numeric|choice)-exercise"/g)||[]).length,7);
  for (const match of html.matchAll(/<label for="([^"]+)"/g)) assert.ok(ids.includes(match[1]));
  for (const expected of [32,82,11]) {
    assert.equal(checkNumber('',expected,0,0).correct,false);
    assert.equal(checkNumber('abc',expected,0,0).correct,false);
    assert.equal(checkNumber('Infinity',expected,0,0).correct,false);
    assert.equal(checkNumber(String(expected+1),expected,0,0).correct,false);
    assert.equal(checkNumber(String(expected),expected,0,0).correct,true);
  }
});
console.log('\n'+checks+' SFT sample checks passed.');
