(function () {
  'use strict';

  const comparison = typeof module === 'object' && module.exports
    ? require('./recommendation-comparison.js')
    : window.RecommendationComparison;
  const catalog = comparison.ITEMS.map(book => book.id);
  // Each string lists the six books in descending score order, before sampling.
  const requests = [
    {target: 'C', first: 'CBADEF', second: 'BCDAFE'},
    {target: 'E', first: 'EDBCFA', second: 'DEABFC'},
    {target: 'B', first: 'CDEABF', second: 'ABDECF'},
    {target: 'F', first: 'AEBCDF', second: 'CFABDE'}
  ];

  function subsets(items, size) {
    if (size === 0) return [[]];
    const groups = [];
    for (let i = 0; i <= items.length - size; i++) {
      for (const rest of subsets(items.slice(i + 1), size - 1)) {
        groups.push([items[i], ...rest]);
      }
    }
    return groups;
  }

  function evaluate(negatives, k) {
    if (!Number.isInteger(negatives) || negatives < 1 || negatives >= catalog.length) {
      throw new RangeError('负例数须为 1 至 5 的整数。');
    }
    const rows = requests.map(({target, first, second}) => {
      const others = catalog.filter(id => id !== target);
      const pairs = subsets(others, negatives).map(sample => {
        const candidates = [target, ...sample].sort();
        function score(order) {
          const kept = [...order].filter(id => candidates.includes(id));
          return {order: kept, ...comparison.metrics(kept, {[target]: 1}, k)};
        }
        return {candidates, first: score(first), second: score(second)};
      });
      return {target, first, second, pairs};
    });
    const trials = rows.flatMap(row => row.pairs);
    function summarize(model) {
      const hits = trials.reduce((n, pair) => n + pair[model].hits, 0);
      const total = trials.reduce((n, pair) => n + pair[model].ndcg, 0);
      return {hits, recall: hits / trials.length, ndcg: total / trials.length};
    }
    return {rows, count: trials.length, first: summarize('first'), second: summarize('second')};
  }

  if (typeof module === 'object' && module.exports) module.exports = {evaluate};
  if (typeof document === 'undefined') return;

  const byId = id => document.getElementById(id);
  const fullSize = catalog.length - 1;
  let step = 0;

  function renderThree() {
    const subset = byId('benchSubset').value;
    const order = [...'CAB'].filter(id => subset.includes(id));
    byId('benchThreeOrder').replaceChildren(...[...'CAB'].map(id => {
      const tile = document.createElement('span');
      tile.textContent = id;
      tile.className = id === 'A' ? 'kept target' : subset.includes(id) ? 'kept' : 'omitted';
      return tile;
    }));
    byId('benchThreeResult').textContent = order.join(' → ') + '，A 第 ' + (order.indexOf('A')+1)
      + ' 名，Recall@1 = ' + Number(order[0] === 'A') + '。';
  }
  byId('benchSubset').addEventListener('change', renderThree);
  byId('benchRestore').addEventListener('click', () => { byId('benchSubset').value = 'ABC'; renderThree(); });
  renderThree();

  function render() {
    const k = Number(byId('benchK').value);
    const negatives = Number(byId('benchNegatives').value);
    const sample = evaluate(negatives, k);
    const full = evaluate(fullSize, k);
    const row = sample.rows[Number(byId('benchReader').value)];
    const pair = row.pairs[step];

    byId('benchSize').textContent = negatives;
    byId('benchStep').textContent = '组合 ' + (step + 1) + ' / ' + row.pairs.length;
    byId('benchPrev').disabled = step === 0;
    byId('benchNext').disabled = step === row.pairs.length - 1;
    byId('benchCandidates').textContent = '目标书 ' + row.target + '　共同候选 ' + pair.candidates.join('、');
    for (const key of ['first', 'second']) {
      const result = pair[key];
      const strip = byId(key + 'Order');
      strip.setAttribute('role', 'img');
      strip.setAttribute('aria-label', '候选排名从高到低为 ' + result.order.join('、') + '，目标书 ' + row.target);
      const tiles = [...row[key]].map(id => {
        const tile = document.createElement('span');
        const rank = result.order.indexOf(id) + 1;
        tile.textContent = id;
        tile.className = rank === 0 ? 'omitted' : 'kept';
        if (id === row.target) tile.classList.add('target');
        return tile;
      });
      strip.replaceChildren(...tiles);
      const rank = result.order.indexOf(row.target) + 1;
      byId(key + 'Rank').textContent = '第 ' + rank + ' 名 · ' + (result.hits ? '命中' : '未命中');
    }

    byId('benchScores').replaceChildren(...[full, sample].flatMap((result, index) => {
      const group = index === 0 ? '全库' : '抽 ' + negatives + ' 本';
      return ['first', 'second'].map(key => {
        const scores = result[key];
        const line = document.createElement('tr');
        const name = key === 'first' ? '甲' : '乙';
        const label = document.createElement('th');
        label.scope = 'row';
        label.textContent = group + ' · ' + name;
        line.append(label);
        line.insertCell().textContent = scores.hits + ' / ' + result.count;
        const cell = line.insertCell();
        const bar = document.createElement('meter');
        bar.value = scores.recall;
        bar.setAttribute('aria-label', label.textContent + ' 召回率');
        cell.append(bar, (100 * scores.recall).toFixed(0) + '%');
        line.insertCell().textContent = scores.ndcg.toFixed(3);
        return line;
      });
    }));
    function outcome(result) {
      const diff = result.first.hits - result.second.hits;
      if (diff === 0) return '两者持平';
      return diff > 0 ? '甲领先' : '乙领先';
    }
    byId('benchSummary').textContent = 'Recall@' + k + ' 在全库中' + outcome(full) +
      '，抽取 ' + negatives + ' 本负例后' + outcome(sample) + '。共 4 位读者，每位枚举 ' +
      row.pairs.length + ' 种等概率组合。';
    byId('benchRecall').textContent = 'Recall@' + k;
    byId('benchNdcg').textContent = 'NDCG@' + k;
  }

  function restart() {
    step = 0;
    render();
  }
  byId('benchNegatives').addEventListener('input', restart);
  byId('benchReader').addEventListener('change', restart);
  byId('benchK').addEventListener('change', render);
  byId('benchPrev').addEventListener('click', () => { step--; render(); });
  byId('benchNext').addEventListener('click', () => { step++; render(); });
  byId('benchReset').addEventListener('click', () => {
    byId('benchNegatives').value = '2';
    byId('benchReader').value = '0';
    byId('benchK').value = '1';
    restart();
  });
  render();
})();
