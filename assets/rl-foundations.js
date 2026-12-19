(function(root){
'use strict';
const C=root.RLFoundations;if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),fmt=x=>x===null?'未定义':(Number(x)!==0&&Math.abs(Number(x))<1e-8?Number(x).toExponential(8):Number(x).toFixed(8)),vec=x=>'['+x.map(fmt).join(', ')+']',prob=x=>Number(x).toPrecision(17);
let state=null;
const configIds=['rlMode','rlT0','rlT1','rlT2','rlGamma','rlEta','rlN','rlSeed','rlBaseline'];
function table(head,rows){return '<table><thead><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>';}
function read(){return {mode:$('rlMode').value,theta:[$('rlT0').value,$('rlT1').value,$('rlT2').value],gamma:$('rlGamma').value,eta:$('rlEta').value,n:$('rlN').value,seed:$('rlSeed').value,baseline:$('rlBaseline').value};}
function buttons(){['rlNext','rlFull'].forEach(id=>$(id).disabled=!state||state.stopped);$('rlCompare').disabled=!state||!state.batch;}
function invalidate(){state=null;$('rlResults').hidden=true;$('rlCompareResult').textContent='';$('rlError').textContent='';$('rlStatus').textContent='配置已修改，旧结果已清除。点击“应用配置”开启新实验。';buttons();}
function render(){buttons();if(!state)return;$('rlResults').hidden=false;const s=state,c=s.config,o=C.oracle(s.theta,c.gamma,c.mode);$('rlStatus').textContent=`轮次 ${s.rounds}/${C.MAX_ROUNDS}；接受更新 ${s.updates}；阶段 ${s.phase}/3；随机数状态=${s.rng.state}，调用=${s.rng.calls}。${s.stopped?(s.failure||'40轮预算已用完；点击重置可开启新实验。'):'下一步：'+(['从当前旧策略采样','基于旧策略计算梯度估计','同步提交本次参数更新','用更新后的策略开始下一轮采样'][s.phase])}`;$('rlPolicy').textContent=`当前参数 θ = ${vec(s.theta)}；动作 1 概率 π(a=1 | start, L, R) = ${vec(o.p)}；解析J=${fmt(o.j)}；解析梯度 ∇J = ${vec(o.gradient)}（基于已知环境枚举的真实期望）。${s.old?' 本批冻结旧参数 θ_old = '+vec(s.old)+'（每批最多提交一次更新）。':''}`;
$('rlBatch').innerHTML=s.batch?table(['轨迹','步 / 状态','动作','动作抽样 u / 奖励抽样 u','理想 π₁ / 网格 q₁','即时奖励 rₜ','未来回报 Gₜ','总回报 R'],s.batch.flatMap((b,i)=>b.steps.map((x,t)=>[i+1,t+' / '+['start','L','R'][x.s],x.a,fmt(x.u)+' / '+(x.coin===null?'—':fmt(x.coin)),prob(x.p)+' / '+prob(x.q),x.r,fmt(x.G),fmt(b.R)]))):'<p>尚未采样。运行前不妨先猜猜：第一批样本均值会恰好等于解析 J 吗？</p>';
$('rlEstimate').innerHTML=s.estimate?`<p>本批轨迹数 N = ${s.estimate.n}，样本平均回报 = ${fmt(s.estimate.mean)}；代理损失 loss=${fmt(s.estimate.loss)}；策略梯度估计 ĝ = ${vec(s.estimate.gradient)}（对轨迹取平均、对时间步求和）。</p>`+table(['轨迹 / 步','基线 b(s)','样本优势 Â = G − b','折扣权重 γᵗÂ','score (a − π₁)','梯度贡献 / N'],s.estimate.rows.map(x=>[(x.i+1)+' / '+x.t,fmt(x.b),fmt(x.A),fmt(x.w),fmt(x.score),fmt(x.contribution)])):'<p>梯度估计尚未展开。先观察已采样的轨迹与奖励，再点击“下一步”。</p>';
$('rlHistory').innerHTML=s.history.length?table(['更新轮次','旧策略样本均值','更新前解析 J','更新后解析 J','J 变化量'],s.history.map(x=>[x.round,fmt(x.mean),fmt(x.jBefore),fmt(x.jAfter),fmt(x.jAfter-x.jBefore)])):'<p>尚无已提交的更新记录。采样本身不会修改参数 θ。</p>';
}
function apply(){try{state=C.create(read());$('rlError').textContent='';$('rlCompareResult').textContent='';render();}catch(e){invalidate();$('rlError').textContent=e.message;}}
function perform(full){if(!state)return;try{state=full?C.full(state):C.advance(state);$('rlCompareResult').textContent='';render();}catch(e){$('rlError').textContent=e.message;}}
function defaults(){const d={rlMode:'sequence',rlT0:'0',rlT1:'0',rlT2:'0',rlGamma:'0.8',rlEta:'0.2',rlN:'8',rlSeed:'42',rlBaseline:'zero'};Object.entries(d).forEach(([id,v])=>$(id).value=v);apply();}
configIds.forEach(id=>$(id).addEventListener('input',invalidate));$('rlApply').addEventListener('click',apply);$('rlNext').addEventListener('click',()=>perform(false));$('rlFull').addEventListener('click',()=>perform(true));$('rlReset').addEventListener('click',defaults);
$('rlCompare').addEventListener('click',()=>{if(!state)return;const d=C.contrast(state);$('rlCompareResult').textContent=`在同一批冻结样本上对比两种基线（不抽新数、不更新参数）：无基线（b = 0）时 ĝ = ${vec(d.zero.gradient)}；状态价值基线（b = V）时 ĝ = ${vec(d.value.gradient)}。单批结果存在随机波动，需结合多批分布观察方差变化。`;});
$('rlFailure').addEventListener('click',()=>{defaults();$('rlN').value='1';$('rlSeed').value='5';$('rlEta').value='2';apply();perform(true);});
const offIds=['rlTarget','rlBehavior','rlOffN','rlOffSeed'];function offInvalidate(){$('rlOffResults').hidden=true;$('rlOffError').textContent='参数已改动，旧的估计结果已清除。';}offIds.forEach(id=>$(id).addEventListener('input',offInvalidate));
function showDiscount(){
 const gamma=Number($('rlTreeGamma').value);
 $('rlTreeResult').textContent=`沿 start → L（概率 0.5）→ 终局成功得 4 分，路径回报为 1 + ${gamma} × 4 = ${1+4*gamma}；此时 θ_L 的解析梯度为 0.5 × ${gamma} × 0.25 × 2 = ${gamma/4}。`;
}
$('rlTreeGamma').addEventListener('change',showDiscount);
showDiscount();
$('rlOffRun').addEventListener('click',()=>{try{const r=C.offPolicy({target:$('rlTarget').value,behavior:$('rlBehavior').value,n:$('rlOffN').value,seed:$('rlOffSeed').value});$('rlOffError').textContent='';$('rlOffResults').hidden=false;$('rlOffSummary').textContent=`行为策略 μ(1) = ${prob(r.qb)}；目标策略 π(1) = ${prob(r.qt)}（离散网格概率）；未加权样本均值 = ${fmt(r.naive)}；普通IPS=${r.supported?fmt(r.ips):'无法估计（行为策略缺少目标动作支撑，缺失动作 '+(r.qb===0?'1':'0')+'）'}；目标期望 J（网格）= ${fmt(r.gridJ)}，理想 J = ${fmt(r.idealJ)}；抽数调用 = ${r.rng.calls}，状态 = ${r.rng.state}。`;$('rlOffTable').innerHTML=table(['序号','动作抽样 u','动作 a','奖励抽样 u','奖励 r','μ(a)','π(a)','权重 ρ = π/μ','加权回报 ρr'],r.rows.map(x=>[x.i+1,fmt(x.u),x.a,fmt(x.coin),x.reward,fmt(x.mu),fmt(x.pi),fmt(x.rho),fmt(x.rho*x.reward)]));}catch(e){$('rlOffResults').hidden=true;$('rlOffError').textContent=e.message;}});
$('rlOffMissing').addEventListener('click',()=>{$('rlTarget').value='.75';$('rlBehavior').value='1';offInvalidate();$('rlOffRun').click();});$('rlOffReset').addEventListener('click',()=>{Object.entries({rlTarget:'.75',rlBehavior:'.5',rlOffN:'16',rlOffSeed:'44'}).forEach(([id,v])=>$(id).value=v);offInvalidate();$('rlOffError').textContent='已重置对照参数，点击“按 μ 采样并比较”运行。';});
defaults();
})(typeof globalThis!=='undefined'?globalThis:this);
