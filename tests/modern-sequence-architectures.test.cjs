'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const htmlPath = path.join(ROOT, 'modern-sequence-architectures.html');
const jsPath = path.join(ROOT, 'assets/modern-sequence-architectures.js');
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

test('pure math: long-context needle retrieval separates Full, Sliding Window, NSA, and Fixed-State Linear', () => {
  const far = Lab.simulateSequence({
    seqLen: 128,
    needlePos: 6,
    windowSize: 8,
    blockSize: 8,
    topKBlocks: 1,
    decayAlpha: 0.95
  });

  assert.equal(far.distance, 121);
  assert.equal(far.full.attnOps, 128);
  assert.equal(far.full.prefillOps, (128 * 129) / 2);
  assert.equal(far.slidingWindow.needleInWindow, false);
  assert.equal(far.slidingWindow.needleWeight, 0, 'Window has no direct attention outside w');

  // NSA exact branch ops: 128/8=16 compression + 1*8=8 selection + 8 window = 32
  assert.equal(far.nsa.opsCmp, 16);
  assert.equal(far.nsa.opsSlc, 8);
  assert.equal(far.nsa.opsWin, 8);
  assert.equal(far.nsa.attnOps, 32);
  assert.equal(far.nsa.needleSelected, true);
  const selectedWeight = Math.exp(6.2) / Array.from({length:8}, (_,i) =>
    Math.exp(i === 6 ? 6.2 : 0.6 + 0.2*Math.cos(i+1))).reduce((a,b)=>a+b);
  near(far.nsa.slcNeedleMass, selectedWeight, 1e-12);
  near(far.nsa.needleWeight, 0.65 * selectedWeight, 1e-12);
  const missed = Lab.simulateSequence({distractor:true});
  assert.equal(missed.nsa.needleSelected, false);
  assert.ok(missed.nsa.cmpNeedleMass > 0);
  assert.equal(missed.nsa.needleWeight, 0);
  assert.ok(Lab.simulateSequence({distractor:true,topKBlocks:2}).nsa.slcNeedleMass > 0);
  assert.ok(far.full.needleWeight > 0.65);

  // Linear state stays constant memory and decays over long distance
  assert.equal(far.linear.attnOps, 1);
  assert.equal(far.linear.kvStorageBytes, Lab.LINEAR_STATE_BYTES);
  near(far.linear.decayFactorAtNeedle, Math.pow(0.95, 121), 1e-12);
  assert.ok(far.linear.needleWeight < 0.01);

  // Near needle inside window: all 4 retrieve it strongly, and linear state memory stays identical to L=128
  const nearSim = Lab.simulateSequence({
    seqLen: 32,
    needlePos: 29,
    windowSize: 8,
    blockSize: 8,
    topKBlocks: 1,
    decayAlpha: 0.95
  });
  assert.equal(nearSim.slidingWindow.needleInWindow, true);
  assert.ok(nearSim.slidingWindow.needleWeight > 0.9);
  assert.ok(nearSim.linear.needleWeight > 0.25);
  assert.equal(nearSim.linear.kvStorageBytes, far.linear.kvStorageBytes, 'Linear state must be O(1) w.r.t. L');
  assert.equal(far.full.kvStorageBytes, nearSim.full.kvStorageBytes * 4, 'Full KV scales linearly with L');
});

test('pure math: MTP training loss and self-speculative expected tokens match exact formulas', () => {
  const mtp1 = Lab.computeMtp({ depth: 1, lambda: 0.30, acceptRate: 0.85, mainLoss: 2.10, draftOverhead: 0.06 });
  near(mtp1.meanMtpLoss, 2.25, 1e-12);
  near(mtp1.totalLoss, 2.775, 1e-12);
  near(mtp1.expectedTokensPerStep, 1.85, 1e-12);
  near(mtp1.cycleCost, 1.10, 1e-12);
  near(mtp1.theoreticalSpeedup, 1.85 / 1.10, 1e-12);

  const mtp2 = Lab.computeMtp({ depth: 2, lambda: 0.30, acceptRate: 0.80, mainLoss: 2.10, draftOverhead: 0.06 });
  near(mtp2.expectedTokensPerStep, 1 + 0.8 + 0.64, 1e-12);
  near(mtp2.expectedTokensPerStep, 2.44, 1e-12);
  near(mtp2.meanMtpLoss, (2.25 + 2.40) / 2, 1e-12);
  near(mtp2.totalLoss, 2.10 + 0.30 * 2.325, 1e-12);

  const zeroAccept = Lab.computeMtp({ depth: 3, lambda: 0.2, acceptRate: 0 });
  near(zeroAccept.expectedTokensPerStep, 1.0, 1e-12);
});

test('edge-case validation rejects invalid sequence and MTP parameters cleanly', () => {
  assert.throws(() => Lab.simulateSequence({ seqLen: 8 }), /序列长度/);
  assert.throws(() => Lab.simulateSequence({ seqLen: 256 }), /序列长度/);
  assert.throws(() => Lab.simulateSequence({ seqLen: 64, needlePos: 63 }), /针位置/);
  assert.throws(() => Lab.simulateSequence({ seqLen: 64, windowSize: 1 }), /滑窗大小/);
  assert.throws(() => Lab.simulateSequence({ seqLen: 64, blockSize: 32 }), /块大小/);
  assert.throws(() => Lab.simulateSequence({ seqLen: 64, topKBlocks: 0 }), /精选块数/);
  assert.throws(() => Lab.simulateSequence({ seqLen: 64, decayAlpha: 1.0 }), /衰减因子/);

  assert.throws(() => Lab.computeMtp({ depth: 0 }), /预测深度/);
  assert.throws(() => Lab.computeMtp({ depth: 5 }), /预测深度/);
  assert.throws(() => Lab.computeMtp({ lambda: -0.1 }), /损失权重/);
  assert.throws(() => Lab.computeMtp({ acceptRate: 1.2 }), /接受率/);
  assert.throws(() => Lab.computeMtp({ draftOverhead: 0.9 }), /开销占比/);
});

test('static hygiene: zero fetch, Math.random, setTimeout, or setInterval in chapter JS', () => {
  assert.doesNotMatch(jsSrc, /\bfetch\s*\(/);
  assert.doesNotMatch(jsSrc, /\bMath\.random\b/);
  assert.doesNotMatch(jsSrc, /\bsetTimeout\b|\bsetInterval\b/);
  assert.match(jsSrc, /ModernSeqArchLab/);
  assert.match(jsSrc, /attachPlayer/);
});

test('HTML structure, unique IDs, verified arXiv links, inline SVGs, and 6 exercises pass checks', () => {
  assert.match(html, /<body data-chapter="D\.18">/);
  assert.match(html, /<aside class="lesson-nav" id="lessonNav"/);
  assert.match(html, /<main class="lesson-main" id="main-content">/);
  assert.match(html, /<nav class="chapter-pagination" id="chapterPagination"/);
  assert.match(html, /<link rel="stylesheet" href="assets\/lesson\.css">/);
  assert.match(html, /<script src="assets\/curriculum\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);
  assert.match(html, /<script src="assets\/lesson\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);
  assert.match(html, /<script src="assets\/modern-sequence-architectures\.js"><\/script>/);

  for (const id of ['2412.19437', '2502.11089', '2312.00752', '2412.06464']) {
    assert.ok(html.includes('https://arxiv.org/abs/' + id), 'missing arXiv link ' + id);
  }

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
  svgs.forEach((svg, idx) => validateSvgXml(svg, `D.18 static SVG #${idx + 1}`));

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

test('UI mount, NSA block-map SVG XML, MTP slider updates, and attachPlayer distance sweep work cleanly', () => {
  const elements = new Map();
  class MockEl {
    constructor(tag = 'div') {
      this.tag = tag;
      this.children = [];
      this.listeners = {};
      this.value = '';
      this.max = '';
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
  // Initialize select defaults explicitly from selected options in HTML
  elements.get('msaSeqLen').value = '64';
  elements.get('msaWindow').value = '8';
  elements.get('msaBlock').value = '8';
  elements.get('msaTopK').value = '1';
  elements.get('msaTopK').options = ['1', '2', '4'].map(value => ({ value }));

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

  // Initial block map SVG is valid XML
  validateSvgXml(elements.get('msaBlockMap').innerHTML, 'D.18 initial NSA block map SVG');
  assert.equal(elements.get('msaMtpTotalLoss').textContent, '2.775');
  assert.match(elements.get('msaMtpTokens').textContent, /^1\.850/);

  // Update MTP controls to D=2, alpha=0.80 -> 2.440 tokens/step
  elements.get('msaMtpDepth').value = '2';
  elements.get('msaMtpAlpha').value = '0.80';
  elements.get('msaMtpDepth').fire('input');
  assert.match(elements.get('msaMtpTokens').textContent, /^2\.440/);

  // Walk all 6 attachPlayer distance sweep steps
  assert.ok(playerConfig, 'attachPlayer must be invoked');
  assert.equal(playerConfig.total(), 6);
  playerConfig.reset();
  const seenPositions = [];
  for (let i = 0; i < 6; i++) {
    playerConfig.step();
    seenPositions.push(Number(elements.get('msaNeedlePos').value));
  }
  assert.equal(seenPositions[0], 61);
  assert.equal(seenPositions[5], 1);
  assert.match(elements.get('msaCompareTable').innerHTML, /窗外无本层直连/);
  validateSvgXml(elements.get('msaBlockMap').innerHTML, 'D.18 swept NSA block map SVG');
  const topK=elements.get('msaTopK');
  topK.value='4';
  elements.get('msaSeqLen').value='16';elements.get('msaSeqLen').fire('change');
  elements.get('msaWindow').value='16';elements.get('msaWindow').fire('change');
  assert.equal(topK.value,'2');assert.equal(topK.options[2].disabled,true);
  assert.match(elements.get('msaCompareTable').innerHTML,/34 项/);
  assert.equal(playerConfig.total(),5);
  playerConfig.reset();
  const short=[];
  for(let i=0;i<5;i++){playerConfig.step();short.push(Number(elements.get('msaNeedlePos').value));}
  assert.deepEqual(short,[13,7,2,1,0]);
  elements.get('msaBlock').value='4';elements.get('msaBlock').fire('change');
  assert.equal(topK.options[2].disabled,false);
});

test('short windows skip impossible stages, sorted by distance without duplicates',()=>{
 for(const n of [16,32,64,128])for(const w of [4,8,16]){
  const stages=Lab.buildSweepStages(n,w);
  assert.equal(stages.some(s=>s.id==='just-out'),w<n);
  assert.ok(stages.every((s,i)=>s.pos>=0 && s.pos<n-1 && (!i||s.pos<stages[i-1].pos)));
 }
 assert.deepEqual(Lab.buildSweepStages(16,16).map(s=>s.pos),[13,7,2,1,0]);
 assert.deepEqual(Lab.buildSweepStages(16,8).map(s=>s.pos),[13,8,7,2,1]);
});
test('score counts separate branch reads from raw and summary storage',()=>{
 const s=Lab.simulateSequence({seqLen:128});
 assert.equal(s.nsa.summaryBytes,4096);
 assert.equal(s.nsa.summaryBytes+s.nsa.kvStorageBytes,36864);
 assert.equal(s.nsa.stepReadBytes,8192);
 const full=Lab.simulateSequence({seqLen:16,windowSize:16,topKBlocks:2});
 assert.equal(full.nsa.attnOps,34);assert.equal(full.full.kvStorageBytes,4096);
 assert.equal(full.linear.kvStorageBytes,8192);
 const tail=Lab.simulateSequence({seqLen:18,needlePos:16,windowSize:8,topKBlocks:1});
 assert.equal(tail.nsa.opsSlc,2);assert.equal(tail.nsa.attnOps,13);
 const slow=Lab.computeMtp({depth:4,acceptRate:.3,draftOverhead:.2});
 near(slow.expectedTokensPerStep,1.4251);near(slow.cycleCost,1.96);near(slow.theoreticalSpeedup,1.4251/1.96);
});
