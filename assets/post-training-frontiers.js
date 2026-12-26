(function (root) {
  'use strict';

  const DEFAULT_WSD = Object.freeze({
    totalSteps: 1000,
    warmupSteps: 100,
    stableEndStep: 800,
    maxLr: 3e-4,
    minLr: 3e-5,
    decayType: 'linear'
  });

  const DEFAULT_OVERLONG = Object.freeze({
    lMax: 20,
    lCache: 5
  });

  const BASE_RESPONSES = Object.freeze([
    Object.freeze({
      id: 'R1',
      label: '短回答',
      note: '第 2 个 Token（“反向验算”）初始概率仅 0.05，更新后升至 0.062（ρ = 1.24）',
      length: 4,
      baseCorrect: 1,
      tokenRatios: Object.freeze([1.04, 1.24, 1.02, 1.00]),
      highlightIndex: 1,
      highlightKind: 'explore'
    }),
    Object.freeze({
      id: 'R2',
      label: '可调比率',
      note: '第 3 个 Token 因专家路由切换出现比率尖刺（可调，默认 ρ = 2.60），其余 11 个 Token 接近 1.0',
      length: 12,
      baseCorrect: 1,
      tokenRatios: Object.freeze([1.02, 1.01, 2.60, 0.99, 1.03, 1.01, 1.00, 1.02, 0.98, 1.01, 1.02, 1.00]),
      highlightIndex: 2,
      highlightKind: 'moe_spike'
    }),
    Object.freeze({
      id: 'R3',
      label: '长回答',
      note: '长度 18',
      length: 18,
      baseCorrect: 1,
      tokenRatios: Object.freeze([1.03, 1.01, 1.00, 1.02, 0.99, 1.01, 1.02, 1.00, 1.01, 0.99, 1.00, 1.02, 1.01, 1.00, 0.98, 1.01, 1.02, 1.00]),
      highlightIndex: -1,
      highlightKind: 'overlong'
    }),
    Object.freeze({
      id: 'R4',
      label: '长回答',
      note: '长度 16',
      length: 16,
      baseCorrect: 0,
      tokenRatios: Object.freeze([0.92, 0.95, 0.94, 0.96, 0.93, 0.97, 0.95, 0.94, 0.96, 0.92, 0.95, 0.94, 0.96, 0.93, 0.95, 0.94]),
      highlightIndex: -1,
      highlightKind: 'verbose_wrong'
    })
  ]);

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

  function wsdLearningRate(step, opts) {
    const cfg = Object.assign({}, DEFAULT_WSD, opts || {});
    const total = Math.max(1, Number(cfg.totalSteps));
    const warmup = clamp(Number(cfg.warmupSteps), 0, total);
    const stableEnd = clamp(Number(cfg.stableEndStep), warmup, total);
    const maxLr = Number(cfg.maxLr);
    const minLr = Number(cfg.minLr);
    const decayType = cfg.decayType === 'cosine' ? 'cosine' : 'linear';
    const t = clamp(Number(step), 0, total);

    if (!Number.isFinite(t) || !Number.isFinite(maxLr) || !Number.isFinite(minLr)) {
      throw new RangeError('WSD parameters must be finite numbers');
    }

    if (warmup > 0 && t < warmup) {
      return {
        step: t,
        phase: 'warmup',
        phaseLabel: 'Warmup（线性预热）',
        lr: maxLr * (t / warmup),
        branchable: false
      };
    }

    if (t <= stableEnd || stableEnd >= total) {
      return {
        step: t,
        phase: 'stable',
        phaseLabel: 'Stable（稳定平台 · 可随时分支退火）',
        lr: maxLr,
        branchable: true
      };
    }

    const decayLen = total - stableEnd;
    const progress = clamp((t - stableEnd) / decayLen, 0, 1);
    const factor = decayType === 'cosine'
      ? 0.5 * (1 + Math.cos(Math.PI * progress))
      : 1 - progress;
    const lr = minLr + (maxLr - minLr) * factor;
    return {
      step: t,
      phase: 'decay',
      phaseLabel: decayType === 'cosine' ? 'Decay（余弦退火 · Mid-training 精练）' : 'Decay（线性退火 · Mid-training 精练）',
      lr,
      branchable: false
    };
  }

  function overlongPenalty(length, lMax, lCache) {
    const len = Number(length);
    const maxL = Number(lMax);
    const cacheL = Number(lCache);
    if (!Number.isFinite(len) || !Number.isFinite(maxL) || !Number.isFinite(cacheL) || len < 0 || maxL <= 0 || cacheL < 0) {
      throw new RangeError('Invalid overlong shaping parameters');
    }
    if (cacheL === 0) {
      return len > maxL ? -1 : 0;
    }
    const softStart = maxL - cacheL;
    if (len <= softStart) return 0;
    if (len <= maxL) return -(len - softStart) / cacheL;
    return -1;
  }

  function groupAdvantages(rewards) {
    if (!Array.isArray(rewards) || rewards.length === 0) {
      throw new RangeError('rewards must be a non-empty array');
    }
    const vals = rewards.map(Number);
    if (vals.some(v => !Number.isFinite(v))) {
      throw new RangeError('rewards must contain finite numbers');
    }
    const n = vals.length;
    const mean = vals.reduce((s, v) => s + v, 0) / n;
    const variance = vals.reduce((s, v) => s + (v - mean) * (v - mean), 0) / n;
    const std = Math.sqrt(variance);
    const zeroVariance = std <= 1e-12;
    const advantages = zeroVariance ? vals.map(() => 0) : vals.map(v => (v - mean) / std);
    return { mean, variance, std, zeroVariance, advantages };
  }

  function sequenceImportanceRatio(tokenRatios) {
    if (!Array.isArray(tokenRatios) || tokenRatios.length === 0) {
      throw new RangeError('tokenRatios must be a non-empty array');
    }
    let logSum = 0;
    for (let i = 0; i < tokenRatios.length; i++) {
      const r = Number(tokenRatios[i]);
      if (!Number.isFinite(r) || r <= 0) {
        throw new RangeError('Each token importance ratio must be finite and positive');
      }
      logSum += Math.log(r);
    }
    return Math.exp(logSum / tokenRatios.length);
  }

  function clippedSurrogate(ratio, advantage, epsLow, epsHigh) {
    const low = 1 - epsLow;
    const high = 1 + epsHigh;
    const clippedRatio = clamp(ratio, low, high);
    const unclipped = ratio * advantage;
    const clipped = clippedRatio * advantage;
    const objective = Math.min(unclipped, clipped);
    const isClipped = advantage !== 0 && ((advantage > 0 && ratio > high) || (advantage < 0 && ratio < low));
    return {
      ratio,
      clippedRatio,
      objective,
      isClipped,
      gradActive: advantage !== 0 && !isClipped
    };
  }

  function buildBatch(options) {
    const opts = options || {};
    const groupMode = opts.groupMode || 'informative';
    const moeSpike = clamp(Number(opts.moeSpike ?? 2.60), 1.0, 4.0);
    return BASE_RESPONSES.map(item => {
      const ratios = item.tokenRatios.slice();
      if (item.id === 'R2') ratios[2] = moeSpike;
      let correct = item.baseCorrect;
      if (groupMode === 'all_wrong') correct = 0;
      else if (groupMode === 'all_correct') correct = 1;
      return {
        id: item.id,
        label: item.label + ' · ' + (correct ? '正确' : '错误'),
        correct,
        note: item.id === 'R2' ? '第 3 个词比率 ' + moeSpike.toFixed(2) : item.note,
        length: ratios.length,
        baseReward: ['half', 'raw'].includes(opts.rewardScale) ? correct : 2 * correct - 1,
        tokenRatios: ratios,
        highlightIndex: item.highlightIndex,
        highlightKind: item.highlightKind
      };
    });
  }

  function evaluateBatch(options) {
    const opts = options || {};
    const algo = opts.algo || 'dapo';
    const groupMode = opts.groupMode || 'informative';
    const epsLow = clamp(Number(opts.epsLow ?? 0.20), 0.0001, 0.45);
    const epsHigh = clamp(Number(opts.epsHigh ?? (algo === 'grpo' ? 0.20 : 0.28)), 0.0001, 0.50);
    const moeSpike = clamp(Number(opts.moeSpike ?? 2.60), 1.0, 4.0);
    const lMax = Number(opts.lMax ?? DEFAULT_OVERLONG.lMax);
    const lCache = Number(opts.lCache ?? (algo === 'dapo' ? DEFAULT_OVERLONG.lCache : 0));
    const useOverlongShaping = opts.useOverlongShaping !== undefined ? Boolean(opts.useOverlongShaping) : (algo === 'dapo' && lCache > 0);
    const useDynamicSampling = opts.useDynamicSampling !== undefined ? Boolean(opts.useDynamicSampling) : (algo === 'dapo');
    const useTokenLevel = opts.useTokenLevel !== undefined ? Boolean(opts.useTokenLevel) : (algo === 'dapo');

    const batch = buildBatch({ groupMode, moeSpike, rewardScale: opts.rewardScale });
    const totalTokens = batch.reduce((s, r) => s + r.length, 0);
    const g = batch.length;

    const rawRewards = batch.map(r => r.baseReward);
    const penalty = r => useOverlongShaping ? overlongPenalty(r.length, lMax, lCache) * (opts.rewardScale === 'half' ? 0.5 : 1) : 0;
    const shapedRewards = batch.map(r => {
      const pen = penalty(r);
      return r.baseReward + pen;
    });

    const baseStats = groupAdvantages(rawRewards);
    const effectiveStats = groupAdvantages(shapedRewards);
    const dynamicFiltered = useDynamicSampling && baseStats.zeroVariance;

    const rows = batch.map((r, idx) => {
      const pen = penalty(r);
      const advantage = effectiveStats.advantages[idx];
      const seqRatio = sequenceImportanceRatio(r.tokenRatios);
      const maxTokenRatio = Math.max(...r.tokenRatios);
      const minTokenRatio = Math.min(...r.tokenRatios);

      const tokenResults = r.tokenRatios.map(ratio => clippedSurrogate(ratio, advantage, epsLow, epsHigh));
      const clippedTokens = tokenResults.filter(x => x.isClipped).length;
      const activeTokens = tokenResults.filter(x => x.gradActive).length;
      const meanTokenObj = tokenResults.reduce((s, x) => s + x.objective, 0) / r.length;

      const seqResult = clippedSurrogate(seqRatio, advantage, epsLow, epsHigh);

      const sampleShare = 1 / g;
      const tokenShare = r.length / totalTokens;
      const appliedShare = dynamicFiltered ? 0 : useTokenLevel ? tokenShare : sampleShare;
      const perTokenWeight = appliedShare / r.length;

      const contribution = dynamicFiltered ? 0 : algo === 'gspo'
        ? appliedShare * seqResult.objective
        : appliedShare * meanTokenObj;

      return {
        id: r.id,
        label: r.label,
        note: r.note,
        length: r.length,
        correct: r.correct,
        baseReward: r.baseReward,
        overlongPenalty: pen,
        finalReward: shapedRewards[idx],
        advantage,
        seqRatio,
        maxTokenRatio,
        minTokenRatio,
        clippedTokens,
        activeTokens,
        seqClipped: seqResult.isClipped,
        seqGradActive: seqResult.gradActive,
        exploreTokenClipped: r.id === 'R1' ? tokenResults[1].isClipped : false,
        moeSpikeTokenClipped: r.id === 'R2' ? tokenResults[2].isClipped : false,
        sampleShare,
        tokenShare,
        appliedShare,
        perTokenWeight,
        meanTokenObj,
        seqObjective: seqResult.objective,
        contribution
      };
    });

    const totalObjective = dynamicFiltered ? 0 : rows.reduce((s, x) => s + x.contribution, 0);
    const totalClippedTokens = rows.reduce((s, x) => s + x.clippedTokens, 0);
    const r1 = rows[0];
    const r2 = rows[1];
    const r3 = rows[2];
    const r4 = rows[3];

    const bounds = (epsLow === epsHigh ? '对称' : '非对称') +
      '区间 [' + (1-epsLow).toFixed(4) + ', ' + (1+epsHigh).toFixed(4) + ']。';
    const lengthNote = useOverlongShaping
      ? '长度扣分 R3 ' + Math.abs(r3.overlongPenalty).toFixed(2) + '、R4 ' + Math.abs(r4.overlongPenalty).toFixed(2) + '。'
      : '长度软罚已关闭。';
    let diagnosis;
    if (dynamicFiltered) {
      diagnosis = '判对标记全同，整组过滤。表中优势仅供过滤前对照，本页不补采。';
    } else if (effectiveStats.zeroVariance) {
      diagnosis = '最终奖励相同，优势均为 0，本组没有策略奖励梯度。';
    } else if (algo === 'gspo') {
      diagnosis = 'R2 第 3 个词 ρ = ' + moeSpike.toFixed(2) + '，序列几何均值 ' +
        r2.seqRatio.toFixed(6) + (r2.seqClipped ? '，整条触发裁剪。' : '，整条未触发裁剪。') +
        '这里只比较比率，未测专家路由。';
    } else {
      diagnosis = 'R1 的 1.24 ' + (r1.exploreTokenClipped ? '触发' : '未触发') +
        '裁剪。R2 第 3 个词 ρ = ' + moeSpike.toFixed(2) + (r2.moeSpikeTokenClipped ? '，触发裁剪。' : '，未触发裁剪。') +
        'R4 的单词归一化系数为 R1 的 ' + (100*r4.perTokenWeight/r1.perTokenWeight).toFixed(0) +
        '%。目标贡献还取决于优势和裁剪后的代理项。';
    }
    diagnosis = bounds + lengthNote + diagnosis;

    return {
      algo,
      groupMode,
      epsLow,
      epsHigh,
      moeSpike,
      lMax,
      lCache,
      useOverlongShaping,
      useDynamicSampling,
      useTokenLevel,
      totalTokens,
      baseStats,
      effectiveStats,
      dynamicFiltered,
      totalObjective,
      totalClippedTokens,
      rows,
      diagnosis
    };
  }

  const ANIMATION_SCENES = Object.freeze([
    Object.freeze({
      title: '场景 1 · Vanilla GRPO 暴露痛点',
      algo: 'grpo',
      groupMode: 'informative',
      epsLow: 0.20,
      epsHigh: 0.20,
      moeSpike: 2.60,
      lCache: 0,
      wsdStep: 500
    }),
    Object.freeze({
      title: '场景 2 · DAPO 调整裁剪、平均与奖励',
      algo: 'dapo',
      groupMode: 'informative',
      epsLow: 0.20,
      epsHigh: 0.28,
      moeSpike: 2.60,
      lCache: 5,
      wsdStep: 860
    }),
    Object.freeze({
      title: '场景 3 · 全错基础同分组与 Dynamic Sampling',
      algo: 'dapo',
      groupMode: 'all_wrong',
      epsLow: 0.20,
      epsHigh: 0.28,
      moeSpike: 2.60,
      lCache: 5,
      wsdStep: 900
    }),
    Object.freeze({
      title: '场景 4 · GSPO 对照序列与单词比率',
      algo: 'gspo',
      groupMode: 'informative',
      epsLow: 0.20,
      epsHigh: 0.28,
      moeSpike: 3.40,
      lCache: 0,
      wsdStep: 960
    })
  ]);

  function renderRatioSvg(res) {
    const W = 780, H = 250;
    const padL = 70, padR = 30, padT = 36, padB = 48;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxVal = Math.max(2.0, res.moeSpike + 0.35);
    const yOf = v => padT + plotH * (1 - clamp(v, 0, maxVal) / maxVal);

    const lowY = yOf(1 - res.epsLow);
    const highY = yOf(1 + res.epsHigh);
    const oneY = yOf(1.0);
    const groupW = plotW / res.rows.length;

    let bars = '';
    res.rows.forEach((row, i) => {
      const cx = padL + groupW * (i + 0.5);
      const barW = 46;
      const x1 = cx - barW - 6;
      const x2 = cx + 6;
      const tokPeak = row.advantage < 0 ? row.minTokenRatio : row.maxTokenRatio;
      const yTok = yOf(tokPeak);
      const ySeq = yOf(row.seqRatio);
      const hTok = Math.max(2, padT + plotH - yTok);
      const hSeq = Math.max(2, padT + plotH - ySeq);
      const tokColor = (row.clippedTokens > 0) ? '#b96532' : '#3866d9';
      const seqColor = row.seqClipped ? '#b96532' : '#188778';

      bars += `<rect x="${x1.toFixed(1)}" y="${yTok.toFixed(1)}" width="${barW}" height="${hTok.toFixed(1)}" rx="5" fill="${tokColor}" opacity="0.88"/>`;
      bars += `<text x="${(x1 + barW / 2).toFixed(1)}" y="${(yTok - 6).toFixed(1)}" text-anchor="middle" font-size="11" fill="#23364b">${tokPeak.toFixed(2)}</text>`;
      bars += `<rect x="${x2.toFixed(1)}" y="${ySeq.toFixed(1)}" width="${barW}" height="${hSeq.toFixed(1)}" rx="5" fill="${seqColor}" opacity="0.90"/>`;
      bars += `<text x="${(x2 + barW / 2).toFixed(1)}" y="${(ySeq - 6).toFixed(1)}" text-anchor="middle" font-size="11" fill="#176f60">${row.seqRatio.toFixed(3)}</text>`;
      bars += `<text x="${cx.toFixed(1)}" y="${H - 24}" text-anchor="middle" font-size="12" font-weight="600" fill="#23364b">${escapeXml(row.id)}（${row.length} tok）</text>`;
      bars += `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#65788c">${res.dynamicFiltered ? '已过滤 · 权重 0%' : '归一化系数 ' + (row.appliedShare * 100).toFixed(1) + '%'}</text>`;
    });

    const ticks = [0, 1.0, 2.0, Math.round(maxVal * 10) / 10].filter((v, idx, arr) => v <= maxVal && arr.indexOf(v) === idx);
    let grid = '';
    ticks.forEach(t => {
      const y = yOf(t);
      grid += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#e3ebf4" stroke-width="1"/>`;
      grid += `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#65788c">${t.toFixed(1)}</text>`;
    });

    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="每条响应的极端单 Token 比率与 GSPO 序列几何平均比率对照"><title>单 Token 极端比率 vs 序列几何平均比率</title>`
      + `<rect x="0" y="0" width="${W}" height="${H}" fill="#f8faff" rx="8"/>`
      + `${grid}`
      + `<rect x="${padL}" y="${highY.toFixed(1)}" width="${plotW}" height="${lowY - highY.toFixed(1)}" fill="#188778" opacity="0.10"/>`
      + `<line x1="${padL}" y1="${highY.toFixed(1)}" x2="${W - padR}" y2="${highY.toFixed(1)}" stroke="#188778" stroke-dasharray="5 4" stroke-width="1.5"/>`
      + `<line x1="${padL}" y1="${lowY.toFixed(1)}" x2="${W - padR}" y2="${lowY.toFixed(1)}" stroke="#188778" stroke-dasharray="5 4" stroke-width="1.5"/>`
      + `<line x1="${padL}" y1="${oneY.toFixed(1)}" x2="${W - padR}" y2="${oneY.toFixed(1)}" stroke="#8ea2ba" stroke-width="1"/>`
      + `<text x="${W - padR - 4}" y="20" text-anchor="end" font-size="11" fill="#176f60">上界 ${(1 + res.epsHigh).toFixed(4)}</text>`
      + `<text x="${padL + 6}" y="20" font-size="12" fill="#23364b" font-weight="600">${res.dynamicFiltered ? '过滤前对照 · ' : ''}左柱：单 Token 比率极值；右柱：序列几何均值（橙色表示触发裁剪）</text>`
      + `${bars}`
      + `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#9cb0c8" stroke-width="1.2"/>`
      + `<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#9cb0c8" stroke-width="1.2"/>`
      + `</svg>`;
  }

  function renderWsdSvg(step, decayType) {
    const W = 780, H = 200;
    const padL = 70, padR = 30, padT = 30, padB = 38;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const cfg = Object.assign({}, DEFAULT_WSD, { decayType });
    const xOf = t => padL + (t / cfg.totalSteps) * plotW;
    const yOf = lr => padT + plotH * (1 - lr / (cfg.maxLr * 1.15));

    const pts = [];
    for (let t = 0; t <= cfg.totalSteps; t += 20) {
      const r = wsdLearningRate(t, cfg);
      pts.push(`${xOf(t).toFixed(1)},${yOf(r.lr).toFixed(1)}`);
    }
    const cur = wsdLearningRate(step, cfg);
    const cx = xOf(cur.step), cy = yOf(cur.lr);

    // Branch preview starting at step 500
    const branchPts = [];
    for (let dt = 0; dt <= 160; dt += 20) {
      const p = dt / 160;
      const factor = cfg.decayType === 'cosine' ? 0.5 * (1 + Math.cos(Math.PI * p)) : (1 - p);
      const lr = cfg.minLr + (cfg.maxLr - cfg.minLr) * factor;
      branchPts.push(`${xOf(500 + dt).toFixed(1)},${yOf(lr).toFixed(1)}`);
    }

    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="WSD 学习率调度与 Mid-training 分支退火曲线"><title>WSD 学习率调度曲线</title>`
      + `<rect x="0" y="0" width="${W}" height="${H}" fill="#f8faff" rx="8"/>`
      + `<rect x="${xOf(0).toFixed(1)}" y="${padT}" width="${(xOf(cfg.warmupSteps) - xOf(0)).toFixed(1)}" height="${plotH}" fill="#3866d9" opacity="0.06"/>`
      + `<rect x="${xOf(cfg.warmupSteps).toFixed(1)}" y="${padT}" width="${(xOf(cfg.stableEndStep) - xOf(cfg.warmupSteps)).toFixed(1)}" height="${plotH}" fill="#188778" opacity="0.06"/>`
      + `<rect x="${xOf(cfg.stableEndStep).toFixed(1)}" y="${padT}" width="${(xOf(cfg.totalSteps) - xOf(cfg.stableEndStep)).toFixed(1)}" height="${plotH}" fill="#b96532" opacity="0.08"/>`
      + `<polyline points="${branchPts.join(' ')}" fill="none" stroke="#188778" stroke-width="2" stroke-dasharray="5 4"/>`
      + `<text x="${xOf(610).toFixed(1)}" y="${(yOf(cfg.maxLr * 0.55)).toFixed(1)}" font-size="11" fill="#176f60">中途分支退火（无需重训）</text>`
      + `<polyline points="${pts.join(' ')}" fill="none" stroke="#3866d9" stroke-width="2.6"/>`
      + `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="6" fill="#b96532" stroke="#ffffff" stroke-width="2"/>`
      + `<text x="${xOf(50).toFixed(1)}" y="${padT + 16}" text-anchor="middle" font-size="11" fill="#3866d9">Warmup</text>`
      + `<text x="${xOf(450).toFixed(1)}" y="${padT + 16}" text-anchor="middle" font-size="11" fill="#176f60">Stable 平台（100–800 步）</text>`
      + `<text x="${xOf(900).toFixed(1)}" y="${padT + 16}" text-anchor="middle" font-size="11" fill="#b96532">Decay 退火</text>`
      + `<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#9cb0c8" stroke-width="1.2"/>`
      + `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#9cb0c8" stroke-width="1.2"/>`
      + `<text x="${padL - 8}" y="${(yOf(cfg.maxLr) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#65788c">3.0e-4</text>`
      + `<text x="${padL - 8}" y="${(yOf(cfg.minLr) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#65788c">0.3e-4</text>`
      + `<text x="${W / 2}" y="${H - 10}" text-anchor="middle" font-size="11" fill="#65788c">训练步数 t = ${cur.step} / ${cfg.totalSteps} · 当前学习率 ${(cur.lr * 1e4).toFixed(2)} × 10⁻⁴（${escapeXml(cur.phaseLabel)}）</text>`
      + `</svg>`;
  }

  const api = {
    DEFAULT_WSD,
    DEFAULT_OVERLONG,
    BASE_RESPONSES,
    ANIMATION_SCENES,
    wsdLearningRate,
    overlongPenalty,
    groupAdvantages,
    sequenceImportanceRatio,
    clippedSurrogate,
    buildBatch,
    evaluateBatch,
    renderRatioSvg,
    renderWsdSvg
  };

  root.PostTrainingFrontiersLab = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  if (typeof document === 'undefined') return;

  function init() {
    const algoEl = document.getElementById('ptfAlgo');
    const groupEl = document.getElementById('ptfGroupMode');
    const epsLowEl = document.getElementById('ptfEpsLow');
    const epsHighEl = document.getElementById('ptfEpsHigh');
    const spikeEl = document.getElementById('ptfMoeSpike');
    const lCacheEl = document.getElementById('ptfLCache');
    const wsdStepEl = document.getElementById('ptfWsdStep');
    const wsdDecayEl = document.getElementById('ptfWsdDecay');

    if (!algoEl || !groupEl || !epsLowEl || !epsHighEl || !spikeEl || !lCacheEl) return;

    const epsLowVal = document.getElementById('ptfEpsLowVal');
    const epsHighVal = document.getElementById('ptfEpsHighVal');
    const spikeVal = document.getElementById('ptfMoeSpikeVal');
    const wsdStepVal = document.getElementById('ptfWsdStepVal');
    const readoutEl = document.getElementById('ptfReadout');
    const diagEl = document.getElementById('ptfDiagnosis');
    const tbodyEl = document.getElementById('ptfRows');
    const ratioSvgEl = document.getElementById('ptfRatioSvg');
    const wsdSvgEl = document.getElementById('ptfWsdSvg');
    const wsdReadoutEl = document.getElementById('ptfWsdReadout');
    const resetBtn = document.getElementById('ptfReset');
    const stageStripEl = document.getElementById('ptfStageStrip');

    const scaleEl = document.getElementById('ptfRewardScale');
    const paperBtn = document.getElementById('ptfPaper');
    let modeLabel = '默认';
    let animCursor = 0;

    function updateStagePills(activeIdx) {
      if (!stageStripEl) return;
      const pills = stageStripEl.querySelectorAll('.anim-stage-pill');
      pills.forEach((pill, i) => {
        pill.classList.toggle('active', i === activeIdx);
        pill.classList.toggle('done', activeIdx > i);
      });
    }

    function render() {
      const algo = algoEl.value;
      const groupMode = groupEl.value;
      const epsLow = Number(epsLowEl.value);
      const epsHigh = Number(epsHighEl.value);
      const moeSpike = Number(spikeEl.value);
      const lCache = Number(lCacheEl.value);

      if (epsLowVal) epsLowVal.textContent = epsLow.toFixed(4);
      if (epsHighVal) epsHighVal.textContent = epsHigh.toFixed(4);
      if (spikeVal) spikeVal.textContent = moeSpike.toFixed(2);

      const res = evaluateBatch({
        algo,
        groupMode,
        epsLow,
        epsHigh,
        moeSpike,
        lCache,
        rewardScale: scaleEl.value,
        useOverlongShaping: lCache > 0,
        useDynamicSampling: algo === 'dapo',
        useTokenLevel: algo === 'dapo'
      });

      if (readoutEl) {
        const algoName = algo === 'grpo' ? 'GRPO' : (algo === 'dapo' ? 'DAPO' : 'GSPO');
        readoutEl.innerHTML =
          `<span>算法：<strong>${algoName} · ${modeLabel}</strong></span>`
          + `<span>惩罚后组均值 μ = <strong>${res.effectiveStats.mean.toFixed(3)}</strong></span>`
          + `<span>标准差 σ = <strong>${res.effectiveStats.std.toFixed(3)}</strong></span>`
          + `<span>批量目标 J = <strong>${res.totalObjective.toFixed(6)}</strong></span>`
          + `<span>分组状态：<strong>${res.dynamicFiltered ? '动态采样已过滤（需补采）' : (res.effectiveStats.zeroVariance ? '参与计算但优势全零' : '正常参与更新')}</strong></span>`;
      }

      if (diagEl) diagEl.textContent = res.diagnosis;
      if (ratioSvgEl) ratioSvgEl.innerHTML = renderRatioSvg(res);

      if (tbodyEl) {
        tbodyEl.innerHTML = res.rows.map(r => {
          const clipNote = algo === 'gspo'
            ? (r.seqClipped ? '序列已裁剪（梯度=0）' : (r.advantage === 0 ? '零优势' : '序列梯度活跃'))
            : `${r.clippedTokens} / ${r.length} Token 被裁`;
          return `<tr>`
            + `<td><strong>${escapeXml(r.id)}</strong><br><span class="small muted">${escapeXml(r.label)}</span></td>`
            + `<td>${r.length}</td>`
            + `<td>${r.correct} / ${r.baseReward}</td><td>${r.finalReward.toFixed(2)}${r.overlongPenalty !== 0 ? ` <span class="small muted">(${r.overlongPenalty.toFixed(2)})</span>` : ''}</td>`
            + `<td>${r.advantage >= 0 ? '+' : ''}${r.advantage.toFixed(5)}</td>`
            + `<td>${(r.advantage < 0 ? r.minTokenRatio : r.maxTokenRatio).toFixed(2)}</td>`
            + `<td><strong>${r.seqRatio.toFixed(6)}</strong></td>`
            + `<td>${(r.appliedShare * 100).toFixed(1)}% <span class="small muted">(${(r.perTokenWeight * 100).toFixed(2)}%/tok)</span></td>`
            + `<td>${r.contribution.toFixed(6)}</td>`
            + `<td>${res.dynamicFiltered ? '已过滤，无贡献' : escapeXml(clipNote)}</td>`
            + `</tr>`;
        }).join('');
      }

      if (wsdStepEl && wsdDecayEl) {
        const t = Number(wsdStepEl.value);
        const decayType = wsdDecayEl.value;
        if (wsdStepVal) wsdStepVal.textContent = String(t);
        const w = wsdLearningRate(t, { decayType });
        if (wsdReadoutEl) {
          wsdReadoutEl.innerHTML =
            `<span>步数 t = <strong>${w.step} / 1000</strong></span>`
            + `<span>当前阶段：<strong>${escapeXml(w.phaseLabel)}</strong></span>`
            + `<span>学习率 η = <strong>${(w.lr * 1e4).toFixed(2)} × 10⁻⁴</strong></span>`
            + `<span>当前处于稳定平台：<strong>${w.branchable ? '是（Stable 平台）' : '否'}</strong></span>`;
        }
        if (wsdSvgEl) wsdSvgEl.innerHTML = renderWsdSvg(t, decayType);
      }
    }

    function applyScene(scene, label = '演示') {
      modeLabel = label;
      scaleEl.value = 'signed';
      wsdDecayEl.value = 'linear';
      algoEl.value = scene.algo;
      groupEl.value = scene.groupMode;
      epsLowEl.value = String(scene.epsLow);
      epsHighEl.value = String(scene.epsHigh);
      spikeEl.value = String(scene.moeSpike);
      lCacheEl.value = String(scene.lCache);
      if (wsdStepEl) wsdStepEl.value = String(scene.wsdStep);
      render();
    }

    function customize() {
      animCursor = 0;
      modeLabel = '自定义';
      updateStagePills(-1);
      if (player) player.sync();
      render();
    }

    algoEl.addEventListener('change', () => {
      epsLowEl.value = '0.20';
      epsHighEl.value = algoEl.value === 'grpo' ? '0.20' : '0.28';
      lCacheEl.value = algoEl.value === 'dapo' ? '5' : '0';
      customize();
    });
    paperBtn.addEventListener('click', () => {
      if (player) player.stop();
      algoEl.value = 'gspo';
      epsLowEl.value = '0.0003';
      epsHighEl.value = '0.0004';
      customize();
    });
    [groupEl, epsLowEl, epsHighEl, spikeEl, lCacheEl, scaleEl, wsdStepEl, wsdDecayEl].forEach(el => {
      if (!el) return;
      el.addEventListener('input', customize);
      el.addEventListener('change', customize);
    });

    let player;
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        if (player) player.stop();
        if (wsdDecayEl) wsdDecayEl.value = 'linear';
        animCursor = 0;
        applyScene({ ...ANIMATION_SCENES[1], wsdStep: 900 }, '默认');
        updateStagePills(-1);
        if (player) player.sync();
      });
    }

    if (root.Lesson && typeof root.Lesson.attachPlayer === 'function') {
      player = root.Lesson.attachPlayer({
        mount: '#ptfPlayerMount',
        label: '后训练算法诊断动画演示',
        total: ANIMATION_SCENES.length,
        current: () => animCursor,
        intervalMs: 1600,
        stopOnContainer: '#ptfWorkbench',
        reset: () => {
          animCursor = 0;
          updateStagePills(-1);
        },
        step: () => {
          if (animCursor >= ANIMATION_SCENES.length) return false;
          const scene = ANIMATION_SCENES[animCursor];
          applyScene(scene);
          updateStagePills(animCursor);
          animCursor += 1;
          return animCursor < ANIMATION_SCENES.length;
        },
        describe: (idx, max) => {
          if (idx <= 0 && modeLabel === '自定义') return '自定义设置 · 播放将从第 1 幕开始';
          if (idx <= 0) return `准备就绪：点击播放自动对比 4 组后训练故障与修正（共 ${max} 幕）`;
          const cur = ANIMATION_SCENES[Math.min(idx - 1, max - 1)];
          return `第 ${idx} / ${max} 幕 · ${cur.title}`;
        }
      });
    }

    render();
  }

  init();
})(typeof globalThis !== 'undefined' ? globalThis : this);
