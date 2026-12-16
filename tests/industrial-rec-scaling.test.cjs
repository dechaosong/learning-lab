'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const htmlPath = path.join(ROOT, 'industrial-rec-scaling.html');
const jsPath = path.join(ROOT, 'assets/industrial-rec-scaling.js');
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
  // Check no raw unescaped & outside entities
  assert.doesNotMatch(svgStr, /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/, `${label}: unescaped & in SVG XML`);
  // Stack-based XML tag balance check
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

test('pure math: four ranking architectures produce expected progression and exact NDCG@3', () => {
  const dlrm = Lab.rankCandidates('dlrm');
  const hstu = Lab.rankCandidates('hstu');
  const mtgr = Lab.rankCandidates('mtgr');
  const mixer = Lab.rankCandidates('rankmixer');

  assert.deepEqual(dlrm.top3Ids, ['C4', 'C2', 'C6']);
  assert.ok(dlrm.ndcg3 < 0.65, 'DLRM should suffer from hot clickbait C2/C6');
  assert.equal(hstu.top3Ids[0], 'C1');
  assert.equal(hstu.ranked[hstu.ranked.length - 1].id, 'C2', 'HSTU pointwise negative feedback should push C2 to bottom');
  assert.ok(hstu.ndcg3 > dlrm.ndcg3);
  near(mtgr.ndcg3, 1.0, 1e-12);
  near(mixer.ndcg3, 1.0, 1e-12);
  assert.ok(mtgr.top3Ids.includes('C4') && mtgr.top3Ids.includes('C1'));
  assert.ok(mixer.top3Ids.includes('C4') && mixer.top3Ids.includes('C1'));

  // Verify independent NDCG@3 calculation on DLRM top3 (rels: 3, 0, 1 vs ideal 3, 3, 2)
  const dcg = (7 / Math.log2(2)) + (0 / Math.log2(3)) + (1 / Math.log2(4));
  const idcg = (7 / Math.log2(2)) + (7 / Math.log2(3)) + (3 / Math.log2(4));
  near(dlrm.ndcg3, dcg / idcg, 1e-12);

  // Verify pointwise SiLU frequency preservation: 2 * SiLU(1)
  near(2 * Lab.silu(1), 2 / (1 + Math.exp(-1)), 1e-12);
  near(2 * Lab.silu(1), 1.4621171572600098, 1e-12);
});

test('pure math: hardware ledger reflects MFU boost and user-level compression savings', () => {
  const dlrm = Lab.computeHardwareLedger('dlrm', { seqLen: 128, candidates: 64, userCompress: true });
  const hstuComp = Lab.computeHardwareLedger('hstu', { seqLen: 128, candidates: 64, userCompress: true });
  const hstuNoComp = Lab.computeHardwareLedger('hstu', { seqLen: 128, candidates: 64, userCompress: false });
  const mtgrComp = Lab.computeHardwareLedger('mtgr', { seqLen: 128, candidates: 64, userCompress: true });
  const mixer = Lab.computeHardwareLedger('rankmixer', { seqLen: 128, candidates: 64, userCompress: true });

  near(dlrm.mfu, 0.045);
  near(mixer.mfu, 0.45);
  near(mixer.mfuRatioVsDlrm, 10, 1e-12);
  assert.ok(hstuComp.flopsG < hstuNoComp.flopsG, 'User compression must reduce HSTU FLOPs');
  assert.ok(hstuComp.compressionSavedPct > 50);
  assert.ok(mtgrComp.compressionSavedPct > 40);
  assert.ok(mixer.qpsPerGpu > dlrm.qpsPerGpu, 'Higher MFU RankMixer should sustain higher simulated QPS');
});

test('pure math: CUPED variance reduction and SRM chi-square match closed-form formulas', () => {
  const cuped = Lab.computeCuped({ rho: 0.7, baseStd: 0.12, nPerGroup: 50000 });
  near(cuped.varianceReduction, 0.49, 1e-12);
  near(cuped.remainingVarianceRatio, 0.51, 1e-12);
  near(cuped.sampleMultiplier, 1 / 0.51, 1e-12);
  near(cuped.mdeRatio, Math.sqrt(0.51), 1e-12);
  near(cuped.cupedMde / cuped.rawMde, Math.sqrt(0.51), 1e-12);

  const cupedZero = Lab.computeCuped({ rho: 0, baseStd: 0.2, nPerGroup: 10000 });
  near(cupedZero.remainingVarianceRatio, 1.0, 1e-12);

  const srmBad = Lab.computeSrm({ controlCount: 50800, treatmentCount: 49200, expectedTreatmentRatio: 0.5 });
  near(srmBad.chi2, 25.6, 1e-12);
  assert.equal(srmBad.status, 'fail');
  assert.ok(srmBad.pValue < 1e-6 && srmBad.pValue > 1e-7);

  const srmOk = Lab.computeSrm({ controlCount: 50120, treatmentCount: 49880, expectedTreatmentRatio: 0.5 });
  near(srmOk.chi2, 0.576, 1e-12);
  assert.equal(srmOk.status, 'pass');
  assert.ok(srmOk.pValue > 0.44 && srmOk.pValue < 0.46);
});

test('edge-case validation rejects invalid inputs cleanly', () => {
  assert.throws(() => Lab.rankCandidates('unknown'), /未知架构/);
  assert.throws(() => Lab.computeNdcgAtK([]), /不能为空/);
  assert.throws(() => Lab.computeHardwareLedger('dlrm', { seqLen: 2 }), /序列长度/);
  assert.throws(() => Lab.computeHardwareLedger('dlrm', { candidates: 200 }), /候选条数/);
  assert.throws(() => Lab.computeCuped({ rho: 1.0 }), /相关系数/);
  assert.throws(() => Lab.computeCuped({ baseStd: 0 }), /标准差/);
  assert.throws(() => Lab.computeCuped({ nPerGroup: 5 }), /样本量/);
  assert.throws(() => Lab.computeSrm({ controlCount: -1, treatmentCount: 100 }), /非负整数/);
  assert.throws(() => Lab.computeSrm({ controlCount: 100.5, treatmentCount: 100 }), /非负整数/);
  assert.throws(() => Lab.computeSrm({ controlCount: 100, treatmentCount: 100, expectedTreatmentRatio: 1 }), /流量占比/);
});

test('static hygiene: zero fetch, Math.random, setTimeout, or setInterval in chapter JS', () => {
  assert.doesNotMatch(jsSrc, /\bfetch\s*\(/);
  assert.doesNotMatch(jsSrc, /\bMath\.random\b/);
  assert.doesNotMatch(jsSrc, /\bsetTimeout\b|\bsetInterval\b/);
  assert.match(jsSrc, /IndustrialRecScalingLab/);
  assert.match(jsSrc, /attachPlayer/);
});

test('HTML structure, unique IDs, verified arXiv links, inline SVGs, and 6 exercises pass checks', () => {
  assert.match(html, /<body data-chapter="C\.12">/);
  assert.match(html, /<aside class="lesson-nav" id="lessonNav"/);
  assert.match(html, /<main class="lesson-main" id="main-content">/);
  assert.match(html, /<nav class="chapter-pagination" id="chapterPagination"/);
  assert.match(html, /<link rel="stylesheet" href="assets\/lesson\.css">/);
  assert.match(html, /<script src="assets\/curriculum\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);
  assert.match(html, /<script src="assets\/lesson\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);
  const revision = require('node:crypto').createHash('sha256').update(jsSrc).digest('hex').slice(0, 12);
  assert.ok(html.includes(`<script src="assets/industrial-rec-scaling.js?v=${revision}"></script>`));

  // Verified arXiv citations
  for (const id of ['2402.17152', '2505.18654', '2507.15551']) {
    assert.ok(html.includes('https://arxiv.org/abs/' + id), 'missing arXiv link ' + id);
  }

  // Unique IDs and label-for matching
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

  // Static inline SVG validation & zero raw LaTeX delimiters
  assert.doesNotMatch(html, /\$[^$\n]+\$/, 'HTML must not contain raw LaTeX $...$');
  const svgs = [...html.matchAll(/<svg\b[\s\S]*?<\/svg>/g)].map(m => m[0]);
  assert.ok(svgs.length >= 2, 'expected at least 2 inline SVGs');
  svgs.forEach((svg, idx) => validateSvgXml(svg, `C.12 static SVG #${idx + 1}`));

  // Exercises check via Lesson.checkNumber
  const forms = [...html.matchAll(/<form class="quiz (numeric|choice)-exercise" id="([^"]+)" data-answer="([^"]+)"[^>]*>([\s\S]*?)<\/form>/g)];
  assert.equal(forms.length, 6);
  const numericForms = forms.filter(f => f[1] === 'numeric');
  const choiceForms = forms.filter(f => f[1] === 'choice');
  assert.equal(numericForms.length, 4);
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

test('UI mount, interactive controls, SVG chart XML, and attachPlayer animation lifecycle work cleanly', () => {
  const elements = new Map();
  class MockEl {
    constructor(tag = 'div') {
      this.tag = tag;
      this.children = [];
      this.listeners = {};
      this.value = '';
      this.checked = false;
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

  // Initial state rendered (DLRM)
  assert.match(elements.get('irsArchTitle').textContent, /DLRM/);
  assert.equal(elements.get('irsNdcg3').textContent, '0.5807');
  validateSvgXml(elements.get('irsHwChart').innerHTML, 'C.12 dynamic hardware chart SVG');

  // Player animation walks all 4 architectures cleanly
  assert.ok(playerConfig, 'attachPlayer must be invoked');
  assert.equal(playerConfig.total(), 4);
  playerConfig.reset();
  const visitedTitles = [];
  for (let i = 0; i < 4; i++) {
    playerConfig.step();
    visitedTitles.push(elements.get('irsArchTitle').textContent);
  }
  assert.match(visitedTitles[0], /DLRM/);
  assert.match(visitedTitles[1], /HSTU/);
  assert.match(visitedTitles[2], /MTGR/);
  assert.match(visitedTitles[3], /RankMixer/);
  assert.equal(elements.get('irsNdcg3').textContent, '1.0000');

  // Interactive stats lab presets
  assert.equal(elements.get('irsSrmVerdict').dataset.state, 'fail');
  elements.get('irsSrmPresetOk').fire('click');
  assert.equal(elements.get('irsSrmVerdict').dataset.state, 'pass');
  elements.get('irsSrmPresetBad').fire('click');
  assert.equal(elements.get('irsSrmVerdict').dataset.state, 'fail');

  // Optional Lab A & B UI wiring + dynamic SVG XML validation
  assert.match(html, /<details class="c12-optional-lab" id="irsOptLabA">/);
  assert.match(html, /<details class="c12-optional-lab" id="irsOptLabB">/);
  assert.match(elements.get('irsTraceTop1').textContent, /2 \/ 2/);
  elements.get('irsTraceAxisBug').checked = true;
  elements.get('irsTraceAxisBug').fire('change');
  assert.match(elements.get('irsTraceTop1').textContent, /0 \/ 2/);
  elements.get('irsTraceDetectiveBtn').fire('click');
  assert.equal(elements.get('irsTraceDetectiveReveal').hidden, false);

  validateSvgXml(elements.get('irsCotrainSvg').innerHTML, 'C.12 Optional Lab B Cotrain SVG');
  elements.get('irsCotrainMode').value = 'cotrain';
  elements.get('irsCotrainRelation').value = 'conflict';
  elements.get('irsCotrainLambda').value = '0.8';
  elements.get('irsCotrainMode').fire('change');
  assert.equal(elements.get('irsCotrainVerdict').dataset.state, 'fail');
  validateSvgXml(elements.get('irsCotrainSvg').innerHTML, 'C.12 Optional Lab B Cotrain conflict SVG');
  elements.get('irsCotrainDetectiveBtn').fire('click');
  assert.equal(elements.get('irsCotrainDetectiveReveal').hidden, false);
});

test('Optional Lab A pure math: tensor trace, silent axis-bug ranking flip, and plain-deep gradient vanishing', () => {
  const ok = Lab.runTensorTraceLab({ axisBug: false, depthMode: 'residual_aux', focusPair: 'U1-I1' });
  assert.equal(ok.shapeCheckPassed, true);
  assert.deepEqual(ok.u1Order, ['I1', 'I3', 'I2']);
  assert.deepEqual(ok.u2Order, ['I2', 'I3', 'I1']);
  assert.equal(ok.top1Hits, 2);
  assert.ok(ok.avgLossNext < ok.avgLoss, 'residual+aux one-step SGD must reduce loss');
  assert.ok(ok.gradNorm > 0.3);

  const buggy = Lab.runTensorTraceLab({ axisBug: true, depthMode: 'residual_aux', focusPair: 'U1-I1' });
  assert.equal(buggy.shapeCheckPassed, true, 'axis bug must keep tensor shapes legal');
  assert.deepEqual(buggy.shapes, ok.shapes);
  assert.deepEqual(buggy.u1Order, ['I2', 'I3', 'I1'], 'axis bug must flip U1 ranking');
  assert.deepEqual(buggy.u2Order, ['I1', 'I3', 'I2'], 'axis bug must flip U2 ranking');
  assert.equal(buggy.top1Hits, 0);
  assert.ok(buggy.avgLoss > 0.8);

  const plain = Lab.runTensorTraceLab({ axisBug: false, depthMode: 'plain_deep', focusPair: 'U1-I1' });
  assert.ok(plain.gradNorm < 0.02, '6-layer plain tanh must exhibit vanishing gradient');
  assert.ok(ok.gradNorm / plain.gradNorm > 20, 'residual+aux must preserve >20x stronger gradient norm');

  assert.throws(() => Lab.runTensorTraceLab({ depthMode: 'bad' }), /深度模式/);
  assert.throws(() => Lab.runTensorTraceLab({ focusPair: 'U9-I9' }), /样本对/);
});

test('Optional Lab B pure math: distinguishes data-mix dilution, Cotrain gradient conflict, and frozen staleness', () => {
  const single = Lab.runCotrainLab({ mode: 'single', relation: 'conflict', lambda: 0.8, lagHours: 0 });
  const diluted = Lab.runCotrainLab({ mode: 'mix_zero_aux', relation: 'conflict', lambda: 0.8, lagHours: 0 });
  const alignedCo = Lab.runCotrainLab({ mode: 'cotrain', relation: 'aligned', lambda: 1.0, lagHours: 0 });
  const conflictCo = Lab.runCotrainLab({ mode: 'cotrain', relation: 'conflict', lambda: 0.8, lagHours: 0 });
  const frozenFresh = Lab.runCotrainLab({ mode: 'frozen_inject', relation: 'conflict', lambda: 0.8, lagHours: 0 });
  const frozenStale = Lab.runCotrainLab({ mode: 'frozen_inject', relation: 'conflict', lambda: 0.8, lagHours: 24 });

  near(single.effectivePrimaryShare, 1.0);
  near(single.gradCosUpdateA, 1.0);
  assert.ok(single.deltaLossA < -0.05);

  // Data-mix dilution: direction stays +1.0, but sample share drops to 0.2 and loss reduction slows dramatically
  near(diluted.effectivePrimaryShare, 0.2);
  near(diluted.gradCosUpdateA, 1.0);
  assert.ok(diluted.deltaLossA < 0 && Math.abs(diluted.deltaLossA) < Math.abs(single.deltaLossA) * 0.3);

  // Aligned Cotrain: positive cosine, beats single-domain descent
  assert.ok(alignedCo.gradCosAB > 0.9);
  assert.ok(alignedCo.gradCosUpdateA > 0.95);
  assert.ok(alignedCo.deltaLossA < single.deltaLossA, 'aligned Cotrain at lambda=1 should beat single-domain step');

  // Conflicting Cotrain: negative cosine, loss increases (negative transfer)
  assert.ok(conflictCo.gradCosAB < -0.7);
  assert.ok(conflictCo.gradCosUpdateA < -0.5);
  assert.ok(conflictCo.deltaLossA > 0, 'high-lambda conflicting Cotrain must increase primary loss');
  assert.equal(conflictCo.state, 'fail');

  // Frozen injection: isolates gradient conflict, but 24h staleness degrades loss
  near(frozenFresh.effectivePrimaryShare, 1.0);
  assert.ok(frozenFresh.gradCosUpdateA > 0.99);
  assert.ok(frozenFresh.totalDelta < -0.1);
  for (const lagHours of [0, 6, 24]) {
    const result = Lab.runCotrainLab({ mode: 'frozen_inject', lagHours });
    near(result.totalDelta, result.inputDelta + result.deltaLossA);
    assert.ok(result.deltaLossA < 0);
  }
  assert.equal(frozenStale.lossBefore.toFixed(4), '0.7144');
  assert.equal(frozenStale.deltaLossA.toFixed(4), '-0.0705');
  assert.ok(frozenStale.totalDelta > 0, '24h stale frozen embedding must degrade primary loss');
  assert.equal(frozenStale.state, 'fail');

  assert.throws(() => Lab.runCotrainLab({ mode: 'bad' }), /模式/);
  assert.throws(() => Lab.runCotrainLab({ relation: 'bad' }), /目标关系/);
  assert.throws(() => Lab.runCotrainLab({ lambda: -0.1 }), /权重/);
  assert.throws(() => Lab.runCotrainLab({ lagHours: 12 }), /时差/);
});

test('C.12 one shared bias shifts every preactivation by the mean gradient step', () => {
  const { before, after, gradient } = Lab.learnSharedBias({});
  before.rows.forEach((row, i) => near(after.rows[i].x0 - row.x0, -0.25 * gradient));
  assert.ok(after.avgLoss < before.avgLoss);
});
