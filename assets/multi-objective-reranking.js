(function(root){
'use strict';
const clone=x=>JSON.parse(JSON.stringify(x));
const ITEMS=[
 {id:'A',title:'星空观察',topic:'科普',publisher:'松',relevance:.95,stars:4.5,margin:10},
 {id:'B',title:'星空图鉴',topic:'科普',publisher:'松',relevance:.92,stars:4,margin:12},
 {id:'C',title:'宇宙问答',topic:'科普',publisher:'竹',relevance:.88,stars:3.5,margin:16},
 {id:'D',title:'河岸小说',topic:'文学',publisher:'梅',relevance:.78,stars:5,margin:6},
 {id:'E',title:'山间随笔',topic:'文学',publisher:'兰',relevance:.70,stars:4.5,margin:8},
 {id:'F',title:'色彩手册',topic:'艺术',publisher:'竹',relevance:.56,stars:3,margin:20}
];
const DEFAULT={k:3,wRel:.7,wQuality:.2,wMargin:.1,lambda:.65,minRel:0,publisherCap:2};
const CONFIG_KEYS=Object.keys(DEFAULT);
function finite(x,lo,hi,label){if(typeof x!=='number'||!Number.isFinite(x)||x<lo||x>hi)throw Error(label+'须为 '+lo+'–'+hi+' 的有限数');return x;}
function validateItems(items){if(!Array.isArray(items)||items.length>8)throw Error('教学候选须为数组且最多 8 个');const ids=new Set();items.forEach(i=>{if(!i||typeof i.id!=='string'||!i.id||ids.has(i.id))throw Error('物品 ID 须非空且唯一');ids.add(i.id);if(typeof i.topic!=='string'||!i.topic||typeof i.publisher!=='string'||!i.publisher)throw Error('主题和出版社须非空');finite(i.relevance,0,1,'相关性');finite(i.stars,1,5,'质量星级');finite(i.margin,0,20,'毛利');});return items;}
function config(input=DEFAULT){const c={...DEFAULT,...input};for(const key of CONFIG_KEYS)finite(c[key],0,key==='k'||key==='publisherCap'?8:1,key);if(!Number.isInteger(c.k)||c.k<1||!Number.isInteger(c.publisherCap)||c.publisherCap<1)throw Error('K 和出版社上限须为 1–8 的整数');if(c.wRel+c.wQuality+c.wMargin===0)throw Error('至少一个目标权重须大于 0');return c;}
function normalizedWeights(c){const z=c.wRel+c.wQuality+c.wMargin;return [c.wRel/z,c.wQuality/z,c.wMargin/z];}
function utility(item,c){const w=normalizedWeights(c);return w[0]*item.relevance+w[1]*(item.stars-1)/4+w[2]*item.margin/20;}
function similarity(a,b){return .8*Number(a.topic===b.topic)+.2*Number(a.publisher===b.publisher);}
const idCompare=(a,b)=>a<b?-1:a>b?1:0;
function feasibility(item,selected,c){if(item.relevance<c.minRel)return {feasible:false,reason:'相关性低于下限'};if(selected.filter(j=>j.publisher===item.publisher).length>=c.publisherCap)return {feasible:false,reason:'出版社已达上限'};return {feasible:true,reason:'可选'};}
function rowsFor(items,selected,c){return items.filter(i=>!selected.some(j=>j.id===i.id)).map(i=>{const base=utility(i,c),maxSim=selected.length?Math.max(...selected.map(j=>similarity(i,j))):0;return {id:i.id,item:i,base,maxSim,increment:c.lambda*base-(1-c.lambda)*maxSim,...feasibility(i,selected,c)};});}
function choose(rows){return rows.filter(r=>r.feasible).sort((a,b)=>b.increment-a.increment||idCompare(a.id,b.id))[0]||null;}
function metrics(list,pool=ITEMS){validateItems(pool);list=list.slice().sort((a,b)=>idCompare(a.id,b.id));const actual=list.length,pairs=actual*(actual-1)/2,topics=new Set(pool.map(i=>i.topic));let pairSum=0;for(let a=0;a<actual;a++)for(let b=a+1;b<actual;b++)pairSum+=1-similarity(list[a],list[b]);return {length:actual,relevanceSum:list.reduce((s,i)=>s+i.relevance,0),meanRelevance:actual?list.reduce((s,i)=>s+i.relevance,0)/actual:null,pairs,pairDiversitySum:pairSum,diversity:pairs?pairSum/pairs:null,coveredTopics:new Set(list.map(i=>i.topic)).size,totalTopics:topics.size,topicCoverage:topics.size?new Set(list.map(i=>i.topic)).size/topics.size:null,catalogCoverage:pool.length?actual/pool.length:null,catalogSize:pool.length};}
function objective(list,c){const prefix=[],penalties=[];for(const i of list){penalties.push(prefix.length?Math.max(...prefix.map(j=>similarity(i,j))):0);prefix.push(i);}const bases=list.slice().sort((a,b)=>idCompare(a.id,b.id)).reduce((s,i)=>s+utility(i,c),0),redundancy=penalties.sort((a,b)=>a-b).reduce((s,v)=>s+v,0);return c.lambda*bases-(1-c.lambda)*redundancy;}
function capacity(items,c){const groups=new Map();for(const i of items)if(i.relevance>=c.minRel)groups.set(i.publisher,(groups.get(i.publisher)||0)+1);return Math.min(c.k,Array.from(groups.values()).reduce((s,n)=>s+Math.min(n,c.publisherCap),0));}
function listFeasible(list,c){return list.every((i,j)=>feasibility(i,list.slice(0,j),c).feasible);}
function exact(items,c){validateItems(items);c=config(c);const length=capacity(items,c);let best=null,count=0;function visit(prefix){if(prefix.length===length){count++;const score=objective(prefix,c),key=prefix.map(i=>i.id).join('\u0000');if(!best||score>best.score||score===best.score&&idCompare(key,best.key)<0)best={items:prefix.slice(),score,key};return;}for(const row of rowsFor(items,prefix,c))if(row.feasible)visit(prefix.concat(row.item));}visit([]);return {items:best.items,score:best.score,count,length};}
function baseline(items,c){return items.slice().sort((a,b)=>b.relevance-a.relevance||idCompare(a.id,b.id)).slice(0,c.k);}
function run(items=ITEMS,input=DEFAULT){validateItems(items);const c=config(input),selected=[],steps=[];while(selected.length<c.k){const rows=rowsFor(items,selected,c),winner=choose(rows);steps.push({rows,chosen:winner?winner.id:null});if(!winner)break;selected.push(winner.item);}return {items:selected,steps,score:objective(selected,c),metrics:metrics(selected,items),full:selected.length===c.k,baseline:baseline(items,c),exact:exact(items,c)};}
function makeState(items=ITEMS){validateItems(items);return {items:clone(items),config:config(),revision:0,result:null};}
function invalidate(s){s.revision++;s.result=null;return s;}
function configure(s,input){const next=config({...s.config,...input});s.config=next;return invalidate(s);}
function stepState(s){if(!s.result)s.result={revision:s.revision,items:[],steps:[],done:false,baseline:baseline(s.items,s.config),exact:exact(s.items,s.config)};const r=s.result;if(r.revision!==s.revision)throw Error('结果版本已失效');if(r.done)return s;const rows=rowsFor(s.items,r.items,s.config),winner=choose(rows);r.steps.push({rows,chosen:winner?winner.id:null});if(winner)r.items.push(winner.item);r.done=!winner||r.items.length===s.config.k;r.score=objective(r.items,s.config);r.metrics=metrics(r.items,s.items);return s;}
function finishState(s){while(!s.result||!s.result.done)stepState(s);return s;}
function resetState(s){const fresh=makeState();for(const k of Object.keys(s))delete s[k];Object.assign(s,fresh);return s;}
const api={ITEMS,DEFAULT,config,validateItems,normalizedWeights,utility,similarity,feasibility,rowsFor,choose,metrics,objective,capacity,listFeasible,exact,baseline,run,makeState,invalidate,configure,stepState,finishState,resetState};
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.MultiObjectiveReranking=api;if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;},fmt=x=>x===null?'未定义':Number(x.toFixed(6)).toString();let state=makeState();
const fields={k:'mrK',wRel:'mrRel',wQuality:'mrQuality',wMargin:'mrMargin',lambda:'mrLambda',minRel:'mrFloor',publisherCap:'mrCap'};
function table(id,headers,rows,mark){const t=el('table');t.className='matrix-table';const th=el('thead'),head=el('tr');headers.forEach(h=>head.append(el('th',h)));th.append(head);t.append(th);const body=el('tbody');rows.forEach((r,j)=>{const tr=el('tr');if(mark&&mark(j))tr.className='mr-winner';r.forEach(c=>tr.append(el('td',c)));body.append(tr);});t.append(body);$(id).replaceChildren(t);}
function readConfig(){const c={};for(const [key,id]of Object.entries(fields)){const raw=$(id).value.trim();if(!raw)throw Error('请填写 '+$(id).dataset.label);c[key]=Number(raw);}return config(c);}
function updateFields(){for(const [key,id]of Object.entries(fields))$(id).value=state.config[key];}
function renderList(id,list){const box=$(id);box.replaceChildren();if(!list.length){box.append(el('p','空列表'));return;}const ol=el('ol');ol.className='mr-book-list';for(const i of list){const li=el('li');li.append(el('strong',i.id+' · '+i.title),el('span',i.topic+' / '+i.publisher+'社 · 相关性 '+fmt(i.relevance)));ol.append(li);}box.append(ol);}
function compareOrders() {
  const {items, exact} = state.result;
  const round = Number($('mrRound').value);
  const config = state.config;
  const swapped = items.slice();
  const ci = items.findIndex(book => book.id === 'C');
  const fi = items.findIndex(book => book.id === 'F');
  const canSwap = ci >= 0 && fi >= 0;
  const routes = [['贪心', items], ['穷举', exact.items]];
  if (canSwap) {
    [swapped[ci], swapped[fi]] = [items[fi], items[ci]];
    routes.push(['只交换 C、F', swapped]);
  }
  $('mrRoundLabel').textContent = round + ' / ' + items.length;
  $('mrPrefixes').replaceChildren();
  for (const [label, list] of routes) {
    const prefix = list.slice(0, round);
    const track = el('div');
    track.className = 'token-strip';
    track.append(el('strong', label));
    prefix.forEach(book => {
      const token = el('span', book.id);
      token.className = 'token';
      track.append(token);
    });
    track.append(el('span', 'J = ' + fmt(objective(prefix, config))));
    $('mrPrefixes').append(track);
  }
  const ids = [...new Set(routes.flatMap(([, list]) => list.slice(0, round).map(book => book.id)))].sort();
  function penalty(list, id) {
    const index = list.findIndex(book => book.id === id);
    if (index < 0 || index >= round) return '—';
    const earlier = list.slice(0, index);
    const max = Math.max(0, ...earlier.map(book => similarity(book, list[index])));
    const source = earlier.filter(book => max > 0 && similarity(book, list[index]) === max);
    return `第 ${index+1} 位 · ${fmt(max)}${max ? ' 来自 ' + source.map(book => book.id).join('/') : ''} · 扣 ${fmt((1-config.lambda)*max)}`;
  }
  table('mrPenalties', ['书号 / 最大相似度', ...routes.map(([label]) => label)],
    ids.map(id => [id, ...routes.map(([, list]) => penalty(list, id))]));
  $('mrSwap').textContent = canSwap
    ? `完整列表交换前后书目相同，均满足约束。两两多样性 ${fmt(metrics(items).diversity)} → ${fmt(metrics(swapped).diversity)}，J 变化 ${fmt(objective(swapped, config)-state.result.score)}。`
    : '试用“贪心失败例”，再完整运行，比较只交换 C、F 的结果。';
}
$('mrRound').addEventListener('input', compareOrders);
function render(){table('mrCandidates',['ID / 书名','主题 / 出版社','相关性 r','质量星级 → q','毛利（元）→ m'],state.items.map(i=>[i.id+' '+i.title,i.topic+' / '+i.publisher,fmt(i.relevance),i.stars+' → '+fmt((i.stars-1)/4),i.margin+' → '+fmt(i.margin/20)]));const r=state.result;$('mrResults').hidden=!r;$('mrNext').disabled=Boolean(r&&r.done);$('mrStage').textContent=r?'当前已选 '+r.items.length+' / '+state.config.k+' 项 · '+(r.done?'本轮选择已完成':'可继续单步选择'):'尚未开始选择 · 修改任意参数后，旧的列表、轨迹和对照会自动清空。';
 $('mrOrder').hidden = !r || !r.done || !r.items.length;
 if (!$('mrOrder').hidden) {
   $('mrRound').max = r.items.length;
   $('mrRound').value = r.items.length;
   compareOrders();
 }
 if(!r)return;const c=state.config,w=normalizedWeights(c);$('mrWeights').textContent='归一化目标权重 (r, q, m) = ('+w.map(fmt).join(', ')+')；λ = '+fmt(c.lambda)+'，相似度惩罚系数 1 − λ = '+fmt(1-c.lambda)+'。';const last=r.steps[r.steps.length-1];$('mrChoice').textContent='第 '+r.steps.length+' 轮，本轮前已选：'+(r.items.slice(0,last.chosen?-1:r.items.length).map(i=>i.id).join(' → ')||'空')+'。'+(last.chosen?'本轮选入 '+last.chosen+'。':'已无满足约束的候选，提前停止。');table('mrDecision',['候选','基分 u','maxSim','λu','惩罚 (1 − λ)maxSim','增量 Δ','约束状态'],last.rows.map(row=>[row.id,fmt(row.base),fmt(row.maxSim),fmt(c.lambda*row.base),fmt((1-c.lambda)*row.maxSim),fmt(row.increment),row.reason]),j=>last.rows[j].id===last.chosen);if(!last.rows.length)$('mrDecision').append(el('p','所有候选均已选完。'));table('mrTrace',['轮次','选入项','本轮增量 Δ','累计目标 J'],r.steps.map((step,j)=>[j+1,step.chosen||'无可行项',step.chosen?fmt(step.rows.find(x=>x.id===step.chosen).increment):'—',fmt(objective(r.items.slice(0,Math.min(j+1,r.items.length)),c))]));
 renderList('mrBaseline',r.baseline);renderList('mrReranked',r.items);const bm=metrics(r.baseline,state.items),rm=r.metrics;table('mrMetrics',['指标与统计分母','纯相关性（无约束对照）','当前重排前缀'],[['列表长度 / 目标 K',bm.length+' / '+c.k,rm.length+' / '+c.k],['平均相关性 Σr / 实际长度',fmt(bm.relevanceSum)+' / '+bm.length+' = '+fmt(bm.meanRelevance),fmt(rm.relevanceSum)+' / '+rm.length+' = '+fmt(rm.meanRelevance)],['两两多样性 Σ(1 − sim) / 无序对数',fmt(bm.pairDiversitySum)+' / '+bm.pairs+' = '+fmt(bm.diversity),fmt(rm.pairDiversitySum)+' / '+rm.pairs+' = '+fmt(rm.diversity)],['主题覆盖率 / 原始主题总数',bm.coveredTopics+' / '+bm.totalTopics+' = '+fmt(bm.topicCoverage),rm.coveredTopics+' / '+rm.totalTopics+' = '+fmt(rm.topicCoverage)],['候选覆盖率 / 原始候选总数',bm.length+' / '+bm.catalogSize+' = '+fmt(bm.catalogCoverage),rm.length+' / '+rm.catalogSize+' = '+fmt(rm.catalogCoverage)],['是否满足硬约束',listFeasible(r.baseline,c)?'是':'否（未施加约束）',listFeasible(r.items,c)?'是':'否']]);
 $('mrStatus').textContent=!r.done?'正在逐步构造列表：待全部选完后，再统一比较最终指标与穷举最优解。':r.items.length===c.k?'已得到 '+c.k+' 项满足约束的列表（当前贪心规则结果）。':r.items.length===0?'无可行候选：不存在满足当前约束的非空列表，因此返回空列表。':'可行容量仅 '+r.exact.length+' 项，小于目标长度 K = '+c.k+'；不存在满足约束的完整 Top-K，已返回全部可行项。';
 $('mrExact').textContent=r.done?'共穷举 '+r.exact.count+' 个长度为 m = '+r.exact.length+' 的可行有序列表（m 为不超过 K 的最大可行长度）。最优解：'+(r.exact.items.map(i=>i.id).join(' → ')||'空')+'，J*='+fmt(r.exact.score)+'；贪心解 J='+fmt(r.score)+'，差距 J*−J='+fmt(Math.max(0,r.exact.score-r.score))+'。注意 J 是逐步 maxSim 惩罚下的累加目标，不同于平均两两多样性，也不直接奖励主题覆盖。':'穷举最优对照将在本轮选择完成后显示（短前缀与完整列表的 J 不能直接比较）。';
}
function safe(action){try{$('mrError').textContent='';const next=readConfig();if(CONFIG_KEYS.some(k=>next[k]!==state.config[k]))configure(state,next);action();render();}catch(e){invalidate(state);render();$('mrError').textContent=e.message;}}
$('mrNext').addEventListener('click',()=>safe(()=>stepState(state)));$('mrRun').addEventListener('click',()=>safe(()=>finishState(state)));$('mrReset').addEventListener('click',()=>{resetState(state);updateFields();$('mrError').textContent='';render();});
for(const id of Object.values(fields))$(id).addEventListener('input',()=>{invalidate(state);$('mrError').textContent='';render();});
function preset(c){configure(state,{...DEFAULT,...c});updateFields();$('mrError').textContent='';render();}
$('mrWeightFail').addEventListener('click',()=>preset({wRel:0,wQuality:0,wMargin:1,lambda:1}));$('mrImpossible').addEventListener('click',()=>preset({minRel:1}));$('mrShort').addEventListener('click',()=>preset({k:6,publisherCap:1}));$('mrGreedyFail').addEventListener('click',()=>preset({lambda:.8,k:5}));updateFields();render();
})(typeof globalThis!=='undefined'?globalThis:window);
