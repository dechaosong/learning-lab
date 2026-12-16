'use strict';
const assert = require('node:assert/strict');
const T = require('../assets/tokenizer.js');
let checks = 0;
function test(name, fn) { fn(); checks++; console.log('✓ ' + name); }

test('independent hand example: pair counts and two merge rounds', () => {
  const base = T.buildModel('abab abab');
  assert.deepEqual(base.tokens, [4, 5, 4, 5, 6, 4, 5, 4, 5]);
  assert.deepEqual(T.pairStats(base.tokens).map(p => [p.left, p.right, p.count]), [[4, 5, 4], [5, 4, 2], [5, 6, 1], [6, 4, 1]]);
  const one = T.mergeStep(base);
  assert.deepEqual(one.tokens, [7, 7, 6, 7, 7]);
  assert.equal(one.merges[0].replacements, 4);
  const two = T.mergeStep(one);
  assert.deepEqual(two.tokens, [8, 6, 8]);
  assert.equal(two.vocab[8].text, 'abab');
  assert.deepEqual(T.encode(two, 'abab abab'), [8, 6, 8]);
  assert.deepEqual(base.tokens, [4, 5, 4, 5, 6, 4, 5, 4, 5], 'prior state remains unchanged');
});

test('overlapping pairs count positions but replacement is non-overlapping', () => {
  const base = T.buildModel('aaaaa');
  assert.equal(T.pairStats(base.tokens)[0].count, 4);
  const one = T.mergeStep(base);
  assert.equal(one.merges[0].replacements, 2);
  assert.deepEqual(one.tokens, [5, 5, 4]);
  assert.equal(T.decode(one, one.tokens), 'aaaaa');
  assert.deepEqual(T.replacePair([1, 1, 1, 1], 1, 1, 2), { tokens: [2, 2], replacements: 2 });
});

test('tie-break uses numeric left ID then numeric right ID', () => {
  assert.deepEqual(T.pairStats([10, 2, 10, 3]).map(p => [p.left, p.right]), [[2, 10], [10, 2], [10, 3]]);
  const base = T.buildModel('baba');
  assert.equal(base.vocab[4].text, 'b');
  assert.equal(T.mergeStep(base).vocab[6].text, 'ba');
});

test('explicit manual branch is marked and encoding uses learned ranks', () => {
  const base = T.buildModel('abab abab');
  const branch = T.mergeStep(base, '5,4');
  assert.equal(branch.merges[0].canonical, false);
  assert.equal(branch.vocab[7].text, 'ba');
  assert.deepEqual(T.encode(branch, base.corpus), branch.tokens);
  assert.throws(() => T.mergeStep(base, '98,99'), /已不相邻/);
});

test('Unicode metrics: emoji, combining marks, ZWJ and whitespace', () => {
  assert.deepEqual(T.textMetrics('你好 🙂'), { codePoints: 4, utf8: 11, utf16: 5 });
  assert.deepEqual(T.textMetrics('👩‍💻'), { codePoints: 3, utf8: 11, utf16: 5 });
  assert.equal(T.textMetrics('e\u0301').codePoints, 2);
  const text = '你好🙂\n a\t b\r\n👩‍💻 e\u0301';
  let model = T.buildModel(text);
  for (let i = 0; i < 12; i++) {
    assert.equal(T.decode(model, T.encode(model, text)), text);
    model = T.mergeStep(model);
  }
  assert.equal(T.decode(model, T.encode(model, text)), text);
});

test('unknown characters and malformed Unicode fail loudly, including normalization differences', () => {
  const model = T.buildModel('abé');
  assert.throws(() => T.encode(model, 'abc'), /"c"/);
  assert.throws(() => T.encode(model, 'a🙂'), /🙂/);
  assert.throws(() => T.encode(model, 'e\u0301'), /未覆盖/);
  assert.throws(() => T.buildModel('\ud800'), /未配对/);
  assert.throws(() => T.encode(model, '\udc00'), /未配对/);
  assert.throws(() => T.textMetrics('\ud800'), /未配对/);
  assert.equal(T.decode(model, T.encode(model, 'é')), 'é');
});

test('special tokens require explicit injection; literal spelling remains ordinary text', () => {
  const model = T.buildModel('<BOS>ab');
  const plain = T.encode(model, '<BOS>');
  assert.equal(plain.includes(1), false);
  assert.equal(T.decode(model, plain), '<BOS>');
  const ids = T.encode(model, 'ab', true);
  assert.equal(ids[0], 1);
  assert.equal(ids.at(-1), 2);
  assert.equal(T.decode(model, ids), 'ab');
  assert.equal(T.decode(model, ids, false), '<BOS>ab<EOS>');
  assert.equal(T.decode(model, [0, 3], false), '<PAD><UNK>');
  assert.equal(T.decode(model, [0, 3]), '');
});

test('invalid IDs are rejected instead of silently dropping content', () => {
  const model = T.buildModel('ab');
  [-1, 6, 1.5, NaN, Infinity, '4'].forEach(id => assert.throws(() => T.decode(model, [id]), /无效词表/));
  assert.deepEqual(T.parseIds(' 4, 5，4\n5 '), [4, 5, 4, 5]);
  assert.deepEqual(T.parseIds('  '), []);
  ['4 nope', '-1', '1.2', 'Infinity', '1e2', '9007199254740992'].forEach(value => assert.throws(() => T.parseIds(value)));
});

test('empty and singleton corpus reach a stable stopping point', () => {
  const empty = T.buildModel('');
  assert.deepEqual(T.encode(empty, ''), []);
  assert.equal(T.decode(empty, []), '');
  assert.equal(T.mergeStep(empty), empty);
  assert.throws(() => T.encode(empty, 'a'), /未覆盖/);
  const single = T.buildModel('🙂');
  assert.equal(T.mergeStep(single), single);
  assert.deepEqual(T.encode(single, '🙂🙂'), [4, 4]);
});

test('truncation counts control tokens and can remove EOS', () => {
  const model = T.buildModel('ab');
  const ids = T.encode(model, 'ab', true);
  const result = T.truncate(ids, 3);
  assert.deepEqual(result, { kept: [1, 4, 5], dropped: [2] });
  assert.equal(T.decode(model, result.kept), 'ab');
  assert.deepEqual(T.truncate(ids, 0).kept, []);
  assert.deepEqual(T.truncate(ids, 100).dropped, []);
  [-1, 1.5, NaN].forEach(n => assert.throws(() => T.truncate(ids, n)));
});

test('word table mismatch changes content even though every ID is in range', () => {
  const model = T.buildModel('ab');
  const ids = T.encode(model, 'abba');
  assert.deepEqual(ids, [4, 5, 5, 4]);
  assert.equal(T.decode(model, ids), 'abba');
  assert.equal(T.decode(T.mismatchedModel(model), ids), 'baab');
});

test('vocabulary IDs, merge expansion and roundtrips remain consistent across all presets', () => {
  for (const corpus of Object.values(T.PRESETS)) {
    let model = T.buildModel(corpus);
    for (let i = 0; i < 40; i++) {
      assert.deepEqual(model.vocab.map(v => v.id), Array.from({ length: model.vocab.length }, (_, j) => j));
      model.merges.forEach(rule => {
        assert.equal(model.vocab[rule.id].text, model.vocab[rule.left].text + model.vocab[rule.right].text);
        assert.ok(rule.left < rule.id && rule.right < rule.id);
      });
      assert.deepEqual(T.encode(model, corpus), model.tokens);
      assert.equal(T.decode(model, model.tokens), corpus);
      for (const character of Array.from(corpus)) assert.equal(T.decode(model, T.encode(model, character)), character);
      model = T.mergeStep(model);
    }
  }
});

console.log('\n' + checks + ' tokenizer checks passed.');
