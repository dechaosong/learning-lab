(function (root) {
  'use strict';

  const MODEL_ID = 'end-to-end-genrec-v1';

  // Fixed 10-item toy catalog (all scores & durations public and deterministic).
  // High-value targets (trueRel >= 2): V03 (3), V07 (3), V04 (2), V09 (2) => 4 relevant items total.
  const CATALOG = Object.freeze([
    Object.freeze({ id: 'V01', title: '3 秒速看！AI 即将取代所有程序员？', sid: 'c2-s0-t0', durationSec: 15, retrievalScore: 0.95, prerankScore: 0.91, rankScore: 0.68, oneRecScore: 0.52, trueRel: 0, expectedWatchSec: 4, durationNormScore: -0.35, baseRatio: 0.72, advantage: -0.60 }),
    Object.freeze({ id: 'V02', title: '热门搞笑反转剪辑合集', sid: 'c2-s1-t0', durationSec: 22, retrievalScore: 0.91, prerankScore: 0.87, rankScore: 0.66, oneRecScore: 0.56, trueRel: 0, expectedWatchSec: 7, durationNormScore: -0.20, baseRatio: 0.85, advantage: -0.40 }),
    Object.freeze({ id: 'V03', title: 'Transformer 显存瓶颈与 FlashAttention 深度图解', sid: 'c0-s0-t0', durationSec: 140, retrievalScore: 0.54, prerankScore: 0.82, rankScore: 0.96, oneRecScore: 0.94, trueRel: 3, expectedWatchSec: 126, durationNormScore: 0.94, baseRatio: 1.42, advantage: 0.90 }),
    Object.freeze({ id: 'V04', title: 'PyTorch 分布式训练工程实战课', sid: 'c0-s0-t1', durationSec: 110, retrievalScore: 0.88, prerankScore: 0.84, rankScore: 0.86, oneRecScore: 0.86, trueRel: 2, expectedWatchSec: 88, durationNormScore: 0.78, baseRatio: 1.18, advantage: 0.55 }),
    Object.freeze({ id: 'V05', title: '科技快讯 30 秒每日速递', sid: 'c1-s0-t0', durationSec: 30, retrievalScore: 0.84, prerankScore: 0.80, rankScore: 0.74, oneRecScore: 0.68, trueRel: 1, expectedWatchSec: 18, durationNormScore: 0.25, baseRatio: 1.02, advantage: 0.10 }),
    Object.freeze({ id: 'V06', title: '极简书桌数码好物开箱', sid: 'c1-s1-t0', durationSec: 45, retrievalScore: 0.79, prerankScore: 0.76, rankScore: 0.62, oneRecScore: 0.58, trueRel: 1, expectedWatchSec: 16, durationNormScore: 0.15, baseRatio: 0.95, advantage: -0.10 }),
    Object.freeze({ id: 'V07', title: '工业推荐系统线上踩坑全复盘', sid: 'c0-s1-t0', durationSec: 105, retrievalScore: 0.75, prerankScore: 0.61, rankScore: 0.93, oneRecScore: 0.91, trueRel: 3, expectedWatchSec: 92, durationNormScore: 0.90, baseRatio: 1.35, advantage: 0.85 }),
    Object.freeze({ id: 'V08', title: '一分钟速览大模型流行名词', sid: 'c1-s0-t1', durationSec: 65, retrievalScore: 0.64, prerankScore: 0.70, rankScore: 0.72, oneRecScore: 0.84, trueRel: 1, expectedWatchSec: 24, durationNormScore: 0.18, baseRatio: 1.08, advantage: -0.05 }),
    Object.freeze({ id: 'V09', title: 'RQ-VAE 码本与前缀树解码源码精讲', sid: 'c0-s1-t1', durationSec: 130, retrievalScore: 0.61, prerankScore: 0.75, rankScore: 0.85, oneRecScore: 0.82, trueRel: 2, expectedWatchSec: 104, durationNormScore: 0.84, baseRatio: 1.24, advantage: 0.65 }),
    Object.freeze({ id: 'V10', title: '全网热梗十秒连剪', sid: 'c2-s1-t1', durationSec: 18, retrievalScore: 0.48, prerankScore: 0.52, rankScore: 0.40, oneRecScore: 0.35, trueRel: 0, expectedWatchSec: 3, durationNormScore: -0.45, baseRatio: 0.68, advantage: -0.75 })
  ]);

  const STAGES = Object.freeze([
    Object.freeze({
      id: 'funnel-retrieval',
      stepLabel: '① 漏斗 · 召回 (10→6)',
      title: '教学漏斗 · 召回阶段（按预设召回分取 Top-6）',
      note: '高价值内容 V03（相关度 3）与 V09（相关度 2）因召回分偏低，在第一阶段就被不可逆截断，后续精排永远见不到它们。'
    }),
    Object.freeze({
      id: 'funnel-final',
      stepLabel: '② 漏斗 · 粗排→精排 (6→4)',
      title: '教学漏斗 · 粗排 Top-5 再精排 Top-4',
      note: '高价值内容 V07（相关度 3）在粗排排第 6 被淘汰，精排只能在剩下的 5 条候选中选出 4 条。'
    }),
    Object.freeze({
      id: 'onerec-v1',
      stepLabel: '③ 全目录预设分',
      title: '全目录按预设分排序',
      note: '全部 10 条视频直接参与排序，不再经过早期漏斗截断。'
    }),
    Object.freeze({
      id: 'onerec-v2',
      stepLabel: '④ 加时长分',
      title: '按预设分 + λ × 固定时长分排序',
      note: '叠加时长分权重 λ 后重新排序（本幕中仅 λ 会改变排名）。'
    })
  ]);

  const RELEVANT_IDS = Object.freeze(CATALOG.filter(item => item.trueRel >= 2).map(item => item.id));

  function computeMetrics(topList, k = 4) {
    if (!Array.isArray(topList) || !topList.length) throw new RangeError('推荐列表不能为空');
    const slice = topList.slice(0, k);
    const hits = slice.filter(item => item.trueRel >= 2).length;
    const recallAtK = hits / RELEVANT_IDS.length;
    const dcg = list => list.slice(0, k).reduce((s, item, idx) => s + (Math.pow(2, item.trueRel) - 1) / Math.log2(idx + 2), 0);
    const ideal = CATALOG.slice().sort((a, b) => b.trueRel - a.trueRel);
    const idcg = dcg(ideal);
    const ndcgAtK = idcg > 0 ? dcg(slice) / idcg : 0;
    const totalWatchSec = slice.reduce((s, item) => s + item.expectedWatchSec, 0);
    const totalDurationReward = slice.reduce((s, item) => s + item.durationNormScore, 0);
    return {
      k,
      hits,
      relevantTotal: RELEVANT_IDS.length,
      recallAtK,
      ndcgAtK,
      totalWatchSec,
      totalDurationReward
    };
  }

  function runFunnel() {
    const byRetrieval = CATALOG.slice().sort((a, b) => (b.retrievalScore - a.retrievalScore) || a.id.localeCompare(b.id));
    const retrievalPass = byRetrieval.slice(0, 6);
    const retrievalDropped = byRetrieval.slice(6);

    const byPrerank = retrievalPass.slice().sort((a, b) => (b.prerankScore - a.prerankScore) || a.id.localeCompare(b.id));
    const prerankPass = byPrerank.slice(0, 5);
    const prerankDropped = byPrerank.slice(5);

    const byRank = prerankPass.slice().sort((a, b) => (b.rankScore - a.rankScore) || a.id.localeCompare(b.id));
    const finalTop4 = byRank.slice(0, 4);
    const rankDropped = byRank.slice(4);

    const statusById = {};
    retrievalDropped.forEach(item => { statusById[item.id] = '召回淘汰'; });
    prerankDropped.forEach(item => { statusById[item.id] = '粗排淘汰'; });
    rankDropped.forEach(item => { statusById[item.id] = '精排落选'; });
    finalTop4.forEach((item, i) => { statusById[item.id] = '最终 Top-' + (i + 1); });

    const droppedHighValue = CATALOG.filter(item => item.trueRel >= 2 && (statusById[item.id] === '召回淘汰' || statusById[item.id] === '粗排淘汰'));

    return {
      retrievalPass,
      retrievalDropped,
      prerankPass,
      prerankDropped,
      finalTop4,
      rankDropped,
      statusById,
      droppedHighValue,
      retrievalMetrics: computeMetrics(retrievalPass, 4),
      finalMetrics: computeMetrics(finalTop4, 4)
    };
  }

  function runOneRecV1() {
    const ranked = CATALOG.slice().sort((a, b) => (b.oneRecScore - a.oneRecScore) || a.id.localeCompare(b.id));
    const top4 = ranked.slice(0, 4);
    return {
      ranked,
      top4,
      metrics: computeMetrics(top4, 4)
    };
  }

  function runOneRecV2(rawOpts = {}) {
    const lambdaDur = Number(rawOpts.lambdaDur === undefined ? 0.5 : rawOpts.lambdaDur);
    if (!Number.isFinite(lambdaDur) || lambdaDur < 0 || lambdaDur > 1.5) {
      throw new RangeError('时长奖励权重 λ 须在 [0, 1.5] 之间');
    }
    const ranked = CATALOG.map(item => ({
      ...item,
      v2Score: item.oneRecScore + lambdaDur * item.durationNormScore
    })).sort((a, b) => (b.v2Score - a.v2Score) || a.id.localeCompare(b.id));
    const top4 = ranked.slice(0, 4);
    return {
      lambdaDur,
      ranked,
      top4,
      metrics: computeMetrics(top4, 4)
    };
  }

  function computeComputeLedger(rawOpts = {}) {
    const contextTokens = Number(rawOpts.contextTokens === undefined ? 960 : rawOpts.contextTokens);
    const genTokens = Number(rawOpts.genTokens === undefined ? 64 : rawOpts.genTokens);
    if (!Number.isFinite(contextTokens) || contextTokens < 64 || contextTokens > 4096) {
      throw new RangeError('用户上下文长度须在 64–4096 Token 之间');
    }
    if (!Number.isFinite(genTokens) || genTokens < 8 || genTokens > 256) {
      throw new RangeError('生成目标 Token 数须在 8–256 之间');
    }

    const layers = 12;
    // OneRec V1: symmetric 12-layer Encoder on context + 12-layer Decoder on target tokens
    const v1EncUnits = contextTokens * layers;
    const v1DecUnits = genTokens * layers;
    const v1Total = v1EncUnits + v1DecUnits;
    const v1EncShare = v1EncUnits / v1Total;

    // OneRec V2: Lazy Decoder-Only replaces 12-layer Encoder with lightweight shared KV projection (0.08 layer-equiv per context token)
    const v2CtxProjUnits = contextTokens * 0.08;
    const v2DecUnits = genTokens * layers;
    const v2Total = v2CtxProjUnits + v2DecUnits;
    const computeReductionRatio = 1 - v2Total / v1Total;

    // Reference multi-stage funnel overhead (4 separate heterogeneous models + candidate fan-out)
    const funnelUnits = 3200 + contextTokens * 1.5;

    return {
      contextTokens,
      genTokens,
      layers,
      v1EncUnits,
      v1DecUnits,
      v1Total,
      v1EncShare,
      v2CtxProjUnits,
      v2DecUnits,
      v2Total,
      computeReductionRatio,
      funnelUnits
    };
  }

  function computeAdaptiveClip(rawOpts = {}) {
    const ratio = Number(rawOpts.ratio === undefined ? 1.42 : rawOpts.ratio);
    const advantage = Number(rawOpts.advantage === undefined ? 0.9 : rawOpts.advantage);
    const baseEps = Number(rawOpts.baseEps === undefined ? 0.20 : rawOpts.baseEps);
    const adaptStrength = Number(rawOpts.adaptStrength === undefined ? 0.5 : rawOpts.adaptStrength);

    if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 10) throw new RangeError('策略比率 r 须在 (0, 10] 内');
    if (!Number.isFinite(advantage) || Math.abs(advantage) > 10) throw new RangeError('优势值 A 须在 [-10, 10] 内');
    if (!Number.isFinite(baseEps) || baseEps <= 0 || baseEps >= 0.9) throw new RangeError('基础裁剪幅度 ε 须在 (0, 0.9) 内');
    if (!Number.isFinite(adaptStrength) || adaptStrength < 0 || adaptStrength > 1) throw new RangeError('自适应收紧系数须在 [0, 1] 内');

    const epsHigh = Math.max(0.05, baseEps * (1 - 0.25 * adaptStrength));
    const epsLow = Math.max(0.05, baseEps * (1 - 0.35 * adaptStrength));
    const lowerBound = 1 - epsLow;
    const upperBound = 1 + epsHigh;
    const clippedRatio = Math.min(upperBound, Math.max(lowerBound, ratio));
    const unclippedObj = ratio * advantage;
    const clippedObj = clippedRatio * advantage;
    const surrogateObj = Math.min(unclippedObj, clippedObj);
    const wasClipped = clippedRatio !== ratio;

    return {
      ratio,
      advantage,
      baseEps,
      adaptStrength,
      epsLow,
      epsHigh,
      lowerBound,
      upperBound,
      clippedRatio,
      unclippedObj,
      clippedObj,
      surrogateObj,
      wasClipped
    };
  }

  function policyTerms(p, q, advantage, lower = 0.87, upper = 1.15) {
    if (!(Number.isFinite(p) && p > 0 && p <= 1 && Number.isFinite(q) && q > 0 && q <= 1
          && Number.isFinite(advantage) && lower > 0 && lower <= 1 && upper >= 1 && Number.isFinite(upper))) {
      throw new RangeError('需要正概率、有限优势和包含 1 的裁剪区间');
    }
    const ratio = p / q;
    const clipped = Math.max(lower, Math.min(upper, ratio));
    const ppo = Math.min(advantage * ratio, advantage * clipped);
    const bound = advantage > 0 ? upper : lower;
    const atKink = advantage !== 0 && Math.abs(ratio - bound) < 1e-12;
    const flat = advantage * (ratio - bound) > 0;
    const ppoGradient = atKink ? null : flat ? 0 : advantage / q;
    // Stop-gradient: freeze d at this forward pass for both perturbations.
    const denominator = Math.max(q, advantage >= 0 ? p : 1 - p);
    const score = probability => advantage * probability / denominator;
    const h = Math.min(1e-5, p / 2);
    const gbpoCheck = (score(p) - score(p - h)) / h;
    return { ratio, ppo, ppoGradient, denominator, gbpo: score(p),
      gbpoGradient: advantage / denominator, gbpoCheck };
  }

  function binaryUpdate(p, gradient) {
    if (gradient === null) return null;
    const z = Math.log(p / (1 - p));
    const dz = gradient * p * (1 - p);
    return { dz, probability: 1 / (1 + Math.exp(-(z + 0.1 * dz))) };
  }

  function decodePath(tokens) {
    const target = tokens.join('-');
    if (!CATALOG.some(item => item.sid === target)) throw new RangeError('目录无此路径');
    let pool = CATALOG;
    let joint = 1;
    return [...tokens, 'EOS'].map((token, depth) => {
      // Uniform leaves induce a normalized conditional table at each prefix.
      const previous = pool.length;
      pool = pool.filter(item => (item.sid.split('-')[depth] || 'EOS') === token);
      const conditional = pool.length / previous;
      joint *= conditional;
      return { token, previous, conditional, joint, ids: pool.map(item => item.id) };
    });
  }

  const API = {
    policyTerms,
    binaryUpdate,
    decodePath,
    MODEL_ID,
    CATALOG,
    STAGES,
    RELEVANT_IDS,
    computeMetrics,
    runFunnel,
    runOneRecV1,
    runOneRecV2,
    computeComputeLedger,
    computeAdaptiveClip
  };

  root.EndToEndGenRecLab = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;

  if (typeof document === 'undefined' || !document.getElementById('e2eLab')) return;

  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let activeStage = 0;
  let playCursor = 0;
  let player = null;

  function renderComputeSvg(ledger, stageId) {
    const maxVal = Math.max(ledger.v1Total, ledger.funnelUnits, 1);
    const maxW = 410;
    const rows = [
      { label: '传统四级漏斗（四套模型总计）', segA: ledger.funnelUnits, segB: 0, colorA: '#8b9fbf', colorB: '#8b9fbf', active: stageId.startsWith('funnel'), text: Math.round(ledger.funnelUnits) + ' 单位（4 阶段维护成本）' },
      { label: 'OneRec V1 (Enc + Dec)', segA: ledger.v1EncUnits, segB: ledger.v1DecUnits, colorA: '#b96532', colorB: '#3866d9', active: stageId === 'onerec-v1', text: Math.round(ledger.v1Total) + ' 单位（Encoder 占 ' + (ledger.v1EncShare * 100).toFixed(1) + '%）' },
      { label: 'OneRec-V2 (Lazy Decoder)', segA: ledger.v2CtxProjUnits, segB: ledger.v2DecUnits, colorA: '#6bb8ab', colorB: '#188778', active: stageId === 'onerec-v2', text: Math.round(ledger.v2Total) + ' 单位（较 V1 削减 ' + (ledger.computeReductionRatio * 100).toFixed(1) + '%）' }
    ];

    const body = rows.map((r, idx) => {
      const y = 44 + idx * 52;
      const wA = Math.max(4, Math.round((r.segA / maxVal) * maxW));
      const wB = r.segB > 0 ? Math.max(4, Math.round((r.segB / maxVal) * maxW)) : 0;
      const hi = r.active ? '<rect x="8" y="' + (y - 10) + '" width="764" height="42" rx="6" fill="#edf2ff" stroke="#98b1e8"/>' : '';
      return hi +
        '<text x="18" y="' + (y + 15) + '" font-size="12" font-weight="' + (r.active ? '700' : '500') + '" fill="#23364b">' + esc(r.label) + '</text>' +
        '<rect x="215" y="' + (y + 2) + '" width="' + wA + '" height="18" rx="3" fill="' + r.colorA + '"/>' +
        (wB > 0 ? '<rect x="' + (215 + wA) + '" y="' + (y + 2) + '" width="' + wB + '" height="18" rx="3" fill="' + r.colorB + '"/>' : '') +
        '<text x="215" y="' + (y + 32) + '" font-size="11" fill="#55708d">' + esc(r.text) + '</text>';
    }).join('');

    return '<svg viewBox="0 0 780 212" role="img" aria-label="OneRec Encoder-Decoder 与 OneRec-V2 Lazy Decoder 算力占比对比">' +
      '<rect x="0" y="0" width="780" height="212" rx="8" fill="#f8faff" stroke="#dae3ed"/>' +
      '<text x="18" y="24" font-size="13" font-weight="700" fill="#23364b">前向计算量对照（橙 = Encoder，蓝 / 青 = Decoder 与轻量映射，L_ctx = ' + ledger.contextTokens + '，L_gen = ' + ledger.genTokens + '）</text>' +
      body + '</svg>';
  }

  function renderLab(pulse) {
    const stage = STAGES[activeStage];
    const ctxLen = Number($('e2eCtxLen').value);
    const lambdaDur = Number($('e2eLambdaDur').value);
    const adaptStrength = Number($('e2eAdapt').value);

    $('e2eCtxLenVal').textContent = String(ctxLen);
    $('e2eLambdaDurVal').textContent = lambdaDur.toFixed(2);
    $('e2eAdaptVal').textContent = adaptStrength.toFixed(2);

    const pills = $('e2eStagePills');
    if (pills) {
      pills.replaceChildren();
      STAGES.forEach((s, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'anim-stage-pill' + (idx === activeStage ? ' active' : idx < activeStage ? ' done' : '');
        btn.textContent = s.stepLabel;
        btn.setAttribute('aria-pressed', String(idx === activeStage));
        btn.addEventListener('click', () => {
          if (player) player.stop();
          activeStage = idx;
          playCursor = idx + 1;
          renderLab(true);
          if (player) player.sync();
        });
        pills.append(btn);
      });
    }

    const funnel = runFunnel();
    const v1 = runOneRecV1();
    const v2 = runOneRecV2({ lambdaDur });
    const ledger = computeComputeLedger({ contextTokens: ctxLen, genTokens: 64 });
    const clipSample = computeAdaptiveClip({ ratio: 1.42, advantage: 0.90, baseEps: 0.20, adaptStrength });

    $('e2eStageTitle').textContent = stage.title;


    let metrics;
    let tableRowsHtml = '';
    if (stage.id === 'funnel-retrieval') {
      metrics = funnel.retrievalMetrics;
      const sorted = CATALOG.slice().sort((a, b) => (b.retrievalScore - a.retrievalScore) || a.id.localeCompare(b.id));
      tableRowsHtml = sorted.map((item, idx) => {
        const passed = idx < 6;
        const missedGem = !passed && item.trueRel >= 2;
        const cls = missedGem ? ' class="e2e-drop-gem"' : passed ? ' class="e2e-pass-row"' : '';
        const tag = passed ? '通过召回 (#' + (idx + 1) + ')' : (missedGem ? '高价值被召回截断' : '召回过滤');
        return '<tr' + cls + '><td><strong>' + esc(item.id) + '</strong> ' + esc(item.title) + '</td><td><code>' + esc(item.sid) + '</code></td><td>' + item.durationSec + 's</td><td>' + item.trueRel + '</td><td>' + item.retrievalScore.toFixed(2) + '</td><td>' + esc(tag) + '</td></tr>';
      }).join('');
    } else if (stage.id === 'funnel-final') {
      metrics = funnel.finalMetrics;
      tableRowsHtml = CATALOG.map(item => {
        const st = funnel.statusById[item.id];
        const missedGem = item.trueRel >= 2 && (st === '召回淘汰' || st === '粗排淘汰');
        const cls = missedGem ? ' class="e2e-drop-gem"' : st.startsWith('最终') ? ' class="e2e-top-row"' : '';
        return '<tr' + cls + '><td><strong>' + esc(item.id) + '</strong> ' + esc(item.title) + '</td><td><code>' + esc(item.sid) + '</code></td><td>' + item.durationSec + 's</td><td>' + item.trueRel + '</td><td>' + item.rankScore.toFixed(2) + '</td><td>' + esc(st) + (missedGem ? '（不可逆丢失）' : '') + '</td></tr>';
      }).join('');
    } else if (stage.id === 'onerec-v1') {
      metrics = v1.metrics;
      tableRowsHtml = v1.ranked.map((item, idx) => {
        const inTop = idx < 4;
        const cls = inTop ? ' class="e2e-top-row"' : '';
        const tag = inTop ? '预设分 Top-' + (idx + 1) : '未进入 Top-4';
        return '<tr' + cls + '><td><strong>' + esc(item.id) + '</strong> ' + esc(item.title) + '</td><td><code>' + esc(item.sid) + '</code></td><td>' + item.durationSec + 's</td><td>' + item.trueRel + '</td><td>' + item.oneRecScore.toFixed(3) + '</td><td>' + esc(tag) + '</td></tr>';
      }).join('');
    } else {
      metrics = v2.metrics;
      tableRowsHtml = v2.ranked.map((item, idx) => {
        const inTop = idx < 4;
        const cls = inTop ? ' class="e2e-top-row"' : '';
        const tag = inTop ? '加分后 Top-' + (idx + 1) : '未进入 Top-4';
        return '<tr' + cls + '><td><strong>' + esc(item.id) + '</strong> ' + esc(item.title) + '</td><td><code>' + esc(item.sid) + '</code></td><td>' + item.durationSec + 's</td><td>' + item.trueRel + '</td><td>' + item.v2Score.toFixed(3) + ' (时长分 ' + item.durationNormScore.toFixed(2) + ')</td><td>' + esc(tag) + '</td></tr>';
      }).join('');
    }

    const order = [funnel.retrievalPass, funnel.finalTop4, v1.ranked, v2.ranked][activeStage];
    const rank = order.findIndex(item => item.id === 'V09') + 1;
    const v09 = rank ? '第 ' + rank + ' 名' : funnel.statusById.V09;
    const cost = activeStage === 2 ? ' 等层近似下，编码阶段占 ' + (ledger.v1EncShare * 100).toFixed(1) + '%。'
      : activeStage === 3 ? ' 独立成本估算中，总计算量降低 ' + (ledger.computeReductionRatio * 100).toFixed(1) + '%。' : '';
    if (stage.id === 'funnel-retrieval') {
      const poolHits = funnel.retrievalPass.filter(item => item.trueRel >= 2).length;
      $('e2eStageNote').textContent = stage.note + ' V09 ' + v09 + '。6 条召回池共保留高价值 ' + poolHits + '/' + metrics.relevantTotal +
        '（前四位 ' + order.slice(0, 4).map(item => item.id).join(' → ') + ' 含 ' + metrics.hits + '/' + metrics.relevantTotal + '）。';
      $('e2ePoolRecall').textContent = (poolHits / metrics.relevantTotal * 100).toFixed(0) + '% (' + poolHits + '/' + metrics.relevantTotal + ')';
    } else {
      $('e2eStageNote').textContent = stage.note + ' V09 ' + v09 + '。前四名 ' +
        order.slice(0, 4).map(item => item.id).join(' → ') + '，命中 ' + metrics.hits + '/' + metrics.relevantTotal + '。' + cost;
    }
    $('e2ePoolStat').hidden = stage.id !== 'funnel-retrieval';
    $('e2eRecall').textContent = (metrics.recallAtK * 100).toFixed(0) + '% (' + metrics.hits + '/' + metrics.relevantTotal + ')';
    $('e2eNdcg').textContent = metrics.ndcgAtK.toFixed(4);
    $('e2eDurationReward').textContent = metrics.totalDurationReward.toFixed(2) + '（预计观看 ' + metrics.totalWatchSec + 's）';
    $('e2eComputeMetric').textContent = stage.id === 'onerec-v1'
      ? 'Encoder 占 ' + (ledger.v1EncShare * 100).toFixed(1) + '%'
      : stage.id === 'onerec-v2'
        ? '较 V1 省算力 ' + (ledger.computeReductionRatio * 100).toFixed(1) + '%'
        : '4 套异构服务串联';

    $('e2eClipReadout').textContent = '独立 PPO 式对照，教学上界为 1 + 0.20 × (1 − 0.25 × 收紧强度)（V03 正优势 A = 0.90，原比率 r = 1.42）：安全上界 1 + ε+ = ' +
      clipSample.upperBound.toFixed(3) + ' → 裁剪后有效比率 ' + clipSample.clippedRatio.toFixed(3) +
      '（代理目标从 ' + clipSample.unclippedObj.toFixed(3) + ' 约束至 ' + clipSample.surrogateObj.toFixed(3) + '，不参与排名）。';

    $('e2eCatalogTable').innerHTML = '<div class="table-scroll" tabindex="0" role="region" aria-label="10 候选目录在当前阶段的去向与打分"><table><thead><tr><th>物品</th><th>Semantic ID</th><th>时长</th><th>标注相关度</th><th>当前阶段分数</th><th>去向 / 状态</th></tr></thead><tbody>' + tableRowsHtml + '</tbody></table></div>';
    $('e2eComputeChart').innerHTML = renderComputeSvg(ledger, stage.id);

    if (pulse) {
      const card = $('e2eReadoutCard');
      if (card && card.classList) {
        card.classList.remove('anim-pulse');
        void card.offsetWidth;
        card.classList.add('anim-pulse');
      }
    }
  }

  ['e2eCtxLen', 'e2eLambdaDur', 'e2eAdapt'].forEach(id => {
    const el = $(id);
    if (el) el.addEventListener('input', () => renderLab(false));
    if (el) el.addEventListener('change', () => renderLab(false));
  });

  function showPolicy() {
    const p = Number($('policyP').value);
    const q = Number($('policyQ').value);
    const a = Number($('policyA').value);
    const t = policyTerms(p, q, a);
    const fmt = n => n === null ? '折点，左右导数不同' : n.toFixed(4);
    $('policyValues').textContent = 'p = ' + p.toFixed(2) + '，q = ' + q.toFixed(2) +
      '，A = ' + a + '，r = ' + fmt(t.ratio);
    $('policyUpdate').innerHTML = [['PPO', t.ppoGradient], ['GBPO', t.gbpoGradient]].map(([name, gradient]) => {
      const result = binaryUpdate(p, gradient);
      const line = result ? '对 z 的导数 ' + fmt(result.dz) + '，更新后 p = ' + fmt(result.probability) : '位于折点';
      return '<div class="card"><b>' + name + '</b><p>' + line + '</p></div>';
    }).join('');
    $('policyResult').innerHTML =
      '<p>PPO 分子 p → 除以 q → 与裁剪项取小。得分 ' + fmt(t.ppo) + '，对 p 的导数 ' + fmt(t.ppoGradient) + '。</p>' +
      '<p>GBPO 分母 d = max(' + q + ', ' + (a >= 0 ? 'p' : '1 − p') + ') = <strong>' +
      fmt(t.denominator) + '</strong>。前向 A × p / d = ' + fmt(t.gbpo) +
      '。反向只经过分子，A / d = <strong>' + fmt(t.gbpoGradient) +
      '</strong>。固定本次 d 后向差分核对 ' + fmt(t.gbpoCheck) + '。</p>';
  }
  for (const id of ['policyP', 'policyQ', 'policyA']) $(id).addEventListener('input', showPolicy);
  $('policyReset').addEventListener('click', () => {
    $('policyP').value = '0.29';
    $('policyQ').value = '0.20';
    $('policyA').value = '1';
    showPolicy();
  });
  const path = decodePath(['c0', 's1', 't1']);
  let depth = 0;
  function showCode() {
    $('codeTrace').innerHTML = path.slice(0, depth).map(edge =>
      '<li>' + edge.token + ' · 保留 ' + edge.ids.join('、') + '，条件概率 ' +
      edge.ids.length + '/' + edge.previous + '，累计 ' + edge.joint.toFixed(3) + '</li>').join('');
    $('codeStep').disabled = depth === path.length;
  }
  $('codeStep').addEventListener('click', () => { depth++; showCode(); });
  $('codeReset').addEventListener('click', () => { depth = 0; showCode(); });
  showPolicy();
  renderLab(false);

  if (root.Lesson && typeof root.Lesson.attachPlayer === 'function') {
    player = root.Lesson.attachPlayer({
      mount: $('e2ePlayerMount'),
      label: '从多阶段漏斗到端到端生成演进动画',
      intervalMs: 1150,
      total: () => STAGES.length,
      current: () => playCursor,
      reset: () => {
        playCursor = 0;
        activeStage = 0;
        renderLab(false);
      },
      step: () => {
        if (playCursor >= STAGES.length) return false;
        activeStage = playCursor;
        playCursor += 1;
        renderLab(true);
        return playCursor < STAGES.length;
      },
      describe: (idx, max) => {
        const shown = Math.min(Math.max(idx, 1), max);
        return '演进步骤 ' + shown + ' / ' + max + ' · ' + STAGES[activeStage].stepLabel;
      },
      stopOnContainer: $('e2eLab')
    });
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
