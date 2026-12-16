(function(root){
'use strict';
function mount(doc,C=root.PPORLHF){
  const by=id=>doc.getElementById(id),fields={theta0:'ppoT0',theta1:'ppoT1',theta2:'ppoT2',gamma:'ppoGamma',eta:'ppoEta',valueRate:'ppoValueRate',n:'ppoN',seed:'ppoSeed',epochs:'ppoEpochs',epsilon:'ppoEpsilon',beta:'ppoBeta',bonus:'ppoBonus'};
  let state=C.create(),dirty=false,comparison=null;
  const f=x=>Number.isFinite(x)?Number(x).toPrecision(7):'—',arr=x=>x.map(f).join(', '),names=['start','L','R'];
  function fill(c){Object.entries(fields).forEach(([k,id])=>{by(id).value=k.startsWith('theta')?c.theta[Number(k.at(-1))]:c[k];});}
  function read(){const x={};Object.entries(fields).forEach(([k,id])=>{x[k]=by(id).value;});return {...x,theta:[x.theta0,x.theta1,x.theta2]};}
  function table(id,heads,rows,caption){by(id).innerHTML=rows.length?'<table><caption>'+caption+'</caption><thead><tr>'+heads.map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>':'<p>尚无数据。</p>';}
  function clear(){['ppoPolicy','ppoRows','ppoHistory','ppoGraph','ppoCompareResult'].forEach(id=>{by(id).textContent='输入已编辑，应用配置后重新计算。';});comparison=null;}
  function graph(){const first=C.evaluate(state.config.theta,state.config.gamma,state.config.bonus),points=[{truth:first.truth,proxy:first.proxy},...state.history],max=Math.max(1,...points.flatMap(x=>[x.truth,x.proxy]))*1.08;const y=v=>210-v*170/max,line=k=>points.map((x,i)=>(70+i*770/Math.max(1,points.length-1))+','+y(x[k])).join(' '),dots='<circle cx="70" cy="'+y(first.truth)+'" r="4.5" fill="#3467d5"/><circle cx="70" cy="'+y(first.proxy)+'" r="4.5" fill="#148878"/>';by('ppoGraph').innerHTML='<svg viewBox="0 0 900 270" role="img" aria-label="真实与代理期望回报随本次实验更新次数的变化"><path d="M70 30V210H850" fill="none" stroke="#8da3b8"/><text x="5" y="24">回报（分）</text><text x="6" y="44">'+f(max)+'</text><text x="45" y="215">0</text><text x="70" y="240">0</text>'+(state.history.length?'<text x="800" y="240">'+state.history.length+'</text>':'')+'<text x="370" y="263">同步更新次数</text><polyline points="'+line('truth')+'" fill="none" stroke="#3467d5" stroke-width="3"/><polyline points="'+line('proxy')+'" fill="none" stroke="#148878" stroke-width="3" stroke-dasharray="7 4"/>'+dots+'</svg>';}
  function render(){by('ppoNext').disabled=dirty||state.stopped;by('ppoFull').disabled=dirty||state.stopped;by('ppoCompare').disabled=dirty||!state.rollout;by('ppoStage').textContent=dirty?'配置已编辑，旧实验失效。':(state.failure||('阶段：'+({ready:'等待冻结rollout',frozen:'旧日志已冻结',done:'本轮完成'}[state.stage]))+'；轮次 '+state.rounds+'/'+C.MAX_ROUNDS+'；本轮 epoch '+state.epoch+'/'+state.config.epochs+'；累计更新 '+state.updates+'；seed '+state.config.seed+'，LCG state '+state.rng.state+'，抽数 '+state.rng.calls+(state.stopped?'；已有限停止。':'；无后台运行。'));
    if(dirty)return;const metrics=C.evaluate(state.theta,state.config.gamma,state.config.bonus),ps=C.policy(state.theta),old=state.rollout?C.policy(state.rollout.old):null,ref=C.policy(state.reference),init=C.evaluate(state.config.theta,state.config.gamma,state.config.bonus);
    by('ppoSummary').textContent='当前真实J='+f(metrics.truth)+'分（初始 '+f(init.truth)+'），代理J='+f(metrics.proxy)+'分（初始 '+f(init.proxy)+'）；θ=['+arr(state.theta)+']；V=['+arr(state.value)+']。';
    table('ppoPolicy',['状态','初始θ','冻结old θ','当前θ','old π(1)','当前π(1)','固定ref π(1)','旧V / 当前V'],ps.map((p,i)=>[names[i],f(state.config.theta[i]),state.rollout?f(state.rollout.old[i]):'未采样',f(state.theta[i]),old?f(old[i].p):'—',f(p.p),f(ref[i].p),state.rollout?f(state.rollout.oldValue[i])+' / '+f(state.value[i]):'— / '+f(state.value[i])]),'策略与价值：概率无单位；V为代理回报分');
    if(state.rollout){const o=C.objective(state.theta,state.value,state.rollout,state.config,state.reference);by('ppoObjective').textContent='当前冻结批次：Lclip='+f(o.surrogate)+'；Kref='+f(o.K)+'；Lactor=−(Lclip−βKref)='+f(-o.total)+'；Lvalue='+f(o.valueLoss)+'；∇(Lclip−βKref)=['+arr(o.gradient)+']；旧日志不随更新改写。';table('ppoRows',['轨迹 / t','状态 / 动作','真实r / 代理r','G / 旧V / Â','old logπ / 当前logπ','old P / 当前P','ratio / clip(ratio)','min项 / 平台?','γᵗ/N','裁剪项','参考惩罚','当前梯度贡献','动作u / 奖励u','理想p₁ / 网格q₁'],o.rows.map(x=>[x.i+' / '+x.t,names[x.s]+' / '+x.a,f(x.r)+' / '+f(x.proxy),f(x.G)+' / '+f(x.oldV)+' / '+f(x.A),f(x.oldLog)+' / '+f(x.currentLog),f(x.oldP)+' / '+f(x.currentP),f(x.ratio)+' / '+f(x.cap),f(x.term)+' / '+(x.flat?'是':'否'),f(x.weight),f(x.actor),f(x.referenceGradient),f(x.gradient),f(x.u)+' / '+(x.coin===null?'—':f(x.coin)),x.p1.toPrecision(17)+' / '+x.q1.toPrecision(17)]),'真实rollout与当前目标：min项为未乘γᵗ/N的一项，梯度含参考KL');}else{by('ppoRows').textContent='先冻结一批rollout；每条两步，动作之后才记录奖励。';by('ppoObjective').textContent='尚未形成冻结训练批次。';}
    table('ppoHistory',['轮 / epoch','目标前 → 后','参考K / 旧策略K','真实J / 代理J（分）','ratio最小 / 最大','价值loss前 → 后'],state.history.map(x=>[x.round+' / '+x.epoch,f(x.before)+' → '+f(x.after),f(x.K)+' / '+f(x.oldK),f(x.truth)+' / '+f(x.proxy),f(x.minRatio)+' / '+f(x.maxRatio),f(x.valueBefore)+' → '+f(x.valueAfter)]),'每次同步更新的实算记录；目标为Lclip−βKref，旧策略KL方向old||current');graph();}
  function apply(){try{state=C.create(read());dirty=false;comparison=null;by('ppoError').textContent='';by('ppoCompareResult').textContent='尚未运行同batch对照。';render();}catch(e){dirty=true;clear();by('ppoSummary').textContent='未应用：没有产生新结果。';by('ppoObjective').textContent='';by('ppoError').textContent=e.message;render();}}
  function invalidate(){dirty=true;clear();by('ppoSummary').textContent='旧结果已清除。';by('ppoObjective').textContent='';render();}
  Object.values(fields).forEach(id=>by(id).addEventListener('input',invalidate));by('ppoApply').addEventListener('click',apply);by('ppoNext').addEventListener('click',()=>{if(!dirty){state=C.advance(state);comparison=null;by('ppoCompareResult').textContent='主状态已推进，请重新运行对照。';render();}});by('ppoFull').addEventListener('click',()=>{if(!dirty){state=C.full(state);comparison=null;by('ppoCompareResult').textContent='主状态已推进，请重新运行对照。';render();}});
  by('ppoReset').addEventListener('click',()=>{fill(C.DEFAULT);apply();});by('ppoFailure').addEventListener('click',()=>{fill({...C.DEFAULT,eta:5,beta:0});apply();state=C.full(state);render();});
  by('ppoHack').addEventListener('click',()=>{fill({...C.DEFAULT,n:32,eta:.5,epochs:6,beta:0,bonus:4});apply();for(let k=0;k<C.MAX_ROUNDS&&!state.stopped;k++)state=C.full(state);render();});
  ['ppoAltEpsilon','ppoAltBeta'].forEach(id=>by(id).addEventListener('input',()=>{comparison=null;by('ppoCompareResult').textContent='对照条件已编辑，旧对照清除。';}));by('ppoCompare').addEventListener('click',()=>{try{comparison=C.contrast(state,by('ppoAltEpsilon').value,by('ppoAltBeta').value);const base=C.contrast(state,state.config.epsilon,state.config.beta),fmt=x=>'ε='+x.epsilon+'、β='+x.beta+'：θ=['+arr(x.theta)+']，真实J='+f(x.metrics.truth)+'，代理J='+f(x.metrics.proxy)+(x.last?'，ratio范围['+f(x.last.minRatio)+','+f(x.last.maxRatio)+']，Kref='+f(x.last.K):'')+(x.failure?'；'+x.failure:'');by('ppoCompareResult').textContent='同一完整冻结batch、旧θ/V与K个epoch；不重采样、不提交。原配置 '+fmt(base)+'；对照 '+fmt(comparison);}catch(e){by('ppoCompareResult').textContent=e.message;}});
  function drawProbe(ratio, epsilon) {
    const bound = Math.max(2, ratio);
    const x = r => 38 + 356 * (r / bound);
    const y = (r, sign) => 100 - 72 * (C.clipped(r, sign, epsilon).term / bound);
    const ticks = [0, 1 - epsilon, 1 + epsilon, bound];
    const curves = [1, -1].map(sign => {
      const color = sign > 0 ? '#3866d9' : '#a84d22';
      const points = ticks.map(r => x(r) + ',' + y(r, sign)).join(' ');
      return `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="2"/>
        <circle cx="${x(ratio)}" cy="${y(ratio, sign)}" r="4" fill="${color}"/>`;
    });
    by('ppoProbePlot').innerHTML = `<svg viewBox="0 0 420 208" width="100%" role="img" aria-label="相同比率在正负单位优势下的裁剪目标">
      <text x="12" y="16" font-size="12">蓝线 A=+1，橙线 A=−1，圆点对应当前比率 ${f(ratio)}</text>
      <path d="M38 26V176 M38 100H394" stroke="currentColor" opacity=".5"/>
      <path d="M${x(ratio)} 26V176" stroke="currentColor" stroke-dasharray="3 3"/>
      ${curves.join('')}
      <text x="24" y="104" font-size="11">0</text>
      <text x="38" y="196" font-size="12">比率从 0 到 ${bound}，拐点为 1 − ε 和 1 + ε</text>
    </svg>`;
  }
  const probes=['ppoProbeOld','ppoProbeNew','ppoProbeRef','ppoProbeA','ppoProbeEpsilon'];probes.forEach(id=>by(id).addEventListener('input',()=>{by('ppoProbePlot').innerHTML='';by('ppoProbeResult').textContent='探针已编辑，旧结果清除。';}));by('ppoProbeRun').addEventListener('click',()=>{try{const x=C.probe({old:by(probes[0]).value,current:by(probes[1]).value,ref:by(probes[2]).value,A:by(probes[3]).value,epsilon:by(probes[4]).value});drawProbe(x.ratio,Number(by('ppoProbeEpsilon').value));by('ppoProbeResult').textContent='ratio='+f(x.ratio)+'，clip='+f(x.cap)+'，min项='+f(x.term)+'，有利方向平台='+(x.flat?'是':'否')+'，dL/dr='+f(x.dRatio)+'，二动作KL(current||ref)='+f(x.K)+' nat；本探针未参与训练。';}catch(e){by('ppoProbePlot').innerHTML='';by('ppoProbeResult').textContent='拒绝：'+e.message;}});
  fill(C.DEFAULT);render();return {getState:()=>structuredClone(state),isDirty:()=>dirty,getComparison:()=>comparison};
}
if(typeof module!=='undefined'&&module.exports)module.exports={mount};if(typeof document!=='undefined')mount(document);
})(typeof globalThis==='undefined'?this:globalThis);
