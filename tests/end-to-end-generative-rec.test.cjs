'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const htmlPath = path.join(ROOT, 'end-to-end-generative-rec.html');
const jsPath = path.join(ROOT, 'assets/end-to-end-generative-rec.js');
const html = fs.readFileSync(htmlPath, 'utf8');
const jsSrc = fs.readFileSync(jsPath, 'utf8');
const Lab = require(jsPath);
const Lesson = require(path.join(ROOT, 'assets/lesson.js'));

function near(actual, expected, tol = 1e-9) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tol, `${actual} != ${expected} (tol=${tol})`);
}

function validateSvgXml(svgStr, label) {
  assert.match(svgStr, /^<svg\b[^>]*viewBox="0 0 780 \d+"/, `${label}: missing valid 780 viewBox`);
  assert.match(svgStr, /<\/svg>$/, `${label}: missing closing </svg>`);
  assert.doesNotMatch(svgStr, /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/, `${label}: unescaped & in SVG XML`);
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

test('pure math: funnel irreversibly drops high-value gems while OneRec and OneRec-V2 recover them', () => {
  assert.equal(Lab.CATALOG.length, 10);
  assert.deepEqual(Lab.RELEVANT_IDS, ['V03', 'V04', 'V07', 'V09']);

  const funnel = Lab.runFunnel();
  assert.equal(funnel.retrievalPass.length, 6);
  assert.equal(funnel.prerankPass.length, 5);
  assert.equal(funnel.finalTop4.length, 4);
  assert.equal(funnel.statusById.V03, '召回淘汰');
  assert.equal(funnel.statusById.V09, '召回淘汰');
  assert.equal(funnel.statusById.V07, '粗排淘汰');
  assert.deepEqual(funnel.finalTop4.map(x => x.id), ['V04', 'V05', 'V01', 'V02']);
  near(funnel.finalMetrics.recallAtK, 0.25, 1e-12);

  const v1 = Lab.runOneRecV1();
  assert.deepEqual(v1.top4.map(x => x.id), ['V03', 'V07', 'V04', 'V08']);
  near(v1.metrics.recallAtK, 0.75, 1e-12);
  assert.ok(v1.metrics.ndcgAtK > funnel.finalMetrics.ndcgAtK);
  assert.ok(v1.metrics.totalDurationReward > funnel.finalMetrics.totalDurationReward);

  const v2 = Lab.runOneRecV2({ lambdaDur: 0.5 });
  assert.deepEqual(v2.top4.map(x => x.id), ['V03', 'V07', 'V04', 'V09']);
  near(v2.metrics.recallAtK, 1.0, 1e-12);
  near(v2.metrics.ndcgAtK, 1.0, 1e-12);
  near(v2.metrics.totalDurationReward, 0.94 + 0.90 + 0.78 + 0.84, 1e-12);

  // Turning off duration reward reverts V2 ordering back to V1
  const v2Zero = Lab.runOneRecV2({ lambdaDur: 0 });
  assert.deepEqual(v2Zero.top4.map(x => x.id), v1.top4.map(x => x.id));
});

test('pure math: Encoder vs Lazy Decoder compute ledger and Adaptive Ratio Clipping match exact formulas', () => {
  const ledger = Lab.computeComputeLedger({ contextTokens: 960, genTokens: 64 });
  near(ledger.v1EncShare, 960 / 1024, 1e-12);
  near(ledger.v1EncShare * 100, 93.75, 1e-12);
  near(ledger.v1EncUnits, 960 * 12, 1e-12);
  near(ledger.v1DecUnits, 64 * 12, 1e-12);
  near(ledger.v2Total, 960 * 0.08 + 64 * 12, 1e-12);
  assert.ok(ledger.computeReductionRatio > 0.93 && ledger.computeReductionRatio < 0.94);

  const clip = Lab.computeAdaptiveClip({ ratio: 1.45, advantage: 0.90, baseEps: 0.20, adaptStrength: 1.0 });
  near(clip.upperBound, 1.15, 1e-12);
  near(clip.lowerBound, 0.87, 1e-12);
  near(clip.clippedRatio, 1.15, 1e-12);
  near(clip.surrogateObj, 1.15 * 0.90, 1e-12);
  assert.equal(clip.wasClipped, true);

  const noClip = Lab.computeAdaptiveClip({ ratio: 1.05, advantage: 0.50, baseEps: 0.20, adaptStrength: 0.5 });
  assert.equal(noClip.wasClipped, false);
  near(noClip.surrogateObj, 1.05 * 0.50, 1e-12);
});

test('edge-case validation rejects invalid inputs cleanly', () => {
  assert.throws(() => Lab.computeMetrics([]), /不能为空/);
  assert.throws(() => Lab.runOneRecV2({ lambdaDur: -0.1 }), /时长奖励权重/);
  assert.throws(() => Lab.runOneRecV2({ lambdaDur: 2.0 }), /时长奖励权重/);
  assert.throws(() => Lab.computeComputeLedger({ contextTokens: 16 }), /上下文长度/);
  assert.throws(() => Lab.computeComputeLedger({ genTokens: 2 }), /生成目标/);
  assert.throws(() => Lab.computeAdaptiveClip({ ratio: 0 }), /策略比率/);
  assert.throws(() => Lab.computeAdaptiveClip({ baseEps: 0.95 }), /基础裁剪幅度/);
  assert.throws(() => Lab.computeAdaptiveClip({ adaptStrength: 1.5 }), /自适应收紧/);
});

test('static hygiene: zero fetch, Math.random, setTimeout, or setInterval in chapter JS', () => {
  assert.doesNotMatch(jsSrc, /\bfetch\s*\(/);
  assert.doesNotMatch(jsSrc, /\bMath\.random\b/);
  assert.doesNotMatch(jsSrc, /\bsetTimeout\b|\bsetInterval\b/);
  assert.match(jsSrc, /EndToEndGenRecLab/);
  assert.match(jsSrc, /attachPlayer/);
});

test('HTML structure, unique IDs, verified arXiv links, cross-chapter F links, SVGs, and 7 exercises pass checks', () => {
  assert.match(html, /<body data-chapter="F\.11">/);
  assert.match(html, /<aside class="lesson-nav" id="lessonNav"/);
  assert.match(html, /<main class="lesson-main" id="main-content">/);
  assert.match(html, /<nav class="chapter-pagination" id="chapterPagination"/);
  assert.match(html, /<link rel="stylesheet" href="assets\/lesson\.css">/);
  assert.match(html, /<script src="assets\/curriculum\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);
  assert.match(html, /<script src="assets\/lesson\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);
  assert.match(html, /<script src="assets\/end-to-end-generative-rec\.js"><\/script>/);

  // Verified arXiv links
  for (const id of ['2502.18965', '2508.20900', '2510.24431']) {
    assert.ok(html.includes('https://arxiv.org/abs/' + id), 'missing arXiv link ' + id);
  }
  // Cross-links back to F.03 / F.06 / F.07 / F.08
  for (const href of ['semantic-behavior.html', 'semantic-id-quantization.html', 'valid-item-generation.html', 'recommendation-training.html']) {
    assert.ok(html.includes(href), 'missing cross-link ' + href);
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
  svgs.forEach((svg, idx) => validateSvgXml(svg, `F.11 static SVG #${idx + 1}`));

  const forms = [...html.matchAll(/<form class="quiz (numeric|choice)-exercise" id="([^"]+)" data-answer="([^"]+)"[^>]*>([\s\S]*?)<\/form>/g)];
  assert.equal(forms.length, 7);
  assert.equal(forms.filter(f => f[1] === 'numeric').length, 5);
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

test('UI mount, slider updates, dynamic compute SVG XML, and attachPlayer animation work cleanly', () => {
  const elements = new Map();
  class MockEl {
    constructor(tag = 'div') {
      this.tag = tag;
      this.children = [];
      this.listeners = {};
      this.value = '';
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
  assert.equal(playerConfig.total(), 4);
  validateSvgXml(elements.get('e2eComputeChart').innerHTML, 'F.11 dynamic compute chart SVG');

  playerConfig.reset();
  const recalls = [];
  for (let i = 0; i < 4; i++) {
    playerConfig.step();
    recalls.push(elements.get('e2eRecall').textContent);
    assert.equal(elements.get('e2ePoolStat').hidden,i!==0);
    if(i===0) assert.equal(elements.get('e2ePoolRecall').textContent,'50% (2/4)');
  }
  assert.equal(recalls[0],'25% (1/4)');
  assert.match(recalls[1], /^25% \(1\/4\)/);
  assert.match(recalls[2], /^75% \(3\/4\)/);
  assert.match(recalls[3], /^100% \(4\/4\)/);

  // Drop lambdaDur to 0 at OneRec-V2 stage and verify Recall@4 drops back to 75%
  elements.get('e2eLambdaDur').value = '0';
  elements.get('e2eLambdaDur').fire('input');
  assert.match(elements.get('e2eRecall').textContent, /^75% \(3\/4\)/);
  assert.match(elements.get('e2eStageNote').textContent, /V09 第 5 名.*命中 3\/4/);
  elements.get('e2eCtxLen').value = '128';
  elements.get('e2eStagePills').children[2].fire('click');
  assert.match(elements.get('e2eStageNote').textContent, /66\.7%/);
  assert.match(elements.get('policyResult').innerHTML, /3\.4483/);
  elements.get('policyA').value = '-1';
  elements.get('policyA').fire('input');
  assert.match(elements.get('policyResult').innerHTML, /0\.7100/);
});

test('GBPO freezes denominator, PPO applies the active side only', () => {
  const positive = Lab.policyTerms(.29, .2, 1);
  near(positive.ppo, 1.15);
  near(positive.ppoGradient, 0);
  near(positive.gbpo, 1);
  near(positive.gbpoGradient, 1 / .29);
  near(Lab.binaryUpdate(.29, positive.ppoGradient).probability, .29);
  near(Lab.binaryUpdate(.29, positive.gbpoGradient).dz, .71);
  assert.ok(Lab.binaryUpdate(.29, positive.gbpoGradient).probability > .29);
  assert.equal(Lab.binaryUpdate(.23, null), null);
  for (const [p, q, a, d, slope] of [
    [.29, .2, -1, .71, -5], [.15, .2, -1, .85, 0],
    [.15, .2, 1, .2, 5], [.88, .2, -1, .2, -5], [.29, .2, 0, .29, 0]
  ]) {
    const terms = Lab.policyTerms(p, q, a);
    near(terms.denominator, d);
    near(terms.gbpoGradient, a / d);
    near(terms.gbpoCheck, a / d);
    near(terms.ppoGradient, slope);
  }
  assert.equal(Lab.policyTerms(.23, .2, 1).ppoGradient, null);
  assert.throws(() => Lab.policyTerms(.1, 0, 1));
  assert.throws(() => Lab.policyTerms(1.1, .4, -1));
});

test('all 21 weight settings and V09 leaf conditional probabilities', () => {
  for (let i = 0; i <= 20; i++) {
    assert.equal(Lab.runOneRecV2({lambdaDur:i / 20}).metrics.hits, i ? 4 : 3);
  }
  const path = Lab.decodePath(['c0', 's1', 't1']);
  assert.deepEqual(path.map(e => e.conditional), [.4, .5, .5, 1]);
  near(path.at(-1).joint, .1);
  assert.deepEqual(path.at(-1).ids, ['V09']);
});
