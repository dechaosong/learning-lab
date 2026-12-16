(function (root) {
  'use strict';
  // All paths are authored fixtures. Neither selection rule receives a truth label.
  const paths = {
    a: { label: '误把赠品作单盒数量', expression: '12 + 4', answer: 16, scores: [0.96, 0.35], revision: { expression: '12 + 3', answer: 15, scores: [0.75, 0.90], note: '修正赠品绑定' } },
    b: { label: '先算每盒含赠品', expression: '(4 + 1) × 3', answer: 15, scores: [0.72, 0.88], revision: { expression: '15 + 1', answer: 16, scores: [0.99, 0.30], note: '修订反而多加一颗' } },
    c: { label: '分别算购买与赠品', expression: '4 × 3 + 3', answer: 15, scores: [0.82, 0.95], revision: { expression: '12 + 3', answer: 15, scores: [0.81, 0.94], note: '核对后保持原解' } },
    d: { label: '逐盒相加', expression: '5 + 5 + 5', answer: 15, scores: [0.70, 0.87], revision: { expression: '3 × 5', answer: 15, scores: [0.80, 0.93], note: '改写但答案不变' } },
    e: { label: '换种写法，重复同错', expression: '4 × (3 + 1)', answer: 16, scores: [0.97, 0.40], revision: { expression: '12 + 4', answer: 16, scores: [0.98, 0.42], note: '仍然沿用错误规则' } },
    f: { label: '忘记赠品', expression: '4 × 3', answer: 12, scores: [0.60, 0.25], revision: { expression: '12 + 3', answer: 15, scores: [0.84, 0.91], note: '补回每盒赠品' } },
    g: { label: '三盒加四颗赠品', expression: '4 + 4 + 4 + 4', answer: 16, scores: [0.98, 0.32], revision: { expression: '12 + 4', answer: 16, scores: [0.97, 0.33], note: '解释改写，错误保留' } },
    h: { label: '正确总量后又加一颗', expression: '3 × 5 + 1', answer: 16, scores: [0.95, 0.36], revision: { expression: '3 × 5', answer: 15, scores: [0.78, 0.89], note: '去掉重复赠品' } }
  };
  const fixtures = { diverse: ['a', 'b', 'c', 'd', 'e', 'f'], correlated: ['a', 'e', 'b', 'g', 'c', 'h'] };
  const plans = {
    wide: { count: 6, revise: false, selector: 'vote' },
    scored: { count: 4, revise: false, selector: 'score' },
    revised: { count: 3, revise: true, selector: 'vote' },
    revisedScored: { count: 2, revise: true, selector: 'score' }
  };
  function induction(query = 'A', broken = false) {
    const tokens = ['A', 'B', 'C', 'D', query];
    const source = tokens.slice(0, -1).indexOf(query);
    if (broken && source >= 0) tokens[source] = 'X';
    const previous = tokens.map((_, i) => i ? tokens[i - 1] : null);
    const matches = previous.flatMap((token, i) => i < tokens.length - 1 && token === query ? [i] : []);
    return { tokens, previous, query, matches, output: matches.length ? tokens[matches[0]] : null };
  }
  function select(candidates, rule) {
    if (!candidates.length) return null;
    if (rule === 'score') return candidates.reduce((a, b) => b.score > a.score ? b : a).answer;
    if (rule !== 'vote') throw Error('未知选择规则');
    const counts = new Map();
    for (const candidate of candidates) counts.set(candidate.answer, (counts.get(candidate.answer) || 0) + 1);
    // A tied answer is resolved by its first appearance, not by correctness.
    let winner = candidates[0].answer;
    for (const [answer, count] of counts) if (count > counts.get(winner)) winner = answer;
    return winner;
  }
  function run(planId = 'wide', fixtureId = 'diverse', scorer = 'misled') {
    const plan = plans[planId], order = fixtures[fixtureId];
    if (!plan || !order || !['misled', 'useful'].includes(scorer)) throw Error('未知路径配置');
    const scoreIndex = scorer === 'misled' ? 0 : 1, events = [], candidates = [];
    order.slice(0, plan.count).forEach((id, row) => {
      const initial = paths[id];
      events.push({ id, row, kind: 'generate', cost: 2, text: '生成路径 ' + (row + 1) + '：' + initial.expression + ' = ' + initial.answer });
      let final = initial;
      if (plan.revise) {
        final = initial.revision;
        events.push({ id, row, kind: 'revise', cost: 2, text: '修订路径 ' + (row + 1) + '：' + final.note + '，得到 ' + final.answer });
      }
      if (plan.selector === 'score') events.push({ id, row, kind: 'score', cost: 1, text: '给路径 ' + (row + 1) + ' 的终稿评分：' + final.scores[scoreIndex].toFixed(2) });
      candidates.push({ id, row, answer: final.answer, score: plan.selector === 'score' ? final.scores[scoreIndex] : null });
    });
    return { plan, order, events, candidates, selected: select(candidates, plan.selector), cost: events.reduce((n, e) => n + e.cost, 0), budget: 12 };
  }
  function judge(candidates, selected, truth) {
    return { oracleHit: candidates.some(c => c.answer === truth), selectedCorrect: selected === truth };
  }
  const api = { paths, fixtures, plans, induction, select, run, judge };
  root.ReasoningPaths = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
