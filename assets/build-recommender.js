'use strict';

function radioLab(app, data) {
  const $ = id => document.getElementById(id);
  const f = value => value === null ? '无定义' : value.toFixed(4);
  const ids = rows => rows.map(r => r.id).join(' → ');
  const state = app.train();
  const sum = a => a.reduce((v, x) => v + x, 0);
  const dot = (a,b) => sum(a.map((v,i) => v * b[i]));
  const cos = (a,b) => dot(a,b) / Math.sqrt(dot(a,a) * dot(b,b));
  function bind(names, render) {
    for (const name of names) $(name).addEventListener('change', render);
    render();
  }
  function path(target, steps) {
    $(target).replaceChildren(...steps.map(([label,value]) => {
      const span = document.createElement('span'), b = document.createElement('b');
      b.textContent = value;
      span.append(label,b);
      return span;
    }));
  }
  function lane(label, entries, hits) {
    const row = document.createElement('div'), title = document.createElement('b');
    row.className = 'lane';
    title.textContent = label;
    row.append(title);
    for (const id of entries) {
      const token = document.createElement('span');
      token.textContent = id;
      if (hits.includes(id)) token.className = 'hit';
      row.append(token);
    }
    return row;
  }
  function table(name, rows) {
    $(name).replaceChildren(...rows.map(values => {
      const tr = document.createElement('tr');
      for (const val of values) tr.insertCell().textContent = val;
      return tr;
    }));
  }
  function events() {
    const e = data.exposures.find(r => r.item === $('eventId').value);
    const now = Number($('clock').value);
    const samples = app.samples(data.exposures, now);
    const r = samples.find(r => r.id === e.id);
    path('eventPath', [['曝光',e.at],['窗口结束',e.end],['标签可读',e.knownAt],['当前标签',r ? r.y : '待定']]);
    $('eventRow').textContent = e.id + ' · user = U1 · item = ' + e.item +
      ' · eventAt = ' + (r ? r.eventAt : '尚不可读');
    $('eventRead').textContent = now + ' 时可用 ' + samples.length + ' 行。' +
      (r ? '其中有 ' + sum(samples.map(x => x.y)) + ' 次点击。' :
        now < e.end ? '窗口还没关。' : '窗口已关，日志仍没到。');
  }
  bind(['eventId','clock'], events);
  $('eventReset').onclick = () => { $('eventId').value = 'C'; $('clock').value = 28; events(); };

  bind(['cut'], () => {
    const cut = Number($('cut').value), s = app.snapshot(data.history, cut);
    const rows = [['',...data.items.map(i => i.id)], ...s.R.map((row,i) => [data.users[i],...row]), ['和',...s.hot]];
    $('historyGrid').replaceChildren(...rows.flatMap((row,i) => row.map((value,j) => {
      const cell = document.createElement('span');
      cell.textContent = value;
      cell.className = !i || !j || i === rows.length - 1 ? 'axis' : !value ? '' : i === 1 ? 'selected' : 'on';
      return cell;
    })));
    $('hotRead').textContent = '热门前三名 ' + ids(app.recommend(s, 'NEW').list) + '。' +
      (cut === 31 ? '出现迟到的 U2 × E，仅用于排查。' : '此时 U2 的 E 尚不可用。');
  });
  for (const name of ['cfItem','vectorItem']) {
    data.items.forEach(({id,title}) => $(name).add(new Option(id + ' · ' + title,id)));
    $(name).value = 'C';
  }
  bind(['cfItem'], () => {
    const {R} = state;
    const j = data.items.findIndex(x => x.id === $('cfItem').value);
    const col = k => R.map(r => r[k]);
    const [people,related] = app.neighbors(R,0,j);
    $('peopleParts').textContent = R.flatMap((r,v) =>
      v && r[j] ? [data.users[v] + ' 贡献 ' + f(cos(R[0],r))] : []).join('，') || '没有其他听众';
    $('itemParts').textContent = R[0].flatMap((r,k) =>
      r && k !== j ? [data.items[k].id + ' 贡献 ' + f(cos(col(j),col(k)))] : []).join('，');
    $('peopleSum').textContent = f(people);
    $('itemSum').textContent = f(related);
  });
  bind(['historyChoice','vectorItem'], () => {
    const history = $('historyChoice').value;
    const x = app.embedding(data.items.map(v => Number(history.includes(v.id))));
    const item = data.items.find(x => x.id === $('vectorItem').value);
    path('vectorPath', [['收听记录',history || '无'],['用户均值','['+x.map(v => +v.toFixed(2)).join(', ')+']'],
      [item.id + ' 的向量','['+item.x.join(', ')+']']]);
    $('dotRead').textContent = history ? '点积 = ' + x.map((v,i) => +v.toFixed(2) + ' × ' + item.x[i]).join(' + ') +
      ' = ' + f(dot(x,item.x)) : '无历史，走热门，不用零向量排名。';
  });
  bind(['width'], () => {
    const width = Number($('width').value), {lanes, pool} = app.retrieve(state,'U1',width);
    const strip = (label,rows) => lane(label,rows.map(r => r.id),['C','E']);
    $('lanes').replaceChildren(...Object.entries(lanes).map(([label,rows]) => strip(label,rows.slice(0,width))),
      strip('合并',pool));
    $('mergeRead').textContent = width * 3 + ' 个位置 → ' + pool.length + ' 个候选。E ' +
      (pool.some(r => r.id === 'E') ? '已进入候选。' : '已漏掉，后续排序看不到它。');
  });
  bind(['epochs'], () => {
    const w = app.fit(state.rows, Number($('epochs').value));
    const {x} = state.rows.find(r => r.item === 'C' && r.user === 'U1');
    const z = dot(x,w);
    table('terms', ['截距','用户协同','节目协同','向量点积','热门占比'].map((title,i) =>
      [title,f(x[i]),f(w[i]),f(w[i]*x[i])]));
    $('ctrRead').textContent = 'z = ' + f(z) + '　→　预测点击分 = ' + f(1 / (1 + Math.exp(-z)));
  });
  function ranking() {
    const opt = {penalty:Number($('penalty').value), dropE:$('dropE').checked};
    const r = app.evaluate(state,'Q1',opt);
    table('scoreRows', r.ranked.map(v => {
      const i = r.list.findIndex(x => x.id === v.id);
      return [v.id + ' · ' + v.topic, v.sources.join('、'),f(v.score),i < 0 ? '—' : i+1,i < 0 ? '—' : f(r.list[i].value)];
    }));
    path('picks',r.list.map((v,i) => ['第 ' + (i+1) + ' 位',v.id + ' · ' + v.topic]));
    $('rankRead').textContent = 'Recall@3 = ' + r.metric.recall + '，正例始终是 C、E。' +
      (opt.dropE ? 'E 不在候选中，最高只能命中一项。' : '试试只改同主题扣分。');
  }
  bind(['penalty','dropE'],ranking);
  $('rankReset').onclick = () => { $('penalty').value = '0.08'; $('dropE').checked = false; ranking(); };

  data.requests.forEach(q => $('request').add(new Option(q.id + ' · ' + q.user, q.id)));
  function evaluate() {
    const id = $('request').value, leak = $('leak').checked;
    const r = app.evaluate(leak ? app.train([],true) : state,id,{now:Number($('observed').value)});
    const positives = r.all?.filter(x => x.y).map(x => x.id) || [];
    const strips = [lane('候选',r.ranked.map(x => x.id),positives), lane('展示',r.list.map(x => x.id),positives)];
    if (!r.pending) {
      strips.unshift(lane('全量打分',r.all.slice().sort((a,b) => b.score - a.score).map(x => x.id),positives));
      strips.push(lane('完整正例',positives.length ? positives : ['无'],positives));
    }
    $('evalLists').replaceChildren(...strips);
    const m = r.metric || r.diagnostic;
    const label = leak ? '无效评测 · 未来点击污染了训练，不能报告成绩。\n' : '';
    $('evalRead').textContent = label + (r.pending ? '窗口未成熟，暂不计分。' :
      (leak ? '仅诊断　' : '') + 'Recall@3 = ' + f(m.recall) + '　NDCG@3 = ' + f(m.ndcg) + '　AUC = ' + f(m.auc));
  }
  bind(['request','observed','leak'],evaluate);
  $('metricReset').onclick = () => { $('request').value='Q1'; $('observed').value='50'; $('leak').checked=false; evaluate(); };
  bind(['depth'], () => {
    const depth = Number($('depth').value);
    const comparisons = [3,4].map(width => {
      const r = app.evaluate(state,'Q1',{width});
      const clicks = r.list.slice(0,depth).filter(x => r.all.some(t => t.id === x.id && t.y)).length;
      return ['宽度 ' + width + ' · ' + ids(r.list), '召回率 ' + r.metric.recall + ' · 模拟点击 ' + clicks + ' 次'];
    });
    $('onlineRead').className = 'path';
    path('onlineRead',comparisons);
  });

  let service = app.service();
  function show() {
    const {feed,page,count} = service.view();
    $('feed').replaceChildren(...feed.map((row,i) => {
      const card = document.createElement('button');
      card.setAttribute('aria-pressed', String(page[i].eventAt !== null));
      card.dataset.item = row.id;
      const title = document.createElement('strong');
      title.textContent = row.id + ' · ' + row.title;
      const why = document.createElement('span');
      why.textContent = row.sources.join(' / ');
      card.append(title, why, '点击分 ' + f(row.score) + (page[i].eventAt === null ? ' · 点选' : ' · 已点击'));
      card.onclick = () => { service.click(row.id); show(); $('feed').children[i].focus({preventScroll:true}); };
      return card;
    }));
    $('feedRead').textContent = '训练样本 ' + count + ' 行 · 本屏曝光 3 次\n' +
      page.map(r => r.id + '　' + (r.eventAt === null ? '待结算' : '点击于 ' + r.eventAt)).join('\n');
  }
  $('settle').onclick = () => { service.next(); show(); };
  $('playReset').onclick = () => { service = app.service(); show(); };
  show();
}
