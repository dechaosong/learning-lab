(function(root){
'use strict';
const Core=typeof module!=='undefined'&&module.exports?require('./decoder-core.js'):root.DecoderCore;
const IGNORE=-100;
function targets(sequence,mode='manual'){
 if(!Array.isArray(sequence)||sequence.some(x=>!Number.isInteger(x)||x<0||x>=Core.vocabulary.length))throw Error('Token ID 不合法');
 if(!['manual','internal','double'].includes(mode))throw Error('未知 shift 移位模式');
 // Internal path explicitly shifts raw labels exactly once; the faulty path shifts pre-shifted labels again.
 const input=mode==='manual'?sequence.slice(0,-1):mode==='double'?sequence.slice(0,-1):sequence.slice();
 const labels=mode==='manual'?sequence.slice(1):mode==='double'?sequence.slice(1):sequence.slice();
 const alignedInput=mode==='manual'?input:input.slice(0,-1);
 const alignedLabels=mode==='manual'?labels:labels.slice(1);
 return {input,labels,alignedInput,alignedLabels};
}
function logSumExp(xs){const m=Math.max(...xs);return m+Math.log(xs.reduce((s,x)=>s+Math.exp(x-m),0));}
function evaluate(sequences,model,options={}){
 if(!Array.isArray(sequences)||!sequences.length)throw Error('Batch 不能为空');
 const mode=options.mode||'manual',gradient=model.lmHead.map(row=>row.map(()=>0)),width=Math.max(...sequences.map(s=>Math.max(0,s.length-(mode==='double'?2:1))));
 const rows=[],sampleLosses=[];let sum=0,count=0;
 sequences.forEach((seq,b)=>{
  const a=targets(seq,mode);const forward=a.input.length?Core.forward(a.input,model):null;let subtotal=0,n=0;
  for(let t=0;t<width;t++){
   const padding=t>=a.alignedInput.length;const actualLabel=padding?null:a.alignedLabels[t];const ignored=padding||Boolean(options.allIgnored)||(Boolean(options.ignoreEOS)&&actualLabel===5);const label=ignored?IGNORE:actualLabel;
   const row={batch:b,position:t,input:padding?null:a.alignedInput[t],target:label,actualLabel,padding,ignored,loss:null,probability:null,hidden:null,logits:null,probabilities:null};
   if(!padding){row.hidden=forward.hidden[t];row.logits=forward.logits[t];row.probabilities=forward.probabilities[t];row.probability=row.probabilities[actualLabel];}
   if(!ignored){row.loss=logSumExp(row.logits)-row.logits[label];sum+=row.loss;subtotal+=row.loss;count++;n++;
    for(let d=0;d<gradient.length;d++)for(let v=0;v<gradient[d].length;v++)gradient[d][v]+=row.hidden[d]*(row.probabilities[v]-(v===label?1:0));
   }
   rows.push(row);
  }
  sampleLosses.push(n?subtotal/n:null);
 });
 if(count)gradient.forEach(r=>r.forEach((_,i)=>r[i]/=count));
 const validSamples=sampleLosses.filter(x=>x!==null);
 return {mode,rows,sum,count,loss:count?sum/count:null,sampleLosses,sampleMean:validSamples.length?validSamples.reduce((a,b)=>a+b,0)/validSamples.length:null,gradient,width};
}
function update(model,result,rate){
 if(!Number.isFinite(rate)||rate<=0||rate>1)throw Error('学习率应为 (0,1] 内的有限数值');
 if(!result.count)throw Error('零个有效目标：平均损失未定义，本步跳过更新');
 const next=JSON.parse(JSON.stringify(model));next.lmHead=next.lmHead.map((r,d)=>r.map((w,v)=>w-rate*result.gradient[d][v]));return next;
}
function meanNLL(probabilities){if(!probabilities.length)return null;if(probabilities.some(p=>!Number.isFinite(p)||p<=0||p>1))throw Error('概率应在 (0,1]');return probabilities.reduce((s,p)=>s-Math.log(p),0)/probabilities.length;}
// One training pair with h=[2,-1], two output words, and initially zero weights.
function twoWordStep(rate){
 const hidden=[2,-1], initialLogitGradient=[-.5,.5];
 const weights=hidden.map(value=>initialLogitGradient.map(gradient=>-rate*value*gradient));
 const logits=initialLogitGradient.map((_,column)=>hidden.reduce((sum,value,row)=>sum+value*weights[row][column],0));
 const loss=logSumExp(logits)-logits[0];
 return {weights,logits,probability:Math.exp(-loss),loss};
}
const api={IGNORE,targets,evaluate,update,meanNLL,logSumExp,twoWordStep};root.LMTraining=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),esc=root.Lesson.escape,fmt=x=>x===null?'未定义':x.toFixed(6),word=x=>x===null?'[PAD]':x===IGNORE?'−100':Core.vocabulary[x];
let scoringModel=Core.createModel(),model=scoringModel,stage=0,before=null,after=null,history=[],seqs=[[0,1,2,3,5],[0,4,5]],options={mode:'manual',ignoreEOS:false,allIgnored:false};
function renderTwoWords(){
 const rate=Number($('headStepRate').value),step=twoWordStep(rate);
 $('headStepValue').value=rate.toFixed(2);
 $('headStepWeights').textContent=`W[0,0] = 0 − ${rate.toFixed(2)} × (−1) = ${step.weights[0][0].toFixed(2)}。四个权重同步更新后，猫和狗的分数分别为 ${step.logits[0].toFixed(3)} 和 ${step.logits[1].toFixed(3)}。`;
 $('headStepProbability').value=step.probability;
 $('headStepReadout').textContent=`猫的概率 0.500000 → ${fmt(step.probability)}。本次标签是“猫”，损失 −ln p(猫) 从 0.693147 变为 ${fmt(step.loss)}。`;
}
$('headStepRate').addEventListener('input',renderTwoWords);
renderTwoWords();
function table(headers,rows){return `<table class="matrix-table"><thead><tr>${headers.map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+r.map(x=>`<td>${esc(x)}</td>`).join('')+'</tr>').join('')}</tbody></table>`;}
function renderPath(result,version){
 const pieces=['<title>当前训练批次的输入标签配对与计算通路</title><defs><marker id="training-forward-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#4c7f9f"/></marker><marker id="training-backward-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#a25c35"/></marker></defs>'];
 [0,1].forEach(batch=>{
  const left=20+batch*435,rows=result.rows.filter(r=>r.batch===batch);
  pieces.push(`<text x="${left}" y="25">样本 ${batch+1}：输入与监督分开画</text>`);
  rows.forEach((row,i)=>{
   const x=left+i*92,kind=row.ignored?'training-path-ignored':'training-path-valid';
   pieces.push(`<g class="${kind}"><rect x="${x}" y="42" width="77" height="40" rx="7"/><text x="${x+38}" y="68" text-anchor="middle">${esc(word(row.input))}</text><path class="training-path-edge" d="M${x+38} 86V111" marker-end="url(#training-forward-arrow)"/><rect x="${x}" y="117" width="77" height="40" rx="7"/><text x="${x+38}" y="143" text-anchor="middle">${esc(word(row.target))}</text></g>`);
   pieces.push(`<text class="training-path-small" x="${x+38}" y="179" text-anchor="middle">${row.padding?'padding':row.ignored?'不计损失':'有效目标'}</text>`);
  });
 });
 const boxes=[{x:20,w:170,title:'冻结 Decoder',sub:'188 参数',at:1},{x:235,w:100,title:'隐藏状态',sub:'h ∈ R⁴',at:1},{x:380,w:160,title:'可训练 LM head',sub:'4 × 6 = 24 参数',at:1},{x:585,w:100,title:'logits',sub:'6 个分数',at:1},{x:730,w:100,title:'CE mean',sub:stage>=2?fmt(result.loss):'待计算',at:2}];
 pieces.push(`<text x="20" y="222">第 ${version} 次更新后的参数 · 前向损失与反向梯度均使用 W${version}，W[0,0] = ${fmt(scoringModel.lmHead[0][0])}</text>`);
 boxes.forEach((box,i)=>{
  pieces.push(`<g class="${stage>=box.at?'training-path-active':'training-path-wait'}${i===2&&stage===4?' training-path-updated':''}"><rect x="${box.x}" y="245" width="${box.w}" height="73" rx="8"/><text x="${box.x+box.w/2}" y="274" text-anchor="middle">${box.title}</text><text class="training-path-small" x="${box.x+box.w/2}" y="300" text-anchor="middle">${box.sub}</text></g>`);
  if(i<boxes.length-1)pieces.push(`<path class="training-path-edge" d="M${box.x+box.w+4} 281H${boxes[i+1].x-6}" marker-end="url(#training-forward-arrow)"/>`);
 });
 if(stage>=3&&result.count)pieces.push('<path class="training-path-backward" d="M780 322V361H460V322" marker-end="url(#training-backward-arrow)"/><text x="610" y="385" text-anchor="middle">反向：∇W = Σ h(p − one_hot(y))ᵀ / N</text>');
 else pieces.push(`<text x="20" y="365">${result.count?'点击“下一步”推进，橙色回路将在反向步骤出现。':'有效目标 N = 0，平均损失未定义，更新路径关闭。'}</text>`);
 const tracked=result.rows.find(r=>!r.ignored);
 pieces.push('<text x="20" y="427">第一项有效预测：概率条共享 0–1 刻度</text>');
 if(stage>=1&&tracked){
  tracked.probabilities.forEach((probability,i)=>{
   const x=45+i*129,height=105*probability,target=i===tracked.target;
   pieces.push(`<rect class="training-prob-track" x="${x}" y="455" width="62" height="105" rx="3"/><rect class="${target?'training-prob-target':'training-prob-other'}" x="${x}" y="${560-height}" width="62" height="${height}"/><text x="${x+31}" y="582" text-anchor="middle">${esc(word(i))}${target?' ★':''}</text><text class="training-path-small" x="${x+31}" y="605" text-anchor="middle">${fmt(probability)}</text>`);
  });
 }else pieces.push(`<text x="20" y="491">${tracked?'等待前向；这里不提前展示计算结果。':'没有有效监督位置可追踪。'}</text>`);
 pieces.push(`<text class="training-path-small" x="20" y="645">${stage===4?'本图保留更新前的统计；下方“修改参数后，重新前向”展示了更新后的新损失。':'星号标记当前位置的监督标签；本页仅更新 24 个输出头参数。'}</text>`);
 $('trainingPath').innerHTML=pieces.join('');
}
let selectedD=0,selectedV=0;
function renderHead(result,version){
 const view=$('trainingView');
 $('trainingNew').disabled=stage!==4;
 if(stage!==4&&view.value==='new')view.value='gradient';
 const matrix=view.value==='old'?scoringModel.lmHead:view.value==='new'?model.lmHead:result.gradient;
 const label=view.value==='old'?'更新前权重':view.value==='new'?'更新后权重':result.count?'平均梯度':'零占位，梯度未定义';
 $('trainingGradient').innerHTML=`<strong>W${version}${stage===4?' → W'+(version+1):''} · ${label}</strong>
 <table class="matrix-table"><thead><tr><th>d / v</th>${Core.vocabulary.map((w,v)=>`<th scope="col">${v} · ${esc(w)}</th>`).join('')}</tr></thead>
 <tbody>${matrix.map((row,d)=>`<tr><th scope="row">${d}</th>${row.map((x,v)=>`<td><button type="button" class="btn" data-d="${d}" data-v="${v}" aria-pressed="${selectedD===d&&selectedV===v}" aria-label="W[${d},${v}] ${label} ${fmt(x)}">${fmt(x)}</button></td>`).join('')}</tr>`).join('')}</tbody></table>`;
 const w=scoringModel.lmHead[selectedD][selectedV],next=model.lmHead[selectedD][selectedV];
 $('trainingCell').textContent=`W[${selectedD},${selectedV}] · ${word(selectedV)}，原值 ${fmt(w)}`+
  (result.count?`，梯度 ${fmt(result.gradient[selectedD][selectedV])}`:'，无有效目标，不更新')+
  (stage===4?`，本步 η = ${history.at(-1).rate}，新值 ${fmt(next)}，变化 ${fmt(next-w)}。`:'。');
}
$('trainingView').addEventListener('change',render);
$('trainingGradient').addEventListener('click',e=>{
 const cell=e.target.closest('button[data-d]');
 if(!cell)return;
 selectedD=Number(cell.dataset.d);selectedV=Number(cell.dataset.v);
 render();
 $('trainingGradient').querySelector('[aria-pressed="true"]').focus({preventScroll:true});
});
function render(){
 const result=stage===4?before:evaluate(seqs,model,options);
 const version=history.length-(stage===4?1:0);
 renderPath(result,version);
 $('trainingVocabulary').textContent=Core.vocabulary.map((x,i)=>`${i} = ${x}`).join('；');
 $('trainingSource').innerHTML=seqs.map((s,i)=>`<p>样本 ${i+1}：${s.map(x=>`<span class="token">${esc(word(x))}</span>`).join(' ')}</p>`).join('');
 const manual=evaluate(seqs,scoringModel,{...options,mode:'manual'}),internal=evaluate(seqs,scoringModel,{...options,mode:'internal'}),double=evaluate(seqs,scoringModel,{...options,mode:'double'});
 $('shiftCompare').innerHTML=`<p>用同一份 W${version} 评分，逐项检查手动与内部移位。两种方式的有效目标数与每项损失应相同。</p>`+table(['路径','有效目标数','Token mean loss','样本 1 的第一个预测对'],[['手动 X/Y',manual.count,fmt(manual.loss),`${word(seqs[0][0])} → ${word(seqs[0][1])}`],['内部 shift',internal.count,fmt(internal.loss),`${word(seqs[0][0])} → ${word(seqs[0][1])}`],['重复 shift（故障）',double.count,fmt(double.loss),`${word(seqs[0][0])} → ${word(seqs[0][2])}`]]);
 const raw=targets(seqs[0],options.mode);$('trainingContract').textContent=`样本 1 的 input_ids = [${raw.input.join(', ')}]；屏蔽前 labels = [${raw.labels.join(', ')}]。最终配对标签 = [${result.rows.filter(r=>r.batch===0).map(r=>r.target).join(', ')}]。以下切片按单样本表示。${options.mode==='manual'?'本页直接逐行比较 logits 与 labels，不再移动。':options.mode==='internal'?'损失内部比较 logits[:-1] 与 labels[1:]。':'错误：外部已切 X/Y，内部又比较 logits[:-1] 与 labels[1:]。'}`;
 $('trainingGrid').innerHTML=table(['样本','位置','输入','配对后的 label','状态','目标概率','−ln p'],result.rows.map(r=>[r.batch+1,r.position,word(r.input),word(r.target),r.padding?'右侧 padding':r.ignored?'忽略监督':'有效',stage>=1&&!r.ignored?fmt(r.probability):'—',stage>=2&&!r.ignored?fmt(r.loss):'—']));
 $('trainingStage').textContent=`第 ${stage} / 4 步 · ${['准备输入 X 与 labels','前向计算：得到 logits 和概率','按有效 Token 汇总损失','反向传播：计算输出头梯度','已执行一次 SGD 更新'][stage]}。累计已更新 ${history.length} 次。`;
 document.querySelectorAll('[data-training-stage]').forEach(el=>el.hidden=stage<Number(el.dataset.trainingStage));
 $('trainingLoss').textContent=`W${version} · sum = ${fmt(result.sum)}；有效 Token 数 = ${result.count}；Token mean = ${fmt(result.loss)}；先逐样本平均再平均 = ${fmt(result.sampleMean)}。`;
 renderHead(result,version);
 const tracked=result.rows.find(r=>!r.ignored);$('trainingForward').innerHTML=tracked?table(['词表项','logit','概率','是否目标'],Core.vocabulary.map((w,v)=>[w,fmt(tracked.logits[v]),fmt(tracked.probabilities[v]),v===tracked.target?'是':'否'])):'<p>无有效预测位置。</p>';$('trainingTrace').textContent=tracked?`第一项：h = [${tracked.hidden.map(fmt).join(', ')}]；y = ${word(tracked.target)}；dL/dz = (p − one_hot(y)) / ${result.count}。每个 h 坐标与 6 个 logit 梯度外积成 4×6，再把全部有效位置相加。`:'没有有效位置，梯度数组为零占位，mean loss 未定义，禁止更新。';
 if(stage===4){const firstBefore=before.rows.find(r=>!r.ignored),firstAfter=after.rows.find(r=>!r.ignored);const old=scoringModel.lmHead.flat(),changed=model.lmHead.flat().filter((w,i)=>w!==old[i]).length;$('trainingUpdate').textContent=`W${version} 求梯度时 loss ${fmt(before.loss)} → W${version+1} 更新后复测 ${fmt(after.loss)}（变化 ${fmt(after.loss-before.loss)}）。同一第一项目标「${word(firstBefore.target)}」概率 ${fmt(firstBefore.probability)} → ${fmt(firstAfter.probability)}。上方单格只用于观察。整张输出头的 24 项同时执行 SGD，实际数值改变 ${changed} 项，底座 188 项冻结。`;}else $('trainingUpdate').textContent='等待真实更新。';
 $('trainingHistory').innerHTML=table(['更新次数','学习率','更新前 loss','更新后 loss'],history.map((h,i)=>[i+1,h.rate,fmt(h.pre),fmt(h.post)]));
 $('trainingNext').textContent=stage===4?'开始下一轮':stage===3?'执行一次参数更新':'下一步';
 $('trainingNext').disabled=stage===3&&!result.count;
 $('trainingEmpty').textContent=result.count?'': '当前没有有效目标：sum = 0，但 mean = 0/0 未定义。本页显示“未定义”，并跳过优化器更新。';
}
function resetModel(){selectedD=selectedV=0;$('trainingView').value='gradient';scoringModel=model=Core.createModel();stage=0;history=[];before=null;after=null;$('trainingError').textContent='';render();}
$('trainingNext').addEventListener('click',()=>{try{if(stage===4){scoringModel=model;stage=0;$('trainingView').value='gradient';}else if(stage===3){const raw=$('trainingRate').value.trim(),rate=raw===''?NaN:Number(raw);before=evaluate(seqs,model,options);model=update(model,before,rate);after=evaluate(seqs,model,options);history.push({rate,pre:before.loss,post:after.loss});stage=4;}else stage++;$('trainingError').textContent='';render();}catch(e){$('trainingError').textContent=e.message;}});
$('trainingMode').addEventListener('change',e=>{options.mode=e.target.value;resetModel();});
$('trainingBatch').addEventListener('change',e=>{seqs=e.target.value==='equal'?[[0,1,2,3,5],[0,1,2,4,5]]:[[0,1,2,3,5],[0,4,5]];resetModel();});
$('trainingIgnoreEOS').addEventListener('change',e=>{options.ignoreEOS=e.target.checked;resetModel();});$('trainingIgnoreAll').addEventListener('change',e=>{options.allIgnored=e.target.checked;resetModel();});
$('trainingReset').addEventListener('click',()=>{seqs=[[0,1,2,3,5],[0,4,5]];options={mode:'manual',ignoreEOS:false,allIgnored:false};$('trainingMode').value='manual';$('trainingBatch').value='variable';$('trainingRate').value='0.2';$('trainingIgnoreEOS').checked=false;$('trainingIgnoreAll').checked=false;resetModel();});render();
})(typeof globalThis!=='undefined'?globalThis:window);
