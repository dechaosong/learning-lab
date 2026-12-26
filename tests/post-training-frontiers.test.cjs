'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const Lesson = require('../assets/lesson.js');
const Lab = require('../assets/post-training-frontiers.js');

const ROOT = path.join(__dirname, '..');
const HTML_PATH = path.join(ROOT, 'post-training-frontiers.html');
const JS_PATH = path.join(ROOT, 'assets/post-training-frontiers.js');

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b} (tol=${tol})`);

function assertUniqueIds(html) {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  const seen = new Set();
  for (const id of ids) {
    assert.ok(!seen.has(id), `Duplicate id found: ${id}`);
    seen.add(id);
  }
  assert.ok(seen.size > 20, 'Expected substantial structured IDs');
}

function assertBalancedHtml(html) {
  const stripped = html
    .replace(/<!doctype[^>]*>/i, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<svg[\s\S]*?<\/svg>/gi, '');
  const voidTags = new Set(['meta', 'link', 'input', 'br', 'hr', 'img', 'source', 'area', 'base', 'col', 'embed', 'param', 'track', 'wbr']);
  const stack = [];
  for (const m of stripped.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)(?:\s[^<>]*?)?(\/?)>/g)) {
    const [, closing, rawTag, selfClosing] = m;
    const tag = rawTag.toLowerCase();
    if (voidTags.has(tag) || selfClosing === '/') continue;
    if (!closing) {
      stack.push(tag);
    } else {
      assert.ok(stack.length > 0, `Unexpected closing tag </${tag}>`);
      const top = stack.pop();
      assert.equal(top, tag, `Mismatched HTML tag: expected </${top}>, got </${tag}>`);
    }
  }
  assert.deepEqual(stack, [], `Unclosed HTML tags: ${stack.join(', ')}`);
}

function assertValidSvgXml(svgStr, label) {
  assert.match(svgStr, /^<svg\b[^>]*viewBox="0 0 780 \d+"/, `${label}: missing 780-wide viewBox`);
  assert.ok(!/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(svgStr), `${label}: unescaped ampersand in SVG XML`);
  const stack = [];
  const cleaned = svgStr.replace(/<!--[\s\S]*?-->/g, '');
  for (const m of cleaned.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9:_-]*)(?:\s[^<>]*?)?(\/?)>/g)) {
    const [, closing, tag, selfClosing] = m;
    if (selfClosing === '/') continue;
    if (!closing) {
      stack.push(tag);
    } else {
      assert.ok(stack.length > 0, `${label}: unexpected </${tag}>`);
      const top = stack.pop();
      assert.equal(top, tag, `${label}: mismatched SVG tag </${tag}> for <${top}>`);
    }
  }
  assert.deepEqual(stack, [], `${label}: unclosed SVG tags: ${stack.join(', ')}`);
}

test('WSD 学习率调度在 Warmup、Stable 与 Decay 三段精确计算并校验非法输入', () => {
  const w50 = Lab.wsdLearningRate(50);
  assert.equal(w50.phase, 'warmup');
  close(w50.lr, 1.5e-4);
  assert.equal(w50.branchable, false);

  const s500 = Lab.wsdLearningRate(500);
  assert.equal(s500.phase, 'stable');
  close(s500.lr, 3e-4);
  assert.equal(s500.branchable, true);

  const d900 = Lab.wsdLearningRate(900, { decayType: 'linear' });
  assert.equal(d900.phase, 'decay');
  close(d900.lr, 1.65e-4);

  const dCos900 = Lab.wsdLearningRate(900, { decayType: 'cosine' });
  close(dCos900.lr, 1.65e-4);

  const dEnd = Lab.wsdLearningRate(1000, { decayType: 'linear' });
  close(dEnd.lr, 3e-5);

  assert.throws(() => Lab.wsdLearningRate(NaN), RangeError);
});

test('Overlong 软惩罚、组内优势与 GSPO 序列几何平均比率精确无误', () => {
  close(Lab.overlongPenalty(12, 20, 5), 0);
  close(Lab.overlongPenalty(15, 20, 5), 0);
  close(Lab.overlongPenalty(18, 20, 5), -0.6);
  close(Lab.overlongPenalty(20, 20, 5), -1.0);
  close(Lab.overlongPenalty(25, 20, 5), -1.0);
  close(Lab.overlongPenalty(18, 20, 0), 0);
  close(Lab.overlongPenalty(21, 20, 0), -1.0);
  assert.throws(() => Lab.overlongPenalty(-1, 20, 5), RangeError);

  const adv = Lab.groupAdvantages([1, 1, 1, 0]);
  close(adv.mean, 0.75);
  close(adv.std, Math.sqrt(3) / 4);
  close(adv.advantages[3], -Math.sqrt(3));
  assert.equal(adv.zeroVariance, false);

  const zeroAdv = Lab.groupAdvantages([0, 0, 0, 0]);
  assert.equal(zeroAdv.zeroVariance, true);
  assert.deepEqual(zeroAdv.advantages, [0, 0, 0, 0]);
  assert.throws(() => Lab.groupAdvantages([]), RangeError);

  close(Lab.sequenceImportanceRatio([1, 1, 1, 16]), 2.0);
  assert.throws(() => Lab.sequenceImportanceRatio([1, 0]), RangeError);
  assert.throws(() => Lab.sequenceImportanceRatio([]), RangeError);
});

test('GRPO vs DAPO vs GSPO 四项核心机制差异全部可精确复算', () => {
  const grpo = Lab.evaluateBatch({ algo: 'grpo', epsLow: 0.20, epsHigh: 0.20, lCache: 0 });
  assert.equal(grpo.rows[0].exploreTokenClipped, true, 'GRPO symmetric 1.20 should clip R1 explore token ρ=1.24');
  close(grpo.rows[3].appliedShare, 0.25);

  const dapo = Lab.evaluateBatch({ algo: 'dapo', epsLow: 0.20, epsHigh: 0.28, lCache: 5 });
  assert.equal(dapo.rows[0].exploreTokenClipped, false, 'DAPO Clip-Higher 1.28 should keep R1 explore token active');
  close(dapo.rows[2].overlongPenalty, -0.6);
  close(dapo.rows[2].finalReward, 0.4);
  close(dapo.rows[3].appliedShare, 16 / 50);
  close(dapo.rows[0].perTokenWeight, 1 / 50);
  close(dapo.rows[3].perTokenWeight, 1 / 50);

  const allWrongDapo = Lab.evaluateBatch({ algo: 'dapo', groupMode: 'all_wrong', lCache: 5 });
  assert.equal(allWrongDapo.dynamicFiltered, true);
  close(allWrongDapo.totalObjective, 0);
  const allCorrect = Lab.evaluateBatch({algo:'dapo', groupMode:'all_correct', lCache:5});
  assert.deepEqual(allCorrect.rows.map(r=>r.finalReward), [1,1,0.4,0.8]);
  assert.equal(allCorrect.dynamicFiltered,true);
  assert.equal(allCorrect.totalObjective,0);

  const gspo = Lab.evaluateBatch({ algo: 'gspo', epsLow: 0.20, epsHigh: 0.28, moeSpike: 2.60, lCache: 0 });
  assert.ok(gspo.rows[1].seqRatio > 1.05 && gspo.rows[1].seqRatio < 1.15, 'GSPO sequence ratio should smooth 2.60 MoE spike');
  assert.equal(gspo.rows[1].seqClipped, false);
  assert.equal(gspo.rows[1].moeSpikeTokenClipped, true, 'At token level 2.60 would have clipped');
});

test('DAPO signed rewards, counterexample, rescaling and GSPO thresholds',()=>{
  const q=Lab.evaluateBatch({}),raw=Lab.evaluateBatch({rewardScale:'raw'}),half=Lab.evaluateBatch({rewardScale:'half'});
  assert.deepEqual(q.rows.map(r=>r.correct),[1,1,1,0]);
  assert.deepEqual(q.rows.map(r=>r.finalReward),[1,1,.4,-1.2]);
  close(q.effectiveStats.mean,.3);close(q.effectiveStats.std,.9);close(q.rows[2].advantage,1/9);
  close(q.totalObjective,-.20408888888888888);
  close(raw.rows[2].advantage,-.15/Math.sqrt(.2475));
  q.rows.forEach((r,i)=>close(r.advantage,half.rows[i].advantage));
  const paper=Lab.evaluateBatch({algo:'gspo',epsLow:.0003,epsHigh:.0004});
  assert.equal(paper.rows[1].seqClipped,true);
  close(paper.rows[1].contribution,1.0004/Math.sqrt(3)/4);
  for(const groupMode of ['all_correct','all_wrong']){
    const f=Lab.evaluateBatch({groupMode});
    assert.ok(f.rows.every(r=>r.contribution===0&&r.appliedShare===0));
  }
});

test('JS 源码不含禁用 API（fetch / Math.random / 裸 setTimeout / setInterval）', () => {
  const src = fs.readFileSync(JS_PATH, 'utf8');
  assert.ok(!/\bfetch\s*\(/.test(src), 'Forbidden fetch call');
  assert.ok(!/\bMath\.random\s*\(/.test(src), 'Forbidden Math.random call');
  assert.ok(!/\bsetTimeout\s*\(/.test(src), 'Forbidden raw setTimeout');
  assert.ok(!/\bsetInterval\s*\(/.test(src), 'Forbidden raw setInterval');
  assert.match(src, /Lesson\.attachPlayer/);
});

test('HTML 结构、唯一 ID、标签配对、权威引用、内联 SVG XML 与全部练习答案均合法', () => {
  const html = fs.readFileSync(HTML_PATH, 'utf8');
  assert.match(html, /data-chapter="E\.19"/);
  assert.match(html, /class="lesson-shell"/);
  assert.match(html, /id="lessonNav"/);
  assert.match(html, /id="main-content"/);
  assert.match(html, /id="chapterPagination"/);
  assert.match(html, /<footer\b/);
  assert.match(html, /<link rel="stylesheet" href="assets\/lesson\.css">/);
  assert.match(html, /<script src="assets\/curriculum\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);
  assert.match(html, /<script src="assets\/lesson\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);
  assert.match(html, /<script src="assets\/post-training-frontiers\.js"><\/script>/);
  assert.match(html, /https:\/\/arxiv\.org\/abs\/2503\.14476/);
  assert.match(html, /https:\/\/arxiv\.org\/abs\/2507\.18071/);

  assertUniqueIds(html);
  assertBalancedHtml(html);

  const staticSvgs = html.match(/<svg[\s\S]*?<\/svg>/g) || [];
  assert.ok(staticSvgs.length >= 3, 'Expected at least 3 static inline SVGs');
  staticSvgs.forEach((svg, idx) => assertValidSvgXml(svg, `static SVG #${idx + 1}`));

  const dynRatioSvg = Lab.renderRatioSvg(Lab.evaluateBatch({ algo: 'dapo' }));
  const dynWsdSvg = Lab.renderWsdSvg(900, 'linear');
  assertValidSvgXml(dynRatioSvg, 'dynamic ratio SVG');
  assertValidSvgXml(dynWsdSvg, 'dynamic WSD SVG');

  const numericForms = [...html.matchAll(/<form\b[^>]*class="quiz numeric-exercise"[^>]*>/g)].map(m => m[0]);
  const choiceForms = [...html.matchAll(/<form\b[^>]*class="quiz choice-exercise"[^>]*>[\s\S]*?<\/form>/g)].map(m => m[0]);
  assert.ok(numericForms.length + choiceForms.length >= 4, 'Must have at least 4 exercises');

  for (const tag of numericForms) {
    const ans = Number(tag.match(/data-answer="([^"]+)"/)[1]);
    const tol = Number(tag.match(/data-tolerance="([^"]+)"/)[1]);
    assert.equal(Lesson.checkNumber(String(ans), ans, tol, 0).correct, true);
    assert.equal(Lesson.checkNumber(String(ans + tol * 0.5), ans, tol, 0).correct, true);
    assert.equal(Lesson.checkNumber(String(ans + Math.max(1, tol * 20)), ans, tol, 0).correct, false);
  }
  for (const block of choiceForms) {
    const ans = block.match(/data-answer="([^"]+)"/)[1];
    assert.match(block, /data-explanation="[^"]+"/);
    assert.match(block, /<details>/);
    assert.match(block, new RegExp(`value="${ans}"`));
  }
});

test('UI 挂载渲染与 Lesson.attachPlayer 4 幕动画步进在隔离 DOM 中正常运行', () => {
  class FakeEl {
    constructor(id, value = '') {
      this.id = id;
      this.value = value;
      this.innerHTML = '';
      this.textContent = '';
      this.events = {};
      this.classes = new Set();
      this.classList = {
        toggle: (cls, force) => {
          if (force) this.classes.add(cls);
          else this.classes.delete(cls);
        }
      };
      this.pills = [];
    }
    addEventListener(type, fn) { (this.events[type] ??= []).push(fn); }
    dispatch(type) { (this.events[type] || []).forEach(fn => fn({ target: this })); }
    querySelectorAll() { return this.pills; }
  }

  const els = {
    ptfPaper: new FakeEl('ptfPaper'),
    ptfRewardScale: new FakeEl('ptfRewardScale', 'signed'),
    ptfAlgo: new FakeEl('ptfAlgo', 'dapo'),
    ptfGroupMode: new FakeEl('ptfGroupMode', 'informative'),
    ptfEpsLow: new FakeEl('ptfEpsLow', '0.20'),
    ptfEpsHigh: new FakeEl('ptfEpsHigh', '0.28'),
    ptfMoeSpike: new FakeEl('ptfMoeSpike', '2.60'),
    ptfLCache: new FakeEl('ptfLCache', '5'),
    ptfWsdStep: new FakeEl('ptfWsdStep', '900'),
    ptfWsdDecay: new FakeEl('ptfWsdDecay', 'linear'),
    ptfEpsLowVal: new FakeEl('ptfEpsLowVal'),
    ptfEpsHighVal: new FakeEl('ptfEpsHighVal'),
    ptfMoeSpikeVal: new FakeEl('ptfMoeSpikeVal'),
    ptfWsdStepVal: new FakeEl('ptfWsdStepVal'),
    ptfReadout: new FakeEl('ptfReadout'),
    ptfDiagnosis: new FakeEl('ptfDiagnosis'),
    ptfRows: new FakeEl('ptfRows'),
    ptfRatioSvg: new FakeEl('ptfRatioSvg'),
    ptfWsdSvg: new FakeEl('ptfWsdSvg'),
    ptfWsdReadout: new FakeEl('ptfWsdReadout'),
    ptfReset: new FakeEl('ptfReset'),
    ptfStageStrip: new FakeEl('ptfStageStrip')
  };
  els.ptfStageStrip.pills = [new FakeEl('p0'), new FakeEl('p1'), new FakeEl('p2'), new FakeEl('p3')];

  let playerOpts = null;
  const calls = [];
  const ctx = {
    document: { getElementById: id => els[id] || null },
    Lesson: {
      attachPlayer(opts) {
        playerOpts = opts;
        return { play() {}, stop() { calls.push('stop'); }, sync() { calls.push('sync'); } };
      }
    }
  };
  ctx.globalThis = ctx;

  vm.runInNewContext(fs.readFileSync(JS_PATH, 'utf8'), ctx);

  assert.match(els.ptfReadout.innerHTML, /DAPO/);
  assert.match(els.ptfWsdReadout.innerHTML, /1\.65/);
  assertValidSvgXml(els.ptfRatioSvg.innerHTML, 'mounted ratio SVG');
  assertValidSvgXml(els.ptfWsdSvg.innerHTML, 'mounted WSD SVG');

  assert.ok(playerOpts, 'Expected Lesson.attachPlayer to be called');
  assert.equal(playerOpts.total, 4);
  assert.equal(playerOpts.current(), 0);
  for (let i = 0; i < 4; i++) {
    playerOpts.step();
    assert.equal(playerOpts.current(), i + 1);
    assertValidSvgXml(els.ptfRatioSvg.innerHTML, `scene ${i + 1} ratio SVG`);
  }
  assert.equal(els.ptfAlgo.value, 'gspo');
  assert.match(els.ptfRows.innerHTML, /1\.115566/);
  els.ptfAlgo.value = 'dapo';
  els.ptfAlgo.dispatch('change');
  els.ptfGroupMode.value = 'all_correct';
  els.ptfGroupMode.dispatch('change');
  assert.equal((els.ptfRows.innerHTML.match(/已过滤，无贡献/g) || []).length, 4);
  assert.match(els.ptfRatioSvg.innerHTML, /已过滤 · 权重 0%/);
  assert.equal((els.ptfRows.innerHTML.match(/· 正确/g) || []).length, 4);
  els.ptfGroupMode.value='all_wrong';els.ptfGroupMode.dispatch('change');
  assert.equal((els.ptfRows.innerHTML.match(/· 错误/g) || []).length, 4);
  els.ptfAlgo.value='grpo';els.ptfAlgo.dispatch('change');
  els.ptfGroupMode.value='informative';els.ptfEpsHigh.value='0.38';els.ptfMoeSpike.value='1';
  els.ptfMoeSpike.dispatch('input');
  assert.match(els.ptfReadout.innerHTML,/自定义/);
  assert.match(els.ptfDiagnosis.textContent,/非对称.*1\.3800.*软罚已关闭.*1\.00，未触发/);
  assert.doesNotMatch(els.ptfRows.innerHTML,/缓冲带/);
  els.ptfMoeSpike.value='2.60';els.ptfPaper.dispatch('click');
  assert.match(els.ptfDiagnosis.textContent,/1\.0004.*整条触发裁剪/);
  assert.equal(playerOpts.current(),0);
  assert.deepEqual(calls,['sync','sync','sync','sync','sync','stop','sync']);
  calls.length=0;
  els.ptfReset.dispatch('click');
  assert.equal(els.ptfWsdStep.value, '900');
  assert.equal(els.ptfWsdDecay.value, 'linear');
  assert.deepEqual(calls,['stop','sync']);
  assert.equal(playerOpts.current(),0);
  assert.match(els.ptfRows.innerHTML, /1\.090904/);
  assert.equal(els.ptfAlgo.value, 'dapo');
});
