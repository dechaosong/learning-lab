(function(root){
'use strict';
const BOOKS=[{id:'A',title:'常推科普',mean:.35},{id:'B',title:'新上架小说',mean:.6}];
function finite(x,lo,hi,label,integer=false){if(!Number.isFinite(x)||x<lo||x>hi||(integer&&!Number.isInteger(x)))throw Error(label+'须为 '+lo+'–'+hi+(integer?' 的整数':' 的有限数'));return x;}
function uniform(seed,round,stream){finite(seed,0,4294967295,'种子',true);finite(round,0,100000,'轮次',true);let x=(seed^Math.imul(round+1,0x9e3779b9)^Math.imul(stream+1,0x85ebca6b))>>>0;x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return ((x^(x>>>16))>>>0)/4294967296;}
function config(c={}){return {epsilon:finite(c.epsilon===undefined?.2:c.epsilon,0,1,'探索率'),seed:finite(c.seed===undefined?7:c.seed,0,4294967295,'种子',true),budget:finite(c.budget===undefined?40:c.budget,1,2000,'轮次预算',true)};}
function policy(means,epsilon){finite(epsilon,0,1,'探索率');if(!Array.isArray(means)||means.length!==2||means.some(x=>!Number.isFinite(x)))throw Error('需要两项有限估计');const greedy=means[0]>=means[1]?0:1,idealProbabilities=[0,1].map(i=>epsilon/2+(i===greedy?1-epsilon:0)),first=Math.round(idealProbabilities[0]*4294967296)/4294967296;return {greedy,idealProbabilities,probabilities:[first,1-first]};}
function makeState(c){return {config:config(c),counts:[1,1],clicks:[1,0],logs:[]};}
function step(s){const c=config(s.config);if(s.logs.length>=c.budget)return null;const before=s.clicks.map((v,i)=>v/s.counts[i]),p=policy(before,c.epsilon),t=s.logs.length,u=uniform(c.seed,t,0),action=u<p.probabilities[0]?0:1,rewardUniform=uniform(c.seed,t,1),reward=Number(rewardUniform<BOOKS[action].mean);const row={round:t+1,before,greedy:p.greedy,probabilities:p.probabilities,action,propensity:p.probabilities[action],choiceUniform:u,rewardUniform,reward};s.counts[action]++;s.clicks[action]+=reward;row.after=s.clicks.map((v,i)=>v/s.counts[i]);s.logs.push(row);return row;}
function run(c){const s=makeState(c);while(step(s));return s;}
function summary(s){const exposures=[0,0],clicks=[0,0];s.logs.forEach(r=>{exposures[r.action]++;clicks[r.action]+=r.reward;});return {n:s.logs.length,exposures,clicks,totalClicks:clicks[0]+clicks[1],rate:s.logs.length?(clicks[0]+clicks[1])/s.logs.length:null,means:s.clicks.map((v,i)=>v/s.counts[i])};}
function ips(logs,target=1){finite(target,0,1,'目标物品',true);if(!Array.isArray(logs))throw Error('日志须为数组');if(!logs.length)return {value:null,supported:null,matched:0,contributions:[],reason:'尚无日志'};const contributions=[];let supported=true,matched=0,maxWeight=0;for(const r of logs){if(!Array.isArray(r.probabilities)||r.probabilities.length!==2)throw Error('缺少完整动作概率');r.probabilities.forEach(p=>finite(p,0,1,'动作概率'));if(Math.abs(r.probabilities[0]+r.probabilities[1]-1)>1e-10)throw Error('动作概率和须为 1');finite(r.action,0,1,'动作',true);finite(r.reward,0,1,'点击',true);if(r.probabilities[r.action]===0)throw Error('已选动作概率不能为零');if(r.probabilities[target]===0)supported=false;const weight=r.action===target?1/r.probabilities[target]:0;if(r.action===target)matched++;maxWeight=Math.max(maxWeight,weight);contributions.push(weight*r.reward);}return {value:supported?contributions.reduce((a,b)=>a+b,0)/logs.length:null,supported,matched,maxWeight,contributions,reason:supported?'有限样本估计，可能高方差甚至超出 [0, 1]':'目标策略缺少支持，不能由此识别'};}
function positionRows(second=.25,swapped=false){finite(second,0,1,'第二位查看率');return [{id:'A',attraction:.4},{id:'B',attraction:.6}].map((r,i)=>{const position=(swapped?1-i:i)+1,examination=position===1?1:second;return {...r,position,examination,ctr:examination*r.attraction};});}
function difference(a,b){for(const g of [a,b]){finite(g.n,1,1000000,'用户数',true);finite(g.successes,0,g.n,'成功用户数',true);}const pa=a.successes/a.n,pb=b.successes/b.n,delta=pb-pa,se=Math.sqrt(pa*(1-pa)/a.n+pb*(1-pb)/b.n),adequate=[a.successes,a.n-a.successes,b.successes,b.n-b.successes].every(n=>n>=5);return {pa,pb,delta,se,interval:adequate?[delta-1.96*se,delta+1.96*se]:null,adequate};}
function experiment(total=400,seed=2026,repeat=4){finite(total,40,10000,'实验用户数',true);finite(seed,0,4294967295,'实验种子',true);finite(repeat,1,20,'重复倍数',true);const users=[],groups=[{n:0,clicks:0,returns:0},{n:0,clicks:0,returns:0}];for(let i=0;i<total;i++){const arm=uniform(seed,i,11)<.5?0:1,click=Number(uniform(seed,i,12)<[.2,.26][arm]),returned=Number(uniform(seed,i,13)<[.4,.35][arm]);users.push({id:'U'+(i+1),arm,click,returned});groups[arm].n++;groups[arm].clicks+=click;groups[arm].returns+=returned;}const measure=key=>difference({n:groups[0].n,successes:groups[0][key]},{n:groups[1].n,successes:groups[1][key]});return {users,groups,click:measure('clicks'),retention:measure('returns'),naiveClick:difference({n:groups[0].n*repeat,successes:groups[0].clicks*repeat},{n:groups[1].n*repeat,successes:groups[1].clicks*repeat}),repeat};}
function contextValue(mode, oracle=false) {
  if (!['balanced','few','none'].includes(mode)) throw Error('未知日志场景');
  const rows = [
    {p:mode==='none'?0:.1, shown:mode==='none'?0:mode==='few'?5:10, clicks:mode==='none'?null:mode==='few'?4:8, m:oracle ? .8 : .5},
    {p:.9, shown:90, clicks:36, m:oracle ? .4 : .5}
  ];
  if (rows.some(r => r.p===0)) return {rows, estimates:null};
  const sum = f => rows.reduce((total,r)=>total+f(r),0);
  const weighted = sum(r=>r.clicks/r.p), weights = sum(r=>r.shown/r.p);
  const baseline = sum(r=>100*r.m), residual = sum(r=>(r.clicks-r.shown*r.m)/r.p);
  return {rows,estimates:{naive:sum(r=>r.clicks)/sum(r=>r.shown), ips:weighted/200,
    snips:weighted/weights, dr:(baseline+residual)/200, weighted,weights,baseline,residual}};
}
const api={contextValue,BOOKS,uniform,config,policy,makeState,step,run,summary,ips,positionRows,difference,experiment};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.FeedbackExploration=api;if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;},fmt=x=>x===null?'未定义':Number(x.toFixed(6)).toString(),pct=x=>x===null?'未定义':(100*x).toFixed(2)+'%';let state=makeState();
function table(id,heads,rows){const t=el('table');t.className='matrix-table';const h=el('thead'),tr=el('tr');heads.forEach(v=>tr.append(el('th',v)));h.append(tr);const b=el('tbody');rows.forEach(row=>{const r=el('tr');row.forEach(v=>r.append(el('td',String(v))));b.append(r);});t.append(h,b);$(id).replaceChildren(t);}
function num(id,lo,hi,int=false){const raw=$(id).value.trim();if(!raw)throw Error($(id).dataset.label+'不能为空');return finite(Number(raw),lo,hi,$(id).dataset.label,int);}
function safe(id,f){try{$(id).textContent='';f();}catch(e){$(id).textContent=e.message;}}
function read(){return config({epsilon:num('feEpsilon',0,1),seed:num('feSeed',0,4294967295,true),budget:num('feBudget',1,2000,true)});}
function renderPosition(){safe('fePositionError',()=>{const rows=positionRows(num('feExamination',0,1),$('feSwap').checked);table('fePositions',['物品','展示位置','查看率 q','被看见后的点击率 r','期望点击率 q × r'],rows.map(r=>[r.id,r.position,fmt(r.examination),fmt(r.attraction),pct(r.ctr)]));$('fePositionConclusion').textContent='按观测期望点击率排序：'+rows.slice().sort((a,b)=>b.ctr-a.ctr||a.id.localeCompare(b.id)).map(r=>r.id).join(' → ')+'；而被看见后的真实吸引率排序始终为 B → A。';});}
function bars(id,values,max){const box=$(id);box.replaceChildren();values.forEach((value,i)=>{const row=el('div');row.className='fe-bar-row';row.append(el('span',BOOKS[i].id));const track=el('div');track.className='fe-bar-track';const bar=el('i');bar.style.width=(max?100*value/max:0)+'%';track.append(bar);row.append(track,el('b',String(value)));box.append(row);});}
function showContext(reveal=false) {
  const {rows,estimates:e} = contextValue($('feLogCase').value||'balanced',$('fePredict').value==='oracle');
  $('feLogRows').replaceChildren(...rows.map((r,i)=>{
    const tr=document.createElement('tr');
    for (const value of [i+1,100-r.shown,r.p,r.shown,r.clicks??'不可见',r.p?fmt(1/r.p):'无定义']) {
      const td=document.createElement('td');
      td.textContent=value;
      tr.append(td);
    }
    return tr;
  }));
  $('feCoverage').textContent=e?'两类均有支持。先算权重和，再比较分母。':'第一类 μ(B) = 0，目标动作缺少支持。';
  $('feEstimate').textContent=!reveal?'':!e?'仅能描述第二类 B 的点击率 36/90。总体策略价值不可识别，IPS、SNIPS 和 DR 都无法从日志恢复。':
    '朴素平均 '+fmt(e.naive)+'。IPS '+fmt(e.weighted)+'/200 = '+fmt(e.ips)+'。SNIPS '+fmt(e.weighted)+'/'+fmt(e.weights)+' = '+fmt(e.snips)+'。DR 预测总和 '+fmt(e.baseline)+'，加权残差 '+fmt(e.residual)+'，合计除以 200 得 '+fmt(e.dr)+'。';
}
$('feValue').addEventListener('click',()=>showContext(true));
for (const id of ['feLogCase','fePredict']) $(id).addEventListener('change',()=>showContext());
$('feRestore').addEventListener('click',()=>{ $('feLogCase').value='balanced'; $('fePredict').value='flat'; showContext(); });
showContext();
function displayProbability(p) {
  if (p > 0 && p < 0.000001) return p.toExponential(3);
  if (p < 1 && p > 0.999999) return '1 − ' + (1-p).toExponential(3);
  return fmt(p);
}
table('feSupport',['探索率','实际选择','p(B)','该轮对总选 B 的贡献'],[0,0.2].map(epsilon=>{
  const state = makeState({epsilon,seed:7,budget:1});
  const first = step(state);
  const result = ips(state.logs);
  return [epsilon, BOOKS[first.action].id, displayProbability(first.probabilities[1]),
    result.supported ? result.contributions[0] + '（有支持）' : '缺少支持，无法识别'];
}));
function render(){const r=summary(state),off=ips(state.logs);$('feStatus').textContent='已完成 '+r.n+' / '+state.config.budget+' 轮 · 实际点击 '+r.totalClicks+' 次 · 实际点击率 '+pct(r.rate);$('feNext').disabled=$('feRun').disabled=r.n>=state.config.budget;$('feCompare').disabled=false;bars('feExposureBars',r.exposures,Math.max(...r.exposures,1));table('feEstimates',['物品','实际曝光','实际点击','含初始伪计数的估计'],BOOKS.map((b,i)=>[b.id+' '+b.title,r.exposures[i],r.clicks[i],fmt(r.means[i])]));$('feIps').textContent='目标策略：每轮都选 B。'+(off.supported===null?'尚无日志，暂不估计。':off.supported?'IPS = '+fmt(off.contributions.reduce((a,b)=>a+b,0))+' / '+r.n+' = '+fmt(off.value)+'（抽到 B 共 '+off.matched+' 次，最大单条权重 '+fmt(off.maxWeight)+'；有限样本下估计值可能波动较大甚至超出 [0, 1]，不作人工截断）。':off.reason+'。从未观测到 B，不能推断其点击率为 0。');table('feTrace',['轮次','决策前估计 A / B','贪心项','实际选择','所选动作概率','p(B)','IPS 贡献','反馈随机数','点击','更新后 A / B'],state.logs.slice(-12).map(x=>[x.round,x.before.map(fmt).join(' / '),BOOKS[x.greedy].id,BOOKS[x.action].id,displayProbability(x.propensity),displayProbability(x.probabilities[1]),x.probabilities[1]===0?'缺少支持':fmt(off.contributions[x.round-1]),fmt(x.rewardUniform),x.reward,x.after.map(fmt).join(' / ')]));const last=state.logs.at(-1);$('feLast').textContent=last?'第 '+last.round+' 轮：先由当前估计算出选择分布 ['+last.probabilities.map(displayProbability).join(', ')+']；动作随机数 '+fmt(last.choiceUniform)+' 落入 '+BOOKS[last.action].id+'。随后反馈随机数 '+fmt(last.rewardUniform)+' 与其点击概率 '+BOOKS[last.action].mean+' 比较得到点击 '+last.reward+'，仅更新这一项的估计。':'先预测一下：关闭探索（ε = 0）时，初始估计 A = 1、B = 0 会导致哪本书一直拿不到新证据？';}
function fresh(){safe('feError',()=>{state=makeState(read());$('feComparison').textContent='';render();});}
['feEpsilon','feSeed','feBudget'].forEach(id=>$(id).addEventListener('input',()=>{$('feComparison').textContent='';state=makeState();$('feStatus').textContent='配置已修改，旧结果已清空；请点击“应用新配置”后再运行。';$('feNext').disabled=$('feRun').disabled=$('feCompare').disabled=true;$('feTrace').replaceChildren();$('feExposureBars').replaceChildren();$('feEstimates').replaceChildren();$('feLast').textContent='';$('feIps').textContent='';}));
$('feApply').addEventListener('click',fresh);$('feNext').addEventListener('click',()=>safe('feError',()=>{step(state);render();}));$('feRun').addEventListener('click',()=>safe('feError',()=>{while(step(state));render();}));$('feCompare').addEventListener('click',()=>safe('feError',()=>{const c=read(),baseline=summary(run({...c,epsilon:0})),candidate=summary(run(c));$('feComparison').textContent='相同预算与随机种子对照：ε = 0 时曝光 A / B = '+baseline.exposures.join(' / ')+'，总点击 '+baseline.totalClicks+'；ε = '+c.epsilon+' 时曝光 A / B = '+candidate.exposures.join(' / ')+'，总点击 '+candidate.totalClicks+'。单次随机轨迹存在波动，可多换几个种子对比。';}));
$('feReset').addEventListener('click',()=>{$('feEpsilon').value='.2';$('feSeed').value='7';$('feBudget').value='40';state=makeState();$('feError').textContent='';$('feComparison').textContent='';render();});
['feExamination','feSwap'].forEach(id=>$(id).addEventListener('input',()=>{$('fePositions').replaceChildren();$('fePositionConclusion').textContent='参数已修改，请点击“计算位置对照”更新结果。';}));$('fePositionRun').addEventListener('click',renderPosition);
function renderAB(){safe('feAbError',()=>{const n=num('feUsers',40,10000,true),seed=num('feAbSeed',0,4294967295,true),repeat=num('feRepeat',1,20,true),r=experiment(n,seed,repeat),interval=d=>d.interval?'['+d.interval.map(v=>(100*v).toFixed(2)).join(', ')+'] 个百分点':'成功或失败数不足 5，正态近似不适用';table('feAbCounts',['分组','独立用户数','首日点击用户','7 日回访用户'],r.groups.map((g,i)=>[['对照组 A','实验组 B'][i],g.n,g.clicks,g.returns]));table('feAbMetrics',['指标','对照组 A','实验组 B','绝对差 (B − A)','用户级近似 95% 区间'],[['首日点击率',pct(r.click.pa),pct(r.click.pb),(100*r.click.delta).toFixed(2)+' 个百分点',interval(r.click)],['7 日回访率',pct(r.retention.pa),pct(r.retention.pb),(100*r.retention.delta).toFixed(2)+' 个百分点',interval(r.retention)]]);$('feAbNote').textContent=repeat===1?'无重复，按行与按用户计算的 SE 均为 '+fmt(r.click.se)+'，区间相同 '+interval(r.click)+'。':'每名用户仅分组一次，7 日回访窗口已全部成熟。若把每条用户记录强行复制 '+repeat+' 份并误当独立样本，点击率差仍为 '+(100*r.naiveClick.delta).toFixed(2)+' 个百分点，但错误算出的标准误 SE 从 '+fmt(r.click.se)+' 虚降至 '+fmt(r.naiveClick.se)+'，区间收窄为 '+interval(r.naiveClick)+'（统计无效——复制记录不会增加任何独立证据）。';});}
['feUsers','feAbSeed','feRepeat'].forEach(id=>$(id).addEventListener('input',()=>{$('feAbCounts').replaceChildren();$('feAbMetrics').replaceChildren();$('feAbNote').textContent='设置已修改，旧结果已清空；请重新点击“生成并分析 A/B”。';}));$('feAbRun').addEventListener('click',renderAB);renderPosition();render();
})(typeof globalThis!=='undefined'?globalThis:this);
