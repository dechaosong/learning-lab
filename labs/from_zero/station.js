'use strict';

// Each chapter contributes ordinary functions to one file. No external data or hidden global state.
function stationLessons() {
  function catalog(items) {
    if (!Array.isArray(items)) throw Error('请提供节目数组 items');
    const byId = new Map();
    for (const row of items) {
      const {id, title, topic, text} = row || {};
      if (![id,title,topic,text].every(v => typeof v === 'string' && v.trim()))
        throw Error('节目缺少编号、标题、主题或正文');
      if (byId.has(id)) throw Error('重复节目 ' + id);
      byId.set(id, row);
    }
    if (!byId.size) throw Error('目录为空');
    return byId;
  }

  function sample() {
    const items = [
      ['A','星光的旅程','科学','太阳光到达地球大约需要八分钟。我们看见的是几分钟前的太阳。'],
      ['B','清晨的站台','城市','第一班车进站之前，售票窗旁的挂钟先响了六声。'],
      ['C','潮池里的夜晚','自然','退潮留下的浅水坑，给小鱼和寄居蟹留了一座临时的海。'],
      ['D','月面的脚印','科学','月球上没有地球这样的风雨，脚印仍会被微小撞击慢慢改变。'],
      ['E','街角修表铺','城市','他把修好的老表排成一行，听哪一只走得更急。'],
      ['F','森林的来信','自然','倒下的树干上，苔藓和幼苗接过了林间漏下的光。'],
      ['G','光穿过雨滴','科学','不同颜色的光折射程度不同。背对太阳看雨幕，有时能找到彩虹。'],
      ['H','夜班轮渡','城市','两岸的灯先亮起来，最后一班轮渡才离开码头。'],
      ['I','春天的候鸟','自然','一群迁徙的鸟落在浅滩，觅食、休息，随后继续向北。'],
      ['J','声音的距离','科学','看见闪电后隔几秒才听见雷声，因为光比声音传播得快得多。'],
      ['K','桥下的琴声','城市','琴手试了几个音，桥洞又把每个音还给了他。'],
      ['L','风中的种子','自然','蒲公英的冠毛像一把小伞，把种子交给经过的风。']
    ].map(([id,title,topic,text]) => ({id,title,topic,text}));
    // 每列是一个时段。每位听众每轮看到全部 12 期，字母表示点击过的节目。
    const clicks = [
      ['ADG','ADJ','GJ'], ['BEH','BEK','HK'], ['CFI','CFL','IL'],
      ['ADJ','AGJ','DG'], ['BEK','EHK','BH'], ['CFL','FIL','CI'],
      ['AGJ','ADG','AJ'], ['EHK','BEH','EK'], ['CIL','CFI','FL'],
      ['ABD','BGJ','DK'], ['BCE','EFH','HL'], ['ACF','CDI','']
    ];
    const events = clicks.flatMap((waves,u) => waves.flatMap((liked,i) =>
      items.map(r => ({at:i+1, user:'U'+(u+1), id:r.id, y:Number(liked.includes(r.id))}))));
    return {items,events};
  }

  function validate(data) {
    if (!Array.isArray(data?.events)) throw Error('请提供曝光数组 events');
    const items = catalog(data.items);
    const seen = new Set();
    for (const e of data.events) {
      if (!e || !items.has(e.id) || typeof e.user !== 'string' || !e.user.trim() ||
          !Number.isSafeInteger(e.at) || e.at < 1 || ![0,1].includes(e.y))
        throw Error('曝光字段无效，请检查节目、用户、时段和 0/1 标签');
      const key = JSON.stringify([e.at,e.user,e.id]);
      if (seen.has(key)) throw Error('重复曝光 ' + key);
      seen.add(key);
    }
    return data;
  }

  function rate(rows) {
    return (1 + rows.reduce((s,r) => s + r.y, 0)) / (2 + rows.length);
  }

  function order(a,b) {
    return b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  }

  function popular(items, events) {
    return items.map(r => ({id:r.id, score:rate(events.filter(e => e.id === r.id))})).sort(order);
  }

  function dot(x,y) {
    return x.reduce((s,v,d) => s + v*y[d], 0);
  }

  function sigmoid(x) {
    return 1 / (1 + Math.exp(-x));
  }

  function factors(events, epochs = 35) {
    const people = new Map(), shows = new Map();
    for (const e of events) {
      if (!people.has(e.user)) {
        const n = people.size + 1;
        people.set(e.user,[1,2,3,4].map(d => 0.2 * Math.sin(n*d)));
      }
      if (!shows.has(e.id)) shows.set(e.id,[0,0,0,0]);
    }
    for (let pass = 0; pass < epochs; pass++) {
      for (const e of events) {
        const u = people.get(e.user), v = shows.get(e.id);
        const err = e.y - sigmoid(dot(u,v));
        for (let d=0; d<u.length; d++) {
          const old = u[d];
          u[d] += 0.12 * (err*v[d] - 0.01*old);
          v[d] += 0.12 * (err*old - 0.01*v[d]);
        }
      }
    }
    return {people, shows};
  }

  function snapshot(items, events) {
    const {people,shows} = factors(events);
    const hot = popular(items,events);
    const byId = catalog(items);
    function features(user,id) {
      const u = people.get(user), v = shows.get(id);
      const affinity = u && v ? sigmoid(dot(u,v)) : 0.5;
      const sameTopic = events.filter(e => e.user === user && byId.get(e.id).topic === byId.get(id).topic);
      return [1, affinity, rate(sameTopic), hot.find(r => r.id === id).score];
    }
    return {features, hot, people};
  }

  function retrieve(view, user, width) {
    const rows = view.hot.map(r => ({...r,x:view.features(user,r.id)}));
    const lanes = [['热门',rows]];
    if (view.people.has(user)) {
      lanes.push(['协同向量',rows.map(r => ({...r,score:r.x[1]})).sort(order)]);
      lanes.push(['主题',rows.map(r => ({...r,score:r.x[2]})).sort(order)]);
    }
    const pool = new Map();
    for (const [name,lane] of lanes) {
      for (const {id,x} of lane.slice(0,width)) {
        if (!pool.has(id)) pool.set(id,{id,x,sources:[]});
        pool.get(id).sources.push(name);
      }
    }
    return [...pool.values()];
  }

  function training(items, events) {
    const rows = [];
    const times = [...new Set(events.map(e => e.at))].sort((a,b) => a-b);
    for (const t of times.slice(1)) {
      const past = events.filter(e => e.at < t);
      const view = snapshot(items,past);
      for (const e of events.filter(e => e.at === t))
        rows.push({...e,x:view.features(e.user,e.id)});
    }
    return rows;
  }

  function fit(rows, steps = 150) {
    let w = [0,0,0,0];
    for (let pass=0; pass<steps && rows.length; pass++) {
      const err = rows.map(r => r.y - sigmoid(dot(w,r.x)));
      w = w.map((v,d) => v + 0.8 * rows.reduce((s,r,i) => s + err[i]*r.x[d], 0)/rows.length);
    }
    return w;
  }

  function train(data) {
    validate(data);
    const rows = training(data.items,data.events);
    return {items:catalog(data.items), view:snapshot(data.items,data.events), w:fit(rows), n:rows.length};
  }

  function recommend(model,user,width=4,penalty=0.08) {
    const {view,w,items,n} = model;
    const cold = !view.people.has(user);
    const pool = retrieve(view,user,width).map(r => ({
      ...items.get(r.id), ...r, score:cold || !n ? r.x[3] : sigmoid(dot(w,r.x))
    }));
    const feed = [], topics = new Set();
    while (feed.length < 3) {
      const left = pool.filter(r => !feed.some(f => f.id === r.id));
      if (!left.length) break;
      const value = r => r.score - (topics.has(r.topic) ? penalty : 0);
      left.sort((a,b) => value(b)-value(a) || order(a,b));
      feed.push({...left[0],value:value(left[0])});
      topics.add(left[0].topic);
    }
    return {feed,pool:pool.sort(order),cold};
  }

  function metrics(list, positives) {
    if (!positives.size) return null;
    const gain = i => 1/Math.log2(i+2);
    let hits=0, dcg=0, ideal=0;
    for (let i=0; i<3; i++) {
      if (positives.has(list[i]?.id)) { hits++; dcg += gain(i); }
      if (i < positives.size) ideal += gain(i);
    }
    return {recall:hits/positives.size,ndcg:dcg/ideal};
  }

  function evaluate(data, at, width, penalty) {
    validate(data);
    const past = data.events.filter(e => e.at < at);
    const test = data.events.filter(e => e.at === at);
    const model = train({items:data.items,events:past});
    const rows = [];
    let partial=0, empty=0;
    for (const user of new Set(test.map(e => e.user))) {
      const seen = test.filter(e => e.user === user);
      if (seen.length !== data.items.length) { partial++; continue; }
      const pos = new Set(seen.filter(e => e.y).map(e => e.id));
      if (!pos.size) { empty++; continue; }
      const {feed,pool} = recommend(model,user,width,penalty);
      const hot = metrics(model.view.hot,pos);
      const ranked = metrics(pool,pos);
      const final = metrics(feed,pos);
      const covered = pool.filter(r => pos.has(r.id)).length/pos.size;
      rows.push({user,truth:[...pos],covered,hot,ranked,final});
    }
    return {at,rows,partial,empty};
  }

  function settle(data, receipt, clicked) {
    if (!receipt || !Array.isArray(clicked)) throw Error('请先取得本屏曝光');
    const {user,at,ids} = receipt;
    if (data.events.some(e => e.at >= at)) throw Error('这屏已结算或过期');
    if (clicked.some(id => !ids.includes(id))) throw Error('不能点击未展示的节目');
    const extra = ids.map(id => ({user,at,id,y:Number(clicked.includes(id))}));
    return validate({items:data.items,events:data.events.concat(extra)});
  }

  function run(input={}) {
    let data = validate(input.data===undefined ? sample() : input.data);
    const {user='U1',width=4,penalty=0.08,holdout=3} = input;
    if (typeof user !== 'string' || !user.trim() || !Number.isInteger(width) || width < 1 ||
        !Number.isFinite(penalty) || penalty < 0) throw Error('请核对听众、召回宽度和扣分');
    let model = train(data);
    let result = recommend(model,user,width,penalty);
    function receipt() {
      const at = data.events.reduce((m,e) => Math.max(m,e.at),0)+1;
      return {user,at,ids:result.feed.map(r => r.id)};
    }
    if (input.receipt) {
      const seen = receipt(), r = input.receipt;
      if (r.user !== seen.user || r.at !== seen.at || JSON.stringify(r.ids) !== JSON.stringify(seen.ids))
        throw Error('曝光与当前屏不符，请刷新');
      data = settle(data,seen,input.clicked);
      model = train(data);
      result = recommend(model,user,width,penalty);
    }
    return {data, ...result, n:model.n, weights:model.w, receipt:receipt(),
      report:evaluate(data,holdout,width,penalty)};
  }

  const stages = [
    [[catalog], check => {
      const row={id:'X',title:'潮水',topic:'自然',text:'潮来潮往'};
      const map=catalog([row]);
      check(map.size===1 && map.get('X').title==='潮水','用 id 取回整条节目');
      for (const rows of [[row,row],[{...row,text:' '}],[]]) {
        let bad=false;
        try { catalog(rows); } catch { bad=true; }
        check(bad,'重复、缺字段或空目录应拒绝');
      }
      return 'X → 潮水 · 空目录、重复和空白正文均被拦下';
    }],
    [[sample,validate], check => {
      const data=validate(sample());
      check(data.items.length===12 && data.events.length===432,'12 人 × 12 期 × 3 轮');
      check(data.events.filter(e=>e.y).length===94,'前两轮各 36 个点击，末轮 22 个');
      const e=data.events[0];
      for (const events of [[e,e],[{...e,id:'?'}],[{...e,y:2}]]) {
        let bad=false;
        try { validate({...data,events}); } catch { bad=true; }
        check(bad,'应拒绝重复曝光、未知节目或非二值标签');
      }
      return '432 行 · 94 次点击 · U12 在第 3 轮零点击';
    }],
    [[rate,order,popular], check => {
      check(rate([])===0.5 && rate([{y:1}])===2/3,'分子加 1，分母加 2');
      const rows=popular([{id:'Z'},{id:'T'},{id:'K'}],[{id:'Z',y:1},{id:'T',y:0}]);
      check(rows.map(r=>r.id).join('')==='ZKT','未曝光项的平滑分应为 0.5');
      const {items,events}=sample();
      return '第一轮热门前三 · '+popular(items,events.filter(e=>e.at===1)).slice(0,3).map(x=>x.id).join(' → ');
    }],
    [[dot,sigmoid,factors], check => {
      const a=factors([{user:'x',id:'Y',y:1}],1);
      const u=0.2*Math.sin(1);
      check(Math.abs(a.shows.get('Y')[0]-0.06*u)<1e-10,'物品更新要用旧的用户坐标');
      check(Math.abs(a.people.get('x')[0]-u*0.9988)<1e-10,'别漏正则项');
      const s=sample().events.filter(e=>e.at===1), {people,shows}=factors(s);
      const p=id=>sigmoid(dot(people.get('U1'),shows.get(id)));
      check(p('A')>p('B') && shows.get('A').length===4,'同一用户对 A 的预测应高于 B');
      return 'U1 × A 为 '+p('A').toFixed(4)+' · U1 × B 为 '+p('B').toFixed(4);
    }],
    [[snapshot,retrieve], check => {
      const {items,events}=sample(), view=snapshot(items,events.filter(e=>e.at===1));
      const pool=retrieve(view,'U1',4);
      check(new Set(pool.map(x=>x.id)).size===pool.length && pool.some(x=>x.sources.length>1),'用 id 合并，并保留来源');
      check(retrieve(view,'new',3).every(r=>r.sources.join()==='热门'),'新用户只看热门');
      check(view.features('U1','D')[2]===4/6,'U1 在科学主题上看了 4 期、点击 3 期');
      return 'U1 × D 的四维输入 '+view.features('U1','D').map(x=>x.toFixed(4)).join(' / ');
    }],
    [[training,fit,train], check => {
      const data=sample(), rows=training(data.items,data.events);
      check(rows.length===288 && !rows.some(e=>e.at===1),'第一轮只作历史，不能给自己造特征');
      const w=fit([{x:[1,0,1,0],y:1}],1);
      check(w.join()==='0.4,0,0.4,0','零权重、一步更新，注意学习率和符号');
      const flipped=data.events.map(e=>({...e,y:e.at===3?1-e.y:e.y}));
      const next=training(data.items,flipped);
      check(rows.every((r,i)=>r.x.join()===next[i].x.join()),'改第 3 轮标签不应改变自身特征');
      return '288 × 4 · 拟合权重 '+train(data).w.map(x=>x.toFixed(4)).join(' / ');
    }],
    [[recommend], check => {
      const m=train(sample()), a=recommend(m,'U1',4,0);
      check(a.feed.length===3 && a.feed.every((r,i)=>r.id===a.pool[i].id),'扣分为零时应按原分排序');
      const b=recommend(m,'U1',4,1);
      check(b.feed[0].topic!==b.feed[1].topic && b.feed[0].id===a.feed[0].id,'只惩罚已经出现的主题');
      check(recommend(m,'new',2).feed.length===2,'候选不足时不虚构第三项');
      return '不扣分 '+a.feed.map(r=>r.id).join('')+' · 扣 1 分 '+b.feed.map(r=>r.id).join('');
    }],
    [[metrics,evaluate], check => {
      const p=metrics([{id:'X'},{id:'B'}],new Set(['B','C']));
      check(p.recall===0.5 && Math.abs(p.ndcg-0.3868528072)<1e-8,'命中在第 2 位，分母含两个正例');
      const data=sample(), report=evaluate(data,3,4,0.08);
      check(report.rows.length===11 && report.empty===1,'12 人中 11 人有正例');
      const short={...data,events:data.events.slice(1)};
      check(evaluate(short,1,4,0).partial===1,'全目录对照不能使用只有部分曝光的用户');
      return '11 人可比较 · 1 人无正例 · U1 的候选覆盖 '+report.rows[0].covered;
    }],
    [[settle,run], check => {
      const first=run(), clicked=first.receipt.ids[0];
      const next=run({data:first.data,receipt:first.receipt,clicked:[clicked,clicked]});
      check(next.n===291 && next.data.events.slice(-3).map(e=>e.y).join()==='1,0,0','每项只结算一次');
      check(first.data.events.length===432 && JSON.stringify(next.report)===JSON.stringify(first.report),'训练反馈不能回填历史评测');
      for (const input of [{data:next.data},{user:'U2'},{clicked:['?']}]) {
        let bad=false;
        try { run({receipt:first.receipt,clicked:[],...input}); } catch { bad=true; }
        check(bad,'过期、串用户或未展示的点击都应失败');
      }
      return '432 → 435 行 · 旧曝光被拒绝 · 第 3 轮报告不变';
    }]
  ];
  stages.exam = check=>{
    const d=sample();
    const data={items:[...d.items,{id:'Z',title:'海风',topic:'自然',text:'夜里，潮水涨起来了。'}],events:d.events};
    const user='新听众';
    const first=run({data,user});
    check(first.cold && first.feed[0].id==='Z' && first.feed[0].score===0.5,'新节目零曝光，检查平滑与冷启动');
    check(first.report.partial===12 && !first.report.rows.length,'旧日志没有 Z 的曝光，不能假设未点击');
    const second=run({data,user,receipt:first.receipt,clicked:['Z','Z']});
    const added=second.data.events.filter(e=>e.at===4);
    check(added.length===3 && new Set(added.map(e=>e.id)).size===3 &&
      added.every(e=>e.user===user && e.y===Number(e.id==='Z')) && added.some(e=>e.id==='Z'),
      '核对新增曝光，Z 点两次也只有一个正例');
    check(!second.cold && second.n===291 && second.receipt.at===5,'结算后要重建用户向量并重新训练');
    return 'Z 首位 · 0.5000 → 旧报告排除 12 人\n新听众 3 条曝光、1 个正例 → 291 行排序样本，进入第 5 轮';
  };
  return stages;
}

if (typeof module !== 'undefined') module.exports = stationLessons;
