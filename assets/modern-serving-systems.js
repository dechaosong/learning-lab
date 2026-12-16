(function (root) {
  'use strict';

  const HARDWARE_PRESETS = Object.freeze({
    h100: Object.freeze({
      id: 'h100',
      name: 'H100 SXM 参考卡（BF16）',
      peakTflops: 989,
      hbmBwTbs: 3.35
    }),
    teaching: Object.freeze({
      id: 'teaching',
      name: '教学整洁参考卡（BF16 · 拐点 150）',
      peakTflops: 300,
      hbmBwTbs: 2.0
    }),
    workstation: Object.freeze({
      id: 'workstation',
      name: '单卡工作站参考（BF16）',
      peakTflops: 165,
      hbmBwTbs: 1.0
    })
  });

  const MODEL_PRESETS = Object.freeze({
    '7b': Object.freeze({
      id: '7b',
      name: '7B Dense（32 层 · GQA-8 · BF16 · 单卡）',
      paramsB: 7,
      bytesPerParam: 2,
      layers: 32,
      kvHeads: 8,
      headDim: 128,
      hiddenDim: 4096,
      tpDegree: 1
    }),
    '70b': Object.freeze({
      id: '70b',
      name: '70B Dense（80 层 · GQA-8 · BF16 · 4 卡 TP 理想聚合）',
      paramsB: 70,
      bytesPerParam: 2,
      layers: 80,
      kvHeads: 8,
      headDim: 128,
      hiddenDim: 8192,
      tpDegree: 4
    })
  });

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function escapeXml(str) {
    return String(str).replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  function computeRidgePoint(peakTflops, hbmBwTbs) {
    const peak = Number(peakTflops);
    const bw = Number(hbmBwTbs);
    if (!Number.isFinite(peak) || !Number.isFinite(bw) || peak <= 0 || bw <= 0) {
      throw new RangeError('peakTflops and hbmBwTbs must be positive finite numbers');
    }
    return peak / bw;
  }

  function kvBytesPerToken(model) {
    return 2 * model.layers * model.kvHeads * model.headDim * model.bytesPerParam;
  }

  function rooflineMetrics(flops, bytes, peakTflops, hbmBwTbs) {
    if (!Number.isFinite(flops) || !Number.isFinite(bytes) || flops <= 0 || bytes <= 0) {
      throw new RangeError('flops and bytes must be positive finite numbers');
    }
    const ridge = computeRidgePoint(peakTflops, hbmBwTbs);
    const ai = flops / bytes;
    const memTflops = ai * hbmBwTbs;
    const attainableTflops = Math.min(peakTflops, memTflops);
    const computeUtilization = attainableTflops / peakTflops;
    const timeMs = (flops / (attainableTflops * 1e12)) * 1000;
    const regime = ai < ridge * 0.95
      ? 'memory_bound'
      : (ai > ridge * 1.05 ? 'compute_bound' : 'near_ridge');
    const regimeLabel = regime === 'memory_bound'
      ? '显存带宽受限（Memory-bound）'
      : (regime === 'compute_bound' ? '算力受限（Compute-bound）' : '接近硬件拐点（Transition）');

    return {
      flops,
      bytes,
      ai,
      ridge,
      attainableTflops,
      computeUtilization,
      timeMs,
      regime,
      regimeLabel
    };
  }

  function kvTransferTimeMs(promptLength, kvBytesTok, netBwGbs) {
    const len = Number(promptLength);
    const perTok = Number(kvBytesTok);
    const bw = Number(netBwGbs);
    if (!Number.isFinite(len) || !Number.isFinite(perTok) || !Number.isFinite(bw) || len < 0 || perTok <= 0 || bw <= 0) {
      throw new RangeError('Invalid KV transfer parameters');
    }
    const totalBytes = len * perTok;
    return (totalBytes / (bw * 1e9)) * 1000;
  }

  function speculativeSpeedup(baseStepMs, draftMs, verifyMs, avgAcceptedDraft) {
    const base = Number(baseStepMs);
    const draft = Number(draftMs);
    const verify = Number(verifyMs);
    const tau = Number(avgAcceptedDraft);
    if (!Number.isFinite(base) || !Number.isFinite(draft) || !Number.isFinite(verify) || !Number.isFinite(tau) || base <= 0 || draft < 0 || verify <= 0 || tau < 0) {
      throw new RangeError('Invalid speculative decoding parameters');
    }
    const emitted = tau + 1;
    const cycleMs = draft + verify;
    const effectiveTpotMs = cycleMs / emitted;
    return {
      emitted,
      cycleMs,
      effectiveTpotMs,
      speedup: (emitted * base) / cycleMs
    };
  }

  function evaluateServing(options) {
    const opts = options || {};
    const model = MODEL_PRESETS[opts.modelId] || MODEL_PRESETS['7b'];
    const hw = HARDWARE_PRESETS[opts.hardwareId] || HARDWARE_PRESETS.h100;
    const batchSize = clamp(Math.round(Number(opts.batchSize ?? 1)), 1, 128);
    const promptLength = clamp(Math.round(Number(opts.promptLength ?? 2048)), 256, 8192);
    const mode = opts.mode || 'colocated';
    const netBwGbs = clamp(Number(opts.netBwGbs ?? 40), 0.5, 200);
    const chunkSize = 512;
    const eagleTreeTokens = 6;
    const eagleTau = 3.0;

    // Aggregate cluster compute & bandwidth for TP degree (keeps Ridge Point invariant!)
    const effPeakTflops = hw.peakTflops * model.tpDegree;
    const effHbmBwTbs = hw.hbmBwTbs * model.tpDegree;
    const ridge = computeRidgePoint(effPeakTflops, effHbmBwTbs);

    const P = model.paramsB * 1e9;
    const weightBytes = P * model.bytesPerParam;
    const kvPerTok = kvBytesPerToken(model);

    // 1. Steady Decode (batchSize tokens, each reading promptLength KV cache)
    const decodeFlops = 2 * P * batchSize + 4 * model.layers * model.hiddenDim * batchSize * promptLength;
    const decodeBytes = weightBytes + batchSize * promptLength * kvPerTok;
    const decode = rooflineMetrics(decodeFlops, decodeBytes, effPeakTflops, effHbmBwTbs);

    // 2. Single prompt Prefill of length promptLength
    const prefillFlops = 2 * P * promptLength + 2 * model.layers * model.hiddenDim * promptLength * promptLength;
    const prefillBytes = weightBytes + promptLength * kvPerTok;
    const prefill = rooflineMetrics(prefillFlops, prefillBytes, effPeakTflops, effHbmBwTbs);

    // 3. Chunked Prefill step (batchSize decode tokens + min(chunkSize, promptLength) prefill tokens)
    const numChunks = Math.max(1, Math.ceil(promptLength / chunkSize));
    const chunkToks = Math.min(chunkSize, promptLength);
    const chunkFlops = 2 * P * (batchSize + chunkToks)
      + 4 * model.layers * model.hiddenDim * batchSize * promptLength
      + 2 * model.layers * model.hiddenDim * chunkToks * (promptLength / 2);
    const chunkBytes = weightBytes + batchSize * promptLength * kvPerTok + chunkToks * kvPerTok;
    const chunkedStep = rooflineMetrics(chunkFlops, chunkBytes, effPeakTflops, effHbmBwTbs);

    // 4. PD Disaggregated KV transfer
    const kvPayloadBytes = promptLength * kvPerTok;
    const kvTransferMs = kvTransferTimeMs(promptLength, kvPerTok, netBwGbs);

    // 5. EAGLE-3 feature-level speculative verification (verifying eagleTreeTokens per request in parallel)
    const verifyTokens = batchSize * eagleTreeTokens;
    const eagleFlops = 2 * P * verifyTokens + 4 * model.layers * model.hiddenDim * verifyTokens * promptLength;
    const eagleBytes = weightBytes + batchSize * promptLength * kvPerTok;
    const eagleVerify = rooflineMetrics(eagleFlops, eagleBytes, effPeakTflops, effHbmBwTbs);
    const eagleDraftMs = 0.10 * decode.timeMs + 0.30;
    const eagleSpec = speculativeSpeedup(decode.timeMs, eagleDraftMs, eagleVerify.timeMs, eagleTau);

    let ttftMs = 0;
    let steadyTpotMs = decode.timeMs;
    let spikeTpotMs = decode.timeMs;
    let activeTransferMs = 0;
    let decodeSpeedupVsBaseline = 1.0;
    let summary = '';

    if (mode === 'colocated') {
      ttftMs = prefill.timeMs + decode.timeMs;
      steadyTpotMs = decode.timeMs;
      spikeTpotMs = decode.timeMs + prefill.timeMs;
      summary = `混部 Colocated：新请求 ${promptLength} tok Prefill 直接抢占同一张卡，令正在生成的 Decode 队列产生 ${spikeTpotMs.toFixed(1)} ms 的 TPOT 尖刺（平时的 ${(spikeTpotMs / steadyTpotMs).toFixed(1)}×）。`;
    } else if (mode === 'chunked') {
      ttftMs = numChunks * chunkedStep.timeMs;
      steadyTpotMs = decode.timeMs;
      spikeTpotMs = chunkedStep.timeMs;
      summary = `分块预填充 Chunked Prefill：把 ${promptLength} tok 拆成 ${numChunks} 个 ${chunkToks}-tok 小块与 Decode 混批，将 TPOT 尖刺从 ${(decode.timeMs + prefill.timeMs).toFixed(1)} ms 压平到 ${spikeTpotMs.toFixed(1)} ms，同时顺带拉高了单步算术强度（${chunkedStep.ai.toFixed(1)} FLOPs/B）。`;
    } else if (mode === 'pd_mooncake') {
      activeTransferMs = kvTransferMs;
      ttftMs = prefill.timeMs + kvTransferMs;
      steadyTpotMs = decode.timeMs;
      spikeTpotMs = decode.timeMs;
      const netWarn = kvTransferMs > prefill.timeMs * 0.8
        ? '警告：当前网络带宽偏低，KV 传输时间已接近甚至超过 Prefill 计算时间，会显著拖慢 TTFT！'
        : '高速 RDMA 将 KV 传输压在毫秒级，P/D 各自独立达标。';
      summary = `PD 分离（Mooncake 架构）：P 节点专做 Prefill（${prefill.timeMs.toFixed(1)} ms），搬运 ${(kvPayloadBytes / 1e6).toFixed(1)} MB KV 耗时 ${kvTransferMs.toFixed(1)} ms（${netBwGbs} GB/s），D 节点 TPOT 零抢占尖刺（恒定 ${steadyTpotMs.toFixed(1)} ms）。${netWarn}`;
    } else {
      ttftMs = prefill.timeMs + eagleSpec.effectiveTpotMs;
      steadyTpotMs = eagleSpec.effectiveTpotMs;
      spikeTpotMs = eagleSpec.effectiveTpotMs + prefill.timeMs;
      decodeSpeedupVsBaseline = eagleSpec.speedup;
      const satNote = decodeSpeedupVsBaseline < 1.35
        ? '注意：当前 Batch 已较大，并行验证进入算力受限区，投机解码的边际加速比明显收敛！'
        : '低 Batch 下显存带宽原本空闲着大量算力，并行验证 6 个候选节点几乎不增加搬运耗时，把剩余算力直接换成了真实加速！';
      summary = `EAGLE-3 特征级投机解码：单步验证 ${eagleTreeTokens} 候选节点、平均接受 τ=${eagleTau.toFixed(1)} 词（每轮产出 ${(eagleTau + 1).toFixed(1)} 词），验证算术强度从 ${decode.ai.toFixed(1)} 升至 ${eagleVerify.ai.toFixed(1)} FLOPs/B，有效 Decode 速度为基线的 ${decodeSpeedupVsBaseline.toFixed(2)}×（有效 TPOT ${steadyTpotMs.toFixed(2)} ms）。${satNote}`;
    }

    return {
      model,
      hardware: hw,
      batchSize,
      promptLength,
      mode,
      netBwGbs,
      effPeakTflops,
      effHbmBwTbs,
      ridge,
      weightBytes,
      kvPerTok,
      kvPayloadBytes,
      decode,
      prefill,
      chunkedStep,
      numChunks,
      eagleVerify,
      eagleDraftMs,
      eagleSpec,
      ttftMs,
      steadyTpotMs,
      spikeTpotMs,
      kvTransferMs: activeTransferMs,
      rawKvTransferMs: kvTransferMs,
      decodeSpeedupVsBaseline,
      summary
    };
  }

  const ANIMATION_REGIMES = Object.freeze([
    Object.freeze({ title: '阶段 1 · B=1 混部（严重显存带宽受限 + TPOT 尖刺）', modelId: '7b', hardwareId: 'h100', batchSize: 1, promptLength: 2048, mode: 'colocated', netBwGbs: 40 }),
    Object.freeze({ title: '阶段 2 · B=1 开启 EAGLE-3（借闲置算力提速 3×+）', modelId: '7b', hardwareId: 'h100', batchSize: 1, promptLength: 2048, mode: 'eagle3', netBwGbs: 40 }),
    Object.freeze({ title: '阶段 3 · B=32 分块预填充（右移算术强度 + 削平尖刺）', modelId: '7b', hardwareId: 'h100', batchSize: 32, promptLength: 2048, mode: 'chunked', netBwGbs: 40 }),
    Object.freeze({ title: '阶段 4 · B=32 PD 分离（Mooncake + 40 GB/s RDMA 零尖刺）', modelId: '7b', hardwareId: 'h100', batchSize: 32, promptLength: 4096, mode: 'pd_mooncake', netBwGbs: 40 }),
    Object.freeze({ title: '阶段 5 · B=128 大 Batch 下 EAGLE-3 逼近算力屋顶（加速收敛）', modelId: '7b', hardwareId: 'h100', batchSize: 128, promptLength: 1024, mode: 'eagle3', netBwGbs: 40 })
  ]);

  function renderRooflineSvg(res) {
    const W = 780, H = 285;
    const padL = 72, padR = 32, padT = 34, padB = 46;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const minAi = 0.5, maxAi = 4096;
    const minPerf = 1;
    const maxPerf = Math.max(res.effPeakTflops * 1.6, 100);

    const logMinX = Math.log10(minAi), logMaxX = Math.log10(maxAi);
    const logMinY = Math.log10(minPerf), logMaxY = Math.log10(maxPerf);

    const xOf = ai => padL + ((Math.log10(clamp(ai, minAi, maxAi)) - logMinX) / (logMaxX - logMinX)) * plotW;
    const yOf = perf => padT + plotH * (1 - (Math.log10(clamp(perf, minPerf, maxPerf)) - logMinY) / (logMaxY - logMinY));

    const ridgeX = xOf(res.ridge);
    const peakY = yOf(res.effPeakTflops);

    // Roofline curve points
    const leftPerf = Math.min(res.effPeakTflops, minAi * res.effHbmBwTbs);
    const roofPts = [
      `${xOf(minAi).toFixed(1)},${yOf(leftPerf).toFixed(1)}`,
      `${ridgeX.toFixed(1)},${peakY.toFixed(1)}`,
      `${xOf(maxAi).toFixed(1)},${peakY.toFixed(1)}`
    ].join(' ');

    // X ticks
    const xTicks = [1, 4, 16, 64, 256, 1024, 4096];
    let grid = '';
    xTicks.forEach(t => {
      const x = xOf(t);
      grid += `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + plotH}" stroke="#e3ebf4" stroke-width="1"/>`;
      grid += `<text x="${x.toFixed(1)}" y="${padT + plotH + 18}" text-anchor="middle" font-size="10.5" fill="#65788c">${t}</text>`;
    });

    // Y ticks
    const yTicks = [1, 10, 100, 1000, 4000].filter(v => v <= maxPerf);
    yTicks.forEach(t => {
      const y = yOf(t);
      grid += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#e3ebf4" stroke-width="1"/>`;
      grid += `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#65788c">${t}</text>`;
    });

    // Plotted markers
    const decX = xOf(res.decode.ai), decY = yOf(res.decode.attainableTflops);
    const preX = xOf(res.prefill.ai), preY = yOf(res.prefill.attainableTflops);

    let extraMarker = '';
    if (res.mode === 'eagle3') {
      const egX = xOf(res.eagleVerify.ai), egY = yOf(res.eagleVerify.attainableTflops);
      extraMarker =
        `<line x1="${decX.toFixed(1)}" y1="${decY.toFixed(1)}" x2="${egX.toFixed(1)}" y2="${egY.toFixed(1)}" stroke="#7b4bc4" stroke-width="2" stroke-dasharray="4 3"/>`
        + `<circle cx="${egX.toFixed(1)}" cy="${egY.toFixed(1)}" r="7" fill="#7b4bc4" stroke="#ffffff" stroke-width="2"/>`
        + `<text x="${clamp(egX + 10, padL + 8, W - padR - 140).toFixed(1)}" y="${clamp(egY + 18, padT + 20, padT + plotH - 8).toFixed(1)}" font-size="11" font-weight="600" fill="#5e32a8">EAGLE-3 验证 (AI=${res.eagleVerify.ai.toFixed(1)})</text>`;
    } else if (res.mode === 'chunked') {
      const chX = xOf(res.chunkedStep.ai), chY = yOf(res.chunkedStep.attainableTflops);
      extraMarker =
        `<circle cx="${chX.toFixed(1)}" cy="${chY.toFixed(1)}" r="6.5" fill="#188778" stroke="#ffffff" stroke-width="2"/>`
        + `<text x="${clamp(chX + 10, padL + 8, W - padR - 135).toFixed(1)}" y="${clamp(chY + 18, padT + 20, padT + plotH - 8).toFixed(1)}" font-size="11" font-weight="600" fill="#176f60">Chunked 混批 (AI=${res.chunkedStep.ai.toFixed(1)})</text>`;
    }

    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="双对数坐标下的 GPU Roofline 屋顶线与 Prefill、Decode 工作点"><title>Roofline 屋顶线双对数图</title>`
      + `<rect x="0" y="0" width="${W}" height="${H}" fill="#f8faff" rx="8"/>`
      + `<rect x="${padL}" y="${padT}" width="${Math.max(2, ridgeX - padL).toFixed(1)}" height="${plotH}" fill="#b96532" opacity="0.05"/>`
      + `<rect x="${ridgeX.toFixed(1)}" y="${padT}" width="${Math.max(2, W - padR - ridgeX).toFixed(1)}" height="${plotH}" fill="#3866d9" opacity="0.05"/>`
      + `${grid}`
      + `<line x1="${ridgeX.toFixed(1)}" y1="${padT}" x2="${ridgeX.toFixed(1)}" y2="${padT + plotH}" stroke="#b96532" stroke-width="1.5" stroke-dasharray="5 4"/>`
      + `<text x="${(ridgeX - 8).toFixed(1)}" y="${padT + 16}" text-anchor="end" font-size="11" fill="#975528">← 显存带宽受限区</text>`
      + `<text x="${(ridgeX + 8).toFixed(1)}" y="${padT + 16}" text-anchor="start" font-size="11" fill="#2c52a8">算力受限区 →</text>`
      + `<text x="${ridgeX.toFixed(1)}" y="${padT + plotH - 8}" text-anchor="middle" font-size="11" font-weight="600" fill="#975528">拐点 Ridge = ${res.ridge.toFixed(1)} FLOPs/B</text>`
      + `<polyline points="${roofPts}" fill="none" stroke="#3866d9" stroke-width="3"/>`
      + `<text x="${W - padR - 4}" y="${(peakY - 6).toFixed(1)}" text-anchor="end" font-size="11" font-weight="600" fill="#3866d9">算力屋顶 ${res.effPeakTflops.toFixed(0)} TFLOPS</text>`
      + `${extraMarker}`
      + `<circle cx="${decX.toFixed(1)}" cy="${decY.toFixed(1)}" r="7" fill="#b96532" stroke="#ffffff" stroke-width="2"/>`
      + `<text x="${clamp(decX + 10, padL + 8, W - padR - 140).toFixed(1)}" y="${clamp(decY - 10, padT + 28, padT + plotH - 18).toFixed(1)}" font-size="11" font-weight="600" fill="#975528">Decode B=${res.batchSize} (AI=${res.decode.ai.toFixed(1)})</text>`
      + `<circle cx="${preX.toFixed(1)}" cy="${preY.toFixed(1)}" r="7" fill="#3866d9" stroke="#ffffff" stroke-width="2"/>`
      + `<text x="${clamp(preX - 10, padL + 130, W - padR - 6).toFixed(1)}" y="${clamp(preY + 20, padT + 26, padT + plotH - 10).toFixed(1)}" text-anchor="end" font-size="11" font-weight="600" fill="#264b95">Prefill L=${res.promptLength} (AI=${res.prefill.ai.toFixed(0)})</text>`
      + `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#9cb0c8" stroke-width="1.2"/>`
      + `<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#9cb0c8" stroke-width="1.2"/>`
      + `<text x="${W / 2}" y="${H - 8}" text-anchor="middle" font-size="11.5" fill="#405a76">算术强度 Arithmetic Intensity（FLOPs / Byte，对数坐标）</text>`
      + `<text x="16" y="${padT + plotH / 2}" text-anchor="middle" font-size="11" fill="#405a76" transform="rotate(-90 16 ${padT + plotH / 2})">可达算力 (TFLOPS)</text>`
      + `</svg>`;
  }

  function renderTimelineSvg(res) {
    const W = 780, H = 166;
    const x0 = 92, usableW = 660;
    let body = '';

    if (res.mode === 'colocated') {
      const preW = clamp((res.prefill.timeMs / (res.prefill.timeMs + 5 * res.decode.timeMs)) * usableW, 130, 390);
      const decW = Math.max(40, (usableW - preW - 24) / 5);
      let x = x0;
      body += `<text x="16" y="78" font-size="12" font-weight="600" fill="#23364b">同一 GPU</text>`;
      for (let i = 1; i <= 2; i++) {
        body += `<rect x="${x.toFixed(1)}" y="54" width="${decW.toFixed(1)}" height="36" rx="5" fill="#188778" opacity="0.88"/>`;
        body += `<text x="${(x + decW / 2).toFixed(1)}" y="76" text-anchor="middle" font-size="11" fill="#fff">D${i}</text>`;
        x += decW + 5;
      }
      body += `<rect x="${x.toFixed(1)}" y="50" width="${preW.toFixed(1)}" height="44" rx="6" fill="#b96532" opacity="0.9"/>`;
      body += `<text x="${(x + preW / 2).toFixed(1)}" y="70" text-anchor="middle" font-size="11.5" font-weight="600" fill="#fff">长 Prefill 抢占 (${res.prefill.timeMs.toFixed(1)} ms)</text>`;
      body += `<text x="${(x + preW / 2).toFixed(1)}" y="86" text-anchor="middle" font-size="10.5" fill="#fff5e9">在线 Decode 全部卡顿等待！</text>`;
      x += preW + 5;
      for (let i = 3; i <= 5; i++) {
        body += `<rect x="${x.toFixed(1)}" y="54" width="${decW.toFixed(1)}" height="36" rx="5" fill="#188778" opacity="0.88"/>`;
        body += `<text x="${(x + decW / 2).toFixed(1)}" y="76" text-anchor="middle" font-size="11" fill="#fff">D${i}</text>`;
        x += decW + 5;
      }
      body += `<text x="${x0}" y="128" font-size="12" fill="#975528">最坏 TPOT 尖刺 = ${res.spikeTpotMs.toFixed(1)} ms（平稳步仅 ${res.steadyTpotMs.toFixed(1)} ms）</text>`;
    } else if (res.mode === 'chunked') {
      const blocks = Math.min(6, Math.max(3, res.numChunks));
      const bw = (usableW - (blocks - 1) * 8) / blocks;
      let x = x0;
      body += `<text x="16" y="78" font-size="12" font-weight="600" fill="#23364b">混批 GPU</text>`;
      for (let i = 1; i <= blocks; i++) {
        body += `<rect x="${x.toFixed(1)}" y="52" width="${bw.toFixed(1)}" height="40" rx="5" fill="#3866d9" opacity="0.86"/>`;
        body += `<text x="${(x + bw / 2).toFixed(1)}" y="70" text-anchor="middle" font-size="11" font-weight="600" fill="#fff">块 P${i} + D${i}</text>`;
        body += `<text x="${(x + bw / 2).toFixed(1)}" y="85" text-anchor="middle" font-size="10" fill="#edf2ff">${res.chunkedStep.timeMs.toFixed(1)} ms</text>`;
        x += bw + 8;
      }
      body += `<text x="${x0}" y="128" font-size="12" fill="#264b95">将 ${res.promptLength} tok 切为 ${res.numChunks} 块与 Decode 混批：单步尖刺压平至 ${res.spikeTpotMs.toFixed(1)} ms</text>`;
    } else if (res.mode === 'pd_mooncake') {
      const preW = 210;
      const xferW = clamp((res.kvTransferMs / Math.max(res.prefill.timeMs, 1)) * 180, 48, 260);
      body += `<text x="16" y="64" font-size="12" font-weight="600" fill="#3866d9">P 节点</text>`;
      body += `<rect x="${x0}" y="44" width="${preW}" height="30" rx="5" fill="#3866d9"/>`;
      body += `<text x="${x0 + preW / 2}" y="63" text-anchor="middle" font-size="11" font-weight="600" fill="#fff">Prefill (${res.prefill.timeMs.toFixed(1)} ms)</text>`;
      body += `<rect x="${x0 + preW + 6}" y="44" width="${xferW.toFixed(1)}" height="30" rx="5" fill="${res.kvTransferMs > res.prefill.timeMs * 0.8 ? '#b96532' : '#7b4bc4'}"/>`;
      body += `<text x="${(x0 + preW + 6 + xferW / 2).toFixed(1)}" y="63" text-anchor="middle" font-size="10.5" fill="#fff">KV ${res.kvTransferMs.toFixed(1)}ms</text>`;
      body += `<text x="16" y="112" font-size="12" font-weight="600" fill="#176f60">D 节点</text>`;
      let x = x0;
      for (let i = 1; i <= 6; i++) {
        body += `<rect x="${x}" y="92" width="96" height="30" rx="5" fill="#188778"/>`;
        body += `<text x="${x + 48}" y="111" text-anchor="middle" font-size="11" fill="#fff">D${i} (${res.steadyTpotMs.toFixed(1)}ms)</text>`;
        x += 104;
      }
      body += `<text x="${x0}" y="148" font-size="11.5" fill="#176f60">D 节点零 Prefill 阻塞 · TTFT = Prefill + KV 传输 = ${res.ttftMs.toFixed(1)} ms（${res.netBwGbs} GB/s 网络）</text>`;
    } else {
      body += `<text x="16" y="62" font-size="12" font-weight="600" fill="#65788c">基线逐词</text>`;
      let x = x0;
      for (let i = 1; i <= 8; i++) {
        body += `<rect x="${x}" y="44" width="72" height="28" rx="4" fill="#8ea2ba"/>`;
        body += `<text x="${x + 36}" y="62" text-anchor="middle" font-size="10.5" fill="#fff">t${i}</text>`;
        x += 78;
      }
      const scale = clamp(1 / res.decodeSpeedupVsBaseline, 0.28, 1.05);
      const cycW = clamp(4 * 78 * scale - 10, 96, 290);
      body += `<text x="16" y="110" font-size="12" font-weight="600" fill="#5e32a8">EAGLE-3</text>`;
      for (let c = 0; c < 2; c++) {
        const cx = x0 + c * (cycW + 10);
        body += `<rect x="${cx.toFixed(1)}" y="92" width="${cycW.toFixed(1)}" height="30" rx="5" fill="#7b4bc4"/>`;
        body += `<text x="${(cx + cycW / 2).toFixed(1)}" y="111" text-anchor="middle" font-size="11" font-weight="600" fill="#fff">草稿+树验证 → 4 tok (${res.eagleSpec.cycleMs.toFixed(1)}ms)</text>`;
      }
      body += `<text x="${x0}" y="148" font-size="11.5" fill="#5e32a8">同等 8 个输出 Token：有效速度 ${res.decodeSpeedupVsBaseline.toFixed(2)}×（每步有效 TPOT ${res.steadyTpotMs.toFixed(2)} ms）</text>`;
    }

    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="当前推理调度模式下的请求时间线示意图"><title>调度模式时间线示意</title>`
      + `<rect x="0" y="0" width="${W}" height="${H}" fill="#f8faff" rx="8"/>`
      + `<text x="16" y="24" font-size="12.5" font-weight="600" fill="#23364b">推理时间线示意（示意比例，数值由上方解析模型实时计算）</text>`
      + `${body}`
      + `</svg>`;
  }

  const api = {
    HARDWARE_PRESETS,
    MODEL_PRESETS,
    ANIMATION_REGIMES,
    computeRidgePoint,
    kvBytesPerToken,
    rooflineMetrics,
    kvTransferTimeMs,
    speculativeSpeedup,
    evaluateServing,
    renderRooflineSvg,
    renderTimelineSvg
  };

  root.ModernServingLab = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  if (typeof document === 'undefined') return;

  function init() {
    const modelEl = document.getElementById('mssModel');
    const hwEl = document.getElementById('mssHardware');
    const batchEl = document.getElementById('mssBatch');
    const promptEl = document.getElementById('mssPrompt');
    const modeEl = document.getElementById('mssMode');
    const netEl = document.getElementById('mssNetBw');

    if (!modelEl || !hwEl || !batchEl || !promptEl || !modeEl || !netEl) return;

    const batchVal = document.getElementById('mssBatchVal');
    const promptVal = document.getElementById('mssPromptVal');
    const readoutEl = document.getElementById('mssReadout');
    const summaryEl = document.getElementById('mssSummary');
    const roofSvgEl = document.getElementById('mssRooflineSvg');
    const timeSvgEl = document.getElementById('mssTimelineSvg');
    const tableBody = document.getElementById('mssMetricsRows');
    const resetBtn = document.getElementById('mssReset');
    const stageStripEl = document.getElementById('mssStageStrip');

    let animIdx = 0;

    function updateStagePills(activeIdx) {
      if (!stageStripEl) return;
      stageStripEl.querySelectorAll('.anim-stage-pill').forEach((pill, i) => {
        pill.classList.toggle('active', i === activeIdx);
        pill.classList.toggle('done', activeIdx > i);
      });
    }

    function render() {
      const batchSize = Number(batchEl.value);
      const promptLength = Number(promptEl.value);
      if (batchVal) batchVal.textContent = String(batchSize);
      if (promptVal) promptVal.textContent = `${promptLength} tok`;

      const res = evaluateServing({
        modelId: modelEl.value,
        hardwareId: hwEl.value,
        batchSize,
        promptLength,
        mode: modeEl.value,
        netBwGbs: Number(netEl.value)
      });

      if (readoutEl) {
        readoutEl.innerHTML =
          `<span>硬件拐点 Ridge = <strong>${res.ridge.toFixed(1)} FLOPs/B</strong></span>`
          + `<span>Decode AI = <strong>${res.decode.ai.toFixed(2)}</strong>（${res.decode.regimeLabel}）</span>`
          + `<span>算力利用率 = <strong>${(res.decode.computeUtilization * 100).toFixed(1)}%</strong></span>`
          + `<span>估算 TTFT = <strong>${res.ttftMs.toFixed(1)} ms</strong></span>`
          + `<span>平稳 / 尖刺 TPOT = <strong>${res.steadyTpotMs.toFixed(2)} / ${res.spikeTpotMs.toFixed(1)} ms</strong></span>`;
      }

      if (summaryEl) summaryEl.textContent = res.summary;
      if (roofSvgEl) roofSvgEl.innerHTML = renderRooflineSvg(res);
      if (timeSvgEl) timeSvgEl.innerHTML = renderTimelineSvg(res);

      if (tableBody) {
        tableBody.innerHTML = [
          ['Decode 单步（当前 B, L）', `${res.decode.ai.toFixed(2)} FLOPs/B`, `${(res.decode.computeUtilization * 100).toFixed(1)}%`, `${res.decode.timeMs.toFixed(2)} ms`, res.decode.regimeLabel],
          ['Prefill 完整输入（长度 L）', `${res.prefill.ai.toFixed(1)} FLOPs/B`, `${(res.prefill.computeUtilization * 100).toFixed(1)}%`, `${res.prefill.timeMs.toFixed(2)} ms`, res.prefill.regimeLabel],
          ['Chunked Prefill 混批单步（512 tok 块）', `${res.chunkedStep.ai.toFixed(1)} FLOPs/B`, `${(res.chunkedStep.computeUtilization * 100).toFixed(1)}%`, `${res.chunkedStep.timeMs.toFixed(2)} ms`, res.chunkedStep.regimeLabel],
          ['EAGLE-3 树验证（6 节点/请求）', `${res.eagleVerify.ai.toFixed(1)} FLOPs/B`, `${(res.eagleVerify.computeUtilization * 100).toFixed(1)}%`, `${res.eagleVerify.timeMs.toFixed(2)} ms（有效 TPOT ${res.eagleSpec.effectiveTpotMs.toFixed(2)} ms）`, `有效加速 ${res.eagleSpec.speedup.toFixed(2)}×`],
          ['PD 分离 KV 搬运载荷', `${(res.kvPayloadBytes / 1e6).toFixed(1)} MB`, `网络 ${res.netBwGbs} GB/s`, `${res.rawKvTransferMs.toFixed(2)} ms`, res.rawKvTransferMs > res.prefill.timeMs * 0.8 ? '网络带宽偏紧' : 'RDMA 传输充裕']
        ].map(row => `<tr>${row.map((cell, i) => i === 0 ? `<td><strong>${escapeXml(cell)}</strong></td>` : `<td>${escapeXml(cell)}</td>`).join('')}</tr>`).join('');
      }
    }

    function applyRegime(r) {
      modelEl.value = r.modelId;
      hwEl.value = r.hardwareId;
      batchEl.value = String(r.batchSize);
      promptEl.value = String(r.promptLength);
      modeEl.value = r.mode;
      netEl.value = String(r.netBwGbs);
      render();
    }

    [modelEl, hwEl, batchEl, promptEl, modeEl, netEl].forEach(el => {
      el.addEventListener('input', render);
      el.addEventListener('change', render);
    });

    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        animIdx = 0;
        applyRegime(ANIMATION_REGIMES[0]);
        updateStagePills(-1);
      });
    }

    if (root.Lesson && typeof root.Lesson.attachPlayer === 'function') {
      root.Lesson.attachPlayer({
        mount: '#mssPlayerMount',
        label: 'Roofline 与推理调度演进动画演示',
        total: ANIMATION_REGIMES.length,
        current: () => animIdx,
        intervalMs: 1700,
        stopOnContainer: '#mssWorkbench',
        reset: () => {
          animIdx = 0;
          updateStagePills(-1);
        },
        step: () => {
          if (animIdx >= ANIMATION_REGIMES.length) return false;
          applyRegime(ANIMATION_REGIMES[animIdx]);
          updateStagePills(animIdx);
          animIdx += 1;
          return animIdx < ANIMATION_REGIMES.length;
        },
        describe: (idx, max) => {
          if (idx <= 0) return `准备就绪：点击播放从 B=1 带宽瓶颈演进到 PD 分离与大 Batch 算力屋顶（共 ${max} 幕）`;
          const cur = ANIMATION_REGIMES[Math.min(idx - 1, max - 1)];
          return `第 ${idx} / ${max} 幕 · ${cur.title}`;
        }
      });
    }

    render();
  }

  init();
})(typeof globalThis !== 'undefined' ? globalThis : this);
