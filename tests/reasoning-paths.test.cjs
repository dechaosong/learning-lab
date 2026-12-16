const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../assets/reasoning-paths-core.js');

test('induction matches a stored previous token and reads the following token', () => {
  const a = R.induction('A');
  assert.deepEqual(a.tokens, ['A', 'B', 'C', 'D', 'A']);
  assert.deepEqual(a.matches, [1]);
  assert.equal(a.previous[1], 'A');
  assert.equal(a.output, 'B');
  assert.deepEqual(R.induction('C').matches, [3]);
  assert.equal(R.induction('C').output, 'D');
});

test('breaking the earlier match removes the induction path without inventing an answer', () => {
  for (const query of ['A', 'C']) {
    const broken = R.induction(query, true);
    assert.deepEqual(broken.matches, []);
    assert.equal(broken.output, null);
    assert.equal(broken.tokens[4], query);
  }
  assert.equal(R.induction('Z').output, null);
});

test('fixed fixtures retain correct and incorrect majorities with equal oracle coverage', () => {
  const diverse = R.run('wide', 'diverse'), correlated = R.run('wide', 'correlated');
  assert.deepEqual(diverse.candidates.map(c => c.answer), [16, 15, 15, 15, 16, 12]);
  assert.deepEqual(correlated.candidates.map(c => c.answer), [16, 16, 15, 16, 15, 16]);
  assert.equal(diverse.selected, 15);
  assert.equal(correlated.selected, 16);
  assert.deepEqual(R.judge(diverse.candidates, diverse.selected, 15), { oracleHit: true, selectedCorrect: true });
  assert.deepEqual(R.judge(correlated.candidates, correlated.selected, 15), { oracleHit: true, selectedCorrect: false });
});

test('best-of-N can lose despite a correct candidate, and scores are actually consumed', () => {
  const bad = R.run('scored', 'diverse', 'misled'), useful = R.run('scored', 'diverse', 'useful');
  assert.equal(bad.candidates.length, 4);
  assert.equal(bad.selected, 16);
  assert.equal(useful.selected, 15);
  assert.equal(R.judge(bad.candidates, bad.selected, 15).oracleHit, true);
  assert.equal(bad.events.filter(e => e.kind === 'score').length, 4);
});

test('selection has stable first-appearance ties and no access to truth annotations', () => {
  const candidates = [{ answer: 16, score: 0.9, truth: false }, { answer: 15, score: 0.9, truth: true }];
  assert.equal(R.select(candidates, 'vote'), 16);
  assert.equal(R.select(candidates, 'score'), 16);
  const relabeled = candidates.map(c => ({ ...c, truth: !c.truth }));
  assert.equal(R.select(relabeled, 'vote'), 16);
  assert.equal(R.select(relabeled, 'score'), 16);
  assert.equal(R.select([], 'vote'), null);
});

test('revision can fix, preserve, or introduce errors; only final answers enter selection', () => {
  const revised = R.run('revised', 'diverse');
  assert.deepEqual(revised.candidates.map(c => c.answer), [15, 16, 15]);
  assert.equal(R.paths.b.answer, 15);
  assert.equal(R.paths.b.revision.answer, 16);
  assert.equal(R.run('revised', 'correlated').selected, 16);
  assert.equal(R.run('revisedScored', 'diverse', 'misled').selected, 16);
});

test('every plan pays all generation, revision, and scoring events within one fixed budget', () => {
  const costs = { wide: 12, scored: 12, revised: 12, revisedScored: 10 };
  const snapshot = JSON.stringify([R.paths, R.fixtures, R.plans]);
  for (const plan of Object.keys(R.plans)) for (const fixture of Object.keys(R.fixtures)) for (const scorer of ['misled', 'useful']) {
    const r = R.run(plan, fixture, scorer);
    assert.equal(r.budget, 12);
    assert.equal(r.cost, costs[plan]);
    assert.equal(r.events.reduce((sum, event) => sum + event.cost, 0), r.cost);
    assert.ok(r.cost <= r.budget);
    assert.equal(r.events.filter(e => e.kind === 'generate').length, r.plan.count);
    assert.equal(r.events.filter(e => e.kind === 'revise').length, r.plan.revise ? r.plan.count : 0);
    assert.equal(r.events.filter(e => e.kind === 'score').length, r.plan.selector === 'score' ? r.plan.count : 0);
    assert.deepEqual(r.candidates.map(c => c.id), r.order.slice(0, r.plan.count));
  }
  assert.equal(JSON.stringify([R.paths, R.fixtures, R.plans]), snapshot);
});

test('UI separates induction paths and labels Best-of-N without vote-grouping copy', () => {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  const ui = fs.readFileSync(path.join(__dirname, '../assets/reasoning-paths-ui.js'), 'utf8');
  const ids = ['rp-query', 'rp-break', 'rp-induction-graph', 'rp-induction-result', 'rp-plan', 'rp-fixture', 'rp-scorer', 'rp-tree', 'rp-next', 'rp-all', 'rp-reset', 'rp-progress', 'rp-result', 'rp-fixture-details'];
  const nodes = Object.fromEntries(ids.map(id => {
    const el = new EventTarget();
    Object.assign(el, { id, value: '', checked: false, disabled: false, innerHTML: '', textContent: '' });
    return [id, el];
  }));
  nodes['rp-query'].value = 'A';
  nodes['rp-plan'].value = 'scored';
  nodes['rp-fixture'].value = 'diverse';
  nodes['rp-scorer'].value = 'misled';
  const ctx = {
    ReasoningPaths: R,
    Lesson: { escape: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') },
    document: { getElementById: id => nodes[id] || null },
  };
  ctx.globalThis = ctx;
  vm.runInNewContext(ui, ctx);
  assert.match(nodes['rp-induction-graph'].innerHTML, /rp-arrow-green/);
  assert.match(nodes['rp-induction-graph'].innerHTML, /H247V135/);
  assert.match(nodes['rp-induction-graph'].innerHTML, /M203 100V253H570/);
  nodes['rp-all'].dispatchEvent(new Event('click'));
  assert.match(nodes['rp-tree'].innerHTML, /按单条评分取最高分，不按答案合并/);
  assert.doesNotMatch(nodes['rp-tree'].innerHTML, /按答案归组/);
});
