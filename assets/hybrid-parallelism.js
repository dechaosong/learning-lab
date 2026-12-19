(function (root) {
  'use strict';

  function schedule(m = 4) {
    if (!Number.isInteger(m) || m < 1 || m > 8) {
      throw Error('微批数量需为 1 至 8 的整数');
    }
    const events = [];
    for (let i = 0; i < m; i++) {
      for (let s = 0; s < 2; s++) {
        events.push({ stage: s, microbatch: i, kind: 'F', start: i + s, end: i + s + 1 });
      }
    }
    for (let i = 0; i < m; i++) {
      for (let s = 1; s >= 0; s--) {
        const start = m + 1 + i + 1 - s;
        events.push({ stage: s, microbatch: m - 1 - i, kind: 'B', start, end: start + 1 });
      }
    }
    return {
      events,
      makespan: 2 * (m + 1),
      busyDeviceUnits: 4 * m,
      idleDeviceUnits: 4,
      utilization: m / (m + 1),
      globalBatch: 2 * 2 * m
    };
  }

  function hand(drop = false) {
    const x = [1, 2];
    const partial0 = x.slice();
    const partial1 = x.slice();
    return {
      partial0,
      partial1,
      output: drop ? partial0 : partial0.map((v, i) => v + partial1[i]),
      correctOutput: [2, 4]
    };
  }

  function groups() {
    return {
      world: 8,
      TP: [[0, 1], [2, 3], [4, 5], [6, 7]],
      PP: [[0, 2], [1, 3], [4, 6], [5, 7]],
      DP: [[0, 4], [1, 5], [2, 6], [3, 7]],
      EP_overlay_existing_DP: true
    };
  }

  if (typeof module !== 'undefined') module.exports = { schedule, hand, groups };
  if (typeof document === 'undefined') return;

  const out = document.getElementById('parallelOutput');
  if (!out) return;
  const summary = document.getElementById('parallelOutputSummary');

  new MutationObserver(() => {
    for (const cell of summary.querySelectorAll('.pipeline-schedule td')) {
      if (['F0', 'B0'].includes(cell.textContent)) cell.classList.add('micro-zero');
    }
  }).observe(summary, { childList: true });

  function render() {
    const missing = document.getElementById('parallelReduction').value === 'missing';
    document.getElementById('tpParts').innerHTML =
      'TP 分片 0 输出 [1, 2] + 分片 1 输出 ' +
      (missing ? '<mark><del>[1, 2]</del> 漏加</mark>' : '[1, 2]') +
      '。下表中高亮的 F0 和 B0 对应第 0 个微批。';
    out.textContent = JSON.stringify({
      TP手算: hand(missing),
      PP理想日程: schedule(Number(document.getElementById('parallelMicro').value)),
      进程组: groups(),
      单位说明: '时间单位 u 为理想算术模拟；全局批大小 = DP 2 × 每微批 2 条 × 微批数，不乘 TP / PP / CP / EP'
    }, null, 2);
  }

  for (const id of ['parallelReduction', 'parallelMicro']) {
    document.getElementById(id).addEventListener('change', render);
  }
  document.getElementById('parallelReset').addEventListener('click', () => {
    document.getElementById('parallelReduction').value = 'sum';
    document.getElementById('parallelMicro').value = '4';
    render();
  });

  render();
})(globalThis);
