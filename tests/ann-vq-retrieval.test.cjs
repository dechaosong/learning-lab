'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const htmlPath = path.join(ROOT, 'ann-vq-retrieval.html');
const jsPath = path.join(ROOT, 'assets/ann-vq-retrieval.js');
const html = fs.readFileSync(htmlPath, 'utf8');
const jsSrc = fs.readFileSync(jsPath, 'utf8');
const Lab = require(jsPath);
const Lesson = require(path.join(ROOT, 'assets/lesson.js'));

function near(actual, expected, tol = 1e-9) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tol, `${actual} != ${expected} (tol=${tol})`);
}

const ALLOWED_SVG_TAGS = new Set([
  'svg', 'g', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path',
  'text', 'tspan', 'defs', 'clipPath', 'marker', 'title', 'desc', 'linearGradient', 'stop'
]);

function validateSvgXml(svgStr, label) {
  assert.match(svgStr, /^<svg\b[^>]*viewBox="0 0 780 \d+"/, `${label}: missing valid 780 viewBox`);
  assert.match(svgStr, /<\/svg>$/, `${label}: missing closing </svg>`);
  assert.doesNotMatch(svgStr, /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/, `${label}: unescaped & in SVG XML`);
  assert.doesNotMatch(svgStr, /<(?:strong|b|em|i|code|span|br|div|p|ul|li|table)\b/i, `${label}: forbidden HTML tag inside <svg>`);

  const stack = [];
  const tagRe = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g;
  let pos = 0;
  for (const m of svgStr.matchAll(tagRe)) {
    const between = svgStr.slice(pos, m.index);
    assert.ok(!between.includes('<') && !between.includes('>'), `${label}: malformed text/tag near "${between.slice(0, 40)}"`);
    pos = m.index + m[0].length;
    const isClose = m[1] === '/';
    const name = m[2];
    const isSelf = m[4] === '/';
    assert.ok(ALLOWED_SVG_TAGS.has(name), `${label}: unexpected non-SVG tag <${name}>`);
    if (isSelf) continue;
    if (isClose) {
      assert.ok(stack.length > 0, `${label}: unexpected closing </${name}>`);
      const top = stack.pop();
      assert.equal(top, name, `${label}: mismatched </${name}> for <${top}>`);
    } else {
      stack.push(name);
    }
  }
  assert.equal(pos, svgStr.length, `${label}: trailing malformed markup in SVG`);
  assert.deepEqual(stack, [], `${label}: unclosed SVG tags: ${stack.join(', ')}`);
}

test('pure math: exact scan ground truth, bucket distances, and VQ two-stage cutoff counterexample', () => {
  assert.equal(Lab.BOOKS.length, 8);
  assert.equal(Lab.INITIAL_CENTROIDS.length, 3);

  const exact = Lab.runExactScan(2);
  assert.deepEqual(exact.topK.map(x => x.id), ['A2', 'B1']);
  near(exact.topK[0].exactScore, 1.0, 1e-12);
  near(exact.topK[1].exactScore, 0.988, 1e-12);
  assert.equal(exact.evalCount, 8);

  // Verify every book is strictly nearest to its initial bucket centroid
  const routing = Lab.assignBuckets(Lab.BOOKS, Lab.INITIAL_CENTROIDS, 0);
  for (const b of Lab.BOOKS) {
    assert.equal(routing.assignments[b.id], b.initialBucket, `${b.id} bucket mismatch`);
  }
  near(routing.distances.A2.A, 0.1325, 1e-12);
  near(routing.distances.A2.B, 0.2925, 1e-12);

  // VQ coarse ranking with bias ON: B1(0.96) > A1(0.93) > A4(0.92) > B2(0.91) > A3(0.89) > A2(0.87)
  const vqC4 = Lab.runVqServing({ coarseBudget: 4, useBias: true, k: 2 });
  assert.deepEqual(vqC4.coarseAll.map(x => x.id), ['B1', 'A1', 'A4', 'B2', 'A3', 'A2', 'C1', 'C2']);
  near(vqC4.coarseAll[0].coarseScore, 0.96, 1e-12);
  near(vqC4.coarseAll[5].coarseScore, 0.87, 1e-12);
  assert.equal(vqC4.a2CoarseRank, 6);
  assert.equal(vqC4.a2SurvivedCoarse, false);
  assert.deepEqual(vqC4.finalTopK.map(x => x.id), ['B1', 'A1']);
  near(vqC4.recall.recall, 0.5, 1e-12);

  // Raising coarse budget to C = 6 recovers A2 and hits 100% Recall@2
  const vqC6 = Lab.runVqServing({ coarseBudget: 6, useBias: true, k: 2 });
  assert.equal(vqC6.a2SurvivedCoarse, true);
  assert.deepEqual(vqC6.finalTopK.map(x => x.id), ['A2', 'B1']);
  near(vqC6.recall.recall, 1.0, 1e-12);

  // Keeping C = 4 while disabling bias recovers A2 but loses B1 (still 50% Recall@2)
  const vqNoBias = Lab.runVqServing({ coarseBudget: 4, useBias: false, k: 2 });
  assert.equal(vqNoBias.a2SurvivedCoarse, true);
  assert.deepEqual(vqNoBias.finalTopK.map(x => x.id), ['A2', 'A1']);
  near(vqNoBias.recall.recall, 0.5, 1e-12);
});

test('pure math: VQ training cleanly separates item gradient, EMA centroid update, and load balancing', () => {
  const ema = Lab.emaCentroidUpdate([0.95, 0.15], [0.90, 0.25], 0.80);
  near(ema[0], 0.94, 1e-12);
  near(ema[1], 0.17, 1e-12);

  const step = Lab.runVqTrainingStep({ clickedId: 'A2', lr: 0.10, emaBeta: 0.80, loadBalanceLambda: 0.80 });
  assert.ok(step.residual < 0, 'positive click residual must be negative');
  assert.ok(step.updatedVec[0] > step.oldVec[0] && step.updatedVec[1] > step.oldVec[1], 'item vector moves toward positive reader');
  assert.ok(step.updatedBias > step.oldBias, 'static bias increases on positive click');
  assert.ok(step.newCentroidVec[1] > step.oldCentroidVec[1], 'EMA moves centroid A smoothly toward bucket mean');
  assert.deepEqual(step.rawCounts, { A: 4, B: 2, C: 2 });
  assert.deepEqual(step.balancedCounts, { A: 3, B: 3, C: 2 });
  assert.equal(step.movedBooks.length, 1);
  assert.equal(step.movedBooks[0].id, 'A2');
});

test('pure math: HNSW multi-layer search demonstrates local optimum trap at efSearch<=2 and full recovery at efSearch>=3', () => {
  const ef1 = Lab.runHnswSearch({ efSearch: 1, k: 2 });
  assert.equal(ef1.layer0EntryId, 'A1');
  assert.deepEqual(ef1.returned.map(x => x.id), ['A1']);
  near(ef1.recall.recall, 0.0, 1e-12);

  const ef2 = Lab.runHnswSearch({ efSearch: 2, k: 2 });
  assert.deepEqual(ef2.returned.map(x => x.id), ['A1', 'A4']);
  near(ef2.recall.recall, 0.0, 1e-12);

  const ef3 = Lab.runHnswSearch({ efSearch: 3, k: 2 });
  assert.deepEqual(ef3.returned.map(x => x.id), ['A2', 'B1']);
  near(ef3.recall.recall, 1.0, 1e-12);

  const ef6 = Lab.runHnswSearch({ efSearch: 6, k: 2 });
  assert.deepEqual(ef6.returned.map(x => x.id), ['A2', 'B1']);
  near(ef6.recall.recall, 1.0, 1e-12);
  assert.deepEqual([ef2, ef3, ef6].map(r => [r.steps.at(-1).admissions, r.evalCalls, r.steps.length]),
    [[1, 5, 7], [4, 8, 10], [5, 8, 11]]);
  assert.ok(ef6.evalCalls >= ef3.evalCalls && ef3.evalCalls > ef1.evalCalls, 'higher efSearch visits more nodes');
});

test('edge-case validation rejects invalid inputs cleanly', () => {
  assert.throws(() => Lab.dot([1, 2], [1]), /等长/);
  assert.throws(() => Lab.sqDist([], []), /等长/);
  assert.throws(() => Lab.runExactScan(0), /K 必须/);
  assert.throws(() => Lab.runHnswSearch({ efSearch: 0 }), /efSearch/);
  assert.throws(() => Lab.runHnswSearch({ efSearch: 99 }), /efSearch/);
  assert.throws(() => Lab.runVqServing({ coarseBudget: 0 }), /粗选预算/);
  assert.throws(() => Lab.assignBuckets(Lab.BOOKS, Lab.INITIAL_CENTROIDS, -0.5), /负载均衡/);
  assert.throws(() => Lab.runVqTrainingStep({ clickedId: 'NOPE' }), /未知物品/);
  assert.throws(() => Lab.runVqTrainingStep({ emaBeta: 1.0 }), /EMA/);
  assert.throws(() => Lab.emaCentroidUpdate([1, 2], [1], 0.8), /维度/);
});

test('static hygiene: zero fetch, Math.random, setTimeout, or setInterval in chapter JS', () => {
  assert.doesNotMatch(jsSrc, /\bfetch\s*\(/);
  assert.doesNotMatch(jsSrc, /\bMath\.random\b/);
  assert.doesNotMatch(jsSrc, /\bsetTimeout\b|\bsetInterval\b/);
  assert.match(jsSrc, /AnnVqRetrievalLab/);
  assert.match(jsSrc, /attachPlayer/);
});

test('HTML structure, zero redundant hero prereq text, unique IDs, arXiv links, SVGs, and 6 exercises pass checks', () => {
  assert.match(html, /<body data-chapter="C\.13">/);
  assert.match(html, /<aside class="lesson-nav" id="lessonNav"/);
  assert.match(html, /<main class="lesson-main" id="main-content">/);
  assert.match(html, /<nav class="chapter-pagination" id="chapterPagination"/);
  assert.match(html, /<link rel="stylesheet" href="assets\/lesson\.css">/);
  assert.match(html, /<script src="assets\/curriculum\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);
  assert.match(html, /<script src="assets\/lesson\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);
  assert.match(html, /<script src="assets\/ann-vq-retrieval\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);

  // Must NOT contain redundant plain-text 先修建议 inside .lesson-hero
  const heroMatch = /<header class="lesson-hero">([\s\S]*?)<\/header>/.exec(html);
  assert.ok(heroMatch, 'missing .lesson-hero');
  assert.doesNotMatch(heroMatch[1], /先修建议/, 'do not put redundant plain-text 先修建议 inside .lesson-hero');

  // Verified arXiv links
  for (const id of ['1603.09320', '1711.00937', '1702.08734']) {
    assert.ok(html.includes('https://arxiv.org/abs/' + id), 'missing arXiv link ' + id);
  }

  // Unique IDs and references
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'duplicate IDs found in HTML');
  for (const m of html.matchAll(/<label\b[^>]*\bfor="([^"]+)"/g)) {
    assert.ok(ids.includes(m[1]), 'label for missing id: ' + m[1]);
  }
  for (const m of jsSrc.matchAll(/\$\('([^']+)'\)/g)) {
    assert.ok(ids.includes(m[1]), 'JS references missing id: ' + m[1]);
  }

  for (const tag of ['section', 'form', 'details']) {
    const opens = (html.match(new RegExp(`<${tag}\\b`, 'g')) || []).length;
    const closes = (html.match(new RegExp(`</${tag}>`, 'g')) || []).length;
    assert.equal(opens, closes, `unbalanced <${tag}> tags: ${opens} vs ${closes}`);
  }

  assert.doesNotMatch(html, /\$[^$\n]+\$/, 'HTML must not contain raw LaTeX $...$');
  const svgs = [...html.matchAll(/<svg\b[\s\S]*?<\/svg>/g)].map(m => m[0]);
  assert.ok(svgs.length >= 2, 'expected at least 2 inline SVGs');
  svgs.forEach((svg, idx) => validateSvgXml(svg, `C.13 static SVG #${idx + 1}`));

  const forms = [...html.matchAll(/<form class="quiz (numeric|choice)-exercise" id="([^"]+)" data-answer="([^"]+)"[^>]*>([\s\S]*?)<\/form>/g)];
  assert.equal(forms.length, 6);
  assert.equal(forms.filter(f => f[1] === 'numeric').length, 4);
  assert.equal(forms.filter(f => f[1] === 'choice').length, 2);

  for (const f of forms) {
    assert.match(f[0], /data-explanation="/);
    assert.match(f[4], /<details>/);
    assert.match(f[4], /class="feedback"/);
    if (f[1] === 'numeric') {
      const tolMatch = /data-tolerance="([^"]+)"/.exec(f[0]);
      assert.ok(tolMatch, 'numeric exercise missing data-tolerance: ' + f[2]);
      const tol = Number(tolMatch[1]);
      assert.equal(Lesson.checkNumber(f[3], Number(f[3]), tol, 0).correct, true);
      for (const bad of ['', 'NaN', 'Infinity', '99999']) {
        assert.equal(Lesson.checkNumber(bad, Number(f[3]), tol, 0).correct, false);
      }
    } else {
      assert.ok(f[4].includes(`value="${f[3]}"`), 'choice exercise missing radio value ' + f[3]);
    }
  }
});

test('UI mount, dynamic SVGs across all 3 modes, detective replay, and attachPlayer stepping work cleanly', () => {
  const elements = new Map();
  class MockEl {
    constructor(tag = 'div') {
      this.tag = tag;
      this.children = [];
      this.listeners = {};
      this.value = '';
      this.checked = false;
      this.disabled = false;
      this.textContent = '';
      this.innerHTML = '';
      this.dataset = {};
      this.className = '';
      this.classList = { add() {}, remove() {}, toggle() {} };
    }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = [...nodes]; }
    setAttribute() {}
    addEventListener(ev, fn) { (this.listeners[ev] || (this.listeners[ev] = [])).push(fn); }
    fire(ev) { (this.listeners[ev] || []).forEach(fn => fn({ target: this })); }
  }

  for (const m of html.matchAll(/<([a-z][a-z0-9]*)\b[^>]*\bid="([^"]+)"[^>]*>/gi)) {
    const el = new MockEl(m[1]);
    const val = /\bvalue="([^"]*)"/.exec(m[0]);
    if (val) el.value = val[1];
    if (/\bchecked\b/.test(m[0])) el.checked = true;
    elements.set(m[2], el);
  }

  let playerConfig = null;
  const ctx = {
    document: {
      getElementById: id => elements.get(id) || null,
      createElement: tag => new MockEl(tag)
    },
    Lesson: {
      attachPlayer(opts) {
        playerConfig = opts;
        return { sync() {}, play() {}, stop() {} };
      }
    },
    console
  };
  ctx.globalThis = ctx;

  vm.runInNewContext(jsSrc, ctx);

  assert.ok(playerConfig, 'attachPlayer must be invoked');
  // Initial exact mode SVG
  validateSvgXml(elements.get('c13LiveSvg').innerHTML, 'C.13 dynamic SVG (exact mode)');
  assert.match(elements.get('c13StatTop2').textContent, /A2/);

  // Step through HNSW mode via attachPlayer
  playerConfig.reset();
  const totalHnsw = playerConfig.total();
  assert.ok(totalHnsw >= 4, 'HNSW should have multi-step trace');
  for (let i = 0; i < totalHnsw; i++) {
    playerConfig.step();
    validateSvgXml(elements.get('c13LiveSvg').innerHTML, `C.13 dynamic SVG (HNSW step ${i + 1})`);
  }

  elements.get('c13Joined').value = '1';
  elements.get('c13Scored').value = '5';
  elements.get('c13Hits').value = '';
  elements.get('c13CheckCounts').fire('click');
  assert.match(elements.get('c13CountResult').textContent, /再核对命中数/);
  elements.get('c13Hits').value = '0';
  elements.get('c13CheckCounts').fire('click');
  assert.match(elements.get('c13CountResult').textContent, /宽度 2，三项都正确/);

  // Raise efSearch to 3 and check Recall@2 jumps to 100%
  elements.get('c13EfSearch').value = '3';
  elements.get('c13EfSearch').fire('input');
  assert.match(elements.get('c13StatRecall').textContent, /^100% \(2\/2\)/);
  validateSvgXml(elements.get('c13LiveSvg').innerHTML, 'C.13 dynamic SVG (HNSW efSearch=3)');

  // Switch to VQ mode via mode pill button #2 (index 2) and test all 5 VQ stages
  elements.get('c13ModePills').children[2].fire('click');
  assert.match(elements.get('c13StatRecall').textContent, /^50% \(1\/2\)/);
  assert.match(elements.get('c13StatA2').textContent, /截断/);
  playerConfig.reset();
  for (let i = 0; i < 5; i++) {
    playerConfig.step();
    validateSvgXml(elements.get('c13LiveSvg').innerHTML, `C.13 dynamic SVG (VQ stage ${i + 1})`);
  }

  // Detective hypothesis selection + evidence reveal + single-variable replay fix
  const hypButtons = elements.get('c13Hypotheses').children;
  assert.equal(hypButtons.length, 4);
  const next = elements.get('c13NextEvidence');
  assert.equal(next.disabled, true);
  for (let i = 0; i < 3; i++) next.fire('click');
  hypButtons[0].fire('click');
  assert.match(next.textContent, /1\/3/);
  hypButtons[2].fire('click'); // correct hypothesis
  assert.equal(elements.get('c13DetectiveVerdict').dataset.state, 'pass');
  elements.get('c13NextEvidence').fire('click');
  elements.get('c13NextEvidence').fire('click');
  assert.equal(elements.get('c13NextEvidence').disabled, true);

  elements.get('c13ReplayFix').fire('click');
  assert.equal(elements.get('c13CoarseC').value, '6');
  assert.match(elements.get('c13StatRecall').textContent, /^100% \(2\/2\)/);
  assert.match(elements.get('c13ReplayResult').textContent, /50% → 100%/);
});
