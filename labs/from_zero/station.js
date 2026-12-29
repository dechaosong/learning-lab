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
  // The extension starts with the same functions and log as the nine-chapter application.
  function historyAt(data, at) {
    validate(data);
    if (!Number.isSafeInteger(at) || at<1) throw Error('评测轮次必须为正整数');
    const start=new Map();
    for (const item of data.items) {
      const t=item.from===undefined ? 1 : item.from;
      if (!Number.isSafeInteger(t) || t<1) throw Error('上架轮次无效 '+item.id);
      start.set(item.id,t);
    }
    for (const e of data.events)
      if (e.at<start.get(e.id)) throw Error('上架前曝光 '+e.id);
    const items=data.items.filter(r=>start.get(r.id)<=at);
    const past=data.events.filter(e=>e.at<at);
    const test=data.events.filter(e=>e.at===at);
    const cases=[], partial=[], empty=[];
    for (const user of new Set(test.map(e=>e.user))) {
      const seen=test.filter(e=>e.user===user);
      if (seen.length!==items.length) { partial.push(user); continue; }
      const truth=seen.filter(e=>e.y).map(e=>e.id);
      if (!truth.length) { empty.push(user); continue; }
      cases.push({user,truth});
    }
    return {items,past,cases,partial,empty};
  }

  function overlap(a,b) {
    if (!a || !b) return 0;
    const length=Math.sqrt(dot(a,a)*dot(b,b));
    return length ? Math.max(0,Math.min(1,dot(a,b)/length)) : 0;
  }

  function diversify(pool,shows,lambda) {
    if (!Number.isFinite(lambda) || lambda<0 || lambda>1) throw Error('λ 应在 0 到 1 之间');
    const feed=[];
    while (feed.length<3 && feed.length<pool.length) {
      const remaining=pool.filter(r=>!feed.some(f=>f.id===r.id));
      const round=remaining.map(({id,score})=>{
        const similarity=Math.max(0,...feed.map(f=>overlap(shows.get(id),shows.get(f.id))));
        return {id,score,similarity,value:lambda*score-(1-lambda)*similarity};
      });
      round.sort((a,b)=>b.value-a.value || order(a,b));
      feed.push(round[0]);
    }
    return feed;
  }

  function fourth() {
    const data=sample();
    const clicks=['AG','BK','CI','AJ','EK','FL','DG','BH','CL','AK','CH','DI'];
    clicks.forEach((ids,i)=>{
      for (const item of data.items)
        data.events.push({at:4,user:'U'+(i+1),id:item.id,y:Number(ids.includes(item.id))});
    });
    return data;
  }

  function investigate({data=fourth(),at=3,width=4,lambda=0.6}={}) {
    if (!Number.isSafeInteger(width) || width<1) throw Error('召回宽度必须为正整数');
    const {items,past,cases,partial,empty}=historyAt(data,at);
    const result={at,width,lambda,partial,empty,training:past.length,available:items.length,rows:[],summary:null};
    if (!cases.length) return result;
    const model=train({items,events:past});
    const {shows}=factors(past);
    const describe=(list,pos)=>({
      ids:list.slice(0,3).map(r=>r.id),
      topics:new Set(list.slice(0,3).map(r=>model.items.get(r.id).topic)).size,
      ...metrics(list,pos)
    });
    for (const {user,truth} of cases) {
      const pos=new Set(truth);
      const {pool}=recommend(model,user,width,0);
      const picks=diversify(pool,shows,lambda);
      const a=describe(pool,pos), b=describe(picks,pos);
      const candidates=pool.map(r=>r.id);
      const covered=truth.filter(id=>candidates.includes(id)).length/pos.size;
      result.rows.push({user,truth,candidates,covered,a,b,picks,delta:b.ndcg-a.ndcg});
    }
    const rows=result.rows;
    const mean=f=>rows.reduce((s,r)=>s+f(r),0)/rows.length;
    const version=k=>({
      ndcg:mean(r=>r[k].ndcg),recall:mean(r=>r[k].recall),topics:mean(r=>r[k].topics),
      reach:new Set(rows.flatMap(r=>r[k].ids)).size/items.length
    });
    const wins=rows.filter(r=>r.delta>0).length, losses=rows.filter(r=>r.delta<0).length;
    result.summary={a:version('a'),b:version('b'),covered:mean(r=>r.covered),
      delta:mean(r=>r.delta),wins,losses,ties:rows.length-wins-losses};
    return result;
  }

  stages.extra=[
    [[historyAt],check=>{
      const d=sample();
      d.items.push({id:'Z',title:'海风',topic:'自然',text:'潮声',from:4});
      const three=historyAt(d,3);
      check(three.items.length===12 && three.past.length===288 && three.past.every(e=>e.at<3) &&
        three.cases.length===11 && three.empty.join()==='U12' && !three.partial.length,
        '按当时目录算人数。U12 看满了，没有点击');
      check(three.cases.find(r=>r.user==='U1').truth.slice().sort().join()==='G,J','只用本轮点击判分');
      d.events.push({user:'U1',at:4,id:'Z',y:1});
      const four=historyAt(d,4);
      check(four.items.length===13 && four.partial.join()==='U1' && !four.cases.length,'曝光不足不能补零');
      let failed=false;
      try {historyAt({...d,events:[{user:'X',at:2,id:'Z',y:0}]},3);} catch {failed=true;}
      check(failed,'检查上架前曝光');
      return '第 3 轮 · 288 条历史，11 人可比，1 人无点击。第 4 轮 1 人曝光不全';
    }],
    [[overlap,diversify],check=>{
      const pool=['C','A','B'].map((id,i)=>({id,score:[0.5,0.9,0.8][i]}));
      const shows=new Map([['A',[1,0]],['B',[3,4]],['C',[0,1]]]);
      check(Math.abs(overlap([1,0],[3,4])-0.6)<1e-9 && overlap([1,0],[-1,0])===0 &&
        overlap([0,0],[1,0])===0 && overlap(undefined,[1,0])===0,'归一化，负值截零，处理缺失和零向量');
      const list=diversify(pool,shows,0.6);
      check(list.map(r=>r.id).join('')==='ACB' && Math.abs(list[1].value-0.3)<1e-9 &&
        Math.abs(list[2].similarity-0.8)<1e-9 && Math.abs(list[2].value-0.16)<1e-9,
        '第二步选 C，最后一步 B 要与 A 和 C 都比较');
      check(diversify(pool,shows,1).map(r=>r.id).join('')==='ABC' && pool[0].id==='C' &&
        diversify(pool.slice(0,1),shows,0).length===1,'λ=1 恢复原始分顺序，别改输入或补位');
      return 'λ=0.6 · A → C → B · 最后一步相似度 0.8';
    }],
    [[fourth,investigate],check=>{
      const control=investigate({lambda:1});
      check(control.rows.length===11 && control.summary.ties===11 && control.summary.delta===0 &&
        Math.abs(control.summary.a.ndcg-0.3842085805)<1e-8,'检查第 3 轮对照组的 11 人与原始分排序');
      const test=investigate({lambda:0.6,width:4});
      check(test.rows.every(r=>r.b.recall<=r.covered && r.a.recall<=r.covered &&
        r.b.ids.join()===r.picks.map(p=>p.id).join()) && test.summary.losses+test.summary.wins>0,
        '两份榜单用同一候选池，核对逐人得失');
      const u4=test.rows.find(r=>r.user==='U4');
      check(u4 && u4.a.ids.join()==='A,G,D' && u4.b.ids.join()==='A,J,C' &&
        u4.candidates.includes('D') && Math.abs(u4.delta+0.6934264036)<1e-8,
        'U4 的 D 和 G 都在池里，B 应少命中两项');
      check(Math.abs(test.summary.b.topics-20/11)<1e-8 && test.summary.ties===4 &&
        Math.abs(test.summary.covered-20/22)<1e-8 && investigate({lambda:0.4}).summary.b.reach===0.5,
        '每屏主题数按人平均。目录覆盖率对所有人最终出现过的节目去重');
      const d=fourth(), hold=investigate({data:d,at:4});
      check(d.events.length===576 && hold.training===432 && hold.rows.length===12 &&
        hold.rows.find(r=>r.user==='U12').truth.slice().sort().join()==='D,I','第 4 轮只能用 432 条历史训练');
      const empty=investigate({data:sample(),at:4});
      check(!empty.rows.length && empty.summary===null,'没有可比请求时不报均值');
      return '第 3 轮 '+test.summary.wins+' 胜 / '+test.summary.ties+' 平 / '+test.summary.losses+' 负 · 第 4 轮独立重训';
    }]
  ];
  stages.extra.exam=check=>{
    const data=fourth();
    data.items.push({id:'Z',title:'新节目',topic:'音乐',text:'夜曲',from:4});
    const old=investigate({data,at:3,lambda:0.6});
    check(old.rows.length===11 && old.summary.wins===2 && old.summary.losses===5,
      '未来节目不得改变旧榜');
    const incomplete=investigate({data,at:4});
    check(incomplete.partial.length===12 && incomplete.summary===null,'不能填充不存在的曝光');
    data.events.push({user:'U4',id:'Z',at:4,y:1});
    const one=investigate({data,at:4,width:1,lambda:1});
    check(one.rows.length===1 && one.partial.length===11 && one.rows[0].user==='U4' &&
      one.rows[0].truth.length===3 && one.summary.delta===0 && one.summary.a.recall<=one.summary.covered,
      '只给 U4 补一条真实曝光，不能让其余听众进入分母');
    return '新节目只在第 4 轮出现 · 可比听众 11 → 0 → 1 · 相同算法差值为零';
  };
  return stages;
}

if (typeof module !== 'undefined') module.exports = stationLessons;
