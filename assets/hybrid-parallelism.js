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

  function splitContext(layout, local = false) {
    const placements = {
      contiguous: [[0,1,2,3], [4,5,6,7]],
      zigzag: [[0,1,6,7], [2,3,4,5]],
      striped: [[0,2,4,6], [1,3,5,7]]
    };
    const blocks = placements[layout];
    if (!Array.isArray(blocks)) throw new RangeError('未知切分方式');
    const rows = [];
    blocks.forEach((block, rank) => block.forEach((original, slot) => {
      const position = local ? slot : original;
      rows[original] = { original, rank, position, x: Math.cos(position), y: Math.sin(position) };
    }));
    let extra = 0, missing = 0, changed = 0;
    for (const q of rows) {
      q.keys = [];
      q.scores = [];
      for (const k of rows) {
        const expected = k.original <= q.original;
        if (k.position > q.position) {
          if (expected) missing++;
          continue;
        }
        if (!expected) extra++;
        const dot = q.x * k.x + q.y * k.y;
        if (expected && Math.abs(dot - Math.cos(q.original - k.original)) > 1e-12) changed++;
        q.keys.push(k.original);
        q.scores.push(dot);
      }
    }
    const ranks = blocks.map((block, rank) => {
      const keys = block.flatMap(i => rows[i].keys);
      const remote = keys.filter(k => rows[k].rank !== rank).length;
      const blockBytes = block.length * 2 * 2 * 4;
      return { block, positions: block.map(i => rows[i].position), edges: keys.length, remote,
        readBytes: (remote ? 2 : 1) * blockBytes, sentBytes: blockBytes };
    });
    return { rows, ranks, extra, missing, changed };
  }

  if (typeof module !== 'undefined') module.exports = { schedule, hand, groups, splitContext };
  if (typeof document === 'undefined') return;

  const layout = document.getElementById('cpLayout');
  const positions = document.getElementById('cpPositions');
  const query = document.getElementById('cpQuery');
  function renderContext() {
    const result = splitContext(layout.value, positions.value === 'local');
    const q = result.rows[Number(query.value)];
    document.getElementById('cpProbe').textContent =
      `q${q.original} 在卡 ${q.rank}，使用编号 ${q.position}。可见键（原位置）[${q.keys.join(', ')}]，应为 [0…${q.original}]。` +
      `与 k0 的点积为 ${q.scores[0].toFixed(3)}，原序列为 ${Math.cos(q.original).toFixed(3)}。`;
    document.getElementById('cpRanks').innerHTML = result.ranks.map((r, i) =>
      `<tr><th>${i}</th><td>${r.block.join(', ')}</td><td>${r.positions.join(', ')}</td>` +
      `<td>${r.edges - r.remote} + ${r.remote} = ${r.edges}</td><td>${r.readBytes} B</td><td>${r.sentBytes} B</td></tr>`).join('');
    document.getElementById('cpErrors').textContent =
      `共 ${result.ranks[0].edges + result.ranks[1].edges} 条可见边。误看未来 ${result.extra} 条，漏看 ${result.missing} 条，仍可见但点积变化 ${result.changed} 条。`;
  }
  layout.addEventListener('change', renderContext);
  positions.addEventListener('change', renderContext);
  query.addEventListener('input', renderContext);
  document.getElementById('cpReset').addEventListener('click', () => {
    layout.value = 'contiguous';
    positions.value = 'original';
    query.value = '4';
    renderContext();
  });
  renderContext();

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
