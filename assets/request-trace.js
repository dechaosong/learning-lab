// One synthetic request, carried between lessons as three explicit URL parameters.
((root) => {
  'use strict';
  const books = [
    {id:'A', topic:'山野', x:9, y:6, score:90},
    {id:'B', topic:'山野', x:7, y:6, score:83},
    {id:'C', topic:'观星', x:2, y:9, score:72},
    {id:'D', topic:'城市', x:5, y:5, score:66}
  ];
  const stages = [
    ['C.07','召回','two-tower-retrieval.html'],
    ['C.10','重排','multi-objective-reranking.html'],
    ['C.15','曝光','online-experiment-diagnostics.html']
  ];
  const depths = [2,3,4], penalties = [0,5,10,15,20,25];
  function settings(query, stage) {
    const params = new URLSearchParams(query);
    const take = (key, allowed, fallback) => allowed.find(n=>String(n)===params.get(key)) ?? fallback;
    return {depth:take('pool',depths,stage===0 ? 2 : 3),
      penalty:take('cost',penalties,stage===2 ? 15 : 0), late:params.get('late')==='1'};
  }
  function trace({depth,penalty,late}) {
    if (!depths.includes(depth) || !penalties.includes(penalty) || typeof late!=='boolean') throw Error('请核对候选数、扣分和超时开关');
    const retrieved = books.map(b=>({...b, dot:3*b.x+4*b.y})).sort((a,b)=>b.dot-a.dot);
    const pool = retrieved.slice(0,depth);
    const first = pool.reduce((a,b)=>a.score>b.score ? a : b);
    const next = pool.filter(b=>b!==first).map(b=>({...b, net:b.score-(b.topic===first.topic ? penalty : 0)}))
      .sort((a,b)=>b.net-a.net);
    const ranked = [first.id,next[0].id], shown = late ? ['A','B'] : ranked;
    const hit = Number(shown.includes('C'));
    return {retrieved, pool:pool.map(b=>b.id), recall:pool.filter(b=>['C','D'].includes(b.id)).length/2,
      first,next,ranked,shown,hit,clicks:2+hit,assigned:4,served:late ? 3 : 4};
  }
  const api={trace,settings};
  if (typeof module!=='undefined' && module.exports) module.exports=api;
  else root.RequestTrace=api;
  if (typeof document==='undefined') return;
  const host=document.querySelector('#request-walk .request-lab');
  if (!host) return;
  const stage=stages.findIndex(([chapter])=>chapter===document.body.dataset.chapter);
  const params=new URLSearchParams(location.search);
  const add=(tag,text,cls,parent=host)=>{
    const node=document.createElement(tag);
    if (cls) node.className=cls;
    if (text!=null) node.textContent=text;
    parent.append(node);
    return node;
  };
  const header=add('div',null,'request-head');
  add('strong','书店 · 请求 R07','',header);
  const reset=add('button','本节默认','btn',header);
  reset.type='button';
  const controls=add('div',null,'request-controls');
  const label=add('label','候选数 K','',controls);
  const depth=add('select',null,'',label);
  depth.id='requestPool';
  for(const n of depths) depth.add(new Option(n+' 本',String(n)));
  const slider=add('div',null,'request-cost',controls);
  const costLabel=add('label','同主题扣分','',slider);
  const value=add('output','','',costLabel);
  const cost=add('input',null,'',slider);
  cost.type='range'; cost.min=0; cost.max=25; cost.step=5; cost.id='requestPenalty';
  costLabel.htmlFor=cost.id;
  value.setAttribute('for',cost.id);
  const toggle=add('label',null,'request-timeout',controls);
  const late=add('input',null,'',toggle);
  late.type='checkbox'; late.id='requestLate';
  toggle.append('R07 超时，改用备用列表');
  const summary=add('div',null,'request-path');
  const detail=add('div',null,'request-detail');
  const verdict=add('p','','request-note');
  verdict.setAttribute('role','status');
  const nav=add('nav',null,'request-next');
  nav.setAttribute('aria-label','携带当前设置进入其他章节');
  const jumps=stages.map(([code,name],i)=>{
    const node=add(i===stage?'span':'a',code+' '+name,'',nav);
    if (i===stage) node.setAttribute('aria-current','step');
    return node;
  });
  add('small','点另一节带上当前设置。三项设置只随链接传递，单独打开章节会用本节示例。');
  const pct=(x)=>Number((100*x).toFixed(1))+'%';
  function bar(label,n,max,caption,mark) {
    const row=add('div',null,'request-bar'+(mark?' marked':''),detail);
    add('span',label,'',row);
    add('b',String(n),'',row);
    const track=add('div',null,'request-track',row);
    track.setAttribute('aria-hidden','true');
    add('i',null,'',track).style.width=(100*n/max)+'%';
    add('small',caption,'',row);
  }
  function render(){
    const state={depth:Number(depth.value), penalty:Number(cost.value),late:late.checked};
    value.value=state.penalty+' 分';
    const r=trace(state);
    summary.replaceChildren();
    for(const [key,ids] of [['候选',r.pool],['计划',r.ranked],['曝光',r.shown]]) {
      const item=add('div',null,'',summary);
      add('span',key,'',item);
      add('b',ids.join(' → '),'',item);
    }
    detail.replaceChildren();
    if(stage===0){
      add('p','按点积从高到低取前 '+state.depth+' 本。条长共用 0 到 60 的刻度。','',detail);
      for(const b of r.retrieved) bar(b.id+' · '+b.topic,b.dot,60,
        '3×'+b.x+' + 4×'+b.y+(r.pool.includes(b.id)?' · 入池':' · 未召回'),b.id==='C');
      add('p','候选召回率 = '+r.recall*2+' / 2 = '+pct(r.recall)+'。只用事后标注的 C、D 核验，标注没有参与打分。','',detail);
    } else if(stage===1){
      add('p','先选最高分 '+r.first.id+'（'+r.first.topic+'，'+r.first.score+' 分）。第二位在剩余候选中比较净分，刻度 0 到 100。','',detail);
      r.next.forEach((b,i)=>bar(b.id+' · '+b.topic,b.net,100,
        b.score+' − '+(b.score-b.net)+(i===0?' · 选为第二本':' · 落选'),b.id==='C'));
      add('p','固定的基础分为 A 90、B 83、C 72、D 66。未召回的书不会参与第二轮。','',detail);
    } else {
      add('p','实验组逐请求记录。每行依次是请求、实际曝光和点击。','',detail);
      const log=add('div',null,'request-log',detail);
      for(const row of [['R04','C → B','点 C'],['R05','D → B','未点'],['R06','B → A','点 A'],['R07',r.shown.join(' → '),r.hit?'点 C':'未点']]) {
        const line=add('div',null,'',log);
        for(const cell of row) add('span',cell,'',line);
      }
      add('p','按分配统计，实验组 '+r.clicks+'/4 = '+pct(r.clicks/r.assigned)+'，对照组 2/4 = 50%。相差 '+(r.hit?'+25':'0')+' 个百分点。','',detail);
      add('p',state.late?'错算示范：删除超时请求后成了 2/3 ≈ 66.7%。同样两次点击，表面上多出 16.7 个百分点。':'四次请求都按计划返回。打开超时开关，再比较分母为 4 和只数按时返回的区别。','',detail);
    }
    verdict.textContent= !r.pool.includes('C') ? 'C 在召回时落选。把 K 调到 3，观察重排能否选中它。'
      : !r.ranked.includes('C') ? 'C 已入池，但第二位仍是 B。把同主题扣分从 '+state.penalty+' 改成 15，再算一次。'
      : state.late ? 'C 在计划里，却因超时没有曝光。只看计划列表就会高估效果。'
      : 'C 进入第二位并展示。切换超时，看看实际曝光是否仍然相同。';
    jumps.forEach((a,i)=>{
      if (i===stage) return;
      const url=new URL(stages[i][2],location.href);
      url.searchParams.set('pool',state.depth);
      url.searchParams.set('cost',state.penalty);
      url.searchParams.set('late',Number(state.late));
      const route=params.get('route');
      if(root.COURSE?.routes.routeMeta.some(m=>m.key===route && root.COURSE.routes[m.stepsKey].some(s=>s.code===stages[i][0])))
        url.searchParams.set('route',route);
      if (params.get('preview')==='1') url.searchParams.set('preview','1');
      url.hash='request-walk';
      a.href=url.href;
    });
  }
  function apply(state) {
    depth.value=String(state.depth);
    cost.value=String(state.penalty);
    late.checked=state.late;
    render();
  }
  depth.addEventListener('change',render);
  cost.addEventListener('input',render);
  late.addEventListener('change',render);
  reset.addEventListener('click',()=>apply(settings('',stage)));
  apply(settings(location.search,stage));
  root.addEventListener('pageshow',render);
})(globalThis);
