(function(root){
  'use strict';
  const copy=x=>JSON.parse(JSON.stringify(x));
  function freeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}
  const VERSION='qinghe-objectives-v1',CUTOFF=10,IDS=freeze(['A','B','C','D','E']);
  const ITEMS=freeze([{id:'A',title:'星空入门',availableAt:0},{id:'B',title:'街角故事',availableAt:0},{id:'C',title:'河流观察',availableAt:0},{id:'D',title:'颜色练习',availableAt:0},{id:'E',title:'山间散步',availableAt:0},{id:'F',title:'未来新书',availableAt:11}]);
  const EVENTS=freeze([
    {id:'own-A',user:'reader',item:'A',time:3,knownAt:3},
    ...['A','A','B','B','B','B','B','B','B','B','C','C','C','C','D','D','E'].map((item,k)=>({id:'other-'+(k+1),user:'other-'+(k+1),item,time:k%8+1,knownAt:k%8+1})),
    {id:'late-E',user:'reader',item:'E',time:8,knownAt:11},
    {id:'future-C',user:'reader',item:'C',time:12,knownAt:12},
    {id:'future-F',user:'other',item:'F',time:12,knownAt:12}
  ]);
  const EVALUATION=freeze({time:15,candidates:['B','C','D','E'],positives:['C'],k:2});
  const NAMES=freeze({pointwise:'逐点 BCE',bpr:'成对 BPR',listwise:'列表 softmax CE'});
  const DEFAULT=freeze({objective:'bpr',distribution:'uniform',ratio:1,seed:7,learningRate:0.5,steps:4,poolMode:'normal',scores:[0,1,0.5,0,-0.5]});
  function number(raw,min,max,name,integer=false){if(!['number','string'].includes(typeof raw))throw Error(name+'须填写有限数值。');const str=String(raw).trim();if(!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(str))throw Error(name+'须填写十进制数值，不能留空。');const n=Number(str);if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isSafeInteger(n)))throw Error(name+'须在 '+min+'–'+max+' 之间'+(integer?'，且为整数。':'。'));return n;}
  function scores(raw){const a=typeof raw==='string'?raw.split(/[,，]/):raw;if(!Array.isArray(a)||a.length!==5)throw Error('按 A、B、C、D、E 顺序填写五个分数。');return a.map(x=>number(x,-1000000,1000000,'物品分数'));}
  function config(raw={}){if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('配置无效。');const c={...DEFAULT,...raw};if(!Object.hasOwn(NAMES,c.objective)||!['uniform','popular'].includes(c.distribution)||!['normal','empty'].includes(c.poolMode))throw Error('目标、采样分布或采样池无效。');c.ratio=number(c.ratio,1,4,'每正例负样本数',true);c.seed=number(c.seed,0,4294967295,'种子',true);c.learningRate=number(c.learningRate,0.001,1,'学习率');c.steps=number(c.steps,1,20,'更新上限',true);c.scores=scores(c.scores);if(c.scores.some(x=>Math.abs(x)>1000))throw Error('初始分数须在 −1000–1000 之间。');return c;}
  function finite(x){if(typeof x!=='number'||!Number.isFinite(x)||Math.abs(x)>2000000)throw Error('算子输入须为绝对值不超过 2000000 的有限数。');return x;}
  function sigmoid(x){finite(x);return x>=0?1/(1+Math.exp(-x)):Math.exp(x)/(1+Math.exp(x));}
  function softplus(x){finite(x);return Math.max(x,0)+Math.log1p(Math.exp(-Math.abs(x)));}
  function trainingSnapshot(){const available=ITEMS.filter(i=>i.availableAt<=CUTOFF),events=EVENTS.filter(e=>e.time<CUTOFF&&e.knownAt<=CUTOFF&&available.some(i=>i.id===e.item)),positive=[...new Set(events.filter(e=>e.user==='reader').map(e=>e.item))];return {available:copy(available),events:copy(events),positive,pool:available.filter(i=>!positive.includes(i.id)).map(i=>({id:i.id,count:events.filter(e=>e.item===i.id).length}))};}
  function random(state){number(state,0,4294967295,'随机状态',true);const next=(Math.imul(state,1664525)+1013904223)>>>0;return {state:next,u:next/4294967296};}
  function sample(pool,ratio,distribution,state){if(!Array.isArray(pool)||!pool.length)throw Error('没有可采的未知物品：停止，不把正例塞入负池。');number(ratio,1,pool.length,'采样数',true);if(!['uniform','popular'].includes(distribution))throw Error('未知采样分布。');if(pool.some((x,i)=>!x||!IDS.includes(x.id)||x.id==='A'||pool.findIndex(y=>y.id===x.id)!==i||!Number.isSafeInteger(x.count)||x.count<0))throw Error('采样池身份或计数无效。');const remaining=copy(pool),draws=[],chosen=[];let rng=state;
    for(let k=0;k<ratio;k++){const weights=remaining.map(x=>distribution==='uniform'?1:x.count),total=weights.reduce((s,x)=>s+x,0);if(!total)throw Error('热门权重总和为 0：无法定义分布，请改用均匀采样。');const r=random(rng);rng=r.state;let threshold=r.u*total,index=remaining.length-1;for(let i=0;i<remaining.length;i++){threshold-=weights[i];if(threshold<0){index=i;break;}}const selected=remaining[index];draws.push({index:k+1,u:r.u,remaining:remaining.map((x,i)=>({id:x.id,probability:weights[i]/total})),selected:selected.id,probability:weights[index]/total});chosen.push(selected.id);remaining.splice(index,1);}
    return {negative:chosen,draws,state:rng};
  }
  function objective(rawScores,negative,kind='bpr'){
    const s=scores(rawScores);if(!Object.hasOwn(NAMES,kind))throw Error('未知训练目标。');if(!Array.isArray(negative)||!negative.length||negative.length>4||new Set(negative).size!==negative.length||negative.some(id=>!IDS.includes(id)||id==='A'))throw Error('须提供 1–4 个互异未知物品，不能包含正例 A。');
    const indexes=[0,...negative.map(id=>IDS.indexOf(id))],gradient=s.map(()=>0),terms=[];let loss,denominator;
    if(kind==='pointwise'){denominator=indexes.length;loss=0;indexes.forEach((idx,k)=>{const label=k===0?1:0,value=label?softplus(-s[idx]):softplus(s[idx]),g=(sigmoid(s[idx])-label)/denominator;gradient[idx]+=g;loss+=value/denominator;terms.push({unit:IDS[idx],label,score:s[idx],value,gradient:g});});}
    else if(kind==='bpr'){denominator=negative.length;loss=0;indexes.slice(1).forEach(idx=>{const difference=s[0]-s[idx],value=softplus(-difference),g=sigmoid(-difference)/denominator;gradient[0]-=g;gradient[idx]+=g;loss+=value/denominator;terms.push({unit:'A > '+IDS[idx],difference,value,positiveGradient:-g,negativeGradient:g});});}
    else{denominator=1;const maximum=Math.max(...indexes.map(i=>s[i])),weights=indexes.map(i=>Math.exp(s[i]-maximum)),total=weights.reduce((a,b)=>a+b,0);loss=(maximum-s[0])+Math.log(total);indexes.forEach((idx,k)=>{const probability=weights[k]/total,label=k===0?1:0;gradient[idx]=probability-label;terms.push({unit:IDS[idx],score:s[idx],probability,label,gradient:gradient[idx]});});}
    return {kind,loss,gradient,denominator,unit:kind==='pointwise'?'采样行':kind==='bpr'?'正负对':'候选列表',terms};
  }
  function evaluate(rawScores){const s=scores(rawScores),ranked=EVALUATION.candidates.slice().sort((a,b)=>s[IDS.indexOf(b)]-s[IDS.indexOf(a)]||(a<b?-1:a>b?1:0)),position=ranked.indexOf('C')+1;return {ranked,position,recall:position<=2?1:0,ndcg:position<=2?1/Math.log2(position+1):0};}
  function create(raw={}){const cfg=config(raw);return {version:VERSION,config:cfg,scores:cfg.scores.slice(),rng:cfg.seed,updates:0,phase:'ready',pending:null,history:[],initialEvaluation:evaluate(cfg.scores),evaluation:evaluate(cfg.scores)};}
  function advance(state){if(!state||state.version!==VERSION||!['ready','sampled','gradient','applied','done'].includes(state.phase))throw Error('训练状态无效。');if(state.phase==='done')return copy(state);const next=copy(state),cfg=config(next.config);if(next.phase==='ready'||next.phase==='applied'){if(next.updates>=cfg.steps){next.phase='done';return next;}const pool=cfg.poolMode==='empty'?[]:trainingSnapshot().pool;const sampled=sample(pool,cfg.ratio,cfg.distribution,next.rng);next.rng=sampled.state;next.pending={...sampled,before:next.scores.slice()};next.phase='sampled';}
    else if(next.phase==='sampled'){next.pending.calculation=objective(next.scores,next.pending.negative,cfg.objective);next.phase='gradient';}
    else{const calc=next.pending.calculation,updated=next.scores.map((x,i)=>x-cfg.learningRate*calc.gradient[i]);scores(updated);const after=objective(updated,next.pending.negative,cfg.objective);next.scores=updated;next.updates++;next.evaluation=evaluate(updated);next.history.push({step:next.updates,negative:next.pending.negative.slice(),before:next.pending.before.slice(),after:updated.slice(),gradient:calc.gradient.slice(),beforeLoss:calc.loss,afterLoss:after.loss,evaluation:copy(next.evaluation)});next.phase=next.updates===cfg.steps?'done':'applied';}
    return next;
  }
  function finish(state){let next=copy(state);for(let i=0;i<62&&next.phase!=='done';i++)next=advance(next);if(next.phase!=='done')throw Error('超出有限步预算。');return next;}
  function compare(raw={}){const c=config(raw);return Object.keys(NAMES).map(objective=>finish(create({...c,objective})));}
  function sampledContrast(q) {
    if (!(q > 0 && q < 1) || !Number.isFinite(q)) throw Error('两本负例都要有正抽样概率。');
    const rows = [q, 1-q].map((prob,i) => {
      const z = 1 + [1,3][i] / prob;
      return [prob,z,Math.log(z),1/z,1/z-1];
    });
    return [...rows, rows[0].map((v,i) => i ? v*q + rows[1][i]*(1-q) : 1), [1,5,Math.log(5),.2,-.8]];
  }
  const api={sampledContrast,VERSION,CUTOFF,IDS,ITEMS,EVENTS,EVALUATION,NAMES,DEFAULT,number,scores,config,sigmoid,softplus,trainingSnapshot,random,sample,objective,evaluate,create,advance,finish,compare};root.RecommendationObjectives=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof document==='undefined')return;const $=id=>document.getElementById(id);if(!$('roLab'))return;let state=null;
  function showContrast() {
    const rows = sampledContrast(Number($('roProposal').value || .5));
    $('roProposalRows').replaceChildren(...rows.map((row,i) => {
      const tr = document.createElement('tr');
      for (const value of [['AB','AC','按概率平均','全库 ABC'][i], ...row.map(n => +n.toFixed(6))]) {
        const td = document.createElement('td');
        td.textContent = value;
        tr.append(td);
      }
      return tr;
    }));
    $('roProposalNote').textContent = '平均分母都是 5。' + (rows[0][1] === rows[1][1]
      ? '两次可能的分母都等于 5，损失与正例梯度也一致。'
      : '逐次取对数和倒数后再平均，损失与正例梯度都有偏。');
  }
  $('roProposal').addEventListener('change',showContrast);
  $('roProposalReset').addEventListener('click',() => { $('roProposal').value='0.5'; showContrast(); });
  showContrast();
  function el(tag,text){const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);return node;}
  const fmt=x=>Number(x.toFixed(6)).toString();
  function table(id,headers,rows){const t=el('table'),head=el('thead'),hr=el('tr'),body=el('tbody');t.className='ro-table';headers.forEach(x=>hr.append(el('th',x)));head.append(hr);t.append(head);rows.forEach(row=>{const tr=el('tr');row.forEach(x=>tr.append(el('td',x)));body.append(tr);});t.append(body);$(id).replaceChildren(t);}
  function read(){return {objective:$('roObjective').value,distribution:$('roDistribution').value,ratio:$('roRatio').value,seed:$('roSeed').value,learningRate:$('roRate').value,steps:$('roSteps').value,poolMode:$('roPool').value,scores:$('roScores').value};}
  function clear(){state=null;for(const id of ['roSamplePanel','roGradientPanel','roUpdatePanel','roComparisonPanel'])$(id).hidden=true;$('roStatus').textContent='配置已改变：旧轨迹已清空，重新开始计算。';$('roError').textContent='';$('roStep').disabled=false;$('roRun').disabled=false;}
  function safe(fn){try{fn();$('roError').textContent='';}catch(e){clear();$('roError').textContent=e.message;}}
  function compareBatch(batch) {
    const container = $('roBatch');
    container.replaceChildren();
    const ids = ['A', ...batch.negative];
    const scores = ids.map(id => batch.before[IDS.indexOf(id)]);
    const max = Math.max(...scores);
    const normalizer = scores.reduce((sum,x) => sum + Math.exp(x-max),0);
    for (const [kind,label] of Object.entries(NAMES)) {
      const result = objective(batch.before,batch.negative,kind);
      const card = el('div');
      const strip = el('div');
      strip.className = 'ro-strip';
      ids.forEach(id => strip.append(el('span',kind==='bpr' && id!=='A' ? 'A>'+id : id)));
      const unit = kind==='listwise'
        ? '一张列表，减最大分后的指数和 '+fmt(normalizer)
        : '均值分母 '+result.denominator+' 个'+result.unit;
      card.append(el('strong',label),strip,el('p',unit),el('b','A 梯度 '+fmt(result.gradient[0])));
      container.append(card);
    }
  }
  function render(){const cfg=state.config,p=state.pending,phase=state.phase;$('roStatus').textContent='已实际更新 '+state.updates+' / '+cfg.steps+' 次；阶段：'+({ready:'准备',sampled:'采样完成，尚未计算梯度',gradient:'梯度已算，尚未更新参数',applied:'已同时更新并评估；下一步重新采样',done:'到达预算，停止'}[phase])+'。随机状态 '+state.rng;const done=phase==='done';$('roStep').disabled=done;$('roRun').disabled=done;$('roSamplePanel').hidden=!p;$('roGradientPanel').hidden=!p?.calculation;$('roUpdatePanel').hidden=!state.history.length;
    if(p){const pool=trainingSnapshot().pool,total=pool.reduce((s,x)=>s+x.count,0);table('roDistributionTable',['未知物品','截止前点击数','本轮第一抽 q(j)'],pool.map(x=>[x.id,x.count,fmt(cfg.distribution==='uniform'?1/pool.length:x.count/total)]));table('roDrawTable',['抽取次序','随机数 u','剩余条件分布','选中物品 / 概率'],p.draws.map(d=>[d.index,fmt(d.u),d.remaining.map(x=>x.id+':'+fmt(x.probability)).join('；'),d.selected+' / '+fmt(d.probability)]));$('roSampleText').textContent='已知正例 A × 1；本轮未知采样项 '+p.negative.join('、')+'。无放回，1:'+p.negative.length+'；抽取后移除该物品，下一抽重新归一化。本轮参与分数 ['+p.before.map(fmt).join(', ')+']。';}
    if(p?.calculation){compareBatch(p);const c=p.calculation;$('roLoss').textContent=NAMES[c.kind]+'：更新前 loss = '+fmt(c.loss)+'；平均方式：'+c.denominator+' 个'+c.unit+'取均值。所有对数为自然对数。';if(c.kind==='bpr')table('roTerms',['正负对','差值 sA−sj','单对 softplus','对 A 的梯度贡献','对 j 的梯度贡献'],c.terms.map(t=>[t.unit,fmt(t.difference),fmt(t.value),fmt(t.positiveGradient),fmt(t.negativeGradient)]));else if(c.kind==='pointwise')table('roTerms',['采样行','训练标签','分数','单行 BCE','平均后梯度'],c.terms.map(t=>[t.unit,t.label,fmt(t.score),fmt(t.value),fmt(t.gradient)]));else table('roTerms',['列表项','目标质量','分数','列表内 softmax','梯度'],c.terms.map(t=>[t.unit,t.label,fmt(t.score),fmt(t.probability),fmt(t.gradient)]));table('roGradient',['参数','更新前分数','∂L/∂s','计划更新 −ηg'],IDS.map((id,i)=>[id,fmt(p.before[i]),fmt(c.gradient[i]),fmt(-cfg.learningRate*c.gradient[i])]));}
    if(state.history.length){
      const path = $('roCPath');
      path.replaceChildren(el('strong','留出 C · 初始第 '+state.initialEvaluation.position+' 名'));
      state.history.forEach(row => {
        const sampled = row.negative.includes('C');
        const cell = el('span', `第 ${row.step} 步 · ${sampled?'抽中 C':'未抽 C'} → ${fmt(row.after[2])} 分 · 第 ${row.evaluation.position} 名${row.evaluation.position>2?'（前二外）':''}`);
        if(sampled) cell.className = 'ro-picked';
        path.append(cell);
      });
      const last=state.history.at(-1);table('roParameters',['参数','初始','当前','本次实际变化'],IDS.map((id,i)=>[id,fmt(cfg.scores[i]),fmt(state.scores[i]),fmt(last.after[i]-last.before[i])]));table('roTrace',['更新次数','采样未知项','更新前 loss','更新后同批 loss','固定池顺序','Recall@2 / NDCG@2'],state.history.map(h=>[h.step,h.negative.join(','),fmt(h.beforeLoss),fmt(h.afterLoss),h.evaluation.ranked.join(' → '),fmt(h.evaluation.recall)+' / '+fmt(h.evaluation.ndcg)]));$('roEvaluation').textContent='固定评估候选 B、C、D、E，未来留出正例 C。初始排序 '+state.initialEvaluation.ranked.join(' → ')+'；当前 '+state.evaluation.ranked.join(' → ')+'。C 的位置 '+state.evaluation.position+'；Recall@2='+fmt(state.evaluation.recall)+'，NDCG@2='+fmt(state.evaluation.ndcg)+'。每轮更新前后 loss 使用同一采样批次；跨轮若采样项变化，loss 不是固定训练集曲线。';}
  }
  $('roStep').addEventListener('click',()=>safe(()=>{if(!state)state=create(read());state=advance(state);$('roComparisonPanel').hidden=true;render();}));
  $('roRun').addEventListener('click',()=>safe(()=>{if(!state)state=create(read());state=finish(state);$('roComparisonPanel').hidden=true;render();}));
  $('roCompare').addEventListener('click',()=>safe(()=>{const c=config(read()),runs=compare(c);table('roComparison',['目标','平均单位','实际更新数','最终五项分数','固定评估顺序','Recall@2 / NDCG@2'],runs.map(r=>[NAMES[r.config.objective],r.pending.calculation.unit,r.updates,r.scores.map(fmt).join(', '),r.evaluation.ranked.join(' → '),fmt(r.evaluation.recall)+' / '+fmt(r.evaluation.ndcg)]));$('roCompareNote').textContent='三条路线各自从输入初始分数、种子 '+c.seed+' 重新训练 '+c.steps+' 步，使用同样采样序列：'+runs[0].history.map(h=>h.negative.join('+')).join(' | ')+'。对照不改变上方当前轨迹；loss 的单位不同，不按数值大小评优。';$('roComparisonPanel').hidden=false;}));
  function reset(){for(const [id,v] of Object.entries({roObjective:'bpr',roDistribution:'uniform',roRatio:'1',roSeed:'7',roRate:'0.5',roSteps:'4',roPool:'normal',roScores:'0, 1, 0.5, 0, -0.5'}))$(id).value=v;clear();}
  $('roEqual').addEventListener('click',()=>{
    reset();
    $('roScores').value='0, 0, 0, 0, 0';
    $('roRatio').value='4';
    $('roStatus').textContent='先猜 A 的梯度，再单步采样、计算。';
  });
  $('roReplay').addEventListener('click',()=>safe(()=>{
    reset();
    $('roSeed').value='11';
    $('roRate').value='1';
    state=finish(create(read()));
    render();
  }));
  $('roReset').addEventListener('click',reset);for(const id of ['roObjective','roDistribution','roPool'])$(id).addEventListener('change',clear);for(const id of ['roRatio','roSeed','roRate','roSteps','roScores'])$(id).addEventListener('input',clear);
  $('roSnapshot').textContent=JSON.stringify({version:VERSION,cutoff:CUTOFF,items:ITEMS,events:EVENTS,evaluation:EVALUATION},null,2);reset();
})(typeof globalThis!=='undefined'?globalThis:window);
