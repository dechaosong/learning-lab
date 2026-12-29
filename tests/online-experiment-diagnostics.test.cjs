'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const htmlPath = path.join(ROOT, 'online-experiment-diagnostics.html');
const jsPath = path.join(ROOT, 'assets/online-experiment-diagnostics.js');
const html = fs.readFileSync(htmlPath, 'utf8');
const jsSrc = fs.readFileSync(jsPath, 'utf8');
const Lab = require(jsPath);
const Lesson = require(path.join(ROOT, 'assets/lesson.js'));

function near(actual, expected, tol = 1e-9) {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tol,
    `${actual} != ${expected} (tol=${tol})`
  );
}

function validateSvgXml(svgStr, label) {
  assert.match(svgStr, /^<svg\b[^>]*viewBox="0 0 780 \d+"/, `${label}: missing valid 780 viewBox`);
  assert.match(svgStr, /<\/svg>$/, `${label}: missing closing </svg>`);
  // Strictly forbid HTML tags inside SVG
  assert.doesNotMatch(
    svgStr,
    /<\/?(?:strong|b|em|code|span|br|div|p|table|tr|td|th)\b/i,
    `${label}: forbidden HTML tag inside <svg>`
  );
  // Check no raw unescaped & outside entities
  assert.doesNotMatch(
    svgStr,
    /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/,
    `${label}: unescaped & in SVG XML`
  );
  // Stack-based XML tag balance check
  const stack = [];
  const tagRe = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g;
  let pos = 0;
  for (const m of svgStr.matchAll(tagRe)) {
    const between = svgStr.slice(pos, m.index);
    assert.ok(
      !between.includes('<') && !between.includes('>'),
      `${label}: malformed text/tag near "${between.slice(0, 40)}"`
    );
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

test('pure math: Case A stream label gap & delayed feedback recovery', () => {
  const gap = Lab.evaluateStreamGap({ dropRate: 0.60 });
  near(gap.controlCtr, 0.05);
  near(gap.w2TrainPosRate, 0.02);
  assert.equal(gap.w2FalseNegatives, 600);
  near(gap.windows[2].treatCtr, 0.038);
  near(gap.minCalibration, 0.58);
  near(gap.overallTreatCtr, 0.0475);
  near(gap.deltaPp, -0.25);
  assert.equal(gap.srm.status, 'pass');

  const fixed = Lab.evaluateStreamGap({ dropRate: 0 });
  near(fixed.overallTreatCtr, 0.054);
  near(fixed.deltaPp, 0.40);
  near(fixed.w2TrainPosRate, 0.054);
  assert.equal(fixed.w2FalseNegatives, 0);
  assert.equal(fixed.isHealthy, true);
});

test('pure math: Case B training-serving feature leakage vs point-in-time replay', () => {
  const leaky = Lab.evaluateFeatureLeakage({ leakageRatio: 1.0 });
  near(leaky.offlineAuc, 0.7600);
  near(leaky.onlineAuc, 0.7330);
  near(leaky.offlineAucLiftPp, 1.80);
  near(leaky.onlineAucLiftPp, -0.90);
  near(leaky.offlineOnlineAucGapPp, 2.70);
  near(leaky.onlineCtr, 0.0444);
  near(leaky.deltaPp, -0.36);
  near(leaky.maxPsi, 0.38);

  const fixed = Lab.evaluateFeatureLeakage({ leakageRatio: 0.0 });
  near(fixed.offlineAuc, 0.7495);
  near(fixed.onlineAuc, 0.7492);
  near(fixed.offlineOnlineAucGapPp, 0.03);
  near(fixed.onlineCtr, 0.0506);
  near(fixed.deltaPp, 0.26);
  assert.ok(fixed.maxPsi < 0.05);
  assert.equal(fixed.isHealthy, true);
});

test('pure math: Case C Simpson paradox exact 2x2 arithmetic and same-mix standardization', () => {
  const paradox = Lab.evaluateSimpsonParadox();
  near(paradox.controlOverallRate, 0.17);
  near(paradox.treatOverallRate, 0.124);
  near(paradox.deltaPp, -4.6);
  near(paradox.highDeltaPp, 2.0);
  near(paradox.lowDeltaPp, 1.0);
  assert.equal(paradox.isParadox, true);
  near(paradox.standardizedTreatRate, 0.188);
  near(paradox.standardizedLiftPp, 1.8);
  near(paradox.controlIttUserRate, 0.034);
  near(paradox.treatIttUserRate, 0.0496);
  near(paradox.ittUserLiftPp, 1.56);
  assert.equal(paradox.srm.status, 'pass');

  const aligned = Lab.evaluateSimpsonParadox({ treatLowN: 2000 });
  near(aligned.treatOverallRate, 0.188);
  near(aligned.deltaPp, 1.8);
  assert.equal(aligned.isParadox, false);
  assert.equal(aligned.isHealthy, true);
});

test('pure math: Case D timeout fallback ITT denominator vs naive filtered selection bias', () => {
  const faulty = Lab.evaluateTimeoutFallback({ timeoutRate: 0.30 });
  near(faulty.controlIttCtr, 0.102);
  near(faulty.treatIttCtr, 0.0942);
  near(faulty.ittDeltaPp, -0.78);
  near(faulty.filteredTreatCtr, 0.126);
  near(faulty.naiveFilteredDeltaPp, 2.40);
  near(faulty.biasVsIttPp, 3.18);
  near(faulty.selectionBiasVsTrueLiftPp, 1.80);
  near(faulty.replayedIttCtr, 0.108);
  near(faulty.replayedModelLiftPp, 0.60);
  near(faulty.fallbackLossPp, -1.38);
  // Exact additive identity: modelLift + fallbackLoss === observed ITT delta
  near(faulty.replayedModelLiftPp + faulty.fallbackLossPp, faulty.ittDeltaPp);

  const half = Lab.evaluateTimeoutFallback({ timeoutRate: 0.15 });
  near(half.fallbackLossPp, -0.69);
  near(half.treatIttCtr, 0.1011);

  const fixed = Lab.evaluateTimeoutFallback({ timeoutRate: 0 });
  near(fixed.treatIttCtr, 0.108);
  near(fixed.ittDeltaPp, 0.60);
  near(fixed.biasVsIttPp, 0);
  near(fixed.fallbackLossPp, 0);
  assert.equal(fixed.isHealthy, true);
});

test('pure math: SRM chi-square matches Q4 and healthy checks', () => {
  const q4 = Lab.computeSrm({ controlCount: 50600, treatmentCount: 49400, expectedTreatmentRatio: 0.5 });
  near(q4.chi2, 14.4, 1e-12);
  assert.equal(q4.status, 'fail');
  assert.ok(q4.pValue > 1e-4 && q4.pValue < 2e-4);

  const ok = Lab.computeSrm({ controlCount: 50000, treatmentCount: 50000, expectedTreatmentRatio: 0.5 });
  near(ok.chi2, 0);
  near(ok.pValue, 1);
  assert.equal(ok.status, 'pass');
});

test('edge-case validation rejects out-of-range inputs cleanly', () => {
  assert.throws(() => Lab.evaluateCase('unknown'), /未知事故案件/);
  assert.throws(() => Lab.evaluateStreamGap({ dropRate: 0.99 }), /延迟截断率/);
  assert.throws(() => Lab.evaluateStreamGap({ windowImps: 100 }), /单窗口曝光数/);
  assert.throws(() => Lab.evaluateFeatureLeakage({ leakageRatio: -0.1 }), /特征穿越强度/);
  assert.throws(() => Lab.evaluateSimpsonParadox({ treatLowN: 0 }), /正整数/);
  assert.throws(() => Lab.evaluateTimeoutFallback({ timeoutRate: 0.95 }), /超时降级率/);
  assert.throws(() => Lab.computeSrm({ controlCount: -1, treatmentCount: 100 }), /非负整数/);
  assert.throws(() => Lab.computeSrm({ controlCount: 100, treatmentCount: 100, expectedTreatmentRatio: 0 }), /流量占比/);
});

test('static hygiene: zero forbidden runtime APIs and universal non-proprietary content', () => {
  assert.doesNotMatch(jsSrc, /\bfetch\s*\(/);
  assert.doesNotMatch(jsSrc, /\bMath\.random\b/);
  assert.doesNotMatch(jsSrc, /\bsetTimeout\b|\bsetInterval\b/);
  assert.match(jsSrc, /OnlineExperimentDiagnosticsLab/);
  assert.match(jsSrc, /attachPlayer/);

  // Ensure chapter stays self-contained with universal synthetic scenarios
  assert.match(html, /合成事故/);
  assert.doesNotMatch(html + '\n' + jsSrc, /\/Users\/[A-Za-z0-9._-]+|@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
});

test('HTML structure, unique IDs, no redundant prereq text, SVG safety, citations, and 7 exercises', () => {
  assert.match(html, /<body data-chapter="C\.15">/);
  assert.match(html, /<aside class="lesson-nav" id="lessonNav"/);
  assert.match(html, /<main class="lesson-main" id="main-content">/);
  assert.match(html, /<nav class="chapter-pagination" id="chapterPagination"/);
  assert.match(html, /<link rel="stylesheet" href="assets\/lesson\.css">/);
  assert.match(html, /<script src="assets\/curriculum\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);
  assert.match(html, /<script src="assets\/lesson\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);
  const revision = require('node:crypto').createHash('sha256').update(jsSrc).digest('hex').slice(0, 12);
  assert.ok(html.includes(`<script src="assets/online-experiment-diagnostics.js?v=${revision}"></script>`));

  // Must NOT include redundant plain-text 先修建议 paragraph inside .lesson-hero
  const heroMatch = /<header class="lesson-hero">([\s\S]*?)<\/header>/.exec(html);
  assert.ok(heroMatch, 'missing .lesson-hero header');
  assert.doesNotMatch(heroMatch[1], /先修建议/, '.lesson-hero must not contain redundant plain-text 先修建议');

  // Authoritative sources
  assert.ok(html.includes('Trustworthy Online Controlled Experiments'), 'missing Kohavi 2020 citation');
  assert.ok(html.includes('Rules of Machine Learning'), 'missing Zinkevich citation');
  assert.ok(html.includes('Modeling Delayed Feedback in Display Advertising'), 'missing Chapelle KDD 2014 citation');

  // Unique IDs, label-for matching, and JS $('id') references
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'duplicate IDs found in HTML');
  for (const m of html.matchAll(/<label\b[^>]*\bfor="([^"]+)"/g)) {
    assert.ok(ids.includes(m[1]), 'label for missing id: ' + m[1]);
  }
  for (const m of jsSrc.matchAll(/\$\('([^']+)'\)/g)) {
    assert.ok(ids.includes(m[1]), 'JS references missing id: ' + m[1]);
  }

  // Balanced block tags
  for (const tag of ['section', 'form', 'details', 'table']) {
    const opens = (html.match(new RegExp(`<${tag}\\b`, 'g')) || []).length;
    const closes = (html.match(new RegExp(`</${tag}>`, 'g')) || []).length;
    assert.equal(opens, closes, `unbalanced <${tag}> tags: ${opens} vs ${closes}`);
  }

  // Zero raw LaTeX delimiters
  assert.doesNotMatch(html, /\$[^$\n]+\$/, 'HTML must not contain raw LaTeX $...$');

  // Validate all static inline SVGs
  const svgs = [...html.matchAll(/<svg\b[\s\S]*?<\/svg>/g)].map(m => m[0]);
  assert.ok(svgs.length >= 2, 'expected at least 2 inline SVGs');
  svgs.forEach((svg, idx) => validateSvgXml(svg, `C.15 static SVG #${idx + 1}`));

  // Validate every dynamic SVG across all 4 cases x all layers x faulty/fixed states
  for (const c of Lab.CASES) {
    const faulty = Lab.evaluateCase(c.id, c.defaultFault);
    const fixed = Lab.evaluateCase(c.id, c.fixedFault);
    for (const layer of ['overview', 'srm', 'serving', 'stream_feature', 'cohort', 'root_fix']) {
      validateSvgXml(Lab.renderCaseSvg(c.id, layer, faulty, fixed, false), `${c.id}/${layer}/faulty`);
      validateSvgXml(Lab.renderCaseSvg(c.id, layer, fixed, fixed, true), `${c.id}/${layer}/fixed`);
    }
  }

  // The six original cases and the independent denominator check on R08.
  const forms = [...html.matchAll(/<form class="quiz (numeric|choice)-exercise" id="([^"]+)" data-answer="([^"]+)"[^>]*>([\s\S]*?)<\/form>/g)];
  assert.equal(forms.length, 7);
  assert.equal(forms.find(f => f[2] === 'transfer-r08-3')[3], '10');
  const numericForms = forms.filter(f => f[1] === 'numeric');
  const choiceForms = forms.filter(f => f[1] === 'choice');
  assert.equal(numericForms.length, 5);
  assert.equal(choiceForms.length, 2);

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

test('VM DOM mount, interactive detective flow, fix replay, and Lesson.attachPlayer lifecycle', () => {
  const elements = new Map();
  class MockEl {
    constructor(tag = 'div') {
      this.tag = tag;
      this.children = [];
      this.listeners = {};
      this.value = '';
      this.min = '';
      this.max = '';
      this.step = '';
      this.checked = false;
      this.textContent = '';
      this.innerHTML = '';
      this.dataset = {};
      this.className = '';
      this.attributes = {};
      this.classList = { add() {}, remove() {}, toggle() {} };
    }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = [...nodes]; }
    setAttribute(k, v) { this.attributes[k] = v; }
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

  // Initial mount renders Case A symptom overview
  assert.match(elements.get('oedCaseTitle').textContent, /案件 A/);
  assert.match(elements.get('oedMetricTreatVal').textContent, /4\.75%/);
  assert.equal(elements.get('oedVerdict').dataset.state, 'pending');
  validateSvgXml(elements.get('oedDiagSvg').innerHTML, 'VM initial overview SVG');

  // Click tool #1 (SRM) -> PASS
  const tools = elements.get('oedToolButtons').children;
  assert.equal(tools.length, 4);
  tools[0].fire('click');
  assert.equal(elements.get('oedVerdict').dataset.state, 'pass');
  validateSvgXml(elements.get('oedDiagSvg').innerHTML, 'VM Case A SRM SVG');

  // Select hypothesis & click tool #3 (stream_feature) -> ROOT CAUSE
  elements.get('oedHypothesis').value = 'stream_feature';
  elements.get('oedHypothesis').fire('change');
  elements.get('oedToolButtons').children[2].fire('click');
  assert.equal(elements.get('oedVerdict').dataset.state, 'fail');
  assert.match(elements.get('oedVerdict').textContent, /锁定根因/);
  validateSvgXml(elements.get('oedDiagSvg').innerHTML, 'VM Case A root cause SVG');

  // Toggle single-variable fix replay -> recovers to 5.40%
  elements.get('oedToggleFix').fire('click');
  assert.equal(elements.get('oedVerdict').dataset.state, 'pass');
  assert.match(elements.get('oedMetricTreatVal').textContent, /5\.40%/);
  validateSvgXml(elements.get('oedDiagSvg').innerHTML, 'VM Case A fixed replay SVG');

  // Switch to Case C (Simpson's paradox) and step through full 5-step SOP player
  const caseTabs = elements.get('oedCaseTabs').children;
  assert.equal(caseTabs.length, 4);
  caseTabs[2].fire('click');
  assert.match(elements.get('oedCaseTitle').textContent, /案件 C/);
  assert.match(elements.get('oedMetricTreatVal').textContent, /12\.4%/);

  assert.ok(playerConfig, 'attachPlayer must be invoked');
  assert.equal(playerConfig.total(), 5);
  playerConfig.reset();
  const seenStates = [];
  for (let i = 0; i < 5; i++) {
    playerConfig.step();
    seenStates.push(elements.get('oedVerdict').dataset.state);
    validateSvgXml(elements.get('oedDiagSvg').innerHTML, `VM Case C SOP step ${i + 1}`);
  }
  assert.equal(seenStates[0], 'pending');
  assert.equal(seenStates[4], 'pass');
  assert.match(elements.get('oedMetricTreatVal').textContent, /18\.8%/);

  // Switch to Case D (Timeout fallback) and test slider + fix toggle
  elements.get('oedCaseTabs').children[3].fire('click');
  assert.match(elements.get('oedCaseTitle').textContent, /案件 D/);
  assert.match(elements.get('oedMetricTreatVal').textContent, /9\.42%/);
  elements.get('oedTie').fire('click');
  assert.match(elements.get('oedFixAfter').textContent, /10\.20% \(0\.00pp\)/);
  assert.match(elements.get('oedDiagSvg').innerHTML, /stroke-dasharray/);
  elements.get('oedSlowCtr').value = '0';
  elements.get('oedSlowCtr').fire('input');
  assert.match(elements.get('oedFixAfter').textContent, /8\.82%/);
  assert.match(elements.get('oedMetricTreatVal').textContent, /9\.42%/);
  elements.get('oedDefaultSlow').fire('click');
  elements.get('oedFaultSlider').value = '0';
  elements.get('oedFaultSlider').fire('input');
  assert.match(elements.get('oedEvidenceTable').innerHTML, /9\.42%/);
  assert.match(elements.get('oedMetricTreatVal').textContent, /10\.80%/);
  assert.equal(elements.get('oedVerdict').dataset.state, 'pending');
  validateSvgXml(elements.get('oedDiagSvg').innerHTML, 'VM Case D fixed SVG');
});
