'use strict';

function radioLessons() {
  return [
    ['samples', `return rows.map(r => ({...r, y:0})); // 先过滤，再用事件时间标记`,
      (a, d, check) => {
        const rows = a.samples(d.exposures, 28);
        check(a.samples(d.exposures, 27).length === 0, '27 时窗口刚结束，记录要到 28 才可见');
        check(rows.length === 48 && rows[2].y === 1 && rows.filter(r => r.y === 1).length === 12,
          '应保留 48 次曝光，含 C 在内有 12 个正例');
        const edge = [22, 23, 27, 28, null].map(eventAt => ({...d.exposures[0], eventAt}));
        check(a.samples(edge, 28).map(r => r.y).join('') === '01100', '请检查开区间左端与闭区间右端');
        check(a.samples(edge, 26).length === 0, '窗口未结束');
        return '48 次曝光 · 12 次点击 · 36 次未点击';
      }],
    ['snapshot', `const R = users.map(() => ids.map(() => 0));
// 用 events 填满 R，再按列求和
return {R, hot:[]};`,
      (a, d, check) => {
        const s = a.snapshot(d.history, 20);
        check(s.R.length === 6 && s.R[0].join('') === '11000000', 'U1 只有 A、B 两个 1');
        check(s.hot.join('') === '23122212', '把 6 行逐列相加，别让迟到的 E 进来');
        check(a.snapshot(d.history.concat(d.history[0]), 1).hot.join('') === '10000000',
          '重复的 A 只算一次，截止时点之后的事件不能用');
        return '热门 B → A → D · U1 的历史为 A、B';
      }],
    ['neighbors', `const column = k => R.map(row => row[k]);
// 可直接用 sum(数组) 和 cosine(a, b)
return [0, 0];`,
      (a, d, check) => {
        const R = a.snapshot(d.history, 20).R;
        const [u, i] = a.neighbors(R, 0, 2);
        check(Math.abs(u - 1 / Math.sqrt(6)) < 1e-8, '只有 U5 既听过 C 又与 U1 有交集');
        check(Math.abs(i - 1 / Math.sqrt(2)) < 1e-8, 'C 与 A 有 1 位共同听众，与 B 没有');
        check(a.neighbors([[1,0],[0,1]], 0, 0).join() === '0,0', '两路都要剔除自身');
        return 'U1 × C · 用户相似度贡献 0.4082 · 节目相似度贡献 0.7071';
      }],
    ['embedding', `const n = sum(played);
// items[j].x 是第 j 个节目的三维向量
return [0, 0, 0];`,
      (a, d, check) => {
        check(a.embedding([1,1,0,0,0,0,0,0]).join() === '0.5,0.5,0', '只除以听过的节目数');
        check(a.embedding([0,0,0,0,1,0,0,0]).join() === '0.6,0,0.4', '只听 E，均值应等于 E');
        check(a.embedding(Array(8).fill(0)).join() === '0,0,0', '空历史不能除以 0');
        return '用户向量 [0.5, 0.5, 0] · 与 C 点积 0.5000';
      }],
    ['merge', `const pool = new Map();
// 按 Object.entries(lanes) 遍历各路
return [];`,
      (a, d, check) => {
        const pool = a.merge({甲:[{id:'B'},{id:'C'}],乙:[{id:'B'},{id:'D'}]}, 1);
        check(pool.length === 1 && pool[0].id === 'B' && pool[0].sources.join() === '甲,乙',
          '先切各路前 1，再对 B 去重，保留甲和乙');
        const s = a.snapshot(d.history, 20);
        const rows = a.retrieve(s, 'U1', 4).pool;
        check(rows.map(r => r.id).sort().join('') === 'ABCDEG', '三路各 4 条应留下 6 个不同节目');
        check(a.retrieve(s, 'NEW', 4).pool.map(r => r.id).join('') === 'BAD', '新用户走热门');
        return '12 个位置 → 6 个候选 · C 来自三路';
      }],
    ['fit', `let w = [0, 0, 0, 0, 0];
// 每步先算完所有 sigmoid(dot(w, r.x)) - r.y
return w;`,
      (a, d, check) => {
        const one = a.fit([{x:[1,2,0,0,0], y:1}], 1);
        check(one.join() === '0.25,0.5,0,0,0', '第一步梯度是 −0.5 × x，学习率为 0.5');
        const s = a.train();
        check(s.w.every(Number.isFinite) && Math.abs(s.w[0] + 0.84911675) < 1e-6, '200 步后截距应约为 −0.8491，别漏掉除以样本数');
        const c = s.rows[2], z = s.w.reduce((v, w, i) => v + w * c.x[i], 0);
        check(Math.abs(1 / (1 + Math.exp(-z)) - 0.271194) < 1e-6, '核对五维特征顺序和更新次数');
        return 'X 为 48 × 5 · C 的排序分 0.2712';
      }],
    ['rerank', `const list = [], used = new Set();
// 每次选择时，用 score 减去同主题惩罚，记录 value
return list;`,
      (a, d, check) => {
        const s = a.train();
        const ids = p => a.recommend(s, 'U1', {penalty:p}).list.map(r => r.id).join('');
        check(ids(0) === 'GCA', '惩罚为 0 时要保持排序');
        check(ids(0.08) === 'GEC', '每轮只扣一次同主题分，第三轮重新算');
        check(a.rerank([], 1).length === 0, '空池不应编出节目');
        check(Math.abs(a.recommend(s, 'U1').list[2].value - 0.191194) < 1e-6, '保留 C 的边际分 value');
        return '惩罚 0 时 G → C → A · 惩罚 0.08 时 G → E → C';
      }],
    ['metrics', `const pos = all.filter(r => r.y === 1);
// list 是已展示顺序；all 含全目录 id、score、y
return {recall:null, ndcg:null, auc:null};`,
      (a, d, check) => {
        const s = a.train();
        const {recall, ndcg, auc} = a.evaluate(s, 'Q1').metric;
        check(recall === 1 && Math.abs(ndcg - 0.6934264) < 1e-6 && auc === 0.5, '检查理想榜、位置折扣与 AUC 分母');
        check(a.evaluate(s, 'Q1', {dropE:true}).metric.recall === 0.5, '漏掉 E 后分母仍为 2');
        const tie = [{id:'A',score:1,y:0},{id:'B',score:1,y:1}];
        check(a.metrics([], tie).auc === 0.5 && a.metrics([], [tie[1]]).auc === null, '同分给半分，缺任一类时 AUC 无定义');
        check(a.evaluate(s, 'Qzero').metric.recall === null, '无正例时召回率不定义');
        return 'Recall@3 = 1 · NDCG@3 = 0.6934 · AUC = 0.5';
      }],
    ['feedback', `const row = page.find(r => r.item === id);
// 检查曝光，再写入 eventAt 并返回该行
return row;`,
      (a, d, check) => {
        const service = a.service(), before = service.view();
        let refused = false;
        try { service.click('B'); } catch { refused = true; }
        check(refused, 'B 没有展示，必须拒绝点击');
        service.click('C'); service.click('C');
        check(before.page.filter(r => r.eventAt === 61).length === 1, '同一曝光只记一个正例');
        const page = service.next();
        check(page.count === 51 && Math.abs(page.feed.find(r => r.id === 'C').score - 0.28076207) < 1e-6,
          '三次曝光全部结算，C 应成为其中的正例');
        return '48 → 51 行 · C 的新分数 0.2808 · 重复点击未增行';
      }]
  ];
}

if (typeof module !== 'undefined') module.exports = radioLessons;
