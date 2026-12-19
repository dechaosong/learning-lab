(function(){
'use strict';
if(typeof document==='undefined')return;
const M=globalThis.DecisionTreesCore,$=id=>document.getElementById(id);
if(!$('dtNext')||!M)return;
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=value=>Number.isInteger(value)?String(value):Number(value.toFixed(6)).toString();
const table=(headers,rows)=>'<table class="dt-table"><thead><tr>'+headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr'+(row.className?' class="'+row.className+'"':'')+'>'+row.cells.map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
let state=null,rows=null,prunedTree=null;
const reasons={maxDepth:'达到最大深度',pure:'训练记录已纯',minLeaf:'最小叶样本数约束',constantFeature:'特征没有不同值',noGain:'没有合法正增益',pruned:'后剪枝折叠'};
function number(id,label,lo,hi,integer=false){
 const raw=$(id).value.trim(),value=Number(raw);
 if(!raw||!Number.isFinite(value)||value<lo||value>hi||(integer&&!Number.isInteger(value)))throw new Error(label+'必须是'+lo+'至'+hi+'的'+(integer?'整数':'有限数值')+'。');
 if(value===0&&/[1-9]/.test(raw.split(/[eE]/)[0]))throw new Error(label+'过小而下溢，请输入可表示的数值。');
 return value;
}
function config(){return {maxDepth:number('dtDepth','最大深度',0,4,true),minLeaf:number('dtMinLeaf','每叶样本数',1,6,true)};}
function showData(){
 const data=M.trainingRows($('dtNoise').value==='noisy');
 $('dtData').innerHTML=table(['集合','ID','x','y','说明'],data.concat(M.DATA.validation).map(r=>({cells:[r.id[0]==='T'?'训练':'验证',r.id,r.x,r.y,r.id==='T8'?($('dtNoise').value==='noisy'?'预置噪声样本（y = 0）':'反事实对照（改为 y = 1）'):'公开合成']})));
}
function invalidate(){
 state=null;rows=null;prunedTree=null;
 $('dtResults').hidden=true;$('dtPruned').hidden=true;
 $('dtError').textContent='';$('dtProbeError').textContent='';$('dtPruneError').textContent='';
 $('dtStatus').textContent='配置已修改，旧树与剪枝结果已隐藏。下一次生长将按当前配置重新开始。';
 $('dtNext').disabled=false;$('dtAll').disabled=false;showData();
}
function nodes(tree){return tree.isLeaf?[tree]:[tree].concat(nodes(tree.left),nodes(tree.right));}
function depth(tree){return Math.max(...M.leafList(tree).map(n=>n.depth));}
function drawTree(tree){
 const all=nodes(tree),ls=M.leafList(tree),positions=new Map(),w=Math.max(700,ls.length*170),h=100+(depth(tree)+1)*104;
 ls.forEach((leaf,i)=>positions.set(leaf.path,85+i*(w-170)/Math.max(1,ls.length-1)));
 function position(n){if(positions.has(n.path))return positions.get(n.path);const x=(position(n.left)+position(n.right))/2;positions.set(n.path,x);return x;}position(tree);
 const y=n=>52+n.depth*104;
 let body='';
 all.filter(n=>!n.isLeaf).forEach(n=>[n.left,n.right].forEach((child,i)=>{
  const x=positions.get(n.path),cx=positions.get(child.path);
  body+='<path d="M'+x+' '+(y(n)+30)+' L'+cx+' '+(y(child)-30)+'" fill="none" stroke="#a2b5cd" stroke-width="1.5"/><text x="'+((x+cx)/2+(i?8:-28))+'" y="'+((y(n)+y(child))/2)+'">'+(i?'>':'≤')+'</text>';
 }));
 all.forEach(n=>{
  const x=positions.get(n.path),yy=y(n),fill=n.isLeaf?(n.prediction?'#e5f3ee':'#edf2f8'):'#e8effc';
  body+='<g><title>'+esc(n.path+': '+n.ids.join(', ')+(n.stopReason?'；'+(reasons[n.stopReason]||n.stopReason):''))+'</title><rect x="'+(x-73)+'" y="'+(yy-30)+'" width="146" height="67" rx="8" fill="'+fill+'" stroke="'+(n.isLeaf?'#c3d7d0':'#a8bde5')+'"/><text text-anchor="middle" x="'+x+'" y="'+(yy-10)+'">'+esc(n.path+(n.isLeaf?' · 叶':' · x≤'+fmt(n.threshold)))+'</text><text text-anchor="middle" x="'+x+'" y="'+(yy+8)+'">n='+n.n+' / 正='+n.positive+'</text><text text-anchor="middle" x="'+x+'" y="'+(yy+26)+'">'+(n.isLeaf?'ŷ='+n.prediction+' / p₁='+fmt(n.p1):'G='+fmt(n.impurity))+'</text></g>';
 });
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+ls.length+'叶、深度'+depth(tree)+'的决策树">'+body+'</svg>';
}
function drawRegions(tree,probe){
 const bounds=[];function walk(n,lo,hi){if(n.isLeaf){bounds.push({n,lo,hi});return;}walk(n.left,lo,n.threshold);walk(n.right,n.threshold,hi);}walk(tree,0,13);
 const x=v=>62+v/13*600;
 let s=bounds.map(b=>'<rect x="'+x(b.lo)+'" y="35" width="'+(x(b.hi)-x(b.lo))+'" height="130" fill="'+(b.n.prediction?'#e5eefc':'#edf2f8')+'"/><text text-anchor="middle" x="'+(x(b.lo)+x(b.hi))/2+'" y="52">ŷ='+b.n.prediction+'</text>').join('');
 nodes(tree).filter(n=>!n.isLeaf).forEach(n=>s+='<path d="M'+x(n.threshold)+' 32V168" stroke="#7c94b4" stroke-dasharray="4 4"/><text text-anchor="middle" x="'+x(n.threshold)+'" y="25">'+fmt(n.threshold)+'</text>');
 s+='<text x="8" y="90">训练</text><text x="8" y="146">验证</text>';
 rows.forEach(r=>s+='<circle cx="'+x(r.x)+'" cy="87" r="7" fill="'+(r.y?'#3866d9':'#65788c')+'"/><text text-anchor="middle" x="'+x(r.x)+'" y="111">'+r.id+'</text>');
 M.DATA.validation.forEach(r=>{const xx=x(r.x),wrong=M.predict(tree,r.x).prediction!==r.y;s+='<path d="M'+xx+' 133 l-7 13h14z" fill="'+(r.y?'#3866d9':'#65788c')+'" stroke="'+(wrong?'#ba4747':'white')+'" stroke-width="'+(wrong?3:1)+'"><title>'+r.id+' x='+r.x+' y='+r.y+(wrong?' 预测错误':' 预测正确')+'</title></path>';});
 if(probe>=0&&probe<=13){
   const leaf=M.predict(tree,probe).leafPath;
   const region=bounds.find(b=>b.n.path===leaf);
   s+=`<rect x="${x(region.lo)}" y="35" width="${x(region.hi)-x(region.lo)}" height="130" stroke="#b36721" fill="none" stroke-width="2"/>
   <path d="M${x(probe)} 35V165" stroke="#a83751" stroke-width="3"/>
   <text x="330" y="210">红线 x=${fmt(probe)} · 等号向左 · 当前叶 ${region.n.ids.length} 行</text>`;
 }
 for(let v=0;v<=13;v++)s+='<text text-anchor="middle" x="'+x(v)+'" y="190">'+v+'</text>';
 s+='<text x="62" y="210">x / 红边表示验证预测错误</text>';
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 225" role="img" aria-label="同一树的分段预测；圆点训练，三角验证">'+s+'</svg>';
}
function renderCandidates(){
 const cs=M.candidates(rows,state.options.minLeaf),target=Number($('dtThreshold').value),c=cs.find(v=>v.threshold===target)||cs[0];
 $('dtSplitReadout').textContent='手选阈值 t = '+fmt(c.threshold)+'：左侧 '+c.leftN+' 条（正例 '+c.leftPositive+'），右侧 '+c.rightN+' 条（正例 '+c.rightPositive+'）；加权 Gini = '+fmt(c.weightedImpurity)+'，下降 ΔG = '+fmt(c.gain)+'。'+(c.allowed?'满足最小叶样本约束（仅作评分对照，不改变下方自动生长的树）。':'不满足最小叶样本数约束，自动生长时会被排除。');
 $('dtCandidates').innerHTML=table(['阈值 t','左 n / 正例','右 n / 正例','G_L','G_R','加权 Gini','下降 ΔG','合法性'],cs.map(v=>({className:v.threshold===c.threshold?'dt-selected':!v.allowed?'dt-blocked':'',cells:[fmt(v.threshold),v.leftN+' / '+v.leftPositive,v.rightN+' / '+v.rightPositive,fmt(v.leftImpurity),fmt(v.rightImpurity),fmt(v.weightedImpurity),fmt(v.gain),v.allowed?'满足约束':'子叶样本不足']})));
}
function clearProbe(){ if(state)$('dtRegions').innerHTML=drawRegions(state.tree); $('dtPath').innerHTML='';$('dtProbeError').textContent='';$('dtPrunedProbe').textContent=''; }
function predict(){
 clearProbe();
 if(!state)return;
 try{
  const x=number('dtProbe','新输入 x',-100,100),p=M.predict(state.tree,x),leaf=M.leafList(state.tree).find(n=>n.path===p.leafPath);
  $('dtRegions').innerHTML=drawRegions(state.tree,x);
  $('dtPath').innerHTML=p.path.map(v=>'<li>'+esc(v.path+'：'+fmt(x)+(v.go==='L'?' ≤ ':' > ')+fmt(v.threshold)+' → '+(v.go==='L'?'向左':'向右'))+'</li>').join('')+'<li>'+esc('落入叶'+p.leafPath+'；包含训练样本 '+leaf.ids.join('、')+'；叶正例频率 p̂₁ = '+fmt(p.p1)+'，预测类别 '+p.prediction+(x<1||x>12?'（该输入位于训练范围之外，决策树仍输出边缘叶的常数，不能视为可靠外推）。':'。'))+'</li>';
  if(prunedTree){const q=M.predict(prunedTree,x);$('dtPrunedProbe').textContent='剪枝后同一输入 x = '+fmt(x)+' → '+(q.path.length?q.path.map(v=>v.go==='L'?'≤ '+fmt(v.threshold)+' 向左':'> '+fmt(v.threshold)+' 向右').join('，')+' → ':'')+'叶'+q.leafPath+'（'+M.leafList(prunedTree).find(n=>n.path===q.leafPath).ids.length+' 条训练样本），p̂₁ = '+fmt(q.p1)+'，预测类别 '+q.prediction+'。';}
 }catch(e){$('dtProbeError').textContent=e.message;}
}
function render(){
 const tree=state.tree,train=M.evaluate(tree,rows),val=M.evaluate(tree,M.DATA.validation),ls=M.leafList(tree),last=state.events[state.events.length-1];
 $('dtResults').hidden=false;$('dtNext').disabled=state.done;$('dtAll').disabled=state.done;
 $('dtStatus').textContent='已执行'+state.events.length+'次真实划分；当前'+ls.length+'叶，深度'+depth(tree)+'。'+(state.done?'已按当前停止条件完成。':'尚有 '+state.queue.length+' 个节点待检查划分。');
 $('dtGrowthNote').textContent=last?'最近一步（节点 '+last.path+'）：按 x ≤ '+fmt(last.threshold)+' 切分，当前节点 ΔG = '+fmt(last.gain)+'；左侧 '+last.leftIds.join('、')+'，右侧 '+last.rightIds.join('、')+'。':'当前仅含根叶节点（'+(reasons[tree.stopReason]||'尚未划分')+'）。';
 $('dtLocalCandidates').innerHTML=last?table(['节点','阈值 t','左 n / 正例','右 n / 正例','当前节点加权 Gini','ΔG','合法性'],last.candidates.map(c=>({className:c.threshold===last.threshold?'dt-selected':!c.allowed?'dt-blocked':'',cells:[last.path,fmt(c.threshold),c.leftN+' / '+c.leftPositive,c.rightN+' / '+c.rightPositive,fmt(c.weightedImpurity),fmt(c.gain),c.allowed?'满足约束':'子叶样本不足']}))):'尚无划分记录。';
 $('dtTrace').innerHTML=table(['步数','节点路径','深度','阈值 t','节点 ΔG','左分支训练样本','右分支训练样本'],state.events.map(e=>({cells:[e.step,e.path,e.depth,fmt(e.threshold),fmt(e.gain),e.leftIds.join('、'),e.rightIds.join('、')]})));
 $('dtTree').innerHTML=drawTree(tree);$('dtRegions').innerHTML=drawRegions(tree);
 $('dtMetrics').innerHTML=[['训练错误',train.errors+'/'+train.n],['验证错误',val.errors+'/'+val.n],['叶数 / 深度',ls.length+' / '+depth(tree)]].map(([a,b])=>'<div><span>'+a+'</span><strong>'+b+'</strong></div>').join('');
 $('dtValidation').innerHTML=table(['样本 ID','x','真实 y','预测 ŷ','叶频率 p̂₁','所落叶节点','判定'],val.predictions.map(r=>({cells:[r.id,r.x,r.y,r.prediction,fmt(r.p1),r.leafPath,r.y!==r.prediction?'错误':'正确']})));
 $('dtLeaves').innerHTML=table(['叶节点','深度','包含训练样本','n / 正例','p̂₁','预测类别','停止原因'],ls.map(n=>({cells:[n.path,n.depth,n.ids.join('、'),n.n+' / '+n.positive,fmt(n.p1),n.prediction,reasons[n.stopReason]||'等待继续生长']})));
 const previous=$('dtThreshold').value;
 $('dtThreshold').innerHTML=M.candidates(rows,state.options.minLeaf).map(c=>'<option value="'+c.threshold+'">'+fmt(c.threshold)+'</option>').join('');
 $('dtThreshold').value=previous||'4.5';renderCandidates();
 $('dtPruneResults').hidden=!state.done;$('dtPrunePending').hidden=state.done;$('dtPruned').hidden=true;prunedTree=null;
 predict();
}
function grow(all=false){
 try{
  const c=config();$('dtError').textContent='';
  if(!state){rows=M.trainingRows($('dtNoise').value==='noisy');state=M.createGrowth(rows,c);}
  if(all){while(!state.done)state=M.stepGrowth(state);}else if(!state.done)state=M.stepGrowth(state);
  render();
 }catch(e){$('dtError').textContent=e.message;$('dtResults').hidden=true;state=null;prunedTree=null;}
}
function prune(){
 if(!state||!state.done)return;
 $('dtPruned').hidden=true;prunedTree=null;$('dtPruneError').textContent='';
 try{
  const alpha=number('dtAlpha','α',0,1),path=M.pruningPath(state.tree),tree=M.pruneAt(state.tree,alpha),train=M.evaluate(tree,rows),val=M.evaluate(tree,M.DATA.validation);
  // Each weakest-link stage strictly reduces leaf count; match that count across immutable copies.
  const ls=M.leafList(tree),entry=path.find(p=>p.leaves===ls.length);
  prunedTree=tree;
  $('dtPruneReadout').textContent='α = '+fmt(alpha)+' → '+ls.length+'叶；训练加权 Gini 风险 R = '+fmt(entry.risk)+'，代价 J = R + αL = '+fmt(entry.risk+alpha*ls.length)+'。训练错误 '+train.errors+'/'+train.n+'，验证错误 '+val.errors+'/'+val.n+'。';
  $('dtPruneTable').innerHTML=table(['临界 α 起点','叶数','训练风险 R','当前 α 下代价 J','训练错误','验证错误','当前选择'],path.map(p=>{const t=M.evaluate(p.tree,rows),v=M.evaluate(p.tree,M.DATA.validation);return {className:p.leaves===ls.length?'dt-selected':'',cells:[fmt(p.alpha),p.leaves,fmt(p.risk),fmt(p.risk+alpha*p.leaves),t.errors+'/'+t.n,v.errors+'/'+v.n,p.leaves===ls.length?'按训练代价 J 选中':'候选（可供验证比较）']};}));
  $('dtPrunedTree').innerHTML=drawTree(tree);$('dtPruned').hidden=false;predict();
 }catch(e){$('dtPruneError').textContent=e.message;}
}
function defaults(){
 $('dtDepth').value='3';$('dtMinLeaf').value='1';$('dtNoise').value='noisy';$('dtProbe').value='8.5';$('dtAlpha').value='0.08';$('dtThreshold').value='4.5';
 invalidate();$('dtStatus').textContent='尚未生长。先猜第一刀，再单步验证。';
}
$('dtNext').addEventListener('click',()=>grow(false));$('dtAll').addEventListener('click',()=>grow(true));$('dtReset').addEventListener('click',defaults);
$('dtStump').addEventListener('click',()=>{defaults();$('dtDepth').value='1';grow(true);});
$('dtOverfit').addEventListener('click',()=>{defaults();grow(true);});
['dtDepth','dtMinLeaf','dtNoise'].forEach(id=>$(id).addEventListener(id==='dtMinLeaf'?'input':'change',invalidate));
$('dtThreshold').addEventListener('change',()=>{if(state)renderCandidates();});
$('dtProbe').addEventListener('input',clearProbe);$('dtProbe').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();predict();}});
$('dtPredict').addEventListener('click',predict);
$('dtAlpha').addEventListener('input',()=>{prunedTree=null;$('dtPruned').hidden=true;$('dtPruneError').textContent='';$('dtPrunedProbe').textContent='';});
$('dtAlpha').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();prune();}});
$('dtPrune').addEventListener('click',prune);$('dtNoPrune').addEventListener('click',()=>{$('dtAlpha').value='0';prune();});$('dtCollapse').addEventListener('click',()=>{$('dtAlpha').value='0.4';prune();});
defaults();
})();
