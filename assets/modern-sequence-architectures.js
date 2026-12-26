(function (root) {
  'use strict';

  const MODEL_ID = 'modern-sequence-architectures-v1';
  const BYTES_PER_KV_TOKEN = 256; // 1 layer, 1 KV head, d=64, FP16 (2 bytes) for K and V => 2 * 64 * 2 = 256 B
  const LINEAR_STATE_BYTES = 8192; // Fixed d*d FP16 state (64 * 64 * 2 = 8192 B), strictly O(1) w.r.t. sequence length
  const NSA_GATES = Object.freeze({ cmp: 0.15, slc: 0.65, win: 0.20 });

  function softmax(arr) {
    let max = -Infinity;
    for (let i = 0; i < arr.length; i++) if (arr[i] > max) max = arr[i];
    const exps = arr.map(v => Math.exp(v - max));
    const sum = exps.reduce((a, b) => a + b, 0) || 1;
    return exps.map(v => v / sum);
  }

  function buildSweepStages(seqLen, windowSize) {
    const stages = [
      { id: 'near', label: '滑窗内', pos: seqLen - 3 },
      { id: 'edge', label: '滑窗边界', pos: seqLen - windowSize },
      { id: 'just-out', label: '刚出滑窗', pos: seqLen - windowSize - 1 },
      { id: 'mid', label: '中程距离', pos: Math.round(seqLen * 0.45) },
      { id: 'far', label: '远距首段', pos: Math.round(seqLen * 0.15) },
      { id: 'extreme', label: '文档开头附近', pos: 1 }
    ].filter(s => s.pos >= 0).sort((a, b) => b.pos - a.pos);
    return stages.filter((s, i) => !i || s.pos !== stages[i - 1].pos);
  }

  function simulateSequence(rawOpts = {}) {
    const seqLen = Number(rawOpts.seqLen === undefined ? 64 : rawOpts.seqLen);
    const needlePos = Number(rawOpts.needlePos === undefined ? 6 : rawOpts.needlePos);
    const windowSize = Number(rawOpts.windowSize === undefined ? 8 : rawOpts.windowSize);
    const blockSize = Number(rawOpts.blockSize === undefined ? 8 : rawOpts.blockSize);
    const topKBlocks = Number(rawOpts.topKBlocks === undefined ? 1 : rawOpts.topKBlocks);
    const decayAlpha = Number(rawOpts.decayAlpha === undefined ? 0.95 : rawOpts.decayAlpha);

    if (!Number.isInteger(seqLen) || seqLen < 16 || seqLen > 128) throw new RangeError('序列长度 L 须为 16–128 的整数');
    if (!Number.isInteger(needlePos) || needlePos < 0 || needlePos > seqLen - 2) throw new RangeError('针位置须在 0 到 L−2 之间');
    if (!Number.isInteger(windowSize) || windowSize < 2 || windowSize > seqLen) throw new RangeError('滑窗大小 w 须在 2 到 L 之间');
    if (!Number.isInteger(blockSize) || blockSize < 2 || blockSize > 16) throw new RangeError('NSA 块大小 B 须为 2–16 的整数');
    if (!Number.isInteger(topKBlocks) || topKBlocks < 1 || topKBlocks > 8) throw new RangeError('NSA 精选块数 k 须为 1–8 的整数');
    if (!Number.isFinite(decayAlpha) || decayAlpha < 0.80 || decayAlpha > 0.995) throw new RangeError('线性递推衰减因子 α 须在 [0.80, 0.995] 之间');

    // Deterministic token query-key dot scores at query position t = seqLen - 1.
    const scores = new Array(seqLen);
    for (let i = 0; i < seqLen; i++) {
      if (i === needlePos) scores[i] = 6.20;
      else if (i >= seqLen - 2) scores[i] = 1.60;
      else scores[i] = 0.60 + 0.20 * Math.cos(i + 1);
    }

    const needleBlock = Math.floor(needlePos / blockSize);
    const numBlocks = Math.ceil(seqLen / blockSize);
    const distractor = rawOpts.distractor && numBlocks > 1 ? (needleBlock + 1) % numBlocks : -1;
    if (distractor >= 0) scores.fill(7, distractor * blockSize, (distractor + 1) * blockSize);

    const distance = (seqLen - 1) - needlePos;

    // 1. Full Attention
    const fullProbs = softmax(scores);
    const full = {
      id: 'full',
      name: '全注意力（Full Attention）',
      needleWeight: fullProbs[needlePos],
      attnOps: seqLen,
      prefillOps: (seqLen * (seqLen + 1)) / 2,
      kvStorageBytes: seqLen * BYTES_PER_KV_TOKEN,
      stepReadBytes: seqLen * BYTES_PER_KV_TOKEN,
      complexity: 'O(L²) 预填充 / O(L) 单步'
    };

    // 2. Sliding Window
    const winStart = Math.max(0, seqLen - windowSize);
    const winScores = scores.slice(winStart);
    const winProbs = softmax(winScores);
    const needleInWindow = needlePos >= winStart;
    const winOps = seqLen - winStart;
    const slidingWindow = {
      id: 'window',
      name: '滑动窗口（Sliding Window）',
      needleWeight: needleInWindow ? winProbs[needlePos - winStart] : 0,
      needleInWindow,
      winStart,
      attnOps: winOps,
      prefillOps: seqLen * winOps - (winOps * (winOps - 1)) / 2,
      kvStorageBytes: winOps * BYTES_PER_KV_TOKEN,
      stepReadBytes: winOps * BYTES_PER_KV_TOKEN,
      complexity: 'O(L·w) 预填充 / O(w) 单步'
    };

    // 3. NSA (Compression + Top-k Block Selection + Sliding Window)
    const blocks = [];
    for (let b = 0; b < numBlocks; b++) {
      const start = b * blockSize;
      const end = Math.min(seqLen, start + blockSize);
      const slice = scores.slice(start, end);
      const mean = slice.reduce((a, v) => a + v, 0) / slice.length;
      const max = Math.max(...slice);
      const cmpScore = 0.35 * mean + 0.65 * max;
      blocks.push({
        index: b,
        start,
        end,
        len: end - start,
        distractor: b === distractor,
        hasNeedle: needlePos >= start && needlePos < end,
        inWindow: end > winStart,
        windowOverlap: Math.max(0, Math.min(end, seqLen) - Math.max(start, winStart)),
        cmpScore,
        selected: false
      });
    }
    const cmpProbs = softmax(blocks.map(b => b.cmpScore));
    blocks.forEach((b, idx) => { b.cmpWeight = cmpProbs[idx]; });

    const kActual = Math.min(topKBlocks, numBlocks);
    const rankedBlocks = blocks.slice().sort((a, b) => (b.cmpScore - a.cmpScore) || (a.index - b.index));
    const selectedBlockIndices = new Set(rankedBlocks.slice(0, kActual).map(b => b.index));
    blocks.forEach(b => { b.selected = selectedBlockIndices.has(b.index); });

    const selectedTokenIndices = [];
    for (const b of blocks) {
      if (b.selected) {
        for (let t = b.start; t < b.end; t++) selectedTokenIndices.push(t);
      }
    }
    const slcProbs = softmax(selectedTokenIndices.map(t => scores[t]));
    const needleInSelectedPos = selectedTokenIndices.indexOf(needlePos);
    const slcNeedleMass = needleInSelectedPos >= 0 ? slcProbs[needleInSelectedPos] : 0;
    const cmpNeedleMass = cmpProbs[needleBlock];
    const winNeedleMass = slidingWindow.needleWeight;

    const opsCmp = numBlocks;
    const opsSlc = selectedTokenIndices.length;
    const opsWin = winOps;
    const nsaOps = opsCmp + opsSlc + opsWin;
    const nsaNeedleWeight = NSA_GATES.slc * slcNeedleMass + NSA_GATES.win * winNeedleMass;

    const nsa = {
      id: 'nsa',
      name: '原生稀疏注意力（NSA 三分支）',
      // Only the two token branches have a directly attributable needle value.
      needleWeight: nsaNeedleWeight,
      cmpNeedleMass,
      slcNeedleMass,
      winNeedleMass,
      needleSelected: blocks[needleBlock].selected,
      numBlocks,
      opsCmp,
      opsSlc,
      opsWin,
      attnOps: nsaOps,
      opsRatioVsFull: nsaOps / seqLen,
      kvStorageBytes: seqLen * BYTES_PER_KV_TOKEN,
      summaryBytes: numBlocks * BYTES_PER_KV_TOKEN,
      stepReadBytes: nsaOps * BYTES_PER_KV_TOKEN,
      complexity: 'O(L/B + k·B + w) 理论打分项'
    };

    // 4. Fixed-State Linear Recurrence (Mamba / Gated DeltaNet exponential decay interference model)
    let needleSignal = 0;
    let totalSignal = 0;
    for (let i = 0; i < seqLen; i++) {
      const d = (seqLen - 1) - i;
      const contrib = Math.pow(decayAlpha, d) * scores[i];
      totalSignal += contrib;
      if (i === needlePos) needleSignal = contrib;
    }
    const linear = {
      id: 'linear',
      name: '固定状态递推（指数衰减示意）',
      needleWeight: totalSignal > 0 ? needleSignal / totalSignal : 0,
      decayFactorAtNeedle: Math.pow(decayAlpha, distance),
      attnOps: 1,
      kvStorageBytes: LINEAR_STATE_BYTES,
      stepReadBytes: LINEAR_STATE_BYTES,
      complexity: 'O(1) 固定状态 / O(L) 预填充'
    };

    return {
      seqLen,
      needlePos,
      distance,
      windowSize,
      blockSize,
      topKBlocks: kActual,
      decayAlpha,
      blocks,
      full,
      slidingWindow,
      nsa,
      linear
    };
  }

  function computeMtp(rawOpts = {}) {
    const depth = Number(rawOpts.depth === undefined ? 1 : rawOpts.depth);
    const lambda = Number(rawOpts.lambda === undefined ? 0.30 : rawOpts.lambda);
    const acceptRate = Number(rawOpts.acceptRate === undefined ? 0.85 : rawOpts.acceptRate);
    const mainLoss = Number(rawOpts.mainLoss === undefined ? 2.10 : rawOpts.mainLoss);
    const draftOverhead = Number(rawOpts.draftOverhead === undefined ? 0.06 : rawOpts.draftOverhead);

    if (!Number.isInteger(depth) || depth < 1 || depth > 4) throw new RangeError('MTP 预测深度 D 须为 1–4 的整数');
    if (!Number.isFinite(lambda) || lambda < 0 || lambda > 1) throw new RangeError('MTP 损失权重 λ 须在 [0, 1] 内');
    if (!Number.isFinite(acceptRate) || acceptRate < 0 || acceptRate > 1) throw new RangeError('草稿接受率 α 须在 [0, 1] 内');
    if (!Number.isFinite(mainLoss) || mainLoss <= 0 || mainLoss > 20) throw new RangeError('主预测头损失须为正有限数');
    if (!Number.isFinite(draftOverhead) || draftOverhead < 0 || draftOverhead > 0.5) throw new RangeError('单步草稿开销占比须在 [0, 0.5] 内');

    const headLosses = [];
    for (let k = 1; k <= depth; k++) {
      headLosses.push(mainLoss + 0.15 * k);
    }
    const meanMtpLoss = headLosses.reduce((a, b) => a + b, 0) / depth;
    const totalLoss = mainLoss + lambda * meanMtpLoss;

    // Exact expected tokens emitted per target verification cycle: 1 + sum_{j=1..D} alpha^j
    let expectedAcceptedDrafts = 0;
    for (let j = 1; j <= depth; j++) {
      expectedAcceptedDrafts += Math.pow(acceptRate, j);
    }
    const expectedTokensPerStep = 1 + expectedAcceptedDrafts;
    const verifyCost = 1 + 0.04 * depth;
    const cycleCost = verifyCost + depth * draftOverhead;
    const theoreticalSpeedup = expectedTokensPerStep / cycleCost;

    return {
      depth,
      lambda,
      acceptRate,
      mainLoss,
      draftOverhead,
      headLosses,
      meanMtpLoss,
      totalLoss,
      expectedAcceptedDrafts,
      expectedTokensPerStep,
      verifyCost,
      cycleCost,
      theoreticalSpeedup
    };
  }

  const API = {
    MODEL_ID,
    BYTES_PER_KV_TOKEN,
    LINEAR_STATE_BYTES,
    NSA_GATES,
    softmax,
    buildSweepStages,
    simulateSequence,
    computeMtp
  };

  root.ModernSeqArchLab = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;

  if (typeof document === 'undefined' || !document.getElementById('msaSeqLab')) return;

  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let activeSweepIdx = -1;
  let playCursor = 0;
  let player = null;

  function renderBlockMapSvg(sim) {
    const n = sim.blocks.length;
    const padL = 94;
    const trackW = 664;
    const gap = n > 16 ? 2 : 4;
    const bw = Math.max(10, (trackW - gap * (n - 1)) / n);

    const cmpRects = [];
    const slcRects = [];
    const winRects = [];
    const labels = [];

    sim.blocks.forEach((b, i) => {
      const x = padL + i * (bw + gap);
      const cmpAlpha = Math.min(0.95, 0.18 + b.cmpWeight * 2.5).toFixed(2);
      cmpRects.push('<rect x="' + x.toFixed(1) + '" y="46" width="' + bw.toFixed(1) + '" height="24" rx="4" fill="rgba(56,102,217,' + cmpAlpha + ')" stroke="' + (b.hasNeedle ? '#b96532' : '#9bb3e5') + '" stroke-width="' + (b.hasNeedle ? '2' : '1') + '"/>');

      const slcFill = b.selected ? '#3866d9' : '#e9eef6';
      const slcStroke = b.hasNeedle ? '#b96532' : (b.selected ? '#2c52a8' : '#d5e0ee');
      slcRects.push('<rect x="' + x.toFixed(1) + '" y="86" width="' + bw.toFixed(1) + '" height="26" rx="4" fill="' + slcFill + '" stroke="' + slcStroke + '" stroke-width="' + (b.hasNeedle ? '2.2' : '1') + '"/>');
      if (b.hasNeedle || b.distractor) {
        slcRects.push('<text x="' + (x + bw / 2).toFixed(1) + '" y="103" text-anchor="middle" font-size="11" font-weight="700" fill="' + (b.selected ? '#ffffff' : '#9b2c2c') + '">' + (b.hasNeedle ? '★' : '干') + '</text>');
      }

      winRects.push('<rect x="' + x.toFixed(1) + '" y="128" width="' + bw.toFixed(1) + '" height="22" rx="4" fill="#eef2f7"/>');
      if (b.windowOverlap > 0) {
        const frac = b.windowOverlap / b.len;
        const fillW = Math.max(2, bw * frac);
        const fillX = x + (bw - fillW);
        winRects.push('<rect x="' + fillX.toFixed(1) + '" y="128" width="' + fillW.toFixed(1) + '" height="22" rx="4" fill="#188778"/>');
      }

      if (n <= 16 || i % 2 === 0 || i === n - 1 || b.hasNeedle) {
        labels.push('<text x="' + (x + bw / 2).toFixed(1) + '" y="168" text-anchor="middle" font-size="10" fill="' + (b.hasNeedle ? '#b96532' : '#65788c') + '">B' + b.index + '</text>');
      }
    });

    return '<svg viewBox="0 0 780 186" role="img" aria-label="NSA 三分支块级选择可视化图">' +
      '<rect x="0" y="0" width="780" height="186" rx="8" fill="#f8faff" stroke="#dae3ed"/>' +
      '<text x="16" y="26" font-size="13" font-weight="700" fill="#23364b">NSA 块级注意力图（L=' + sim.seqLen + '，B=' + sim.blockSize + '，共 ' + n + ' 块；★ 针在第 ' + Math.floor(sim.needlePos / sim.blockSize) + ' 块，距查询 ' + sim.distance + ' tokens）</text>' +
      '<text x="16" y="63" font-size="12" font-weight="600" fill="#2c52a8">1. 压缩轨</text>' +
      '<text x="16" y="104" font-size="12" font-weight="600" fill="#23364b">2. Top-' + sim.topKBlocks + ' 精选</text>' +
      '<text x="16" y="144" font-size="12" font-weight="600" fill="#176f60">3. 局部滑窗</text>' +
      cmpRects.join('') + slcRects.join('') + winRects.join('') + labels.join('') +
      '<text x="94" y="181" font-size="10" fill="#65788c">深蓝=精选分支入选块 · 青绿=局部滑窗覆盖块 · 浅灰=该分支未选中 · ★=针所在块 · 干=干扰块</text>' +
      '</svg>';
  }

  function currentSeqOpts() {
    const seqLen = Number($('msaSeqLen').value);
    const maxPos = seqLen - 2;
    const posInput = $('msaNeedlePos');
    posInput.max = String(maxPos);
    if (Number(posInput.value) > maxPos) posInput.value = String(maxPos);
    const windowSize = Math.min(Number($('msaWindow').value), seqLen);
    const topK = $('msaTopK'), available = Math.ceil(seqLen / Number($('msaBlock').value));
    for (const option of topK.options) option.disabled = Number(option.value) > available;
    if (Number(topK.value) > available) topK.value = String(available);
    return {
      seqLen,
      needlePos: Number(posInput.value),
      windowSize,
      blockSize: Number($('msaBlock').value),
      topKBlocks: Number($('msaTopK').value),
      distractor: $('msaDistractor').checked,
      decayAlpha: Number($('msaAlpha').value)
    };
  }

  function renderSweepPills(seqLen, windowSize) {
    const stages = buildSweepStages(seqLen, windowSize);
    const strip = $('msaSweepPills');
    if (!strip) return stages;
    strip.replaceChildren();
    stages.forEach((st, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'anim-stage-pill' + (idx === activeSweepIdx ? ' active' : idx < activeSweepIdx ? ' done' : '');
      btn.textContent = st.label;
      btn.setAttribute('aria-pressed', String(idx === activeSweepIdx));
      btn.addEventListener('click', () => {
        activeSweepIdx = idx;
        playCursor = idx + 1;
        $('msaNeedlePos').value = String(st.pos);
        renderSeqLab(true);
        if (player) player.sync();
      });
      strip.append(btn);
    });
    return stages;
  }

  function renderSeqLab(pulse) {
    const opts = currentSeqOpts();
    renderSweepPills(opts.seqLen, opts.windowSize);
    const sim = simulateSequence(opts);

    $('msaNeedlePosVal').textContent = String(sim.needlePos) + '（距查询 ' + sim.distance + ' 步）';
    $('msaAlphaVal').textContent = sim.decayAlpha.toFixed(2);

    const rival = sim.blocks.find(b => b.distractor);
    const target = sim.blocks.find(b => b.hasNeedle);
    $('msaSweepNote').textContent = `距查询 ${sim.distance} 步，${sim.slidingWindow.needleInWindow ? '窗内可直接读取' : '窗外无本层直连'}。针所在块 B${target.index} 得分 ${target.cmpScore.toFixed(2)}${rival ? '，干扰块 B' + rival.index + ' 得分 7' : ''}。精选分支${target.selected ? '读到针所在块' : '漏掉针所在块，针的精选词权重为 0'}。理论打分 ${sim.nsa.attnOps} 项，相当于全量的 ${(sim.nsa.opsRatioVsFull * 100).toFixed(1)}%。`;

    $('msaBlockMap').innerHTML = renderBlockMapSvg(sim);

    const rows = [
      {
        name: sim.full.name,
        weight: (sim.full.needleWeight * 100).toFixed(1) + '%',
        ops: sim.full.attnOps + ' 项（100%）',
        readKb: (sim.full.stepReadBytes / 1024).toFixed(2) + ' KiB',
        kvKb: (sim.full.kvStorageBytes / 1024).toFixed(2) + ' KiB',
        note: '全量读取，针的分数也可能低于干扰词。'
      },
      {
        name: sim.slidingWindow.name,
        weight: (sim.slidingWindow.needleWeight * 100).toFixed(1) + '%',
        ops: sim.slidingWindow.attnOps + ' 项',
        readKb: (sim.slidingWindow.stepReadBytes / 1024).toFixed(2) + ' KiB',
        kvKb: (sim.slidingWindow.kvStorageBytes / 1024).toFixed(2) + ' KiB',
        note: sim.slidingWindow.needleInWindow ? '针仍在滑窗内，正常命中。' : '窗外无本层直连，可经前层传递。'
      },
      {
        name: sim.nsa.name,
        weight: '精选词 ' + (sim.nsa.slcNeedleMass * 100).toFixed(1) + '%',
        ops: sim.nsa.attnOps + ' 项（压缩 ' + sim.nsa.opsCmp + ' + 精选 ' + sim.nsa.opsSlc + ' + 滑窗 ' + sim.nsa.opsWin + '）',
        readKb: (sim.nsa.stepReadBytes / 1024).toFixed(2) + ' KiB',
        kvKb: (sim.nsa.kvStorageBytes / 1024).toFixed(2) + ' KiB',
        note: '压缩块 ' + (sim.nsa.cmpNeedleMass * 100).toFixed(1) + '% · 精选 ' + (sim.nsa.slcNeedleMass * 100).toFixed(1) + '% · 滑窗 ' + (sim.nsa.winNeedleMass * 100).toFixed(1) + '%'
      },
      {
        name: sim.linear.name,
        weight: '—',
        ops: '1 步递推（O(1)）',
        readKb: (sim.linear.stepReadBytes / 1024).toFixed(2) + ' KiB（固定状态）',
        kvKb: (sim.linear.kvStorageBytes / 1024).toFixed(2) + ' KiB（常数不随 L 涨）',
        note: '针信号衰减因子 α^' + sim.distance + ' = ' + sim.linear.decayFactorAtNeedle.toFixed(4)
      }
    ];

    $('msaCompareTable').innerHTML = '<div class="table-scroll" tabindex="0" role="region" aria-label="四种序列架构的检索权重、打分项与缓存对比"><table><thead><tr><th>序列架构</th><th>针的逐词权重</th><th>针所在块权重</th><th>针的递推贡献占比</th><th>理论打分项</th><th>等宽估算读取量</th><th>仅原始 KV 容量 / 递推状态</th><th>机制观察</th></tr></thead><tbody>' +
      rows.map((r, idx) => '<tr' + (idx === 2 ? ' class="msa-nsa-row"' : '') + '><td><strong>' + esc(r.name) + '</strong></td><td><code>' + esc(r.weight) + '</code></td><td>' + (idx === 2 ? (100 * sim.nsa.cmpNeedleMass).toFixed(1)+'%' : '—') + '</td><td>' + (idx === 3 ? (100 * sim.linear.needleWeight).toFixed(1)+'%' : '—') + '</td><td>' + esc(r.ops) + '</td><td>' + esc(r.readKb) + '</td><td>' + esc(r.kvKb) + '</td><td>' + esc(r.note) + '</td></tr>').join('') +
      '</tbody></table></div>';

    const extra = Number($('msaExtra').value);
    const raw = sim.nsa.kvStorageBytes / 1024, summary = sim.nsa.summaryBytes / 1024;
    const sparseTime = 100 + sim.nsa.attnOps + extra, fullTime = 100 + sim.seqLen;
    $('msaStorage').textContent = `本例原始 KV ${raw} KiB + 另存摘要 ${summary} KiB = ${raw + summary} KiB。若不存摘要，须另计重算成本。`;
    $('msaTime').textContent = `假设整步时间（教学单位）为全注意力 100 + ${sim.seqLen} = ${fullTime}，稀疏方案 100 + ${sim.nsa.attnOps} + ${extra} = ${sparseTime}。相对速度 ${(fullTime/sparseTime).toFixed(3)} 倍。`;
    if (pulse) {
      const box = $('msaBlockMap');
      if (box && box.classList) {
        box.classList.remove('anim-pulse');
        void box.offsetWidth;
        box.classList.add('anim-pulse');
      }
    }
  }

  function renderMtpLab() {
    const depth = Number($('msaMtpDepth').value);
    const lambda = Number($('msaMtpLambda').value);
    const acceptRate = Number($('msaMtpAlpha').value);
    const draftOverhead = Number($('msaMtpCost').value);

    $('msaMtpDepthVal').textContent = String(depth);
    $('msaMtpLambdaVal').textContent = lambda.toFixed(2);
    $('msaMtpAlphaVal').textContent = (acceptRate * 100).toFixed(0) + '%';
    $('msaMtpCostVal').textContent = (draftOverhead * 100).toFixed(0) + '%';

    const res = computeMtp({ depth, lambda, acceptRate, mainLoss: 2.10, draftOverhead });
    $('msaMtpTotalLoss').textContent = res.totalLoss.toFixed(3);
    $('msaMtpMeanLoss').textContent = res.meanMtpLoss.toFixed(3);
    $('msaMtpTokens').textContent = res.expectedTokensPerStep.toFixed(4) + ' tokens/步';
    $('msaMtpSpeedup').textContent = res.theoreticalSpeedup.toFixed(3) + '×（理论估算）';
    $('msaMtpDetail').textContent = '训练损失拆解：主头 2.100 + λ(' + lambda.toFixed(2) + ') × MTP 平均损失 ' +
      res.meanMtpLoss.toFixed(3) + '（各 MTP 头：' + res.headLosses.map(v => v.toFixed(2)).join(', ') + '）= ' +
      res.totalLoss.toFixed(3) + '。推理每轮校验成本约 ' + res.cycleCost.toFixed(2) + ' 倍单步前向（理论估算，非实测延迟）。';
  }

  ['msaSeqLen', 'msaNeedlePos', 'msaWindow', 'msaBlock', 'msaTopK', 'msaAlpha', 'msaDistractor', 'msaExtra'].forEach(id => {
    const el = $(id);
    if (!el) return;
    function refresh() {
      if (['msaSeqLen', 'msaWindow', 'msaNeedlePos'].includes(id)) {
        activeSweepIdx = -1;
        playCursor = 0;
      }
      renderSeqLab(false);
      if (player) player.sync();
    }
    el.addEventListener('input', refresh);
    el.addEventListener('change', refresh);
  });

  ['msaMtpDepth', 'msaMtpLambda', 'msaMtpAlpha', 'msaMtpCost'].forEach(id => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('input', renderMtpLab);
    el.addEventListener('change', renderMtpLab);
  });

  renderSeqLab(false);
  renderMtpLab();

  if (root.Lesson && typeof root.Lesson.attachPlayer === 'function') {
    player = root.Lesson.attachPlayer({
      mount: $('msaPlayerMount'),
      label: 'NSA 长上下文大海捞针距离扫描动画',
      intervalMs: 1100,
      total: () => buildSweepStages(Number($('msaSeqLen').value), Number($('msaWindow').value)).length,
      current: () => playCursor,
      reset: () => {
        playCursor = 0;
        activeSweepIdx = -1;
        $('msaNeedlePos').value = '6';
        renderSeqLab(false);
      },
      step: () => {
        const opts = currentSeqOpts();
        const stages = buildSweepStages(opts.seqLen, opts.windowSize);
        if (playCursor >= stages.length) return false;
        activeSweepIdx = playCursor;
        $('msaNeedlePos').value = String(stages[activeSweepIdx].pos);
        playCursor += 1;
        renderSeqLab(true);
        return playCursor < stages.length;
      },
      describe: (idx, max) => {
        if (activeSweepIdx < 0) return '当前针位置 ' + $('msaNeedlePos').value + ' · 可开始距离扫描';
        const shown = Math.min(Math.max(idx, 1), max);
        const opts = currentSeqOpts();
        const stages = buildSweepStages(opts.seqLen, opts.windowSize);
        const st = stages[Math.max(0, Math.min(activeSweepIdx, stages.length - 1))];
        return '距离扫描 ' + shown + ' / ' + max + ' · ' + st.label;
      },
      stopOnContainer: $('msaSeqLab')
    });
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
