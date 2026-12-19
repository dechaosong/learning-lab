(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./qlora-core.js'):root.QLoRACore);if(typeof module==='object'&&module.exports)module.exports=api;root.QLoRALab=api;if(typeof document!=='undefined'&&document.getElementById('qloraLab'))api.mount(document,root.Lesson);})(typeof globalThis!=='undefined'?globalThis:this,function(C){
'use strict';
function mount(doc,Lesson){const $=id=>doc.getElementById(id),esc=Lesson.escape,f=C.fmt;let state=null,history=[];
const controls=['qRank','qAlpha','qRate','qBeta','qBlock','qInit','qPreset'],actions=['qStep','qRun','qExport','qVerify','qMismatch','qCompare'];
const table=(heads,rows)=>'<table class="matrix-table"><thead><tr>'+heads.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
const mat=m=>JSON.stringify(m.map(r=>r.map(f)));
function guard(){if(!state)throw Error('配置已编辑，请先应用新起点');}
function safe(fn){try{fn();$('qError').hidden=true;}catch(e){$('qError').textContent=e.message;$('qError').hidden=false;}}
function invalidate(){state=null;history=[];$('qResults').hidden=true;$('qStatus').textContent='参数已改动，旧的训练和对照结果已清除。点击“应用新起点”后将从第 0 步重新开始。';$('qArtifact').value='';$('qReload').textContent='';$('qProbeOutput').textContent='';actions.forEach(id=>$(id).disabled=true);}
function read(){return {rank:C.number($('qRank').value,'rank'),alpha:C.number($('qAlpha').value,'α'),rate:C.number($('qRate').value,'η'),beta:C.number($('qBeta').value,'β'),block:C.number($('qBlock').value,'块长'),init:$('qInit').value,preset:$('qPreset').value};}
function plot(){const hi=Math.max(.01,...history.flatMap(h=>[h.quantTrain,h.quantValid,h.fullTrain,h.fullValid]))*1.08,end=Math.max(1,state.step),keys=['quantTrain','quantValid','fullTrain','fullValid'];let svg='<svg viewBox="0 0 720 260" role="img" aria-label="更新步数与损失曲线：青色为量化底座，蓝色为全精度底座；实线为训练集，虚线为留出集"><path d="M58 18V216H702" fill="none" stroke="#91a4b9"/><text x="2" y="20">'+f(hi)+'</text><text x="37" y="218">0</text><text x="56" y="243">0 步</text><text x="640" y="243">'+state.step+' 步</text>';
for(const [mode,color] of [['frozen-quant','#188778'],['frozen-full','#3866d9']]){
 const y=216-C.evaluate(state,C.VALID,mode).loss/hi*194;
 svg+=`<path d="M58 ${y}H698" stroke="${color}" stroke-width="2" stroke-dasharray="2 4"/>`;
}
keys.forEach((key,k)=>{const color=k<2?'#188778':'#3866d9',pts=history.map(h=>(58+h.step/end*640)+','+(216-h[key]/hi*194));svg+='<polyline points="'+pts.join(' ')+'" fill="none" stroke="'+color+'" stroke-width="2"'+(k%2?' stroke-dasharray="6 4"':'')+'/>';if(history.length===1)svg+='<circle cx="58" cy="'+(216-history[0][key]/hi*194)+'" r="3" fill="'+color+'"/>';});$('qPlot').innerHTML=svg+'</svg>';}
function render(){const c=state.config,m=C.metrics(state),b=C.storage(state),g=C.gradients(state),gf=C.gradients(state,C.TRAIN,'full');$('qResults').hidden=false;
$('qStatus').textContent='当前设置：r='+c.rank+'，α='+f(c.alpha)+'，α/r='+f(c.alpha/c.rank)+'，η='+f(c.rate)+'，β='+f(c.beta)+'，块长='+c.block+'，'+(c.init==='zero'?'全零初始化反例（A = B = 0）':'非零 A、零初始化 B')+'。已更新 '+state.step+' / 200 步。';
$('qIdentity').textContent=JSON.stringify(state.base.identity);$('qMetrics').innerHTML=table(['分支','训练损失 L（每样本半平方和）','留出集损失 L','可训练参数'],[['NF4 冻结底座',f(C.evaluate(state,C.TRAIN,'frozen-quant').loss),f(C.evaluate(state,C.VALID,'frozen-quant').loss),'0'],['NF4 底座 + LoRA',f(m.quantTrain),f(m.quantValid),'A、B 共 '+6*c.rank+' 个'],['全精度冻结底座',f(C.evaluate(state,C.TRAIN,'frozen-full').loss),f(C.evaluate(state,C.VALID,'frozen-full').loss),'0'],['全精度底座 + LoRA',f(m.fullTrain),f(m.fullValid),'同起点 A、B 共 '+6*c.rank+' 个']]);
$('qCodes').innerHTML=table(['展平序号','所属块','原始权重','块内最大绝对值 s','归一化值','NF4 码索引','反量化权重 Ŵ'],state.base.q.cells.map(v=>[v.index,v.group,f(v.original),f(v.scale),String(v.normalized),v.code,f(v.decoded)]));
$('qBytes').innerHTML=table(['存储项','紧凑字节数（B）','说明'],[['NF4 量化码数据',b.payload,'8 个 4-bit 索引，低半字节先存'],['块尺度元数据',b.scales,'每块 1 个小端序 Float64（8 B）'],['量化底座合计',b.base,'不含外部约定的形状与码本'],['全精度底座权重',b.fullBase,'8 个 64 位浮点数（binary64）'],['FP32 权重参考',b.fp32Reference,'8 × 4 B，仅作对比参考'],['单分支适配器 A、B',b.adapter,'6r 个 64 位浮点数'],['单分支梯度缓存',b.gradients,'6r 个 64 位浮点数'],['单分支动量状态',b.optimizer,'vA、vB 共 6r 个 64 位浮点数'],['临时反量化矩阵',b.dequantized,'前向计算时还原出的 8 个浮点数'],['共享固定码本',b.codebookShared,'16 × 8 B，各层共用同一张表']]);
$('qGradients').innerHTML=table(['参数与梯度','NF4 分支范数','全精度分支范数'],[['∂L/∂A',f(C.norm(g.gA)),f(C.norm(gf.gA))],['∂L/∂B',f(C.norm(g.gB)),f(C.norm(gf.gB))],['A',f(C.norm(state.quant.A)),f(C.norm(state.full.A))],['B',f(C.norm(state.quant.B)),f(C.norm(state.full.B))]]);
$('qMatrices').textContent='NF4 分支：A = '+mat(state.quant.A)+'；B = '+mat(state.quant.B)+'；ΔW = '+mat(C.delta(state))+'。全精度分支：A = '+mat(state.full.A)+'；B = '+mat(state.full.B)+'。';
$('qSamples').innerHTML=table(['集合','输入 x','目标标签 t','NF4 + LoRA 输出 y','全精度 + LoRA 输出 y'],[...C.TRAIN,...C.VALID].map((d,i)=>[i<4?'训练集（计算梯度）':'留出集（仅前向评估）',JSON.stringify(d.x),JSON.stringify(d.y),C.predict(state,d.x).y.map(f).join(', '),C.predict(state,d.x,'full').y.map(f).join(', ')]));
$('qHistory').innerHTML=table(['更新步数','NF4 训练损失','NF4 留出损失','全精度训练损失','全精度留出损失'],history.map(h=>[h.step,...['quantTrain','quantValid','fullTrain','fullValid'].map(k=>f(h[k]))]));
$('qMerge').textContent='将 ΔW 与反量化底座 Ŵ 做浮点合并后，在 7 个固定样本上的最大输出差为 '+f(C.mergeError(state))+'（仅来自浮点舍入；若再重新量化为 NF4，则会引入额外误差）。';actions.forEach(id=>$(id).disabled=false);$('qStep').disabled=$('qRun').disabled=state.step===200;plot();}
function apply(){const next=C.make(read());state=next;history=[C.metrics(next)];$('qArtifact').value='';$('qReload').textContent='';$('qProbeOutput').textContent='';render();}
function defaults(){for(const [key,id] of [['rank','qRank'],['alpha','qAlpha'],['rate','qRate'],['beta','qBeta'],['block','qBlock'],['init','qInit'],['preset','qPreset']])$(id).value=String(C.DEFAULT[key]);$('qN').value='20';$('qProbe').value='[1,0.5,-1,2]';$('qPrediction').value='';apply();}
function run(n){guard();const r=C.run(state,n);state=r.state;history.push(...r.history);$('qArtifact').value='';$('qReload').textContent='';$('qProbeOutput').textContent='';render();}
controls.forEach(id=>['input','change'].forEach(ev=>$(id).addEventListener(ev,invalidate)));
$('qApply').addEventListener('click',()=>safe(apply));$('qReset').addEventListener('click',()=>safe(defaults));$('qStep').addEventListener('click',()=>safe(()=>run(1)));$('qRun').addEventListener('click',()=>safe(()=>run(C.number($('qN').value,'n'))));
$('qOutlier').addEventListener('click',()=>safe(()=>{defaults();$('qPreset').value='outlier';$('qBlock').value='8';apply();}));$('qZero').addEventListener('click',()=>safe(()=>{defaults();$('qInit').value='zero';apply();}));
$('qProbe').addEventListener('input',()=>{$('qProbeOutput').textContent='测试输入已修改，点击“比较四条路径”刷新结果。';});
$('qCompare').addEventListener('click',()=>safe(()=>{guard();const x=C.probeJSON($('qProbe').value);
 const merged=C.merged(state),decoded=C.decode(C.encode(merged.flat(),state.config.block));
 const dot=row=>row.reduce((sum,v,j)=>sum+v*x[j],0);
 const difference=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
 const combined=merged.map(dot),requantized=[dot(decoded.slice(0,4)),dot(decoded.slice(4))];
 const baseDiff=difference(C.predict(state,x,'frozen-full').y,C.predict(state,x,'frozen-quant').y);
 const mergeDiff=difference(C.predict(state,x,'quant').y,combined);$('qProbeOutput').textContent=['frozen-quant','quant','frozen-full','full'].map(mode=>mode+': '+C.predict(state,x,mode).y.map(f).join(', ')).join('；')+`。最大输出差：量化底座 ${f(baseDiff)}，浮点合并 ${f(mergeDiff)}，合并后再次量化 ${f(difference(combined,requantized))}`+'（前向测试不更新参数）。';}));
$('qExport').addEventListener('click',()=>safe(()=>{guard();$('qArtifact').value=C.serialize(state);$('qReload').textContent='已导出 NF4 分支的适配器权重（JSON）。其中不含动量状态、步数和完整底座，不能直接用来恢复训练。';}));
$('qArtifact').addEventListener('input',()=>{$('qReload').textContent='JSON 内容已修改，旧的加载校验结果已失效。';});
$('qVerify').addEventListener('click',()=>safe(()=>{guard();const t=C.restore($('qArtifact').value,state),err=Math.max(...[...C.TRAIN,...C.VALID].flatMap(d=>C.predict(state,d.x).y.map((v,i)=>Math.abs(v-C.predict(t,d.x).y[i]))));$('qReload').textContent='独立重载校验通过：与当前输出最大差 '+f(err)+'，合并输出差 '+f(C.mergeError(t))+'。当前训练状态保持不变。';}));
$('qMismatch').addEventListener('click',()=>safe(()=>{guard();const a=JSON.parse(C.serialize(state));a.base.quantFingerprint='wrong-base';try{C.restore(JSON.stringify(a),state);throw Error('底座校验失败但未被拦截');}catch(e){if(e.message==='底座校验失败但未被拦截')throw e;$('qReload').textContent='预期拒绝：'+e.message+'。当前训练状态未受影响。';}}));
safe(defaults);return {snapshot:()=>state?C.clone(state):null,history:()=>C.clone(history)};
}
return {mount};
});
