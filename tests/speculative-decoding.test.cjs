const test = require('node:test');
const assert = require('node:assert/strict');
const { allocation, replay } = require('../assets/speculative-decoding.js');
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, a + ' vs ' + b);

test('接受阈值和拒绝补抽在不同支持集上恢复目标分布', () => {
  const distributions = [];
  for (let a = 0; a <= 8; a++) {
    for (let b = 0; b <= 8 - a; b++) distributions.push([a / 8, b / 8, (8 - a - b) / 8]);
  }
  for (const draft of distributions) {
    for (const target of distributions) {
      const { residual, rejection, kept, missing } = allocation(draft, target);
      const accepted = draft.map((q, i) => q > 0 ? q * Math.min(1, target[i] / q) : 0);
      const rejected = draft.reduce((sum, q, i) => sum + q - accepted[i], 0);
      close(rejection, rejected);
      if (rejected === 0) assert.equal(residual, null);
      else close(residual.reduce((sum, x) => sum + x, 0), 1);
      target.forEach((p, i) => {
        close(kept[i], accepted[i]);
        close(missing[i], rejected * (residual?.[i] ?? 0));
        close(accepted[i] + rejected * (residual?.[i] ?? 0), p);
      });
    }
  }
});

test('拒绝后直接按目标重抽会过量发出 A', () => {
  const { kept, rejection, residual } = allocation([.6, .3, .1], [.2, .5, .3]);
  close(kept[0] + rejection * .2, .28);
  close(residual[0], 0);
  close(residual[1], .5);
});

test('首次拒绝停止核验，保留前缀，只有完整通过才加抽', () => {
  assert.deepEqual(replay(1/3, 0, .65), [{token:'C',role:'corrected'}]);
  assert.deepEqual(replay(0, .5, .65), [{token:'A',role:'accepted'},{token:'C',role:'corrected'}]);
  assert.deepEqual(replay(.2, .49, .65), [{token:'A',role:'accepted'},{token:'B',role:'accepted'},{token:'C',role:'bonus'}]);
  assert.equal(replay(.5, 0, .1)[0].token, 'B');
  assert.equal(replay(0, .6, .1)[1].token, 'A');
});

test('页面与重放界面清晰标出 p/q 接受阈值', () => {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  const html = fs.readFileSync(path.join(__dirname, '../speculative-decoding.html'), 'utf8');
  assert.match(html, /1\/3 ≈ 0\.333/);
  assert.match(html, /1\/2 = 0\.500/);
  class E { constructor() { this.value = ''; this.disabled = false; this.textContent = ''; this.dataset = {}; this.style = {}; this.children = []; this.events = {}; this.strong = { textContent: '' }; } setAttribute() {} append(...xs) { this.children.push(...xs); } replaceChildren(...xs) { this.children = xs; } addEventListener(t, f) { (this.events[t] ??= []).push(f); } querySelector(s) { return s === 'strong' ? this.strong : null; } querySelectorAll() { return this.items || []; } }
  const els = Object.fromEntries(['specPreset', 'specRule', 'specBars', 'specMassReadout', 'specU1', 'specU2', 'specValue1', 'specValue2', 'specPath', 'specEmitted', 'specReplayReadout'].map(id => [id, new E()]));
  els.specPreset.value = 'mixed'; els.specRule.value = 'residual'; els.specU1.value = '20'; els.specU2.value = '80';
  els.specPath.items = [new E(), new E(), new E()];
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../assets/speculative-decoding.js'), 'utf8'), { document: { getElementById: id => els[id], createElement: () => new E() } });
  assert.match(els.specPath.items[0].strong.textContent, /接受 A.*0\.333/);
  assert.match(els.specPath.items[1].strong.textContent, /拒绝 B.*0\.500/);
});
