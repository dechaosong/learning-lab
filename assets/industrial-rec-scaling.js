(function (root) {
  'use strict';

  const MODEL_ID = 'industrial-rec-scaling-v1';

  // Fixed user history (5 events) & static profile for deterministic, hand-verifiable ranking demo.
  // Latent 4 dimensions: [科普深度, 编程实战, 娱乐八卦, 实时本地]
  const USER_STATIC = Object.freeze([0.55, 0.45, 0.35, 0.30]);

  const HISTORY = Object.freeze([
    Object.freeze({ id: 'H1', title: '半导体光刻原理长片', category: '科普', action: '收藏+完播', strength: 1.4, recencyBias: 0.60, vec: Object.freeze([0.95, 0.20, 0.00, 0.10]) }),
    Object.freeze({ id: 'H2', title: 'GPU 架构图解系列', category: '科普', action: '点赞+完播', strength: 1.2, recencyBias: 0.50, vec: Object.freeze([0.90, 0.25, 0.05, 0.05]) }),
    Object.freeze({ id: 'H3', title: '物理学硬核实验拆解', category: '科普', action: '完播', strength: 1.0, recencyBias: 0.35, vec: Object.freeze([0.85, 0.30, 0.00, 0.10]) }),
    Object.freeze({ id: 'H4', title: '算子并行优化代码课', category: '编程', action: '点赞+完播', strength: 1.1, recencyBias: 0.45, vec: Object.freeze([0.30, 0.92, 0.00, 0.15]) }),
    Object.freeze({ id: 'H5', title: '娱乐热搜十秒速报', category: '娱乐', action: '2秒划走（负反馈）', strength: -0.7, recencyBias: 0.10, vec: Object.freeze([0.05, 0.00, 0.95, 0.10]) })
  ]);

  const CANDIDATES = Object.freeze([
    Object.freeze({ id: 'C1', title: '芯片制程与光刻机演进史', category: '科普', vec: Object.freeze([0.95, 0.25, 0.00, 0.10]), crossFeature: 0.35, basePop: 0.42, rel: 3 }),
    Object.freeze({ id: 'C2', title: '明星红毯热搜合集', category: '娱乐', vec: Object.freeze([0.05, 0.00, 0.96, 0.15]), crossFeature: 0.70, basePop: 0.95, rel: 0 }),
    Object.freeze({ id: 'C3', title: 'CUDA 内存合并访问实战', category: '编程', vec: Object.freeze([0.25, 0.94, 0.00, 0.15]), crossFeature: 0.45, basePop: 0.48, rel: 2 }),
    Object.freeze({ id: 'C4', title: '已关注作者·晚间本地技术沙龙直播', category: '实时交叉', vec: Object.freeze([0.45, 0.50, 0.05, 0.92]), crossFeature: 0.95, basePop: 0.55, rel: 3 }),
    Object.freeze({ id: 'C5', title: '量子纠错十分钟通俗讲', category: '科普', vec: Object.freeze([0.88, 0.20, 0.05, 0.05]), crossFeature: 0.30, basePop: 0.38, rel: 2 }),
    Object.freeze({ id: 'C6', title: '全网穿搭热榜 Top10', category: '泛热门', vec: Object.freeze([0.10, 0.05, 0.65, 0.35]), crossFeature: 0.50, basePop: 0.85, rel: 1 })
  ]);

  const ARCHS = Object.freeze([
    Object.freeze({
      id: 'dlrm',
      stepLabel: '① 传统 DLRM',
      name: 'DLRM 档 · 线性加权示例',
      mfu: 0.045,
      summary: '静态画像、均值历史、交叉特征与热度线性加权，均值忽略反馈正负。'
    }),
    Object.freeze({
      id: 'hstu',
      stepLabel: '② HSTU 序列转导',
      name: 'HSTU 档 · 逐点强度与标量门控',
      mfu: 0.24,
      summary: '强度加权的 SiLU 和除以 3，乘 sigmoid 门值，再加热度项。'
    }),
    Object.freeze({
      id: 'mtgr',
      stepLabel: '③ MTGR 特征融合',
      name: 'MTGR 档 · 跨候选标准化',
      mfu: 0.30,
      summary: '序列和交叉信号各沿六候选标准化。分项含常数 1，未实现 GLN。'
    }),
    Object.freeze({
      id: 'rankmixer',
      stepLabel: '④ RankMixer 硬件友好',
      name: 'RankMixer 档 · 两路加权',
      mfu: 0.45,
      summary: '根据交叉特征为两路打分分配非零权重。这里没有 Token 重排或稀疏路由。'
    })
  ]);

  function dot(a, b) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
  }

  function copyContrast(science, stories) {
    const total = science + stories;
    const z = [science, stories, 0].map(n => n*silu(1));
    const mean = z.reduce((a,b)=>a+b,0)/3;
    const variance = z.reduce((a,b)=>a+b*b,0)/3 - mean*mean;
    return {share:science/total, weight:total*silu(1), z, normalized:z.map(x=>(x-mean)/Math.sqrt(variance+1e-5))};
  }

  function silu(x) {
    return x / (1 + Math.exp(-x));
  }

  function sigmoid(x) {
    return 1 / (1 + Math.exp(-x));
  }

  function zNormalize(values) {
    const n = values.length;
    const mean = values.reduce((acc, v) => acc + v, 0) / n;
    const variance = values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / n;
    const std = Math.sqrt(variance) || 1;
    return values.map(v => (v - mean) / std);
  }

  function computeNdcgAtK(rankedItems, k = 3) {
    if (!Array.isArray(rankedItems) || !rankedItems.length) throw new RangeError('候选列表不能为空');
    const topK = Math.min(k, rankedItems.length);
    const dcg = list => list.slice(0, topK).reduce((sum, item, idx) => {
      return sum + (Math.pow(2, item.rel) - 1) / Math.log2(idx + 2);
    }, 0);
    const ideal = rankedItems.slice().sort((a, b) => b.rel - a.rel);
    const idcg = dcg(ideal);
    return idcg > 0 ? dcg(rankedItems) / idcg : 0;
  }

  function hstuRawScore(cand) {
    let pointwiseSum = 0;
    for (const h of HISTORY) {
      const gate = silu(2.0 * dot(cand.vec, h.vec) + h.recencyBias);
      pointwiseSum += gate * h.strength;
    }
    const seqSignal = pointwiseSum / 3.0;
    const outputGate = sigmoid(dot(USER_STATIC, cand.vec) + 0.5);
    return {
      pointwiseSum,
      seqSignal,
      outputGate,
      score: seqSignal * outputGate + 0.10 * cand.basePop
    };
  }

  function rankCandidates(archId) {
    const valid = ARCHS.find(a => a.id === archId);
    if (!valid) throw new RangeError('未知架构标识：' + archId);

    const avgHist = [0, 0, 0, 0];
    const weightedHist = [0, 0, 0, 0];
    for (const h of HISTORY) {
      for (let d = 0; d < 4; d++) {
        avgHist[d] += h.vec[d] / HISTORY.length;
        weightedHist[d] += (h.strength * h.vec[d]) / 3.0;
      }
    }

    const hstuDetails = CANDIDATES.map(c => hstuRawScore(c));
    const zSeq = zNormalize(hstuDetails.map(d => d.seqSignal));
    const zCross = zNormalize(CANDIDATES.map(c => c.crossFeature));

    const scored = CANDIDATES.map((cand, idx) => {
      let score = 0;
      let breakdown = '';
      if (archId === 'dlrm') {
        const staticSim = dot(USER_STATIC, cand.vec);
        const histSim = dot(avgHist, cand.vec);
        score = 0.35 * staticSim + 0.25 * histSim + 0.35 * cand.crossFeature + 0.55 * cand.basePop;
        breakdown = `静态画像 ${(0.35 * staticSim).toFixed(3)} + 均值历史 ${(0.25 * histSim).toFixed(3)} + 交叉 ${(0.35 * cand.crossFeature).toFixed(3)} + 热度 ${(0.55 * cand.basePop).toFixed(3)}`;
      } else if (archId === 'hstu') {
        const d = hstuDetails[idx];
        score = d.score;
        breakdown = `逐点强度和 ${d.pointwiseSum.toFixed(3)} → 门控后 ${(d.seqSignal * d.outputGate).toFixed(3)} + 热度 ${(0.10 * cand.basePop).toFixed(3)}（无人工交叉）`;
      } else if (archId === 'mtgr') {
        const staticBonus = 0.15 * dot(USER_STATIC, cand.vec);
        score = 1.0 + 0.65 * zSeq[idx] + 0.45 * zCross[idx] + staticBonus;
        breakdown = `常数 1 + 标准化序列项 ${(0.65 * zSeq[idx]).toFixed(3)} + 标准化交叉项 ${(0.45 * zCross[idx]).toFixed(3)} + 画像 ${staticBonus.toFixed(3)}`;
      } else {
        // Two scalar signals for the illustrative score, independent of the tensor lab.
        const head0SeqCand = dot(weightedHist.slice(0, 2), cand.vec.slice(0, 2)) + dot(weightedHist.slice(2, 4), cand.vec.slice(2, 4));
        const head1CrossCtx = cand.crossFeature * (0.65 + 0.5 * dot(USER_STATIC, cand.vec));
        // Both branches contribute to every candidate.
        const gateLogit = 1.8 * (cand.crossFeature - 0.60);
        const wCrossExpert = sigmoid(gateLogit);
        const wSeqExpert = 1 - wCrossExpert;
        const expertSeq = 0.72 * silu(head0SeqCand) + 0.32 * head1CrossCtx;
        const expertCross = 0.48 * silu(head0SeqCand) + 0.88 * head1CrossCtx;
        score = 0.55 + wSeqExpert * expertSeq + wCrossExpert * expertCross + 0.08 * zSeq[idx];
        breakdown = `0.55 + 序列侧 ${(wSeqExpert*expertSeq).toFixed(3)} + 交叉侧 ${(wCrossExpert*expertCross).toFixed(3)} + 标准化项 ${(0.08*zSeq[idx]).toFixed(3)}（权重 ${wSeqExpert.toFixed(2)}/${wCrossExpert.toFixed(2)}）`;
      }
      return {
        id: cand.id,
        title: cand.title,
        category: cand.category,
        rel: cand.rel,
        crossFeature: cand.crossFeature,
        basePop: cand.basePop,
        score,
        breakdown
      };
    });

    scored.sort((a, b) => (b.score - a.score) || a.id.localeCompare(b.id));
    return {
      archId,
      arch: valid,
      ranked: scored,
      top3Ids: scored.slice(0, 3).map(r => r.id),
      ndcg3: computeNdcgAtK(scored, 3)
    };
  }

  function computeHardwareLedger(archId, rawOpts = {}) {
    const arch = ARCHS.find(a => a.id === archId);
    if (!arch) throw new RangeError('未知架构标识：' + archId);
    const seqLen = Number(rawOpts.seqLen === undefined ? 128 : rawOpts.seqLen);
    const candidates = Number(rawOpts.candidates === undefined ? 64 : rawOpts.candidates);
    const userCompress = rawOpts.userCompress === undefined ? true : Boolean(rawOpts.userCompress);
    const gpuPeakTflops = Number(rawOpts.gpuPeakTflops === undefined ? 300 : rawOpts.gpuPeakTflops);

    if (!Number.isFinite(seqLen) || seqLen < 5 || seqLen > 512) throw new RangeError('历史序列长度须在 5–512 之间');
    if (!Number.isFinite(candidates) || candidates < 6 || candidates > 128) throw new RangeError('候选条数须在 6–128 之间');
    if (!Number.isFinite(gpuPeakTflops) || gpuPeakTflops < 10 || gpuPeakTflops > 2000) throw new RangeError('GPU 峰值算力须在 10–2000 TFLOPS 之间');

    let flopsG = 0;
    let memOverheadMs = 0;
    let compressionSavedPct = 0;

    if (archId === 'dlrm') {
      flopsG = 0.006 * candidates + 0.0005 * seqLen;
      memOverheadMs = 0.48 + 0.0045 * candidates;
    } else if (archId === 'hstu') {
      const fullFlops = candidates * (0.00018 * seqLen * seqLen + 0.025 * seqLen) / 100;
      const compressedFlops = (0.00018 * seqLen * seqLen + candidates * 0.015 * seqLen) / 100;
      flopsG = userCompress ? compressedFlops : fullFlops;
      compressionSavedPct = userCompress ? (1 - compressedFlops / fullFlops) * 100 : 0;
      memOverheadMs = 0.20 + 0.0012 * candidates;
    } else if (archId === 'mtgr') {
      const fullFlops = candidates * (0.00018 * seqLen * seqLen + 0.028 * seqLen) / 100 + 0.009 * candidates;
      const compressedFlops = (0.00018 * seqLen * seqLen + candidates * 0.018 * seqLen) / 100 + 0.009 * candidates;
      flopsG = userCompress ? compressedFlops : fullFlops;
      compressionSavedPct = userCompress ? (1 - compressedFlops / fullFlops) * 100 : 0;
      memOverheadMs = 0.18 + 0.0010 * candidates;
    } else {
      // RankMixer: fixed T semantic tokens, O(M) dense token mixing + per-token MoE, no O(L^2)
      flopsG = 0.032 * candidates + 0.0025 * seqLen;
      memOverheadMs = 0.11 + 0.0006 * candidates;
    }

    const effectiveTflops = gpuPeakTflops * arch.mfu;
    // 1 GFLOP / 1 TFLOP/s = 1 ms
    const computeMs = flopsG / effectiveTflops;
    const totalLatencyMs = computeMs + memOverheadMs;
    const qpsPerGpu = 1000 / totalLatencyMs;
    const mfuRatioVsDlrm = arch.mfu / 0.045;

    return {
      archId,
      seqLen,
      candidates,
      userCompress,
      gpuPeakTflops,
      flopsG,
      mfu: arch.mfu,
      effectiveTflops,
      computeMs,
      memOverheadMs,
      totalLatencyMs,
      qpsPerGpu,
      compressionSavedPct,
      mfuRatioVsDlrm
    };
  }

  // Cumulative counts for the same two cohorts. Each user contributes four identical request rows.
  function stoppingStudy(requests=false, twoLooks=false, both=false) {
    const rows = [[500,'点击',100,129],[500,'回访',200,180],[1000,'点击',200,225],[1000,'回访',400,355]]
      .map(([n,metric,c,t])=>{
        const a=c/n, b=t/n, delta=b-a;
        const se=Math.sqrt((a*(1-a)+b*(1-b))/(n*(requests?4:1)));
        const p=Math.min(1,erfc(Math.abs(delta)/(Math.SQRT2*se)));
        return {n,metric,c,t,delta,se,p,eligible:(twoLooks||n===1000)&&(both||metric==='点击')};
      });
    const planned=rows.filter(row=>row.eligible);
    const cutoff=.05/planned.length;
    return {rows,cutoff,first:planned.find(row=>row.p<.05),corrected:planned.find(row=>row.p<cutoff)};
  }

  function computeCuped(rawOpts = {}) {
    if (rawOpts.rho === null || (typeof rawOpts.rho === 'string' && !rawOpts.rho.trim())) throw new RangeError('相关系数不能为空');
    const rho = Number(rawOpts.rho === undefined ? 0.7 : rawOpts.rho);
    const baseStd = Number(rawOpts.baseStd === undefined ? 0.12 : rawOpts.baseStd);
    const nPerGroup = Number(rawOpts.nPerGroup === undefined ? 50000 : rawOpts.nPerGroup);

    if (!Number.isFinite(rho) || Math.abs(rho) > 0.99) throw new RangeError('相关系数 ρ 须在 [-0.99, 0.99] 之间');
    if (!Number.isFinite(baseStd) || baseStd <= 0 || baseStd > 1000) throw new RangeError('原始标准差须为正有限数');
    if (!Number.isSafeInteger(nPerGroup) || nPerGroup < 10) throw new RangeError('每组样本量须为不小于 10 的安全整数');

    const varianceReduction = rho * rho;
    const remainingVarianceRatio = 1 - varianceReduction;
    const mdeRatio = Math.sqrt(remainingVarianceRatio);
    const cupedStd = baseStd * mdeRatio;
    const sampleMultiplier = 1 / remainingVarianceRatio;
    // Two-sided alpha=0.05 (z=1.959964), power=80% (z=0.841621) => sum = 2.801585
    const zSum = 2.801585;
    const rawMde = zSum * baseStd * Math.sqrt(2 / nPerGroup);
    const cupedMde = rawMde * mdeRatio;

    return {
      rho,
      baseStd,
      nPerGroup,
      varianceReduction,
      remainingVarianceRatio,
      cupedStd,
      sampleMultiplier,
      mdeRatio,
      rawMde,
      cupedMde
    };
  }

  // Complementary error function erfc(x) via rational Chebyshev approximation (accurate < 1e-7 across all x >= 0).
  function erfc(x) {
    const z = Math.abs(x);
    const t = 1 / (1 + 0.5 * z);
    const ans = t * Math.exp(
      -z * z - 1.26551223 + t * (
        1.00002368 + t * (
          0.37409196 + t * (
            0.09678418 + t * (
              -0.18628806 + t * (
                0.27886807 + t * (
                  -1.13520398 + t * (
                    1.48851587 + t * (
                      -0.82215223 + t * 0.17087277
                    )
                  )
                )
              )
            )
          )
        )
      )
    );
    return x >= 0 ? ans : 2 - ans;
  }

  function computeSrm(rawOpts = {}) {
    for (const value of [rawOpts.controlCount,rawOpts.treatmentCount,rawOpts.expectedTreatmentRatio]) {
      if (value === null || (typeof value === 'string' && !value.trim())) throw new RangeError('样本量与预期占比不能为空');
    }
    const controlCount = Number(rawOpts.controlCount === undefined ? 50800 : rawOpts.controlCount);
    const treatmentCount = Number(rawOpts.treatmentCount === undefined ? 49200 : rawOpts.treatmentCount);
    const expectedTreatmentRatio = Number(rawOpts.expectedTreatmentRatio === undefined ? 0.5 : rawOpts.expectedTreatmentRatio);

    if (!Number.isInteger(controlCount) || controlCount < 0) throw new RangeError('对照组样本量须为非负整数');
    if (!Number.isInteger(treatmentCount) || treatmentCount < 0) throw new RangeError('实验组样本量须为非负整数');
    const total = controlCount + treatmentCount;
    if (!Number.isSafeInteger(total)) throw new RangeError('样本总数超出安全整数范围');
    if (total < 2) throw new RangeError('总样本量至少为 2');
    if (!Number.isFinite(expectedTreatmentRatio) || expectedTreatmentRatio <= 0 || expectedTreatmentRatio >= 1) {
      throw new RangeError('预期实验组流量占比须在 (0, 1) 内');
    }

    const expectedT = total * expectedTreatmentRatio;
    const expectedC = total * (1 - expectedTreatmentRatio);
    if (Math.min(expectedC,expectedT) < 5) {
      return {controlCount,treatmentCount,total,expectedTreatmentRatio,observedTreatmentRatio:treatmentCount/total,
        expectedC,expectedT,chi2:null,pValue:null,status:'insufficient',
        verdict:'至少一组期望人数不足 5，暂停卡方判定。请改用精确二项检验。'};
    }
    const chi2 = Math.pow(controlCount - expectedC, 2) / expectedC + Math.pow(treatmentCount - expectedT, 2) / expectedT;
    // For df=1 chi-squared, P(X >= chi2) = erfc(sqrt(chi2 / 2)).
    const pValue = Math.min(1, erfc(Math.sqrt(chi2 / 2)));
    const observedTreatmentRatio = treatmentCount / total;
    const status = pValue < 0.001 ? 'fail' : pValue < 0.01 ? 'warn' : 'pass';
    const verdict = status === 'fail'
      ? '触发 SRM 拦截（p < 0.001）：样本比例显著失衡，暂停判读，核查分流、过滤与漏报。'
      : status === 'warn'
        ? '轻度异常预警（0.001 ≤ p < 0.01）：建议核对分桶哈希、过滤逻辑与客户端丢日志情况。'
        : '通过 SRM 护栏（p ≥ 0.01）：未发现比例异常，仍不能排除等比例漏报。';

    return {
      controlCount,
      treatmentCount,
      total,
      expectedTreatmentRatio,
      observedTreatmentRatio,
      expectedC,
      expectedT,
      chi2,
      pValue,
      status,
      verdict
    };
  }

  // Optional Lab A: Deterministic 2-user x 3-item tensor trace + axis-bug & depth vanishing demo.
  // Latent 4 dims: [科技, 美食, 深度, 轻量]
  const TRACE_USERS = Object.freeze([
    Object.freeze({ id: 'U1', name: '科技深度读者', emb: Object.freeze([0.90, 0.10, 0.85, 0.15]) }),
    Object.freeze({ id: 'U2', name: '美食生活读者', emb: Object.freeze([0.10, 0.92, 0.20, 0.88]) })
  ]);
  const TRACE_ITEMS = Object.freeze([
    Object.freeze({ id: 'I1', name: '芯片制程长文', emb: Object.freeze([0.92, 0.08, 0.80, 0.12]) }),
    Object.freeze({ id: 'I2', name: '家常烘焙指南', emb: Object.freeze([0.12, 0.90, 0.18, 0.85]) }),
    Object.freeze({ id: 'I3', name: '咖啡机拆解评测', emb: Object.freeze([0.55, 0.50, 0.45, 0.50]) })
  ]);
  const TRACE_LABELS = Object.freeze({
    'U1-I1': 1, 'U1-I2': 0, 'U1-I3': 0,
    'U2-I1': 0, 'U2-I2': 1, 'U2-I3': 0
  });
  const TRACE_W_H0 = Object.freeze([0.05, 0.05, 0.05, 0.05, 1.60, 1.60, -1.40, -1.40]);
  const TRACE_W_H1 = Object.freeze([0.05, 0.05, 0.05, 0.05, 1.30, 1.30, -1.10, -1.10]);

  function tanhDer(x) {
    const t = Math.tanh(x);
    return 1 - t * t;
  }

  function runTensorTraceLab(rawOpts = {}, bias = -0.85) {
    if (!rawOpts || typeof rawOpts !== 'object' || Array.isArray(rawOpts)) {
      throw new RangeError('张量追踪配置无效');
    }
    const axisBug = Boolean(rawOpts.axisBug);
    const depthMode = rawOpts.depthMode === undefined ? 'residual_aux' : rawOpts.depthMode;
    const focusPair = rawOpts.focusPair === undefined ? 'U1-I1' : rawOpts.focusPair;
    if (!['residual_aux', 'plain_deep'].includes(depthMode)) {
      throw new RangeError('深度模式须为 residual_aux 或 plain_deep');
    }
    if (!Object.hasOwn(TRACE_LABELS, focusPair)) {
      throw new RangeError('未知的样本对：' + focusPair);
    }

    const L = 6;
    const layerW = 0.42;
    const lr = 0.25;
    const rows = [];

    for (const u of TRACE_USERS) {
      for (const it of TRACE_ITEMS) {
        const pairId = u.id + '-' + it.id;
        const y = TRACE_LABELS[pairId];
        const prod = u.emb.map((v, k) => v * it.emb[k]);
        const diff = u.emb.map((v, k) => Math.abs(v - it.emb[k]));
        const tokens = [u.emb.slice(), it.emb.slice(), prod, diff]; // shape [4, 4]

        let head0, head1;
        if (!axisBug) {
          // Correct: view(T=4, H=2, d=2) -> transpose(0, 1) -> reshape(H=2, 8)
          head0 = [];
          head1 = [];
          for (let t = 0; t < 4; t++) {
            head0.push(tokens[t][0], tokens[t][1]);
            head1.push(tokens[t][2], tokens[t][3]);
          }
        } else {
          // Buggy: forget transpose! Directly flatten -> reshape(H=2, 8). Same shape [2, 8], wrong semantics!
          const flat = tokens[0].concat(tokens[1], tokens[2], tokens[3]);
          head0 = flat.slice(0, 8);
          head1 = flat.slice(8, 16);
        }

        let z0 = 0;
        let z1 = 0;
        for (let k = 0; k < 8; k++) {
          z0 += head0[k] * TRACE_W_H0[k];
          z1 += head1[k] * TRACE_W_H1[k];
        }
        const x0 = z0 + z1 + bias;

        const preActs = [];
        let cur = x0;
        for (let l = 0; l < L; l++) {
          const pre = layerW * cur;
          preActs.push(pre);
          cur = depthMode === 'residual_aux' ? (cur + 0.25 * Math.tanh(pre)) : Math.tanh(pre);
        }
        const logit = depthMode === 'residual_aux' ? cur : cur * 2.5;
        const prob = sigmoid(logit);
        const loss = -(y * Math.log(prob + 1e-12) + (1 - y) * Math.log(1 - prob + 1e-12));

        let dCur = depthMode === 'residual_aux' ? (prob - y) : (prob - y) * 2.5;
        for (let l = L - 1; l >= 0; l--) {
          const dt = tanhDer(preActs[l]) * layerW;
          dCur = depthMode === 'residual_aux' ? dCur * (1 + 0.25 * dt) : dCur * dt;
        }
        if (depthMode === 'residual_aux') {
          dCur += 0.35 * (sigmoid(x0) - y);
        }

        const x0Next = x0 - lr * dCur;
        let cur2 = x0Next;
        for (let l = 0; l < L; l++) {
          const pre = layerW * cur2;
          cur2 = depthMode === 'residual_aux' ? (cur2 + 0.25 * Math.tanh(pre)) : Math.tanh(pre);
        }
        const probNext = sigmoid(depthMode === 'residual_aux' ? cur2 : cur2 * 2.5);
        const lossNext = -(y * Math.log(probNext + 1e-12) + (1 - y) * Math.log(1 - probNext + 1e-12));

        rows.push({
          pairId,
          userId: u.id,
          userName: u.name,
          itemId: it.id,
          itemName: it.name,
          label: y,
          userEmb: u.emb.slice(),
          itemEmb: it.emb.slice(),
          prod,
          diff,
          head0,
          head1,
          z0,
          z1,
          x0,
          logit,
          prob,
          x0Next,
          gradX0: dCur,
          loss,
          probNext,
          lossNext
        });
      }
    }

    const u1Order = rows.filter(r => r.userId === 'U1').slice().sort((a, b) => b.prob - a.prob || a.itemId.localeCompare(b.itemId)).map(r => r.itemId);
    const u2Order = rows.filter(r => r.userId === 'U2').slice().sort((a, b) => b.prob - a.prob || a.itemId.localeCompare(b.itemId)).map(r => r.itemId);
    const top1Hits = (u1Order[0] === 'I1' ? 1 : 0) + (u2Order[0] === 'I2' ? 1 : 0);
    const avgLoss = rows.reduce((s, r) => s + r.loss, 0) / rows.length;
    const avgLossNext = rows.reduce((s, r) => s + r.lossNext, 0) / rows.length;
    const gradNorm = Math.sqrt(rows.reduce((s, r) => s + r.gradX0 * r.gradX0, 0));
    const focus = rows.find(r => r.pairId === focusPair);

    return {
      axisBug,
      depthMode,
      focusPair,
      shapeCheckPassed: true,
      shapes: { tokens: '[6, 4, 4]', mixed: '[6, 2, 8]', logits: '[6, 1]' },
      u1Order,
      u2Order,
      top1Hits,
      avgLoss,
      avgLossNext,
      gradNorm,
      focus,
      rows
    };
  }

  // Optional Lab B: Cross-domain Cotrain vs Frozen Pretrained Embedding Injection.
  function learnSharedBias(options) {
    const before = runTensorTraceLab(options);
    const gradient = before.rows.reduce((sum, row) => sum + row.gradX0, 0) / before.rows.length;
    const bias = -0.85 - 0.25 * gradient;
    return { before, gradient, bias, after: runTensorTraceLab(options, bias) };
  }

  const COTRAIN_E0 = Object.freeze([0.20, 0.20]);
  const COTRAIN_DOMAINS = Object.freeze({
    primaryBatchSize: 100,
    auxBatchSize: 400,
    primary: Object.freeze([
      Object.freeze({ u: Object.freeze([1.0, 0.3]), p: Object.freeze([0.55, 0.15]), y: 1 }),
      Object.freeze({ u: Object.freeze([-0.8, 0.2]), p: Object.freeze([-0.50, 0.10]), y: 0 })
    ]),
    aux: Object.freeze({
      aligned: Object.freeze([
        Object.freeze({ u: Object.freeze([1.10, 0.55]), y: 1 }),
        Object.freeze({ u: Object.freeze([-0.95, -0.05]), y: 0 })
      ]),
      conflict: Object.freeze([
        Object.freeze({ u: Object.freeze([-0.90, 0.80]), y: 1 }),
        Object.freeze({ u: Object.freeze([0.80, -0.50]), y: 0 })
      ])
    }),
    frozenByLag: Object.freeze({
      0: Object.freeze([0.75, 0.20]),
      6: Object.freeze([0.30, 0.20]),
      24: Object.freeze([-0.45, 0.25])
    })
  });

  function vecCosine(a, b) {
    const na = Math.hypot(a[0], a[1]);
    const nb = Math.hypot(b[0], b[1]);
    return (na > 1e-12 && nb > 1e-12) ? (a[0] * b[0] + a[1] * b[1]) / (na * nb) : 0;
  }

  function evalDomainLossGrad(e, samples, zAux) {
    let loss = 0;
    let g0 = 0;
    let g1 = 0;
    for (const s of samples) {
      const z = e[0] * s.u[0] + e[1] * s.u[1] + (zAux ? (s.p[0] * zAux[0] + s.p[1] * zAux[1]) : 0);
      const prob = sigmoid(z);
      loss += -(s.y * Math.log(prob + 1e-12) + (1 - s.y) * Math.log(1 - prob + 1e-12));
      const err = prob - s.y;
      g0 += err * s.u[0];
      g1 += err * s.u[1];
    }
    return { loss: loss / samples.length, grad: [g0 / samples.length, g1 / samples.length] };
  }

  function runCotrainLab(rawOpts = {}) {
    if (!rawOpts || typeof rawOpts !== 'object' || Array.isArray(rawOpts)) {
      throw new RangeError('跨场景训练配置无效');
    }
    const mode = rawOpts.mode === undefined ? 'single' : rawOpts.mode;
    const relation = rawOpts.relation === undefined ? 'conflict' : rawOpts.relation;
    const lambda = Number(rawOpts.lambda === undefined ? 0.8 : rawOpts.lambda);
    const lagHours = Number(rawOpts.lagHours === undefined ? 0 : rawOpts.lagHours);

    if (!['single', 'mix_zero_aux', 'cotrain', 'frozen_inject'].includes(mode)) {
      throw new RangeError('模式须为 single / mix_zero_aux / cotrain / frozen_inject');
    }
    if (!['aligned', 'conflict'].includes(relation)) {
      throw new RangeError('场景目标关系须为 aligned 或 conflict');
    }
    if (!Number.isFinite(lambda) || lambda < 0 || lambda > 2) {
      throw new RangeError('辅损失权重 λ 须在 [0, 2] 之间');
    }
    if (![0, 6, 24].includes(lagHours)) {
      throw new RangeError('冻结表征取数时差须为 0、6 或 24 小时');
    }

    const lr = 0.35;
    const nA = COTRAIN_DOMAINS.primaryBatchSize;
    const nB = COTRAIN_DOMAINS.auxBatchSize;
    const baseA = evalDomainLossGrad(COTRAIN_E0, COTRAIN_DOMAINS.primary, null);
    const baseB = evalDomainLossGrad(COTRAIN_E0, COTRAIN_DOMAINS.aux[relation], null);
    const gradCosAB = vecCosine(baseA.grad, baseB.grad);

    let effectivePrimaryShare = 1.0;
    let updateGrad = [0, 0];
    let eNext = COTRAIN_E0.slice();
    let lossBefore = baseA.loss;
    let lossAfter = baseA.loss;
    let diagnosis = '';
    let state = 'pass';

    if (mode === 'single') {
      effectivePrimaryShare = 1.0;
      updateGrad = baseA.grad.slice();
      eNext = [COTRAIN_E0[0] - lr * updateGrad[0], COTRAIN_E0[1] - lr * updateGrad[1]];
      lossAfter = evalDomainLossGrad(eNext, COTRAIN_DOMAINS.primary, null).loss;
      diagnosis = '主场景单训基线：100% 算力服务主域，无稀释也无梯度冲突；若主域本身样本稀缺，冷启动收敛会受限于数据量。';
      state = 'pass';
    } else if (mode === 'mix_zero_aux') {
      effectivePrimaryShare = nA / (nA + nB);
      updateGrad = [baseA.grad[0] * effectivePrimaryShare, baseA.grad[1] * effectivePrimaryShare];
      eNext = [COTRAIN_E0[0] - lr * updateGrad[0], COTRAIN_E0[1] - lr * updateGrad[1]];
      lossAfter = evalDomainLossGrad(eNext, COTRAIN_DOMAINS.primary, null).loss;
      diagnosis = '数据混合稀释（并非梯度冲突）：更新方向与主域完全一致（cos = +1.0000），但 80% 的批次容量被零损失辅域占用，按联合批次平均时主域有效步长缩水为 1/5，损失下降明显放缓。';
      state = 'warn';
    } else if (mode === 'cotrain') {
      effectivePrimaryShare = nA / (nA + nB);
      const wA = nA / (nA + nB);
      const wB = (nB / (nA + nB)) * lambda;
      updateGrad = [wA * baseA.grad[0] + wB * baseB.grad[0], wA * baseA.grad[1] + wB * baseB.grad[1]];
      eNext = [COTRAIN_E0[0] - lr * updateGrad[0], COTRAIN_E0[1] - lr * updateGrad[1]];
      lossAfter = evalDomainLossGrad(eNext, COTRAIN_DOMAINS.primary, null).loss;
      const delta = lossAfter - lossBefore;
      const singleNext = COTRAIN_E0.map((v, i) => v - lr * baseA.grad[i]);
      const singleLoss = evalDomainLossGrad(singleNext, COTRAIN_DOMAINS.primary, null).loss;
      if (relation === 'aligned' && lossAfter < singleLoss) {
        diagnosis = '正向迁移生效：主/辅域梯度方向高度一致（cos = ' + gradCosAB.toFixed(3) + '），高流量辅域补充了有效梯度，主域单步降损超过单独训练。';
        state = 'pass';
      } else if (delta > 0) {
        diagnosis = '出现梯度冲突与负迁移：主/辅域梯度方向相反（cos = ' + gradCosAB.toFixed(3) + '）且 λ = ' + lambda.toFixed(1) + ' 偏大，共享 Embedding 被拉向主域反方向，主域损失不降反升。';
        state = 'fail';
      } else {
        diagnosis = lambda === 0
          ? 'λ = 0，辅域梯度不参与更新，但主域只占批次的 20%，步长缩为单训的 1/5。'
          : '主域损失降幅未超过单独训练，可结合主域样本占比、梯度夹角与辅域权重 λ 一起权衡。';
        state = 'warn';
      }
    } else {
      const zAux = COTRAIN_DOMAINS.frozenByLag[lagHours];
      effectivePrimaryShare = 1.0;
      const withAux = evalDomainLossGrad(COTRAIN_E0, COTRAIN_DOMAINS.primary, zAux);
      lossBefore = withAux.loss;
      updateGrad = withAux.grad.slice();
      eNext = [COTRAIN_E0[0] - lr * updateGrad[0], COTRAIN_E0[1] - lr * updateGrad[1]];
      lossAfter = evalDomainLossGrad(eNext, COTRAIN_DOMAINS.primary, zAux).loss;
      diagnosis = `冻结注入（取数延迟 ${lagHours} 小时）：保持辅助向量 [${zAux.join(', ')}] 冻结，仅用主域梯度更新共享参数 e。`;
      state = lossAfter > baseA.loss ? 'fail' : 'pass';
    }

    const gradCosUpdateA = vecCosine(updateGrad, baseA.grad);
    const deltaLossA = lossAfter - lossBefore;
    return {
      mode,
      relation,
      lambda,
      lagHours,
      effectivePrimaryShare,
      gradA: baseA.grad,
      gradB: baseB.grad,
      updateGrad,
      gradCosAB,
      gradCosUpdateA,
      originalLoss: baseA.loss,
      inputDelta: lossBefore - baseA.loss,
      totalDelta: lossAfter - baseA.loss,
      lossBefore,
      lossAfter,
      deltaLossA,
      eNext,
      state,
      diagnosis
    };
  }

  const API = {
    learnSharedBias,
    MODEL_ID,
    USER_STATIC,
    HISTORY,
    CANDIDATES,
    ARCHS,
    TRACE_USERS,
    TRACE_ITEMS,
    TRACE_LABELS,
    COTRAIN_DOMAINS,
    silu,
    sigmoid,
    stoppingStudy,
    copyContrast,
    computeNdcgAtK,
    rankCandidates,
    computeHardwareLedger,
    computeCuped,
    computeSrm,
    erfc,
    runTensorTraceLab,
    runCotrainLab
  };

  root.IndustrialRecScalingLab = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;

  if (typeof document === 'undefined' || !document.getElementById('irsArchLab')) return;

  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let activeIndex = 0;
  let playCursor = 0;
  let player = null;

  function currentHwOpts() {
    return {
      seqLen: Number($('irsSeqLen').value),
      candidates: Number($('irsCandCount').value),
      userCompress: $('irsUserCompress').checked,
      gpuPeakTflops: 300
    };
  }

  function renderBarSvg(ledgers, activeArchId) {
    const maxQps = Math.max(...ledgers.map(l => l.qpsPerGpu), 1);
    const barMaxW = 240;
    const rows = ledgers.map((l, idx) => {
      const arch = ARCHS[idx];
      const y = 44 + idx * 46;
      const isAct = l.archId === activeArchId;
      const mfuW = Math.max(6, Math.round((l.mfu / 0.50) * 160));
      const qpsW = Math.max(6, Math.round((l.qpsPerGpu / maxQps) * barMaxW));
      const fillMfu = isAct ? '#3866d9' : '#9bb3e5';
      const fillQps = isAct ? '#188778' : '#8ec4bc';
      const bg = isAct ? '<rect x="6" y="' + (y - 10) + '" width="768" height="38" rx="6" fill="#edf2ff" stroke="#98b1e8"/>' : '';
      return bg +
        '<text x="16" y="' + (y + 13) + '" font-size="13" font-weight="' + (isAct ? '700' : '500') + '" fill="#23364b">' + esc(arch.stepLabel) + '</text>' +
        '<rect x="172" y="' + (y - 1) + '" width="' + mfuW + '" height="18" rx="4" fill="' + fillMfu + '"/>' +
        '<text x="' + (180 + mfuW) + '" y="' + (y + 13) + '" font-size="12" fill="#23364b">' + (l.mfu * 100).toFixed(1) + '%</text>' +
        '<rect x="420" y="' + (y - 1) + '" width="' + qpsW + '" height="18" rx="4" fill="' + fillQps + '"/>' +
        '<text x="' + (428 + qpsW) + '" y="' + (y + 13) + '" font-size="12" fill="#23364b">' + Math.round(l.qpsPerGpu) + ' req/s</text>';
    }).join('');
    return '<svg viewBox="0 0 780 236" role="img" aria-label="四种工业精排架构的 GPU MFU 与单卡模拟吞吐对比">' +
      '<rect x="0" y="0" width="780" height="236" rx="8" fill="#f8faff" stroke="#dae3ed"/>' +
      '<text x="16" y="24" font-size="13" font-weight="600" fill="#23364b">架构</text>' +
      '<text x="172" y="24" font-size="13" font-weight="600" fill="#3866d9">计算阶段利用率</text>' +
      '<text x="420" y="24" font-size="13" font-weight="600" fill="#188778">单卡模拟有效吞吐 (QPS，300 TFLOPS 基准)</text>' +
      rows + '</svg>';
  }

  function renderArchLab(pulse) {
    const arch = ARCHS[activeIndex];
    const hwOpts = currentHwOpts();
    $('irsSeqLenVal').textContent = String(hwOpts.seqLen);
    $('irsCandCountVal').textContent = String(hwOpts.candidates);

    const pills = $('irsStagePills');
    if (pills) {
      pills.replaceChildren();
      ARCHS.forEach((a, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'anim-stage-pill' + (idx === activeIndex ? ' active' : idx < activeIndex ? ' done' : '');
        btn.textContent = a.stepLabel;
        btn.setAttribute('aria-pressed', String(idx === activeIndex));
        btn.addEventListener('click', () => {
          activeIndex = idx;
          playCursor = idx + 1;
          renderArchLab(true);
          if (player) player.sync();
        });
        pills.append(btn);
      });
    }

    const res = rankCandidates(arch.id);
    const ledger = computeHardwareLedger(arch.id, hwOpts);
    const allLedgers = ARCHS.map(a => computeHardwareLedger(a.id, hwOpts));

    $('irsArchTitle').textContent = arch.name;
    $('irsArchSummary').textContent = arch.summary;
    $('irsNdcg3').textContent = res.ndcg3.toFixed(4);
    $('irsFlops').textContent = ledger.flopsG.toFixed(3) + ' GFLOPs';
    $('irsMfu').textContent = (ledger.mfu * 100).toFixed(1) + '% (' + ledger.mfuRatioVsDlrm.toFixed(1) + '× DLRM)';
    $('irsQps').textContent = Math.round(ledger.qpsPerGpu) + ' req/s (' + ledger.totalLatencyMs.toFixed(2) + ' ms)';
    $('irsCompressNote').textContent = (arch.id === 'hstu' || arch.id === 'mtgr')
      ? (hwOpts.userCompress
        ? '已启用用户级历史压缩：历史前缀只算 1 遍，节省约 ' + ledger.compressionSavedPct.toFixed(1) + '% 计算量。'
        : '未启用用户压缩：每个候选重复扫描整条历史，长序列下算力迅速膨胀。')
      : (arch.id === 'rankmixer'
        ? '模拟预算假定固定数量的语义 Token，计算量随候选数和历史长度线性增加。'
        : '本档预设较低的计算阶段利用率，另计稀疏查表等访存开销。');

    const tbody = res.ranked.map((item, idx) => {
      const rankBadge = idx < 3 ? 'Top-' + (idx + 1) : '#' + (idx + 1);
      const rowCls = idx < 3 ? ' class="irs-top-row"' : '';
      return '<tr' + rowCls + '><td>' + rankBadge + '</td><td><strong>' + esc(item.id) + '</strong> ' + esc(item.title) + '</td><td>' + esc(item.category) + '</td><td>' + item.rel + '</td><td>' + item.score.toFixed(3) + '</td><td>' + esc(item.breakdown) + '</td></tr>';
    }).join('');
    $('irsRankTable').innerHTML = '<div class="table-scroll" tabindex="0" role="region" aria-label="6 候选排序结果与分项拆解"><table><thead><tr><th>名次</th><th>候选内容</th><th>类别</th><th>真实相关度</th><th>预设分数</th><th>模拟打分拆解</th></tr></thead><tbody>' + tbody + '</tbody></table></div>';
    $('irsHwChart').innerHTML = renderBarSvg(allLedgers, arch.id);

    if (pulse) {
      const card = $('irsReadoutCard');
      if (card && card.classList) {
        card.classList.remove('anim-pulse');
        void card.offsetWidth;
        card.classList.add('anim-pulse');
      }
    }
  }

  function renderStatsLab() {
    const err = $('irsStatsError');
    function read(id) {
      const input = $(id);
      if (!input.value.trim() || input.validity?.valid === false) throw new RangeError('请按输入范围和步长填写完整数值。');
      return Number(input.value);
    }
    try {
      const rho = read('irsRho');
      const baseStd = read('irsBaseStd');
      const nPerGroup = read('irsSampleN');
      $('irsRhoVal').textContent = rho.toFixed(2);
      const cuped = computeCuped({ rho, baseStd, nPerGroup });
      $('irsCupedVarRed').textContent = (cuped.varianceReduction * 100).toFixed(1) + '%';
      $('irsCupedRemVar').textContent = (cuped.remainingVarianceRatio * 100).toFixed(1) + '%';
      $('irsCupedMult').textContent = cuped.sampleMultiplier.toFixed(2) + '×';
      $('irsCupedMde').textContent = cuped.rawMde.toPrecision(4) + ' → ' + cuped.cupedMde.toPrecision(4);

      const controlCount = read('irsSrmC');
      const treatmentCount = read('irsSrmT');
      const expectedTreatmentRatio = read('irsSrmRatio');
      const srm = computeSrm({ controlCount, treatmentCount, expectedTreatmentRatio });
      $('irsSrmChi2').textContent = srm.chi2 === null ? '暂停' : srm.chi2.toFixed(3);
      $('irsSrmP').textContent = srm.pValue === null ? '不适用' : srm.pValue === 0 ? '低于浮点表示范围' : srm.pValue < 1e-4 ? srm.pValue.toExponential(2) : srm.pValue.toFixed(4);
      $('irsSrmObs').textContent = (srm.observedTreatmentRatio * 100).toFixed(2) + '%（预期 ' + (srm.expectedTreatmentRatio * 100).toFixed(1) + '%）';
      const vEl = $('irsSrmVerdict');
      vEl.textContent = srm.verdict;
      vEl.dataset.state = srm.status;
      if (err) err.textContent = '';
    } catch (e) {
      for (const id of ['irsCupedVarRed','irsCupedRemVar','irsCupedMult','irsCupedMde','irsSrmChi2','irsSrmP','irsSrmObs','irsSrmVerdict']) {
        $(id).textContent = '—';
      }
      $('irsSrmVerdict').dataset.state = 'pending';
      if (err) err.textContent = '参数校验未通过：' + e.message;
    }
  }

  ['irsSeqLen', 'irsCandCount', 'irsUserCompress'].forEach(id => {
    const el = $(id);
    if (el) el.addEventListener('input', () => renderArchLab(false));
    if (el) el.addEventListener('change', () => renderArchLab(false));
  });

  ['irsRho', 'irsBaseStd', 'irsSampleN', 'irsSrmC', 'irsSrmT', 'irsSrmRatio'].forEach(id => {
    const el = $(id);
    if (el) el.addEventListener('input', renderStatsLab);
    if (el) el.addEventListener('change', renderStatsLab);
  });

  const btnOk = $('irsSrmPresetOk');
  if (btnOk) btnOk.addEventListener('click', () => {
    $('irsSrmC').value = '50120';
    $('irsSrmT').value = '49880';
    $('irsSrmRatio').value = '0.5';
    renderStatsLab();
  });
  const btnBad = $('irsSrmPresetBad');
  if (btnBad) btnBad.addEventListener('click', () => {
    $('irsSrmC').value = '50800';
    $('irsSrmT').value = '49200';
    $('irsSrmRatio').value = '0.5';
    renderStatsLab();
  });

  renderArchLab(false);
  renderStatsLab();

  // Optional Lab A UI wiring
  const fmtVec = v => '[' + v.map(x => x.toFixed(2)).join(', ') + ']';
  function renderStudy() {
    const requests = $('irsUnit').value === 'request';
    const {rows,cutoff,first,corrected} = stoppingStudy(requests,$('irsLooks').value === 'two',$('irsFamily').value === 'both');
    $('irsLookRows').innerHTML = rows.map(r =>
      '<tr>' + [r.n,r.metric,r.c+' / '+r.t,(100*r.delta).toFixed(1),(100*r.se).toFixed(2),r.p.toFixed(4),r.eligible?'是':'仅复盘']
        .map(value=>'<td>'+value+'</td>').join('') + '</tr>').join('');
    const describe = r => r ? '每组 '+r.n+' 人的'+r.metric+(r.delta>0?'上升':'下降') : '无';
    const stop = -100*rows[3].delta > Number($('irsPlanGuard').value);
    $('irsLookNote').textContent = (requests?'误把请求独立计算，方差缩为四分之一，以下 p 值无效。':'按独立用户计算。')
      + '逐次用 0.05，首次显著项为'+describe(first)+'。按计划次数校正后阈值为 '+cutoff+'，首次显著项为'+describe(corrected)
      + '。表内保留全部时点以便复盘。终点回访降 4.5 个百分点，'+(stop?'触发所选护栏，暂停。':'未触发所选护栏，仍需看主指标和区间。');
  }
  const planFields = ['irsPlanMde','irsPlanStop','irsPlanGuard'];
  const comparisons = ['irsUnit','irsLooks','irsFamily'];
  comparisons.forEach(id=>$(id).addEventListener('change',renderStudy));
  $('irsReveal').addEventListener('click',()=>{
    const note = $('irsPlanNote');
    if (planFields.some(id=>!$(id).value)) { note.textContent='先填 MDE，选择停止条件和回访护栏。'; return; }
    const target = computeCuped({rho:0,baseStd:.4,nPerGroup:1000}).rawMde;
    if (Number($('irsPlanMde').value)!==Number((100*target).toFixed(1))) {
      note.textContent='检查每组人数与单位。先算比例差，再乘 100 换成百分点。'; return;
    }
    if ($('irsPlanStop').value!=='fixed') { note.textContent='普通固定终点检验不允许看到显著就停止。改用预定终点，再对照提前停止。'; return; }
    planFields.forEach(id=>$(id).disabled=true);
    $('irsReveal').disabled=true;
    note.textContent='固定终点设计已记录在本次练习中，MDE 约 5.0 个百分点。下方切换仅供事后复盘。';
    $('irsPlanOutput').hidden=false;
    renderStudy();
  });
  $('irsPlanReset').addEventListener('click',()=>{
    planFields.forEach(id=>{ $(id).disabled=false; $(id).value=''; });
    comparisons.forEach(id=>$(id).selectedIndex=0);
    $('irsReveal').disabled=false;
    $('irsPlanOutput').hidden=true;
    for (const id of ['irsPlanNote','irsLookNote','irsLookRows']) $(id).textContent='';
  });

  let traceRevealed = false;
  function showCopies(science, stories) {
    const {share,weight,z,normalized} = copyContrast(science,stories);
    const vector = values => '['+values.map(x=>x.toFixed(4)).join(', ')+']';
    $('irsShares').innerHTML = `<svg viewBox="0 0 300 16" aria-hidden="true">
      <rect width="300" height="16" fill="#3866d9"/>
      <rect width="${300 * share}" height="16" fill="#188778"/></svg>
      <p>科普（绿）${science} 次，故事（蓝）${stories} 次。Softmax 科普份额 ${science}/${science + stories} = ${(100 * share).toFixed(2)}%。</p><p>SiLU 权重和 ${weight.toFixed(4)}，Z = ${vector(z)}<br>LayerNorm(Z) = ${vector(normalized)}</p>`;
  }
  $('irsCopyOne').addEventListener('click', () => showCopies(20, 1));
  $('irsCopyAll').addEventListener('click', () => showCopies(20, 20));
  $('irsCopyReset').addEventListener('click', () => showCopies(1, 1));
  showCopies(1, 1);

  $('irsLearnBias').addEventListener('click', () => {
    const { before, gradient, bias, after } = learnSharedBias({
      focusPair: $('irsTracePair').value || 'U1-I1',
      depthMode: $('irsTraceDepth').value || 'residual_aux',
      axisBug: $('irsTraceAxisBug').checked
    });
    $('irsBiasResult').textContent = `平均梯度 ${gradient.toFixed(6)}，b 更新到 ${bias.toFixed(6)}。六行 x₀ 的变化量均为 ${(bias + 0.85).toFixed(6)}。${before.focusPair} 概率 ${before.focus.prob.toFixed(6)} → ${after.focus.prob.toFixed(6)}。平均主损失 ${before.avgLoss.toFixed(7)} → ${after.avgLoss.toFixed(7)}。`;
  });

  function renderTraceLab() {
    $('irsBiasResult').textContent = '预测一下，六行 x₀ 的变化量会相同吗？';
    if (!$('irsTraceSteps')) return;
    const focusPair = $('irsTracePair').value || 'U1-I1';
    const depthMode = $('irsTraceDepth').value || 'residual_aux';
    const axisBug = Boolean($('irsTraceAxisBug').checked);
    const r = runTensorTraceLab({ focusPair, depthMode, axisBug });
    const f = r.focus;

    $('irsTraceShape').textContent = r.shapes.tokens + ' → ' + r.shapes.mixed + ' ✅ 合法';
    $('irsTraceTop1').textContent = r.top1Hits + ' / 2 命中' + (r.top1Hits === 0 ? '（全部翻转！）' : '');
    $('irsTraceGradNorm').textContent = r.gradNorm.toFixed(4) + (depthMode === 'plain_deep' ? '（梯度消失）' : '（健康）');
    $('irsTraceLossStep').textContent = r.avgLoss.toFixed(4) + ' → ' + r.avgLossNext.toFixed(4);

    const mixSemanticNote = axisBug
      ? '⚠ 错位布局：Head 0 只拿到原始 [e_u, e_i]；Head 1 被塞进 [e_u⊙e_i, |e_u−e_i|]，绝对差前两维被奖励，后两维仍扣分。Head 0 也扣除物品的后两维。'
      : '✅ 正确布局：Head 0 汇总 4 个 Token 的主题维度 [科技, 美食]，Head 1 汇总 4 个 Token 的风格维度 [深度, 轻量]。';

    $('irsTraceSteps').innerHTML =
      '<div class="c12-trace-step"><strong>① 离散 ID 输入：</strong><code>user=' + esc(f.userId) + ' (' + esc(f.userName) + '), item=' + esc(f.itemId) + ' (' + esc(f.itemName) + '), y=' + f.label + '</code></div>' +
      '<div class="c12-trace-step"><strong>② Embedding 查表（d=4）：</strong><code>e_u=' + fmtVec(f.userEmb) + '</code>，<code>e_i=' + fmtVec(f.itemEmb) + '</code></div>' +
      '<div class="c12-trace-step"><strong>③ 显式交叉构建 4 个语义 Token（单样本 [4, 4]，整批 [6, 4, 4]）：</strong><code>T2(e_u⊙e_i)=' + fmtVec(f.prod) + '</code>，<code>T3(|e_u−e_i|)=' + fmtVec(f.diff) + '</code></div>' +
      '<div class="c12-trace-step' + (axisBug ? ' alert' : '') + '"><strong>④ 多头分组 Token 重排（输出形状仍为 [6, 2, 8]）：</strong><code>Head0=' + fmtVec(f.head0) + '</code>；<code>Head1=' + fmtVec(f.head1) + '</code><br>' + esc(mixSemanticNote) + '</div>' +
      '<div class="c12-trace-step' + (depthMode === 'plain_deep' ? ' alert' : '') + '"><strong>⑤ 6 层前馈预测与一步梯度（' + (depthMode === 'residual_aux' ? '残差+辅助监督' : '裸加深无残差') + '）：</strong>融合预激活 <code>x₀=' + f.x0.toFixed(3) + '</code> → 预测概率 <code>p̂=' + f.prob.toFixed(4) + '</code>，单样本 Loss <code>' + f.loss.toFixed(4) + '</code>；反向传回梯度 <code>∂L/∂x₀=' + f.gradX0.toFixed(5) + '</code>，单独调整该行 x₀ 至 ' + f.x0Next.toFixed(4) + ' 后主损失 <code>' + f.lossNext.toFixed(4) + '</code>。</div>';

    const rowsHtml = ['U1', 'U2'].map(uid => {
      const sub = r.rows.filter(x => x.userId === uid).slice().sort((a, b) => b.prob - a.prob || a.itemId.localeCompare(b.itemId));
      return sub.map((x, idx) => {
        const isWrongTop = idx === 0 && x.label === 0;
        const cls = isWrongTop ? ' class="irs-bad-row"' : idx === 0 ? ' class="irs-top-row"' : '';
        return '<tr' + cls + '><td>' + esc(x.userId) + '</td><td>Top-' + (idx + 1) + '</td><td>' + esc(x.itemId + ' ' + x.itemName) + '</td><td>' + x.label + '</td><td>' + x.prob.toFixed(4) + '</td><td>' + x.gradX0.toFixed(5) + '</td></tr>';
      }).join('');
    }).join('');
    $('irsTraceTable').innerHTML = '<div class="table-scroll" tabindex="0"><table><thead><tr><th>用户</th><th>当前名次</th><th>候选物品</th><th>真标签 y</th><th>预测概率 p̂</th><th>输入层梯度 ∂L/∂x₀</th></tr></thead><tbody>' + rowsHtml + '</tbody></table></div>';
  }

  ['irsTracePair', 'irsTraceDepth', 'irsTraceAxisBug'].forEach(id => {
    const el = $(id);
    if (el) el.addEventListener('change', renderTraceLab);
  });
  const btnTraceDet = $('irsTraceDetectiveBtn');
  if (btnTraceDet) btnTraceDet.addEventListener('click', () => {
    traceRevealed = !traceRevealed;
    const rev = $('irsTraceDetectiveReveal');
    if (rev) rev.hidden = !traceRevealed;
    btnTraceDet.textContent = traceRevealed ? '收起轴错位根因' : '揭晓轴错位根因';
  });

  // Optional Lab B UI wiring
  let cotrainRevealed = false;
  function renderCotrainSvg(cur, allModes) {
    const cx = 148;
    const cy = 104;
    const scale = 135;
    const arrowLine = (vec, color, label, dx, dy) => {
      const n = Math.hypot(vec[0], vec[1]) || 1;
      const len = Math.min(72, Math.max(22, n * scale));
      const x2 = cx + (vec[0] / n) * len;
      const y2 = cy - (vec[1] / n) * len;
      return '<line x1="' + cx + '" y1="' + cy + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="' + color + '" stroke-width="3" stroke-linecap="round"/>' +
        '<circle cx="' + x2.toFixed(1) + '" cy="' + y2.toFixed(1) + '" r="4" fill="' + color + '"/>' +
        '<text x="' + (x2 + dx).toFixed(1) + '" y="' + (y2 + dy).toFixed(1) + '" font-size="11" font-weight="600" fill="' + color + '">' + esc(label) + '</text>';
    };

    const modeLabels = [
      ['single', '① 主场景单训'],
      ['mix_zero_aux', '② 混合 λ=0'],
      ['cotrain', '③ Cotrain(λ=' + cur.lambda.toFixed(1) + ')'],
      ['frozen_inject', '④ 冻结注入(' + cur.lagHours + 'h)']
    ];
    const zeroX = 585;
    const barScale = 520;
    const bars = modeLabels.map(([mid, text], idx) => {
      const m = allModes[mid];
      const y = 44 + idx * 36;
      const isAct = mid === cur.mode;
      const d = m.totalDelta;
      const w = Math.min(130, Math.max(4, Math.abs(d) * barScale));
      const x = d <= 0 ? (zeroX - w) : zeroX;
      const fill = d > 0 ? '#c44b3b' : (isAct ? '#188778' : '#8ec4bc');
      const bg = isAct ? '<rect x="314" y="' + (y - 8) + '" width="454" height="30" rx="5" fill="#edf2ff" stroke="#98b1e8"/>' : '';
      return bg +
        '<text x="322" y="' + (y + 11) + '" font-size="12" font-weight="' + (isAct ? '700' : '500') + '" fill="#23364b">' + esc(text) + '</text>' +
        '<rect x="' + x.toFixed(1) + '" y="' + (y - 1) + '" width="' + w.toFixed(1) + '" height="16" rx="3" fill="' + fill + '"/>' +
        '<text x="' + (d <= 0 ? (zeroX + 8) : (zeroX + w + 8)).toFixed(1) + '" y="' + (y + 11) + '" font-size="11" font-weight="600" fill="' + (d > 0 ? '#9b2c2c' : '#176f60') + '">' + (d >= 0 ? '+' : '') + d.toFixed(4) + '</text>';
    }).join('');

    return '<svg viewBox="0 0 780 196" role="img" aria-label="共享 Embedding 梯度方向与四种跨场景方案主域损失变化对比">' +
      '<rect x="0" y="0" width="780" height="196" rx="8" fill="#f8faff" stroke="#dae3ed"/>' +
      '<text x="16" y="24" font-size="13" font-weight="700" fill="#23364b">共享 Embedding 2D 梯度方向（左）</text>' +
      '<line x1="36" y1="' + cy + '" x2="266" y2="' + cy + '" stroke="#d5e0ee" stroke-width="1"/>' +
      '<line x1="' + cx + '" y1="36" x2="' + cx + '" y2="176" stroke="#d5e0ee" stroke-width="1"/>' +
      arrowLine(cur.gradA, '#3866d9', 'g_A 主域', -58, -10) +
      arrowLine(cur.gradB, '#b96532', 'g_B 辅域', 8, -6) +
      arrowLine(cur.updateGrad, '#188778', 'g_upd 实际', cur.updateGrad[0] < 0 ? -42 : 8, 18) +
      '<text x="322" y="24" font-size="13" font-weight="700" fill="#23364b">四方案相对初始基准 ΔL_A（越向左负值越大越好）</text>' +
      '<line x1="' + zeroX + '" y1="34" x2="' + zeroX + '" y2="184" stroke="#8a9eb5" stroke-dasharray="3 3"/>' +
      bars + '</svg>';
  }

  function renderCotrainLab() {
    if (!$('irsCotrainTable')) return;
    const mode = $('irsCotrainMode').value || 'single';
    const relation = $('irsCotrainRelation').value || 'conflict';
    const lambda = Number($('irsCotrainLambda').value || '0.8');
    const lagHours = Number($('irsCotrainLag').value || '0');
    $('irsCotrainLambdaVal').textContent = lambda.toFixed(1);

    const cur = runCotrainLab({ mode, relation, lambda, lagHours });
    const allModes = {
      single: runCotrainLab({ mode: 'single', relation, lambda, lagHours }),
      mix_zero_aux: runCotrainLab({ mode: 'mix_zero_aux', relation, lambda, lagHours }),
      cotrain: runCotrainLab({ mode: 'cotrain', relation, lambda, lagHours }),
      frozen_inject: runCotrainLab({ mode: 'frozen_inject', relation, lambda, lagHours })
    };

    $('irsCotrainShare').textContent = (cur.effectivePrimaryShare * 100).toFixed(1) + '%';
    $('irsCotrainCosAB').textContent = (cur.gradCosAB >= 0 ? '+' : '') + cur.gradCosAB.toFixed(4);
    $('irsCotrainCosTot').textContent = (cur.gradCosUpdateA >= 0 ? '+' : '') + cur.gradCosUpdateA.toFixed(4);
    $('irsCotrainDelta').textContent = (cur.deltaLossA >= 0 ? '+' : '') + cur.deltaLossA.toFixed(4);
    const vEl = $('irsCotrainVerdict');
    const signed = value => (value > 0 ? '+' : '') + value.toFixed(4);
    vEl.textContent = cur.diagnosis + ` 换输入 ${signed(cur.inputDelta)}，同输入更新 ${signed(cur.deltaLossA)}，相对原输入初值 ${signed(cur.totalDelta)}。e 更新至 [${cur.eNext.map(x => x.toFixed(4)).join(', ')}]。`;
    const points = [['原输入', cur.originalLoss], ['更新前', cur.lossBefore], ['更新后', cur.lossAfter]];
    $('irsLossPath').innerHTML = `<svg viewBox="0 0 330 86" role="img" aria-label="主任务损失变化">
      ${points.map(([label, loss], i) => `<g transform="translate(0 ${i * 29})">
        <text x="0" y="17" font-size="13" fill="#23364b">${label}</text>
        <rect x="54" y="4" width="210" height="15" fill="#edf2f8"/>
        <rect x="54" y="4" width="${210 * loss / 0.8}" height="15" fill="${['#65788c','#b96532','#188778'][i]}"/>
        <text x="273" y="17" font-size="13" fill="#23364b">${loss.toFixed(4)}</text></g>`).join('')}</svg>`;
    vEl.dataset.state = cur.state;

    $('irsCotrainSvg').innerHTML = renderCotrainSvg(cur, allModes);

    const rowsDef = [
      ['single', '① 主场景单训'],
      ['mix_zero_aux', '② 混合输入（λ=0）'],
      ['cotrain', '③ Cotrain（λ=' + lambda.toFixed(1) + '）'],
      ['frozen_inject', '④ 冻结注入（时差 ' + lagHours + 'h）']
    ];
    const tbody = rowsDef.map(([id, label]) => {
      const m = allModes[id];
      const cls = id === mode ? ' class="irs-top-row"' : m.deltaLossA > 0 ? ' class="irs-bad-row"' : '';
      return '<tr' + cls + '><td>' + esc(label) + '</td><td>' + (m.effectivePrimaryShare * 100).toFixed(0) + '%</td><td>' + (m.gradCosUpdateA >= 0 ? '+' : '') + m.gradCosUpdateA.toFixed(4) + '</td><td>' + m.lossBefore.toFixed(4) + ' → ' + m.lossAfter.toFixed(4) + '</td><td><strong>' + (m.deltaLossA >= 0 ? '+' : '') + m.deltaLossA.toFixed(4) + '</strong></td></tr>';
    }).join('');
    $('irsCotrainTable').innerHTML = '<div class="table-scroll" tabindex="0"><table><thead><tr><th>训练方案</th><th>主域有效样本占比</th><th>更新方向余弦 cos(g_upd, g_A)</th><th>同输入主损失前 → 后</th><th>单步变化 ΔL_A</th></tr></thead><tbody>' + tbody + '</tbody></table></div>';
  }

  ['irsCotrainMode', 'irsCotrainRelation', 'irsCotrainLambda', 'irsCotrainLag'].forEach(id => {
    const el = $(id);
    if (el) el.addEventListener('input', renderCotrainLab);
    if (el) el.addEventListener('change', renderCotrainLab);
  });
  const btnCotrainDet = $('irsCotrainDetectiveBtn');
  if (btnCotrainDet) btnCotrainDet.addEventListener('click', () => {
    cotrainRevealed = !cotrainRevealed;
    const rev = $('irsCotrainDetectiveReveal');
    if (rev) rev.hidden = !cotrainRevealed;
    btnCotrainDet.textContent = cotrainRevealed ? '收起稀释 vs 冲突对照' : '揭晓稀释 vs 冲突对照';
  });

  renderTraceLab();
  renderCotrainLab();

  if (root.Lesson && typeof root.Lesson.attachPlayer === 'function') {
    player = root.Lesson.attachPlayer({
      mount: $('irsPlayerMount'),
      label: '工业精排架构演进动画控制',
      intervalMs: 1100,
      total: () => ARCHS.length,
      current: () => playCursor,
      reset: () => {
        playCursor = 0;
        activeIndex = 0;
      },
      step: () => {
        if (playCursor >= ARCHS.length) return false;
        activeIndex = playCursor;
        playCursor += 1;
        renderArchLab(true);
        return playCursor < ARCHS.length;
      },
      describe: (idx, max) => {
        const shown = Math.min(Math.max(idx, 1), max);
        return '演进阶段 ' + shown + ' / ' + max + ' · ' + ARCHS[activeIndex].stepLabel;
      },
      stopOnContainer: $('irsArchLab')
    });
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
