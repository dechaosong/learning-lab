(function (root) {
  'use strict';
  const VOCAB = ['0', '1', 'EOS'];
  const ITEMS = [
    { id: 'A', name: '星空入门', category: 'S', code: ['0', '0'] },
    { id: 'B', name: '科学漫画', category: 'S', code: ['0', '1'] },
    { id: 'C', name: '深空观察', category: 'S', code: ['1', '0'] },
    { id: 'D', name: '山城故事', category: 'N', code: ['1', '1'] },
    { id: 'E', name: '长篇山行', category: 'N', code: ['1', '1', '0'] }
  ];
  // Original public synthetic transitions; neither paper data nor private logs.
  const outcomes = ['A','B','C','A','B','C','A','B','C','C','C','D', 'E','D','E','D','E','B','E','D','E','C','E','D'];
  const TRAIN = outcomes.map((target, i) => ({ id: 'r' + (i + 1), time: i + 1, visible: i + 1,
    history: i < 12 ? (i % 2 ? ['C','A'] : ['A','B']) : (i % 2 ? ['A','D'] : ['D','E']), target }));
  const HOLDOUT = [
    { id: 'h1', time: 50, visible: 50, history: ['A','B'], target: 'C' },
    { id: 'h2', time: 50, visible: 50, history: ['C','A'], target: 'C' },
    { id: 'h3', time: 50, visible: 50, history: ['D','E'], target: 'E' },
    { id: 'h4', time: 50, visible: 50, history: ['A','D'], target: 'D' }
  ];
  const DEFAULT = { alpha: 0.5, encoding: 'variable', context: 'S', beam: 2, pool: ['A','B','D','E'], collision: false };
  function catalog(encoding, collision) {
    if (!['variable', 'fixed'].includes(encoding)) throw Error('编码方案无效。');
    const fixed = ['000','001','100','110','111'];
    return ITEMS.map((x, i) => ({ ...x, code: (encoding === 'fixed' ? fixed[i].split('') : x.code.slice()) }))
      .map((x, i, all) => collision && i === 4 ? { ...x, code: all[3].code.slice() } : x);
  }
  function validateCatalog(cat) {
    if (!Array.isArray(cat) || !cat.length) throw Error('目录必须非空。');
    const ids = new Set(), codes = new Set();
    cat.forEach(x => {
      if (!x || !/^[A-Z]$/.test(x.id) || ids.has(x.id)) throw Error('物品ID必须唯一。');
      if (!Array.isArray(x.code) || x.code.length < 1 || x.code.length > 3 || x.code.some(t => t !== '0' && t !== '1')) throw Error('人工编码仅允许1–3位0/1。');
      const key = x.code.join('');
      if (codes.has(key)) throw Error('编码碰撞：两个物品共享完整编码，无法唯一查表。请恢复默认。');
      if (!['S','N'].includes(x.category)) throw Error('历史类别无效。');
      ids.add(x.id); codes.add(key);
    });
    return true;
  }
  function validateConfig(c) {
    if (typeof c.alpha !== 'number' || !Number.isFinite(c.alpha) || c.alpha < 0.05 || c.alpha > 5) throw Error('平滑α须为0.05–5之间的有限数。');
    if (!Number.isInteger(c.beam) || c.beam < 1 || c.beam > 5) throw Error('beam宽度须为1–5整数。');
    if (!['S','N'].includes(c.context)) throw Error('请求类别无效。');
    if (typeof c.collision !== 'boolean' || !Array.isArray(c.pool) || new Set(c.pool).size !== c.pool.length || c.pool.some(id => !ITEMS.some(x => x.id === id))) throw Error('候选池配置无效。');
    validateCatalog(catalog(c.encoding, c.collision));
    return { ...c, pool: c.pool.slice() };
  }
  function number(raw) {
    if (typeof raw !== 'string' || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw.trim())) throw Error('请输入普通十进制数，不能留空。');
    const n = Number(raw); if (!Number.isFinite(n)) throw Error('数值必须有限。'); return n;
  }
  function contextOf(history, cat) {
    if (!Array.isArray(history) || !history.length || history.some(id => !cat.some(x => x.id === id))) throw Error('历史必须包含目录中的物品。');
    return cat.find(x => x.id === history[history.length - 1]).category;
  }
  function targets(row, cat) {
    const item = cat.find(x => x.id === row.target);
    if (!item) throw Error('训练目标不在目录。');
    const context = contextOf(row.history, cat), tokens = item.code.concat('EOS');
    return tokens.map((token, j) => ({ context, prefix: tokens.slice(0, j), input: j ? tokens[j - 1] : 'BOS', target: token }));
  }
  const key = (context, prefix) => context + ':' + prefix.join('');
  function createModel(alpha, cat) {
    validateCatalog(cat);
    if (!Number.isFinite(alpha) || alpha < 0.05 || alpha > 5) throw Error('α超出范围。');
    return { alpha, cat: cat.map(x => ({ ...x, code: x.code.slice() })), counts: {}, itemCounts: {}, seen: [] };
  }
  function fitOne(model, row) {
    if (!Number.isFinite(row.time) || !Number.isFinite(row.visible) || row.time > 40 || row.visible > 40) throw Error('拒绝拟合：训练事件或可见时刻晚于40。');
    if (model.seen.includes(row.id)) throw Error('同一训练行不能重复累计。');
    const out = { ...model, counts: { ...model.counts }, itemCounts: { ...model.itemCounts }, seen: model.seen.concat(row.id) };
    targets(row, model.cat).forEach(t => {
      const k = key(t.context, t.prefix), counts = out.counts[k] ? out.counts[k].slice() : [0,0,0];
      counts[VOCAB.indexOf(t.target)] += 1; out.counts[k] = counts;
    });
    const context = contextOf(row.history, model.cat), counts = (out.itemCounts[context] || model.cat.map(() => 0)).slice();
    counts[model.cat.findIndex(x => x.id === row.target)] += 1; out.itemCounts[context] = counts;
    return out;
  }
  function conditional(model, context, prefix) {
    if (!['S','N'].includes(context) || !Array.isArray(prefix) || prefix.some(t => t !== '0' && t !== '1')) throw Error('条件上下文或前缀无效。');
    const counts = model.counts[key(context, prefix)] || [0,0,0], total = counts.reduce((a,b) => a+b,0);
    return VOCAB.map((token, j) => ({ token, count: counts[j], probability: (counts[j] + model.alpha) / (total + 3 * model.alpha) }));
  }
  function path(model, context, code) {
    const tokens = code.concat('EOS'), steps = tokens.map((token, j) => {
      const prefix = tokens.slice(0,j), row = conditional(model, context, prefix).find(x => x.token === token);
      return { prefix, token, ...row };
    });
    const logProbability = steps.reduce((a,x) => a + Math.log(x.probability),0);
    return { probability: Math.exp(logProbability), logProbability, steps };
  }
  function compare(a,b) {
    const diff = b.probability - a.probability;
    if (Math.abs(diff) > 1e-12) return diff;
    if (a.tokens && b.tokens) return a.tokens.join('/').localeCompare(b.tokens.join('/'), 'en');
    return String(a.id || '').localeCompare(String(b.id || ''), 'en');
  }
  function leaves(model, context, pool) {
    const ids = pool === undefined ? model.cat.map(x => x.id) : pool;
    if (!Array.isArray(ids) || new Set(ids).size !== ids.length || ids.some(id => !model.cat.some(x => x.id === id))) throw Error('候选物品无效。');
    return model.cat.filter(x => ids.includes(x.id)).map(x => ({ ...x, ...path(model,context,x.code) })).sort(compare);
  }
  function classify(model, context) {
    const counts = model.itemCounts[context] || model.cat.map(() => 0), n = counts.reduce((a,b) => a+b,0);
    return model.cat.map((x,j) => ({ id:x.id, probability:(counts[j]+model.alpha)/(n+model.cat.length*model.alpha) })).sort(compare);
  }
  function decode(model, context, width, constrained, pool) {
    if (!Number.isInteger(width) || width < 1 || width > 5) throw Error('beam宽度无效。');
    const allowed = leaves(model, context, pool).map(x => ({ id:x.id, tokens:x.code.concat('EOS') }));
    const maxSteps = Math.max(...model.cat.map(x => x.code.length)) + 1;
    let beam = [{ tokens:[], probability:1, done:false }], expansions = 0;
    const trace = [];
    if (constrained && !allowed.length) return { results:[], trace:[], expansions:0 };
    for (let step=0; step<maxSteps && beam.some(x => !x.done); step++) {
      const expanded = [];
      beam.forEach(state => {
        if (state.done) { expanded.push(state); return; }
        conditional(model, context, state.tokens).forEach(next => {
          const tokens = state.tokens.concat(next.token);
          if (constrained && !allowed.some(x => tokens.every((t,j) => x.tokens[j] === t))) return;
          expansions++;
          const done = next.token === 'EOS', item = done && model.cat.find(x => x.code.join('/') === tokens.slice(0,-1).join('/'));
          expanded.push({ tokens, probability:state.probability*next.probability, done, id:item ? item.id : null });
        });
      });
      expanded.sort(compare); beam = expanded.slice(0,width);
      trace.push({ step:step+1, expanded, kept:beam.slice() });
    }
    return { results:beam, trace, expansions };
  }
  function enumerate(model, context) {
    const stops = [], truncated = [], limit = Math.max(...model.cat.map(x => x.code.length)) + 1;
    function walk(prefix, probability) {
      if (prefix.length === limit) { truncated.push({tokens:prefix,probability}); return; }
      conditional(model,context,prefix).forEach(next => {
        const tokens=prefix.concat(next.token), p=probability*next.probability;
        if (next.token === 'EOS') {
          const item=model.cat.find(x => x.code.join('/') === prefix.join('/'));
          stops.push({tokens,probability:p,id:item ? item.id : null});
        } else walk(tokens,p);
      });
    }
    walk([],1); stops.sort(compare);
    const sum = xs => xs.reduce((a,x) => a+x.probability,0);
    return { stops, truncated, validMass:sum(stops.filter(x=>x.id)), invalidMass:sum(stops.filter(x=>!x.id)), truncatedMass:sum(truncated) };
  }
  function nll(model, rows) {
    let loss=0, tokensCount=0;
    rows.forEach(row => targets(row, model.cat).forEach(t => {
      loss-=Math.log(conditional(model,t.context,t.prefix).find(x=>x.token===t.target).probability); tokensCount++;
    }));
    return { loss:tokensCount ? loss/tokensCount : null, tokens:tokensCount, samples:rows.length };
  }
  function evaluate(model, pool) {
    const modes=['完整AR叶子','同分数候选检索','约束beam-2','一步分类（不同目标）'];
    return modes.map((mode,j) => {
      const rows=HOLDOUT.map(row => {
        const c=contextOf(row.history,model.cat);
        const ranked = j===0 ? leaves(model,c) : j===1 ? leaves(model,c,pool) : j===2 ? decode(model,c,2,true).results.filter(x=>x.done&&x.id) : classify(model,c);
        const ids=ranked.slice(0,2).map(x=>x.id), rank=ids.indexOf(row.target)+1;
        return { id:row.id,target:row.target,ids,hit:rank>0?1:0,ndcg:rank>0?1/Math.log2(rank+1):0 };
      });
      return { mode, rows, positives:4, hits:rows.reduce((a,x)=>a+x.hit,0), recall:rows.reduce((a,x)=>a+x.hit,0)/4, ndcg:rows.reduce((a,x)=>a+x.ndcg,0)/4 };
    });
  }
  function verifyCode(raw, cat, pool) {
    validateCatalog(cat);
    if (typeof raw !== 'string' || !/^[01](?:\/[01]){0,2}\/EOS$/.test(raw.trim())) return { ok:false, message:'格式或EOS缺失：需如1/1/EOS；不把前缀自动当作完整物品。' };
    const code=raw.trim().split('/').slice(0,-1), item=cat.find(x=>x.code.join('/')===code.join('/'));
    if (!item) return {ok:false,message:'已停止，但编码不在当前目录：无效ID。'};
    if (!pool.includes(item.id)) return {ok:false,message:'映射到'+item.id+'，但不在当前候选池。生成到它不能补成候选检索的结果。'};
    return {ok:true,message:'有效且在池内：'+item.id+' '+item.name+'。这不证明相关性。',id:item.id};
  }
  function initialState(config) { return { config:{...DEFAULT,...config,pool:(config&&config.pool?config.pool:DEFAULT.pool).slice()}, stage:0, model:null, fitted:0, trace:[] }; }
  function editState(state, config) { return initialState({...state.config,...config}); }
  function stepState(state) {
    const config=validateConfig(state.config), cat=catalog(config.encoding,config.collision);
    if (state.stage === 0) return {...state,config,stage:1};
    if (state.stage === 1) {
      const model=createModel(config.alpha,cat);
      return {...state,stage:2,model,trace:[{fitted:0,train:nll(model,TRAIN).loss,held:nll(model,HOLDOUT).loss}]};
    }
    if (state.stage === 2 && state.fitted < TRAIN.length) {
      const model=fitOne(state.model,TRAIN[state.fitted]), fitted=state.fitted+1;
      return {...state,model,fitted,trace:state.trace.concat({fitted,train:nll(model,TRAIN).loss,held:nll(model,HOLDOUT).loss})};
    }
    return {...state,stage:Math.min(5,state.stage+1)};
  }
  function runState(state) { let out=state; for(let j=0;j<32&&out.stage<5;j++) out=stepState(out); return out; }
  const API={VOCAB,ITEMS,TRAIN,HOLDOUT,DEFAULT,catalog,validateCatalog,validateConfig,number,contextOf,targets,createModel,fitOne,conditional,path,leaves,classify,decode,enumerate,nll,evaluate,verifyCode,initialState,editState,stepState,runState};
  if (typeof module !== 'undefined' && module.exports) module.exports=API;
  root.GenerativeRecommendation=API;
  if (typeof document === 'undefined') return;
  const $=id=>document.getElementById(id); if (!$('grLab')) return;
  let state=initialState();
  const fmt=n=>n===null?'未定义':n.toFixed(6), esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function table(headers, rows) { return '<table class="matrix-table"><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'; }
  function readConfig() { return {alpha:number($('grAlpha').value),encoding:$('grEncoding').value,context:$('grContext').value,beam:number($('grBeam').value),pool:ITEMS.filter(x=>$('grPool'+x.id).checked).map(x=>x.id),collision:$('grCollision').checked}; }
  function setControls(c) { $('grAlpha').value=c.alpha; $('grEncoding').value=c.encoding; $('grContext').value=c.context; $('grBeam').value=c.beam; $('grCollision').checked=c.collision; ITEMS.forEach(x=>$('grPool'+x.id).checked=c.pool.includes(x.id)); }
  function hideResults() { for(let j=1;j<=5;j++) $('grPanel'+j).hidden=true; $('grCodeFeedback').textContent=''; }
  let split='train';
  function drawCells() {
    const rows=split==='train'?TRAIN:HOLDOUT;
    const color=split==='train'?'#dce8fe':'#cef1e6';
    const cat=state.model.cat;
    const examples=cat.map(item=>{
      const count=rows.filter(row=>row.target===item.id).length;
      const positions=targets({...rows[0],target:item.id},cat);
      const cells=Array.from({length:4},(_,index)=>{
        const step=positions[index];
        if(!count)return '<td>—</td>';
        return step?'<td style="background:'+color+'">'+(index?step.input:'BOS')+' → '+step.target+'</td>':
          '<td style="background:#e8ebef;color:#536173">PAD 跳过</td>';
      });
      return '<tr><th>'+item.id+' × '+count+'</th>'+cells.join('')+'<td>'+count*positions.length+'</td></tr>';
    });
    const total=nll(state.model,rows).tokens;
    $('grCells').innerHTML='<table class="matrix-table"><caption>'+
      (split==='train'?'训练':'留出')+' · 输入 → 目标，共 '+total+' 个有效位置</caption>'+
      '<thead><tr><th>物品 × 条数</th><th>位置 1</th><th>位置 2</th><th>位置 3</th><th>位置 4</th><th>计入</th></tr></thead><tbody>'+
      examples.join('')+'</tbody></table>';
    $('grTrainCells').setAttribute?.('aria-pressed',String(split==='train'));
    $('grHeldCells').setAttribute?.('aria-pressed',String(split==='held'));
  }
  function chooseSplit(name){
    if(!state.model)return;
    split=name;
    drawCells();
  }
  $('grTrainCells').addEventListener('click',()=>chooseSplit('train'));
  $('grHeldCells').addEventListener('click',()=>chooseSplit('held'));
  $('grChart').addEventListener('click',event=>{
    const name=event.target.getAttribute('data-split');
    if(name)chooseSplit(name);
  });
  function render() {
    hideResults(); $('grError').textContent='';
    $('grStage').textContent=state.stage===0?'尚未运行。先预测：哪条完整编码概率最高？':'阶段 '+state.stage+'/5'+(state.stage===2?' · 已拟合 '+state.fitted+'/24 条；单步继续累加一条。':' · 单步继续揭示。');
    for(let j=1;j<=state.stage;j++) $('grPanel'+j).hidden=false;
    if(state.stage<1)return;
    const c=state.config, cat=catalog(c.encoding,false);
    $('grCatalog').innerHTML=table(['物品 / 名称','人工类别','人工ID token（结束时另加EOS）'],cat.map(x=>[x.id+' '+x.name,x.category,x.code.join('/')]));
    $('grSamples').innerHTML=table(['行/事件=可见时刻','历史（输入）','截断类别','下一物品（训练目标）'],TRAIN.concat(HOLDOUT).map(x=>[x.id+' @'+x.time,x.history.join(' → '),contextOf(x.history,cat),x.target+(x.time>40?' · 留出，绝不拟合':'')]));
    const ex={...TRAIN[0],target:'E'}, ts=targets(ex,cat);
    $('grShift').innerHTML=table(['位置','teacher forcing 输入','已知目标前缀','shift后的监督目标'],ts.map((x,i)=>[i+1,i===0?'历史[A,B] | BOS':x.input,x.prefix.join('/')||'空',x.target]));
    if(state.stage<2)return;
    const model=state.model, train=nll(model,TRAIN), held=nll(model,HOLDOUT);
    $('grFitNote').textContent='实际计数拟合 '+state.fitted+'/24条。固定训练 '+train.tokens+' 个目标token（含EOS），NLL='+fmt(train.loss)+'；固定留出 '+held.tokens+' 个目标token，NLL='+fmt(held.loss)+'。留出只前向，未进入计数。';
    drawCells();
    const prefixes=['',...new Set(cat.flatMap(x=>x.code.map((_,i)=>x.code.slice(0,i+1).join(''))))];
    $('grCounts').innerHTML=table(['类别','前缀','0:计数 / P','1:计数 / P','EOS:计数 / P'],prefixes.map(p=>[c.context,p||'空',...conditional(model,c.context,p.split('')).map(x=>x.count+' / '+fmt(x.probability))]));
    const maxY=Math.max(...state.trace.flatMap(x=>[x.train,x.held]))*1.1, yPos=v=>210-v/maxY*170, points=k=>state.trace.map(x=>(50+x.fitted/24*530)+','+yPos(x[k])).join(' '), dots=state.trace.length===1?'<circle data-split="train" style="cursor:pointer" cx="50" cy="'+yPos(state.trace[0].train)+'" r="4.5" fill="#3866d9"/><circle data-split="held" style="cursor:pointer" cx="50" cy="'+yPos(state.trace[0].held)+'" r="4.5" fill="#188778"/>':'';
    $('grChart').innerHTML='<svg viewBox="0 0 650 265" role="img" aria-label="固定集合平均token负对数似然，横轴已拟合样本0到24，纵轴NLL，单位nat每token"><path d="M50 35V210H600" fill="none" stroke="#65788c"/><text x="12" y="20">nat/token</text><text x="12" y="43">'+fmt(maxY).slice(0,4)+'</text><text x="28" y="214">0</text><text x="48" y="232">0</text><text x="566" y="232">24</text><text x="230" y="255">已拟合样本数（条）</text><polyline data-split="train" style="cursor:pointer" points="'+points('train')+'" fill="none" stroke="#3866d9" stroke-width="3"/><polyline data-split="held" style="cursor:pointer" points="'+points('held')+'" fill="none" stroke="#188778" stroke-width="3"/>'+dots+'<text x="380" y="20" fill="#3866d9">蓝：训练</text><text x="490" y="20" fill="#188778">绿：留出</text></svg>';
    $('grTrace').innerHTML=table(['已拟合条数','训练NLL nat/token','留出NLL nat/token'],state.trace.map(x=>[x.fitted,fmt(x.train),fmt(x.held)]));
    if(state.stage<3)return;
    const full=leaves(model,c.context), mass=enumerate(model,c.context), best=full[0];
    $('grLeaves').innerHTML=table(['全目录名次','物品','完整token序列','原始AR概率（含EOS）','log P','同目标检索池'],full.map((x,i)=>[i+1,x.id,x.code.concat('EOS').join('/'),fmt(x.probability),fmt(x.logProbability),c.pool.includes(x.id)?'在池内':'被遗漏']));
    $('grPath').innerHTML=table(['当前最优 '+best.id+' 的前缀','下一个token','条件概率'],best.steps.map(x=>[x.prefix.join('/')||'空',x.token,fmt(x.probability)]));
    $('grMass').textContent='完整合法叶质量='+fmt(mass.validMass)+'；无效停止串质量='+fmt(mass.invalidMass)+'；预算内未停止质量='+fmt(mass.truncatedMass)+'；三者和='+fmt(mass.validMass+mass.invalidMass+mass.truncatedMass)+'。没有把合法叶概率重新归一化。';
    $('grUnconstrained').innerHTML=table(['未约束停止串（完整枚举）','原始概率','目录映射'],mass.stops.map(x=>[x.tokens.join('/'),fmt(x.probability),x.id||'无效 / 过早EOS']));
    if(state.stage<4)return;
    const greedy=decode(model,c.context,1,true), beam=decode(model,c.context,c.beam,true), free=decode(model,c.context,c.beam,false);
    const result=d=>d.results.map(x=>(x.id||(x.done?'已停止但ID无效':'预算内未停止'))+' ['+x.tokens.join('/')+'] '+fmt(x.probability)).join('；')||'空';
    $('grDecodeNote').textContent='完整枚举最优：'+best.id+'；约束贪心：'+result(greedy)+'；约束beam-'+c.beam+'：'+result(beam)+'；未约束beam-'+c.beam+'：'+result(free)+'。约束只屏蔽非法扩展，保留原始分数，不做局部重归一。';
    $('grBeamTrace').innerHTML=table(['轮次','全部合法扩展（含原样保留的已停止路径）','保留beam'],beam.trace.map(x=>[x.step,x.expanded.map(y=>y.tokens.join('/')+' = '+fmt(y.probability)).join('；'),x.kept.map(y=>y.tokens.join('/')).join('；')]));
    $('grWork').textContent='贪心实际新扩展 '+greedy.expansions+' 条边；当前beam '+beam.expansions+' 条边。全叶对照和绘图还额外计算全部5个ID，不能把边计数称为真实延迟或速度提升。';
    if(state.stage<5)return;
    const metrics=evaluate(model,c.pool);
    $('grMetrics').innerHTML=table(['方法 / 固定k=2','命中正例 / 完整正例','Recall@2','平均NDCG@2'],metrics.map(x=>[x.mode,x.hits+' / '+x.positives,fmt(x.recall),fmt(x.ndcg)]));
    $('grEvaluation').innerHTML=table(['留出请求 / 正例','完整AR top2','同分数池内top2','约束beam2','一步分类top2'],HOLDOUT.map((x,i)=>[x.id+' / '+x.target,...metrics.map(m=>m.rows[i].ids.join('/')||'空')]));
    $('grPoolNote').textContent='当前候选池 {'+c.pool.join(',')+'}。对照只改候选集合，物品AR分数、训练和完整正例分母4保持不变。约束beam-2遍历全目录（独立于上方可调beam）。一步分类另拟合5类物品计数，不是与AR共享分布。';
  }
  function action(kind) {
    try {
      const c=readConfig(); validateConfig(c);
      if(JSON.stringify(c)!==JSON.stringify(state.config))state=editState(state,c);
      if(kind==='run')state=runState(state);
      else if(kind==='fit') { while(state.stage<2)state=stepState(state); while(state.fitted<TRAIN.length)state=stepState(state); }
      else state=stepState(state);
      render();
    } catch(e) { state=initialState(); hideResults(); $('grError').textContent=e.message; $('grStage').textContent='输入无效；旧结果已隐藏。修正后重新运行。'; }
  }
  ['grAlpha','grEncoding','grContext','grBeam','grCollision',...ITEMS.map(x=>'grPool'+x.id)].forEach(id=>$(id).addEventListener('input',()=>{
    state=initialState();hideResults();$('grError').textContent='';$('grStage').textContent='输入已编辑：旧模型、曲线、解码与指标全部作废；重新运行。';
  }));
  $('grStep').addEventListener('click',()=>action('step')); $('grRun').addEventListener('click',()=>action('run')); $('grFitAll').addEventListener('click',()=>action('fit'));
  $('grReset').addEventListener('click',()=>{split='train';state=initialState();setControls(state.config);$('grCode').value='1/0/EOS';render();});
  $('grGreedyFailure').addEventListener('click',()=>{state=initialState({...DEFAULT,beam:1});setControls(state.config);action('run');});
  $('grEarlyEOS').addEventListener('click',()=>{state=initialState({...DEFAULT,alpha:5,beam:3});setControls(state.config);action('run');});
  $('grCollisionFailure').addEventListener('click',()=>{$('grCollision').checked=true;action('run');});
  $('grCode').addEventListener('input',()=>{$('grCodeFeedback').textContent='编码已编辑，旧核验已隐藏。';});
  $('grCheckCode').addEventListener('click',()=>{try { const c=validateConfig(readConfig()), result=verifyCode($('grCode').value,catalog(c.encoding,c.collision),c.pool);$('grCodeFeedback').textContent=result.message; } catch(e){$('grCodeFeedback').textContent=e.message;} });
  $('grMissingEOS').addEventListener('click',()=>{$('grCode').value='1/1';$('grCheckCode').click();});
  $('grInvalidCode').addEventListener('click',()=>{$('grCode').value='0/1/1/EOS';$('grCheckCode').click();});
  setControls(state.config); render();
})(typeof globalThis !== 'undefined' ? globalThis : this);
