'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const Lesson = require('../assets/lesson.js');
const Lab = require('../assets/modern-serving-systems.js');

const ROOT = path.join(__dirname, '..');
const HTML_PATH = path.join(ROOT, 'modern-serving-systems.html');
const JS_PATH = path.join(ROOT, 'assets/modern-serving-systems.js');

const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b} (tol=${tol})`);

function assertUniqueIds(html) {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  const seen = new Set();
  for (const id of ids) {
    assert.ok(!seen.has(id), `Duplicate id found: ${id}`);
    seen.add(id);
  }
  assert.ok(seen.size > 15, 'Expected substantial structured IDs');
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

test('Roofline 拐点、KV 传输耗时与 EAGLE-3 投机加速比公式精确无误', () => {
  close(Lab.computeRidgePoint(300, 2.0), 150);
  close(Lab.computeRidgePoint(989, 3.35), 989 / 3.35);
  assert.throws(() => Lab.computeRidgePoint(0, 2.0), RangeError);
  assert.throws(() => Lab.computeRidgePoint(300, -1), RangeError);

  // 4000 tokens * 125000 B (0.125 MB SI) = 500 MB = 0.5 GB -> 0.5 / 40 s = 12.5 ms
  close(Lab.kvTransferTimeMs(4000, 125000, 40), 12.5);
  assert.throws(() => Lab.kvTransferTimeMs(4000, 125000, 0), RangeError);

  const spec = Lab.speculativeSpeedup(10, 2, 12, 2.5);
  close(spec.emitted, 3.5);
  close(spec.cycleMs, 14);
  close(spec.effectiveTpotMs, 4);
  close(spec.speedup, 2.5);
  assert.throws(() => Lab.speculativeSpeedup(0, 2, 12, 2.5), RangeError);
});

test('B=1 Decode 为显存带宽受限、Prefill 为算力受限；四种调度模式物理趋势正确', () => {
  const colo = Lab.evaluateServing({ modelId: '7b', hardwareId: 'h100', batchSize: 1, promptLength: 2048, mode: 'colocated' });
  assert.equal(colo.decode.regime, 'memory_bound');
  assert.equal(colo.prefill.regime, 'compute_bound');
  assert.ok(colo.decode.ai < 2, 'B=1 BF16 Decode AI should be ~1 FLOPs/B');
  assert.ok(colo.prefill.ai > colo.ridge, 'Prefill AI should exceed hardware ridge point');
  assert.ok(colo.spikeTpotMs > colo.steadyTpotMs * 5, 'Colocated prefill causes major TPOT spike');

  const chunked = Lab.evaluateServing({ modelId: '7b', hardwareId: 'h100', batchSize: 1, promptLength: 2048, mode: 'chunked' });
  assert.ok(chunked.spikeTpotMs < colo.spikeTpotMs, 'Chunked prefill reduces TPOT spike');

  const pdFast = Lab.evaluateServing({ modelId: '7b', hardwareId: 'h100', batchSize: 32, promptLength: 4096, mode: 'pd_mooncake', netBwGbs: 40 });
  close(pdFast.spikeTpotMs, pdFast.steadyTpotMs);
  assert.ok(pdFast.kvTransferMs < 20, '400G RDMA transfers 4K 7B KV in ~13 ms');

  const pdSlow = Lab.evaluateServing({ modelId: '7b', hardwareId: 'h100', batchSize: 32, promptLength: 4096, mode: 'pd_mooncake', netBwGbs: 1 });
  assert.ok(pdSlow.kvTransferMs > 500, '10G Ethernet makes KV transfer huge bottleneck');
  assert.ok(pdSlow.ttftMs > pdFast.ttftMs + 400);

  const eagleLowB = Lab.evaluateServing({ modelId: '7b', hardwareId: 'h100', batchSize: 1, promptLength: 1024, mode: 'eagle3' });
  const eagleHighB = Lab.evaluateServing({ modelId: '7b', hardwareId: 'h100', batchSize: 128, promptLength: 1024, mode: 'eagle3' });
  assert.ok(eagleLowB.decodeSpeedupVsBaseline > 2.5, 'EAGLE-3 shines at low B memory-bound regime');
  assert.ok(eagleHighB.decodeSpeedupVsBaseline < eagleLowB.decodeSpeedupVsBaseline, 'EAGLE-3 speedup narrows as high B hits compute ceiling');
});

test('JS 源码不含禁用 API（fetch / Math.random / 裸 setTimeout / setInterval）', () => {
  const src = fs.readFileSync(JS_PATH, 'utf8');
  assert.ok(!/\bfetch\s*\(/.test(src), 'Forbidden fetch call');
  assert.ok(!/\bMath\.random\s*\(/.test(src), 'Forbidden Math.random call');
  assert.ok(!/\bsetTimeout\s*\(/.test(src), 'Forbidden raw setTimeout');
  assert.ok(!/\bsetInterval\s*\(/.test(src), 'Forbidden raw setInterval');
  assert.match(src, /Lesson\.attachPlayer/);
});

test('HTML 结构、唯一 ID、标签配对、三篇 2025 权威引用、所有 SVG 与练习答案合法', () => {
  const html = fs.readFileSync(HTML_PATH, 'utf8');
  assert.match(html, /data-chapter="I\.13"/);
  assert.match(html, /class="lesson-shell"/);
  assert.match(html, /id="lessonNav"/);
  assert.match(html, /id="main-content"/);
  assert.match(html, /id="chapterPagination"/);
  assert.match(html, /<footer\b/);
  assert.match(html, /<link rel="stylesheet" href="assets\/lesson\.css">/);
  assert.match(html, /<script src="assets\/curriculum\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);
  assert.match(html, /<script src="assets\/lesson\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);
  assert.match(html, /<script src="assets\/modern-serving-systems\.js"><\/script>/);
  assert.match(html, /https:\/\/arxiv\.org\/abs\/2407\.00079/);
  assert.match(html, /https:\/\/arxiv\.org\/abs\/2503\.01840/);
  assert.match(html, /https:\/\/arxiv\.org\/abs\/2409\.19256/);

  assertUniqueIds(html);
  assertBalancedHtml(html);

  const staticSvgs = html.match(/<svg[\s\S]*?<\/svg>/g) || [];
  assert.ok(staticSvgs.length >= 2, 'Expected at least 2 static inline SVGs');
  staticSvgs.forEach((svg, idx) => assertValidSvgXml(svg, `static SVG #${idx + 1}`));

  for (const mode of ['colocated', 'chunked', 'pd_mooncake', 'eagle3']) {
    const res = Lab.evaluateServing({ mode, batchSize: 16, promptLength: 2048 });
    assertValidSvgXml(Lab.renderRooflineSvg(res), `dynamic Roofline SVG (${mode})`);
    assertValidSvgXml(Lab.renderTimelineSvg(res), `dynamic Timeline SVG (${mode})`);
  }

  const numericForms = [...html.matchAll(/<form\b[^>]*class="quiz numeric-exercise"[^>]*>/g)].map(m => m[0]);
  const choiceForms = [...html.matchAll(/<form\b[^>]*class="quiz choice-exercise"[^>]*>[\s\S]*?<\/form>/g)].map(m => m[0]);
  assert.ok(numericForms.length + choiceForms.length >= 4, 'Must have at least 4 exercises');

  for (const tag of numericForms) {
    const ans = Number(tag.match(/data-answer="([^"]+)"/)[1]);
    const tol = Number(tag.match(/data-tolerance="([^"]+)"/)[1]);
    assert.equal(Lesson.checkNumber(String(ans), ans, tol, 0).correct, true);
    assert.equal(Lesson.checkNumber(String(ans + Math.max(5, tol * 20)), ans, tol, 0).correct, false);
  }
  for (const block of choiceForms) {
    const ans = block.match(/data-answer="([^"]+)"/)[1];
    assert.match(block, /data-explanation="[^"]+"/);
    assert.match(block, /<details>/);
    assert.match(block, new RegExp(`value="${ans}"`));
  }
});

test('UI 挂载与 Lesson.attachPlayer 5 阶段 Roofline 动画步进正常', () => {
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
    mssModel: new FakeEl('mssModel', '7b'),
    mssHardware: new FakeEl('mssHardware', 'h100'),
    mssBatch: new FakeEl('mssBatch', '1'),
    mssPrompt: new FakeEl('mssPrompt', '2048'),
    mssMode: new FakeEl('mssMode', 'colocated'),
    mssNetBw: new FakeEl('mssNetBw', '40'),
    mssBatchVal: new FakeEl('mssBatchVal'),
    mssPromptVal: new FakeEl('mssPromptVal'),
    mssReadout: new FakeEl('mssReadout'),
    mssSummary: new FakeEl('mssSummary'),
    mssRooflineSvg: new FakeEl('mssRooflineSvg'),
    mssTimelineSvg: new FakeEl('mssTimelineSvg'),
    mssMetricsRows: new FakeEl('mssMetricsRows'),
    mssReset: new FakeEl('mssReset'),
    mssStageStrip: new FakeEl('mssStageStrip')
  };
  els.mssStageStrip.pills = Array.from({ length: 5 }, (_, i) => new FakeEl(`p${i}`));

  let playerOpts = null;
  const updates = [];
  const ctx = {
    document: { getElementById: id => els[id] || null },
    Lesson: {
      attachPlayer(opts) {
        playerOpts = opts;
        return { play() {}, stop() { updates.push('stop'); }, sync() { updates.push(opts.current()); } };
      }
    }
  };
  ctx.globalThis = ctx;

  vm.runInNewContext(fs.readFileSync(JS_PATH, 'utf8'), ctx);

  assert.match(els.mssReadout.innerHTML, /295\.2/);
  assertValidSvgXml(els.mssRooflineSvg.innerHTML, 'mounted Roofline SVG');
  assertValidSvgXml(els.mssTimelineSvg.innerHTML, 'mounted Timeline SVG');

  assert.ok(playerOpts, 'Expected Lesson.attachPlayer call');
  assert.equal(playerOpts.total, 5);
  for (let i = 0; i < 5; i++) {
    playerOpts.step();
    assert.equal(playerOpts.current(), i + 1);
    assertValidSvgXml(els.mssRooflineSvg.innerHTML, `stage ${i + 1} Roofline SVG`);
    assertValidSvgXml(els.mssTimelineSvg.innerHTML, `stage ${i + 1} Timeline SVG`);
  }
  assert.equal(els.mssBatch.value, '128');
  assert.equal(els.mssMode.value, 'eagle3');
  els.mssReset.dispatch('click');
  assert.deepEqual(updates, ['stop', 0]);
  playerOpts.step();
  playerOpts.step();
  els.mssReset.dispatch('click');
  assert.deepEqual(updates.slice(-2), ['stop', 0]);
  assert.equal(els.mssBatch.value, '1');
  assert.equal(els.mssMode.value, 'colocated');
});

test('分块保留对角线、历史键和不足 512 的尾块，只对新请求求算量和', () => {
  for (const modelId of ['7b', '70b']) {
    for (const length of [256, 512, 513, 1024, 4000, 8192]) {
      const r = Lab.evaluateServing({ modelId, promptLength: length, mode: 'chunked' });
      assert.equal(r.chunks.length, Math.ceil(length / 512));
      assert.equal(Lab.renderTimelineSvg(r).match(/>P\d+<\/text>/g).length, r.chunks.length);
      assert.equal(r.chunks.reduce((n, c) => n + c.count, 0), length);
      assert.equal(r.chunks.reduce((n, c) => n + c.pairs, 0), length * (length + 1) / 2);
      assert.equal(r.chunks.reduce((n, c) => n + c.promptFlops, 0), r.prefill.flops);
      close(r.ttftMs, r.chunks.reduce((n, c) => n + c.timeMs, 0));
      close(r.spikeTpotMs, Math.max(...r.chunks.map(c => c.timeMs)));
      if (length === 513) assert.equal(r.chunks[1].pairs, 513);
    }
  }
  close(Lab.evaluateServing({ promptLength: 4000 }).rawKvTransferMs, 13.1072);
  const last = Lab.evaluateServing(Lab.ANIMATION_REGIMES.at(-1));
  assert.ok(last.decode.ai < last.ridge && last.eagleVerify.ai > last.ridge);
});

test('每卡权重和 KV 驻留量独立于带宽，PD 每端各需一组卡', () => {
  for (const [modelId, shards, weight, kv] of [['7b',1,14e9,131072],['70b',4,140e9,327680]]) {
    for (const mode of ['colocated','chunked','pd_mooncake','eagle3']) {
      for (const batchSize of [1,32,128]) for (let promptLength=512; promptLength<=8192; promptLength+=512) {
        const r = Lab.evaluateServing({modelId,batchSize,promptLength,mode});
        const cap = r.capacity;
        const base = (weight + batchSize * promptLength * kv) / shards;
        assert.equal(cap.perCardBytes, base);
        assert.equal(cap.prefillCardBytes, (weight + promptLength * kv) / shards);
        assert.equal(cap.requiredBytes, base + (mode === 'eagle3' ? 0 : promptLength * kv / shards));
        assert.equal(cap.exceeded, cap.requiredBytes > 80e9);
        assert.equal(cap.cards, shards * (mode === 'pd_mooncake' ? 2 : 1));
        assert.equal(r.chunks.reduce((n, row) => n + row.pairs, 0), promptLength*(promptLength+1)/2);
        if (cap.exceeded) {
          assert.match(Lab.renderTimelineSvg(r), /超容量/);
          assert.match(Lab.renderRooflineSvg(r), /超容量/);
          assert.match(r.summary, /超容量/);
        }
      }
    }
  }
  for (const hardwareId of ['teaching','workstation']) {
    const r = Lab.evaluateServing({hardwareId, batchSize:128, promptLength:8192});
    assert.equal(r.capacity.exceeded,null);
    assert.match(Lab.renderTimelineSvg(r), /容量未核/);
  }
});

test('平均摊销不能给出投机单次间隔，保留可复算的轮次时长', () => {
  const [colo,eagle] = Lab.ANIMATION_REGIMES.map(Lab.evaluateServing);
  close(colo.maxItlMs,34.362418);
  close(eagle.eagleSpec.cycleMs,4.985158);
  close(eagle.steadyTpotMs,1.246289);
  assert.equal(eagle.maxItlMs,null);
  assert.equal(eagle.spikeTpotMs,null);
  assert.match(eagle.summary,/最长间隔未估算/);
});
