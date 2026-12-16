(function(root){
'use strict';
const C=root.RLFoundations;if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),fmt=x=>x===null?'未定义':(Number(x)!==0&&Math.abs(Number(x))<1e-8?Number(x).toExponential(8):Number(x).toFixed(8)),vec=x=>'['+x.map(fmt).join(', ')+']',prob=x=>Number(x).toPrecision(17);
let state=null;
const configIds=['rlMode','rlT0','rlT1','rlT2','rlGamma','rlEta','rlN','rlSeed','rlBaseline'];
function table(head,rows){return '<table><thead><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>';}
function read(){return {mode:$('rlMode').value,theta:[$('rlT0').value,$('rlT1').value,$('rlT2').value],gamma:$('rlGamma').value,eta:$('rlEta').value,n:$('rlN').value,seed:$('rlSeed').value,baseline:$('rlBaseline').value};}
function buttons(){['rlNext','rlFull'].forEach(id=>$(id).disabled=!state||state.stopped);$('rlCompare').disabled=!state||!state.batch;}
function invalidate(){state=null;$('rlResults').hidden=true;$('rlCompareResult').textContent='';$('rlError').textContent='';$('rlStatus').textContent='配置已编辑，旧结果失效。应用配置开启新实验。';buttons();}
function render(){buttons();if(!state)return;$('rlResults').hidden=false;const s=state,c=s.config,o=C.oracle(s.theta,c.gamma,c.mode);$('rlStatus').textContent=`轮次 ${s.rounds}/${C.MAX_ROUNDS}；接受更新 ${s.updates}；阶段 ${s.phase}/3；RNG state=${s.rng.state}，调用=${s.rng.calls}。${s.stopped?(s.failure||'40轮预算已用完；重置会明确开启新实验。'):'下一步：'+(['采样当前旧策略','用同一旧策略计算估计','同步提交一次更新','采样下一轮当前策略'][s.phase])}`;$('rlPolicy').textContent=`当前θ=${vec(s.theta)}；理想π(a=1|start,L,R)=${vec(o.p)}；已知教学环境解析J=${fmt(o.j)}；解析∇J=${vec(o.gradient)}（仅教学评价，非样本成绩）。${s.old?' 本批冻结旧θ='+vec(s.old)+'；其后最多提交一次更新。':''}`;
$('rlBatch').innerHTML=s.batch?table(['轨迹','t / 状态','动作','u动作 / u奖励','旧π1 / 实际q1','rₜ','Gₜ','R'],s.batch.flatMap((b,i)=>b.steps.map((x,t)=>[i+1,t+' / '+['start','L','R'][x.s],x.a,fmt(x.u)+' / '+(x.coin===null?'—':fmt(x.coin)),prob(x.p)+' / '+prob(x.q),x.r,fmt(x.G),fmt(b.R)]))):'<p>尚未抽样。先猜第一批均值会等于解析J吗？</p>';
$('rlEstimate').innerHTML=s.estimate?`<p>本批N=${s.estimate.n}，实际R均值=${fmt(s.estimate.mean)}；loss=${fmt(s.estimate.loss)}；上升方向ĝ=${vec(s.estimate.gradient)}。loss按轨迹平均，再对时间求和，不按动作数平均。</p>`+table(['轨迹 / t','b(s)','Â=G−b','γᵗÂ','a−π1','该坐标梯度贡献 / N'],s.estimate.rows.map(x=>[(x.i+1)+' / '+x.t,fmt(x.b),fmt(x.A),fmt(x.w),fmt(x.score),fmt(x.contribution)])):'<p>估计尚未揭示。先查看已抽到的动作与奖励，再点下一步。</p>';
$('rlHistory').innerHTML=s.history.length?table(['接受轮次','采样R均值（旧策略）','旧解析J','新解析J','新−旧'],s.history.map(x=>[x.round,fmt(x.mean),fmt(x.jBefore),fmt(x.jAfter),fmt(x.jAfter-x.jBefore)])):'<p>尚无已接受更新。采样本身不改变θ。</p>';
}
function apply(){try{state=C.create(read());$('rlError').textContent='';$('rlCompareResult').textContent='';render();}catch(e){invalidate();$('rlError').textContent=e.message;}}
function perform(full){if(!state)return;try{state=full?C.full(state):C.advance(state);$('rlCompareResult').textContent='';render();}catch(e){$('rlError').textContent=e.message;}}
function defaults(){const d={rlMode:'sequence',rlT0:'0',rlT1:'0',rlT2:'0',rlGamma:'0.8',rlEta:'0.2',rlN:'8',rlSeed:'42',rlBaseline:'zero'};Object.entries(d).forEach(([id,v])=>$(id).value=v);apply();}
configIds.forEach(id=>$(id).addEventListener('input',invalidate));$('rlApply').addEventListener('click',apply);$('rlNext').addEventListener('click',()=>perform(false));$('rlFull').addEventListener('click',()=>perform(true));$('rlReset').addEventListener('click',defaults);
$('rlCompare').addEventListener('click',()=>{if(!state)return;const d=C.contrast(state);$('rlCompareResult').textContent=`固定同一旧θ和已抽样本，不抽新数、不提交更新。b=0：ĝ=${vec(d.zero.gradient)}；b=旧策略解析V：ĝ=${vec(d.value.gradient)}。本批可能更接近或更远离解析梯度，不能由一批断言方差降低。`;});
$('rlFailure').addEventListener('click',()=>{defaults();$('rlN').value='1';$('rlSeed').value='5';$('rlEta').value='2';apply();perform(true);});
const offIds=['rlTarget','rlBehavior','rlOffN','rlOffSeed'];function offInvalidate(){$('rlOffResults').hidden=true;$('rlOffError').textContent='配置已编辑，旧估计失效。';}offIds.forEach(id=>$(id).addEventListener('input',offInvalidate));
function showDiscount(){
 const gamma=Number($('rlTreeGamma').value);
 $('rlTreeResult').textContent=`根 → L（概率 0.5）→ 下一步奖励 4 的路径回报 1 + ${gamma} × 4 = ${1+4*gamma}。θL 梯度 = 0.5 × ${gamma} × 0.25 × 2 = ${gamma/4}。`;
}
$('rlTreeGamma').addEventListener('change',showDiscount);
showDiscount();
$('rlOffRun').addEventListener('click',()=>{try{const r=C.offPolicy({target:$('rlTarget').value,behavior:$('rlBehavior').value,n:$('rlOffN').value,seed:$('rlOffSeed').value});$('rlOffError').textContent='';$('rlOffResults').hidden=false;$('rlOffSummary').textContent=`行为μ1=${prob(r.qb)}；目标π1=${prob(r.qt)}（实际网格概率）；未加权均值=${fmt(r.naive)}；普通IPS=${r.supported?fmt(r.ips):'无法估计：行为分布缺少目标支持，拒绝输出IPS，缺失动作 '+(r.qb===0?'1':'0')}；目标网格解析J=${fmt(r.gridJ)}，理想J=${fmt(r.idealJ)}；RNG调用=${r.rng.calls}，state=${r.rng.state}。`;$('rlOffTable').innerHTML=table(['i','行为抽样u','a','奖励u','r','μ(a)','π(a)','ρ=π/μ','ρr'],r.rows.map(x=>[x.i+1,fmt(x.u),x.a,fmt(x.coin),x.reward,fmt(x.mu),fmt(x.pi),fmt(x.rho),fmt(x.rho*x.reward)]));}catch(e){$('rlOffResults').hidden=true;$('rlOffError').textContent=e.message;}});
$('rlOffMissing').addEventListener('click',()=>{$('rlTarget').value='.75';$('rlBehavior').value='1';offInvalidate();$('rlOffRun').click();});$('rlOffReset').addEventListener('click',()=>{Object.entries({rlTarget:'.75',rlBehavior:'.5',rlOffN:'16',rlOffSeed:'44'}).forEach(([id,v])=>$(id).value=v);offInvalidate();$('rlOffError').textContent='新对照已重置，尚未抽样。';});
defaults();
})(typeof globalThis!=='undefined'?globalThis:this);
