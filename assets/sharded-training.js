(function (root) {
  'use strict';
  function ledger(world = 2) {
    if (![1, 2, 3, 5, 6].includes(world)) throw Error('当前估算要求 30 个参数能够均匀分片');
    return { DDP: 480, ZeRO1: 240 + 240 / world, ZeRO2: 120 + 360 / world, ZeRO3: 480 / world };
  }
  // Ideal ring payload per rank, excluding protocol and padding.
  function sends(mode, world) {
    ledger(world);
    const c = 120 * (world - 1) / world;
    const phases = {
      DDP: [0, 0, 0, 0, 2 * c, 0],
      ZeRO1: [0, 0, 0, 0, c, c],
      ZeRO2: [0, 0, 0, 0, c, c],
      ZeRO3: [0, 2 * c / 3, c / 3, 0, 2 * c, 0]
    }[mode];
    return {phases, total: phases.reduce((a, b) => a + b, 0)};
  }
  if (typeof module !== 'undefined') module.exports = { ledger, sends };
  if (typeof document === 'undefined') return;
  const $ = id => document.getElementById(id);
  const next = $('shardNext');
  if (!next) return;
  const esc = (root.Lesson && root.Lesson.escape) || (s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const FSDP_STAGES = [
    '1. 初始化各卡状态分片',
    '2. 前向 All-Gather 第 1 层',
    '3. 前向 All-Gather 第 2 层',
    '4. 前向后重分片释放',
    '5. 反向再收集并归约分片',
    '6. 本地优化器分片更新'
  ];
  let step = 0, shardPlayer = null;

  function stageTitles(mode, world) {
    if (mode === 'ZeRO3') return FSDP_STAGES;
    const local = world === 1;
    let backward = '同步完整梯度';
    if (mode === 'ZeRO1' || mode === 'ZeRO2') backward = '归约并分片梯度';
    if (local) backward = '本地反向';
    return [
      '1. 初始化本地状态', '2. 本地前向第 1 层', '3. 本地前向第 2 层', '4. 保留完整参数',
      '5. ' + backward,
      local || mode === 'DDP' ? '6. 本地更新' : '6. 分片更新并同步参数'
    ];
  }

  function busInfo(mode, phaseIdx, world) {
    if (world === 1 && mode !== 'ZeRO3') {
      return {
        cls: 'local',
        pkt: stageTitles(mode, world)[phaseIdx],
        text: '单进程独立完成前向、反向和更新。参数 120 B，两份动量共 240 B，反向后另有完整梯度 120 B。'
      };
    }

    if (mode === 'ZeRO3') {
      return [
        { cls: '', pkt: '静默 · 无集体通信', text: '两个进程各持 50% 参数分片（60 B）与本地 AdamW 状态（136 B），准备进入前向计算。' },
        { cls: 'gather anim-pulse', pkt: '⇄ All-Gather (Layer 0)', text: 'Rank 0 ⇄ Rank 1 互传 40 B 分片，拼出第 1 层完整参数 80 B；第 2 层仍保持 20 B 分片。' },
        { cls: 'gather anim-pulse', pkt: '释放 Layer 0 · All-Gather (Layer 2)', text: '第 1 层释放回 40 B 分片，同时收集第 2 层完整参数 40 B（当前暴露参数合计 80 B）。' },
        { cls: '', pkt: '↙ 重分片释放完整参数', text: 'reshard_after_forward=true 释放第 2 层完整参数，暴露参数回到 60 B（保留反向所需激活）。' },
        { cls: 'reduce anim-pulse', pkt: '⇄ 反向再收集 + ⇢ Reduce-Scatter', text: '反向再次 All-Gather 计算局部梯度，再经 2 次 Reduce-Scatter 汇总切分，各进程只留 60 B 己方梯度分片。' },
        { cls: 'local anim-pulse', pkt: '✓ 本地 AdamW 分片更新', text: '无需跨进程通信：各进程用 60 B 汇总梯度直接更新自己的 60 B 参数分片与 136 B 优化器状态。' }
      ][phaseIdx];
    }
    if (mode === 'ZeRO2') {
      return [
        { cls: '', pkt: '静默 · P 复制 / G+Opt 分片', text: `理论对照（W = ${world}）：每个进程持有完整参数 120 B，优化器状态按 1/${world} 分片（${240 / world} B）。` },
        { cls: '', pkt: '前向零通信（参数已完整）', text: 'ZeRO-2 在每个进程上都保存完整第 1 层参数 80 B，前向无需通信。' },
        { cls: '', pkt: '前向零通信（参数已完整）', text: '第 2 层参数 40 B 同样本地完整可读，前向直接计算输出。' },
        { cls: '', pkt: '前向结束 · 参数保持完整', text: 'ZeRO-2 不对参数重分片，可见参数始终为 120 B。' },
        { cls: 'reduce anim-pulse', pkt: '⇢ Reduce-Scatter 梯度分片', text: `反向先跨进程汇总梯度再切分，每个进程只保留自己负责的梯度分片 ${120 / world} B。` },
        { cls: 'gather anim-pulse', pkt: '本地更新 + ⇄ All-Gather 新参数', text: `各进程只更新归属自己的参数片与 ${240 / world} B 优化器状态，再通过 All-Gather 同步更新后的完整参数。` }
      ][phaseIdx];
    }
    if (mode === 'ZeRO1') {
      return [
        { cls: '', pkt: '静默 · 仅 Opt 分片', text: `理论对照（W = ${world}）：每个进程持有完整参数 120 B，优化器状态按 1/${world} 分片（${240 / world} B）。` },
        { cls: '', pkt: '前向零通信（参数已完整）', text: '每个进程持有完整第 1 层参数 80 B，直接执行前向。' },
        { cls: '', pkt: '前向零通信（参数已完整）', text: '每个进程持有完整第 2 层参数 40 B，直接执行前向。' },
        { cls: '', pkt: '前向结束 · 参数保持完整', text: '参数保持完整 120 B，等待反向计算。' },
        { cls: 'reduce anim-pulse', pkt: '⇢ Reduce-Scatter 梯度分片', text: `反向期各卡虽仍为完整梯度分配 120 B 显存，但跨进程通信使用 Reduce-Scatter（仅汇总各自负责的 ${120 / world} B 梯度分片）。` },
        { cls: 'gather anim-pulse', pkt: '分片 Opt 更新 + ⇄ All-Gather', text: `各进程仅更新归属自己的 ${240 / world} B 优化器状态与对应参数片，再 All-Gather 同步最新完整参数。` }
      ][phaseIdx];
    }
    return [
      { cls: '', pkt: 'DDP · 全部状态完整复制', text: `基线对照（W = ${world}）：每个进程都保存完整参数 120 B 与完整 Adam 一二阶矩 240 B，不随进程数分摊。` },
      { cls: '', pkt: '前向零通信（本地完整）', text: '各进程在各自样本上使用完整第 1 层参数 80 B 完成前向计算。' },
      { cls: '', pkt: '前向零通信（本地完整）', text: '各进程使用完整第 2 层参数 40 B 完成前向。' },
      { cls: '', pkt: '前向结束 · 参数不变', text: '各进程均保留完整参数 120 B 与前向激活。' },
      { cls: 'reduce anim-pulse', pkt: '⇄ All-Reduce 全局平均梯度', text: '反向通过 All-Reduce 汇总各进程梯度，每个进程拿到相同的完整梯度 120 B。' },
      { cls: 'local anim-pulse', pkt: '✓ 各进程重复全量 AdamW 更新', text: '各进程各自执行相同的 30 参数完整更新（持久状态合计 480 B / 进程）。' }
    ][phaseIdx];
  }

  function rankCardHtml(rankIdx, mode, phaseIdx, world, realRow) {
    let l0Text, l0Full, l2Text, l2Full, pBytes, gBytes, oBytes, totalBytes, scopeNote;
    if (mode === 'ZeRO3' && realRow) {
      const p0 = realRow.parameters['0.weight'], p2 = realRow.parameters['2.weight'];
      l0Full = !p0.sharded;
      l2Full = !p2.sharded;
      l0Text = l0Full ? '完整 80B（All-Gather）' : '本地分片 40B';
      l2Text = l2Full ? '完整 40B（All-Gather）' : '本地分片 20B';
      pBytes = realRow.parameter_storage_bytes;
      gBytes = realRow.gradient_storage_bytes;
      oBytes = realRow.optimizer_storage_bytes;
      totalBytes = realRow.tracked_persistent_storage_bytes;
      scopeNote = `实测可见 ${totalBytes} B`;
    } else {
      const div = world;
      l0Full = true; l2Full = true;
      l0Text = '完整复制 80 B'; l2Text = '完整复制 40 B';
      pBytes = 120;
      gBytes = phaseIdx >= 4 ? (mode === 'ZeRO2' ? 120 / div : 120) : 0;
      oBytes = mode === 'DDP' ? 240 : 240 / div;
      totalBytes = pBytes + gBytes + oBytes;
      scopeNote = `理论估算 ${totalBytes} B（不含 step 标量与临时缓冲）`;
    }
    const denom = Math.max(480, totalBytes);
    const pPct = (pBytes / denom * 100).toFixed(1), gPct = (gBytes / denom * 100).toFixed(1), oPct = (oBytes / denom * 100).toFixed(1);
    const optGlow = phaseIdx === 5 ? ' opt-active anim-pulse' : '';
    const gradGlow = phaseIdx === 4 && gBytes > 0 ? ' full anim-pulse' : '';
    return `<div class="shard-rank-card">
      <h5><span>Rank ${rankIdx}</span><span>${mode === 'ZeRO3' ? 'FSDP2 实测 (W=2)' : esc(mode) + ' (W=' + world + ')'}</span></h5>
      <div class="shard-layer-row${l0Full && mode === 'ZeRO3' ? ' full anim-pulse' : ''}"><span>Layer 0 (4→4)</span><span>${esc(l0Text)}</span></div>
      <div class="shard-layer-row${l2Full && mode === 'ZeRO3' ? ' full anim-pulse' : ''}"><span>Layer 2 (4→2)</span><span>${esc(l2Text)}</span></div>
      <div class="shard-layer-row${gradGlow}"><span>梯度 G</span><span>${gBytes} B</span></div>
      <div class="shard-layer-row${optGlow}"><span>优化器状态</span><span>${oBytes} B${phaseIdx === 5 ? ' · 更新中' : ''}</span></div>
      <div class="shard-stack-track" title="参数 ${pBytes}B + 梯度 ${gBytes}B + 优化器 ${oBytes}B"><div class="shard-seg-p" style="width:${pPct}%"></div><div class="shard-seg-g" style="width:${gPct}%"></div><div class="shard-seg-o" style="width:${oPct}%"></div></div>
      <div class="small muted">${esc(scopeNote)}</div>
    </div>`;
  }

  function renderVisual(r0, r1, world) {
    const stagesEl = $('shardAnimStages'), visEl = $('shardRankVisual');
    if (!stagesEl || !visEl) return;
    const mode = $('shardZeroMode') ? $('shardZeroMode').value : 'ZeRO3';
    stagesEl.innerHTML = '';
    stageTitles(mode, world).forEach((title, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'anim-stage-pill' + (step === idx ? ' active' : step > idx ? ' done' : '');
      btn.textContent = title;
      if (typeof btn.setAttribute === 'function') btn.setAttribute('role', 'listitem');
      btn.addEventListener('click', () => {
        if (shardPlayer) shardPlayer.stop();
        step = idx;
        render();
      });
      stagesEl.append(btn);
    });
    const row0 = r0.rows[step], row1 = r1 ? r1.rows[step] : row0;
    const bus = busInfo(mode, step, world);
    const est = ledger(world);
    const ledgerRows = [
      ['DDP', 'DDP', 120, 120, 240, est.DDP],
      ['ZeRO1', 'ZeRO-1', 120, 120, 240 / world, est.ZeRO1],
      ['ZeRO2', 'ZeRO-2', 120, 120 / world, 240 / world, est.ZeRO2],
      ['ZeRO3', 'ZeRO-3', 120 / world, 120 / world, 240 / world, est.ZeRO3]
    ].map(([key, label, p, g, o, tot]) => {
      const active = mode === key ? ' active' : '';
      return `<div class="shard-ledger-row${active}"><span>${label}</span><div class="shard-stack-track" style="margin:0"><div class="shard-seg-p" style="width:${(p / 480 * 100).toFixed(1)}%"></div><div class="shard-seg-g" style="width:${(g / 480 * 100).toFixed(1)}%"></div><div class="shard-seg-o" style="width:${(o / 480 * 100).toFixed(1)}%"></div></div><span>${tot} B/卡</span></div>`;
    }).join('');
    const extraRanksNote = mode !== 'ZeRO3' && world > 2 ? `<p class="small muted">当前估算 world size = ${world}（上方并排展示 Rank 0 与 Rank 1，其余 ${world - 2} 个 Rank 结构完全对称）。</p>` : '';
    const measured = mode === 'ZeRO3';
    const ranks = measured ? 2 : world;
    const traffic = sends(mode, world);
    const bytes = n => Number.isInteger(n) ? n + ' B' : '约 ' + n.toFixed(2) + ' B';
    const diagram = `<h4>${measured ? 'FSDP2 双进程实测回放 · W=2' : esc(mode.replace('ZeRO', 'ZeRO-')) + ' 通信示意 · W=' + world}</h4>
    <div class="shard-rank-grid"${ranks === 1 ? ' style="grid-template-columns:1fr"' : ''}>
      ${rankCardHtml(0, mode, step, ranks, row0)}
      <div class="shard-bus ${bus.cls}"><span class="shard-packet">${esc(bus.pkt)}</span><div>${esc(bus.text)}</div></div>
      ${ranks > 1 ? rankCardHtml(1, mode, step, ranks, row1) : ''}
    </div>${extraRanksNote}
    <div class="shard-ledger-box">
      <h5>理想环形估算 · W = ${world} · 每进程单向发送</h5>
      <p>第 ${step + 1} 阶段发送 <strong>${bytes(traffic.phases[step])}</strong>，整步发送 <strong>${bytes(traffic.total)}</strong>。另接收等量载荷。</p>
      <p>第 1 至 6 阶段依次发送 ${traffic.phases.map(bytes).join("、")}。</p>
      <p class="small">${world === 1 ? "单进程无通信，倍数无定义。" : "按层等比例估算，未计分片对齐或填充。"}${measured ? " 上方实测回放始终为 W = 2，字节估算不代表网络测量。" : ""}</p>
    </div>`;
    const comparison = $('shardComparison');
    visEl.innerHTML = diagram;
    if (comparison) comparison.innerHTML = `
    <div class="shard-ledger-box"><h5>理想持久状态对比（world size = ${world}，30 个 FP32 参数）</h5>${ledgerRows}
      <div class="shard-legend"><span><i class="shard-dot" style="background:#3866d9"></i>参数 P</span><span><i class="shard-dot" style="background:#c9733c"></i>梯度 G</span><span><i class="shard-dot" style="background:#188778"></i>优化器 m/v</span></div>
    </div>`;
  }

  function render() {
    const reports = root.ShardedEvidence.rank_reports;
    const r = reports[0], r1 = reports[1] || r, row = r.rows[step];
    const world = Number($('shardWorld').value);
    $('shardOutput').textContent = JSON.stringify({ 实际CPU记录_rank: 0, world: 2, 阶段: step + 1, 总阶段: r.rows.length, ...row, 整步CPU追踪峰值: r.profiler_tracked_cpu_peak_bytes }, null, 2);
    $('shardEstimate').textContent = JSON.stringify({ 仅FP32持久P_G_m_v估算: ledger(world), 不含: 'Adam 步数标量、激活、聚集缓冲和工作区。' }, null, 2);
    next.disabled = step === r.rows.length - 1;
    renderVisual(r, r1, world);
    if (shardPlayer) shardPlayer.sync();
  }

  next.addEventListener('click', () => {
    const maxIdx = root.ShardedEvidence.rank_reports[0].rows.length - 1;
    if (step < maxIdx) { step++; render(); }
  });
  $('shardWorld').addEventListener('change', render);
  if ($('shardZeroMode')) $('shardZeroMode').addEventListener('change', render);
  $('shardReset').addEventListener('click', () => {
    if (shardPlayer) shardPlayer.stop();
    step = 0;
    $('shardWorld').value = '2';
    if ($('shardZeroMode')) $('shardZeroMode').value = 'ZeRO3';
    render();
  });
  render();

  if (globalThis.Lesson && typeof globalThis.Lesson.attachPlayer === 'function' && $('shardPlayerMount')) {
    shardPlayer = globalThis.Lesson.attachPlayer({
      mount: $('shardPlayerMount'),
      label: 'ZeRO 与 FSDP2 分片训练生命周期播放控制',
      total: () => root.ShardedEvidence.rank_reports[0].rows.length - 1,
      current: () => step,
      intervalMs: 1100,
      stopOnContainer: $('shardLab'),
      reset: () => { step = 0; render(); },
      step: () => {
        const maxIdx = root.ShardedEvidence.rank_reports[0].rows.length - 1;
        if (step >= maxIdx) return false;
        step++;
        render();
        return step < maxIdx;
      },
      describe: (idx, max) => `阶段 ${idx + 1}/${max + 1} · ${stageTitles($('shardZeroMode').value, Number($('shardWorld').value))[idx]}`
    });
  }
})(globalThis);
