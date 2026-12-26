'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const Lesson = require('../assets/lesson.js');
const Lab = require('../assets/context-engineering-protocols.js');

const ROOT = path.join(__dirname, '..');
const HTML_PATH = path.join(ROOT, 'context-engineering-protocols.html');
const JS_PATH = path.join(ROOT, 'assets/context-engineering-protocols.js');

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b} (tol=${tol})`);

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

test('单轮 KV 前缀缓存命中率计算与非法参数防护', () => {
  close(Lab.computePrefixCacheHit(2000, 2500), 0.8);
  close(Lab.computePrefixCacheHit(0, 1500), 0);
  close(Lab.computePrefixCacheHit(3000, 2500), 1.0);
  assert.throws(() => Lab.computePrefixCacheHit(100, 0), RangeError);
  assert.throws(() => Lab.computePrefixCacheHit(-1, 1000), RangeError);
});

test('16 轮 12K 预算下三种策略的窗口、缓存命中、约束留存与验收结果精确可复现', () => {
  const [full, naive, eng] = Lab.compareAllStrategies(12000, 'progressive');

  assert.equal(full.history.length, 16);
  assert.equal(full.taskPassed, false, 'Full stuffing must fail under 12K budget due to sliding evictions');
  assert.equal(full.finalTurn.c1Present, false);
  assert.equal(full.finalTurn.c2Present, false);
  assert.ok(full.evictions > 0);

  assert.equal(naive.taskPassed, false, 'Naive periodic summarization must fail after dropping C2');
  assert.ok(naive.peakTokens < full.peakTokens, 'Naive summary lowers peak tokens yet fails correctness');
  assert.equal(naive.finalTurn.c1Present, true);
  assert.equal(naive.finalTurn.c2Present, false);
  assert.equal(naive.compactions, 3);
  assert.match(naive.history[7].eventNote, /二次压缩.*C2/);
  assert.match(naive.history[11].eventNote, /第三次.*C2 仍缺失/);
  assert.doesNotMatch(naive.history[15].eventNote, /重写摘要|压缩自由摘要/);

  assert.equal(eng.taskPassed, true, 'Context engineering must pass independent verification');
  assert.equal(eng.finalTurn.c1Present, true);
  assert.equal(eng.finalTurn.c2Present, true);
  assert.equal(eng.peakTokens, 7100);
  assert.equal(eng.offloadedTokens, 3 * (4000 - 240));
  assert.ok(eng.weightedCacheHitRate > 0.80, `Expected >80% cache hit rate, got ${eng.weightedCacheHitRate}`);
  assert.ok(eng.weightedCacheHitRate > naive.weightedCacheHitRate);
  assert.ok(eng.weightedCacheHitRate > full.weightedCacheHitRate);
});

test('全量预载 30 个工具且收紧预算至 8K 时，上下文工程触发保真压缩仍保住两条硬约束', () => {
  const tight = Lab.simulateTrace({ strategy: 'context_engineering', budget: 8000, toolMode: 'bloated' });
  assert.ok(tight.compactions >= 1, 'Expected fidelity-preserving compaction when static tool schemas bloat tight 8K window');
  assert.equal(tight.taskPassed, true, 'Pinned C1 & C2 must survive fidelity compaction');
  assert.ok(tight.peakTokens <= 8000);
});

test('JS 源码不含禁用 API（fetch / Math.random / 裸 setTimeout / setInterval）', () => {
  const src = fs.readFileSync(JS_PATH, 'utf8');
  assert.ok(!/\bfetch\s*\(/.test(src), 'Forbidden fetch call');
  assert.ok(!/\bMath\.random\s*\(/.test(src), 'Forbidden Math.random call');
  assert.ok(!/\bsetTimeout\s*\(/.test(src), 'Forbidden raw setTimeout');
  assert.ok(!/\bsetInterval\s*\(/.test(src), 'Forbidden raw setInterval');
  assert.match(src, /Lesson\.attachPlayer/);
});

test('HTML 结构、唯一 ID、标签配对、MCP 规范链接、内联 SVG 与全部练习答案均合法', () => {
  const html = fs.readFileSync(HTML_PATH, 'utf8');
  assert.match(html, /data-chapter="G\.18"/);
  assert.match(html, /class="lesson-shell"/);
  assert.match(html, /id="lessonNav"/);
  assert.match(html, /id="main-content"/);
  assert.match(html, /id="chapterPagination"/);
  assert.match(html, /<footer\b/);
  assert.match(html, /<link rel="stylesheet" href="assets\/lesson\.css">/);
  assert.match(html, /<script src="assets\/curriculum\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);
  assert.match(html, /<script src="assets\/lesson\.js(?:\?v=[a-f0-9]{12})?"><\/script>/);
  assert.match(html, /<script src="assets\/context-engineering-protocols\.js"><\/script>/);
  assert.match(html, /https:\/\/modelcontextprotocol\.io\/specification\/2025-11-25/);

  assertUniqueIds(html);
  assertBalancedHtml(html);

  const staticSvgs = html.match(/<svg[\s\S]*?<\/svg>/g) || [];
  assert.ok(staticSvgs.length >= 2, 'Expected at least 2 static inline SVGs');
  staticSvgs.forEach((svg, idx) => assertValidSvgXml(svg, `static SVG #${idx + 1}`));

  const dynSvg = Lab.renderWindowSvg(Lab.simulateTrace({ strategy: 'context_engineering' }), 15);
  assertValidSvgXml(dynSvg, 'dynamic context window SVG');

  const numericForms = [...html.matchAll(/<form\b[^>]*class="quiz numeric-exercise"[^>]*>/g)].map(m => m[0]);
  const choiceForms = [...html.matchAll(/<form\b[^>]*class="quiz choice-exercise"[^>]*>[\s\S]*?<\/form>/g)].map(m => m[0]);
  assert.ok(numericForms.length + choiceForms.length >= 4, 'Must have at least 4 exercises');

  for (const tag of numericForms) {
    const ans = Number(tag.match(/data-answer="([^"]+)"/)[1]);
    const tol = Number(tag.match(/data-tolerance="([^"]+)"/)[1]);
    assert.equal(Lesson.checkNumber(String(ans), ans, tol, 0).correct, true);
    assert.equal(Lesson.checkNumber(String(ans + Math.max(10, tol * 20)), ans, tol, 0).correct, false);
  }
  for (const block of choiceForms) {
    const ans = block.match(/data-answer="([^"]+)"/)[1];
    assert.match(block, /data-explanation="[^"]+"/);
    assert.match(block, /<details>/);
    assert.match(block, new RegExp(`value="${ans}"`));
  }
});

test('UI 挂载与 Lesson.attachPlayer 16 轮逐轮动画步进正常', () => {
  class FakeEl {
    constructor(id, value = '') {
      this.id = id;
      this.value = value;
      this.innerHTML = '';
      this.textContent = '';
      this.dataset = {};
      this.events = {};
    }
    addEventListener(type, fn) { (this.events[type] ??= []).push(fn); }
    dispatch(type) { (this.events[type] || []).forEach(fn => fn({ target: this })); }
  }

  const els = {
    cepStrategy: new FakeEl('cepStrategy', 'context_engineering'),
    cepBudget: new FakeEl('cepBudget', '12000'),
    cepToolMode: new FakeEl('cepToolMode', 'progressive'),
    cepTurn: new FakeEl('cepTurn', '16'),
    cepBudgetVal: new FakeEl('cepBudgetVal'),
    cepTurnVal: new FakeEl('cepTurnVal'),
    cepReadout: new FakeEl('cepReadout'),
    cepEvent: new FakeEl('cepEvent'),
    cepVerdict: new FakeEl('cepVerdict'),
    cepWindowSvg: new FakeEl('cepWindowSvg'),
    cepCompareRows: new FakeEl('cepCompareRows'),
    cepReset: new FakeEl('cepReset')
  };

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

  assert.equal(els.cepVerdict.dataset.state, 'pass');
  assertValidSvgXml(els.cepWindowSvg.innerHTML, 'mounted window SVG');
  assert.match(els.cepCompareRows.innerHTML, /通过 PASS/);
  assert.match(els.cepCompareRows.innerHTML, /失败 FAIL/);

  assert.ok(playerOpts, 'Expected attachPlayer call');
  assert.equal(playerOpts.total, 16);
  playerOpts.reset();
  for (let i = 1; i <= 16; i++) {
    playerOpts.step();
    assert.equal(playerOpts.current(), i);
    assert.equal(els.cepTurn.value, String(i));
  }
  els.cepStrategy.value = 'naive_summary';
  els.cepStrategy.dispatch('change');
  assert.equal(els.cepVerdict.dataset.state, 'fail');
  playerOpts.reset();
  playerOpts.step();
  assert.match(els.cepReadout.innerHTML,/C2 待提出/);
  els.cepReset.dispatch('click');
  assert.deepEqual(calls.slice(-2),['stop','sync']);
  assert.equal(playerOpts.current(),16);
  assert.equal(els.cepStrategy.value, 'context_engineering');
  assert.equal(els.cepVerdict.dataset.state, 'pass');
});

test('窗口溢出和交付验收各自保留证据',()=>{
 const sim=Lab.simulateTrace({strategy:'full_stuff',budget:8000,toolMode:'bloated'});
 assert.deepEqual(sim.history.filter(t=>t.overflow).map(t=>[t.turn,t.overflow]),[[4,200],[8,200],[12,200]]);
 assert.equal(Lab.renderWindowSvg(sim,15).match(/>\+200</g).length,3);
 const [full,summary,eng]=Lab.compareAllStrategies(12000,'progressive');
 assert.deepEqual([full.peakTokens,summary.peakTokens,eng.contextPassed],[11920,3630,true]);
 for(const fault of ['complete','missing','over','write']){
  assert.equal(Lab.verifyDelivery(Lab.sampleDelivery(fault)).passed,fault==='complete');
 }
 const delivery=Lab.sampleDelivery('complete');
 delivery.charges=[300,200];
 assert.equal(Lab.verifyDelivery(delivery).passed,true);
 delivery.rollback=['  '];
 assert.equal(Lab.verifyDelivery(delivery).passed,false);
});
