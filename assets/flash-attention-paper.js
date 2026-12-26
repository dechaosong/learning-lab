(function (root) {
  'use strict';

  function trace(scores, values, block = 2, broken = false) {
    if (!Array.isArray(scores) || !scores.length || scores.length !== values.length ||
        !Number.isInteger(block) || block < 1 || scores.some(s => !Number.isFinite(s) && s !== -Infinity) ||
        values.some(v => !Number.isFinite(v))) {
      throw Error('需要有限的 value、有限或被遮挡（−∞）的 score，以及正整数块大小');
    }
    let m = -Infinity, l = 0, a = 0;
    const rows = [];
    for (let start = 0; start < scores.length; start += block) {
      const slice = scores.slice(start, start + block);
      const next = Math.max(m, ...slice);
      if (next === -Infinity) {
        rows.push({start, m:null, alpha:null, previousL:0, carriedL:0, blockL:0, l, a, output:null});
        continue;
      }
      const alpha = m === -Infinity ? 0 : Math.exp(m - next);
      const scale = broken && m !== -Infinity ? 1 : alpha;
      const weights = slice.map(score => Math.exp(score - next));
      const previousL = l, carriedL = scale * l;
      const blockL = weights.reduce((total, weight) => total + weight, 0);
      l = carriedL + blockL;
      const previousA = a, carriedA = scale * a;
      const blockA = weights.reduce((total, weight, i) => total + weight * values[start + i], 0);
      a = carriedA + blockA;
      m = next;
      rows.push({start, m, alpha, scale, previousA, carriedA, blockA, previousL, carriedL, blockL, l, a, output:a/l});
    }
    if (!l) throw Error('全部 key 均被遮挡：空分布无法归一化，拒绝计算');
    const maximum = Math.max(...scores);
    const weights = scores.map(s => Math.exp(s - maximum));
    const den = weights.reduce((sum, weight) => sum + weight, 0);
    const reference = weights.reduce((sum, weight, i) => sum + weight * values[i], 0) / den;
    return {rows, output:a/l, reference, error:Math.abs(a/l - reference)};
  }

  function recoverEqualScores(q) {
    const f = Math.fround;
    const m = f(q), l = 2;
    const lse = f(m + f(Math.log(l)));
    const merged = f(Math.exp(f(m - lse)));
    const split = f(Math.exp(f(m - m)) / l);
    return {lse, correction: lse - m, merged, split};
  }

  function ioTerms(capacity) {
    const d = 64, n = 4096;
    if (!Number.isInteger(capacity) || capacity < d || capacity > n * d) {
      throw new RangeError('片上容量须在 d 到 Nd 个标量之间');
    }
    const small = d / Math.sqrt(capacity), tiled = d * d / capacity;
    return {small, tiled, minimum: Math.min(small, tiled)};
  }

  const api = {trace, recoverEqualScores, ioTerms};
  if (typeof module !== 'undefined') module.exports = api;
  root.FlashPaper = api;
  if (typeof document === 'undefined') return;
  const byId = id => document.getElementById(id);
  const next = byId('flashNext');
  if (!next) return;
  const shift = byId('flashShift'), capacity = byId('flashCapacity');
  function renderShift() {
    const {lse, correction, merged, split} = recoverEqualScores(Number(shift.value));
    const prob = merged.toFixed(7);
    byId('flashShiftResult').textContent =
      '合存 LSE = ' + lse + '，实际保留的校正量为 ' + correction.toFixed(7) +
      '（应约为 0.6931472）。恢复的 dV = [' + prob + ', ' + prob + ']，和为 ' +
      (2 * merged).toFixed(7) + '。分存 m、l 得 dV = [' + split + ', ' + split +
      ']，和为 ' + 2 * split + '。';
  }
  function renderIO() {
    const {small, tiled, minimum} = ioTerms(Number(capacity.value));
    const max = Math.max(small, tiled);
    byId('flashSmallValue').textContent = small;
    byId('flashTiledValue').textContent = tiled;
    byId('flashSmallBar').style.width = 100 * small / max + '%';
    byId('flashTiledBar').style.width = 100 * tiled / max + '%';
    const regime = small === tiled ? 'Mₛ = d²，两项相等' :
      small < tiled ? 'Mₛ < d²，第一项更小' : 'Mₛ > d²，初代分块项更小';
    byId('flashIOResult').textContent = regime + '。取较小项得到 ' + minimum +
      ' × N²，初代分块项是它的 ' + tiled / minimum + ' 倍。';
  }
  shift.addEventListener('change', renderShift);
  capacity.addEventListener('change', renderIO);
  byId('flashShiftReset').addEventListener('click', () => { shift.value = '0'; renderShift(); });
  byId('flashCapacityReset').addEventListener('click', () => { capacity.value = '4096'; renderIO(); });
  renderShift();
  renderIO();

  let step = 0;
  const format = x => Number(x.toFixed(3)).toString();

  function render() {
    const block = Number(byId('flashBlock').value);
    const mode = byId('flashMode').value;
    const scores = [0, 0, Math.log(2), Math.log(2)].map((s, i) => {
      const masked = mode === 'empty' || (mode === 'causal' && i > 0) || (mode === 'prefixMask' && i < 2);
      return masked ? -Infinity : s;
    });
    const keys = byId('flashKeys');
    keys.replaceChildren(...scores.map((score, index) => {
      const cell = document.createElement('span');
      const from = (step - 1) * block;
      cell.dataset.state = index >= step * block ? 'waiting' : index >= from ? 'current' : 'past';
      cell.textContent = 'K' + index + ' · ' + (score === -Infinity ? '屏蔽' : score === 0 ? '0' : 'ln 2');
      return cell;
    }));
    const old = byId('flashCarried'), added = byId('flashAdded'), reading = byId('flashReading');
    old.style.width = '0%'; added.style.width = '0%';
    const oldA = byId('flashOldA'), newA = byId('flashNewA');
    oldA.style.width = newA.style.width = '0%';
    byId('flashScale').textContent = '';

    try {
      const result = trace(scores, [0, 2, 4, 6], block, mode === 'broken');
      const row = result.rows[step - 1];
      const done = step === result.rows.length;
      if (!row || row.output === null) {
        reading.textContent = (row ? '当前块全部被遮住，尚无合法 key，m 仍为 −∞，a = 0。' : '还没有处理任何 key。') + '此时 l = 0，部分输出尚未定义。';
      } else {
        old.style.width = (row.carriedL / scores.length * 100) + '%';
        added.style.width = (row.blockL / scores.length * 100) + '%';
        const applied = row.scale;
        oldA.style.width = row.carriedA / 12 * 100 + '%';
        newA.style.width = row.blockA / 12 * 100 + '%';
        byId('flashScale').textContent = `当前最大基准 m = ${format(row.m)}。旧量应乘缩放系数 α = ${format(row.alpha)}，实际乘以 ${format(applied)}。分子 a = ${format(row.previousA)} × ${format(applied)} + ${format(row.blockA)} = ${format(row.a)}。`;
        reading.textContent = '旧分母 ' + format(row.previousL) + ' × ' + format(applied) + ' = ' + format(row.carriedL) +
          '，加上本块新质量 ' + format(row.blockL) + '，得到 l = ' + format(row.l) + '，当前输出 a / l = ' + format(row.output) + '。' +
          (done ? ' 整行直接计算参考值为 ' + format(result.reference) + '。' : '') +
          (applied !== row.alpha ? ' 注意：故障模式漏掉了应乘的缩放系数 α = ' + format(row.alpha) + '。' : '');
      }
      byId('flashOutput').textContent = JSON.stringify({已处理块:step, 总块数:result.rows.length,
        当前状态:row || {m:'−∞', l:0, a:0, output:null}, 最终对照:done ?
          {online:result.output, naive:result.reference, 绝对误差:result.error} : '处理完全部块后显示'}, null, 2);
      next.disabled = done;
    } catch (e) {
      reading.textContent = e.message;
      byId('flashOutput').textContent = '错误：' + e.message;
      next.disabled = true;
    }
  }
  next.addEventListener('click', () => { step++; render(); });
  for (const id of ['flashBlock', 'flashMode']) byId(id).addEventListener('change', () => { step = 0; render(); });
  byId('flashReset').addEventListener('click', () => {
    step = 0; byId('flashBlock').value = '2'; byId('flashMode').value = 'correct'; render();
  });
  render();
})(typeof globalThis === 'undefined' ? this : globalThis);
