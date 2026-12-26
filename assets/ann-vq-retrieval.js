(function (root) {
  'use strict';

  const MODEL_ID = 'ann-vq-retrieval-v1';

  // Fixed synthetic scenario: Qinghe Bookstore (青禾书店) — 1 reader x 8 books.
  // Coordinates: x = technical/logical depth, y = narrative/humanistic warmth.
  // Reader vector is unit norm: 0.80^2 + 0.60^2 = 1.00.
  const READER = Object.freeze({
    id: 'U0',
    name: '林深（偏好硬核推理，也爱人文叙事）',
    vec: Object.freeze([0.80, 0.60])
  });

  // 3 offline VQ codebook centroids (fixed initial snapshot)
  const INITIAL_CENTROIDS = Object.freeze([
    Object.freeze({ id: 'A', name: '桶 A · 硬核技术与推理区', vec: Object.freeze([0.95, 0.15]), color: '#3866d9', soft: '#edf2ff' }),
    Object.freeze({ id: 'B', name: '桶 B · 热门通识与故事区', vec: Object.freeze([0.40, 0.80]), color: '#b96532', soft: '#fff5e9' }),
    Object.freeze({ id: 'C', name: '桶 C · 艺术随笔与生活区', vec: Object.freeze([0.10, 0.90]), color: '#188778', soft: '#eaf6f2' })
  ]);

  // 8 books: exact scores = u·v_i + bias are all strictly distinct.
  // Exact Top-2 = [A2 (1.000), B1 (0.988)].
  // VQ Coarse (u·c_k + bias): B1(0.96) > A1(0.93) > A4(0.92) > B2(0.91) > A3(0.89) > A2(0.87) > C1(0.72) > C2(0.66).
  // Notice: A2 is exact #1, but drops to coarse #6 due to quantization error + low static bias!
  const BOOKS = Object.freeze([
    Object.freeze({ id: 'A1', title: '算法导论精讲', vec: Object.freeze([0.98, 0.10]), bias: 0.08, initialBucket: 'A', hnswMaxLayer: 1 }),
    Object.freeze({ id: 'A2', title: '认知与推理：隐秘的规律', vec: Object.freeze([0.85, 0.50]), bias: 0.02, initialBucket: 'A', hnswMaxLayer: 0 }),
    Object.freeze({ id: 'A3', title: '编译原理图解', vec: Object.freeze([0.95, 0.14]), bias: 0.04, initialBucket: 'A', hnswMaxLayer: 0 }),
    Object.freeze({ id: 'A4', title: '分布式系统笔记', vec: Object.freeze([0.99, 0.05]), bias: 0.07, initialBucket: 'A', hnswMaxLayer: 2 }),
    Object.freeze({ id: 'B1', title: '人类简史插画版', vec: Object.freeze([0.45, 0.78]), bias: 0.16, initialBucket: 'B', hnswMaxLayer: 0 }),
    Object.freeze({ id: 'B2', title: '世界咖啡馆漫谈', vec: Object.freeze([0.35, 0.72]), bias: 0.11, initialBucket: 'B', hnswMaxLayer: 1 }),
    Object.freeze({ id: 'C1', title: '京都四季手账', vec: Object.freeze([0.15, 0.88]), bias: 0.10, initialBucket: 'C', hnswMaxLayer: 0 }),
    Object.freeze({ id: 'C2', title: '阳台植物图鉴', vec: Object.freeze([0.05, 0.92]), bias: 0.04, initialBucket: 'C', hnswMaxLayer: 2 })
  ]);

  // Deterministic offline HNSW multi-layer adjacency lists (entry point: C2 on Layer 2).
  // Built from geometric proximity with max degree M_0 = 3 on Layer 0 and M = 2 on upper layers.
  const HNSW_GRAPH = Object.freeze({
    entryId: 'C2',
    topLayer: 2,
    layers: Object.freeze({
      2: Object.freeze({
        C2: Object.freeze(['A4']),
        A4: Object.freeze(['C2'])
      }),
      1: Object.freeze({
        C2: Object.freeze(['B2', 'A4']),
        B2: Object.freeze(['C2', 'A1']),
        A4: Object.freeze(['C2', 'A1']),
        A1: Object.freeze(['A4', 'B2'])
      }),
      0: Object.freeze({
        A1: Object.freeze(['A4', 'A3']),
        A4: Object.freeze(['A1', 'A3']),
        A3: Object.freeze(['A1', 'A4', 'A2']),
        A2: Object.freeze(['A3', 'B1']),
        B1: Object.freeze(['B2', 'A2', 'C1']),
        B2: Object.freeze(['B1', 'C1', 'C2']),
        C1: Object.freeze(['C2', 'B2', 'B1']),
        C2: Object.freeze(['C1', 'B2'])
      })
    })
  });

  const BOOK_BY_ID = Object.freeze(Object.fromEntries(BOOKS.map(b => [b.id, b])));
  const CENTROID_BY_ID = Object.freeze(Object.fromEntries(INITIAL_CENTROIDS.map(c => [c.id, c])));

  function dot(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) {
      throw new RangeError('向量必须为等长非空数组');
    }
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += Number(a[i]) * Number(b[i]);
    return sum;
  }

  function sqDist(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) {
      throw new RangeError('向量必须为等长非空数组');
    }
    let sum = 0;
    for (let i = 0; i < a.length; i++) {
      const d = Number(a[i]) - Number(b[i]);
      sum += d * d;
    }
    return sum;
  }

  function sigmoid(x) {
    return 1 / (1 + Math.exp(-x));
  }

  function exactScore(book, readerVec = READER.vec) {
    return dot(readerVec, book.vec) + book.bias;
  }

  function runExactScan(k = 2) {
    const topK = Number(k);
    if (!Number.isInteger(topK) || topK < 1 || topK > BOOKS.length) {
      throw new RangeError('K 必须为 1 到 ' + BOOKS.length + ' 的整数');
    }
    const ranked = BOOKS.map(book => ({
      ...book,
      dotScore: dot(READER.vec, book.vec),
      exactScore: exactScore(book, READER.vec)
    })).sort((a, b) => (b.exactScore - a.exactScore) || a.id.localeCompare(b.id));
    return {
      k: topK,
      ranked,
      topK: ranked.slice(0, topK),
      evalCount: BOOKS.length
    };
  }

  function recallAtK(returnedIds, exactTopIds) {
    if (!Array.isArray(exactTopIds) || exactTopIds.length === 0) {
      throw new RangeError('精确 Top-K 基准不能为空');
    }
    const exactSet = new Set(exactTopIds);
    const uniqueReturned = [...new Set(returnedIds)];
    const hits = uniqueReturned.filter(id => exactSet.has(id)).length;
    return {
      hits,
      total: exactSet.size,
      recall: hits / exactSet.size
    };
  }

  // Faithful deterministic HNSW search (Malkov & Yashunin Algorithm 2 & 5):
  // Upper layers (L=2, L=1): greedy ef=1 descent to find entry point for Layer 0.
  // Layer 0: best-first candidate queue with result beam width = efSearch.
  function runHnswSearch(rawOpts = {}) {
    const efSearch = Number(rawOpts.efSearch === undefined ? 2 : rawOpts.efSearch);
    const k = Number(rawOpts.k === undefined ? 2 : rawOpts.k);
    if (!Number.isInteger(efSearch) || efSearch < 1 || efSearch > BOOKS.length) {
      throw new RangeError('efSearch 必须为 1 到 ' + BOOKS.length + ' 的整数');
    }
    if (!Number.isInteger(k) || k < 1 || k > BOOKS.length) {
      throw new RangeError('K 必须为 1 到 ' + BOOKS.length + ' 的整数');
    }

    const scoreMap = {};
    const steps = [];
    const allEvaluated = new Set();
    let evalCalls = 0;

    function scoreNode(id) {
      if (!allEvaluated.has(id)) {
        allEvaluated.add(id);
        scoreMap[id] = exactScore(BOOK_BY_ID[id]);
        evalCalls += 1;
      }
      return scoreMap[id];
    }

    let admissions = 0;
    function record(step) {
      if (step.admitted) admissions += step.admitted.length;
      steps.push({ ...step, evalCalls, admissions });
    }

    let currId = HNSW_GRAPH.entryId;
    let currScore = scoreNode(currId);
    record({
      phase: 'entry',
      layer: 2,
      activeId: currId,
      fromId: null,
      checked: [],
      beam: [currId],
      note: '从顶层 Layer 2 入口点 ' + currId + '（精确分 ' + currScore.toFixed(3) + '）出发，先做高层大步跳。'
    });

    // Greedy descent on Layer 2 and Layer 1
    for (let layer = HNSW_GRAPH.topLayer; layer >= 1; layer--) {
      const adj = HNSW_GRAPH.layers[layer];
      let improved = true;
      while (improved) {
        improved = false;
        const neighbors = adj[currId] || [];
        let bestId = currId;
        let bestScore = currScore;
        const checked = [];
        for (const nb of neighbors) {
          const s = scoreNode(nb);
          checked.push({ id: nb, score: s });
          if (s > bestScore) {
            bestScore = s;
            bestId = nb;
          }
        }
        if (bestId !== currId) {
          const prevId = currId;
          currId = bestId;
          currScore = bestScore;
          improved = true;
          record({
            phase: 'upper-hop',
            layer,
            activeId: currId,
            fromId: prevId,
            checked,
            beam: [currId],
            note: 'Layer ' + layer + ' 贪心大步跳：' + prevId + ' → ' + currId + '（分值升至 ' + currScore.toFixed(3) + '）。'
          });
        } else {
          record({
            phase: 'descend',
            layer,
            activeId: currId,
            fromId: currId,
            checked,
            beam: [currId],
            note: 'Layer ' + layer + ' 在 ' + currId + '（' + currScore.toFixed(3) + '）达局部最优，落入 Layer ' + (layer - 1) + '。'
          });
        }
      }
    }

    // Layer 0 beam search (Algorithm 2: SEARCH-LAYER)
    const adj0 = HNSW_GRAPH.layers[0];
    const visited = new Set([currId]);
    let candidates = [{ id: currId, score: currScore }];
    let beam = [{ id: currId, score: currScore }];

    function sortDesc(list) {
      list.sort((a, b) => (b.score - a.score) || a.id.localeCompare(b.id));
    }

    while (candidates.length > 0) {
      sortDesc(candidates);
      sortDesc(beam);
      const current = candidates.shift();
      const worstBeamScore = beam[beam.length - 1].score;
      if (beam.length >= efSearch && current.score < worstBeamScore) {
        break;
      }

      const neighbors = adj0[current.id] || [];
      const newlyChecked = [];
      const admitted = [];
      const pruned = [];

      for (const nb of neighbors) {
        if (visited.has(nb)) continue;
        visited.add(nb);
        const s = scoreNode(nb);
        newlyChecked.push({ id: nb, score: s });
        sortDesc(beam);
        const worst = beam[beam.length - 1].score;
        if (beam.length < efSearch || s > worst) {
          candidates.push({ id: nb, score: s });
          beam.push({ id: nb, score: s });
          sortDesc(beam);
          if (beam.length > efSearch) beam = beam.slice(0, efSearch);
          admitted.push(nb);
        } else {
          pruned.push(nb);
        }
      }

      const detailParts = [];
      if (newlyChecked.length === 0) {
        detailParts.push('邻居均已访问');
      } else {
        if (admitted.length) detailParts.push('入队 ' + admitted.join('、'));
        if (pruned.length) detailParts.push('因队列宽度 efSearch=' + efSearch + ' 剪枝 ' + pruned.join('、'));
      }

      record({
        phase: 'layer0-expand',
        layer: 0,
        activeId: current.id,
        fromId: current.id,
        checked: newlyChecked,
        admitted,
        pruned,
        beam: beam.map(x => x.id),
        note: 'Layer 0 展开 ' + current.id + '（' + current.score.toFixed(3) + '）：' + detailParts.join('；') + '。当前候选集：[' + beam.map(x => x.id).join(', ') + ']。'
      });
    }

    sortDesc(beam);
    const returned = beam.slice(0, k).map(x => ({ ...BOOK_BY_ID[x.id], exactScore: x.score }));
    const exact = runExactScan(k);
    const exactTopIds = exact.topK.map(x => x.id);
    const rec = recallAtK(returned.map(x => x.id), exactTopIds);

    return {
      efSearch,
      k,
      entryId: HNSW_GRAPH.entryId,
      layer0EntryId: currId,
      steps,
      visitedIds: [...allEvaluated],
      evalCalls,
      beam: beam.map(x => ({ ...BOOK_BY_ID[x.id], exactScore: x.score })),
      returned,
      exactTopIds,
      recall: rec
    };
  }

  // Assign each book to nearest centroid, optionally with load-balancing penalty.
  function assignBuckets(books = BOOKS, centroids = INITIAL_CENTROIDS, loadBalanceLambda = 0) {
    const lambda = Number(loadBalanceLambda);
    if (!Number.isFinite(lambda) || lambda < 0 || lambda > 2) {
      throw new RangeError('负载均衡系数 λ 须在 [0, 2] 之间');
    }

    // First pass: pure nearest L2 distance
    const rawAssignments = {};
    const rawCounts = Object.fromEntries(centroids.map(c => [c.id, 0]));
    const distances = {};

    for (const book of books) {
      let best = null;
      const distByBucket = {};
      for (const c of centroids) {
        const d2 = sqDist(book.vec, c.vec);
        distByBucket[c.id] = d2;
        if (!best || d2 < best.d2) best = { id: c.id, d2 };
      }
      distances[book.id] = distByBucket;
      rawAssignments[book.id] = best.id;
      rawCounts[best.id] += 1;
    }

    if (lambda === 0) {
      return {
        lambda,
        assignments: rawAssignments,
        counts: rawCounts,
        distances,
        movedBooks: []
      };
    }

    // Load-balanced routing: penalized cost = d2(v, c_k) + lambda * (rawShare_k - 1/K)
    const targetShare = 1 / centroids.length;
    const balancedAssignments = {};
    const balancedCounts = Object.fromEntries(centroids.map(c => [c.id, 0]));
    const movedBooks = [];

    for (const book of books) {
      let best = null;
      for (const c of centroids) {
        const share = rawCounts[c.id] / books.length;
        const cost = distances[book.id][c.id] + lambda * (share - targetShare);
        if (!best || cost < best.cost) best = { id: c.id, cost };
      }
      balancedAssignments[book.id] = best.id;
      balancedCounts[best.id] += 1;
      if (best.id !== rawAssignments[book.id]) {
        movedBooks.push({ id: book.id, from: rawAssignments[book.id], to: best.id });
      }
    }

    return {
      lambda,
      assignments: balancedAssignments,
      counts: balancedCounts,
      rawCounts,
      distances,
      movedBooks
    };
  }

  // Single-step VQ training demonstration:
  // 1) Item vector + static bias updated by positive click gradient (logistic loss on A2).
  // 2) Codebook centroid updated separately via EMA toward bucket item mean.
  // 3) Load-balancing check against bucket collapse.
  function runVqTrainingStep(rawOpts = {}) {
    const clickedId = rawOpts.clickedId || 'A2';
    const lr = Number(rawOpts.lr === undefined ? 0.10 : rawOpts.lr);
    const emaBeta = Number(rawOpts.emaBeta === undefined ? 0.80 : rawOpts.emaBeta);
    const loadBalanceLambda = Number(rawOpts.loadBalanceLambda === undefined ? 0.80 : rawOpts.loadBalanceLambda);

    if (!BOOK_BY_ID[clickedId]) throw new RangeError('未知物品 ID: ' + clickedId);
    if (!Number.isFinite(lr) || lr <= 0 || lr > 1) throw new RangeError('学习率 η 须在 (0, 1] 之间');
    if (!Number.isFinite(emaBeta) || emaBeta < 0 || emaBeta >= 1) throw new RangeError('EMA 衰减系数 β 须在 [0, 1) 之间');
    if (!Number.isFinite(loadBalanceLambda) || loadBalanceLambda < 0 || loadBalanceLambda > 2) {
      throw new RangeError('负载均衡系数 λ 须在 [0, 2] 之间');
    }

    const book = BOOK_BY_ID[clickedId];
    const scoreBefore = exactScore(book, READER.vec);
    const probClick = sigmoid(scoreBefore);
    const residual = probClick - 1; // positive click y = 1 => dL/ds = sigmoid(s) - 1 < 0

    const gradVec = [residual * READER.vec[0], residual * READER.vec[1]];
    const gradBias = residual;

    const updatedVec = [
      book.vec[0] - lr * gradVec[0],
      book.vec[1] - lr * gradVec[1]
    ];
    const updatedBias = book.bias - lr * gradBias;

    const updatedBooks = BOOKS.map(b => b.id === clickedId
      ? { ...b, vec: updatedVec, bias: updatedBias }
      : { ...b, vec: [...b.vec] });

    // Compute Bucket A (or clicked bucket) mean before/after and apply EMA to that centroid
    const targetBucketId = book.initialBucket;
    const bucketMembers = updatedBooks.filter(b => b.initialBucket === targetBucketId);
    const bucketMean = [
      bucketMembers.reduce((s, b) => s + b.vec[0], 0) / bucketMembers.length,
      bucketMembers.reduce((s, b) => s + b.vec[1], 0) / bucketMembers.length
    ];
    const oldCentroid = CENTROID_BY_ID[targetBucketId];
    const newCentroidVec = [
      emaBeta * oldCentroid.vec[0] + (1 - emaBeta) * bucketMean[0],
      emaBeta * oldCentroid.vec[1] + (1 - emaBeta) * bucketMean[1]
    ];

    const rawRouting = assignBuckets(BOOKS, INITIAL_CENTROIDS, 0);
    const balancedRouting = assignBuckets(BOOKS, INITIAL_CENTROIDS, loadBalanceLambda);

    return {
      clickedId,
      lr,
      emaBeta,
      scoreBefore,
      probClick,
      residual,
      oldVec: [...book.vec],
      updatedVec,
      oldBias: book.bias,
      updatedBias,
      targetBucketId,
      bucketMean,
      oldCentroidVec: [...oldCentroid.vec],
      newCentroidVec,
      rawCounts: rawRouting.counts,
      balancedCounts: balancedRouting.counts,
      movedBooks: balancedRouting.movedBooks
    };
  }

  // Pure EMA helper for formula verification / exercises
  function emaCentroidUpdate(oldCentroid, bucketMean, beta) {
    if (!Number.isFinite(beta) || beta < 0 || beta > 1) throw new RangeError('EMA 系数 β 须在 [0, 1] 之间');
    if (oldCentroid.length !== bucketMean.length || oldCentroid.length === 0) throw new RangeError('向量维度不匹配');
    return oldCentroid.map((v, idx) => beta * v + (1 - beta) * bucketMean[idx]);
  }

  // Online two-stage VQ Serving:
  // Stage 1: Compute K=3 dot products u·c_k, add stored offline bias (if enabled), pick top-C coarse candidates across all buckets.
  // Stage 2: Compute exact u·v_i + b_i ONLY on those C candidates, return final Top-K.
  function runVqServing(rawOpts = {}) {
    const coarseBudget = Number(rawOpts.coarseBudget === undefined ? 4 : rawOpts.coarseBudget);
    const useBias = rawOpts.useBias === undefined ? true : Boolean(rawOpts.useBias);
    const k = Number(rawOpts.k === undefined ? 2 : rawOpts.k);

    if (!Number.isInteger(coarseBudget) || coarseBudget < 1 || coarseBudget > BOOKS.length) {
      throw new RangeError('粗选预算 C 必须为 1 到 ' + BOOKS.length + ' 的整数');
    }
    if (!Number.isInteger(k) || k < 1 || k > BOOKS.length) {
      throw new RangeError('K 必须为 1 到 ' + BOOKS.length + ' 的整数');
    }

    const centroidDots = Object.fromEntries(
      INITIAL_CENTROIDS.map(c => [c.id, dot(READER.vec, c.vec)])
    );

    const routing = assignBuckets(BOOKS, INITIAL_CENTROIDS, 0);

    const coarseAll = BOOKS.map(book => {
      const bucketId = routing.assignments[book.id];
      const bucketDot = centroidDots[bucketId];
      const coarseScore = bucketDot + (useBias ? book.bias : 0);
      const exactDot = dot(READER.vec, book.vec);
      const exactFull = exactDot + book.bias;
      return {
        ...book,
        bucketId,
        bucketDot,
        coarseScore,
        exactDot,
        exactScore: exactFull,
        quantError: exactDot - bucketDot
      };
    }).sort((a, b) => (b.coarseScore - a.coarseScore) || a.id.localeCompare(b.id));

    const coarsePool = coarseAll.slice(0, coarseBudget);
    const coarseDropped = coarseAll.slice(coarseBudget);
    const coarseIds = new Set(coarsePool.map(x => x.id));

    const stage2Ranked = coarsePool.slice().sort((a, b) => (b.exactScore - a.exactScore) || a.id.localeCompare(b.id));
    const finalTopK = stage2Ranked.slice(0, k);

    const exact = runExactScan(k);
    const exactTopIds = exact.topK.map(x => x.id);
    const rec = recallAtK(finalTopK.map(x => x.id), exactTopIds);

    return {
      coarseBudget,
      useBias,
      k,
      centroidDots,
      coarseAll,
      coarsePool,
      coarseDropped,
      coarseIds,
      stage2Ranked,
      finalTopK,
      exactTopIds,
      recall: rec,
      onlineOps: {
        centroidDots: INITIAL_CENTROIDS.length,
        exactRescores: coarsePool.length,
        totalDotProducts: INITIAL_CENTROIDS.length + coarsePool.length
      },
      a2CoarseRank: coarseAll.findIndex(x => x.id === 'A2') + 1,
      a2SurvivedCoarse: coarseIds.has('A2')
    };
  }

  // Detective case specification for "精确第 1 名 A2 去哪了？"
  const DETECTIVE_CASE = Object.freeze({
    symptom: '默认 VQ 在线两阶段检索配置（粗选预算 C = 4、静态偏置开启、离线索引版本 v1 已同步）下，最终返回 Top-2 = [B1, A1]，精确第 1 名 A2（总分 1.000）彻底消失！',
    correctHypothesis: 'vq-coarse-cutoff',
    hypotheses: Object.freeze([
      Object.freeze({
        id: 'fine-score-bug',
        label: '假设 A：精向量模型打分出错，模型低估了 A2',
        verdict: '已排除。直接用当前精向量对 A2 打分：u·v_A2 + b_A2 = 0.98 + 0.02 = 1.000，高居全库第 1 名。模型本身没有看走眼。'
      }),
      Object.freeze({
        id: 'hnsw-ef-small',
        label: '假设 B：HNSW 图检索的 efSearch 设得太小导致早停',
        verdict: '已排除。故障日志来自 VQ 倒排两阶段 Serving 链路，而不是 HNSW 图检索链路（不过你也可以切到 HNSW 模式观察 efSearch=2 确实会剪枝桥接点 A3）。'
      }),
      Object.freeze({
        id: 'vq-coarse-cutoff',
        label: '假设 C：VQ 跨桶粗选预算 C = 4 截断——量化误差叠加低偏置把 A2 挤到粗选第 6 名',
        verdict: '命中根因！A2 在桶 A 边缘，桶中心点积 u·c_A = 0.85 比真实点积 0.98 少了 0.13；加上 A2 静态偏置仅 0.02，粗选分 0.87 排在第 6（被高偏置 B1、B2 等挤出前 4），根本没进入精排重算！'
      }),
      Object.freeze({
        id: 'stale-index',
        label: '假设 D：离线索引过期未重建，A2 根本不在倒排表里',
        verdict: '已排除。核对离线快照 v1，A2 已正确写入桶 A 的倒排列表，且与当前模型版本号一致。'
      })
    ]),
    evidenceSteps: Object.freeze([
      Object.freeze({
        step: 1,
        title: '证据 1 · 离线倒排表与精向量核对',
        detail: '核查离线快照 v1：A2 在桶 A 倒排表中，未缺失、未过期；用当前精向量算得 u·v_A2 + b_A2 = 0.80×0.85 + 0.60×0.50 + 0.02 = 1.000（全库第 1）。排除“模型打分出错”与“索引过期”。'
      }),
      Object.freeze({
        step: 2,
        title: '证据 2 · 在线链路确认',
        detail: '请求走的是 VQ 两阶段检索（3 次桶心点积 + 跨桶粗选 C = 4 + 精向量重排），并非 HNSW 图检索，排除 HNSW 参数因素。'
      }),
      Object.freeze({
        step: 3,
        title: '证据 3 · 阶段 1 跨桶粗选排序日志',
        detail: '粗选得分：B1(0.96) > A1(0.93) > A4(0.92) > B2(0.91) > A3(0.89) > A2(0.87)。桶 B 的 B1/B2 虽桶心分较低（0.80），但凭高静态偏置先入围；A2 掉到第 6，在 C = 4 处被截断淘汰！'
      })
    ])
  });

  const VQ_ANIM_STAGES = Object.freeze([
    Object.freeze({ id: 'init', label: '① 离线初始空间（8 本书 + 3 桶心）' }),
    Object.freeze({ id: 'item-grad', label: '② 点击梯度更新物品向量与偏置' }),
    Object.freeze({ id: 'ema-lb', label: '③ EMA 与独立负载试算' }),
    Object.freeze({ id: 'build-inv', label: '④ 离线建库写倒排表（桶号 + bias）' }),
    Object.freeze({ id: 'online-serve', label: '⑤ 在线两阶段 Serving（粗选 C → 重排）' })
  ]);

  const API = {
    MODEL_ID,
    READER,
    INITIAL_CENTROIDS,
    BOOKS,
    HNSW_GRAPH,
    DETECTIVE_CASE,
    VQ_ANIM_STAGES,
    dot,
    sqDist,
    sigmoid,
    exactScore,
    runExactScan,
    recallAtK,
    runHnswSearch,
    assignBuckets,
    runVqTrainingStep,
    emaCentroidUpdate,
    runVqServing
  };

  root.AnnVqRetrievalLab = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;

  if (typeof document === 'undefined' || !document.getElementById('annVqLab')) return;

  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Lab UI state
  let activeMode = 'exact'; // 'exact' | 'hnsw' | 'vq'
  let hnswStepIdx = 0;
  let vqStageIdx = 4; // default show full online two-stage serving
  let playCursor = 0;
  let player = null;
  let selectedHypothesis = null;
  let revealedEvidenceCount = 0;

  // Map 2D coordinates [0..1.10, 0..1.05] into left SVG plot area x:[56..470], y:[292..46]
  function mapX(x) { return Math.round(56 + (x / 1.12) * 410); }
  function mapY(y) { return Math.round(292 - (y / 1.06) * 246); }

  function renderMainSvg(state) {
    const { mode, exact, hnsw, hnswStep, vqServe, vqTrain, vqStage } = state;
    const parts = [];

    parts.push('<svg viewBox="0 0 780 344" role="img" aria-label="青禾书店 8 本书向量空间与检索路径动态示意图">');
    parts.push('<defs><clipPath id="c13PlotClip"><rect x="56" y="44" width="414" height="248"/></clipPath></defs>');
    parts.push('<rect x="0" y="0" width="780" height="344" rx="8" fill="#f8faff" stroke="#dae3ed"/>');

    const training = mode === 'vq' && ['init', 'item-grad', 'ema-lb'].includes(vqStage.id);
    const preview = training && vqStage.id === 'ema-lb';
    function bucketOf(book) {
      const move = preview && vqTrain.movedBooks.find(row => row.id === book.id);
      return move ? move.to : book.initialBucket;
    }

    // Left panel: 2D interest map
    parts.push('<rect x="16" y="16" width="474" height="312" rx="8" fill="#ffffff" stroke="#d5e0ee"/>');
    parts.push('<text x="28" y="36" font-size="13" font-weight="700" fill="#23364b">青禾书店 2D 兴趣空间（1 位读者 U0 × 8 本书）</text>');

    // Axes
    parts.push('<line x1="56" y1="292" x2="466" y2="292" stroke="#cbd7e6" stroke-width="1.2"/>');
    parts.push('<line x1="56" y1="292" x2="56" y2="46" stroke="#cbd7e6" stroke-width="1.2"/>');
    parts.push('<text x="260" y="314" text-anchor="middle" font-size="11" fill="#65788c">x：硬核技术与推理深度 →</text>');
    parts.push('<text x="34" y="170" text-anchor="middle" font-size="11" fill="#65788c" transform="rotate(-90 34 170)">y：人文与故事共鸣 →</text>');

    // Light grid lines
    for (const g of [0.25, 0.5, 0.75, 1.0]) {
      const gx = mapX(g);
      const gy = mapY(g);
      parts.push('<line x1="' + gx + '" y1="50" x2="' + gx + '" y2="292" stroke="#eef3f9" stroke-dasharray="3 3"/>');
      parts.push('<line x1="56" y1="' + gy + '" x2="466" y2="' + gy + '" stroke="#eef3f9" stroke-dasharray="3 3"/>');
    }

    // Mode-specific background overlays
    if (mode === 'vq') {
      // Draw bucket clusters & centroids clipped cleanly inside the 2D plot box
      const bucketRadius = { A: 86, B: 54, C: 48 };
      parts.push('<g clip-path="url(#c13PlotClip)">');
      for (const c of INITIAL_CENTROIDS) {
        const cx = mapX(c.vec[0]);
        const cy = mapY(c.vec[1]);
        parts.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + bucketRadius[c.id] + '" fill="' + c.soft + '" fill-opacity="0.65" stroke="' + c.color + '" stroke-dasharray="5 4" stroke-opacity="0.55"/>');
      }
      parts.push('</g>');
      // Dashed lines from each book to its bucket centroid
      for (const b of BOOKS) {
        const c = CENTROID_BY_ID[bucketOf(b)];
        parts.push('<line x1="' + mapX(b.vec[0]) + '" y1="' + mapY(b.vec[1]) + '" x2="' + mapX(c.vec[0]) + '" y2="' + mapY(c.vec[1]) + '" stroke="' + c.color + '" stroke-width="1" stroke-opacity="0.4" stroke-dasharray="3 3"/>');
      }
      // Draw centroids as diamond markers with non-overlapping label positions
      const centroidLabelPos = {
        A: { dx: -10, dy: -16, anchor: 'end' },
        B: { dx: 0, dy: -14, anchor: 'middle' },
        C: { dx: 4, dy: 26, anchor: 'start' }
      };
      for (const c of INITIAL_CENTROIDS) {
        const cx = mapX(c.vec[0]);
        const cy = mapY(c.vec[1]);
        const lp = centroidLabelPos[c.id];
        parts.push('<polygon points="' + cx + ',' + (cy - 7) + ' ' + (cx + 7) + ',' + cy + ' ' + cx + ',' + (cy + 7) + ' ' + (cx - 7) + ',' + cy + '" fill="' + c.color + '" stroke="#ffffff" stroke-width="1.5"/>');
        parts.push('<text x="' + (cx + lp.dx) + '" y="' + (cy + lp.dy) + '" text-anchor="' + lp.anchor + '" font-size="11" font-weight="700" fill="' + c.color + '">桶心 c_' + c.id + '</text>');
      }
      // If in VQ training EMA stage, show centroid A movement arrow and A2 gradient arrow
      if (vqStage.id === 'item-grad' || vqStage.id === 'ema-lb') {
        const a2OldX = mapX(vqTrain.oldVec[0]);
        const a2OldY = mapY(vqTrain.oldVec[1]);
        const a2NewX = mapX(vqTrain.updatedVec[0]);
        const a2NewY = mapY(vqTrain.updatedVec[1]);
        parts.push('<line x1="' + a2OldX + '" y1="' + a2OldY + '" x2="' + a2NewX + '" y2="' + a2NewY + '" stroke="#188778" stroke-width="2.5"/>');
        parts.push('<circle cx="' + a2NewX + '" cy="' + a2NewY + '" r="4" fill="#188778"/>');
        parts.push('<text x="' + (a2NewX - 8) + '" y="' + (a2NewY - 12) + '" text-anchor="end" font-size="10" font-weight="700" fill="#176f60">点击梯度拉近 U0</text>');
      }
      if (vqStage.id === 'ema-lb') {
        const cOldX = mapX(vqTrain.oldCentroidVec[0]);
        const cOldY = mapY(vqTrain.oldCentroidVec[1]);
        const cNewX = mapX(vqTrain.newCentroidVec[0]);
        const cNewY = mapY(vqTrain.newCentroidVec[1]);
        parts.push('<line x1="' + cOldX + '" y1="' + cOldY + '" x2="' + cNewX + '" y2="' + cNewY + '" stroke="#3866d9" stroke-width="2.5"/>');
        parts.push('<circle cx="' + cNewX + '" cy="' + cNewY + '" r="4" fill="#3866d9"/>');
      }
    } else if (mode === 'hnsw') {
      // Draw Layer 0 edges lightly
      const drawn = new Set();
      for (const [uId, nbs] of Object.entries(HNSW_GRAPH.layers[0])) {
        for (const vId of nbs) {
          const key = uId < vId ? uId + '-' + vId : vId + '-' + uId;
          if (drawn.has(key)) continue;
          drawn.add(key);
          const bu = BOOK_BY_ID[uId];
          const bv = BOOK_BY_ID[vId];
          parts.push('<line x1="' + mapX(bu.vec[0]) + '" y1="' + mapY(bu.vec[1]) + '" x2="' + mapX(bv.vec[0]) + '" y2="' + mapY(bv.vec[1]) + '" stroke="#d4dfed" stroke-width="1.3"/>');
        }
      }
      // Draw Layer 2 highway edge dashed orange
      parts.push('<line x1="' + mapX(BOOK_BY_ID.C2.vec[0]) + '" y1="' + mapY(BOOK_BY_ID.C2.vec[1]) + '" x2="' + mapX(BOOK_BY_ID.A4.vec[0]) + '" y2="' + mapY(BOOK_BY_ID.A4.vec[1]) + '" stroke="#b96532" stroke-width="1.8" stroke-dasharray="6 4" stroke-opacity="0.7"/>');

      // Highlight traversed hops up to current hnswStepIdx
      for (let i = 1; i <= hnswStepIdx && i < hnsw.steps.length; i++) {
        const st = hnsw.steps[i];
        if (st.fromId && st.activeId && st.fromId !== st.activeId) {
          const bf = BOOK_BY_ID[st.fromId];
          const bt = BOOK_BY_ID[st.activeId];
          parts.push('<line x1="' + mapX(bf.vec[0]) + '" y1="' + mapY(bf.vec[1]) + '" x2="' + mapX(bt.vec[0]) + '" y2="' + mapY(bt.vec[1]) + '" stroke="#3866d9" stroke-width="2.6"/>');
        }
      }
      // Highlight currently checked edges from active node
      if (hnswStep && hnswStep.activeId && Array.isArray(hnswStep.checked)) {
        const ba = BOOK_BY_ID[hnswStep.fromId || hnswStep.activeId];
        for (const chk of hnswStep.checked) {
          const bt = BOOK_BY_ID[chk.id];
          const isAdmitted = Array.isArray(hnswStep.admitted) && hnswStep.admitted.includes(chk.id);
          const col = isAdmitted ? '#188778' : '#b96532';
          parts.push('<line x1="' + mapX(ba.vec[0]) + '" y1="' + mapY(ba.vec[1]) + '" x2="' + mapX(bt.vec[0]) + '" y2="' + mapY(bt.vec[1]) + '" stroke="' + col + '" stroke-width="2.2" stroke-dasharray="4 3"/>');
        }
      }
    } else {
      // Exact scan mode: lines from reader U0 to all 8 books
      const ux = mapX(READER.vec[0]);
      const uy = mapY(READER.vec[1]);
      for (const b of BOOKS) {
        const isTop = exact.topK.some(t => t.id === b.id);
        parts.push('<line x1="' + ux + '" y1="' + uy + '" x2="' + mapX(b.vec[0]) + '" y2="' + mapY(b.vec[1]) + '" stroke="' + (isTop ? '#188778' : '#d5e0ee') + '" stroke-width="' + (isTop ? '2' : '1') + '" stroke-dasharray="' + (isTop ? '' : '3 3') + '"/>');
      }
    }

    // Draw Reader U0
    const ux = mapX(READER.vec[0]);
    const uy = mapY(READER.vec[1]);
    parts.push('<circle cx="' + ux + '" cy="' + uy + '" r="9" fill="#23364b" stroke="#ffffff" stroke-width="2"/>');
    parts.push('<text x="' + ux + '" y="' + (uy - 13) + '" text-anchor="middle" font-size="11" font-weight="700" fill="#23364b">读者 U0 [0.80, 0.60]</text>');

    // Custom label offsets so zero overlap across all 8 books and 3 centroids
    const labelOffsets = {
      A1: { dx: 11, dy: 3, anchor: 'start' },
      A2: { dx: 12, dy: 4, anchor: 'start' },
      A3: { dx: -12, dy: 2, anchor: 'end' },
      A4: { dx: 11, dy: 8, anchor: 'start' },
      B1: { dx: 12, dy: 4, anchor: 'start' },
      B2: { dx: -11, dy: 14, anchor: 'end' },
      C1: { dx: 12, dy: 6, anchor: 'start' },
      C2: { dx: 0, dy: -13, anchor: 'middle' }
    };

    const showRanks = !training && (mode !== 'hnsw' || hnswStepIdx === hnsw.steps.length - 1);
    const exactTopSet = new Set(showRanks ? exact.topK.map(x => x.id) : []);
    const hnswBeamSet = new Set((hnswStep && hnswStep.beam) || []);
    const hnswActiveId = hnswStep ? hnswStep.activeId : null;

    // Draw 8 book points
    for (const b of BOOKS) {
      const bx = mapX(b.vec[0]);
      const by = mapY(b.vec[1]);
      let fill = '#65788c';
      let stroke = '#ffffff';
      let r = 6.5;

      if (mode === 'exact') {
        fill = exactTopSet.has(b.id) ? '#188778' : '#7b91ab';
        if (exactTopSet.has(b.id)) r = 8;
      } else if (mode === 'hnsw') {
        if (b.id === hnswActiveId) { fill = '#3866d9'; r = 8.5; stroke = '#1c3c8a'; }
        else if (hnswBeamSet.has(b.id)) { fill = '#188778'; r = 7.5; }
        else { fill = '#94a6bc'; }
      } else {
        const inCoarse = vqServe.coarseIds.has(b.id);
        const inFinal = vqServe.finalTopK.some(x => x.id === b.id);
        if (vqStage.id === 'online-serve') {
          if (inFinal) { fill = '#188778'; r = 8.5; }
          else if (inCoarse) { fill = '#3866d9'; r = 7; }
          else if (b.id === 'A2') { fill = '#c0392b'; r = 8; stroke = '#7f1d1d'; }
          else { fill = '#b2bfd0'; }
        } else {
          fill = CENTROID_BY_ID[bucketOf(b)].color;
          r = b.id === 'A2' ? 8 : 6.5;
        }
      }

      if (exactTopSet.has(b.id)) {
        parts.push('<circle cx="' + bx + '" cy="' + by + '" r="' + (r + 3.5) + '" fill="none" stroke="#188778" stroke-width="1.3" stroke-dasharray="2 2"/>');
      }
      parts.push('<circle cx="' + bx + '" cy="' + by + '" r="' + r + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.6"/>');
      const off = labelOffsets[b.id];
      const tagText = b.id + (!showRanks ? '' : b.id === 'A2' ? ' (真#1)' : b.id === 'B1' ? ' (真#2)' : '');
      parts.push('<text x="' + (bx + off.dx) + '" y="' + (by + off.dy) + '" text-anchor="' + off.anchor + '" font-size="11" font-weight="' + (exactTopSet.has(b.id) ? '700' : '500') + '" fill="#23364b">' + esc(tagText) + '</text>');
    }

    // Right panel: Mode-specific structured visualization
    parts.push('<rect x="504" y="16" width="260" height="312" rx="8" fill="#ffffff" stroke="#d5e0ee"/>');
    if (mode === 'exact') {
      parts.push('<text x="518" y="38" font-size="13" font-weight="700" fill="#23364b">暴力精确扫描（全量 8/8）</text>');
      parts.push('<text x="518" y="56" font-size="11" fill="#65788c">公式：score = u·v_i + bias_i</text>');
      exact.ranked.forEach((item, idx) => {
        const y = 76 + idx * 30;
        const barW = Math.max(8, Math.round(item.exactScore * 136));
        const isTop = idx < 2;
        parts.push('<text x="518" y="' + (y + 12) + '" font-size="11" font-weight="' + (isTop ? '700' : '500') + '" fill="' + (isTop ? '#176f60' : '#405a76') + '">#' + (idx + 1) + ' ' + item.id + '</text>');
        parts.push('<rect x="562" y="' + y + '" width="' + barW + '" height="15" rx="3" fill="' + (isTop ? '#188778' : '#b7c7dc') + '"/>');
        parts.push('<text x="' + (568 + barW) + '" y="' + (y + 12) + '" font-size="11" fill="#23364b">' + item.exactScore.toFixed(3) + '</text>');
      });
    } else if (mode === 'hnsw') {
      parts.push('<text x="518" y="38" font-size="13" font-weight="700" fill="#23364b">HNSW 三层索引结构（efSearch=' + hnsw.efSearch + '）</text>');
      const layerSpecs = [
        { layer: 2, y: 58, nodes: ['C2', 'A4'], label: 'Layer 2 · 顶层跳表' },
        { layer: 1, y: 138, nodes: ['C2', 'B2', 'A4', 'A1'], label: 'Layer 1 · 中层导航' },
        { layer: 0, y: 218, nodes: ['C2', 'C1', 'B2', 'B1', 'A2', 'A3', 'A1', 'A4'], label: 'Layer 0 · 底层全量细搜' }
      ];
      const activeLayer = hnswStep ? hnswStep.layer : 0;
      for (const ls of layerSpecs) {
        const isCurLayer = ls.layer === activeLayer;
        parts.push('<rect x="516" y="' + ls.y + '" width="236" height="66" rx="6" fill="' + (isCurLayer ? '#edf2ff' : '#f8faff') + '" stroke="' + (isCurLayer ? '#3866d9' : '#dae3ed') + '"/>');
        parts.push('<text x="526" y="' + (ls.y + 18) + '" font-size="11" font-weight="700" fill="' + (isCurLayer ? '#2c52a8' : '#55708d') + '">' + ls.label + '</text>');
        const stepX = Math.floor(216 / Math.max(ls.nodes.length, 1));
        ls.nodes.forEach((nid, i) => {
          const nx = 528 + i * stepX + Math.floor(stepX / 2) - 4;
          const ny = ls.y + 42;
          const isAct = isCurLayer && nid === hnswActiveId;
          const inBeam = ls.layer === 0 && hnswBeamSet.has(nid);
          const col = isAct ? '#3866d9' : inBeam ? '#188778' : '#ffffff';
          const txtCol = (isAct || inBeam) ? '#ffffff' : '#23364b';
          parts.push('<circle cx="' + nx + '" cy="' + ny + '" r="11" fill="' + col + '" stroke="' + (isAct ? '#1c3c8a' : '#8da3bf') + '"/>');
          parts.push('<text x="' + nx + '" y="' + (ny + 4) + '" text-anchor="middle" font-size="9" font-weight="700" fill="' + txtCol + '">' + nid + '</text>');
        });
      }
      parts.push('<text x="518" y="308" font-size="11" fill="#405a76">保留集：[' + ((hnswStep && hnswStep.beam.join(', ')) || '—') + '] · 访问 ' + hnswStep.evalCalls + '/8 书</text>');
    } else if (training) {
      parts.push('<text x="520" y="46" font-size="14" fill="#23364b">训练试算 · 尚未建库</text>');
      INITIAL_CENTROIDS.forEach((center, i) => {
        const members = BOOKS.filter(book => bucketOf(book) === center.id);
        parts.push(`<g transform="translate(520 ${80 + i * 63})">
          <text fill="${center.color}" font-size="12">桶 ${center.id} · ${members.map(book => book.id).join(' / ')}</text>
          <rect y="9" width="${members.length * 44}" height="14" rx="3" fill="${center.color}"/></g>`);
      });
      parts.push('<text x="520" y="293" font-size="12" fill="#405a76">建库与线上演示使用 v1（4/2/2）</text>');
    } else {
      parts.push('<text x="518" y="38" font-size="13" font-weight="700" fill="#23364b">v1 VQ 阶段 1 跨桶粗选排序（C=' + vqServe.coarseBudget + '）</text>');
      parts.push('<text x="518" y="56" font-size="11" fill="#65788c">' + (vqServe.useBias ? '粗选分 = u·c_桶 + bias_i' : '粗选分 = u·c_桶（已关闭偏置）') + '</text>');
      vqServe.coarseAll.forEach((item, idx) => {
        const y = 74 + idx * 29;
        const barW = Math.max(8, Math.round(item.coarseScore * 130));
        const survived = idx < vqServe.coarseBudget;
        const missedA2 = !survived && item.id === 'A2';
        const barCol = missedA2 ? '#c0392b' : survived ? '#3866d9' : '#c6d1df';
        parts.push('<text x="518" y="' + (y + 12) + '" font-size="11" font-weight="' + (missedA2 || item.id === 'A2' ? '700' : '500') + '" fill="' + (missedA2 ? '#9b2c2c' : '#23364b') + '">#' + (idx + 1) + ' ' + item.id + '</text>');
        parts.push('<rect x="562" y="' + y + '" width="' + barW + '" height="14" rx="3" fill="' + barCol + '"/>');
        parts.push('<text x="' + (567 + barW) + '" y="' + (y + 11) + '" font-size="10" fill="' + (missedA2 ? '#9b2c2c' : '#405a76') + '">' + item.coarseScore.toFixed(2) + (missedA2 ? ' 漏!' : '') + '</text>');
        if (idx === vqServe.coarseBudget - 1 && vqServe.coarseBudget < BOOKS.length) {
          const cutY = y + 21;
          parts.push('<line x1="514" y1="' + cutY + '" x2="754" y2="' + cutY + '" stroke="#c0392b" stroke-width="1.5" stroke-dasharray="5 3"/>');
        }
      });
      parts.push('<text x="518" y="314" font-size="10" fill="#65788c">红虚线 = 粗选截断线（仅线上方 C 本进入精排重算）</text>');
    }

    parts.push('</svg>');
    return parts.join('');
  }

  function renderDetective() {
    const hypHost = $('c13Hypotheses');
    const verdictEl = $('c13DetectiveVerdict');
    const evHost = $('c13DetectiveEvidence');
    if (!hypHost) return;

    hypHost.replaceChildren();
    DETECTIVE_CASE.hypotheses.forEach(h => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn c13-hyp-btn' + (selectedHypothesis === h.id ? ' primary' : '');
      btn.textContent = h.label;
      btn.setAttribute('aria-pressed', String(selectedHypothesis === h.id));
      btn.addEventListener('click', () => {
        selectedHypothesis = h.id;
        if (revealedEvidenceCount === 0) revealedEvidenceCount = 1;
        renderDetective();
      });
      hypHost.append(btn);
    });

    if (!selectedHypothesis) {
      $('c13NextEvidence').disabled = true;
      verdictEl.textContent = '先从上方 4 个假设中选择你的第一判断，系统会核验你的假设并逐层解锁排查证据。';
      verdictEl.dataset.state = 'pending';
      evHost.innerHTML = '';
      return;
    }

    const chosen = DETECTIVE_CASE.hypotheses.find(h => h.id === selectedHypothesis);
    const isRight = selectedHypothesis === DETECTIVE_CASE.correctHypothesis;
    verdictEl.textContent = (isRight ? '判断准确：' : '先核对证据再修正：') + chosen.verdict;
    verdictEl.dataset.state = isRight ? 'pass' : 'warn';

    const shown = DETECTIVE_CASE.evidenceSteps.slice(0, revealedEvidenceCount);
    const cardsHtml = shown.map(e =>
      '<div class="c13-ev-card"><strong>' + esc(e.title) + '</strong><p>' + esc(e.detail) + '</p></div>'
    ).join('');
    evHost.innerHTML = cardsHtml;

    const nextEvBtn = $('c13NextEvidence');
    if (nextEvBtn) {
      nextEvBtn.disabled = revealedEvidenceCount >= DETECTIVE_CASE.evidenceSteps.length;
      nextEvBtn.textContent = revealedEvidenceCount >= DETECTIVE_CASE.evidenceSteps.length
        ? '全部 3 层证据已展开'
        : '展开下一层证据（' + revealedEvidenceCount + '/3）';
    }
  }

  function renderLab(pulse) {
    const efSearch = Number($('c13EfSearch').value);
    const coarseBudget = Number($('c13CoarseC').value);
    const useBias = Boolean($('c13UseBias').checked);
    const lbLambda = Number($('c13LbLambda').value);

    $('c13EfSearchVal').textContent = String(efSearch);
    $('c13CoarseCVal').textContent = String(coarseBudget);
    $('c13LbLambdaVal').textContent = lbLambda.toFixed(2);

    const exact = runExactScan(2);
    const hnsw = runHnswSearch({ efSearch, k: 2 });
    const vqServe = runVqServing({ coarseBudget, useBias, k: 2 });
    const vqTrain = runVqTrainingStep({ clickedId: 'A2', lr: 0.10, emaBeta: 0.80, loadBalanceLambda: lbLambda });

    if (hnswStepIdx >= hnsw.steps.length) hnswStepIdx = hnsw.steps.length - 1;
    if (hnswStepIdx < 0) hnswStepIdx = 0;

    // Mode switch buttons
    const modePills = $('c13ModePills');
    if (modePills) {
      modePills.replaceChildren();
      const modes = [
        { id: 'exact', label: '模式 1 · 暴力精确 Top-2 基准' },
        { id: 'hnsw', label: '模式 2 · HNSW 建图与逐层检索' },
        { id: 'vq', label: '模式 3 · VQ 训练更新与两阶段 Serving' }
      ];
      modes.forEach(m => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'anim-stage-pill' + (activeMode === m.id ? ' active' : '');
        btn.textContent = m.label;
        btn.setAttribute('aria-pressed', String(activeMode === m.id));
        btn.addEventListener('click', () => {
          activeMode = m.id;
          if (activeMode === 'hnsw') {
            hnswStepIdx = hnsw.steps.length - 1;
            playCursor = hnsw.steps.length;
          } else if (activeMode === 'vq') {
            playCursor = vqStageIdx + 1;
          } else {
            playCursor = 0;
          }
          renderLab(true);
          if (player) player.sync();
        });
        modePills.append(btn);
      });
    }

    // Sub-stage pills for active mode
    const subPills = $('c13SubStagePills');
    if (subPills) {
      subPills.replaceChildren();
      if (activeMode === 'hnsw') {
        hnsw.steps.forEach((st, idx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'anim-stage-pill' + (idx === hnswStepIdx ? ' active' : idx < hnswStepIdx ? ' done' : '');
          btn.textContent = '步 ' + (idx + 1) + ' · L' + st.layer + ' ' + st.activeId;
          btn.addEventListener('click', () => {
            hnswStepIdx = idx;
            playCursor = idx + 1;
            renderLab(true);
            if (player) player.sync();
          });
          subPills.append(btn);
        });
      } else if (activeMode === 'vq') {
        VQ_ANIM_STAGES.forEach((st, idx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'anim-stage-pill' + (idx === vqStageIdx ? ' active' : idx < vqStageIdx ? ' done' : '');
          btn.textContent = st.label;
          btn.addEventListener('click', () => {
            vqStageIdx = idx;
            playCursor = idx + 1;
            renderLab(true);
            if (player) player.sync();
          });
          subPills.append(btn);
        });
      }
    }

    const hnswStep = hnsw.steps[hnswStepIdx];
    const vqStage = VQ_ANIM_STAGES[vqStageIdx];

    // Summary stats & explanation
    let title = '';
    let note = '';
    let top2Text = '';
    let recallText = '';
    let costText = '';
    let a2StatusText = '';
    let tableHtml = '';

    if (activeMode === 'exact') {
      title = '暴力精确扫描（Exact Scan · 固定真值基准）';
      note = '对全部 8 本书逐条计算完整精确分 u·v_i + bias_i，排序得到严格真值 Top-2 = [A2 (1.000), B1 (0.988)]。在千万级物料库里，全量扫描耗时随目录线性暴涨，因此需要 HNSW 或 VQ 做近似加速。';
      top2Text = exact.topK.map(x => x.id + ' (' + x.exactScore.toFixed(3) + ')').join('、');
      recallText = '100% (2/2 · 基准)';
      costText = '8 次精确向量点积';
      a2StatusText = '精确第 1 名（1.000）';
      tableHtml = '<div class="table-scroll"><table><thead><tr><th>精确排名</th><th>图书</th><th>向量 v_i</th><th>静态偏置</th><th>所属桶</th><th>u·v_i</th><th>精确总分</th></tr></thead><tbody>' +
        exact.ranked.map((item, idx) =>
          '<tr' + (idx < 2 ? ' class="c13-top-row"' : '') + '><td>#' + (idx + 1) + '</td><td><strong>' + esc(item.id) + '</strong> ' + esc(item.title) + '</td><td>[' + item.vec[0].toFixed(2) + ', ' + item.vec[1].toFixed(2) + ']</td><td>' + item.bias.toFixed(2) + '</td><td>桶 ' + item.initialBucket + '</td><td>' + item.dotScore.toFixed(3) + '</td><td><strong>' + item.exactScore.toFixed(3) + '</strong></td></tr>'
        ).join('') + '</tbody></table></div>';
    } else if (activeMode === 'hnsw') {
      title = 'HNSW 逐层检索（efSearch = ' + efSearch + ' · 第 ' + (hnswStepIdx + 1) + '/' + hnsw.steps.length + ' 步）';
      note = hnswStep.note;
      const finished = hnswStepIdx === hnsw.steps.length - 1;
      top2Text = hnsw.returned.map(x => x.id + ' (' + x.exactScore.toFixed(3) + ')').join('、');
      recallText = (hnsw.recall.recall * 100).toFixed(0) + '% (' + hnsw.recall.hits + '/' + hnsw.recall.total + ')';
      costText = `已打分 ${hnswStep.evalCalls}/8 · 底层新入队 ${hnswStep.admissions}`;
      a2StatusText = hnsw.returned.some(x => x.id === 'A2') ? '已命中精确 #1（通过 A3 桥接）' : '漏召回！需调大 efSearch ≥ 3';
      if (!finished) {
        top2Text = '搜索结束后排名';
        recallText = '待比较';
        a2StatusText = hnswStep.beam.includes('A2') ? '暂时保留' : '尚未入选';
      }
      tableHtml = '<div class="table-scroll"><table><thead><tr><th>步序</th><th>所在层</th><th>当前节点</th><th>累计新入队 / 打分</th><th>说明与队列变化</th></tr></thead><tbody>' +
        hnsw.steps.slice(0, hnswStepIdx + 1).map((st, idx) =>
          '<tr' + (idx === hnswStepIdx ? ' class="c13-active-row"' : '') + '><td>' + (idx + 1) + '</td><td>Layer ' + st.layer + '</td><td><strong>' + esc(st.activeId) + '</strong></td><td>' + st.admissions + ' / ' + st.evalCalls + '</td><td>' + esc(st.note) + '</td></tr>'
        ).join('') + '</tbody></table></div>';
    } else {
      title = '学习型 VQ 检索 · ' + vqStage.label;
      if (vqStage.id === 'init') {
        note = '离线初始状态：8 本书按最近 L2 距离分入 3 个码本桶（桶 A: 4 本，桶 B: 2 本，桶 C: 2 本）。注意桶 A 负载 50%，而 A2=[0.85, 0.50] 位于桶 A 靠近读者 U0 的边缘。';
      } else if (vqStage.id === 'item-grad') {
        note = '点击监督梯度更新：读者 U0 点击 A2 后，仅更新物品向量 v_A2（[' + vqTrain.oldVec.map(v => v.toFixed(2)).join(', ') + '] → [' + vqTrain.updatedVec.map(v => v.toFixed(3)).join(', ') + ']）与静态偏置 b_A2（' + vqTrain.oldBias.toFixed(2) + ' → ' + vqTrain.updatedBias.toFixed(3) + '），码本中心 c_A 保持不动！';
      } else if (vqStage.id === 'ema-lb') {
        const movedDesc = vqTrain.movedBooks.length
          ? '当负载系数 λ=' + lbLambda.toFixed(2) + ' 时，边界书 ' + vqTrain.movedBooks.map(m => m.id + '(' + m.from + '→' + m.to + ')').join('、') + ' 被均衡分配，桶负载从 4/2/2 变为 ' + vqTrain.balancedCounts.A + '/' + vqTrain.balancedCounts.B + '/' + vqTrain.balancedCounts.C + '。'
          : '当前 λ=' + lbLambda.toFixed(2) + ' 尚未触发重分桶（拖到 λ = 0.7 可看到大桶 A 的边界书被均衡移出，防止码本坍缩）。';
        note = '码本 EMA 缓慢跟随（β=0.80）：c_A 从 [' + vqTrain.oldCentroidVec.map(v => v.toFixed(2)).join(', ') + '] 挪向桶内均值，变为 [' + vqTrain.newCentroidVec.map(v => v.toFixed(3)).join(', ') + ']。另从 v1 原始物品和桶心独立试算负载，不沿用 EMA 结果。' + movedDesc;
      } else if (vqStage.id === 'build-inv') {
        note = '从本步起回到冻结的初始快照 v1（各桶书数 4 / 2 / 2；上一步的移动仅作单步训练演示）：按最近桶心记录每本书的桶号与静态偏置，写入 3 条倒排表（桶 A：A1 / A4 / A3 / A2；桶 B：B1 / B2；桶 C：C1 / C2），再发布给线上检索服务。';
      } else {
        note = '基于冻结快照 v1 执行在线两阶段 Serving：先只算 3 次桶心点积（u·c_A = 0.85, u·c_B = 0.80, u·c_C = 0.62），' + (useBias ? '加上静态偏置' : '不加静态偏置') + '跨桶粗选 Top-' + coarseBudget + '，再用完整向量重排取 Top-2。' +
          (vqServe.a2SurvivedCoarse ? '当前 C = ' + coarseBudget + ' 让 A2 顺利进入阶段 2 重排！' : '注意：A2 粗选仅排第 #' + vqServe.a2CoarseRank + '，在 C = ' + coarseBudget + ' 处被截断，漏掉了精确第 1 名！');
      }
      top2Text = vqServe.finalTopK.map(x => x.id + ' (' + x.exactScore.toFixed(3) + ')').join('、');
      recallText = (vqServe.recall.recall * 100).toFixed(0) + '% (' + vqServe.recall.hits + '/' + vqServe.recall.total + ')';
      costText = '3 次桶心 + ' + vqServe.onlineOps.exactRescores + ' 次精排重算';
      a2StatusText = vqServe.a2SurvivedCoarse ? '粗选 #' + vqServe.a2CoarseRank + ' 入围 → 精排 #1' : '粗选 #' + vqServe.a2CoarseRank + ' 被 C=' + coarseBudget + ' 截断！';
      tableHtml = '<div class="table-scroll"><table><thead><tr><th>粗选排位</th><th>图书</th><th>桶号</th><th>u·c_桶</th><th>静态 bias</th><th>阶段 1 粗选分</th><th>阶段 2 精确分</th><th>最终去向</th></tr></thead><tbody>' +
        vqServe.coarseAll.map((item, idx) => {
          const survived = idx < coarseBudget;
          const finalRank = vqServe.finalTopK.findIndex(x => x.id === item.id);
          const missedA2 = !survived && item.id === 'A2';
          const rowCls = missedA2 ? ' class="c13-drop-row"' : finalRank >= 0 ? ' class="c13-top-row"' : survived ? ' class="c13-pass-row"' : '';
          const status = finalRank >= 0 ? '最终 Top-' + (finalRank + 1) : survived ? '入围精排但落选' : (missedA2 ? '精确第 1 名被粗选截断！' : '阶段 1 截断');
          return '<tr' + rowCls + '><td>#' + (idx + 1) + '</td><td><strong>' + esc(item.id) + '</strong> ' + esc(item.title) + '</td><td>桶 ' + item.bucketId + '</td><td>' + item.bucketDot.toFixed(2) + '</td><td>' + item.bias.toFixed(2) + '</td><td><strong>' + item.coarseScore.toFixed(2) + '</strong></td><td>' + (survived ? item.exactScore.toFixed(3) : '未重算') + '</td><td>' + esc(status) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }

    if (activeMode === 'vq' && vqStageIdx < 4) {
      top2Text = '等待在线检索';
      recallText = '待比较';
      costText = '离线阶段';
      a2StatusText = vqStageIdx === 2 && vqTrain.movedBooks.some(row => row.id === 'A2')
        ? '试算移至 B，建库恢复 A' : '桶 A';
      tableHtml = '';
    }

    $('c13StageTitle').textContent = title;
    $('c13StageNote').textContent = note;
    $('c13StatTop2').textContent = top2Text;
    $('c13StatRecall').textContent = recallText;
    $('c13StatCost').textContent = costText;
    $('c13StatA2').textContent = a2StatusText;
    $('c13LiveSvg').innerHTML = renderMainSvg({ mode: activeMode, exact, hnsw, hnswStep, vqServe, vqTrain, vqStage });
    $('c13LiveTable').innerHTML = tableHtml;

    if (pulse) {
      const card = $('c13ReadoutCard');
      if (card && card.classList) {
        card.classList.remove('anim-pulse');
        void card.offsetWidth;
        card.classList.add('anim-pulse');
      }
    }
  }

  // Bind sliders and toggles
  ['c13EfSearch', 'c13CoarseC', 'c13UseBias', 'c13LbLambda'].forEach(id => {
    const el = $(id);
    if (!el) return;
    const onChange = () => {
      if (id === 'c13EfSearch') {
        activeMode = 'hnsw';
        const h = runHnswSearch({ efSearch: Number($('c13EfSearch').value), k: 2 });
        hnswStepIdx = h.steps.length - 1;
        playCursor = h.steps.length;
      } else if (id === 'c13CoarseC' || id === 'c13UseBias') {
        activeMode = 'vq';
        vqStageIdx = 4;
        playCursor = VQ_ANIM_STAGES.length;
      } else if (id === 'c13LbLambda') {
        activeMode = 'vq';
        vqStageIdx = 2;
        playCursor = 3;
      }
      renderLab(false);
      if (player) player.sync();
    };
    el.addEventListener('input', onChange);
    el.addEventListener('change', onChange);
  });

  const countFields = ['c13Joined', 'c13Scored', 'c13Hits'];
  for (const id of [...countFields, 'c13EfSearch']) {
    $(id).addEventListener('input', () => { $('c13CountResult').textContent = ''; });
  }
  $('c13CheckCounts').addEventListener('click', () => {
    const efSearch = Number($('c13EfSearch').value);
    const result = runHnswSearch({ efSearch, k: 2 });
    const expected = [result.steps.at(-1).admissions, result.evalCalls, result.recall.hits];
    const labels = ['新入队数', '去重打分数', '命中数'];
    const missed = labels.filter((_, i) => {
      const value = $(countFields[i]).value;
      return value === '' || Number(value) !== expected[i];
    });
    $('c13CountResult').textContent = `宽度 ${efSearch}，` +
      (missed.length ? `再核对${missed.join('、')}。` : '三项都正确。');
  });

  // Bind detective buttons
  const nextEvBtn = $('c13NextEvidence');
  if (nextEvBtn) {
    nextEvBtn.addEventListener('click', () => {
      if (selectedHypothesis && revealedEvidenceCount < DETECTIVE_CASE.evidenceSteps.length) {
        revealedEvidenceCount += 1;
        renderDetective();
      }
    });
  }

  const replayFixBtn = $('c13ReplayFix');
  if (replayFixBtn) {
    replayFixBtn.addEventListener('click', () => {
      activeMode = 'vq';
      vqStageIdx = 4;
      $('c13CoarseC').value = '6';
      $('c13UseBias').checked = true;
      renderLab(true);
      if (player) player.sync();
      const note = $('c13ReplayResult');
      if (note) note.textContent = '单变量重放完成：仅将粗选预算 C 从 4 调整为 6（偏置与向量均不变），A2 顺利进入阶段 2 并夺回第 1 名，最终 Top-2 = [A2 (1.000), B1 (0.988)]，精确召回率 50% → 100%！';
    });
  }

  const replayNoBiasBtn = $('c13ReplayNoBias');
  if (replayNoBiasBtn) {
    replayNoBiasBtn.addEventListener('click', () => {
      activeMode = 'vq';
      vqStageIdx = 4;
      $('c13CoarseC').value = '4';
      $('c13UseBias').checked = false;
      renderLab(true);
      if (player) player.sync();
      const note = $('c13ReplayResult');
      if (note) note.textContent = '对照实验完成：保持 C = 4 但关闭粗选偏置后，桶 A 的 4 本书全部入围，A2 回到第 1 名；但桶 B 的精确第 2 名 B1 被挡在门外，最终 Top-2 = [A2, A1]，Recall@2 仍只有 50%！';
    });
  }

  renderLab(false);
  renderDetective();

  // Attach shared playback controller cleanly (handles HNSW step-by-step OR VQ 5-stage lifecycle)
  playCursor = 0;
  function getPlayTotal() {
    if (activeMode === 'hnsw') {
      return runHnswSearch({ efSearch: Number($('c13EfSearch').value), k: 2 }).steps.length;
    }
    return VQ_ANIM_STAGES.length;
  }

  if (root.Lesson && typeof root.Lesson.attachPlayer === 'function') {
    player = root.Lesson.attachPlayer({
      mount: $('c13PlayerMount'),
      label: 'HNSW 逐层检索 / VQ 生命周期自动演示',
      intervalMs: 1100,
      total: () => getPlayTotal(),
      current: () => playCursor,
      reset: () => {
        if (activeMode === 'exact') activeMode = 'hnsw';
        playCursor = 0;
        if (activeMode === 'hnsw') hnswStepIdx = 0;
        else vqStageIdx = 0;
      },
      step: () => {
        if (activeMode === 'exact') activeMode = 'hnsw';
        const total = getPlayTotal();
        if (playCursor >= total) return false;
        if (activeMode === 'hnsw') hnswStepIdx = playCursor;
        else vqStageIdx = playCursor;
        playCursor += 1;
        renderLab(true);
        return playCursor < total;
      },
      describe: (idx, max) => {
        if (activeMode === 'exact') return '点击播放自动切入 HNSW / VQ 分步演示';
        const shown = Math.min(Math.max(idx, 1), max);
        return (activeMode === 'hnsw' ? 'HNSW 检索步 ' : 'VQ 周期步 ') + shown + ' / ' + max;
      },
      stopOnContainer: $('annVqLab')
    });
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
