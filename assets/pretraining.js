(function(root){
'use strict';
const P=root.PretrainingCore,C=root.DecoderCore,$=id=>document.getElementById(id);
if(!$('pretrainLab'))return;
const esc=root.Lesson.escape,fmt=x=>Number.isFinite(x)?x.toFixed(6):'—',word=id=>C.vocabulary[id];
let state=P.createSession(),phase=0,batch=null,forward=null,grad=null,last=null,trackedBefore=null,history=[],running=false,remaining=0,timer=null;
const configFields={seed:'pretrainSeed',rate:'pretrainRate',momentum:'pretrainMomentum',warmup:'pretrainWarmup',clip:'pretrainClip',batchSize:'pretrainBatchSize',fit:'pretrainFit'};
const table=(headers,rows)=>'<table class="matrix-table"><thead><tr>'+headers.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
function error(message=''){$('pretrainError').textContent=message;$('pretrainError').hidden=!message;}
function checked(action){return ()=>{try{action();error();}catch(e){error(e.message);}};}
function readConfig(){const out={};for(const [key,id] of Object.entries(configFields)){const raw=$(id).value.trim();if(!raw)throw Error('请填写完整的训练设置；空值不会自动视为 0。');out[key]=key==='fit'?raw:Number(raw);}return out;}
function showConfig(){for(const [key,id] of Object.entries(configFields))$(id).value=String(state.config[key]);}
function measurements(){return {step:state.step,fit:P.evaluate(state.model,state.config.fit==='one'?[P.TRAIN[0]]:P.TRAIN).loss,train:P.evaluate(state.model,P.TRAIN).loss,valid:P.evaluate(state.model,P.VALID).loss};}
function invalidateGeneration(){$('pretrainGeneration').textContent='当前参数：第 '+state.step+' 步。点击续写，查看这些参数实际给出的词。';$('pretrainGenerationRows').innerHTML='';}
let savedStep=null;
function adopt(next){savedStep=null;state=next;phase=0;batch=null;forward=null;grad=null;last=null;trackedBefore=null;history=[measurements()];showConfig();invalidateGeneration();render();}
function plot(){
 const W=520,H=240,left=50,right=15,top=20,bottom=42,x0=history[0].step,x1=Math.max(x0+1,history[history.length-1].step),maxY=Math.max(1,...history.flatMap(h=>[h.fit,h.valid]))*1.12;
 const x=n=>left+(n-x0)/(x1-x0)*(W-left-right),y=v=>H-bottom-v/maxY*(H-top-bottom),path=key=>history.map((h,i)=>(i?'L':'M')+x(h.step).toFixed(2)+' '+y(h[key]).toFixed(2)).join(' ');
 let svg='<svg viewBox="0 0 520 240" role="img" aria-label="训练范围与独立验证的平均NLL曲线">';
 for(let i=0;i<=4;i++){const value=maxY*i/4;svg+='<line x1="'+left+'" x2="'+(W-right)+'" y1="'+y(value)+'" y2="'+y(value)+'" stroke="#e0e6ef"/><text x="4" y="'+(y(value)+4)+'" fill="#65788c">'+value.toFixed(2)+'</text>';}
 svg+='<path d="'+path('fit')+'" fill="none" stroke="#3866d9" stroke-width="2.5"/><path d="'+path('valid')+'" fill="none" stroke="#188778" stroke-width="2.5"/>';
 if(savedStep!==null)svg+=`<path d="M${x(savedStep)} 20V198" stroke="#bd7950" stroke-dasharray="4 3"/><text x="${Math.min(406,x(savedStep))}" y="34">保存于 ${savedStep}</text>`;
 history.forEach(h=>{for(const [key,color] of [['fit','#3866d9'],['valid','#188778']])svg+='<circle cx="'+x(h.step)+'" cy="'+y(h[key])+'" r="2.5" fill="'+color+'"/>';});
 svg+='<text x="'+left+'" y="222" fill="#65788c">step '+x0+'</text><text x="420" y="222" fill="#65788c">step '+history[history.length-1].step+'</text><text x="260" y="16" fill="#3866d9">训练范围</text><text x="370" y="16" fill="#188778">验证</text></svg>';
 $('pretrainPlot').innerHTML=svg;
}
function render(){
 const partial=phase>0&&phase<4,evalOnly=$('pretrainMode').value==='eval',m=measurements();
 $('pretrainActive').textContent='当前生效配方：seed='+state.config.seed+'，ηmax='+state.config.rate+'，μ='+state.config.momentum+'，warmup='+state.config.warmup+'，clip='+state.config.clip+'，batch='+state.config.batchSize+'，范围='+(state.config.fit==='one'?'第一篇':'全部四篇')+'。';
 $('pretrainStage').textContent='已完成 '+state.step+' 次更新 · '+(evalOnly?'评估模式，不创建反向图、不更新参数':(running?'连续运行中，尚余 '+remaining+' 步 · ':'')+['等待取 batch','已取 batch；新计算图的梯度从 0 开始','已完成前向传播；尚未反向或更新','已完成反向传播；等待裁剪和参数更新','本次更新与验证已完成'][phase]);
 $('pretrainNext').textContent=['取出一个 batch','前向并计算损失','反向计算全部梯度','裁剪并更新参数','开始下一次更新'][phase];
 $('pretrainNext').disabled=running||evalOnly||state.step>=120;
 $('pretrainRun').disabled=running||evalOnly||partial||state.step>=120;
 $('pretrainPause').disabled=!running;
 $('pretrainApply').disabled=running||partial;$('pretrainDefault').disabled=running;
 $('pretrainEvaluate').disabled=running;
 $('pretrainMode').disabled=running||partial;
 Object.values(configFields).forEach(id=>$(id).disabled=running||partial);
 for(const id of ['pretrainSave','pretrainRestore','pretrainWeights','pretrainCompare'])$(id).disabled=running||partial;
 $('pretrainBatchRows').innerHTML=batch?table(['本批文档','局部位置','输入 X','目标 Y'],batch.docs.flatMap((s,b)=>s.slice(0,-1).map((id,t)=>['T'+(batch.indices[b]+1),t,word(id),word(s[t+1])]))):'<p class="small">先预测：这一批的损失分母会是多少？</p>';
 $('pretrainForward').hidden=phase<2;$('pretrainForward').textContent=forward?'前向：NLL 之和='+fmt(forward.sum)+'；有效目标='+forward.count+'；平均='+fmt(forward.loss)+'。只计算当前 batch，尚未说明验证表现。':'';
 $('pretrainGradients').hidden=phase<3;
 if(grad){const groups={};P.paths.forEach((path,i)=>{const k=path[0],group=groups[k]||(groups[k]={count:0,nz:0,squares:0});group.count++;group.nz+=Math.abs(grad.gradient[i])>1e-12?1:0;group.squares+=grad.gradient[i]**2;});const clipping=P.clipGradient(grad.gradient,state.config.clip);$('pretrainGradients').innerHTML=table(['参数组','可训练数','|g| > 1e−12 的数目','本组梯度范数'],Object.entries(groups).map(([key,g])=>[key,g.count,g.nz,fmt(Math.sqrt(g.squares))]))+'<p class="small">本次新建计算图含 '+grad.nodeCount+' 个标量节点；全局梯度范数 = '+fmt(clipping.norm)+'，裁剪系数 = '+fmt(clipping.scale)+'。注意“可训练”不代表每一步所有参数梯度都非零——例如未出现在输入中的 EOS 词嵌入梯度可以为 0。</p>';}
 $('pretrainUpdate').hidden=phase<4;
 if(last)$('pretrainUpdate').textContent='第 '+last.step+' 步 η='+fmt(last.rate)+'；同批 loss '+fmt(last.before)+' → '+fmt(last.after)+'；W_head[0,0] '+fmt(trackedBefore)+' → '+fmt(state.model.lmHead[0][0])+'；最大参数变化 = '+fmt(last.maxDelta)+'。';
 $('pretrainMetrics').innerHTML=[['训练范围 NLL',m.fit,state.config.fit==='one'?'仅第 1 篇，共 4 个目标':'4 篇训练句，共 16 个目标'],['验证 NLL',m.valid,'2 条未参与梯度的验证句，共 8 个目标'],['已完成更新',state.step,'采样位置：epoch '+state.sampler.epoch+'，cursor '+state.sampler.cursor]].map(([name,value,note])=>'<div>'+esc(name)+'<strong>'+(name==='已完成更新'?value:fmt(value))+'</strong><small>'+esc(note)+'</small></div>').join('');
 plot();
 $('pretrainHistory').innerHTML=table(['步数','batch 文档','学习率','同批更新前','同批更新后','训练范围 NLL','验证 NLL'],history.map(h=>[h.step,h.indices?h.indices.map(i=>'T'+(i+1)).join(', '):'加载/初始化',fmt(h.rate),fmt(h.before),fmt(h.after),fmt(h.fit),fmt(h.valid)]));
 const base=P.bigramScore(P.TRAIN,P.VALID);
 $('pretrainBaseline').textContent='固定验证集：bigram 基线 NLL = '+fmt(base.loss)+'，PPL = '+fmt(base.ppl)+'；当前 Transformer NLL = '+fmt(m.valid)+'，PPL = '+fmt(Math.exp(m.valid))+'。'+(state.config.fit==='one'?'注意：当前模型仅用第 1 篇训练，而 bigram 基于全部 4 篇统计，两者训练数据不同。':'两者使用相同的 4 篇训练语料与相同的验证预测位置。');
}
function prepare(){batch=P.planBatch(state);forward=null;grad=null;last=null;trackedBefore=null;phase=1;}
function commit(){trackedBefore=state.model.lmHead[0][0];const out=P.commitStep(state,batch,grad);state=out.state;last=out.stats;history.push(last);phase=4;invalidateGeneration();}
function next(){if($('pretrainMode').value!=='train')throw Error('评估模式不更新。');if(phase===0||phase===4)prepare();else if(phase===1){forward=P.evaluate(state.model,batch.docs);phase=2;}else if(phase===2){grad=P.gradients(state.model,batch.docs);phase=3;}else commit();render();}
function runTick(){
 if(!running)return;
 try{prepare();forward=P.evaluate(state.model,batch.docs);grad=P.gradients(state.model,batch.docs);commit();remaining--;if(remaining<=0||state.step>=120)running=false;render();if(running)timer=setTimeout(runTick,60);}catch(e){running=false;render();error(e.message);}
}
function renderPacking(){
 const data=P.packing(P.TRAIN.slice(0,2),$('pretrainPacking').value);
 $('pretrainPackingSummary').textContent='输入位置 '+data.input.length+' 个；预测目标 '+data.labels.length+' 个；跨篇目标 '+data.crossTargets+' 个。'+(data.crossTargets?'直接拼接多出了 EOS → BOS 跨篇预测目标，而且后一篇能看到前一篇的上下文。':'每篇文档的目标和位置编号保持独立，注意力块之间互不可见。');
 $('pretrainPackingRows').innerHTML=table(['全局格','所属文档','局部位置','输入 X','目标 Y'],data.input.map((id,i)=>[i,'T'+(data.owner[i]+1),data.positions[i],word(id),word(data.labels[i])]));
 $('pretrainPackingMask').innerHTML='<table class="matrix-table"><thead><tr><th>Q / K</th>'+data.input.map((_,i)=>'<th>'+i+'</th>').join('')+'</tr></thead><tbody>'+data.mask.map((row,i)=>'<tr><th>'+i+'</th>'+row.map(on=>'<td class="'+(on?'pretrain-mask-on':'pretrain-mask-off')+'">'+(on?'●':'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
$('pretrainCorpus').innerHTML=table(['用途','文档','Token 序列','预测目标数'],[...P.TRAIN.map((s,i)=>['训练','T'+(i+1),s.map(word).join(' / '),s.length-1]),...P.VALID.map((s,i)=>['验证','V'+(i+1),s.map(word).join(' / '),s.length-1])]);
$('pretrainCheckpoint').value=P.serialize(root.TinyPretrained);
$('pretrainCheckpointStatus').textContent='文本框预置：按默认配置实际训练 60 步的完整快照；上方工作台目前仍为第 0 步随机初始化状态。';
$('pretrainNext').addEventListener('click',checked(next));
$('pretrainRun').addEventListener('click',checked(()=>{if($('pretrainMode').value!=='train')throw Error('评估模式不更新。');running=true;remaining=Math.min(20,120-state.step);runTick();}));
$('pretrainPause').addEventListener('click',()=>{running=false;clearTimeout(timer);render();});
$('pretrainApply').addEventListener('click',checked(()=>adopt(P.createSession(readConfig()))));
$('pretrainDefault').addEventListener('click',checked(()=>{$('pretrainMode').value='train';$('pretrainPacking').value='isolated';$('pretrainCheckpoint').value=P.serialize(root.TinyPretrained);$('pretrainCheckpointStatus').textContent='已恢复默认：工作台回到随机初始化，文本框保持 60 步预置快照。';$('pretrainRestoreComparison').hidden=true;adopt(P.createSession());renderPacking();}));
$('pretrainMode').addEventListener('change',checked(render));
$('pretrainEvaluate').addEventListener('click',checked(()=>{render();const m=measurements();$('pretrainStage').textContent='仅评估：第 '+state.step+' 步权重未变化；训练范围 NLL='+fmt(m.fit)+'，验证 NLL='+fmt(m.valid)+'。未创建反向图，也未推进采样器。';}));
$('pretrainPacking').addEventListener('change',renderPacking);
$('pretrainSave').addEventListener('click',checked(()=>{$('pretrainCheckpoint').value=P.serialize(state);savedStep=state.step;plot();$('pretrainCheckpointStatus').textContent='已把第 '+state.step+' 步的完整状态写入文本框；可展开并复制保存。'+(state.step===120?'已到上限，可恢复和评估，比较下一步需要更早的快照。':'');$('pretrainRestoreComparison').hidden=true;}));
for(const [id,weightsOnly] of [['pretrainRestore',false],['pretrainWeights',true]])$(id).addEventListener('click',checked(()=>{const nextState=P.restore($('pretrainCheckpoint').value,weightsOnly);adopt(nextState);$('pretrainCheckpointStatus').textContent=weightsOnly?'权重已加载，动量、步数与采样器已重置：这是新的训练起点。':'完整恢复至第 '+state.step+' 步；下一批与学习率状态一同恢复。';$('pretrainRestoreComparison').hidden=true;}));
$('pretrainCompare').addEventListener('click',checked(()=>{const saved=P.restore($('pretrainCheckpoint').value);
 if(saved.step>=120){
  $('pretrainRestoreComparison').hidden=false;
  $('pretrainRestoreComparison').textContent='文本框第 120 步，工作台第 '+state.step+' 步。该快照可恢复和评估。要验证下一次更新，请用第 119 步或更早的快照，例如预置第 60 步。';
  return;
 }
 const r=P.compareRestore(saved);$('pretrainRestoreComparison').hidden=false;$('pretrainRestoreComparison').textContent='比较时工作台第 '+state.step+' 步。以文本框第 '+saved.step+' 步为起点，继续、完整恢复、仅清动量三路共用下一批='+r.indices.map(i=>'T'+(i+1)).join(',')+'，η='+fmt(r.rate)+'。完整恢复 vs 未中断的最大参数误差='+r.restoredError.toExponential(3)+'；仅清空动量 vs 未中断='+r.resetMomentumError.toExponential(3)+'。同批更新后 loss：继续='+fmt(r.continuedLoss)+'，清空动量='+fmt(r.resetLoss)+'。比较只在副本上执行，当前工作台不变。';}));
$('pretrainGenerate').addEventListener('click',checked(()=>{const prompt=$('pretrainPrompt').value.split(',').map(Number),result=P.generate(state.model,prompt,6);$('pretrainGeneration').textContent='第 '+state.step+' 步参数，贪心轨迹：'+result.ids.map(word).join(' → ')+'；停止原因：'+result.stop+'。';$('pretrainGenerationRows').innerHTML=table(['新增步','选中的 Token','选中时模型概率'],result.steps.map((s,i)=>[i+1,word(s.id),fmt(s.probability)]));}));
$('pretrainPrompt').addEventListener('change',invalidateGeneration);
$('pretrainCheckpoint').addEventListener('input',()=>{$('pretrainRestoreComparison').hidden=true;$('pretrainCheckpointStatus').textContent='快照文本已编辑，尚未验证；加载或比较时会核对版本与状态。';});
adopt(state);renderPacking();
})(typeof globalThis!=='undefined'?globalThis:window);

