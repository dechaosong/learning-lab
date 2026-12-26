(function(){
'use strict';
if(typeof document==='undefined')return;
const M=globalThis.EnsembleLearningCore,$=id=>document.getElementById(id);
if(!$('elInit')||!M)return;
const names={single:'单树',bag:'Bagging',forest:'随机森林',boost:'Gradient Boosting'};
const colors={single:'#7d8da2',bag:'#3866d9',forest:'#9b6abd',boost:'#188778'};
const methods=Object.keys(names);
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>v===null?'未定义':v===0?'0':Math.abs(v)<1e-5||Math.abs(v)>=1e7?v.toExponential(5):Number(v.toFixed(6)).toString();
const table=(heads,rows)=>'<table class="el-table"><thead><tr>'+heads.map(v=>'<th scope="col">'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr'+(row.className?' class="'+row.className+'"':'')+'>'+row.cells.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
let state=null,initial=null;
function histogram(){
 const mode=$('elHistogram').value;
 const rows=mode==='goss'?3000:10000,columns=mode==='efb'?20:40;
 const bins=mode==='efb'?31:mode==='bins'?8:16;
 const build=rows*columns,scan=bins*columns;
 for(const [key,ratio] of [['Build',build/400000],['Scan',scan/640]]){
   $('el'+key+'Bar').setAttribute('width',400*ratio);
   $('el'+key+'Ratio').textContent=100*ratio+'%';
 }
 $('elHistogramRead').textContent='建图访问 '+rows+' × '+columns+' = '+build+' 个单元格。扫描 '+bins+' × '+columns+' = '+scan+' 个桶。';
}
$('elHistogram').addEventListener('change',histogram);
histogram();
function num(id,label,lo,hi,integer=false){
 const raw=$(id).value.trim(),v=Number(raw);
 if(!raw||!Number.isFinite(v)||v<lo||v>hi||integer&&!Number.isInteger(v))throw new Error(label+'必须是'+lo+'至'+hi+'的'+(integer?'整数':'有限数值')+'。');
 if(v===0&&/[1-9]/.test(raw.split(/[eE]/)[0]))throw new Error(label+'发生下溢，请输入可表示的数值。');
 return v;
}
function config(){
 const eta=num('elEta','η',0,2);
 if(eta<=0)throw new Error('η必须大于0且不超过2。');
 return {rounds:num('elRounds','B',1,20,true),maxDepth:num('elDepth','深度',1,2,true),minLeaf:num('elMinLeaf','minLeaf',1,4,true),seed:num('elSeed','种子',0,4294967295,true),eta,noise:$('elNoise').value==='yes',bootstrap:$('elBootstrap').value==='yes'};
}
function data(){
 $('elData').innerHTML=table(['集合','ID','x','z','y','说明'],M.trainingRows($('elNoise').value==='yes').concat(M.DATA.validation).map(r=>({cells:[r.id[0]==='T'?'训练':'验证',r.id,r.x,r.z,r.y,r.id==='T11'?($('elNoise').value==='yes'?'预置扰动（3 → 7）':'反事实对照（恢复为 3）'):'公开合成']})));
}
function clearProbe(){$('elProbeResults').hidden=true;$('elProbeError').textContent='';}
function invalidate(){
 state=null;initial=null;$('elResults').hidden=true;$('elError').textContent='';clearProbe();
 $('elNext').disabled=false;$('elAll').disabled=false;
 $('elStatus').textContent='配置已修改，旧模型与结果已隐藏。重新初始化或训练将按新配置拟合。';data();
}
function depth(tree){return Math.max(...M.leafList(tree).map(n=>n.depth));}
function treeSvg(tree){
 const ls=M.leafList(tree),w=Math.max(720,ls.length*175),h=110+depth(tree)*105,positions=new Map(),all=[];
 ls.forEach((n,i)=>positions.set(n.path,85+i*(w-170)/Math.max(1,ls.length-1)));
 function x(n){all.push(n);if(!n.isLeaf){const a=x(n.left),b=x(n.right);positions.set(n.path,(a+b)/2);}return positions.get(n.path);}x(tree);
 const y=n=>50+n.depth*105;
 let body='';
 all.filter(n=>!n.isLeaf).forEach(n=>[n.left,n.right].forEach((c,i)=>{const xx=positions.get(n.path),cx=positions.get(c.path);body+='<path d="M'+xx+' '+(y(n)+29)+' L'+cx+' '+(y(c)-29)+'" fill="none" stroke="#9fb3cd"/><text x="'+((xx+cx)/2+(i?8:-25))+'" y="'+((y(n)+y(c))/2)+'">'+(i?'>':'≤')+'</text>';}));
 all.forEach(n=>{const xx=positions.get(n.path),yy=y(n);body+='<g><title>'+esc(n.path+': '+n.sourceIds.join('/'))+'</title><rect x="'+(xx-77)+'" y="'+(yy-29)+'" width="154" height="65" rx="8" fill="'+(n.isLeaf?'#e9f4ef':'#e8effc')+'" stroke="#b9cbe1"/><text text-anchor="middle" x="'+xx+'" y="'+(yy-9)+'">'+esc(n.path+(n.isLeaf?' · 叶':' · '+n.feature+'≤'+fmt(n.threshold)))+'</text><text text-anchor="middle" x="'+xx+'" y="'+(yy+9)+'">n='+n.n+' / μ='+fmt(n.mean)+'</text><text text-anchor="middle" x="'+xx+'" y="'+(yy+27)+'">SSE='+fmt(n.sse)+'</text></g>';});
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+ls.length+'叶回归子树">'+body+'</svg>';
}
function curve(){
 const reports=[{round:0,...initial},...state.history],vals=reports.flatMap(r=>methods.map(m=>r[m].validationMSE)).filter(v=>v!==null),max=Math.max(.05,...vals)*1.12;
 const x=r=>60+r/state.config.rounds*620,y=v=>260-v/max*195;
 let s='<path d="M60 48V260H685" stroke="#b5c5d9" fill="none"/>';
 for(let i=0;i<=4;i++){const v=max*i/4;s+='<path d="M60 '+y(v)+'H685" stroke="#e5ebf2"/><text x="5" y="'+(y(v)+4)+'">'+Number(v.toPrecision(3)).toString()+'</text>';}
 for(let r=0;r<=state.config.rounds;r+=Math.max(1,Math.ceil(state.config.rounds/10)))s+='<text text-anchor="middle" x="'+x(r)+'" y="280">'+r+'</text>';
 methods.forEach((m,i)=>{
  const points=reports.filter(r=>r[m].validationMSE!==null).map(r=>[x(r.round),y(r[m].validationMSE),r]);
  if(m==='single')s+='<path d="M60 '+y(initial.single.validationMSE)+'H'+x(state.config.rounds)+'" stroke="'+colors[m]+'" stroke-dasharray="5 4" fill="none"/>';
  else if(points.length)s+='<polyline points="'+points.map(p=>p[0]+','+p[1]).join(' ')+'" stroke="'+colors[m]+'" stroke-width="2" fill="none"/>';
  points.forEach(p=>s+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r="'+(p[2].round===Number($('elRound').value)&&m===$('elMethod').value?7:3)+'" fill="'+colors[m]+'"><title>'+names[m]+' 第'+p[2].round+'轮 MSE='+p[2][m].validationMSE+'</title></circle>');
  s+='<rect x="'+(55+i*168)+'" y="13" width="12" height="3" fill="'+colors[m]+'"/><text x="'+(73+i*168)+'" y="18">'+names[m]+'</text>';
 });
 s+='<text x="60" y="310">固定验证MSE / 已完成轮数（完整数值见表）</text>';
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 740 330" role="img" aria-label="由实际逐轮预测重算的固定验证MSE">'+s+'</svg>';
}
function renderRound(){
 if(!state)return;
 const i=Number($('elRound').value)-1,event=state.events[i];
 $('elNoRound').hidden=Boolean(event);$('elRoundResults').hidden=!event;
 if(!event)return;
 const method=$('elMethod').value,item=method==='boost'?state.boost.trees[i]:state[method][i];
 $('elSampleNote').textContent='查看第 '+event.round+' 轮：'+(state.config.bootstrap?'Bagging 与随机森林共用本轮 '+event.sampleIds.length+' 次有放回抽样，袋外样本：'+(event.oobIds.join('、')||'无'):'已关闭重抽样，Bagging 与随机森林共用全部 '+event.sampleIds.length+' 条原训练样本（无袋外样本）')+'；Boosting 则在全部 16 条当前残差上拟合。切换查看轮次不会改写当前集成。';
 const boost=state.boost.trees[i],first=event.residuals[0];
 const leaf=M.leafList(boost.tree).find(n=>n.sourceIds.includes(first.id));
 $('elTraceOne').textContent='样本 T1 → Boosting 叶 '+leaf.path+'（'+leaf.n+' 条） → '+fmt(first.before)+' + '+fmt(state.config.eta)+' × ('+fmt(first.h)+') = '+fmt(first.after)+'；本轮验证 MSE = '+fmt(state.history[i].boost.validationMSE);
 const features=method=>state[method][i].trace.map(n=>n.path+' · '+(n.featuresTried.join('/')||'停')).join('，');
 $('elFeatures').innerHTML=table(['共用的行抽样序列','Bagging 各节点可选特征','随机森林各节点可选特征'],[{cells:[event.sampleIds.join(' '),features('bag'),features('forest')]}]);
 $('elCurve').innerHTML=curve();
 $('elSample').innerHTML=table(['样本 ID','本轮抽中次数','袋内 / 袋外'],event.counts.map(c=>({cells:[c.id,c.count,c.count?'入袋':'袋外']})));
 $('elRng').textContent='行抽样随机流：'+event.sampleRng.before.state+' → '+event.sampleRng.after.state+'（本轮调用 '+event.sampleCalls+' 次）；特征随机流：'+event.featureRng.before.state+' → '+event.featureRng.after.state+'（调用 '+event.featureCalls+' 次），两条随机流互相独立。';
 $('elDrawOrder').textContent='本轮抽取顺序：'+event.sampleIds.join(' → ')+'。'+(state.config.bootstrap?'重复抽中的样本按出现次数计入拟合。':'已关闭重抽样，直接按完整 16 条训练数据拟合。');
 const rr=[];
 item.trace.forEach(n=>{
  if(!n.candidates.length)rr.push({cells:[n.path,n.n,n.featuresTried.join('/')||'停止（无候选）','—','—','—','—',n.stopReason||'叶']});
  n.candidates.forEach(c=>rr.push({className:n.selected&&n.selected.feature===c.feature&&n.selected.threshold===c.threshold?'el-selected':'',cells:[n.path,n.n,n.featuresTried.join('/'),c.feature+' ≤ '+fmt(c.threshold),fmt(c.leftSSE),fmt(c.rightSSE),fmt(c.gain),!c.allowed?'不满足 minLeaf':n.selected===c?'选中':'候选']}));
 });
 $('elNodeTrace').innerHTML=table(['节点','抽样数 n','可选特征','切分阈值','左 SSE','右 SSE','SSE 下降','状态'],rr);
 $('elTreeNote').textContent='第'+event.round+'轮 '+names[method]+' 子树：训练目标为'+(method==='boost'?'本轮更新前残差，叶均值 μ 即为残差修正值。':'原始目标 y，重复抽中的样本按次数计入叶均值与 SSE。');
 $('elTree').innerHTML=treeSvg(item.tree);
 $('elLeaves').innerHTML=table(['叶节点','深度','样本数 n（含重复）','目标均值','叶 SSE','训练来源 ID'],M.leafList(item.tree).map(n=>({cells:[n.path,n.depth,n.n,fmt(n.mean),fmt(n.sse),n.sourceIds.join('、')]})));
 $('elResiduals').innerHTML=table(['样本 ID','真实 y','更新前 F','残差 r','本轮输出 h','步长修正 ηh','更新后 F'],event.residuals.map(r=>({className:r.id==='T1'?'el-selected':'',cells:[r.id,fmt(r.y),fmt(r.before),fmt(r.residual),fmt(r.h),fmt(state.config.eta*r.h),fmt(r.after)]})));
}
function predict(){
 clearProbe();if(!state)return;
 try{
  const point={x:num('elProbeX','x',-10,10),z:num('elProbeZ','z',-10,10)},ps=Object.fromEntries(methods.map(m=>[m,M.predict(state,m,point)]));
  const rows=[];
  for(let b=0;b<Math.max(1,state.bag.length);b++)rows.push({cells:[b+1,b?'—':fmt(ps.single.value),ps.bag.components[b]===undefined?'未训练':fmt(ps.bag.components[b]),ps.forest.components[b]===undefined?'未训练':fmt(ps.forest.components[b]),ps.boost.components[b]===undefined?'未训练':fmt(ps.boost.components[b])]});
  rows.push({className:'el-selected',cells:['当前最终预测',...methods.map(m=>fmt(ps[m].value))]});
  $('elComponents').innerHTML=table(['子模型序号','单树输出','Bagging 树输出','随机森林树输出','Boosting 树输出 h'],rows);
  $('elProbeNote').textContent='已完成 '+state.events.length+' 轮；输入 (x, z) = ('+fmt(point.x)+', '+fmt(point.z)+')。Bagging 与随机森林对各自所有树取平均；Boosting = '+fmt(ps.boost.initial)+' + '+fmt(ps.boost.eta)+'×('+(ps.boost.components.map(fmt).join(' + ')||'0')+') = '+fmt(ps.boost.value)+'。'+(!state.events.length?'尚无残差修正树，求和项为 0。':'')+(point.x<1||point.x>4||point.z<0||point.z>3?' 该输入超出训练坐标范围，树模型按边界叶外推，结果未必可靠。':'');
  $('elProbeResults').hidden=false;
 }catch(e){$('elProbeError').textContent=e.message;}
}
function renderOob(){
 if(!state)return;const method=$('elOobMethod').value,result=M.oob(state,method);
 $('elOobSummary').textContent=names[method]+' 袋外覆盖 '+result.covered+'/'+result.total+' 条；已覆盖样本 MSE = '+fmt(result.mse)+'。'+(result.covered?'每条样本仅使用未抽中它的树求平均。':'当前没有可用的袋外预测，不记为 0 误差。');
 $('elOob').innerHTML=table(['样本 ID','真实 y','可用袋外树数','袋外平均预测','平方误差'],result.rows.map(r=>({cells:[r.id,fmt(r.y),r.count,r.count?fmt(r.prediction):'',r.count?fmt(r.errorSquared):'']})));
}
function render(){
 const report=M.summary(state),round=state.events.length;
 $('elResults').hidden=false;$('elNext').disabled=state.done;$('elAll').disabled=state.done;
 $('elStatus').textContent='已完成 '+round+'/'+state.config.rounds+' 轮：每种集成各有 '+round+' 棵树，单树基线仅拟合 1 次。'+(state.done?'已达到设定的轮数上限。':'可继续训练下一轮。');
 $('elSummary').innerHTML=table(['方法','子树数','总叶数','训练 MSE（/16）','验证 MSE（/8）','聚合方式'],methods.map(m=>({cells:[names[m],report[m].models,report[m].leaves,fmt(report[m].trainMSE),fmt(report[m].validationMSE),m==='single'?'单棵树预测':m==='boost'?'F₀ + ηΣh':'各树预测平均']})));
 $('elCurve').innerHTML=curve();
 $('elHistory').innerHTML=table(['轮次','单树 训练 / 验证','Bagging 训练 / 验证','随机森林 训练 / 验证','Boosting 训练 / 验证'],[{round:0,...initial},...state.history].map(r=>({cells:[r.round,...methods.map(m=>fmt(r[m].trainMSE)+' / '+fmt(r[m].validationMSE))]})));
 const work={single:state.single.work.candidateScores,bag:0,forest:0,boost:0};state.events.forEach(e=>['bag','forest','boost'].forEach(m=>work[m]+=e.work[m]));
 $('elWork').textContent='累计候选阈值评分次数：'+methods.map(m=>names[m]+' '+work[m]+' 次').join('；')+'（含未通过 minLeaf 约束但已计算的候选，直接反映搜索工作量，不能直接换算为运行耗时）。';
 $('elRound').innerHTML=state.events.map(e=>'<option value="'+e.round+'">第'+e.round+'轮</option>').join('');
 $('elRound').value=String(round);renderRound();predict();renderOob();
}
function init(){
 try{state=M.create(config());initial=M.summary(state);$('elError').textContent='';render();return true;}
 catch(e){state=null;initial=null;$('elResults').hidden=true;$('elError').textContent=e.message;return false;}
}
function run(all){
 if(!state&&!init())return;
 try{if(all){while(!state.done)state=M.step(state);}else if(!state.done)state=M.step(state);$('elError').textContent='';render();}
 catch(e){$('elError').textContent=e.message;}
}
function defaults(){
 $('elRounds').value='8';$('elDepth').value='1';$('elMinLeaf').value='1';$('elSeed').value='7';$('elEta').value='0.3';$('elBootstrap').value='yes';$('elNoise').value='yes';
 $('elProbeX').value='3.5';$('elProbeZ').value='2.5';$('elMethod').value='bag';$('elOobMethod').value='bag';invalidate();$('elStatus').textContent='尚未初始化。先猜第一轮会改变什么。';
}
$('elInit').addEventListener('click',init);$('elNext').addEventListener('click',()=>run(false));$('elAll').addEventListener('click',()=>run(true));$('elReset').addEventListener('click',defaults);
['elRounds','elMinLeaf','elSeed','elEta'].forEach(id=>$(id).addEventListener('input',invalidate));['elDepth','elBootstrap','elNoise'].forEach(id=>$(id).addEventListener('change',invalidate));
$('elRound').addEventListener('change',renderRound);$('elMethod').addEventListener('change',renderRound);$('elOobMethod').addEventListener('change',renderOob);
$('elPredict').addEventListener('click',predict);['elProbeX','elProbeZ'].forEach(id=>{$(id).addEventListener('input',clearProbe);$(id).addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();predict();}});});
$('elClone').addEventListener('click',()=>{defaults();$('elBootstrap').value='no';run(true);});
$('elLargeEta').addEventListener('click',()=>{defaults();$('elEta').value='2';run(true);});
$('elPerfect').addEventListener('click',()=>{defaults();$('elNoise').value='no';$('elDepth').value='2';run(true);});
defaults();
})();
