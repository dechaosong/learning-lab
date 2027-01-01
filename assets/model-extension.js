'use strict';

// The browser and the loopback service use the same workshop functions.
(function () {
  const lessons = typeof module === 'undefined' ? modelLessons : require('../labs/model_workshop/program.js');
  const {run, encode, forward, embed, project, attend, readout} = Object.fromEntries(
    lessons().stages.flatMap(([, functions]) => functions.map(fn => [fn.name, fn]))
  );

  function loadModel(record) {
    if (record === undefined) return run().checkpoint;
    const config = record?.config, state = record?.state;
    if (!state || !['train','dev','prompt'].every(k => typeof config?.[k] === 'string') ||
        !['steps','rate','temperature','seed'].every(k => typeof config?.[k] === 'number'))
      throw Error('请用主线“下载恢复文件”得到的完整 JSON');
    return run({...config, state, steps:0}).checkpoint;
  }

  // Like cached() in chapter 10, but keep logits for the exact greedy rule in
  // generate(). Very small probabilities can round to zero after softmax.
  function incremental(net) {
    const keys = [], values = [];
    return id => {
      const x = embed(net, id, keys.length);
      keys.push(project(x, net.K));
      values.push(project(x, net.V));
      const {context} = attend(project(x, net.Q), keys, values);
      return readout(net, x, context);
    };
  }

  function infer({net, data:{vocab}}, prompt, limit, mode) {
    if (typeof prompt !== 'string' || Array.from(prompt).length > 6) throw Error('前缀最多 6 个字符');
    if (!Number.isInteger(limit) || limit < 1 || limit > 7) throw Error('生成上限应为 1 至 7 的整数');
    if (mode !== 'full' && mode !== 'cache') throw Error('mode 只能是 full 或 cache');
    const ids = [0, ...encode(vocab, prompt)];
    const next = mode === 'cache' ? incremental(net) : null;
    const steps = [];
    let rows = 0, stop;
    while (true) {
      // First prediction consumes the entire prompt, including ^.
      const batch = next && steps.length ? ids.slice(-1) : ids;
      const {logits, p} = (next ? batch.map(next) : forward(net, batch)).at(-1);
      const scores = logits.slice(1);
      const id = 1 + scores.indexOf(Math.max(...scores));
      rows += batch.length;
      steps.push({prefix:ids.map(i => vocab[i]).join(''), token:vocab[id], p, rows:batch.length});
      if (id === 1) { stop = '句尾'; break; }
      ids.push(id);
      if (ids.length > net.P.length) { stop = '位置用尽'; break; }
      if (steps.length === limit) { stop = '达到生成上限'; break; }
    }
    return {text:ids.slice(1).map(i => vocab[i]).join(''), stop, rows, steps};
  }

  function compare(model, prompt, limit, budget) {
    if (!Number.isInteger(budget) || budget < 0 || budget > 448) throw Error('预算应为 0 至 448 的整数，单位为字节');
    const full = infer(model, prompt, limit, 'full');
    const cache = infer(model, prompt, limit, 'cache');
    const same = full.stop === cache.stop && full.steps.length === cache.steps.length &&
      full.steps.every((s,i) => s.token === cache.steps[i].token);
    const gaps = full.steps.map((s,i) => {
      const other = cache.steps[i];
      if (s.prefix !== other?.prefix) return null;
      return Math.max(...s.p.map((value,j) => Math.abs(value - other.p[j])));
    });
    const peak = cache.rows * 2 * 4 * 8;
    return {full, cache, gaps, same, peak, fits:peak <= budget};
  }

  function measure(model, prompt, limit) {
    const times = {full:[], cache:[]};
    for (let round = 0; round < 8; round++) {
      for (const mode of round % 2 ? ['cache','full'] : ['full','cache']) {
        const start = performance.now();
        for (let i = 0; i < 32; i++) infer(model, prompt, limit, mode);
        const ms = (performance.now() - start) / 32;
        if (round) times[mode].push(ms);
      }
    }
    const median = list => list.sort((a,b) => a-b)[3];
    return {full:median(times.full), cache:median(times.cache)};
  }

  const exercises = [
    {
      title:'预估一次请求的工作量',
      prompt:'实现 countRows(p, n)。p 是含句首的输入位置数，n 是实际预测次数（含可能的句尾）。返回 {full, cache}，分别表示重算和缓存一共处理多少个位置。两个参数必须是正整数，最后一轮输入不能超过 7 个位置，否则返回 null。',
      starter:`function countRows(p, n) {
  // 先检查最后一轮，再累加每轮处理的位置数。
  throw Error("请完成 countRows");
}`,
      reference:`function countRows(p, n) {
  if (!Number.isInteger(p) || !Number.isInteger(n) ||
      p < 1 || n < 1 || p + n - 1 > 7) return null;
  let full = 0;
  for (let i = 0; i < n; i++) full += p + i;
  return {full, cache: p + n - 1};
}`,
      check:`for (const [p,n,a,b] of [[3,2,7,4],[1,7,28,7],[7,1,7,7],[2,4,14,5],[4,3,15,6]]) {
  const result = countRows(p,n);
  assert(result?.full === a, "p=" + p + "，n=" + n + "，每轮都从句首开始重算。");
  assert(result?.cache === b, "首轮读完整前缀，最后选出的字不用再送回。");
}
for (const [p,n] of [[0,1],[3,0],[5,4],[1.5,2],[2,1.5],["1",2],[1,-1]])
  assert(countRows(p,n) === null, "无效长度或位置用尽时返回 null。");
return "红灯预测两次，重算 7 行，缓存 4 行。";`
    },
    {
      title:'在开始生成前判断缓存是否够用',
      prompt:'实现 admit(p, limit, bytes)。p 为含句首的输入位置数，limit 为生成上限，两者都是 1 到 7 的整数。bytes 为非负整数预算。按最坏情况预留，若位置用尽则提前停止。返回布尔值，刚好够也接收。参数无效返回 false。每个位置预留 64 字节。',
      starter:`function admit(p, limit, bytes) {
  // 假设一直没有预测到句尾，能实际处理多少个位置？
  throw Error("请完成 admit");
}`,
      reference:`function admit(p, limit, bytes) {
  if (![p, limit].every(x => Number.isInteger(x) && x >= 1 && x <= 7) ||
      !Number.isInteger(bytes) || bytes < 0) return false;
  const positions = Math.min(7, p + limit - 1);
  return positions * 64 <= bytes;
}`,
      check:`assert(admit(3,2,256) === true && admit(3,2,255) === false, "4 行刚好占 256 字节。");
assert(admit(7,7,448) === true && admit(7,7,447) === false, "位置表最多支持 7 行。");
assert(admit(1,1,64) === true && admit(1,1,63) === false, "句首也要占用缓存。");
assert(admit(2,4,319) === false && admit(2,4,320) === true, "不能假定一定提前遇到句尾。");
for (const args of [[8,1,512],[1,8,512],[0,1,64],[3,0,256],[1,1.2,512],[1,1,64.5],[1,1,"64"]])
  assert(admit(...args) === false, "先检查参数类型和范围。");
return "最坏情况下预留 4 行，256 字节放得下，255 字节拒绝。";`
    }
  ];

  if (typeof module !== 'undefined') {
    module.exports = {loadModel, infer, compare, measure, exercises};
    return;
  }

  window.ProjectExtension.mount(exercises);
  const el = id => document.getElementById(id);
  const form = el('model-form');
  const model = loadModel();
  function runComparison(timed = false) {
    const prompt = el('model-prompt').value;
    const limit = el('model-limit').valueAsNumber;
    const budget = el('model-budget').valueAsNumber;
    const status = el('model-status');
    el('model-output').hidden = true;
    try {
      const {full, cache, same, gaps, peak, fits} = compare(model, prompt, limit, budget);
      status.textContent = same && gaps.every(x => x !== null && x <= 1e-12)
        ? '输出和停止原因一致，逐轮概率差均在容差内。'
        : '对照未通过，请核对每步的输入、输出和概率差。';
      el('model-steps').replaceChildren(...full.steps.map((s,i) => {
        const row = document.createElement('li');
        const c = cache.steps[i];
        const heading = document.createElement('strong');
        heading.textContent = '第 ' + (i+1) + ' 轮 · ' + s.prefix + ' → ' + s.token;
        const details = document.createElement('span');
        details.textContent = '重算 ' + s.rows + ' 行，缓存 ' + (c?.rows ?? '—') +
          ' 行。最大概率差 ' + (gaps[i] === null ? '不可比' : gaps[i]);
        row.append(heading, details);
        return row;
      }));
      for (const [mode, result] of Object.entries({full, cache})) {
        el('model-' + mode).textContent = (result.text || '（空句）') + ' · ' + result.stop + ' · 共 ' + result.rows + ' 行';
      }
      el('model-cost').textContent = '本次缓存峰值估算为 ' + cache.rows + ' × 64 = ' + peak +
        ' 字节，' + (fits ? '预算够用，还剩 ' + (budget - peak) : '还差 ' + (peak - budget)) + ' 字节。';
      let timing = '点击“重复计时”测量当前输入。';
      if (timed) {
        const times = measure(model, prompt, limit);
        const fmt = ms => ms < 0.0005 ? '低于显示精度' : ms.toFixed(3) + ' 毫秒';
        timing = '每次生成的实测耗时 · 重算 ' + fmt(times.full) + '，缓存 ' + fmt(times.cache) + '。';
      }
      el('model-time').textContent = timing;
      el('model-output').hidden = false;
    } catch (error) {
      status.textContent = error.message + '。请修改输入后重新对照。';
    }
  }
  form.oninput = () => {
    el('model-status').textContent = '输入已改动，请重新对照。';
    el('model-output').hidden = true;
  };
  form.onsubmit = event => {
    event.preventDefault();
    runComparison(event.submitter === el('model-measure'));
  };
  el('model-reset').onclick = () => { form.reset(); runComparison(); };
  runComparison();
})();
