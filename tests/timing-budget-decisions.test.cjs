'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const htmlPath = path.join(ROOT, 'timing-budget-decisions.html');
const jsPath = path.join(ROOT, 'assets/timing-budget-decisions.js');
const html = fs.readFileSync(htmlPath, 'utf8');
const jsSrc = fs.readFileSync(jsPath, 'utf8');
const Lab = require(jsPath);
const Lesson = require(path.join(ROOT, 'assets/lesson.js'));

function near(actual, expected, tol = 1e-9) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tol, `${actual} != ${expected} (tol=${tol})`);
}

const ALLOWED_SVG_TAGS = new Set([
  'svg', 'g', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path',
  'text', 'tspan', 'defs', 'marker', 'title', 'desc', 'linearGradient', 'stop'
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

test('pure math: single-step waiting value and critical probability p*', () => {
  const highP = Lab.computeSingleStepWait({ rNow: 0.30, pFuture: 0.50, rFuture: 0.80, gamma: 1.0 });
  near(highP.waitExpected, 0.40, 1e-12);
  assert.equal(highP.bestAction, 'wait');
  near(highP.bestValue, 0.40, 1e-12);
  near(highP.criticalProb, 0.375, 1e-12);

  const lowP = Lab.computeSingleStepWait({ rNow: 0.30, pFuture: 0.30, rFuture: 0.80, gamma: 1.0 });
  near(lowP.waitExpected, 0.24, 1e-12);
  assert.equal(lowP.bestAction, 'send');
  near(lowP.bestValue, 0.30, 1e-12);
});

test('pure math: 3-slot Bellman DP backward induction, budget scaling, and cooldown action flip', () => {
  // Default B=1
  const dp1 = Lab.solveBellmanDP({ r1: 0.30, pFuture: 0.50, r2: 0.50, r3: 0.80, budget: 1, cooldownPenalty: 0.25, gamma: 1.0 });
  near(dp1.V[3][1][0], 0.40, 1e-12);
  near(dp1.V[3][1][1], 0.275, 1e-12);
  near(dp1.V[2][1][0], 0.45, 1e-12);
  assert.equal(dp1.rootDecision.action, 'wait');
  near(dp1.rootExpectedValue, 0.45, 1e-12);
  assert.equal(dp1.policy[3][1][0].action, 'C2', 'evening selects deep content C2');
  assert.equal(dp1.policy[2][1][0].action, 'C1', 'noon selects light news C1');

  // Low future arrival probability p=0.25 flips B=1 morning decision to send C1
  const dpLowP = Lab.solveBellmanDP({ r1: 0.30, pFuture: 0.25, r2: 0.50, r3: 0.80, budget: 1, cooldownPenalty: 0.25, gamma: 1.0 });
  near(dpLowP.V[3][1][0], 0.20, 1e-12);
  near(dpLowP.V[2][1][0], 0.275, 1e-12);
  assert.equal(dpLowP.rootDecision.action, 'C1');
  near(dpLowP.rootExpectedValue, 0.30, 1e-12);

  // Default B=2 with cooldown kappa=0.25: morning sends C1, noon cooling state flips to wait -> V = 0.70
  const dp2 = Lab.solveBellmanDP({ r1: 0.30, pFuture: 0.50, r2: 0.50, r3: 0.80, budget: 2, cooldownPenalty: 0.25, gamma: 1.0 });
  near(dp2.V[2][1][1], 0.40, 1e-12);
  near(dp2.V[2][2][0], 0.5875, 1e-12);
  assert.equal(dp2.cooldownFlippedNoon, true);
  assert.equal(dp2.policy[2][1][1].action, 'wait');
  assert.equal(dp2.rootDecision.action, 'C1');
  near(dp2.rootExpectedValue, 0.70, 1e-12);

  // Turning off cooldown penalty (kappa=0) restores back-to-back sending at noon
  const dp2NoCool = Lab.solveBellmanDP({ r1: 0.30, pFuture: 0.50, r2: 0.50, r3: 0.80, budget: 2, cooldownPenalty: 0, gamma: 1.0 });
  assert.equal(dp2NoCool.cooldownFlippedNoon, false);
  assert.equal(dp2NoCool.policy[2][1][1].action, 'C1');
  assert.ok(dp2NoCool.rootExpectedValue > dp2.rootExpectedValue, 'removing penalty raises value');

  // Monotonicity invariants: higher budget and higher future arrival probability never reduce value
  assert.ok(dp2.rootExpectedValue >= dp1.rootExpectedValue);
  assert.ok(dp1.rootExpectedValue >= dpLowP.rootExpectedValue);
});

test('pure math: 6-day trajectory audit separates fixed threshold, online Bellman, and leaked Oracle', () => {
  const audit = Lab.evaluateSixDayAudit();
  near(audit.arrive2Rate, 0.50, 1e-12);
  near(audit.arrive3Rate, 0.50, 1e-12);
  near(audit.threshT1, 0.45, 1e-12);
  near(audit.threshT2, 0.40, 1e-12);
  near(audit.totalFixed, 2.35, 1e-12);
  near(audit.totalBellman, 2.80, 1e-12);
  near(audit.totalOracle, 3.80, 1e-12);
  assert.ok(audit.totalOracle > audit.totalBellman && audit.totalBellman > audit.totalFixed);
  assert.deepEqual(audit.leakDayIds, ['D1', 'D2', 'D3', 'D4', 'D5', 'D6']);
  assert.deepEqual(audit.changedDayIds, ['D2', 'D4', 'D5']);
});

test('edge-case validation rejects invalid inputs cleanly', () => {
  assert.throws(() => Lab.computeSingleStepWait({ rNow: -0.1 }), /当前机会价值/);
  assert.throws(() => Lab.computeSingleStepWait({ pFuture: 1.5 }), /未来到达概率/);
  assert.throws(() => Lab.computeSingleStepWait({ rFuture: 0 }), /未来机会价值/);
  assert.throws(() => Lab.computeSingleStepWait({ gamma: 0 }), /折现因子/);
  assert.throws(() => Lab.solveBellmanDP({ budget: 3 }), /预算额度/);
  assert.throws(() => Lab.solveBellmanDP({ cooldownPenalty: -0.1 }), /冷却惩罚/);
  assert.throws(() => Lab.solveBellmanDP({ pFuture: -0.2 }), /未来到达概率/);
  assert.throws(() => Lab.solveBellmanDP({ gamma: 1.2 }), /折现因子/);
});

test('static hygiene: zero fetch, Math.random, setTimeout, or setInterval in chapter JS', () => {
  assert.doesNotMatch(jsSrc, /\bfetch\s*\(/);
  assert.doesNotMatch(jsSrc, /\bMath\.random\b/);
  assert.doesNotMatch(jsSrc, /\bsetTimeout\b|\bsetInterval\b/);
  assert.match(jsSrc, /TimingBudgetLab/);
  assert.match(jsSrc, /attachPlayer/);
});

test('HTML structure, zero redundant hero prereq text, unique IDs, references, SVGs, and 6 exercises pass checks', () => {
  assert.match(html, /<body data-chapter="C\.14">/);
  assert.match(html, /<aside class="lesson-nav" id="lessonNav"/);
  assert.match(html, /<main class="lesson-main" id="main-content">/);
  assert.match(html, /<nav class="chapter-pagination" id="chapterPagination"/);
  assert.match(html, /<link rel="stylesheet" href="assets\/lesson\.css">/);
  assert.match(html, /<script src="assets\/curriculum\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);
  assert.match(html, /<script src="assets\/lesson\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);
  assert.match(html, /<script src="assets\/timing-budget-decisions\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);

  // Must NOT contain redundant plain-text 先修建议 inside .lesson-hero
  const heroMatch = /<header class="lesson-hero">([\s\S]*?)<\/header>/.exec(html);
  assert.ok(heroMatch, 'missing .lesson-hero');
  assert.doesNotMatch(heroMatch[1], /先修建议/, 'do not put redundant plain-text 先修建议 inside .lesson-hero');

  // Authentic classical references
  assert.ok(html.includes('Sutton') && html.includes('Barto'), 'missing Sutton & Barto reference');
  assert.ok(html.includes('Bellman') && html.includes('1957'), 'missing Bellman 1957 reference');
  assert.ok(html.includes('Puterman'), 'missing Puterman MDP reference');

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
  svgs.forEach((svg, idx) => validateSvgXml(svg, `C.14 static SVG #${idx + 1}`));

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

test('UI mount, Bellman backward induction animation, budget/cooldown flips, and detective audit work cleanly', () => {
  const elements = new Map();
  class MockEl {
    constructor(tag = 'div') {
      this.tag = tag;
      this.children = [];
      this.listeners = {};
      this.value = '';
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
    elements.set(m[2], el);
  }
  // Initialize select#c14Budget default value
  elements.get('c14Budget').value = '1';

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
  assert.equal(playerConfig.total(), 3);
  assert.match(elements.get('c14StatDecision').textContent, /不发/);
  assert.equal(elements.get('c14StatTotalV').textContent, '0.450');
  validateSvgXml(elements.get('c14LiveSvg').innerHTML, 'C.14 dynamic SVG (initial B=1)');

  // Animate backward induction t=3 -> t=2 -> t=1
  playerConfig.reset();
  for (let i = 0; i < 3; i++) {
    playerConfig.step();
    validateSvgXml(elements.get('c14LiveSvg').innerHTML, `C.14 dynamic SVG (induction step ${i + 1})`);
  }

  // Switch to B=2 and verify decision flips to send C1 with V=0.700 and cooldown flip active
  elements.get('c14Budget').value = '2';
  elements.get('c14Budget').fire('change');
  assert.match(elements.get('c14StatDecision').textContent, /发 C1/);
  assert.equal(elements.get('c14StatTotalV').textContent, '0.700');
  assert.match(elements.get('c14StatCoolEffect').textContent, /已触发/);
  validateSvgXml(elements.get('c14LiveSvg').innerHTML, 'C.14 dynamic SVG (B=2 with cooldown)');

  // Drop pFuture to 0.25 under B=1 -> morning flips to send C1
  elements.get('c14Budget').value = '1';
  elements.get('c14PFuture').value = '0.25';
  elements.get('c14PFuture').fire('input');
  assert.match(elements.get('c14StatDecision').textContent, /发 C1/);

  // Detective flow: choose hypothesis #3 (index 2 = future-leakage), reveal evidence, strip leakage
  const hyps = elements.get('c14Hypotheses').children;
  assert.equal(hyps.length, 4);
  const next = elements.get('c14NextEvidence');
  assert.equal(next.disabled, true);
  for (let i = 0; i < 3; i++) next.fire('click');
  hyps[0].fire('click');
  assert.match(next.textContent, /1\/3/);
  hyps[2].fire('click');
  assert.equal(elements.get('c14DetectiveVerdict').dataset.state, 'pass');
  elements.get('c14NextEvidence').fire('click');
  assert.match(elements.get('c14AuditTable').innerHTML, /D2/);
  assert.match(elements.get('c14AuditTable').innerHTML, /D4/);
  assert.match(elements.get('c14AuditTable').innerHTML, /D5/);
  elements.get('c14StripLeakage').fire('click');
  assert.match(elements.get('c14AuditOracle').textContent, /2\.80/);
});

test('C.14 noon and evening explanations follow the decision over the entire slider grid', () => {
  const actions = { wait: '不发', C1: '发 C1', C2: '发 C2' };
  for (let p = 10; p <= 95; p += 5) {
    for (let value = 30; value <= 100; value += 5) {
      for (let cost = 0; cost <= 60; cost += 5) {
        const dp = Lab.solveBellmanDP({ budget: 2, pFuture: p / 100, r3: value / 100, cooldownPenalty: cost / 100 });
        for (const t of [2, 3]) {
          const expected = t === 2 ? ((50 - cost) * 100 > p * value ? 'C1' : 'wait') : (value > cost ? 'C2' : 'wait');
          assert.equal(dp.policy[t][1][1].action, expected);
          const note = Lab.explainStage(dp, t).split('剩 1 次、冷却中。')[1];
          assert.ok(note.includes('选' + actions[expected]));
        }
      }
    }
  }
});
