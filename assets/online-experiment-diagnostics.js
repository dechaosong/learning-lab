(function (root) {
  'use strict';

  const MODEL_ID = 'online-experiment-diagnostics-v1';

  const LAYERS = Object.freeze([
    Object.freeze({
      id: 'srm',
      stepLabel: '① 查分流与 SRM',
      shortTitle: '分流与 SRM 护栏',
      question: '对照组与实验组的随机化样本比例是否与预设流量一致？'
    }),
    Object.freeze({
      id: 'serving',
      stepLabel: '② 查生效与超时',
      shortTitle: '配置生效与服务降级',
      question: '新模型是否真正全量生效？是否存在配置覆盖或超时回退？'
    }),
    Object.freeze({
      id: 'stream_feature',
      stepLabel: '③ 查样本与特征',
      shortTitle: '流式样本流与特征时序',
      question: '在线流训是否出现延迟反馈断流？离线特征是否偷看未来？'
    }),
    Object.freeze({
      id: 'cohort',
      stepLabel: '④ 查人群切片构成',
      shortTitle: '分人群切片与构成偏移',
      question: '拆分高活/低活或核心人群后，各切片方向是否与总盘一致？'
    })
  ]);

  const CASES = Object.freeze([
    Object.freeze({
      id: 'stream_gap',
      shortLabel: '案件 A · 流式样本空档',
      title: '案件 A · 凌晨日志延迟断流，流式精排把点击错学成负例',
      scene: '通用内容推荐流 · 24 小时在线流式训练 A/B 实验',
      rootLayer: 'stream_feature',
      metricName: '24 小时总点击率（CTR）',
      offlineNote: '离线回放 AUC +0.42pp，前 6 小时线上 CTR +0.40pp',
      sliderLabel: '06:00–12:00 正样本延迟截断率',
      sliderMin: 0,
      sliderMax: 90,
      sliderStep: 5,
      defaultFault: 60,
      fixedFault: 0,
      sliderUnit: '%',
      fixTitle: '延长延迟拼接窗口 + 空档期熔断流训写入',
      fixActionDesc: '当正样本回流比例跌破护栏阈值时暂停梯度更新，待延迟日志补齐后再按时间顺序回放。'
    }),
    Object.freeze({
      id: 'feature_leakage',
      shortLabel: '案件 B · 特征未来穿越',
      title: '案件 B · 离线 AUC 大涨 +1.80pp，模拟线上 CTR 反而下跌',
      scene: '通用商品与内容精排 · 新增“当日热度”统计特征实验',
      rootLayer: 'stream_feature',
      metricName: '线上整体点击率（CTR）',
      offlineNote: '离线测试集 AUC 从 0.7420 暴涨到 0.7600（+1.80pp）',
      sliderLabel: '未来特征穿越强度（0% = 严格按推理时刻快照）',
      sliderMin: 0,
      sliderMax: 100,
      sliderStep: 10,
      defaultFault: 100,
      fixedFault: 0,
      sliderUnit: '%',
      fixTitle: '按推理时刻 t₀ 落盘实时特征快照重训',
      fixActionDesc: '废除离线回溯当日终态表的做法，训练与推理严格共享同一份推理时刻特征快照。'
    }),
    Object.freeze({
      id: 'simpson_mix',
      shortLabel: '案件 C · 辛普森人群偏移',
      title: '案件 C · 高活与低活转化率双双上涨，总转化率却大跌 −4.60pp',
      scene: '个性化消息触达与推荐扩量 · 新排序 + 放宽低活触达阈值',
      rootLayer: 'cohort',
      metricName: '单次触达平均转化率',
      offlineNote: '离线分层验证：高活与低活预测排序均有提升',
      sliderLabel: '低活跃用户触达扩量倍数（1× = 与对照组同构成）',
      sliderMin: 1,
      sliderMax: 8,
      sliderStep: 1,
      defaultFault: 6,
      fixedFault: 1,
      sliderUnit: '×',
      fixTitle: '按对照人群构成标准化',
      fixActionDesc: '按对照组 80% 高活 / 20% 低活构成做标准化重放，并同步核对每位分流用户的平均转化次数（同时注意扩量后层内人群本身也可能已发生变化）。'
    }),
    Object.freeze({
      id: 'timeout_fallback',
      shortLabel: '案件 D · 超时降级与 ITT 陷阱',
      title: '案件 D · 30% 请求超时回退默认热门，剔除超时反而造出虚假大涨',
      scene: '深度精排长序列升级 · 未放宽线上 40 ms 超时熔断阈值',
      rootLayer: 'serving',
      metricName: '全分母 ITT 点击率（CTR）',
      offlineNote: '可重算候选排序，慢请求展示新列表后的点击率需靠假设或重测',
      sliderLabel: '模拟超时比例（原记录 30%）',
      sliderMin: 0,
      sliderMax: 50,
      sliderStep: 5,
      defaultFault: 30,
      fixedFault: 0,
      sliderUnit: '%',
      fixTitle: '优化推理耗时并消除超时降级',
      fixActionDesc: '同请求重放只能检查排序变化，慢请求的真实点击率仍需在修复超时后通过新的随机实验验证。'
    })
  ]);

  const SOP_STEPS = Object.freeze([
    Object.freeze({ id: 'overview', label: '1. 读症状看板', layer: 'overview', applyFix: false }),
    Object.freeze({ id: 'srm', label: '2. 查分流/SRM', layer: 'srm', applyFix: false }),
    Object.freeze({ id: 'serving', label: '3. 查生效/超时', layer: 'serving', applyFix: false }),
    Object.freeze({ id: 'stream_feature', label: '4. 查样本/特征', layer: 'stream_feature', applyFix: false }),
    Object.freeze({ id: 'cohort_fix', label: '5. 切片与修复重放', layer: 'root_fix', applyFix: true })
  ]);

  // Complementary error function erfc(x) via rational Chebyshev approximation (accuracy < 1e-7).
  function erfc(x) {
    if (x === 0) return 1;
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
    const controlCount = Number(rawOpts.controlCount === undefined ? 50600 : rawOpts.controlCount);
    const treatmentCount = Number(rawOpts.treatmentCount === undefined ? 49400 : rawOpts.treatmentCount);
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
    const pValue = Math.min(1, Math.max(0, erfc(Math.sqrt(chi2 / 2))));
    const observedTreatmentRatio = treatmentCount / total;
    const status = pValue < 0.001 ? 'fail' : pValue < 0.01 ? 'warn' : 'pass';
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
      status
    };
  }

  function evaluateStreamGap(rawOpts = {}) {
    const dropRate = Number(rawOpts.dropRate === undefined ? 0.60 : rawOpts.dropRate);
    const windowImps = Number(rawOpts.windowImps === undefined ? 20000 : rawOpts.windowImps);
    const controlCtr = Number(rawOpts.controlCtr === undefined ? 0.05 : rawOpts.controlCtr);
    const cleanTreatmentCtr = Number(rawOpts.cleanTreatmentCtr === undefined ? 0.054 : rawOpts.cleanTreatmentCtr);

    if (!Number.isFinite(dropRate) || dropRate < 0 || dropRate > 0.95) {
      throw new RangeError('正样本延迟截断率须在 [0, 0.95] 之间');
    }
    if (!Number.isInteger(windowImps) || windowImps < 1000) {
      throw new RangeError('单窗口曝光数须为不小于 1000 的整数');
    }
    if (!Number.isFinite(controlCtr) || controlCtr <= 0 || controlCtr >= 1) {
      throw new RangeError('对照组基准 CTR 须在 (0, 1) 内');
    }
    if (!Number.isFinite(cleanTreatmentCtr) || cleanTreatmentCtr <= 0 || cleanTreatmentCtr >= 1) {
      throw new RangeError('无故障实验组 CTR 须在 (0, 1) 内');
    }

    const severity = dropRate / 0.60;
    const w1Ctr = cleanTreatmentCtr;
    const w2Ctr = Math.max(0.01, cleanTreatmentCtr - 0.004 * severity);
    const w3Ctr = Math.max(0.01, cleanTreatmentCtr - 0.016 * severity);
    const w4Ctr = Math.max(0.01, cleanTreatmentCtr - 0.006 * severity);

    const w1Clicks = Math.round(windowImps * w1Ctr);
    const w2Clicks = Math.round(windowImps * w2Ctr);
    const w3Clicks = Math.round(windowImps * w3Ctr);
    const w4Clicks = Math.round(windowImps * w4Ctr);

    const w2LoggedPos = Math.round(w2Clicks * (1 - dropRate));
    const w2FalseNegatives = w2Clicks - w2LoggedPos;
    const w2TrainPosRate = w2LoggedPos / windowImps;

    const windows = [
      { id: 'W1', label: '00:00–06:00', phase: '正常流训', imps: windowImps, controlCtr, treatCtr: w1Clicks / windowImps, actualClicks: w1Clicks, loggedPos: w1Clicks, trainPosRate: w1Clicks / windowImps, falseNegatives: 0, calibration: 1.00 },
      { id: 'W2', label: '06:00–12:00', phase: dropRate > 0 ? '日志延迟空档' : '正常流训', imps: windowImps, controlCtr, treatCtr: w2Clicks / windowImps, actualClicks: w2Clicks, loggedPos: w2LoggedPos, trainPosRate: w2TrainPosRate, falseNegatives: w2FalseNegatives, calibration: Number((1 - 0.14 * severity).toFixed(2)) },
      { id: 'W3', label: '12:00–18:00', phase: dropRate > 0 ? '权重校准塌陷' : '正常流训', imps: windowImps, controlCtr, treatCtr: w3Clicks / windowImps, actualClicks: w3Clicks, loggedPos: w3Clicks, trainPosRate: w3Clicks / windowImps, falseNegatives: 0, calibration: Number(Math.max(0.35, 1 - 0.42 * severity).toFixed(2)) },
      { id: 'W4', label: '18:00–24:00', phase: dropRate > 0 ? '恢复追平期' : '正常流训', imps: windowImps, controlCtr, treatCtr: w4Clicks / windowImps, actualClicks: w4Clicks, loggedPos: w4Clicks, trainPosRate: w4Clicks / windowImps, falseNegatives: 0, calibration: Number(Math.max(0.70, 1 - 0.12 * severity).toFixed(2)) }
    ];

    const totalImps = windowImps * 4;
    const controlClicks = Math.round(totalImps * controlCtr);
    const treatClicks = w1Clicks + w2Clicks + w3Clicks + w4Clicks;
    const overallTreatCtr = treatClicks / totalImps;
    const deltaPp = (overallTreatCtr - controlCtr) * 100;
    const relChangePct = ((overallTreatCtr - controlCtr) / controlCtr) * 100;
    const srm = computeSrm({ controlCount: totalImps, treatmentCount: totalImps, expectedTreatmentRatio: 0.5 });

    return {
      caseId: 'stream_gap',
      dropRate,
      totalImps,
      controlCtr,
      controlClicks,
      overallTreatCtr,
      treatClicks,
      deltaPp,
      relChangePct,
      w2TrainPosRate,
      w2FalseNegatives,
      minCalibration: windows[2].calibration,
      windows,
      srm,
      p99LatencyMs: 38,
      timeoutRate: 0.002,
      isHealthy: dropRate === 0
    };
  }

  function evaluateFeatureLeakage(rawOpts = {}) {
    const leakageRatio = Number(rawOpts.leakageRatio === undefined ? 1.0 : rawOpts.leakageRatio);
    const requests = Number(rawOpts.requests === undefined ? 100000 : rawOpts.requests);

    if (!Number.isFinite(leakageRatio) || leakageRatio < 0 || leakageRatio > 1) {
      throw new RangeError('特征穿越强度须在 [0, 1] 之间');
    }
    if (!Number.isInteger(requests) || requests < 1000) {
      throw new RangeError('请求样本量须为不小于 1000 的整数');
    }

    const baselineOfflineAuc = 0.7420;
    const baselineOnlineAuc = 0.7420;
    const controlCtr = 0.0480;

    const cleanOfflineAuc = 0.7495;
    const cleanOnlineAuc = 0.7492;
    const cleanOnlineCtr = 0.0506;

    const offlineAuc = cleanOfflineAuc + 0.0105 * leakageRatio;
    const onlineAuc = cleanOnlineAuc - 0.0162 * leakageRatio;
    const onlineCtr = cleanOnlineCtr - 0.0062 * leakageRatio;

    const offlineAucLiftPp = (offlineAuc - baselineOfflineAuc) * 100;
    const onlineAucLiftPp = (onlineAuc - baselineOnlineAuc) * 100;
    const offlineOnlineAucGapPp = (offlineAuc - onlineAuc) * 100;
    const deltaPp = (onlineCtr - controlCtr) * 100;
    const relChangePct = ((onlineCtr - controlCtr) / controlCtr) * 100;
    const leakyFeatureWeightPct = 55 * leakageRatio;

    const features = [
      { name: 'user_7d_category_ctr', label: '用户近7日类目点击率', offlineMean: 0.062, onlineMean: 0.062, psi: 0.01, leaky: false },
      { name: 'item_price_tier', label: '物品价格档位', offlineMean: 3.00, onlineMean: 3.00, psi: 0.00, leaky: false },
      { name: 'item_today_clicks', label: '物品当日总点击数', offlineMean: Number((41.2 + 107.3 * leakageRatio).toFixed(1)), onlineMean: 41.2, psi: Number((0.02 + 0.36 * leakageRatio).toFixed(2)), leaky: leakageRatio > 0 },
      { name: 'user_same_day_clicks', label: '用户当日会话点击数', offlineMean: Number((1.9 + 4.5 * leakageRatio).toFixed(1)), onlineMean: 1.9, psi: Number((0.01 + 0.30 * leakageRatio).toFixed(2)), leaky: leakageRatio > 0 }
    ];

    const srm = computeSrm({ controlCount: requests, treatmentCount: requests, expectedTreatmentRatio: 0.5 });

    return {
      caseId: 'feature_leakage',
      leakageRatio,
      requests,
      baselineOfflineAuc,
      baselineOnlineAuc,
      controlCtr,
      offlineAuc,
      onlineAuc,
      onlineCtr,
      offlineAucLiftPp,
      onlineAucLiftPp,
      offlineOnlineAucGapPp,
      deltaPp,
      relChangePct,
      leakyFeatureWeightPct,
      maxPsi: Math.max(...features.map(f => f.psi)),
      features,
      srm,
      p99LatencyMs: 42,
      timeoutRate: 0.001,
      isHealthy: leakageRatio === 0
    };
  }

  function evaluateSimpsonParadox(rawOpts = {}) {
    const controlHighN = Number(rawOpts.controlHighN === undefined ? 8000 : rawOpts.controlHighN);
    const controlLowN = Number(rawOpts.controlLowN === undefined ? 2000 : rawOpts.controlLowN);
    const controlHighRate = Number(rawOpts.controlHighRate === undefined ? 0.20 : rawOpts.controlHighRate);
    const controlLowRate = Number(rawOpts.controlLowRate === undefined ? 0.05 : rawOpts.controlLowRate);
    const treatHighN = Number(rawOpts.treatHighN === undefined ? 8000 : rawOpts.treatHighN);
    const treatLowN = Number(rawOpts.treatLowN === undefined ? 12000 : rawOpts.treatLowN);
    const treatHighRate = Number(rawOpts.treatHighRate === undefined ? 0.22 : rawOpts.treatHighRate);
    const treatLowRate = Number(rawOpts.treatLowRate === undefined ? 0.06 : rawOpts.treatLowRate);
    const randomizedUsers = Number(rawOpts.randomizedUsers === undefined ? 50000 : rawOpts.randomizedUsers);

    for (const [label, val] of [['对照组高活量', controlHighN], ['对照组低活量', controlLowN], ['实验组高活量', treatHighN], ['实验组低活量', treatLowN]]) {
      if (!Number.isInteger(val) || val < 1) throw new RangeError(label + '须为正整数');
    }
    for (const [label, r] of [['对照组高活转化率', controlHighRate], ['对照组低活转化率', controlLowRate], ['实验组高活转化率', treatHighRate], ['实验组低活转化率', treatLowRate]]) {
      if (!Number.isFinite(r) || r < 0 || r > 1) throw new RangeError(label + '须在 [0, 1] 内');
    }
    if (!Number.isInteger(randomizedUsers) || randomizedUsers < 100) {
      throw new RangeError('随机分组用户数须为不小于 100 的整数');
    }

    const controlHighConv = controlHighN * controlHighRate;
    const controlLowConv = controlLowN * controlLowRate;
    const controlTotalN = controlHighN + controlLowN;
    const controlTotalConv = controlHighConv + controlLowConv;
    const controlOverallRate = controlTotalConv / controlTotalN;
    const controlHighShare = controlHighN / controlTotalN;
    const controlLowShare = controlLowN / controlTotalN;

    const treatHighConv = treatHighN * treatHighRate;
    const treatLowConv = treatLowN * treatLowRate;
    const treatTotalN = treatHighN + treatLowN;
    const treatTotalConv = treatHighConv + treatLowConv;
    const treatOverallRate = treatTotalConv / treatTotalN;
    const treatHighShare = treatHighN / treatTotalN;
    const treatLowShare = treatLowN / treatTotalN;

    const deltaPp = (treatOverallRate - controlOverallRate) * 100;
    const highDeltaPp = (treatHighRate - controlHighRate) * 100;
    const lowDeltaPp = (treatLowRate - controlLowRate) * 100;
    const standardizedTreatRate = controlHighShare * treatHighRate + controlLowShare * treatLowRate;
    const standardizedLiftPp = (standardizedTreatRate - controlOverallRate) * 100;

    const controlIttUserRate = controlTotalConv / randomizedUsers;
    const treatIttUserRate = treatTotalConv / randomizedUsers;
    const ittUserLiftPp = (treatIttUserRate - controlIttUserRate) * 100;

    const isParadox = (
      treatHighRate >= controlHighRate &&
      treatLowRate >= controlLowRate &&
      (treatHighRate > controlHighRate || treatLowRate > controlLowRate) &&
      treatOverallRate < controlOverallRate
    );

    const srm = computeSrm({ controlCount: randomizedUsers, treatmentCount: randomizedUsers, expectedTreatmentRatio: 0.5 });

    return {
      caseId: 'simpson_mix',
      randomizedUsers,
      controlHighN,
      controlLowN,
      controlTotalN,
      controlHighConv,
      controlLowConv,
      controlTotalConv,
      controlHighRate,
      controlLowRate,
      controlOverallRate,
      controlHighShare,
      controlLowShare,
      treatHighN,
      treatLowN,
      treatTotalN,
      treatHighConv,
      treatLowConv,
      treatTotalConv,
      treatHighRate,
      treatLowRate,
      treatOverallRate,
      treatHighShare,
      treatLowShare,
      deltaPp,
      highDeltaPp,
      lowDeltaPp,
      standardizedTreatRate,
      standardizedLiftPp,
      controlIttUserRate,
      treatIttUserRate,
      ittUserLiftPp,
      isParadox,
      srm,
      p99LatencyMs: 35,
      timeoutRate: 0.001,
      isHealthy: Math.abs(treatLowShare - controlLowShare) < 1e-9
    };
  }

  function evaluateTimeoutFallback(rawOpts = {}) {
    const totalRequests = Number(rawOpts.totalRequests === undefined ? 100000 : rawOpts.totalRequests);
    const fastShare = Number(rawOpts.fastShare === undefined ? 0.70 : rawOpts.fastShare);
    const controlFastCtr = Number(rawOpts.controlFastCtr === undefined ? 0.12 : rawOpts.controlFastCtr);
    const controlSlowCtr = Number(rawOpts.controlSlowCtr === undefined ? 0.06 : rawOpts.controlSlowCtr);
    const modelLift = Number(rawOpts.modelLift === undefined ? 0.006 : rawOpts.modelLift);
    const timeoutRate = Number(rawOpts.timeoutRate === undefined ? 0.30 : rawOpts.timeoutRate);
    const fallbackCtr = Number(rawOpts.fallbackCtr === undefined ? 0.02 : rawOpts.fallbackCtr);

    if (!Number.isInteger(totalRequests) || totalRequests < 1000) {
      throw new RangeError('总请求数须为不小于 1000 的整数');
    }
    if (!Number.isFinite(fastShare) || fastShare <= 0 || fastShare >= 1) {
      throw new RangeError('快路径占比须在 (0, 1) 内');
    }
    if (!Number.isFinite(timeoutRate) || timeoutRate < 0 || timeoutRate >= 0.90) {
      throw new RangeError('超时降级率须在 [0, 0.90) 内');
    }
    for (const [label, r] of [['快路径基线 CTR', controlFastCtr], ['慢路径基线 CTR', controlSlowCtr], ['降级回退 CTR', fallbackCtr]]) {
      if (!Number.isFinite(r) || r < 0 || r > 1) throw new RangeError(label + '须在 [0, 1] 内');
    }

    const fastReqs = Math.round(totalRequests * fastShare);
    const slowReqs = totalRequests - fastReqs;
    const controlFastClicks = fastReqs * controlFastCtr;
    const controlSlowClicks = slowReqs * controlSlowCtr;
    const controlIttCtr = (controlFastClicks + controlSlowClicks) / totalRequests;

    const treatFastCtr = Math.min(1, controlFastCtr + modelLift);
    const treatSlowCtr = rawOpts.assumedSlowCtr === undefined
      ? Math.min(1, controlSlowCtr + modelLift)
      : Number(rawOpts.assumedSlowCtr);
    if (!Number.isFinite(treatSlowCtr) || treatSlowCtr < 0 || treatSlowCtr > 1) {
      throw new RangeError('假设慢请求点击率须在 [0, 1] 内');
    }

    const totalTimeoutReqs = Math.round(totalRequests * timeoutRate);
    const slowTimeoutReqs = Math.min(slowReqs, totalTimeoutReqs);
    const fastTimeoutReqs = Math.max(0, totalTimeoutReqs - slowTimeoutReqs);
    const slowSuccessReqs = slowReqs - slowTimeoutReqs;
    const fastSuccessReqs = fastReqs - fastTimeoutReqs;

    const successReqs = fastSuccessReqs + slowSuccessReqs;
    const successClicks = fastSuccessReqs * treatFastCtr + slowSuccessReqs * treatSlowCtr;
    const fallbackClicks = totalTimeoutReqs * fallbackCtr;
    const treatIttClicks = successClicks + fallbackClicks;
    const treatIttCtr = treatIttClicks / totalRequests;

    const ittDeltaPp = (treatIttCtr - controlIttCtr) * 100;
    const filteredTreatCtr = successReqs > 0 ? successClicks / successReqs : 0;
    const naiveFilteredDeltaPp = (filteredTreatCtr - controlIttCtr) * 100;
    const biasVsIttPp = naiveFilteredDeltaPp - ittDeltaPp;

    const replayedClicks = fastReqs * treatFastCtr + slowReqs * treatSlowCtr;
    const replayedIttCtr = replayedClicks / totalRequests;
    const replayedModelLiftPp = (replayedIttCtr - controlIttCtr) * 100;
    const fallbackLossPp = (treatIttCtr - replayedIttCtr) * 100;
    const selectionBiasVsTrueLiftPp = naiveFilteredDeltaPp - replayedModelLiftPp;

    const srm = computeSrm({ controlCount: totalRequests, treatmentCount: totalRequests, expectedTreatmentRatio: 0.5 });

    return {
      caseId: 'timeout_fallback',
      totalRequests,
      fastReqs,
      slowReqs,
      timeoutRate,
      totalTimeoutReqs,
      successReqs,
      controlFastCtr,
      controlSlowCtr,
      controlIttCtr,
      treatFastCtr,
      treatSlowCtr,
      fallbackCtr,
      treatIttCtr,
      ittDeltaPp,
      filteredTreatCtr,
      naiveFilteredDeltaPp,
      biasVsIttPp,
      replayedIttCtr,
      replayedModelLiftPp,
      fallbackLossPp,
      selectionBiasVsTrueLiftPp,
      srm,
      p99LatencyMs: Math.round(36 + timeoutRate * 110),
      isHealthy: timeoutRate === 0
    };
  }

  function evaluateCase(caseId, faultValue, assumedSlowCtr) {
    const meta = CASES.find(c => c.id === caseId);
    if (!meta) throw new RangeError('未知事故案件：' + caseId);
    const val = faultValue === undefined ? meta.defaultFault : Number(faultValue);
    if (caseId === 'stream_gap') return evaluateStreamGap({ dropRate: val / 100 });
    if (caseId === 'feature_leakage') return evaluateFeatureLeakage({ leakageRatio: val / 100 });
    if (caseId === 'simpson_mix') return evaluateSimpsonParadox({ treatLowN: Math.round(2000 * val) });
    return evaluateTimeoutFallback({ timeoutRate: val / 100, assumedSlowCtr });
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  function fmtSignedPp(v, digits = 2) {
    if (Number(Math.abs(v).toFixed(digits)) === 0) return (0).toFixed(digits) + 'pp';
    const sign = v > 0 ? '+' : v < 0 ? '−' : '';
    return sign + Math.abs(v).toFixed(digits) + 'pp';
  }

  function getHeadlineMetrics(caseId, res) {
    if (caseId === 'stream_gap') {
      return {
        controlLabel: '对照组 24h CTR',
        controlText: (res.controlCtr * 100).toFixed(2) + '%',
        treatLabel: '实验组 24h CTR',
        treatText: (res.overallTreatCtr * 100).toFixed(2) + '%',
        deltaPp: res.deltaPp,
        sampleText: '对照组 80,000 vs 实验组 80,000 曝光'
      };
    }
    if (caseId === 'feature_leakage') {
      return {
        controlLabel: '对照组线上 CTR',
        controlText: (res.controlCtr * 100).toFixed(2) + '%',
        treatLabel: '实验组线上 CTR',
        treatText: (res.onlineCtr * 100).toFixed(2) + '%',
        deltaPp: res.deltaPp,
        sampleText: '离线 AUC ' + res.offlineAuc.toFixed(4) + ' vs 线上 AUC ' + res.onlineAuc.toFixed(4)
      };
    }
    if (caseId === 'simpson_mix') {
      return {
        controlLabel: '对照组单次转化率',
        controlText: (res.controlOverallRate * 100).toFixed(1) + '%',
        treatLabel: '实验组单次转化率',
        treatText: (res.treatOverallRate * 100).toFixed(1) + '%',
        deltaPp: res.deltaPp,
        sampleText: '随机用户 50k/50k · 触达量 ' + res.controlTotalN.toLocaleString('en-US') + ' vs ' + res.treatTotalN.toLocaleString('en-US')
      };
    }
    return {
      controlLabel: '对照组 ITT CTR',
      controlText: (res.controlIttCtr * 100).toFixed(2) + '%',
      treatLabel: '实验组 ITT CTR',
      treatText: (res.treatIttCtr * 100).toFixed(2) + '%',
      deltaPp: res.ittDeltaPp,
      sampleText: '请求 100k/100k · 实验组超时降级 ' + (res.timeoutRate * 100).toFixed(0) + '%'
    };
  }

  function renderHealthyLayerSvg(layerId, caseId, res) {
    if (layerId === 'srm') {
      const cRatio = 1 - res.srm.observedTreatmentRatio;
      const tRatio = res.srm.observedTreatmentRatio;
      const cW = Math.round(cRatio * 560);
      const tW = 560 - cW;
      const note = caseId === 'simpson_mix'
        ? '用户级随机分流完全均匀（50,000 vs 50,000），但下游发送次数不等（提示转向第 ④ 层查人群构成）'
        : '样本比例与 50% / 50% 预期高度一致，仍须核对分流记录和客户端漏报';
      return '<svg viewBox="0 0 780 220" role="img" aria-label="第 1 层 SRM 分流护栏核验图">' +
        '<rect x="0" y="0" width="780" height="220" rx="8" fill="#f8faff" stroke="#dae3ed"/>' +
        '<text x="20" y="28" font-size="14" font-weight="700" fill="#23364b">第 ① 层诊断：随机化分流与 SRM 卡方护栏</text>' +
        '<rect x="596" y="12" width="164" height="24" rx="12" fill="#eaf6f2" stroke="#8ec4bc"/>' +
        '<text x="678" y="28" text-anchor="middle" font-size="12" font-weight="700" fill="#176f60">PASS · 未发现 SRM</text>' +
        '<text x="20" y="68" font-size="12" fill="#55708d">随机化分流占比条（预期 50.0% / 50.0%）</text>' +
        '<rect x="20" y="80" width="' + cW + '" height="34" rx="5" fill="#6384c6"/>' +
        '<rect x="' + (20 + cW) + '" y="80" width="' + tW + '" height="34" rx="5" fill="#188778"/>' +
        '<text x="' + (20 + Math.round(cW / 2)) + '" y="102" text-anchor="middle" font-size="12" font-weight="700" fill="#ffffff">对照组 ' + res.srm.controlCount.toLocaleString('en-US') + ' (' + (cRatio * 100).toFixed(1) + '%)</text>' +
        '<text x="' + (20 + cW + Math.round(tW / 2)) + '" y="102" text-anchor="middle" font-size="12" font-weight="700" fill="#ffffff">实验组 ' + res.srm.treatmentCount.toLocaleString('en-US') + ' (' + (tRatio * 100).toFixed(1) + '%)</text>' +
        '<rect x="600" y="74" width="160" height="46" rx="6" fill="#ffffff" stroke="#dae3ed"/>' +
        '<text x="614" y="94" font-size="11" fill="#65788c">卡方 χ² = ' + res.srm.chi2.toFixed(3) + '</text>' +
        '<text x="614" y="112" font-size="12" font-weight="700" fill="#176f60">p = ' + res.srm.pValue.toFixed(3) + ' (&gt; 0.001)</text>' +
        '<rect x="20" y="142" width="740" height="54" rx="7" fill="#ffffff" stroke="#dae3ed"/>' +
        '<text x="34" y="166" font-size="12" font-weight="600" fill="#23364b">排查结论：当前检查未报警</text>' +
        '<text x="34" y="185" font-size="12" fill="#405a76">' + esc(note) + '</text>' +
        '</svg>';
    }

    if (layerId === 'serving') {
      const p99W = Math.min(260, Math.round((res.p99LatencyMs / 80) * 260));
      const fbW = Math.max(4, Math.round((res.timeoutRate / 0.35) * 260));
      return '<svg viewBox="0 0 780 220" role="img" aria-label="第 2 层配置生效与推理耗时监控图">' +
        '<rect x="0" y="0" width="780" height="220" rx="8" fill="#f8faff" stroke="#dae3ed"/>' +
        '<text x="20" y="28" font-size="14" font-weight="700" fill="#23364b">第 ② 层诊断：实验配置生效率与线上推理健康度</text>' +
        '<rect x="596" y="12" width="164" height="24" rx="12" fill="#eaf6f2" stroke="#8ec4bc"/>' +
        '<text x="678" y="28" text-anchor="middle" font-size="12" font-weight="700" fill="#176f60">PASS · 服务健康</text>' +
        '<text x="20" y="70" font-size="12" fill="#405a76">推理 P99 耗时（阈值 50 ms）</text>' +
        '<rect x="210" y="54" width="260" height="22" rx="4" fill="#edf2f8"/>' +
        '<rect x="210" y="54" width="' + p99W + '" height="22" rx="4" fill="#188778"/>' +
        '<line x1="372" y1="48" x2="372" y2="82" stroke="#c44536" stroke-width="1.5" stroke-dasharray="4 3"/>' +
        '<text x="484" y="70" font-size="12" font-weight="600" fill="#176f60">' + res.p99LatencyMs + ' ms（低于 50 ms 红线）</text>' +
        '<text x="20" y="114" font-size="12" fill="#405a76">超时降级回退率（阈值 1.0%）</text>' +
        '<rect x="210" y="98" width="260" height="22" rx="4" fill="#edf2f8"/>' +
        '<rect x="210" y="98" width="' + fbW + '" height="22" rx="4" fill="#3866d9"/>' +
        '<text x="484" y="114" font-size="12" font-weight="600" fill="#176f60">' + (res.timeoutRate * 100).toFixed(1) + '%（模型生效率 &gt; 99.8%）</text>' +
        '<rect x="20" y="144" width="740" height="52" rx="7" fill="#ffffff" stroke="#dae3ed"/>' +
        '<text x="34" y="167" font-size="12" font-weight="600" fill="#23364b">排查结论：当前检查未报警</text>' +
        '<text x="34" y="186" font-size="12" fill="#405a76">配置路由、模型版本命中率与推理耗时全部处于安全区，实验组下跌并非服务降级造成。</text>' +
        '</svg>';
    }

    if (layerId === 'stream_feature') {
      return '<svg viewBox="0 0 780 220" role="img" aria-label="第 3 层流式样本与特征一致性检查图">' +
        '<rect x="0" y="0" width="780" height="220" rx="8" fill="#f8faff" stroke="#dae3ed"/>' +
        '<text x="20" y="28" font-size="14" font-weight="700" fill="#23364b">第 ③ 层诊断：流式样本完整性与训练—推理特征一致性</text>' +
        '<rect x="596" y="12" width="164" height="24" rx="12" fill="#eaf6f2" stroke="#8ec4bc"/>' +
        '<text x="678" y="28" text-anchor="middle" font-size="12" font-weight="700" fill="#176f60">PASS · 数据流正常</text>' +
        '<rect x="20" y="54" width="356" height="72" rx="7" fill="#ffffff" stroke="#cde3dc"/>' +
        '<text x="36" y="78" font-size="13" font-weight="600" fill="#23364b">实时样本流正例率稳定性</text>' +
        '<text x="36" y="102" font-size="12" fill="#176f60">24 小时各窗口回流完整率 99.9%，无延迟空档</text>' +
        '<rect x="398" y="54" width="362" height="72" rx="7" fill="#ffffff" stroke="#cde3dc"/>' +
        '<text x="414" y="78" font-size="13" font-weight="600" fill="#23364b">训练—推理特征快照 PSI 检验</text>' +
        '<text x="414" y="102" font-size="12" fill="#176f60">核心特征最大 PSI = 0.02（远低于 0.20 警戒线）</text>' +
        '<rect x="20" y="144" width="740" height="52" rx="7" fill="#ffffff" stroke="#dae3ed"/>' +
        '<text x="34" y="167" font-size="12" font-weight="600" fill="#23364b">排查结论：当前检查未报警</text>' +
        '<text x="34" y="186" font-size="12" fill="#405a76">完整率和分布差异均未报警，不能据此证明特征在推理时可用。</text>' +
        '</svg>';
    }

    return '<svg viewBox="0 0 780 220" role="img" aria-label="第 4 层人群切片构成稳定性检查图">' +
      '<rect x="0" y="0" width="780" height="220" rx="8" fill="#f8faff" stroke="#dae3ed"/>' +
      '<text x="20" y="28" font-size="14" font-weight="700" fill="#23364b">第 ④ 层诊断：人群切片构成检查</text>' +
      '<rect x="596" y="12" width="164" height="24" rx="12" fill="#eaf6f2" stroke="#8ec4bc"/>' +
      '<text x="678" y="28" text-anchor="middle" font-size="12" font-weight="700" fill="#176f60">PASS · 构成一致</text>' +
      '<text x="20" y="68" font-size="12" fill="#55708d">对照组高活 / 低活流量占比（40% / 60%）</text>' +
      '<rect x="20" y="78" width="280" height="24" rx="4" fill="#3866d9"/>' +
      '<rect x="302" y="78" width="420" height="24" rx="4" fill="#9bb3e5"/>' +
      '<text x="20" y="124" font-size="12" fill="#55708d">实验组高活 / 低活流量占比（40% / 60%）</text>' +
      '<rect x="20" y="134" width="280" height="24" rx="4" fill="#188778"/>' +
      '<rect x="302" y="134" width="420" height="24" rx="4" fill="#8ec4bc"/>' +
      '<text x="20" y="192" font-size="12" fill="#405a76">排查结论：两组高低活跃占比相同。层内表现仍需分别核对，请继续检查其他层。</text>' +
      '</svg>';
  }

  function renderOverviewSvg(caseId, res) {
    const meta = CASES.find(c => c.id === caseId);
    const h = getHeadlineMetrics(caseId, res);
    const ctrlVal = caseId === 'stream_gap' ? res.controlCtr * 100
      : caseId === 'feature_leakage' ? res.controlCtr * 100
        : caseId === 'simpson_mix' ? res.controlOverallRate * 100
          : res.controlIttCtr * 100;
    const treatVal = caseId === 'stream_gap' ? res.overallTreatCtr * 100
      : caseId === 'feature_leakage' ? res.onlineCtr * 100
        : caseId === 'simpson_mix' ? res.treatOverallRate * 100
          : res.treatIttCtr * 100;
    const maxScale = Math.max(ctrlVal, treatVal, 1) * 1.25;
    const ctrlW = Math.round((ctrlVal / maxScale) * 380);
    const treatW = Math.round((treatVal / maxScale) * 380);
    const isDrop = h.deltaPp < 0;
    const treatFill = isDrop ? '#c44536' : '#188778';
    const badgeFill = isDrop ? '#fdf0ee' : '#eaf6f2';
    const badgeStroke = isDrop ? '#e4a8a0' : '#8ec4bc';
    const badgeText = isDrop ? '#9b2c2c' : '#176f60';
    const badgeLabel = isDrop ? ('核心看板红灯 ' + fmtSignedPp(h.deltaPp)) : ('当前差值 ' + fmtSignedPp(h.deltaPp));

    return '<svg viewBox="0 0 780 230" role="img" aria-label="线上实验症状看板对比图">' +
      '<rect x="0" y="0" width="780" height="230" rx="8" fill="#f8faff" stroke="#dae3ed"/>' +
      '<text x="20" y="28" font-size="14" font-weight="700" fill="#23364b">实验看板症状总览：' + esc(meta.metricName) + '</text>' +
      '<rect x="556" y="11" width="204" height="26" rx="13" fill="' + badgeFill + '" stroke="' + badgeStroke + '"/>' +
      '<text x="658" y="28" text-anchor="middle" font-size="12" font-weight="700" fill="' + badgeText + '">' + esc(badgeLabel) + '</text>' +
      '<text x="20" y="78" font-size="13" font-weight="600" fill="#23364b">' + esc(h.controlLabel) + '</text>' +
      '<rect x="190" y="60" width="' + ctrlW + '" height="26" rx="5" fill="#6483b8"/>' +
      '<text x="' + (200 + ctrlW) + '" y="78" font-size="13" font-weight="700" fill="#23364b">' + esc(h.controlText) + '</text>' +
      '<text x="20" y="128" font-size="13" font-weight="600" fill="#23364b">' + esc(h.treatLabel) + '</text>' +
      '<rect x="190" y="110" width="' + treatW + '" height="26" rx="5" fill="' + treatFill + '"/>' +
      '<text x="' + (200 + treatW) + '" y="128" font-size="13" font-weight="700" fill="' + treatFill + '">' + esc(h.treatText) + ' (' + esc(fmtSignedPp(h.deltaPp)) + ')</text>' +
      '<rect x="20" y="158" width="740" height="52" rx="7" fill="#ffffff" stroke="#dae3ed"/>' +
      '<text x="34" y="180" font-size="12" font-weight="600" fill="#23364b">侦探提示：先别急着把锅甩给模型！</text>' +
      '<text x="34" y="199" font-size="12" fill="#405a76">' + esc(meta.offlineNote) + '。请点击上方 ①–④ 调查工具逐层核验，找出导致红灯的真正环节。</text>' +
      '</svg>';
  }

  function renderStreamGapSvg(res, fixedRes, isFixed) {
    const chartBottom = 222;
    const chartTop = 76;
    const chartH = chartBottom - chartTop;
    const maxPct = 7.0;
    const yOf = pct => Number((chartBottom - (pct / maxPct) * chartH).toFixed(1));
    const ctrlY = yOf(res.controlCtr * 100);
    const centers = [160, 320, 480, 640];

    const grid = [0, 2, 4, 6].map(v => {
      const y = yOf(v);
      return '<line x1="70" y1="' + y + '" x2="736" y2="' + y + '" stroke="#e4ecf5" stroke-width="1"/>' +
        '<text x="62" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="#65788c">' + v + '%</text>';
    }).join('');

    const gapHighlight = res.dropRate > 0
      ? '<rect x="256" y="72" width="128" height="150" rx="6" fill="#fff3e6" stroke="#e2be94" stroke-dasharray="4 3"/>' +
        '<text x="320" y="88" text-anchor="middle" font-size="11" font-weight="700" fill="#9a561e">正样本丢失 ' + Math.round(res.dropRate * 100) + '%</text>'
      : '';

    const bars = res.windows.map((w, idx) => {
      const cx = centers[idx];
      const trainPct = w.trainPosRate * 100;
      const onlinePct = w.treatCtr * 100;
      const trainY = yOf(trainPct);
      const onlineY = yOf(onlinePct);
      const trainFill = (w.id === 'W2' && res.dropRate > 0) ? '#d9822b' : '#8aaae6';
      const onlineFill = onlinePct < res.controlCtr * 100 ? '#c44536' : '#188778';
      return '<rect x="' + (cx - 32) + '" y="' + trainY + '" width="28" height="' + (chartBottom - trainY).toFixed(1) + '" rx="3" fill="' + trainFill + '"/>' +
        '<text x="' + (cx - 18) + '" y="' + (trainY - 5).toFixed(1) + '" text-anchor="middle" font-size="10.5" font-weight="600" fill="#405a76">' + trainPct.toFixed(1) + '%</text>' +
        '<rect x="' + (cx + 4) + '" y="' + onlineY + '" width="28" height="' + (chartBottom - onlineY).toFixed(1) + '" rx="3" fill="' + onlineFill + '"/>' +
        '<text x="' + (cx + 18) + '" y="' + (onlineY - 5).toFixed(1) + '" text-anchor="middle" font-size="10.5" font-weight="700" fill="' + onlineFill + '">' + onlinePct.toFixed(2) + '%</text>' +
        '<text x="' + cx + '" y="240" text-anchor="middle" font-size="11.5" font-weight="600" fill="#23364b">' + esc(w.id + ' ' + w.label) + '</text>' +
        '<text x="' + cx + '" y="256" text-anchor="middle" font-size="10.5" fill="#65788c">' + esc(w.phase) + '</text>';
    }).join('');

    const badgeColor = isFixed ? '#176f60' : '#9b2c2c';
    const badgeBg = isFixed ? '#eaf6f2' : '#fdf0ee';
    const badgeBorder = isFixed ? '#8ec4bc' : '#e4a8a0';
    const badgeTxt = isFixed ? '单变量修复重放：全天 CTR 5.40% (+0.40pp)' : ('命中真因：W2 错标 ' + res.w2FalseNegatives + ' 条假负例');

    return '<svg viewBox="0 0 780 302" role="img" aria-label="案件 A 流式样本延迟截断与四时段 CTR 演变图">' +
      '<rect x="0" y="0" width="780" height="302" rx="8" fill="#f8faff" stroke="#dae3ed"/>' +
      '<text x="20" y="28" font-size="14" font-weight="700" fill="#23364b">第 ③ 层诊断：流训观测正例率 vs 线上 CTR</text>' +
      '<rect x="498" y="11" width="262" height="25" rx="12" fill="' + badgeBg + '" stroke="' + badgeBorder + '"/>' +
      '<text x="629" y="28" text-anchor="middle" font-size="11.5" font-weight="700" fill="' + badgeColor + '">' + esc(badgeTxt) + '</text>' +
      '<rect x="20" y="42" width="12" height="12" rx="2" fill="#8aaae6"/>' +
      '<text x="38" y="52" font-size="11" fill="#405a76">流训观测正例率（橙色=空档截断）</text>' +
      '<rect x="242" y="42" width="12" height="12" rx="2" fill="#188778"/>' +
      '<text x="260" y="52" font-size="11" fill="#405a76">实验组线上 CTR（红色=低于基线）</text>' +
      '<line x1="472" y1="48" x2="500" y2="48" stroke="#3866d9" stroke-width="2" stroke-dasharray="5 3"/>' +
      '<text x="508" y="52" font-size="11" fill="#3866d9">对照组基准 ' + (res.controlCtr * 100).toFixed(2) + '%</text>' +
      grid + gapHighlight +
      '<line x1="70" y1="' + ctrlY + '" x2="736" y2="' + ctrlY + '" stroke="#3866d9" stroke-width="1.8" stroke-dasharray="5 3"/>' +
      bars +
      '<line x1="70" y1="' + chartBottom + '" x2="736" y2="' + chartBottom + '" stroke="#8ea2ba" stroke-width="1.2"/>' +
      '<text x="20" y="286" font-size="12" fill="#405a76">当前 24h 总 CTR：' + (res.overallTreatCtr * 100).toFixed(2) + '%（' + esc(fmtSignedPp(res.deltaPp)) + '） · 最低校准比 pCTR/CTR = ' + res.minCalibration.toFixed(2) + ' · 修复重放目标：' + (fixedRes.overallTreatCtr * 100).toFixed(2) + '%</text>' +
      '</svg>';
  }

  function renderFeatureLeakageSvg(res, fixedRes, isFixed) {
    const baseY = 232;
    const spanH = 132;
    const aucY = v => Number((baseY - ((Math.max(0.720, Math.min(0.770, v)) - 0.720) / 0.050) * spanH).toFixed(1));
    const groups = [
      { label: '基线模型', off: res.baselineOfflineAuc, on: res.baselineOnlineAuc, cx: 88 },
      { label: isFixed ? '修复后模型' : '当前实验', off: res.offlineAuc, on: res.onlineAuc, cx: 200 },
      { label: '时点快照重放', off: fixedRes.offlineAuc, on: fixedRes.onlineAuc, cx: 312 }
    ];

    const leftBars = groups.map(g => {
      const yOff = aucY(g.off);
      const yOn = aucY(g.on);
      const onFill = g.on < res.baselineOnlineAuc ? '#c44536' : '#188778';
      return '<rect x="' + (g.cx - 35) + '" y="' + yOff + '" width="24" height="' + (baseY - yOff).toFixed(1) + '" rx="3" fill="#6384c6"/>' +
        '<text x="' + (g.cx - 23) + '" y="' + (yOff - 5).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="600" fill="#2c52a8">' + g.off.toFixed(4) + '</text>' +
        '<rect x="' + (g.cx + 7) + '" y="' + yOn + '" width="24" height="' + (baseY - yOn).toFixed(1) + '" rx="3" fill="' + onFill + '"/>' +
        '<text x="' + (g.cx + 19) + '" y="' + (yOn - 5).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="700" fill="' + onFill + '">' + g.on.toFixed(4) + '</text>' +
        '<text x="' + g.cx + '" y="250" text-anchor="middle" font-size="11" font-weight="600" fill="#23364b">' + esc(g.label) + '</text>';
    }).join('');

    const threshX = Math.round(414 + (0.20 / 0.45) * 260);
    const psiBars = res.features.map((f, idx) => {
      const y = 98 + idx * 42;
      const w = Math.max(4, Math.round((Math.min(f.psi, 0.45) / 0.45) * 260));
      const fill = f.psi >= 0.20 ? '#c44536' : '#6483b8';
      return '<text x="414" y="' + (y - 5) + '" font-size="11" font-weight="600" fill="#23364b">' + esc(f.name + '（' + f.label + '）') + '</text>' +
        '<rect x="414" y="' + y + '" width="260" height="16" rx="3" fill="#edf2f8"/>' +
        '<rect x="414" y="' + y + '" width="' + w + '" height="16" rx="3" fill="' + fill + '"/>' +
        '<text x="' + (420 + w) + '" y="' + (y + 12) + '" font-size="11" font-weight="700" fill="' + fill + '">PSI ' + f.psi.toFixed(2) + '</text>';
    }).join('');

    const badgeColor = isFixed ? '#176f60' : '#9b2c2c';
    const badgeBg = isFixed ? '#eaf6f2' : '#fdf0ee';
    const badgeBorder = isFixed ? '#8ec4bc' : '#e4a8a0';
    const badgeTxt = isFixed ? '特征时点已一致：线上 CTR 5.06% (+0.26pp)' : ('命中真因：离线—线上落差 ' + res.offlineOnlineAucGapPp.toFixed(2) + 'pp');

    return '<svg viewBox="0 0 780 302" role="img" aria-label="案件 B 训练推理特征穿越 AUC 落差与 PSI 对照图">' +
      '<rect x="0" y="0" width="780" height="302" rx="8" fill="#f8faff" stroke="#dae3ed"/>' +
      '<text x="20" y="28" font-size="14" font-weight="700" fill="#23364b">第 ③ 层诊断：离线/线上 AUC 反差与特征 PSI</text>' +
      '<rect x="498" y="11" width="262" height="25" rx="12" fill="' + badgeBg + '" stroke="' + badgeBorder + '"/>' +
      '<text x="629" y="28" text-anchor="middle" font-size="11.5" font-weight="700" fill="' + badgeColor + '">' + esc(badgeTxt) + '</text>' +
      '<rect x="16" y="48" width="366" height="218" rx="8" fill="#ffffff" stroke="#dae3ed"/>' +
      '<text x="30" y="70" font-size="12.5" font-weight="700" fill="#23364b">离线 AUC（左蓝）vs 线上实测 AUC（右绿/红）</text>' +
      '<line x1="34" y1="' + baseY + '" x2="366" y2="' + baseY + '" stroke="#8ea2ba" stroke-width="1.2"/>' +
      leftBars +
      '<rect x="398" y="48" width="366" height="218" rx="8" fill="#ffffff" stroke="#dae3ed"/>' +
      '<text x="414" y="70" font-size="12.5" font-weight="700" fill="#23364b">训练表 vs 线上快照 PSI（红虚线 = 0.20 警戒）</text>' +
      psiBars +
      '<line x1="' + threshX + '" y1="84" x2="' + threshX + '" y2="254" stroke="#c44536" stroke-width="1.5" stroke-dasharray="4 3"/>' +
      '<text x="20" y="288" font-size="12" fill="#405a76">泄漏特征权重占比：' + res.leakyFeatureWeightPct.toFixed(0) + '% · 当前线上 CTR ' + (res.onlineCtr * 100).toFixed(2) + '%（' + esc(fmtSignedPp(res.deltaPp)) + '） · 消除穿越后：' + (fixedRes.onlineCtr * 100).toFixed(2) + '%</text>' +
      '</svg>';
  }

  function renderSimpsonSvg(res, fixedRes, isFixed) {
    const baseY = 232;
    const spanH = 128;
    const yPct = p => Number((baseY - (p / 26) * spanH).toFixed(1));

    const chY = yPct(res.controlHighRate * 100);
    const thY = yPct(res.treatHighRate * 100);
    const clY = yPct(res.controlLowRate * 100);
    const tlY = yPct(res.treatLowRate * 100);

    const ctrlHighW = Math.round(res.controlHighShare * 192);
    const ctrlLowW = 192 - ctrlHighW;
    const treatHighW = Math.round(res.treatHighShare * 192);
    const treatLowW = 192 - treatHighW;

    const cAllY = yPct(res.controlOverallRate * 100);
    const tAllY = yPct(res.treatOverallRate * 100);
    const stdY = yPct(res.standardizedTreatRate * 100);
    const tAllFill = res.treatOverallRate < res.controlOverallRate ? '#c44536' : '#188778';

    const badgeColor = isFixed ? '#176f60' : '#9b2c2c';
    const badgeBg = isFixed ? '#eaf6f2' : '#fdf0ee';
    const badgeBorder = isFixed ? '#8ec4bc' : '#e4a8a0';
    const badgeTxt = res.isParadox ? '分群全涨、总盘反跌' : '当前构成下总盘未下跌';

    return '<svg viewBox="0 0 780 302" role="img" aria-label="案件 C 辛普森悖论分群转化率与人群构成对照图">' +
      '<rect x="0" y="0" width="780" height="302" rx="8" fill="#f8faff" stroke="#dae3ed"/>' +
      '<text x="20" y="28" font-size="14" font-weight="700" fill="#23364b">第 ④ 层诊断：分群全涨、构成偏移与总率反转</text>' +
      '<rect x="498" y="11" width="262" height="25" rx="12" fill="' + badgeBg + '" stroke="' + badgeBorder + '"/>' +
      '<text x="629" y="28" text-anchor="middle" font-size="11.5" font-weight="700" fill="' + badgeColor + '">' + esc(badgeTxt) + '</text>' +

      // Panel 1: Stratum rates
      '<rect x="16" y="48" width="244" height="218" rx="8" fill="#ffffff" stroke="#dae3ed"/>' +
      '<text x="30" y="70" font-size="12" font-weight="700" fill="#23364b">1. 各人群转化率（均上涨）</text>' +
      '<line x1="30" y1="' + baseY + '" x2="246" y2="' + baseY + '" stroke="#8ea2ba" stroke-width="1.2"/>' +
      '<rect x="46" y="' + chY + '" width="28" height="' + (baseY - chY).toFixed(1) + '" rx="3" fill="#6483b8"/>' +
      '<text x="60" y="' + (chY - 5).toFixed(1) + '" text-anchor="middle" font-size="10.5" fill="#405a76">20.0%</text>' +
      '<rect x="82" y="' + thY + '" width="28" height="' + (baseY - thY).toFixed(1) + '" rx="3" fill="#188778"/>' +
      '<text x="96" y="' + (thY - 5).toFixed(1) + '" text-anchor="middle" font-size="10.5" font-weight="700" fill="#176f60">22.0%</text>' +
      '<text x="78" y="250" text-anchor="middle" font-size="11" font-weight="600" fill="#23364b">高活跃 (+2.0pp)</text>' +
      '<rect x="158" y="' + clY + '" width="28" height="' + (baseY - clY).toFixed(1) + '" rx="3" fill="#6483b8"/>' +
      '<text x="172" y="' + (clY - 5).toFixed(1) + '" text-anchor="middle" font-size="10.5" fill="#405a76">5.0%</text>' +
      '<rect x="194" y="' + tlY + '" width="28" height="' + (baseY - tlY).toFixed(1) + '" rx="3" fill="#188778"/>' +
      '<text x="208" y="' + (tlY - 5).toFixed(1) + '" text-anchor="middle" font-size="10.5" font-weight="700" fill="#176f60">6.0%</text>' +
      '<text x="190" y="250" text-anchor="middle" font-size="11" font-weight="600" fill="#23364b">低活跃 (+1.0pp)</text>' +

      // Panel 2: Mix shift
      '<rect x="274" y="48" width="228" height="218" rx="8" fill="#ffffff" stroke="#dae3ed"/>' +
      '<text x="288" y="70" font-size="12" font-weight="700" fill="#23364b">2. 触达人群占比（深=高活）</text>' +
      '<text x="292" y="108" font-size="11.5" fill="#405a76">对照组：高活 ' + Math.round(res.controlHighShare * 100) + '% / 低活 ' + Math.round(res.controlLowShare * 100) + '%</text>' +
      '<rect x="292" y="116" width="' + ctrlHighW + '" height="28" rx="4" fill="#3866d9"/>' +
      '<rect x="' + (292 + ctrlHighW) + '" y="116" width="' + ctrlLowW + '" height="28" rx="4" fill="#d9a15b"/>' +
      '<text x="292" y="176" font-size="11.5" fill="#405a76">实验组：高活 ' + Math.round(res.treatHighShare * 100) + '% / 低活 ' + Math.round(res.treatLowShare * 100) + '%</text>' +
      '<rect x="292" y="184" width="' + treatHighW + '" height="28" rx="4" fill="#3866d9"/>' +
      '<rect x="' + (292 + treatHighW) + '" y="184" width="' + treatLowW + '" height="28" rx="4" fill="#d9822b"/>' +
      '<text x="292" y="240" font-size="11" fill="#65788c">低活触达量：' + res.controlLowN.toLocaleString('en-US') + ' → ' + res.treatLowN.toLocaleString('en-US') + '</text>' +

      // Panel 3: Overall vs Standardized
      '<rect x="516" y="48" width="248" height="218" rx="8" fill="#ffffff" stroke="#dae3ed"/>' +
      '<text x="530" y="70" font-size="12" font-weight="700" fill="#23364b">3. 加权总转化率 vs 同构成</text>' +
      '<line x1="530" y1="' + baseY + '" x2="750" y2="' + baseY + '" stroke="#8ea2ba" stroke-width="1.2"/>' +
      '<rect x="546" y="' + cAllY + '" width="36" height="' + (baseY - cAllY).toFixed(1) + '" rx="3" fill="#6483b8"/>' +
      '<text x="564" y="' + (cAllY - 5).toFixed(1) + '" text-anchor="middle" font-size="11" font-weight="600" fill="#405a76">' + (res.controlOverallRate * 100).toFixed(1) + '%</text>' +
      '<text x="564" y="250" text-anchor="middle" font-size="11" fill="#23364b">对照总率</text>' +
      '<rect x="622" y="' + tAllY + '" width="36" height="' + (baseY - tAllY).toFixed(1) + '" rx="3" fill="' + tAllFill + '"/>' +
      '<text x="640" y="' + (tAllY - 5).toFixed(1) + '" text-anchor="middle" font-size="11" font-weight="700" fill="' + tAllFill + '">' + (res.treatOverallRate * 100).toFixed(1) + '%</text>' +
      '<text x="640" y="250" text-anchor="middle" font-size="11" fill="#23364b">实验观测</text>' +
      '<rect x="698" y="' + stdY + '" width="36" height="' + (baseY - stdY).toFixed(1) + '" rx="3" fill="#188778"/>' +
      '<text x="716" y="' + (stdY - 5).toFixed(1) + '" text-anchor="middle" font-size="11" font-weight="700" fill="#176f60">' + (fixedRes.treatOverallRate * 100).toFixed(1) + '%</text>' +
      '<text x="716" y="250" text-anchor="middle" font-size="11" fill="#176f60">同构成重放</text>' +

      '<text x="20" y="288" font-size="12" fill="#405a76">每位分流用户平均转化次数（各 50,000 人）　对照 ' + res.controlIttUserRate.toFixed(4) + ' → 实验 ' + res.treatIttUserRate.toFixed(4) + '。转化用户率还需按人去重。</text>' +
      '</svg>';
  }

  function renderTimeoutSvg(res, fixedRes, isFixed) {
    const barMaxW = 166;
    const maxPct = 15.0;
    const barW = p => Math.max(6, Math.round((p / maxPct) * barMaxW));
    const rows = [
      { label: '对照组全分母 ITT', val: res.controlIttCtr * 100, fill: '#6483b8', note: '基准' },
      { label: '实验组全分母 ITT', val: res.treatIttCtr * 100, fill: res.ittDeltaPp < 0 ? '#c44536' : '#188778', note: fmtSignedPp(res.ittDeltaPp) },
      { label: '仅成功子集', val: res.filteredTreatCtr * 100, fill: res.timeoutRate > 0 ? '#c96a1b' : '#188778', note: fmtSignedPp(res.naiveFilteredDeltaPp) },
      { label: '假设无超时', val: fixedRes.treatIttCtr * 100, fill: '#465779', note: fmtSignedPp(fixedRes.ittDeltaPp) }
    ];

    const leftBars = rows.map((r, idx) => {
      const y = 92 + idx * 42;
      const w = barW(r.val);
      return '<text x="28" y="' + (y + 13) + '" font-size="11.5" font-weight="600" fill="#23364b">' + esc(r.label) + '</text>' +
        '<rect x="166" y="' + y + '" width="' + barMaxW + '" height="18" rx="4" fill="#edf2f8"/>' +
        '<rect x="166" y="' + y + '" width="' + w + '" height="18" rx="4" stroke="' + r.fill + '" ' +
        (idx === 3 ? 'fill="none" stroke-width="2" stroke-dasharray="5 3"' : 'fill="' + r.fill + '"') + '/>' +
        '<text x="' + (172 + w) + '" y="' + (y + 13) + '" font-size="11" font-weight="700" fill="' + r.fill + '">' + r.val.toFixed(2) + '% (' + esc(r.note) + ')</text>';
    }).join('');

    const badgeColor = isFixed ? '#176f60' : '#9b2c2c';
    const badgeBg = isFixed ? '#eaf6f2' : '#fdf0ee';
    const badgeBorder = isFixed ? '#8ec4bc' : '#e4a8a0';
    const badgeTxt = '慢请求成功 CTR 假设 ' + (fixedRes.treatSlowCtr * 100).toFixed(2) + '%';

    return '<svg viewBox="0 0 780 302" role="img" aria-label="案件 D 超时降级全分母 ITT 与错剔分母偏差对比图">' +
      '<rect x="0" y="0" width="780" height="302" rx="8" fill="#f8faff" stroke="#dae3ed"/>' +
      '<text x="20" y="28" font-size="14" font-weight="700" fill="#23364b">第 ② 层诊断：ITT 全分母 vs 错剔超时对比</text>' +
      '<rect x="498" y="11" width="262" height="25" rx="12" fill="' + badgeBg + '" stroke="' + badgeBorder + '"/>' +
      '<text x="629" y="28" text-anchor="middle" font-size="11.5" font-weight="700" fill="' + badgeColor + '">' + esc(badgeTxt) + '</text>' +

      '<rect x="16" y="48" width="446" height="218" rx="8" fill="#ffffff" stroke="#dae3ed"/>' +
      '<text x="28" y="72" font-size="12.5" font-weight="700" fill="#23364b">实线为原记录，虚线为无超时估计</text>' +
      leftBars +

      '<rect x="476" y="48" width="288" height="218" rx="8" fill="#ffffff" stroke="#dae3ed"/>' +
      '<text x="490" y="72" font-size="12.5" font-weight="700" fill="#23364b">原记录与假设之差（百分点）</text>' +
      '<text x="490" y="106" font-size="12" fill="#405a76">1. 假设无超时相对对照：</text>' +
      '<text x="748" y="106" text-anchor="end" font-size="13" font-weight="700" fill="#465779">' + esc(fmtSignedPp(res.replayedModelLiftPp)) + '</text>' +
      '<text x="490" y="136" font-size="12" fill="#405a76">2. 原记录减去无超时估计：</text>' +
      '<text x="748" y="136" text-anchor="end" font-size="13" font-weight="700" fill="#465779">' + esc(fmtSignedPp(res.fallbackLossPp)) + '</text>' +
      '<line x1="490" y1="150" x2="748" y2="150" stroke="#dae3ed" stroke-width="1.2"/>' +
      '<text x="490" y="174" font-size="12" font-weight="700" fill="#23364b">3. 全分母 ITT 净观测：</text>' +
      '<text x="748" y="174" text-anchor="end" font-size="13" font-weight="700" fill="' + (res.ittDeltaPp < 0 ? '#c44536' : '#176f60') + '">' + esc(fmtSignedPp(res.ittDeltaPp)) + '</text>' +
      '<rect x="490" y="194" width="258" height="56" rx="6" fill="#fff5e9" stroke="#e2be94"/>' +
      '<text x="502" y="216" font-size="11.5" font-weight="700" fill="#8a5522">错剔超时相对 ITT 高估：' + esc(fmtSignedPp(res.biasVsIttPp)) + '</text>' +
      '<text x="502" y="236" font-size="11" fill="#8a5522">少算了 ' + res.totalTimeoutReqs.toLocaleString('en-US') + ' 条降级请求</text>' +

      '<text x="20" y="288" font-size="12" fill="#405a76">实验组 P99 耗时：' + res.p99LatencyMs + ' ms（熔断红线 40 ms） · 失败回退请求：' + res.totalTimeoutReqs.toLocaleString('en-US') + ' / ' + res.totalRequests.toLocaleString('en-US') + '</text>' +
      '</svg>';
  }

  function renderCaseSvg(caseId, activeLayer, res, fixedRes, isFixed) {
    const meta = CASES.find(c => c.id === caseId);
    if (!meta) throw new RangeError('未知事故案件：' + caseId);
    if (activeLayer === 'overview') return renderOverviewSvg(caseId, res);
    if (activeLayer !== meta.rootLayer && activeLayer !== 'root_fix') {
      return renderHealthyLayerSvg(activeLayer, caseId, res);
    }
    if (caseId === 'stream_gap') return renderStreamGapSvg(res, fixedRes, isFixed);
    if (caseId === 'feature_leakage') return renderFeatureLeakageSvg(res, fixedRes, isFixed);
    if (caseId === 'simpson_mix') return renderSimpsonSvg(res, fixedRes, isFixed);
    return renderTimeoutSvg(res, fixedRes, isFixed);
  }

  function buildEvidenceTableHtml(caseId, activeLayer, res, fixedRes) {
    const meta = CASES.find(c => c.id === caseId);
    if (activeLayer === 'overview') {
      return '<p class="small muted">请先在上方左侧选择你的“首要怀疑方向”，再点击上方右侧 4 个排障工具按钮，逐层解锁该层的合成监控数据表与诊断图。</p>';
    }
    if (activeLayer === 'srm') {
      return '<div class="table-scroll" tabindex="0"><table><thead><tr><th>随机化分组</th><th>样本量</th><th>实际占比</th><th>预期占比</th><th>卡方 χ² / p 值</th><th>护栏结论</th></tr></thead><tbody>' +
        '<tr><td>对照组（Control）</td><td>' + res.srm.controlCount.toLocaleString('en-US') + '</td><td>' + ((1 - res.srm.observedTreatmentRatio) * 100).toFixed(2) + '%</td><td>50.00%</td><td rowspan="2">χ² = ' + res.srm.chi2.toFixed(3) + '<br>p = ' + res.srm.pValue.toFixed(3) + '</td><td rowspan="2"><strong>PASS</strong>（未检测到比例失衡，仍可能等比例漏报）</td></tr>' +
        '<tr><td>实验组（Treatment）</td><td>' + res.srm.treatmentCount.toLocaleString('en-US') + '</td><td>' + (res.srm.observedTreatmentRatio * 100).toFixed(2) + '%</td><td>50.00%</td></tr>' +
        '</tbody></table></div>';
    }
    if (activeLayer === 'serving' && meta.rootLayer !== 'serving') {
      return '<div class="table-scroll" tabindex="0"><table><thead><tr><th>检查项</th><th>对照组</th><th>实验组</th><th>护栏阈值</th><th>状态</th></tr></thead><tbody>' +
        '<tr><td>配置生效命中率</td><td>100.0%</td><td>100.0%</td><td>≥ 99.5%</td><td>PASS</td></tr>' +
        '<tr><td>推理 P99 延迟</td><td>34 ms</td><td>' + res.p99LatencyMs + ' ms</td><td>≤ 50 ms</td><td>PASS</td></tr>' +
        '<tr><td>超时降级回退率</td><td>0.1%</td><td>' + (res.timeoutRate * 100).toFixed(1) + '%</td><td>≤ 1.0%</td><td>PASS</td></tr>' +
        '</tbody></table></div>';
    }
    if (activeLayer === 'stream_feature' && meta.rootLayer !== 'stream_feature') {
      return '<div class="table-scroll" tabindex="0"><table><thead><tr><th>检查项</th><th>当前监测值</th><th>护栏阈值</th><th>状态</th></tr></thead><tbody>' +
        '<tr><td>流式正样本回流完整率</td><td>99.9%</td><td>≥ 98.0%</td><td>PASS</td></tr>' +
        '<tr><td>模型校准比 pCTR / CTR</td><td>1.01</td><td>[0.92, 1.08]</td><td>PASS</td></tr>' +
        '<tr><td>训练—推理特征最大 PSI</td><td>0.02</td><td>&lt; 0.20</td><td>PASS</td></tr>' +
        '</tbody></table></div>';
    }
    if (activeLayer === 'cohort' && meta.rootLayer !== 'cohort') {
      return '<div class="table-scroll" tabindex="0"><table><thead><tr><th>用户切片</th><th>对照组占比</th><th>实验组占比</th><th>切片内变化方向</th><th>结论</th></tr></thead><tbody>' +
        '<tr><td>高活跃用户</td><td>40.0%</td><td>40.0%</td><td>待核对</td><td>无构成偏移</td></tr>' +
        '<tr><td>低活跃用户</td><td>60.0%</td><td>60.0%</td><td>待核对</td><td>无构成偏移</td></tr>' +
        '</tbody></table></div>';
    }

    if (caseId === 'stream_gap') {
      const rows = res.windows.map(w => {
        const cls = w.id === 'W2' && res.dropRate > 0 ? ' class="oed-alert-row"' : (w.id === 'W3' && res.dropRate > 0 ? ' class="oed-alert-row"' : '');
        return '<tr' + cls + '><td><strong>' + w.id + '</strong> ' + w.label + '</td><td>' + esc(w.phase) + '</td><td>' + w.actualClicks + ' / ' + w.imps + ' (' + (w.treatCtr * 100).toFixed(2) + '%)</td><td>' + w.loggedPos + ' (' + (w.trainPosRate * 100).toFixed(2) + '%)</td><td>' + w.falseNegatives + '</td><td>' + w.calibration.toFixed(2) + '</td></tr>';
      }).join('');
      return '<div class="table-scroll" tabindex="0"><table><thead><tr><th>6 小时时段</th><th>流训阶段</th><th>实验组真实点击 (CTR)</th><th>流训入库正例 (观测正例率)</th><th>错标假负例数</th><th>校准比 pCTR/CTR</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    }
    if (caseId === 'feature_leakage') {
      const rows = res.features.map(f => {
        const cls = f.leaky || f.psi >= 0.20 ? ' class="oed-alert-row"' : '';
        return '<tr' + cls + '><td><code>' + esc(f.name) + '</code></td><td>' + esc(f.label) + '</td><td>' + f.offlineMean + '</td><td>' + f.onlineMean + '</td><td>' + f.psi.toFixed(2) + '</td><td>' + (f.psi >= 0.20 ? '分布报警' : '未达警戒线') + '</td><td>' + (f.leaky ? '<strong>含未来信息</strong>' : '未注入穿越') + '</td></tr>';
      }).join('');
      return '<div class="table-scroll" tabindex="0"><table><thead><tr><th>特征名</th><th>业务含义</th><th>离线训练表均值</th><th>线上 t₀ 快照均值</th><th>PSI</th><th>分布偏移</th><th>时间证据（模拟标记）</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    }
    if (caseId === 'simpson_mix') {
      return '<div class="table-scroll" tabindex="0"><table><thead><tr><th>活跃度切片</th><th>对照组触达 (占比)</th><th>对照组转化率</th><th>实验组触达 (占比)</th><th>实验组转化率</th><th>切片内变化</th></tr></thead><tbody>' +
        '<tr><td>高活跃用户</td><td>' + res.controlHighN.toLocaleString('en-US') + ' (' + (res.controlHighShare * 100).toFixed(0) + '%)</td><td>' + (res.controlHighRate * 100).toFixed(1) + '%</td><td>' + res.treatHighN.toLocaleString('en-US') + ' (' + (res.treatHighShare * 100).toFixed(0) + '%)</td><td>' + (res.treatHighRate * 100).toFixed(1) + '%</td><td><strong>' + esc(fmtSignedPp(res.highDeltaPp, 1)) + '（上涨）</strong></td></tr>' +
        '<tr' + (res.isParadox ? ' class="oed-alert-row"' : '') + '><td>低活跃用户</td><td>' + res.controlLowN.toLocaleString('en-US') + ' (' + (res.controlLowShare * 100).toFixed(0) + '%)</td><td>' + (res.controlLowRate * 100).toFixed(1) + '%</td><td>' + res.treatLowN.toLocaleString('en-US') + ' (' + (res.treatLowShare * 100).toFixed(0) + '%)</td><td>' + (res.treatLowRate * 100).toFixed(1) + '%</td><td><strong>' + esc(fmtSignedPp(res.lowDeltaPp, 1)) + '（上涨）</strong></td></tr>' +
        '<tr><td><strong>加权合计（单次触达）</strong></td><td>' + res.controlTotalN.toLocaleString('en-US') + ' (100%)</td><td>' + (res.controlOverallRate * 100).toFixed(1) + '%</td><td>' + res.treatTotalN.toLocaleString('en-US') + ' (100%)</td><td><strong>' + (res.treatOverallRate * 100).toFixed(1) + '%</strong></td><td><strong>' + esc(fmtSignedPp(res.deltaPp, 1)) + '</strong></td></tr>' +
        '<tr><td><strong>同构成重放（80%/20%）</strong></td><td>10,000</td><td>17.0%</td><td>10,000</td><td><strong>' + (fixedRes.treatOverallRate * 100).toFixed(1) + '%</strong></td><td><strong>' + esc(fmtSignedPp(fixedRes.deltaPp, 1)) + '（仅调整权重）</strong></td></tr>' +
        '</tbody></table></div>';
    }
    return '<div class="table-scroll" tabindex="0"><table><thead><tr><th>统计方式</th><th>纳入请求数</th><th>对照组 CTR</th><th>实验组 CTR</th><th>绝对差（百分点）</th><th>评价</th></tr></thead><tbody>' +
      '<tr' + (res.timeoutRate > 0 ? ' class="oed-alert-row"' : '') + '><td><strong>原记录全量 ITT</strong></td><td>' + res.totalRequests.toLocaleString('en-US') + '</td><td>' + (res.controlIttCtr * 100).toFixed(2) + '%</td><td>' + (res.treatIttCtr * 100).toFixed(2) + '%</td><td><strong>' + esc(fmtSignedPp(res.ittDeltaPp)) + '</strong></td><td>含 ' + Math.round(res.timeoutRate * 100) + '% 超时降级损耗</td></tr>' +
      '<tr' + (res.timeoutRate > 0 ? ' class="oed-alert-row"' : '') + '><td>错误剔除超时请求（仅算成功子集）</td><td>' + res.successReqs.toLocaleString('en-US') + '</td><td>' + (res.controlIttCtr * 100).toFixed(2) + '%</td><td>' + (res.filteredTreatCtr * 100).toFixed(2) + '%</td><td><strong>' + esc(fmtSignedPp(res.naiveFilteredDeltaPp)) + '</strong></td><td>相对 ITT 虚高 ' + esc(fmtSignedPp(res.biasVsIttPp)) + '（禁止用于决策）</td></tr>' +
      '<tr><td>假设无超时</td><td>' + res.totalRequests.toLocaleString('en-US') + '</td><td>' + (fixedRes.controlIttCtr * 100).toFixed(2) + '%</td><td>' + (fixedRes.treatIttCtr * 100).toFixed(2) + '%</td><td><strong>' + esc(fmtSignedPp(fixedRes.ittDeltaPp)) + '</strong></td><td>假设快慢占比与快路径表现固定</td></tr>' +
      '</tbody></table></div>';
  }

  function reportingLoss(mode) {
    const counts = {clean:[1000,200,1000,200], equal:[900,200,900,100], unequal:[1000,200,800,200]};
    const [controlCount,c,treatmentCount,t] = counts[mode];
    const srm = computeSrm({controlCount,treatmentCount});
    return {srm, c, t, delta: t/treatmentCount-c/controlCount};
  }

  const API = {
    reportingLoss,
    MODEL_ID,
    LAYERS,
    CASES,
    SOP_STEPS,
    erfc,
    computeSrm,
    evaluateStreamGap,
    evaluateFeatureLeakage,
    evaluateSimpsonParadox,
    evaluateTimeoutFallback,
    evaluateCase,
    renderCaseSvg,
    getHeadlineMetrics,
    buildEvidenceTableHtml
  };

  root.OnlineExperimentDiagnosticsLab = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;

  if (typeof document === 'undefined' || !document.getElementById('oedDetectiveLab')) return;
  const lossSelector = document.getElementById('oedLoss');
  function showLoss() {
    const {srm,c,t,delta} = reportingLoss(lossSelector.value || 'clean');
    document.getElementById('oedLossResult').textContent =
      '回收后对照 ' + c + '/' + srm.controlCount + '，实验 ' + t + '/' + srm.treatmentCount
      + '，点击率差 ' + fmtSignedPp(100*delta) + '，完整数据差为 0。χ² = ' + srm.chi2.toFixed(2)
      + (srm.status==='fail' ? '，SRM 报警，暂停判断。' : '，SRM 未报警。比例正常不能证明回传完整。');
  }
  lossSelector.addEventListener('change',showLoss);
  document.getElementById('oedLossReset').addEventListener('click',()=>{lossSelector.value='clean';showLoss();});
  showLoss();

  const $ = id => document.getElementById(id);

  let currentCaseId = 'stream_gap';
  let activeLayer = 'overview';
  let inspectedLayers = new Set();
  let faultValue = CASES[0].defaultFault;
  let playCursor = 0;
  let player = null;

  function currentMeta() {
    return CASES.find(c => c.id === currentCaseId);
  }

  function syncSliderMeta() {
    const meta = currentMeta();
    const slider = $('oedFaultSlider');
    if (!slider) return;
    slider.min = String(meta.sliderMin);
    slider.max = String(meta.sliderMax);
    slider.step = String(meta.sliderStep);
    slider.value = String(faultValue);
    $('oedSliderLabel').textContent = meta.sliderLabel;
    $('oedSliderVal').textContent = String(faultValue) + meta.sliderUnit;
  }

  function renderWorkbench(pulse) {
    const meta = currentMeta();
    const isTimeout = currentCaseId === 'timeout_fallback';
    const slowCtr = Number($('oedSlowCtr').value) / 100;
    const res = evaluateCase(currentCaseId, faultValue, slowCtr);
    const fixedRes = evaluateCase(currentCaseId, meta.fixedFault, slowCtr);
    const defaultRes = evaluateCase(currentCaseId, meta.defaultFault, slowCtr);
    const isFixed = Number(faultValue) === meta.fixedFault;
    const h = getHeadlineMetrics(currentCaseId, res);
    const hDef = getHeadlineMetrics(currentCaseId, defaultRes);
    const hFix = getHeadlineMetrics(currentCaseId, fixedRes);

    $('oedSlowPanel').hidden = !isTimeout;
    if (isTimeout) {
      $('oedSlowVal').textContent = (slowCtr * 100).toFixed(2) + '%';
      $('oedEstimate').textContent = `无超时估计 70% × 12.60% + 30% × ${(slowCtr * 100).toFixed(2)}% = ${hFix.treatText}，相对对照 ${fmtSignedPp(hFix.deltaPp)}。原记录 9.42% 减去估计为 ${fmtSignedPp(hDef.deltaPp - hFix.deltaPp)}。${meta.fixActionDesc}`;
    }

    // 1. Case selector buttons
    const tabs = $('oedCaseTabs');
    if (tabs) {
      tabs.replaceChildren();
      CASES.forEach(c => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn oed-case-btn' + (c.id === currentCaseId ? ' active' : '');
        btn.textContent = c.shortLabel;
        btn.setAttribute('aria-pressed', String(c.id === currentCaseId));
        btn.addEventListener('click', () => {
          currentCaseId = c.id;
          activeLayer = 'overview';
          inspectedLayers = new Set();
          faultValue = c.defaultFault;
          playCursor = 0;
          syncSliderMeta();
          renderWorkbench(true);
          if (player) player.sync();
        });
        tabs.append(btn);
      });
    }

    // 2. SOP stage pills
    const strip = $('oedStageStrip');
    if (strip) {
      strip.replaceChildren();
      SOP_STEPS.forEach((step, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isCurrent = playCursor > 0 ? idx === playCursor - 1 : (idx === 0 && activeLayer === 'overview');
        const isDone = playCursor > 0 && idx < playCursor - 1;
        btn.className = 'anim-stage-pill' + (isCurrent ? ' active' : isDone ? ' done' : '');
        btn.textContent = step.label;
        btn.setAttribute('aria-pressed', String(isCurrent));
        btn.addEventListener('click', () => {
          playCursor = idx + 1;
          applySopStep(step);
          renderWorkbench(true);
          if (player) player.sync();
        });
        strip.append(btn);
      });
    }

    // 3. Symptom card
    $('oedCaseTitle').textContent = meta.title;
    $('oedCaseScene').textContent = meta.scene;
    $('oedMetricCtrlLabel').textContent = h.controlLabel;
    $('oedMetricCtrlVal').textContent = h.controlText;
    $('oedMetricTreatLabel').textContent = (isTimeout && faultValue !== meta.defaultFault ? '模拟 · ' : '') + h.treatLabel;
    $('oedMetricTreatVal').textContent = h.treatText + ' (' + fmtSignedPp(h.deltaPp) + ')';
    $('oedMetricOfflineVal').textContent = meta.offlineNote;
    $('oedMetricSampleVal').textContent = h.sampleText;

    // 4. Investigation tool buttons
    const toolWrap = $('oedToolButtons');
    if (toolWrap) {
      toolWrap.replaceChildren();
      LAYERS.forEach(layer => {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isActive = activeLayer === layer.id || (activeLayer === 'root_fix' && layer.id === meta.rootLayer);
        const isInspected = inspectedLayers.has(layer.id);
        const isRoot = layer.id === meta.rootLayer;
        let stateTag = '未排查';
        if (isInspected) stateTag = isRoot ? '命中真因' : '未报警';
        btn.className = 'btn oed-tool-btn' + (isActive ? ' active' : '') + (isInspected ? (isRoot ? ' is-root' : ' is-pass') : '');
        btn.textContent = layer.stepLabel + ' · ' + stateTag;
        btn.setAttribute('aria-pressed', String(isActive));
        btn.addEventListener('click', () => {
          activeLayer = layer.id;
          inspectedLayers.add(layer.id);
          renderWorkbench(true);
          if (player) player.sync();
        });
        toolWrap.append(btn);
      });
    }

    // 5. Hypothesis feedback & layer verdict
    const hypEl = $('oedHypothesis');
    const hyp = hypEl ? hypEl.value : '';
    const verdictEl = $('oedVerdict');
    const foundRoot = inspectedLayers.has(meta.rootLayer);
    if (activeLayer === 'overview') {
      verdictEl.dataset.state = 'pending';
      verdictEl.textContent = '当前处于【症状看板】阶段：先选一个首要怀疑方向，再逐个点击排查工具层，验证你的假设。';
    } else if (activeLayer === meta.rootLayer || activeLayer === 'root_fix') {
      verdictEl.dataset.state = isFixed ? (isTimeout ? 'pending' : 'pass') : 'fail';
      const hypNote = !hyp ? '' : (hyp === meta.rootLayer ? '你的初始猜想命中真因！' : '初始猜想与实测不同，证据纠正了直觉：');
      verdictEl.textContent = isFixed
        ? `按本例设定，${meta.fixTitle}后估计为 ${hFix.treatText}（${fmtSignedPp(hFix.deltaPp)}）。${meta.fixActionDesc}`
        : '【本例锁定根因】' + hypNote + meta.fixActionDesc;
    } else {
      const layerObj = LAYERS.find(l => l.id === activeLayer);
      verdictEl.dataset.state = 'pass';
      verdictEl.textContent = '【' + (layerObj ? layerObj.shortTitle : '') + '：正常 PASS】当前检查未报警，仍需核对日志完整性；继续排查剩余层定位根因。';
    }

    // 6. Evidence table & dynamic SVG
    const svgLayer = activeLayer === 'root_fix' ? meta.rootLayer : activeLayer;
    // Keep the original request log visible while the controls simulate alternatives.
    const evidence = isTimeout && svgLayer === 'serving' ? defaultRes : res;
    const caption = currentCaseId === 'stream_gap' || currentCaseId === 'feature_leakage'
      ? '<p class="small">曲线与指标由本例公式设定。这里模拟故障强度变化，实际修复效果需另做实验。</p>' : '';
    $('oedEvidenceTable').innerHTML = caption + buildEvidenceTableHtml(currentCaseId, svgLayer, evidence, fixedRes);
    $('oedDiagSvg').innerHTML = renderCaseSvg(currentCaseId, svgLayer, evidence, fixedRes, isFixed);

    // 7. Fix replay controls & before/after summary
    syncSliderMeta();
    const fixBtn = $('oedToggleFix');
    if (fixBtn) {
      fixBtn.textContent = isFixed ? '↺ 还原事故现场（恢复默认故障）' : '▶ 执行单变量修复重放（' + meta.fixTitle + '）';
    }
    $('oedFixBefore').textContent = hDef.treatText + ' (' + fmtSignedPp(hDef.deltaPp) + ')';
    $('oedFixCurrent').textContent = h.treatText + ' (' + fmtSignedPp(h.deltaPp) + ')';
    $('oedFixAfter').textContent = hFix.treatText + ' (' + fmtSignedPp(hFix.deltaPp) + ')';
    $('oedFixSummary').textContent = foundRoot || isFixed
      ? '修复原理：' + meta.fixActionDesc
      : '提示：建议先用排查工具锁定故障层，再执行单变量修复重放，走通“看证据 → 验假设 → 做修复”的完整排查流程。';

    if (pulse) {
      const panel = $('oedEvidenceCard');
      if (panel && panel.classList) {
        panel.classList.remove('anim-pulse');
        void panel.offsetWidth;
        panel.classList.add('anim-pulse');
      }
    }
  }

  function applySopStep(step) {
    const meta = currentMeta();
    if (step.layer === 'overview') {
      activeLayer = 'overview';
      faultValue = meta.defaultFault;
      inspectedLayers = new Set();
    } else if (step.layer === 'root_fix') {
      LAYERS.forEach(l => inspectedLayers.add(l.id));
      activeLayer = 'root_fix';
      faultValue = meta.fixedFault;
    } else {
      activeLayer = step.layer;
      inspectedLayers.add(step.layer);
      faultValue = meta.defaultFault;
    }
  }

  function changeAssumption() {
    if (player) player.stop();
    activeLayer = 'serving';
    inspectedLayers.add(activeLayer);
    renderWorkbench(false);
  }
  $('oedSlowCtr').addEventListener('input', changeAssumption);
  $('oedTie').addEventListener('click', () => {
    $('oedSlowCtr').value = '4.6';
    changeAssumption();
  });
  $('oedDefaultSlow').addEventListener('click', () => {
    $('oedSlowCtr').value = '6.6';
    changeAssumption();
  });

  const slider = $('oedFaultSlider');
  if (slider) {
    const onSlide = () => {
      const meta = currentMeta();
      faultValue = Number(slider.value);
      activeLayer = meta.rootLayer;
      inspectedLayers.add(meta.rootLayer);
      renderWorkbench(false);
    };
    slider.addEventListener('input', onSlide);
    slider.addEventListener('change', onSlide);
  }

  const fixBtn = $('oedToggleFix');
  if (fixBtn) {
    fixBtn.addEventListener('click', () => {
      const meta = currentMeta();
      const currentlyFixed = Number(faultValue) === meta.fixedFault;
      faultValue = currentlyFixed ? meta.defaultFault : meta.fixedFault;
      activeLayer = meta.rootLayer;
      inspectedLayers.add(meta.rootLayer);
      renderWorkbench(true);
      if (player) player.sync();
    });
  }

  const hypEl = $('oedHypothesis');
  if (hypEl) {
    hypEl.addEventListener('change', () => renderWorkbench(false));
  }

  syncSliderMeta();
  renderWorkbench(false);

  if (root.Lesson && typeof root.Lesson.attachPlayer === 'function') {
    player = root.Lesson.attachPlayer({
      mount: $('oedPlayerMount'),
      label: '线上事故排障 SOP 自动演示控制',
      intervalMs: 1300,
      total: () => SOP_STEPS.length,
      current: () => playCursor,
      reset: () => {
        const meta = currentMeta();
        playCursor = 0;
        activeLayer = 'overview';
        faultValue = meta.defaultFault;
        inspectedLayers = new Set();
      },
      step: () => {
        if (playCursor >= SOP_STEPS.length) return false;
        const step = SOP_STEPS[playCursor];
        playCursor += 1;
        applySopStep(step);
        renderWorkbench(true);
        return playCursor < SOP_STEPS.length;
      },
      describe: (idx, max) => {
        const shown = Math.min(Math.max(idx, 1), max);
        const step = SOP_STEPS[shown - 1];
        return '排障 SOP ' + shown + ' / ' + max + ' · ' + step.label + '（' + currentMeta().shortLabel + '）';
      },
      stopOnContainer: $('oedDetectiveLab')
    });
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
