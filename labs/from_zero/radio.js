'use strict';

// 只带走 P.01 的合成事实。缩短编号，曝光标签由学习者从时间戳重建。
function radioData(p) {
  const short = id => id.replace('P01-', '');
  const event = e => ({...e, user:short(e.user), item:short(e.item)});
  return {
    items:p.ITEMS.map(i => ({id:short(i.id), title:i.title, topic:i.topic, x:i.x})),
    users:p.USERS.map(short),
    history:[...p.HISTORY, p.LATE].map(event),
    future:p.FUTURE.map(event),
    exposures:p.EXPOSURES.map(({y, ...e}) => event(e)),
    requests:p.REQUESTS.map(q => ({id:q.id, user:short(q.user), at:q.at, end:q.end,
      rows:q.exposures.map(({y, ...e}) => event({...e, user:q.user, end:q.end}))}))
  };
}

function radioProject(data) {
  const {items, users, history, exposures, requests} = data;
  const ids = items.map(x => x.id);
  const sum = values => values.reduce((a, b) => a + b, 0);
  const dot = (a, b) => sum(a.map((v, i) => v * b[i]));
  const sigmoid = z => 1 / (1 + Math.exp(-z));
  const order = (a, b) => b.score - a.score || a.id.localeCompare(b.id, 'en');
  const item = id => items.find(i => i.id === id);

  // 01 · 一行代表一次曝光。null 在窗口结束前没有负例含义。
  function samples(rows, now) {
    return rows.filter(r => r.end <= now && r.knownAt <= now).map(r => ({
      ...r, y:Number(r.eventAt !== null && r.eventAt > r.at && r.eventAt <= r.end)
    }));
  }

  // 02 · 同一人重复点击同一项，在这张二值表里仍只算一次。
  function snapshot(events, cut) {
    const seen = events.filter(e => e.eventAt <= cut && e.knownAt <= cut);
    const R = users.map(u => ids.map(id =>
      Number(seen.some(e => e.user === u && e.item === id))));
    const hot = ids.map((id, j) => sum(R.map(row => row[j])));
    return {R, hot};
  }

  function cosine(a, b) {
    const norm = Math.sqrt(dot(a, a) * dot(b, b));
    return norm ? dot(a, b) / norm : 0;
  }

  // 03 · 按行找相似的人，按列找相似的节目。两条路都排除自身。
  function neighbors(R, u, j) {
    const column = k => R.map(row => row[k]);
    const people = sum(R.map((row, v) => v === u ? 0 : cosine(R[u], row) * row[j]));
    const related = sum(R[u].map((played, k) =>
      k === j ? 0 : played * cosine(column(j), column(k))));
    return [people, related];
  }

  // 04 · 手工内容向量。这里求均值，再做内积，不归一化成余弦。
  function embedding(played) {
    const n = sum(played);
    return [0, 1, 2].map(d =>
      n ? sum(items.map((x, j) => played[j] * x.x[d])) / n : 0);
  }

  function features(state, user, id) {
    const u = users.indexOf(user), j = ids.indexOf(id);
    const [people, related] = neighbors(state.R, u, j);
    return [1, people, related, dot(embedding(state.R[u]), item(id).x), state.hot[j] / users.length];
  }

  // 05 · 先各取前几名。合并时保留所有来源，便于解释。
  function merge(lanes, width) {
    const pool = new Map();
    for (const [name, lane] of Object.entries(lanes)) {
      for (const {id} of lane.slice(0, width)) {
        if (!pool.has(id)) pool.set(id, []);
        pool.get(id).push(name);
      }
    }
    return Array.from(pool, ([id, sources]) => ({id, sources}));
  }

  function retrieve(state, user, width) {
    const lanes = {};
    const cold = !users.includes(user) || !state.R[users.indexOf(user)].some(Boolean);
    const vectors = cold ? null : ids.map(id => features(state, user, id));
    const names = cold ? ['热门'] : ['相似用户','相似节目','内容向量'];
    names.forEach((name, d) => {
      lanes[name] = ids.map((id, j) => ({
        id, score:cold ? state.hot[j] : vectors[j][d + 1]
      })).sort(order);
    });
    return {cold, lanes, pool:merge(lanes, cold ? 3 : width)};
  }

  // 06 · 全批量梯度下降。每一步同时更新五个权重。
  function fit(rows, steps = 200) {
    if (!rows.length) throw Error('还没有成熟样本');
    let w = [0, 0, 0, 0, 0];
    for (let t = 0; t < steps; t++) {
      const errors = rows.map(r => sigmoid(dot(w, r.x)) - r.y);
      w = w.map((v, d) =>
        v - 0.5 * sum(rows.map((r, i) => errors[i] * r.x[d])) / rows.length);
    }
    return w;
  }

  function train(extra = [], leak = false) {
    const past = history.filter(e => e.eventAt <= 20 && e.knownAt <= 20);
    // 故障开关只强塞 Q1 的未来点击；迟到行始终排除。
    const state = leak ? snapshot(past.concat(data.future), 50) : snapshot(history, 20);
    const rows = samples(exposures, 30).concat(extra).map(r =>
      ({...r, x:features(state, r.user, r.item)}));
    return {...state, rows, w:fit(rows), valid:!leak};
  }

  function score(state, user, id) {
    const x = features(state, user, id);
    return {x, score:sigmoid(dot(state.w, x))};
  }

  // 07 · 已选过同主题就扣一次分。只在剩下的候选里选。
  function rerank(ranked, penalty) {
    const list = [], used = new Set();
    while (list.length < 3 && list.length < ranked.length) {
      const rest = ranked.filter(r => !list.some(x => x.id === r.id));
      const value = r => r.score - (used.has(r.topic) ? penalty : 0);
      rest.sort((a, b) => value(b) - value(a) || a.id.localeCompare(b.id, 'en'));
      list.push({...rest[0], value:value(rest[0])});
      used.add(rest[0].topic);
    }
    return list;
  }

  function recommend(state, user, {width = 4, penalty = 0.08, dropE = false} = {}) {
    const {cold, lanes, pool} = retrieve(state, user, width);
    const ranked = pool.filter(r => !(dropE && r.id === 'E')).map(r => ({
      ...r, title:item(r.id).title, topic:item(r.id).topic,
      ...(cold ? {score:state.hot[ids.indexOf(r.id)]} : score(state, user, r.id))
    })).sort(order);
    return {cold, lanes, ranked, list:rerank(ranked, cold ? 0 : penalty)};
  }

  // 08 · 二值相关性，完整正例作分母。AUC 枚举全部正负对。
  function metrics(list, all) {
    const pos = all.filter(r => r.y === 1), neg = all.filter(r => r.y === 0);
    if (!pos.length) return {recall:null, ndcg:null, auc:null};
    const hit = list.slice(0, 3).map(r => Number(pos.some(p => p.id === r.id)));
    const dcg = a => sum(a.map((v, i) => v / Math.log2(i + 2)));
    const pairs = pos.flatMap(p => neg.map(n =>
      p.score === n.score ? 0.5 : Number(p.score > n.score)));
    return {recall:sum(hit) / pos.length, ndcg:dcg(hit) / dcg(pos.slice(0, 3).map(() => 1)),
      auc:pairs.length ? sum(pairs) / pairs.length : null};
  }

  function evaluate(state, request, options = {}) {
    const q = requests.find(x => x.id === request);
    if (!q) throw Error('未知请求，请选 Q1、Q2、Q3、Q4、Qcold 或 Qzero');
    const rec = recommend(state, q.user, options);
    const rows = samples(q.rows, options.now ?? 50);
    if (rows.length !== ids.length) return {...rec, pending:true, metric:null};
    // 只在离线诊断时额外给八项全量打分。线上排序仍只看召回集。
    const all = rows.map(r => ({id:r.item, y:r.y, score:rec.cold
      ? state.hot[ids.indexOf(r.item)] : score(state, q.user, r.item).score}));
    const hot = recommend(state, 'NEW').list;
    const diagnostic = metrics(rec.list, all);
    return {...rec, all, hot, diagnostic, metric:state.valid ? diagnostic : null,
      hotMetric:metrics(hot, all.map(r => ({...r, score:state.hot[ids.indexOf(r.id)]})))};
  }

  // 09 · 服务只接收当前展示中的点击。每一轮都从冻结的历史加反馈重训。
  function feedback(page, id) {
    const row = page.find(r => r.item === id);
    if (!row) throw Error('没有这次曝光');
    if (row.eventAt === null) row.eventAt = row.at + 1;
    return row;
  }

  function service() {
    const extra = [];
    let at = 60, state = train(), page, feed;
    function show() {
      feed = recommend(state, 'U1').list;
      page = feed.map(r => ({id:at + '-' + r.id, item:r.id, user:'U1',
        at, end:at + 5, knownAt:at + 6, eventAt:null}));
      return {feed, page, count:state.rows.length, w:state.w};
    }
    function next() {
      extra.push(...samples(page, at + 6));
      at += 10;
      state = train(extra);
      return show();
    }
    let current = show();
    return {view:() => current, click:id => feedback(page, id), next:() => (current = next())};
  }

  return {samples, snapshot, neighbors, embedding, merge, fit, rerank, metrics, feedback,
    features, retrieve, train, recommend, evaluate, service};
}

function radioMain(app, args) {
  // 可选入口。只在显式执行 serve 时监听本机，整个进程共用一次合成会话。
  if (args[0] === 'serve') {
    const radio = app.service();
    const html = value => String(value).replace(/[&<>"]/g, c =>
      ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'}[c]));
    const origin = () => 'http://127.0.0.1:' + server.address().port;
    const server = require('node:http').createServer((req, res) => {
      const host = '127.0.0.1:' + server.address().port;
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'");
      if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin()))
        return res.writeHead(403).end();
      const {feed, page, count} = radio.view();
      if (req.method === 'GET' && req.url === '/feed') {
        res.writeHead(200, {'Content-Type':'application/json; charset=utf-8'});
        return res.end(JSON.stringify(radio.view()));
      }
      if (req.method === 'GET' && req.url === '/') {
        const cards = feed.map((r,i) =>
          '<article><h2>' + html(r.id) + ' · ' + html(r.title) + '</h2>' +
          '<p>' + html(r.topic) + '　点击分 ' + html(r.score.toFixed(4)) +
          '　入选分 ' + html(r.value.toFixed(4)) + '</p><p>来自' + html(r.sources.join('、')) + '</p>' +
          '<form method="post" action="/click/' + html(page[i].id) + '"><button' +
          (page[i].eventAt === null ? '>点选这期' : ' disabled>已点击 · ' + html(page[i].eventAt)) +
          '</button></form></article>').join('');
        res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'});
        return res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8">' +
          '<meta name="viewport" content="width=device-width,initial-scale=1"><title>我的个人电台</title>' +
          '<style>body{color:#23364b;background:#f6f8fc;max-width:620px;margin:auto;padding:20px;font:16px/1.65 system-ui}' +
          'article{background:white;border:1px solid #cddbed;border-radius:12px;padding:16px;margin:16px 0}' +
          'h2,p{margin:0 0 8px}h2{font-size:19px}button{font:inherit;background:#295bce;color:white;border:0;' +
          'padding:9px 18px;min-height:46px;border-radius:24px}button:disabled{background:#087563}a{color:#295bce}</style>' +
          '<h1>我的个人电台</h1><p>U1 · 已训练 ' + count + ' 行 · <a href="/feed">本屏曝光记录</a></p>' +
          '<p>从三期模拟节目中点选感兴趣的内容，再结算这一屏。</p>' + cards +
          '<form method="post" action="/next/' + page[0].at + '"><button>结算并重新训练</button></form></html>');
      }
      if (req.method === 'POST') {
        const r = page.find(row => req.url === '/click/' + row.id);
        if (r) radio.click(r.item);
        else if (req.url === '/next/' + page[0].at) radio.next();
        else return res.writeHead(409).end('Refresh the current feed');
        return res.writeHead(303, {Location:'/'}).end();
      }
      res.writeHead(404).end();
    });
    server.listen(0, '127.0.0.1', () => console.log(origin() + '/'));
    return;
  }
  if (args[0] === 'play') {
    const service = app.service();
    const print = () => {
      const {feed, count} = service.view();
      console.log('训练样本', count, feed.map(r =>
        r.id + ' ' + r.title + '  ' + r.score.toFixed(4) + '  ' + r.sources.join(' / ')).join('\n'));
      console.log('输入展示中的字母记录点击，回车结算并获取下一页，q 退出。');
    };
    print();
    const input = require('node:readline').createInterface({input:process.stdin});
    input.on('line', line => {
      const id = line.trim().toUpperCase();
      if (id === 'Q') return input.close();
      if (!id) { service.next(); print(); return; }
      try { console.log('已点击', service.click(id)); } catch (e) { console.log(e.message); }
    });
    return;
  }
  const name = args[0] || 'Q1';
  const state = app.train([], args.includes('leak'));
  const result = app.evaluate(state, name, {dropE:args.includes('dropE')});
  console.log(JSON.stringify({request:name, valid:state.valid, samples:state.rows.length,
    w:state.w, list:result.list, metric:result.metric}, null, 2));
}

if (typeof module !== 'undefined') module.exports = {radioData, radioProject, radioMain};
