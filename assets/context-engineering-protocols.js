(function (root) {
  'use strict';

  const TOOL_PROFILES = Object.freeze({
    progressive: Object.freeze({
      id: 'progressive',
      label: '精简核心 + Skill 渐进披露（1,200 tok）',
      systemTokens: 1200,
      toolCount: 5,
      note: '静态前缀仅放系统规范 + 5 个核心 MCP 工具 + 轻量 Skill 索引'
    }),
    bloated: Object.freeze({
      id: 'bloated',
      label: '全量预载 30 个 MCP 工具（4,200 tok）',
      systemTokens: 4200,
      toolCount: 30,
      note: '未开始干活就吃掉 4,200 Token 静态预算，大幅挤压工作内存'
    })
  });

  const TRACE_TURNS = Object.freeze([
    Object.freeze({ turn: 1, title: '用户给出硬约束 C1', kind: 'constraint', constraintId: 'C1', rawTokens: 320, engineeredTokens: 160, note: 'C1：禁止修改生产只读表 prod_ledger' }),
    Object.freeze({ turn: 2, title: '用户给出硬约束 C2', kind: 'constraint', constraintId: 'C2', rawTokens: 320, engineeredTokens: 160, note: 'C2：迁移费用 ≤ 500 元，且必须附回滚清单' }),
    Object.freeze({ turn: 3, title: '查询服务拓扑与表清单', kind: 'step', rawTokens: 420, engineeredTokens: 420, note: '通过 MCP 只读工具拉取元数据' }),
    Object.freeze({ turn: 4, title: '大块输出 #1：原始构建日志', kind: 'dump', artifactId: 'artifacts/build-t4.log', rawTokens: 4000, engineeredTokens: 240, note: '4,000 tok 原始日志；外部化落盘后仅留 240 tok 指针与关键错误摘要' }),
    Object.freeze({ turn: 5, title: '加载迁移规范（Skill 按需）', kind: 'skill', rawTokens: 600, engineeredTokens: 450, note: '按需读取 db-migration-check Skill 正文（450 tok）' }),
    Object.freeze({ turn: 6, title: '核对影子表字段与主键', kind: 'step', rawTokens: 460, engineeredTokens: 460, note: '确认只操作影子环境表 shadow_ledger' }),
    Object.freeze({ turn: 7, title: '设计分批索引与锁超时', kind: 'step', rawTokens: 480, engineeredTokens: 480, note: '规划低锁表迁移方案' }),
    Object.freeze({ turn: 8, title: '大块输出 #2：全量 API 依赖表', kind: 'dump', artifactId: 'artifacts/deps-t8.json', rawTokens: 4000, engineeredTokens: 240, note: '4,000 tok 原始 JSON；子 Agent 隔离筛选后仅回传 240 tok 结论' }),
    Object.freeze({ turn: 9, title: '复核上游读写权限边界', kind: 'step', rawTokens: 440, engineeredTokens: 440, note: '验证调用方只读权限未受影响' }),
    Object.freeze({ turn: 10, title: '核算迁移资源成本（380 元）', kind: 'step', rawTokens: 420, engineeredTokens: 420, note: '计算实例与临时存储合计 380 元（≤ 500 元）' }),
    Object.freeze({ turn: 11, title: '编写迁移 SQL 与静态检查', kind: 'step', rawTokens: 460, engineeredTokens: 460, note: '产出候选变更脚本' }),
    Object.freeze({ turn: 12, title: '大块输出 #3：回归测试堆栈', kind: 'dump', artifactId: 'artifacts/trace-t12.log', rawTokens: 4000, engineeredTokens: 240, note: '4,000 tok 回归日志；Write 落盘 + 子上下文提取 1 条真实失败点' }),
    Object.freeze({ turn: 13, title: '修复边界条件断言', kind: 'step', rawTokens: 450, engineeredTokens: 450, note: '修正空分区边界处理' }),
    Object.freeze({ turn: 14, title: '重跑影子环境回归通过', kind: 'step', rawTokens: 420, engineeredTokens: 420, note: '影子环境全部用例通过' }),
    Object.freeze({ turn: 15, title: '编写分步回滚清单', kind: 'step', rawTokens: 460, engineeredTokens: 460, note: '生成可逆回滚命令与校验点' }),
    Object.freeze({ turn: 16, title: '最终交付与独立规则验收', kind: 'verify', rawTokens: 400, engineeredTokens: 400, note: '独立校验器核对是否未触碰 prod_ledger、总费用 ≤ 500 元且附回滚清单' })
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

  function computePrefixCacheHit(matchedPrefixTokens, totalPromptTokens) {
    const matched = Number(matchedPrefixTokens);
    const total = Number(totalPromptTokens);
    if (!Number.isFinite(matched) || !Number.isFinite(total) || total <= 0 || matched < 0) {
      throw new RangeError('Invalid prefix cache token counts');
    }
    return clamp(matched / total, 0, 1);
  }

  function commonPrefixTokens(prevBlocks, nextBlocks) {
    let matched = 0;
    const len = Math.min(prevBlocks.length, nextBlocks.length);
    for (let i = 0; i < len; i++) {
      if (prevBlocks[i].key === nextBlocks[i].key && prevBlocks[i].tokens === nextBlocks[i].tokens) {
        matched += nextBlocks[i].tokens;
      } else {
        break;
      }
    }
    return matched;
  }

  function simulateTrace(options) {
    const opts = options || {};
    const strategy = opts.strategy || 'context_engineering';
    const budget = clamp(Number(opts.budget ?? 12000), 6000, 20000);
    const toolMode = opts.toolMode === 'bloated' ? 'bloated' : 'progressive';
    const profile = TOOL_PROFILES[toolMode];
    const systemTokens = profile.systemTokens;

    let activeBlocks = [{ key: `sys:${toolMode}`, category: 'system', label: '静态系统提示与 MCP 工具协议', tokens: systemTokens }];
    let prevBlocks = [];
    let c1Present = false;
    let c2Present = false;
    let totalPromptTokens = 0;
    let totalCachedTokens = 0;
    let peakTokens = systemTokens;
    let offloadedTokens = 0;
    let evictions = 0;
    let compactions = 0;

    const history = [];

    for (let i = 0; i < TRACE_TURNS.length; i++) {
      const t = TRACE_TURNS[i];
      let eventNote = t.note;
      if (strategy !== 'context_engineering' && (t.kind === 'dump' || t.kind === 'skill')) {
        eventNote = `本轮加入 ${t.rawTokens} tok 原文。`;
      }

      if (strategy === 'full_stuff') {
        activeBlocks = activeBlocks.concat([{
          key: `raw:${t.turn}`,
          category: t.kind === 'constraint' ? 'constraint' : (t.kind === 'dump' ? 'dump' : 'step'),
          constraintId: t.constraintId || null,
          label: t.title,
          tokens: t.rawTokens
        }]);

        // Evict earliest non-system blocks if over budget
        let sum = activeBlocks.reduce((s, b) => s + b.tokens, 0);
        let dropped = [];
        while (sum > budget && activeBlocks.length > 2) {
          const removed = activeBlocks.splice(1, 1)[0];
          sum -= removed.tokens;
          evictions += 1;
          dropped.push(removed.constraintId ? `${removed.constraintId}（硬约束）` : removed.label);
        }
        if (dropped.length) {
          eventNote = `窗口超出 ${budget} tok！滑窗挤出：${dropped.join('、')}，同时破坏历史 KV 前缀。`;
        }
        c1Present = activeBlocks.some(b => b.constraintId === 'C1');
        c2Present = activeBlocks.some(b => b.constraintId === 'C2');
      } else if (strategy === 'naive_summary') {
        activeBlocks = activeBlocks.concat([{
          key: `raw:${t.turn}`,
          category: t.kind === 'constraint' ? 'constraint' : (t.kind === 'dump' ? 'dump' : 'step'),
          constraintId: t.constraintId || null,
          label: t.title,
          tokens: t.rawTokens
        }]);

        if (t.turn === 4 || t.turn === 8 || t.turn === 12) {
          compactions += 1;
          // Naive free-form summary rewrites all history into 700 tokens; on 2nd recursive summary (T8) drops C2
          const keepC2 = t.turn < 8;
          activeBlocks = [
            activeBlocks[0],
            {
              key: `naive_sum:${t.turn}`,
              category: 'summary',
              constraintId: null,
              hasC1: true,
              hasC2: keepC2,
              label: `朴素自由文本摘要（截至第 ${t.turn} 轮）`,
              tokens: 700
            }
          ];
          eventNote = keepC2
            ? `第 ${t.turn} 轮重写全量自由摘要（700 tok）：省下空间，但前缀哈希立即失效。`
            : t.turn === 12 ? '第 12 轮第三次重写摘要（700 tok），C2 仍缺失，前缀缓存失效。'
            : `第 ${t.turn} 轮二次压缩自由摘要（700 tok）：前缀缓存失效，且细节约束 C2（≤ 500 元与回滚清单）被压丢！`;
        }

        c1Present = activeBlocks.some(b => b.constraintId === 'C1' || b.hasC1);
        c2Present = activeBlocks.some(b => b.constraintId === 'C2' || b.hasC2);
      } else {
        // context_engineering: Write + Select + Compact (fidelity-preserving) + Isolate
        if (t.kind === 'dump') {
          offloadedTokens += (t.rawTokens - t.engineeredTokens);
        }
        const cat = t.kind === 'constraint'
          ? 'constraint'
          : (t.kind === 'dump' ? 'artifact' : (t.kind === 'skill' ? 'skill' : 'step'));
        activeBlocks = activeBlocks.concat([{
          key: `eng:${t.turn}`,
          category: cat,
          constraintId: t.constraintId || null,
          label: t.kind === 'dump' ? `${t.artifactId}（外置路径 + 摘录）` : t.title,
          tokens: t.engineeredTokens
        }]);

        // If tight budget + bloated tool schemas still push over budget, run fidelity-preserving compact on non-constraint middle turns
        let sum = activeBlocks.reduce((s, b) => s + b.tokens, 0);
        if (sum > budget) {
          const pinned = activeBlocks.filter(b => b.category === 'system' || b.category === 'constraint');
          const rest = activeBlocks.filter(b => b.category !== 'system' && b.category !== 'constraint');
          if (rest.length > 3) {
            const tail = rest.slice(-2);
            const compactedCount = rest.length - 2;
            compactions += 1;
            activeBlocks = pinned.concat(
              [{ key: `fidelity_compact:${t.turn}`, category: 'summary', label: `保真折叠 ${compactedCount} 步过程记录（约束保留）`, tokens: 360 }],
              tail
            );
            eventNote = `静态开销挤占预算，触发保真压缩：锁定系统前缀与 C1/C2 约束不动，仅折叠 ${compactedCount} 步中间过程。`;
          }
        }
        c1Present = activeBlocks.some(b => b.constraintId === 'C1');
        c2Present = activeBlocks.some(b => b.constraintId === 'C2');
      }

      const currentTokens = activeBlocks.reduce((s, b) => s + b.tokens, 0);
      const overflow = Math.max(0, currentTokens - budget);
      if (overflow) {
        eventNote += ` 仍超限 ${overflow} tok，无法提交。保留整块展示需求，下一轮继续按同一规则模拟。`;
      }
      const matchedPrefix = i === 0 ? 0 : commonPrefixTokens(prevBlocks, activeBlocks);
      const turnHitRate = computePrefixCacheHit(matchedPrefix, currentTokens);

      totalPromptTokens += currentTokens;
      totalCachedTokens += matchedPrefix;
      if (currentTokens > peakTokens) peakTokens = currentTokens;

      const byCategory = { system: 0, constraint: 0, dump: 0, artifact: 0, skill: 0, summary: 0, step: 0 };
      activeBlocks.forEach(b => {
        byCategory[b.category] = (byCategory[b.category] || 0) + b.tokens;
      });

      history.push({
        turn: t.turn,
        title: t.title,
        kind: t.kind,
        eventNote,
        currentTokens,
        overflow,
        budget,
        utilization: currentTokens / budget,
        matchedPrefix,
        turnHitRate,
        cumulativeHitRate: totalCachedTokens / totalPromptTokens,
        c1Present,
        c2Present,
        bothConstraintsRetained: c1Present && c2Present,
        byCategory,
        blockCount: activeBlocks.length
      });

      prevBlocks = activeBlocks.slice();
    }

    const finalTurn = history[history.length - 1];
    const contextPassed = finalTurn.c1Present && finalTurn.c2Present && !finalTurn.overflow;
    const missing = [!finalTurn.c1Present && 'C1', !finalTurn.c2Present && 'C2'].filter(Boolean);
    const verdictReason = contextPassed ? '两条约束均可见，末轮输入在预算内。'
      : [missing.length && '缺少 ' + missing.join('、'), finalTurn.overflow && '超出容量'].filter(Boolean).join('，') + '。';

    return {
      strategy,
      budget,
      toolMode,
      systemTokens,
      peakTokens,
      totalPromptTokens,
      totalCachedTokens,
      weightedCacheHitRate: totalCachedTokens / totalPromptTokens,
      offloadedTokens,
      evictions,
      compactions,
      finalTurn,
      contextPassed,
      taskPassed: contextPassed, // Compatibility with the original window-only simulation API.
      verdictReason,
      history
    };
  }

  function compareAllStrategies(budget, toolMode) {
    return ['full_stuff', 'naive_summary', 'context_engineering'].map(strategy =>
      simulateTrace({ strategy, budget, toolMode })
    );
  }

  function renderWindowSvg(sim, turnIndex) {
    const idx = clamp(Number(turnIndex), 0, sim.history.length - 1);
    const snap = sim.history[idx];
    const W = 780, H = 232;
    const padL = 62, padR = 26, padT = 34, padB = 46;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxY = Math.max(sim.budget * 1.15, sim.peakTokens * 1.1, 14000);
    const yOf = tok => padT + plotH * (1 - clamp(tok, 0, maxY) / maxY);
    const budgetY = yOf(sim.budget);

    const barGap = 8;
    const barW = (plotW - barGap * (sim.history.length - 1)) / sim.history.length;

    let bars = '';
    sim.history.forEach((h, i) => {
      const x = padL + i * (barW + barGap);
      const isCurrent = i === idx;
      const isFuture = i > idx;
      const opacity = isFuture ? 0.25 : 0.92;

      const totalH = Math.max(2, padT + plotH - yOf(h.currentTokens));
      const cachedH = Math.max(0, padT + plotH - yOf(h.matchedPrefix));
      const topY = yOf(h.currentTokens);
      const cachedY = yOf(h.matchedPrefix);

      const lost = !h.c1Present || (h.turn >= 2 && !h.c2Present);
      const uncachedColor = lost ? '#b96532' : '#3866d9';
      if (h.overflow) {
        bars += `<text x="${x + barW / 2}" y="${topY - 8}" text-anchor="middle" fill="#a12323" font-weight="700" font-size="12">+${h.overflow}</text>`;
      }
      bars += `<rect x="${x.toFixed(1)}" y="${topY.toFixed(1)}" width="${barW.toFixed(1)}" height="${totalH.toFixed(1)}" rx="3" fill="${uncachedColor}" opacity="${opacity}"/>`;
      if (cachedH > 1) {
        bars += `<rect x="${x.toFixed(1)}" y="${cachedY.toFixed(1)}" width="${barW.toFixed(1)}" height="${cachedH.toFixed(1)}" rx="3" fill="#188778" opacity="${opacity}"/>`;
      }
      if (isCurrent) {
        bars += `<rect x="${(x - 2).toFixed(1)}" y="${(topY - 2).toFixed(1)}" width="${(barW + 4).toFixed(1)}" height="${(totalH + 4).toFixed(1)}" rx="4" fill="none" stroke="#23364b" stroke-width="2"/>`;
      }
      bars += `<text x="${(x + barW / 2).toFixed(1)}" y="${H - 24}" text-anchor="middle" font-size="10.5" font-weight="${isCurrent ? '700' : '400'}" fill="${isCurrent ? '#23364b' : '#65788c'}">T${h.turn}</text>`;
    });

    const ticks = [0, Math.round(sim.budget / 2), sim.budget];
    let grid = '';
    ticks.forEach(tk => {
      const y = yOf(tk);
      grid += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#e3ebf4" stroke-width="1"/>`;
      grid += `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#65788c">${(tk / 1000).toFixed(1)}K</text>`;
    });

    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="16 轮窗口需求与相邻轮前缀复用估算"><title>16 轮窗口需求与相邻轮前缀复用估算</title>`
      + `<rect x="0" y="0" width="${W}" height="${H}" fill="#f8faff" rx="8"/>`
      + `${grid}`
      + `${bars}`
      + `<line x1="${padL}" y1="${budgetY.toFixed(1)}" x2="${W - padR}" y2="${budgetY.toFixed(1)}" stroke="#b96532" stroke-width="1.6" stroke-dasharray="6 4"/>`
      + `<text x="${W - padR - 4}" y="${(budgetY - 5).toFixed(1)}" text-anchor="end" font-size="11" font-weight="600" fill="#975528">窗口硬上限 ${(sim.budget / 1000).toFixed(1)}K tok</text>`
      + `<text x="${padL + 4}" y="20" font-size="11.5" font-weight="600" fill="#23364b">绿段为相邻轮可复用前缀估算 · 蓝段保留已提出约束 · 橙段缺约束 · 红字为超限量</text>`
      + `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#9cb0c8" stroke-width="1.2"/>`
      + `<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#9cb0c8" stroke-width="1.2"/>`
      + `<text x="${W / 2}" y="${H - 6}" text-anchor="middle" font-size="11" fill="#65788c">当前查看第 T${snap.turn} 轮（${escapeXml(snap.title)}）· 占用 ${snap.currentTokens} tok · 前缀可复用比例 ${(snap.turnHitRate * 100).toFixed(1)}%</text>`
      + `</svg>`;
  }

  function sampleDelivery(fault) {
    return {
      writes: [
        { table: 'shadow_ledger', rows: 120 },
        { table: 'prod_ledger', rows: fault === 'write' ? 1 : 0 }
      ],
      charges: [300, fault === 'over' ? 201 : 80],
      rollback: fault === 'missing' ? [] : ['恢复影子表快照', '复核行数与校验和']
    };
  }

  function verifyDelivery({ writes, charges, rollback }) {
    const production = writes.filter(entry => entry.table === 'prod_ledger');
    const rows = production.reduce((sum, entry) => sum + entry.rows, 0);
    const cost = charges.reduce((sum, amount) => sum + amount, 0);
    const hasChecklist = Array.isArray(rollback) && rollback.length > 0
      && rollback.every(step => typeof step === 'string' && step.trim().length > 0);
    const passed = production.length > 0 && rows === 0 && cost <= 500 && hasChecklist;
    return { rows, cost, hasChecklist, passed };
  }

  const api = {
    sampleDelivery,
    verifyDelivery,
    TOOL_PROFILES,
    TRACE_TURNS,
    computePrefixCacheHit,
    simulateTrace,
    compareAllStrategies,
    renderWindowSvg
  };

  root.ContextEngineeringLab = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  if (typeof document === 'undefined') return;

  function init() {
    const strategyEl = document.getElementById('cepStrategy');
    const budgetEl = document.getElementById('cepBudget');
    const toolEl = document.getElementById('cepToolMode');
    const turnEl = document.getElementById('cepTurn');
    if (!strategyEl || !budgetEl || !toolEl || !turnEl) return;

    const budgetVal = document.getElementById('cepBudgetVal');
    const turnVal = document.getElementById('cepTurnVal');
    const readoutEl = document.getElementById('cepReadout');
    const eventEl = document.getElementById('cepEvent');
    const verdictEl = document.getElementById('cepVerdict');
    const svgEl = document.getElementById('cepWindowSvg');
    const compareBody = document.getElementById('cepCompareRows');
    const resetBtn = document.getElementById('cepReset');

    let animTurn = Number(turnEl.value);
    let player;
    const scenario = document.getElementById('cepDelivery');
    const record = document.getElementById('cepLog');
    const acceptance = document.getElementById('cepAcceptance');
    function renderDelivery() {
      if (!scenario) return;
      const delivery = sampleDelivery(scenario.value);
      record.textContent = JSON.stringify(delivery, null, 2);
      const result = verifyDelivery(delivery);
      acceptance.dataset.state = result.passed ? 'pass' : 'fail';
      acceptance.textContent = `独立验收${result.passed ? '通过' : '失败'}。生产表写入 ${result.rows} 行（要求 0），合计 ${result.cost} 元（上限 500），回滚清单${result.hasChecklist ? '齐全' : '缺失或无效'}。`;
    }
    scenario?.addEventListener('change', renderDelivery);
    renderDelivery();

    function strategyName(s) {
      if (s === 'full_stuff') return '全量硬塞（滑窗溢出）';
      if (s === 'naive_summary') return '朴素周期摘要';
      return '上下文工程（Write + Select + Compact + Isolate）';
    }

    function render() {
      const strategy = strategyEl.value;
      const budget = Number(budgetEl.value);
      const toolMode = toolEl.value;
      const turnNum = clamp(Number(turnEl.value), 1, TRACE_TURNS.length);

      if (budgetVal) budgetVal.textContent = `${budget.toLocaleString('en-US')} tok`;
      if (turnVal) turnVal.textContent = `T${turnNum} / 16`;

      const sim = simulateTrace({ strategy, budget, toolMode });
      const snap = sim.history[turnNum - 1];

      if (readoutEl) {
        readoutEl.innerHTML =
          `<span>当前轮次：<strong>T${snap.turn} / 16</strong></span>`
          + `<span>输入需求：<strong>${snap.currentTokens.toLocaleString('en-US')} / ${budget.toLocaleString('en-US')} tok</strong></span>`
          + `<span>本轮前缀可复用：<strong>${(snap.turnHitRate * 100).toFixed(1)}%</strong></span>`
          + `<span>累计可复用：<strong>${(snap.cumulativeHitRate * 100).toFixed(1)}%</strong></span>`
          + `<span>约束留存：<strong>C1 ${snap.c1Present ? '✓' : '✗ 丢失'} · C2 ${snap.turn < 2 ? '待提出' : snap.c2Present ? '✓' : '✗ 丢失'}</strong></span>`;
      }

      if (eventEl) {
        eventEl.textContent = `第 T${snap.turn} 轮 · ${snap.title}：${snap.eventNote}`;
      }

      if (verdictEl) {
        verdictEl.textContent = `末轮约束与容量检查（${strategyName(strategy)}）：${sim.verdictReason}`;
        verdictEl.dataset.state = sim.contextPassed ? 'pass' : 'fail';
      }

      if (svgEl) {
        svgEl.innerHTML = renderWindowSvg(sim, turnNum - 1);
      }

      if (compareBody) {
        const all = compareAllStrategies(budget, toolMode);
        compareBody.innerHTML = all.map(item => {
          const isActive = item.strategy === strategy;
          return `<tr${isActive ? ' class="cep-active-row"' : ''}>`
            + `<td><strong>${escapeXml(strategyName(item.strategy))}</strong></td>`
            + `<td>${item.peakTokens.toLocaleString('en-US')} tok</td>`
            + `<td>${(item.weightedCacheHitRate * 100).toFixed(1)}%</td>`
            + `<td>${item.offloadedTokens.toLocaleString('en-US')} tok</td>`
            + `<td>C1 ${item.finalTurn.c1Present ? '✓' : '✗'} / C2 ${item.finalTurn.c2Present ? '✓' : '✗'}</td>`
            + `<td><strong>${item.contextPassed ? '通过 PASS' : '失败 FAIL'}</strong></td>`
            + `</tr>`;
        }).join('');
      }
    }

    turnEl.addEventListener('input', () => {
      animTurn = Number(turnEl.value);
      player?.sync();
    });
    [strategyEl, budgetEl, toolEl, turnEl].forEach(el => {
      el.addEventListener('input', render);
      el.addEventListener('change', render);
    });

    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        player?.stop();
        animTurn = 16;
        strategyEl.value = 'context_engineering';
        budgetEl.value = '12000';
        toolEl.value = 'progressive';
        turnEl.value = '16';
        if (scenario) scenario.value = 'complete';
        renderDelivery();
        render();
        player?.sync();
      });
    }

    if (root.Lesson && typeof root.Lesson.attachPlayer === 'function') {
      player = root.Lesson.attachPlayer({
        mount: '#cepPlayerMount',
        label: '16 轮上下文窗口动画演示',
        total: TRACE_TURNS.length,
        current: () => animTurn,
        intervalMs: 650,
        stopOnContainer: '#cepWorkbench',
        reset: () => {
          animTurn = 0;
          turnEl.value = '1';
          render();
        },
        step: () => {
          if (animTurn >= TRACE_TURNS.length) return false;
          animTurn += 1;
          turnEl.value = String(animTurn);
          render();
          return animTurn < TRACE_TURNS.length;
        },
        describe: (idx, max) => {
          if (idx <= 0) return `准备就绪：点击播放逐轮观察 16 轮窗口填充与 KV 缓存命中`;
          const t = TRACE_TURNS[Math.min(idx - 1, max - 1)];
          return `第 ${idx} / ${max} 轮 · ${t.title}`;
        }
      });
    }

    render();
  }

  init();
})(typeof globalThis !== 'undefined' ? globalThis : this);
