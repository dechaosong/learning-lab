(function (root) {
  'use strict';

  const MODEL_ID = 'timing-budget-decisions-v1';

  const SLOTS = Object.freeze([
    Object.freeze({ t: 1, name: '早晨 (t=1)', role: '当前已到达 · 决策时刻' }),
    Object.freeze({ t: 2, name: '中午 (t=2)', role: '未来机会 · 到达概率 p' }),
    Object.freeze({ t: 3, name: '晚间 (t=3)', role: '末时段机会 · 到达概率 p' })
  ]);

  const CONTENTS = Object.freeze([
    Object.freeze({ id: 'C1', name: 'C1 轻快资讯速递', desc: '通勤/午休打开快，即时点击高' }),
    Object.freeze({ id: 'C2', name: 'C2 深度阅读精选', desc: '晚间空闲完读深，长期留存高' })
  ]);

  // 6 deterministic user-day trajectories for the Detective Leakage Case (B = 1).
  // Empirical arrival rates match model prediction p = 0.50 exactly (3/6 at t=2, 3/6 at t=3).
  const SIX_DAY_TRAJECTORIES = Object.freeze([
    Object.freeze({ id: 'D1', user: '读者 1', r1: 0.30, arrive2: false, r2: 0.50, arrive3: true, r3: 0.80 }),
    Object.freeze({ id: 'D2', user: '读者 2', r1: 0.35, arrive2: true, r2: 0.50, arrive3: true, r3: 0.80 }),
    Object.freeze({ id: 'D3', user: '读者 3', r1: 0.30, arrive2: true, r2: 0.50, arrive3: false, r3: 0.80 }),
    Object.freeze({ id: 'D4', user: '读者 4', r1: 0.40, arrive2: false, r2: 0.50, arrive3: false, r3: 0.80 }),
    Object.freeze({ id: 'D5', user: '读者 5', r1: 0.50, arrive2: false, r2: 0.50, arrive3: true, r3: 0.80 }),
    Object.freeze({ id: 'D6', user: '读者 6', r1: 0.20, arrive2: true, r2: 0.50, arrive3: false, r3: 0.80 })
  ]);

  const DETECTIVE_CASE = Object.freeze({
    symptom: '在 6 个用户日轨迹的离线日志回放中（每日额度 B = 1、未来到达率 p = 0.50），固定阈值策略总收益 2.35，合法在线 Bellman 策略总收益 2.80，但某“神秘策略 X”竟然跑出了 3.80（比在线 Bellman 暴涨 +35.7%，比固定阈值高 +61.7%）！',
    correctHypothesis: 'future-leakage',
    hypotheses: Object.freeze([
      Object.freeze({
        id: 'deeper-net',
        label: '假设 A：策略 X 用了更深的神经网络，把每条内容的单点收益预测得更准',
        verdict: '已排除。6 个日轨迹上的到达条件价值 r1/r2/r3 完全固定且三套策略共享同一份分值表，策略 X 并没有修改任何内容打分。'
      }),
      Object.freeze({
        id: 'budget-cheat',
        label: '假设 B：策略 X 偷偷突破了每日最多触达 1 次的额度上限',
        verdict: '已排除。核查 6 天日志，策略 X 每天都严格只发送了 1 次（总计 6 次），并未违规超发。'
      }),
      Object.freeze({
        id: 'future-leakage',
        label: '假设 C：策略 X 在离线回放中偷看了未来真实到达结果（未来泄漏 / Oracle 事后上界）',
        verdict: '策略 X 每天都用中午、晚间的实际到达记录挑选发送时段。六天都有未来泄漏，其中 D2、D4、D5 的动作与在线策略不同。'
      }),
      Object.freeze({
        id: 'bellman-bug',
        label: '假设 D：在线 Bellman 方程的倒推方向写反了，导致合法策略算错了阈值',
        verdict: '已排除。核对 Bellman 倒推：V(3,1)=0.5×0.80=0.40，V(2,1)=0.5×0.50+0.5×0.40=0.45，在给定条件分布下合法在线 Bellman 已经达到理论期望最优。'
      })
    ]),
    evidenceSteps: Object.freeze([
      Object.freeze({
        step: 1,
        title: '证据 1 · 核对额度约束与分值定义',
        detail: '三套策略共享完全相同的 r1 / r2 / r3 数值，且每天均满足发送次数 ≤ 1；合法 Bellman 阈值 V(3, 1) = 0.40、V(2, 1) = 0.45 验算无误。排除“打分不同”“超发”与“公式写错”。'
      }),
      Object.freeze({
        step: 2,
        title: '证据 2 · 核对字段与动作变化',
        detail: '六天都读取了 arrive2 和 arrive3。① D4 早晨 r1=0.40 < 未来期望 0.45，策略 X 却反常早发（因为偷看到中晚都不来）；② D5 早晨 r1=0.50 > 0.45，策略 X 却反常跳过（偷看到晚间会来 0.80）；③ D2 中午 r2=0.50 > 晚间期望 0.40，策略 X 却反常跳过中午去等晚间！'
      }),
      Object.freeze({
        step: 3,
        title: '证据 3 · 结论：Oracle 事后上界不可直接上线',
        detail: '同一批轨迹改用在线 Bellman 策略，得到 2.80。策略 X 看到完整轨迹后能拿到 3.80。Oracle 仅可作研究上限，验证真实净增益必须靠随机对照 A/B 实验。'
      })
    ])
  });

  const INDUCTION_STAGES = Object.freeze([
    Object.freeze({ id: 't3', targetT: 3, label: '① 倒推 t=3（晚间末时段边界）' }),
    Object.freeze({ id: 't2', targetT: 2, label: '② 倒推 t=2（中午机会 + 冷却检查）' }),
    Object.freeze({ id: 't1', targetT: 1, label: '③ 决策 t=1（早晨 When × What 最优动作）' })
  ]);

  function round2(x) {
    return Math.round(x * 100) / 100;
  }

  // Minimal 2-slot single-step waiting value calculator (Section 02)
  function computeSingleStepWait(rawOpts = {}) {
    const rNow = Number(rawOpts.rNow === undefined ? 0.30 : rawOpts.rNow);
    const pFuture = Number(rawOpts.pFuture === undefined ? 0.50 : rawOpts.pFuture);
    const rFuture = Number(rawOpts.rFuture === undefined ? 0.80 : rawOpts.rFuture);
    const gamma = Number(rawOpts.gamma === undefined ? 1.0 : rawOpts.gamma);

    if (!Number.isFinite(rNow) || rNow < 0 || rNow > 2) throw new RangeError('当前机会价值 rNow 须在 [0, 2] 之间');
    if (!Number.isFinite(pFuture) || pFuture < 0 || pFuture > 1) throw new RangeError('未来到达概率 p 须在 [0, 1] 之间');
    if (!Number.isFinite(rFuture) || rFuture <= 0 || rFuture > 2) throw new RangeError('未来机会价值 rFuture 须在 (0, 2] 之间');
    if (!Number.isFinite(gamma) || gamma <= 0 || gamma > 1) throw new RangeError('折现因子 γ 须在 (0, 1] 之间');

    const waitExpected = gamma * pFuture * rFuture;
    const bestAction = waitExpected >= rNow - 1e-12 ? 'wait' : 'send';
    const bestValue = Math.max(rNow, waitExpected);
    const criticalProb = rNow / (gamma * rFuture);

    return {
      rNow,
      pFuture,
      rFuture,
      gamma,
      waitExpected,
      bestAction,
      bestValue,
      criticalProb
    };
  }

  // Full 3-slot finite-horizon Bellman DP with budget B in {1, 2}, 2 candidate contents, and consecutive-slot cooldown penalty kappa.
  function solveBellmanDP(rawOpts = {}) {
    const r1 = Number(rawOpts.r1 === undefined ? 0.30 : rawOpts.r1);
    const pFuture = Number(rawOpts.pFuture === undefined ? 0.50 : rawOpts.pFuture);
    const r2 = Number(rawOpts.r2 === undefined ? 0.50 : rawOpts.r2);
    const r3 = Number(rawOpts.r3 === undefined ? 0.80 : rawOpts.r3);
    const budget = Number(rawOpts.budget === undefined ? 1 : rawOpts.budget);
    const cooldownPenalty = Number(rawOpts.cooldownPenalty === undefined ? 0.25 : rawOpts.cooldownPenalty);
    const gamma = Number(rawOpts.gamma === undefined ? 1.0 : rawOpts.gamma);

    if (!Number.isFinite(r1) || r1 < 0 || r1 > 2) throw new RangeError('早晨价值 r1 须在 [0, 2] 之间');
    if (!Number.isFinite(pFuture) || pFuture < 0 || pFuture > 1) throw new RangeError('未来到达概率 p 须在 [0, 1] 之间');
    if (!Number.isFinite(r2) || r2 < 0 || r2 > 2) throw new RangeError('中午价值 r2 须在 [0, 2] 之间');
    if (!Number.isFinite(r3) || r3 < 0 || r3 > 2) throw new RangeError('晚间价值 r3 须在 [0, 2] 之间');
    if (budget !== 1 && budget !== 2) throw new RangeError('每日预算额度 B 仅支持 1 或 2');
    if (!Number.isFinite(cooldownPenalty) || cooldownPenalty < 0 || cooldownPenalty > 1.5) {
      throw new RangeError('冷却惩罚 κ 须在 [0, 1.5] 之间');
    }
    if (!Number.isFinite(gamma) || gamma <= 0 || gamma > 1) throw new RangeError('折现因子 γ 须在 (0, 1] 之间');

    // Candidate rewards at each slot (if user arrives):
    // Morning & noon favor light news (C1); evening favors deep reading (C2).
    const rewards = {
      1: { C1: round2(r1), C2: round2(Math.max(0.05, r1 - 0.06)) },
      2: { C1: round2(r2), C2: round2(Math.max(0.05, r2 - 0.08)) },
      3: { C1: round2(r3 * 0.75), C2: round2(r3) }
    };

    const arrivalProbs = { 1: 1.0, 2: pFuture, 3: pFuture };

    // V[t][b][cool]: expected optimal return starting BEFORE arrival observation at slot t (for t=2,3);
    // Varr[t][b][cool]: optimal return GIVEN user arrives at slot t.
    const V = { 4: { 0: { 0: 0, 1: 0 }, 1: { 0: 0, 1: 0 }, 2: { 0: 0, 1: 0 } } };
    const Varr = {};
    const policy = {};

    for (let t = 3; t >= 1; t--) {
      V[t] = { 0: { 0: 0, 1: 0 }, 1: { 0: 0, 1: 0 }, 2: { 0: 0, 1: 0 } };
      Varr[t] = { 0: { 0: 0, 1: 0 }, 1: { 0: 0, 1: 0 }, 2: { 0: 0, 1: 0 } };
      policy[t] = { 0: {}, 1: {}, 2: {} };

      for (let b = 0; b <= 2; b++) {
        for (const cool of [0, 1]) {
          if (b === 0) {
            Varr[t][0][cool] = 0;
            V[t][0][cool] = 0;
            policy[t][0][cool] = {
              action: 'none',
              label: '额度耗尽（无法发送）',
              qWait: 0,
              qC1: null,
              qC2: null,
              bestValue: 0
            };
            continue;
          }

          const qWait = gamma * V[t + 1][b][0]; // Waiting resets cooldown to 0
          const pen = cool === 1 ? cooldownPenalty : 0;
          const qC1 = (rewards[t].C1 - pen) + gamma * V[t + 1][b - 1][1];
          const qC2 = (rewards[t].C2 - pen) + gamma * V[t + 1][b - 1][1];

          const options = [
            { action: 'wait', label: '不发（等待后续机会）', value: qWait },
            { action: 'C1', label: '发 C1 轻快资讯', value: qC1 },
            { action: 'C2', label: '发 C2 深度精选', value: qC2 }
          ];
          // On ties keep the earlier option: wait, C1, C2.
          let best = options[0];
          for (let i = 1; i < options.length; i++) {
            if (options[i].value > best.value + 1e-12) best = options[i];
          }

          Varr[t][b][cool] = best.value;
          const p = arrivalProbs[t];
          // If user does not arrive at slot t, forced wait (cooldown resets to 0)
          const missVal = gamma * V[t + 1][b][0];
          V[t][b][cool] = p * best.value + (1 - p) * missVal;

          policy[t][b][cool] = {
            action: best.action,
            label: best.label,
            qWait,
            qC1,
            qC2,
            penaltyApplied: pen,
            bestValue: best.value,
            expectedBeforeArrival: V[t][b][cool]
          };
        }
      }
    }

    const rootDecision = policy[1][budget][0];
    const noonFresh = policy[2][1][0];
    const noonCooling = policy[2][1][1];
    const cooldownFlippedNoon = noonFresh.action !== 'wait' && noonCooling.action === 'wait';

    return {
      params: { r1, pFuture, r2, r3, budget, cooldownPenalty, gamma },
      rewards,
      arrivalProbs,
      V,
      Varr,
      policy,
      rootDecision,
      rootExpectedValue: Varr[1][budget][0],
      cooldownFlippedNoon
    };
  }

  function chooseWithFuture(day) {
    const available = [{ slot: '早晨 t=1', t: 1, val: day.r1 }];
    if (day.arrive2) available.push({ slot: '中午 t=2', t: 2, val: day.r2 });
    if (day.arrive3) available.push({ slot: '晚间 t=3', t: 3, val: day.r3 });
    available.sort((a, b) => (b.val - a.val) || (a.t - b.t));
    return available[0];
  }

  // Evaluate 3 policies on the 6 deterministic user-day trajectories (B = 1):
  // 1) Fixed low threshold (send if r_t >= 0.25)
  // 2) Legal Online Bellman DP (uses only visible r_t and calibrated p=0.50 -> t1 threshold 0.45, t2 threshold 0.40)
  // 3) Hindsight Oracle ("神秘策略 X": peeks at future arrive2/arrive3 to pick the true maximum arrived slot)
  function evaluateSixDayAudit(rawOpts = {}) {
    const fixedThreshold = Number(rawOpts.fixedThreshold === undefined ? 0.25 : rawOpts.fixedThreshold);
    const pCalibrated = 0.50;
    const dpRef = solveBellmanDP({ r1: 0.30, pFuture: pCalibrated, r2: 0.50, r3: 0.80, budget: 1, cooldownPenalty: 0, gamma: 1.0 });
    const threshT1 = dpRef.V[2][1][0]; // 0.45
    const threshT2 = dpRef.V[3][1][0]; // 0.40

    let totalFixed = 0;
    let totalBellman = 0;
    let totalOracle = 0;
    const rows = [];

    for (const day of SIX_DAY_TRAJECTORIES) {
      // Policy 1: Fixed threshold
      let fixedSlot = '未发';
      let fixedReward = 0;
      if (day.r1 >= fixedThreshold) { fixedSlot = '早晨 t=1'; fixedReward = day.r1; }
      else if (day.arrive2 && day.r2 >= fixedThreshold) { fixedSlot = '中午 t=2'; fixedReward = day.r2; }
      else if (day.arrive3 && day.r3 >= fixedThreshold) { fixedSlot = '晚间 t=3'; fixedReward = day.r3; }

      // Policy 2: Legal Online Bellman
      let bellmanSlot = '未发（中晚未到）';
      let bellmanReward = 0;
      if (day.r1 > threshT1 + 1e-12) { bellmanSlot = '早晨 t=1'; bellmanReward = day.r1; }
      else if (day.arrive2 && day.r2 > threshT2 + 1e-12) { bellmanSlot = '中午 t=2'; bellmanReward = day.r2; }
      else if (day.arrive3) { bellmanSlot = '晚间 t=3'; bellmanReward = day.r3; }

      // Policy 3: Hindsight Oracle (peeks ahead!)
      const oraclePick = chooseWithFuture(day);
      const leakReason = '早晨读了 arrive2 和 arrive3';

      totalFixed += fixedReward;
      totalBellman += bellmanReward;
      totalOracle += oraclePick.val;

      rows.push({
        ...day,
        fixedSlot,
        fixedReward,
        bellmanSlot,
        bellmanReward,
        oracleSlot: oraclePick.slot,
        oracleReward: oraclePick.val,
        hasLeakage: true,
        actionChanged: oraclePick.slot !== bellmanSlot,
        leakReason
      });
    }

    const arrive2Rate = SIX_DAY_TRAJECTORIES.filter(d => d.arrive2).length / SIX_DAY_TRAJECTORIES.length;
    const arrive3Rate = SIX_DAY_TRAJECTORIES.filter(d => d.arrive3).length / SIX_DAY_TRAJECTORIES.length;

    return {
      threshT1,
      threshT2,
      fixedThreshold,
      arrive2Rate,
      arrive3Rate,
      rows,
      totalFixed,
      totalBellman,
      totalOracle,
      bellmanGainVsFixed: (totalBellman - totalFixed) / totalFixed,
      oracleGainVsBellman: (totalOracle - totalBellman) / totalBellman,
      oracleGainVsFixed: (totalOracle - totalFixed) / totalFixed,
      changedDayIds: rows.filter(r => r.actionChanged).map(r => r.id),
      leakDayIds: rows.filter(r => r.hasLeakage).map(r => r.id)
    };
  }

  function explainStage(dp, t, selectedRow) {
    const { budget, pFuture } = dp.params;
    function describe(b, cool) {
      const row = dp.policy[t][b][cool];
      const arrival = t === 1 ? '已到达' : '若到达';
      const tie = Math.abs(Math.max(row.qC1, row.qC2) - row.qWait) < 1e-12;
      const expectation = t === 1 ? '全天期望' : `未到只能等。到达前按 p=${pFuture.toFixed(2)} 加权，期望`;
      return `剩 ${b} 次、${cool ? '冷却中' : '无冷却'}。${arrival}，发 C1 得 ${row.qC1.toFixed(4)}，发 C2 得 ${row.qC2.toFixed(4)}，等得 ${row.qWait.toFixed(4)}。${tie ? '同分优先等。' : ''}选${shortAction(row.action)}。${expectation} ${dp.V[t][b][cool].toFixed(4)}。`;
    }
    if (selectedRow) return describe(selectedRow.b, selectedRow.cool);
    if (t === 1) return describe(budget, 0);
    const rows = [describe(budget, 0)];
    if (budget === 2) {
      if (t === 2) rows.push('同样只剩一次时，先看无冷却对照。' + describe(1, 0));
      rows.push(describe(1, 1));
      if (t === 2) rows.push(dp.cooldownFlippedNoon ? '扣除冷却代价后改为等。' : '冷却前后动作相同。');
    } else {
      rows.push('上个时段若已发，唯一额度用完。');
    }
    return rows.join('\n');
  }

  const API = {
    explainStage,
    MODEL_ID,
    SLOTS,
    CONTENTS,
    SIX_DAY_TRAJECTORIES,
    DETECTIVE_CASE,
    INDUCTION_STAGES,
    computeSingleStepWait,
    solveBellmanDP,
    evaluateSixDayAudit
  };

  root.TimingBudgetLab = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;

  if (typeof document === 'undefined' || !document.getElementById('timingLab')) return;

  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let activeStageIdx = 2; // 0: t=3, 1: t=2, 2: t=1 (full solved view initially)
  let playCursor = 3;
  let player = null;
  let selectedHypothesis = null;
  let revealedEvidenceCount = 0;
  let compareOnline = false;

  function shortAction(act) {
    if (act === 'wait') return '不发 (等待)';
    if (act === 'C1') return '发 C1 资讯';
    if (act === 'C2') return '发 C2 深度';
    return '额度耗尽';
  }

  function renderBellmanSvg(dp, stageIdx) {
    const B = dp.params.budget;
    // Stage 0 reveals t=3; stage 1 reveals t=3,t=2; stage 2 reveals t=3,t=2,t=1
    const showT3 = stageIdx >= 0;
    const showT2 = stageIdx >= 1;
    const showT1 = stageIdx >= 2;

    const p1 = dp.policy[1][B][0];
    const p2Fresh = dp.policy[2][B][0];
    const p2Cool = dp.policy[2][1][1];
    const p3Fresh = dp.policy[3][1][0];
    const p3Cool = dp.policy[3][1][1];

    const parts = [];
    parts.push('<svg viewBox="0 0 780 338" role="img" aria-label="三时段 Bellman 动态规划倒推决策图">');
    parts.push('<rect x="0" y="0" width="780" height="338" rx="8" fill="#f8faff" stroke="#dae3ed"/>');

    // Header banner showing induction direction
    parts.push('<text x="18" y="25" font-size="12" font-weight="700" fill="#23364b">Bellman 倒推：t=3 晚间 → t=2 中午 → t=1 早晨 ｜ 额度 B=' + B + ' · 到达率 p=' + dp.params.pFuture.toFixed(2) + ' · 冷却惩罚 κ=' + dp.params.cooldownPenalty.toFixed(2) + '</text>');

    // Backward direction guide arrow bar
    const stepLabels = [
      { x: 562, label: '步骤 ① 算 t=3', active: stageIdx === 0, done: stageIdx > 0 },
      { x: 318, label: '步骤 ② 倒推 t=2', active: stageIdx === 1, done: stageIdx > 1 },
      { x: 54, label: '步骤 ③ 决策 t=1', active: stageIdx === 2, done: false }
    ];
    stepLabels.forEach(sl => {
      const bg = sl.active ? '#3866d9' : sl.done ? '#eaf6f2' : '#edf2f8';
      const fg = sl.active ? '#ffffff' : sl.done ? '#176f60' : '#65788c';
      const bd = sl.active ? '#2c52a8' : sl.done ? '#8ec4bc' : '#d5e0ee';
      parts.push('<rect x="' + sl.x + '" y="36" width="150" height="24" rx="12" fill="' + bg + '" stroke="' + bd + '"/>');
      parts.push('<text x="' + (sl.x + 75) + '" y="52" text-anchor="middle" font-size="11" font-weight="700" fill="' + fg + '">' + sl.label + '</text>');
    });
    parts.push('<text x="515" y="53" text-anchor="middle" font-size="15" font-weight="700" fill="#3866d9">←</text>');
    parts.push('<text x="260" y="53" text-anchor="middle" font-size="15" font-weight="700" fill="#3866d9">←</text>');

    // Column 1: t=1 (Morning, current decision)
    const t1Stroke = stageIdx === 2 ? '#3866d9' : '#cbd7e6';
    const t1Fill = showT1 ? '#ffffff' : '#f3f6fb';
    parts.push('<rect x="20" y="78" width="212" height="238" rx="10" fill="' + t1Fill + '" stroke="' + t1Stroke + '" stroke-width="' + (stageIdx === 2 ? '2' : '1.2') + '"/>');
    parts.push('<rect x="20" y="78" width="212" height="32" rx="10" fill="' + (showT1 ? '#edf2ff' : '#e8eef6') + '"/>');
    parts.push('<text x="126" y="99" text-anchor="middle" font-size="13" font-weight="700" fill="#2c52a8">t=1 早晨 · 当前状态 (b=' + B + ')</text>');
    parts.push('<text x="34" y="130" font-size="12" fill="#405a76">已到达：C1=' + dp.rewards[1].C1.toFixed(2) + ' / C2=' + dp.rewards[1].C2.toFixed(2) + '</text>');

    if (showT1) {
      const qRows = [
        { key: 'wait', name: '不发（等待）', val: p1.qWait },
        { key: 'C1', name: '发 C1 资讯', val: p1.qC1 },
        { key: 'C2', name: '发 C2 深度', val: p1.qC2 }
      ];
      qRows.forEach((qr, i) => {
        const y = 148 + i * 34;
        const win = p1.action === qr.key;
        parts.push('<rect x="32" y="' + y + '" width="188" height="28" rx="6" fill="' + (win ? '#eaf6f2' : '#f6f8fc') + '" stroke="' + (win ? '#188778' : '#dae3ed') + '"/>');
        parts.push('<text x="42" y="' + (y + 18) + '" font-size="11" font-weight="' + (win ? '700' : '500') + '" fill="' + (win ? '#176f60' : '#405a76') + '">' + qr.name + '</text>');
        parts.push('<text x="210" y="' + (y + 18) + '" text-anchor="end" font-size="12" font-weight="700" fill="' + (win ? '#176f60' : '#23364b') + '">' + qr.val.toFixed(3) + '</text>');
      });
      parts.push('<rect x="32" y="258" width="188" height="44" rx="7" fill="#188778"/>');
      parts.push('<text x="126" y="277" text-anchor="middle" font-size="12" font-weight="700" fill="#ffffff">最优决策：' + shortAction(p1.action) + '</text>');
      parts.push('<text x="126" y="295" text-anchor="middle" font-size="11" fill="#e5f7f3">全天期望总值 V = ' + p1.bestValue.toFixed(3) + '</text>');
    } else {
      parts.push('<text x="126" y="202" text-anchor="middle" font-size="12" fill="#8194aa">等待 t=2 倒推结果回传...</text>');
    }

    // Arrows between t=1 and t=2
    const waitChosen = showT1 && p1.action === 'wait';
    const sendChosen = showT1 && p1.action !== 'wait';
    parts.push('<line x1="232" y1="146" x2="274" y2="146" stroke="' + (waitChosen ? '#188778' : '#b8c8dc') + '" stroke-width="' + (waitChosen ? '2.6' : '1.4') + '"/>');
    parts.push('<text x="253" y="138" text-anchor="middle" font-size="10" font-weight="600" fill="' + (waitChosen ? '#176f60' : '#65788c') + '">不发</text>');

    parts.push('<line x1="232" y1="248" x2="274" y2="248" stroke="' + (sendChosen ? '#b96532' : '#b8c8dc') + '" stroke-width="' + (sendChosen ? '2.6' : '1.4') + '" stroke-dasharray="' + (B === 1 ? '4 3' : '') + '"/>');
    parts.push('<text x="253" y="240" text-anchor="middle" font-size="10" font-weight="600" fill="' + (sendChosen ? '#8a5522' : '#65788c') + '">' + (B === 1 ? '发→b=0' : '发→冷却') + '</text>');

    // Column 2: t=2 (Noon) — Upper box: cool=0 (b=B); Lower box: b=B-1, cool=1
    const t2Stroke = stageIdx === 1 ? '#3866d9' : '#cbd7e6';
    // Box 2A: Fresh (cool=0, b=B)
    parts.push('<rect x="276" y="78" width="218" height="114" rx="9" fill="' + (showT2 ? '#ffffff' : '#f3f6fb') + '" stroke="' + t2Stroke + '" stroke-width="' + (stageIdx === 1 ? '2' : '1.2') + '"/>');
    parts.push('<rect x="276" y="78" width="218" height="28" rx="9" fill="' + (showT2 ? '#edf2ff' : '#e8eef6') + '"/>');
    parts.push('<text x="385" y="96" text-anchor="middle" font-size="12" font-weight="700" fill="#2c52a8">t=2 中午 (b=' + B + ', 无冷却)</text>');
    if (showT2) {
      parts.push('<text x="288" y="124" font-size="11" fill="#405a76">若到达：' + shortAction(p2Fresh.action) + '（' + p2Fresh.bestValue.toFixed(3) + '）</text>');
      parts.push('<text x="288" y="144" font-size="11" fill="#405a76">若未到：顺延 V(3,' + B + ',0)=' + dp.V[3][B][0].toFixed(3) + '</text>');
      parts.push('<rect x="288" y="156" width="194" height="26" rx="5" fill="#eaf6f2" stroke="#a5d8cb"/>');
      parts.push('<text x="385" y="173" text-anchor="middle" font-size="11" font-weight="700" fill="#176f60">期望 V(2,' + B + ',0) = ' + dp.V[2][B][0].toFixed(3) + '</text>');
    } else {
      parts.push('<text x="385" y="144" text-anchor="middle" font-size="11" fill="#8194aa">等待 t=3 倒推完成...</text>');
    }

    // Box 2B: After morning send (b=0 if B=1, or b=1,cool=1 if B=2)
    const b2CoolBorder = (B === 2 && showT2 && dp.cooldownFlippedNoon) ? '#b96532' : t2Stroke;
    parts.push('<rect x="276" y="204" width="218" height="112" rx="9" fill="' + (showT2 ? '#ffffff' : '#f3f6fb') + '" stroke="' + b2CoolBorder + '" stroke-width="' + (stageIdx === 1 ? '2' : '1.2') + '"/>');
    parts.push('<rect x="276" y="204" width="218" height="28" rx="9" fill="' + (B === 2 ? '#fff5e9' : '#edf2f8') + '"/>');
    parts.push('<text x="385" y="222" text-anchor="middle" font-size="12" font-weight="700" fill="' + (B === 2 ? '#8a5522' : '#55708d') + '">' + (B === 1 ? 't=2 中午 (b=0 · 额度已用完)' : 't=2 中午 (b=1, 冷却中 κ=' + dp.params.cooldownPenalty.toFixed(2) + ')') + '</text>');
    if (showT2) {
      if (B === 1) {
        parts.push('<text x="385" y="264" text-anchor="middle" font-size="11" fill="#65788c">早晨已用光唯一额度</text>');
        parts.push('<text x="385" y="286" text-anchor="middle" font-size="12" font-weight="700" fill="#55708d">后续价值 V(2,0) = 0.000</text>');
      } else {
        parts.push('<text x="288" y="250" font-size="11" fill="#405a76">到达发 C1=' + p2Cool.qC1.toFixed(2) + ' vs 等待=' + p2Cool.qWait.toFixed(4) + '</text>');
        parts.push('<text x="288" y="269" font-size="11" font-weight="700" fill="' + (p2Cool.action === 'wait' ? '#8a5522' : '#176f60') + '">动作：' + shortAction(p2Cool.action) + (dp.cooldownFlippedNoon ? '（冷却翻转！）' : '') + '</text>');
        parts.push('<rect x="288" y="280" width="194" height="26" rx="5" fill="#fff5e9" stroke="#e2be94"/>');
        parts.push('<text x="385" y="297" text-anchor="middle" font-size="11" font-weight="700" fill="#8a5522">期望 V(2,1,冷却) = ' + dp.V[2][1][1].toFixed(3) + '</text>');
      }
    } else {
      parts.push('<text x="385" y="268" text-anchor="middle" font-size="11" fill="#8194aa">等待 t=3 倒推完成...</text>');
    }

    // Arrows between t=2 and t=3
    parts.push('<line x1="494" y1="135" x2="536" y2="135" stroke="#89a9df" stroke-width="1.8"/>');
    parts.push('<line x1="494" y1="260" x2="536" y2="260" stroke="#d6aa85" stroke-width="1.6" stroke-dasharray="4 3"/>');

    // Column 3: t=3 (Evening terminal slot)
    const t3Stroke = stageIdx === 0 ? '#3866d9' : '#cbd7e6';
    parts.push('<rect x="538" y="78" width="222" height="114" rx="9" fill="' + (showT3 ? '#ffffff' : '#f3f6fb') + '" stroke="' + t3Stroke + '" stroke-width="' + (stageIdx === 0 ? '2' : '1.2') + '"/>');
    parts.push('<rect x="538" y="78" width="222" height="28" rx="9" fill="#eaf6f2"/>');
    parts.push('<text x="649" y="96" text-anchor="middle" font-size="12" font-weight="700" fill="#176f60">t=3 晚间 (b≥1, 无冷却)</text>');
    parts.push('<text x="550" y="124" font-size="11" fill="#405a76">若到达：C1=' + dp.rewards[3].C1.toFixed(2) + ' / C2=' + dp.rewards[3].C2.toFixed(2) + '</text>');
    parts.push('<text x="550" y="144" font-size="11" fill="#405a76">动作：' + shortAction(p3Fresh.action) + '（末时段无后续）</text>');
    parts.push('<rect x="550" y="156" width="198" height="26" rx="5" fill="#eaf6f2" stroke="#a5d8cb"/>');
    parts.push('<text x="649" y="173" text-anchor="middle" font-size="11" font-weight="700" fill="#176f60">期望 V(3,1,0) = ' + dp.V[3][1][0].toFixed(3) + '</text>');

    parts.push('<rect x="538" y="204" width="222" height="112" rx="9" fill="' + (showT3 ? '#ffffff' : '#f3f6fb') + '" stroke="' + t3Stroke + '" stroke-width="' + (stageIdx === 0 ? '2' : '1.2') + '"/>');
    parts.push('<rect x="538" y="204" width="222" height="28" rx="9" fill="#fff5e9"/>');
    parts.push('<text x="649" y="222" text-anchor="middle" font-size="12" font-weight="700" fill="#8a5522">' + (B === 1 ? '假设另有额度 · 冷却对照' : 't=3 晚间 (b=1, 中午刚发过)') + '</text>');
    parts.push('<text x="550" y="250" font-size="11" fill="#405a76">发 C2 扣 κ=' + dp.params.cooldownPenalty.toFixed(2) + ' → 净值 ' + p3Cool.qC2.toFixed(2) + '</text>');
    parts.push('<text x="550" y="269" font-size="11" fill="#405a76">动作：' + shortAction(p3Cool.action) + '</text>');
    parts.push('<rect x="550" y="280" width="198" height="26" rx="5" fill="#fff5e9" stroke="#e2be94"/>');
    parts.push('<text x="649" y="297" text-anchor="middle" font-size="11" font-weight="700" fill="#8a5522">期望 V(3,1,冷却) = ' + dp.V[3][1][1].toFixed(3) + '</text>');

    parts.push('</svg>');
    return parts.join('');
  }

  function renderDetective() {
    const audit = evaluateSixDayAudit();
    const hypHost = $('c14Hypotheses');
    const verdictEl = $('c14DetectiveVerdict');
    const evHost = $('c14DetectiveEvidence');
    const tableHost = $('c14AuditTable');
    if (!hypHost) return;

    // Scoreboard summary always visible
    $('c14AuditFixed').textContent = audit.totalFixed.toFixed(2);
    $('c14AuditBellman').textContent = audit.totalBellman.toFixed(2) + ' (+' + (audit.bellmanGainVsFixed * 100).toFixed(1) + '%)';
    $('c14AuditOracle').textContent = compareOnline
      ? audit.totalBellman.toFixed(2) + '（在线 Bellman）'
      : audit.totalOracle.toFixed(2) + ' (+' + (audit.oracleGainVsBellman * 100).toFixed(1) + '% vs Bellman)';

    hypHost.replaceChildren();
    DETECTIVE_CASE.hypotheses.forEach(h => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn c14-hyp-btn' + (selectedHypothesis === h.id ? ' primary' : '');
      btn.textContent = h.label;
      btn.setAttribute('aria-pressed', String(selectedHypothesis === h.id));
      btn.addEventListener('click', () => {
        selectedHypothesis = h.id;
        if (revealedEvidenceCount === 0) revealedEvidenceCount = 1;
        renderDetective();
      });
      hypHost.append(btn);
    });

    $('c14AuditLabel').textContent = compareOnline ? '③ 改用在线策略' : '③ 神秘策略 X';
    $('c14NextEvidence').disabled = !selectedHypothesis || revealedEvidenceCount >= DETECTIVE_CASE.evidenceSteps.length;
    $('c14StripLeakage').disabled = revealedEvidenceCount < 2;
    if (!selectedHypothesis) {
      verdictEl.textContent = '先从上方 4 个假设中选出你的判断：为什么神秘策略 X 能在离线回放中暴涨 +35.7%？选后将逐层解锁 6 天轨迹日志。';
      verdictEl.dataset.state = 'pending';
      evHost.innerHTML = '';
      tableHost.innerHTML = '<p class="small muted">（选择假设并展开证据后，此处将揭示 6 条用户日轨迹的逐日决策审计表。）</p>';
      return;
    }

    const chosen = DETECTIVE_CASE.hypotheses.find(h => h.id === selectedHypothesis);
    const isRight = selectedHypothesis === DETECTIVE_CASE.correctHypothesis;
    verdictEl.textContent = (isRight ? '判断准确：' : '先看证据再修正：') + chosen.verdict;
    verdictEl.dataset.state = isRight ? 'pass' : 'warn';

    const shown = DETECTIVE_CASE.evidenceSteps.slice(0, revealedEvidenceCount);
    evHost.innerHTML = shown.map(e =>
      '<div class="c14-ev-card"><strong>' + esc(e.title) + '</strong><p>' + esc(e.detail) + '</p></div>'
    ).join('');

    const nextBtn = $('c14NextEvidence');
    if (nextBtn) {
      nextBtn.textContent = revealedEvidenceCount >= DETECTIVE_CASE.evidenceSteps.length
        ? '全部 3 层证据已展开'
        : '展开下一层证据（' + revealedEvidenceCount + '/3）';
    }

    // Show full 6-day audit table once evidence >= 2 or compareOnline is triggered
    if (revealedEvidenceCount >= 2 || compareOnline) {
      tableHost.innerHTML = '<div class="table-scroll"><table><thead><tr><th>轨迹</th><th>早 r1</th><th>中是否到达</th><th>晚是否到达</th><th>固定阈值 (≥0.25)</th><th>合法在线 Bellman</th><th>' + (compareOnline ? '在线 Bellman 对照' : '神秘策略 X（事后先知）') + '</th><th>早晨是否读未来字段</th><th>与在线策略动作不同</th></tr></thead><tbody>' +
        audit.rows.map(r => {
          const xSlot = compareOnline ? r.bellmanSlot : r.oracleSlot;
          const xReward = compareOnline ? r.bellmanReward : r.oracleReward;
          const flag = compareOnline ? '否' : r.leakReason;
          const changed = !compareOnline && r.actionChanged;
          const rowCls = changed ? ' class="c14-leak-row"' : '';
          return '<tr' + rowCls + '><td><strong>' + esc(r.id) + '</strong></td><td>' + r.r1.toFixed(2) + '</td><td>' + (r.arrive2 ? '到 (0.50)' : '未到') + '</td><td>' + (r.arrive3 ? '到 (0.80)' : '未到') + '</td><td>' + esc(r.fixedSlot) + ' · ' + r.fixedReward.toFixed(2) + '</td><td>' + esc(r.bellmanSlot) + ' · <strong>' + r.bellmanReward.toFixed(2) + '</strong></td><td>' + esc(xSlot) + ' · <strong>' + xReward.toFixed(2) + '</strong></td><td>' + esc(flag) + '</td><td>' + (changed ? '是' : '否') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
      const first = SIX_DAY_TRAJECTORIES[0];
      const alternate = chooseWithFuture({ ...first, arrive3: false });
      tableHost.innerHTML += `<p>策略 X 六天都读了未来，动作不同的有 ${audit.changedDayIds.join('、')}。只改 D1 晚间是否到达，保持早晨 0.30、中午未到和预测概率 0.50。</p>
        <div class="table-scroll"><table><thead><tr><th>D1 晚间</th><th>在线早晨决定</th><th>X 早晨决定</th></tr></thead>
        <tbody>${[chooseWithFuture(first), alternate].map((pick, i) =>
          `<tr><td>${i ? '假设未到' : '原记录到达'}</td><td>${first.r1 > audit.threshT1 ? '发' : '等'}（等待值 ${audit.threshT1.toFixed(2)}）</td><td>${pick.t === 1 ? '发' : '等'}（选${pick.slot}）</td></tr>`
        ).join('')}</tbody></table></div>`;
    } else {
      tableHost.innerHTML = '<p class="small muted">点击“展开下一层证据”翻开 6 天逐日轨迹日志，分别数一数读取未来和动作不同的天数。</p>';
    }
  }

  function renderLab(pulse) {
    const r1 = Number($('c14R1').value);
    const pFuture = Number($('c14PFuture').value);
    const r3 = Number($('c14R3').value);
    const budget = Number($('c14Budget').value);
    const kappa = Number($('c14Kappa').value);

    $('c14R1Val').textContent = r1.toFixed(2);
    $('c14PFutureVal').textContent = pFuture.toFixed(2);
    $('c14R3Val').textContent = r3.toFixed(2);
    $('c14KappaVal').textContent = kappa.toFixed(2);

    const dp = solveBellmanDP({ r1, pFuture, r2: 0.50, r3, budget, cooldownPenalty: kappa, gamma: 1.0 });
    const stage = INDUCTION_STAGES[activeStageIdx];

    // Stage pills
    const pills = $('c14StagePills');
    if (pills) {
      pills.replaceChildren();
      INDUCTION_STAGES.forEach((s, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'anim-stage-pill' + (idx === activeStageIdx ? ' active' : idx < activeStageIdx ? ' done' : '');
        btn.textContent = s.label;
        btn.setAttribute('aria-pressed', String(idx === activeStageIdx));
        btn.addEventListener('click', () => {
          activeStageIdx = idx;
          playCursor = idx + 1;
          renderLab(true);
          if (player) player.sync();
        });
        pills.append(btn);
      });
    }

    const rootDec = dp.rootDecision;
    const stageNote = explainStage(dp, stage.targetT);

    $('c14StageTitle').textContent = stage.label;
    $('c14StageNote').textContent = stageNote;
    $('c14StatDecision').textContent = shortAction(rootDec.action);
    $('c14StatTotalV').textContent = dp.rootExpectedValue.toFixed(3);
    $('c14StatWaitQ').textContent = rootDec.qWait.toFixed(3) + ' vs 立刻发 ' + Math.max(rootDec.qC1, rootDec.qC2).toFixed(3);
    $('c14StatCoolEffect').textContent = budget === 1
      ? '单额度无连发（切 B=2 查看）'
      : (dp.cooldownFlippedNoon ? '已触发：' : '未翻转：') +
        shortAction(dp.policy[2][1][0].action) + ' → ' + shortAction(dp.policy[2][1][1].action);

    $('c14LiveSvg').innerHTML = renderBellmanSvg(dp, activeStageIdx);

    // Render full Bellman DP Value Table V(t, b, cool)
    const tableRows = [
      { t: 3, slot: 't=3 晚间', b: 2, cool: 0, show: activeStageIdx >= 0 },
      { t: 3, slot: 't=3 晚间', b: 1, cool: 0, show: activeStageIdx >= 0 },
      { t: 3, slot: 't=3 晚间', b: 1, cool: 1, show: activeStageIdx >= 0 },
      { t: 2, slot: 't=2 中午', b: 1, cool: 0, show: activeStageIdx >= 1 },
      { t: 2, slot: 't=2 中午', b: 1, cool: 1, show: activeStageIdx >= 1 },
      { t: 2, slot: 't=2 中午', b: 2, cool: 0, show: activeStageIdx >= 1 },
      { t: 1, slot: 't=1 早晨（当前）', b: budget, cool: 0, show: activeStageIdx >= 2 }
    ];

    $('c14DpTable').innerHTML = '<div class="table-scroll"><table><thead><tr><th>时段 t</th><th>剩余额度 b</th><th>冷却状态</th><th>Q(不发)</th><th>Q(发 C1)</th><th>Q(发 C2)</th><th>到达后最优动作</th><th>到达前 V（早晨已到）</th></tr></thead><tbody>' +
      tableRows.filter(r => r.b <= budget && (!r.cool || budget === 2)).map(r => {
        const pol = dp.policy[r.t][r.b][r.cool];
        const isCurrentStage = r.t === stage.targetT;
        const isRoot = r.t === 1;
        const cls = isRoot && r.show ? ' class="c14-top-row"' : isCurrentStage ? ' class="c14-active-row"' : '';
        if (!r.show) {
          return '<tr><td>' + esc(r.slot) + '</td><td>' + r.b + '</td><td>' + (r.cool ? '冷却中 (-κ)' : '无冷却') + '</td><td colspan="5" class="muted">等待倒推至本时段...</td></tr>';
        }
        const valShown = r.t === 1 ? dp.Varr[1][r.b][0] : dp.V[r.t][r.b][r.cool];
        const label = `${r.slot}，剩 ${r.b} 次，${r.cool ? '冷却中' : '无冷却'}`;
        const button = `<button type="button" class="btn" data-period="${r.t}" data-budget="${r.b}" data-cool="${r.cool}" aria-label="查看${label}" aria-pressed="false">${esc(r.slot)}</button>`;
        return '<tr' + cls + '><td>' + button + '</td><td>' + r.b + '</td><td>' + (r.cool ? '冷却中' : '无冷却') + '</td><td>' + pol.qWait.toFixed(4) + '</td><td>' + pol.qC1.toFixed(4) + '</td><td>' + pol.qC2.toFixed(4) + '</td><td><strong>' + (isRoot ? '已到 ' : '若到 ') + esc(shortAction(pol.action)) + '</strong></td><td><strong>' + valShown.toFixed(3) + '</strong></td></tr>';
      }).join('') + '</tbody></table></div>';

    const table = $('c14DpTable');
    for (const button of table.querySelectorAll?.('button[data-period]') || []) {
      button.addEventListener('click', () => {
        for (const row of table.querySelectorAll('tbody tr')) {
          row.classList.remove('c14-active-row', 'c14-top-row');
          row.querySelector('button')?.setAttribute('aria-pressed', 'false');
        }
        button.closest('tr').classList.add('c14-active-row');
        button.setAttribute('aria-pressed', 'true');
        const { period, budget, cool } = button.dataset;
        $('c14RowDetail').textContent = button.textContent + ' · ' +
          explainStage(dp, Number(period), { b: Number(budget), cool: Number(cool) });
      });
    }
    $('c14RowDetail').textContent = '点击表中已算出的时段，核对该行额度、冷却、到达后动作和到达前期望。';

    if (pulse) {
      const card = $('c14ReadoutCard');
      if (card && card.classList) {
        card.classList.remove('anim-pulse');
        void card.offsetWidth;
        card.classList.add('anim-pulse');
      }
    }
  }

  ['c14R1', 'c14PFuture', 'c14R3', 'c14Budget', 'c14Kappa'].forEach(id => {
    const el = $(id);
    if (!el) return;
    const onEdit = () => {
      if (player) player.stop();
      renderLab(false);
      if (player) player.sync();
    };
    el.addEventListener('input', onEdit);
    el.addEventListener('change', onEdit);
  });

  const nextEvBtn = $('c14NextEvidence');
  if (nextEvBtn) {
    nextEvBtn.addEventListener('click', () => {
      if (selectedHypothesis && revealedEvidenceCount < DETECTIVE_CASE.evidenceSteps.length) {
        revealedEvidenceCount += 1;
        renderDetective();
      }
    });
  }

  const stripBtn = $('c14StripLeakage');
  if (stripBtn) {
    stripBtn.addEventListener('click', () => {
      if (!selectedHypothesis || revealedEvidenceCount < 2) return;
      compareOnline = !compareOnline;
      stripBtn.textContent = compareOnline ? '恢复显示“神秘策略 X”原始泄漏回放' : '改用在线策略对照';
      renderDetective();
    });
  }

  renderLab(false);
  renderDetective();

  if (root.Lesson && typeof root.Lesson.attachPlayer === 'function') {
    player = root.Lesson.attachPlayer({
      mount: $('c14PlayerMount'),
      label: 'Bellman 倒推填表动画（t=3 → t=2 → t=1）',
      intervalMs: 1200,
      total: () => INDUCTION_STAGES.length,
      current: () => playCursor,
      reset: () => {
        playCursor = 0;
        activeStageIdx = 0;
      },
      step: () => {
        if (playCursor >= INDUCTION_STAGES.length) return false;
        activeStageIdx = playCursor;
        playCursor += 1;
        renderLab(true);
        return playCursor < INDUCTION_STAGES.length;
      },
      describe: (idx, max) => {
        const shown = Math.min(Math.max(idx, 1), max);
        return 'Bellman 倒推步 ' + shown + ' / ' + max + ' · ' + INDUCTION_STAGES[activeStageIdx].label;
      },
      stopOnContainer: $('timingLab')
    });
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
