(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./qlora-core.js'):root.QLoRACore);if(typeof module==='object'&&module.exports)module.exports=api;root.QLoRALab=api;if(typeof document!=='undefined'&&document.getElementById('qloraLab'))api.mount(document,root.Lesson);})(typeof globalThis!=='undefined'?globalThis:this,function(C){
'use strict';
function mount(doc,Lesson){const $=id=>doc.getElementById(id),esc=Lesson.escape,f=C.fmt;let state=null,history=[];
const controls=['qRank','qAlpha','qRate','qBeta','qBlock','qInit','qPreset'],actions=['qStep','qRun','qExport','qVerify','qMismatch','qCompare'];
const table=(heads,rows)=>'<table class="matrix-table"><thead><tr>'+heads.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
const mat=m=>JSON.stringify(m.map(r=>r.map(f)));
function guard(){if(!state)throw Error('配置已编辑，请先应用新起点');}
function safe(fn){try{fn();$('qError').hidden=true;}catch(e){$('qError').textContent=e.message;$('qError').hidden=false;}}
function invalidate(){state=null;history=[];$('qResults').hidden=true;$('qStatus').textContent='配置已编辑，旧训练与对照结果已失效。应用后从第0步开始。';$('qArtifact').value='';$('qReload').textContent='';$('qProbeOutput').textContent='';actions.forEach(id=>$(id).disabled=true);}
function read(){return {rank:C.number($('qRank').value,'rank'),alpha:C.number($('qAlpha').value,'α'),rate:C.number($('qRate').value,'η'),beta:C.number($('qBeta').value,'β'),block:C.number($('qBlock').value,'块长'),init:$('qInit').value,preset:$('qPreset').value};}
function plot(){const hi=Math.max(.01,...history.flatMap(h=>[h.quantTrain,h.quantValid,h.fullTrain,h.fullValid]))*1.08,end=Math.max(1,state.step),keys=['quantTrain','quantValid','fullTrain','fullValid'];let svg='<svg viewBox="0 0 720 260" role="img" aria-label="实际更新步数与损失：青色量化、蓝色全精度，实线训练、虚线留出"><path d="M58 18V216H702" fill="none" stroke="#91a4b9"/><text x="2" y="20">'+f(hi)+'</text><text x="37" y="218">0</text><text x="56" y="243">0步</text><text x="640" y="243">'+state.step+'步</text>';
for(const [mode,color] of [['frozen-quant','#188778'],['frozen-full','#3866d9']]){
 const y=216-C.evaluate(state,C.VALID,mode).loss/hi*194;
 svg+=`<path d="M58 ${y}H698" stroke="${color}" stroke-width="2" stroke-dasharray="2 4"/>`;
}
keys.forEach((key,k)=>{const color=k<2?'#188778':'#3866d9',pts=history.map(h=>(58+h.step/end*640)+','+(216-h[key]/hi*194));svg+='<polyline points="'+pts.join(' ')+'" fill="none" stroke="'+color+'" stroke-width="2"'+(k%2?' stroke-dasharray="6 4"':'')+'/>';if(history.length===1)svg+='<circle cx="58" cy="'+(216-history[0][key]/hi*194)+'" r="3" fill="'+color+'"/>';});$('qPlot').innerHTML=svg+'</svg>';}
function render(){const c=state.config,m=C.metrics(state),b=C.storage(state),g=C.gradients(state),gf=C.gradients(state,C.TRAIN,'full');$('qResults').hidden=false;
$('qStatus').textContent='已应用：r='+c.rank+'，α='+f(c.alpha)+'，α/r='+f(c.alpha/c.rank)+'，η='+f(c.rate)+'，β='+f(c.beta)+'，块长='+c.block+'，'+(c.init==='zero'?'A=B=0反例':'确定性A、B=0')+'。已更新 '+state.step+' / 200 步。';
$('qIdentity').textContent=JSON.stringify(state.base.identity);$('qMetrics').innerHTML=table(['分支','训练 L（每样本半平方和）','公开留出 L','更新范围'],[['NF4冻结',f(C.evaluate(state,C.TRAIN,'frozen-quant').loss),f(C.evaluate(state,C.VALID,'frozen-quant').loss),'0'],['NF4 + LoRA',f(m.quantTrain),f(m.quantValid),'A/B共'+6*c.rank+'项'],['全精度冻结',f(C.evaluate(state,C.TRAIN,'frozen-full').loss),f(C.evaluate(state,C.VALID,'frozen-full').loss),'0'],['全精度 + LoRA',f(m.fullTrain),f(m.fullValid),'同起点A/B共'+6*c.rank+'项']]);
$('qCodes').innerHTML=table(['展平索引','块','原权重','absmax尺度','规范化值','NF4码','解码后权重'],state.base.q.cells.map(v=>[v.index,v.group,f(v.original),f(v.scale),String(v.normalized),v.code,f(v.decoded)]));
$('qBytes').innerHTML=table(['项目','当前紧凑数值载荷 / B','范围'],[['NF4码payload',b.payload,'8×4bit，低半字节先存'],['块尺度metadata',b.scales,'每块Float64 little-endian 8 B'],['量化底座合计',b.base,'不含固定外部格式/码本'],['全精度底座',b.fullBase,'本页8个binary64权重'],['仅作参考的FP32权重',b.fp32Reference,'8×4 B；本页没有FP32运算'],['单分支adapter A/B',b.adapter,'6r个binary64'],['单分支梯度buffer',b.gradients,'6r个binary64'],['单分支动量状态',b.optimizer,'vA/vB共6r个binary64'],['反量化权重buffer',b.dequantized,'当前前向用8个Number'],['共享固定码本',b.codebookShared,'16×8 B，仅一次外部约定']]);
$('qGradients').innerHTML=table(['当前更新前量','NF4分支范数','全精度分支范数'],[['∂L/∂A',f(C.norm(g.gA)),f(C.norm(gf.gA))],['∂L/∂B',f(C.norm(g.gB)),f(C.norm(gf.gB))],['A',f(C.norm(state.quant.A)),f(C.norm(state.full.A))],['B',f(C.norm(state.quant.B)),f(C.norm(state.full.B))]]);
$('qMatrices').textContent='NF4分支 A='+mat(state.quant.A)+'；B='+mat(state.quant.B)+'；ΔW='+mat(C.delta(state))+'。全精度分支 A='+mat(state.full.A)+'；B='+mat(state.full.B)+'。';
$('qSamples').innerHTML=table(['角色','x','固定标签t','NF4+LoRA y','全精度+LoRA y'],[...C.TRAIN,...C.VALID].map((d,i)=>[i<4?'训练（参与梯度）':'公开留出（仅评估）',JSON.stringify(d.x),JSON.stringify(d.y),C.predict(state,d.x).y.map(f).join(', '),C.predict(state,d.x,'full').y.map(f).join(', ')]));
$('qHistory').innerHTML=table(['真实更新步','NF4训练','NF4留出','全精度训练','全精度留出'],history.map(h=>[h.step,...['quantTrain','quantValid','fullTrain','fullValid'].map(k=>f(h[k]))]));
$('qMerge').textContent='反量化底座 + ΔW 合并前后，固定7个输入的最大输出差 '+f(C.mergeError(state))+'。这是浮点合并；再次量化会引入新误差。';actions.forEach(id=>$(id).disabled=false);$('qStep').disabled=$('qRun').disabled=state.step===200;plot();}
function apply(){const next=C.make(read());state=next;history=[C.metrics(next)];$('qArtifact').value='';$('qReload').textContent='';$('qProbeOutput').textContent='';render();}
function defaults(){for(const [key,id] of [['rank','qRank'],['alpha','qAlpha'],['rate','qRate'],['beta','qBeta'],['block','qBlock'],['init','qInit'],['preset','qPreset']])$(id).value=String(C.DEFAULT[key]);$('qN').value='20';$('qProbe').value='[1,0.5,-1,2]';$('qPrediction').value='';apply();}
function run(n){guard();const r=C.run(state,n);state=r.state;history.push(...r.history);$('qArtifact').value='';$('qReload').textContent='';$('qProbeOutput').textContent='';render();}
controls.forEach(id=>['input','change'].forEach(ev=>$(id).addEventListener(ev,invalidate)));
$('qApply').addEventListener('click',()=>safe(apply));$('qReset').addEventListener('click',()=>safe(defaults));$('qStep').addEventListener('click',()=>safe(()=>run(1)));$('qRun').addEventListener('click',()=>safe(()=>run(C.number($('qN').value,'n'))));
$('qOutlier').addEventListener('click',()=>safe(()=>{defaults();$('qPreset').value='outlier';$('qBlock').value='8';apply();}));$('qZero').addEventListener('click',()=>safe(()=>{defaults();$('qInit').value='zero';apply();}));
$('qProbe').addEventListener('input',()=>{$('qProbeOutput').textContent='探针已编辑，重新比较后显示。';});
$('qCompare').addEventListener('click',()=>safe(()=>{guard();const x=C.probeJSON($('qProbe').value);
 const merged=C.merged(state),decoded=C.decode(C.encode(merged.flat(),state.config.block));
 const dot=row=>row.reduce((sum,v,j)=>sum+v*x[j],0);
 const difference=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
 const combined=merged.map(dot),requantized=[dot(decoded.slice(0,4)),dot(decoded.slice(4))];
 const baseDiff=difference(C.predict(state,x,'frozen-full').y,C.predict(state,x,'frozen-quant').y);
 const mergeDiff=difference(C.predict(state,x,'quant').y,combined);$('qProbeOutput').textContent=['frozen-quant','quant','frozen-full','full'].map(mode=>mode+': '+C.predict(state,x,mode).y.map(f).join(', ')).join('；')+`。最大输出差 · 量化底座 ${f(baseDiff)}，浮点合并 ${f(mergeDiff)}，合并后再次量化 ${f(difference(combined,requantized))}`+'。探针不参与梯度，不增加步数。';}));
$('qExport').addEventListener('click',()=>safe(()=>{guard();$('qArtifact').value=C.serialize(state);$('qReload').textContent='已导出NF4分支adapter文本；未包含动量、步数、数据或完整底座，不是训练checkpoint。';}));
$('qArtifact').addEventListener('input',()=>{$('qReload').textContent='文本已编辑，旧重载验证失效。';});
$('qVerify').addEventListener('click',()=>safe(()=>{guard();const t=C.restore($('qArtifact').value,state),err=Math.max(...[...C.TRAIN,...C.VALID].flatMap(d=>C.predict(state,d.x).y.map((v,i)=>Math.abs(v-C.predict(t,d.x).y[i]))));$('qReload').textContent='独立重载通过；相对当前输出最大差 '+f(err)+'，文本自身合并差 '+f(C.mergeError(t))+'。只验证，不替换训练状态。';}));
$('qMismatch').addEventListener('click',()=>safe(()=>{guard();const a=JSON.parse(C.serialize(state));a.base.quantFingerprint='wrong-base';try{C.restore(JSON.stringify(a),state);throw Error('身份故障未被拒绝');}catch(e){if(e.message==='身份故障未被拒绝')throw e;$('qReload').textContent='预期拒绝：'+e.message+'。原训练状态保持不变。';}}));
safe(defaults);return {snapshot:()=>state?C.clone(state):null,history:()=>C.clone(history)};
}
return {mount};
});
