(function(root){
'use strict';
const C=typeof module==='object'&&module.exports?require('./decoder-core.js'):root.DecoderCore;
const TOLERANCE=1e-10;
function deepFreeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(deepFreeze);Object.freeze(x);}return x;}
function frozenModel(){return deepFreeze(C.createModel());}
function modelSignature(model){C.parameterCount(model);return JSON.stringify(model);}
function validId(id,model){if(!Number.isInteger(id)||id<0||id>=model.vocabSize)throw new RangeError('Token ID 必须是 0–5 的整数。');}
function cloneRows(a){return a.map(row=>row.slice());}
function validateCache(cache,model){
 const signature=modelSignature(model);
 if(!cache||cache.modelSignature!==signature)throw new Error('模型参数或配置改变：请重新 Prefill。');
 if(cache.mask!=='causal'||cache.positionMethod!=='sinusoidal-absolute')throw new Error('Mask 或位置约定改变：请重新 Prefill。');
 const n=cache.tokenIds&&cache.tokenIds.length;
 if(!Number.isInteger(n)||n<1||n>model.maxSequenceLength||!Array.isArray(cache.positions)||cache.positions.length!==n||cache.positions.some((p,i)=>p!==i))throw new Error('缓存位置元数据无效。');
 cache.tokenIds.forEach(id=>validId(id,model));
 for(const a of [cache.keys,cache.values])if(!Array.isArray(a)||a.length!==n||a.some(row=>!Array.isArray(row)||row.length!==4||row.some(x=>!Number.isFinite(x))))throw new Error('缓存 K/V 形状或数值无效。');
 return n;
}
function prefill(tokenIds,model){
 const full=C.forward(tokenIds,model),n=tokenIds.length;
 const cache={tokenIds:tokenIds.slice(),positions:tokenIds.map((_,i)=>i),keys:cloneRows(full.stages.k),values:cloneRows(full.stages.v),modelSignature:modelSignature(model),mask:'causal',positionMethod:'sinusoidal-absolute'};
 return {cache,hidden:full.hidden[n-1].slice(),logits:full.logits[n-1].slice(),probabilities:full.probabilities[n-1].slice(),trace:{kind:'prefill',projectedRows:n,writtenPairs:n,attentionPairs:n*(n+1)/2,position:n-1,readPositions:tokenIds.map((_,i)=>i)}};
}
function projectToken(tokenId,position,model){
 const embedding=model.embedding[tokenId].slice(),pe=C.positionalEncoding(position,4),input=embedding.map((x,j)=>x+pe[j]);
 const normalized=C.layerNorm([input],model.norm1,model.epsilon);
 return {tokenId,position,embedding,pe,input,q:C.matmul(normalized,model.wQ)[0],k:C.matmul(normalized,model.wK)[0],v:C.matmul(normalized,model.wV)[0]};
}
function makePlan(tokenId,cache,model,position){
 const projected=projectToken(tokenId,position,model),nextCache={...cache,tokenIds:[...cache.tokenIds,tokenId],positions:[...cache.positions,position],keys:[...cloneRows(cache.keys),projected.k.slice()],values:[...cloneRows(cache.values),projected.v.slice()]};
 return {projected,nextCache,previousLength:cache.tokenIds.length,modelSignature:cache.modelSignature};
}
function prepareDecode(tokenId,cache,model,options={}){
 const n=validateCache(cache,model);validId(tokenId,model);
 if(n>=model.maxSequenceLength)throw new RangeError('已达到 32 Token 上限：不能再写入。');
 const prefix=options.prefix===undefined?cache.tokenIds:options.prefix;
 if(!Array.isArray(prefix)||prefix.length!==n||prefix.some((id,i)=>id!==cache.tokenIds[i]))throw new Error('输入前缀改变：旧缓存失效，请重新 Prefill。');
 const position=options.position===undefined?n:options.position;
 if(position!==n)throw new Error('位置错位：新 Token 必须使用位置 '+n+'。');
 return makePlan(tokenId,cache,model,position);
}
function completeUnchecked(plan,model){
 const {projected:p,nextCache:cache}=plan,n=cache.tokenIds.length;
 const scores=cache.keys.map(key=>p.q.reduce((sum,x,i)=>sum+x*key[i],0)/2),weights=C.softmax(scores);
 const context=C.matmul([weights],cache.values)[0],attention=C.matmul([context],model.wO)[0],residual1=p.input.map((x,j)=>x+attention[j]);
 const norm2=C.layerNorm([residual1],model.norm2,model.epsilon),ffnPre=C.matmul(norm2,model.w1)[0].map((x,j)=>x+model.b1[j]),activated=ffnPre.map(x=>Math.max(0,x));
 const ffn=C.matmul([activated],model.w2)[0].map((x,j)=>x+model.b2[j]),residual2=residual1.map((x,j)=>x+ffn[j]);
 const hidden=C.layerNorm([residual2],model.finalNorm,model.epsilon)[0],logits=C.matmul([hidden],model.lmHead)[0],probabilities=C.softmax(logits);
 return {cache,hidden,logits,probabilities,trace:{kind:'decode',projectedRows:1,writtenPairs:1,attentionPairs:n,position:p.position,readPositions:cache.positions.slice(),q:p.q.slice(),k:p.k.slice(),v:p.v.slice(),scores,weights,context,attention,residual1,ffnPre,ffn,residual2}};
}
function finishDecode(plan,model){
 if(!plan||plan.modelSignature!==modelSignature(model))throw new Error('计算途中参数改变：请重新 Prefill。');
 const n=validateCache(plan.nextCache,model);
 if(plan.previousLength!==n-1||plan.projected.position!==n-1||plan.projected.tokenId!==plan.nextCache.tokenIds[n-1])throw new Error('增量步骤元数据无效。');
 return completeUnchecked(plan,model);
}
function decode(tokenId,cache,model,options){return finishDecode(prepareDecode(tokenId,cache,model,options),model);}
function maxError(a,b){if(a.length!==b.length)throw new Error('比较向量形状不同。');return Math.max(0,...a.map((x,i)=>Math.abs(x-b[i])));}
function compare(result,prefix,model){const reference=C.forward(prefix,model),last=reference.logits[reference.logits.length-1],error=maxError(result.logits,last);return {referenceLogits:last,error,equivalent:Number.isFinite(error)&&error<=TOLERANCE};}
// Intentionally bypass only one guard for a diagnostic. Never continue this faulty cache.
function diagnoseFault(fault,model){
 const original=[0,1,2],token=3,first=prefill(original,model),changed=fault==='prefix'?[0,1,4]:original.slice();
 if(!['none','position','prefix'].includes(fault))throw new Error('未知故障。');
 let guardMessage='缓存前提一致，可以继续复用。';
 if(fault!=='none'){try{prepareDecode(token,first.cache,model,{prefix:changed,position:fault==='position'?0:3});}catch(e){guardMessage=e.message;}}
 const plan=makePlan(token,first.cache,model,fault==='position'?0:3),result=completeUnchecked(plan,model),comparison=compare(result,[...changed,token],model);
 return {fault,original,changed,token,guardMessage,position:plan.projected.position,result,...comparison};
}
function estimateKV(config){
 const keys=['layers','batch','tokens','kvHeads','headDim','bytesPerElement'];
 keys.forEach(k=>{if(!Number.isSafeInteger(config[k])||config[k]<(k==='tokens'?0:1))throw new RangeError(k+' 必须是'+(k==='tokens'?'非负':'正')+'安全整数。');});
 const perToken=2n*BigInt(config.layers)*BigInt(config.batch)*BigInt(config.kvHeads)*BigInt(config.headDim)*BigInt(config.bytesPerElement),bytes=perToken*BigInt(config.tokens);
 return {bytes,bytesPerToken:perToken,elements:bytes/BigInt(config.bytesPerElement)};
}
function maxCacheTokens(byteBudget,config){if(typeof byteBudget!=='bigint'||byteBudget<0n)throw new RangeError('容量预算必须为非负 BigInt 字节数。');return byteBudget/estimateKV({...config,tokens:0}).bytesPerToken;}
function chunkMask(offset){
 return [0,1,2].map(i=>[0,1,2,3,4,5].map(j=>j<=offset+i));
}
const api={chunkMask,TOLERANCE,frozenModel,prefill,prepareDecode,finishDecode,decode,compare,maxError,diagnoseFault,estimateKV,maxCacheTokens};
root.KVCacheLab=api;if(typeof module==='object'&&module.exports)module.exports=api;
if(typeof document==='undefined')return;
const $=id=>document.getElementById(id);if(!$('cacheLab'))return;
function drawChunkMask(target,label,offset){
 const headings=['旧0','旧1','旧2','新3','新4','新5'];
 const rows=chunkMask(offset).map((row,i)=>'<tr><th scope="row">i='+i+'</th>'+row.map(visible=>
  visible?'<td class="kv-cell-active">✓</td>':'<td class="kv-cell-mask">×</td>').join('')+'</tr>');
 $(target).innerHTML='<div tabindex="0" class="table-scroll"><table class="matrix-table"><caption>'+label+
  ' · j ≤ '+offset+' + i</caption><thead><tr><th>查询</th>'+headings.map(h=>'<th>'+h+'</th>').join('')+
  '</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
}
function moveBoundary(){
 const offset=Number($('cacheOffset').value);
 $('cacheOffsetValue').textContent=offset;
 drawChunkMask('cacheOffsetTry','试一试',offset);
 $('cacheOffsetResult').textContent='三行分别可读 '+chunkMask(offset).map(row=>row.filter(Boolean).length).join('、')+
  ' 列。'+(offset===3?'正确，包含全部历史、此前新位和自己。':'每行还少了 '+(3-offset)+' 列。');
}
drawChunkMask('cacheOffsetAnswer','正确偏移',3);
$('cacheOffset').addEventListener('input',moveBoundary);
$('cacheOffsetReset').addEventListener('click',()=>{$('cacheOffset').value='0';moveBoundary();});
moveBoundary();
const model=frozenModel(),esc=(root.Lesson&&root.Lesson.escape)||(s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))),fmt=x=>x.toFixed(6),word=id=>C.vocabulary[id];
let phase=0,cache=null,result=null,plan=null,pending=null,history=[],lastCompare=null,cachedRows=0,fullRows=0,cachedPairs=0,fullPairs=0,kvPlayer=null;
const KV_STAGES=['1. 准备提示词','2. Prefill 整段写入','3. 选定新 Token','4. 写入新位置 K/V','5. 复用缓存完成 Decode'];
const DEMO_TOKENS=[3,2,4,5];
function prefix(){return $('cachePrompt').value.split(',').map(Number);}
function microStepCount(){
 if(phase===0)return 0;
 if(phase===1)return 1;
 const decodesDone=Math.max(0,history.length-1);
 if(phase===2)return 1+decodesDone*3+1;
 if(phase===3)return 1+decodesDone*3+2;
 return 1+decodesDone*3;
}
function table(headers,rows){return `<div class="table-scroll"><table class="matrix-table"><thead><tr>${headers.map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>'<tr>'+row.map(x=>`<td>${esc(x)}</td>`).join('')+'</tr>').join('')}</tbody></table></div>`;}
function showResult(){
 if(!result){$('cacheLogits').innerHTML='';return;}
 $('cacheLogits').innerHTML=table(['词表项','缓存路径 logit','整段路径 logit','绝对误差','缓存路径概率'],C.vocabulary.map((w,i)=>[w,fmt(result.logits[i]),fmt(lastCompare.referenceLogits[i]),Math.abs(result.logits[i]-lastCompare.referenceLogits[i]).toExponential(2),fmt(result.probabilities[i])]));
}
function buildTriangle(ids,mode,activePhase){
 const cap=10,start=Math.max(0,ids.length-cap),slice=ids.slice(start),len=slice.length;
 const head=`<tr><th>q\\k</th>${slice.map((id,j)=>`<th>${start+j}<br>${esc(word(id).replace(/[<>]/g,''))}</th>`).join('')}</tr>`;
 const body=slice.map((id,i)=>{
  const pos=start+i,isLast=i===len-1;
  const cells=slice.map((__,j)=>{
   if(j>i)return '<td class="kv-cell-mask">·</td>';
   if(activePhase===0)return '<td class="kv-cell-idle">○</td>';
   if(activePhase===1)return `<td class="${mode==='full'?'kv-cell-recompute':'kv-cell-prefill'}${isLast?' anim-pulse':''}">✓</td>`;
   if(mode==='full'){
    if(activePhase===2)return '<td class="kv-cell-idle">旧</td>';
    return `<td class="kv-cell-recompute${isLast||j===len-1?' anim-pulse':''}">算</td>`;
   }
   if(activePhase===2)return '<td class="kv-cell-idle">跳过</td>';
   if(activePhase===3){
    if(isLast)return '<td class="kv-cell-idle">待读</td>';
    return '<td class="kv-cell-idle">跳过</td>';
   }
   if(isLast)return '<td class="kv-cell-active anim-pulse">算</td>';
   return '<td class="kv-cell-idle">跳过</td>';
  }).join('');
  return `<tr><th>${pos}</th>${cells}</tr>`;
 }).join('');
 const note=start>0?`<p class="small muted">仅展示最近 ${cap} 个位置（${start}…${ids.length-1}），上方统计仍按完整 ${ids.length} 个位置计算。</p>`:'';
 const cacheRows = mode === 'cached' && activePhase > 0 ? ['K', 'V'].map(name => {
   const cells = slice.map((_, j) => {
     const fresh = activePhase === 1 || (activePhase >= 3 && j === len - 1);
     return `<td class="${fresh ? 'kv-cell-newkv' : 'kv-cell-reused'}">${fresh ? '写入' : '保留'}<br>${name}${start+j}</td>`;
   });
   return `<tr><th>${name}</th>${cells.join('')}</tr>`;
 }).join('') : '';
 return `<div class="kv-tri-scroll" tabindex="0"><table class="kv-tri-table"><thead>${head}</thead><tbody>${cacheRows}${body}</tbody></table></div>${note}`;
}
function renderAnim(shown){
 const stages=$('cacheAnimStages'),vis=$('cacheAnimVisual');
 if(!stages||!vis)return;
 stages.innerHTML=KV_STAGES.map((label,i)=>{
  const cls=phase===i?'active':(phase>i?'done':'');
  return `<span class="anim-stage-pill ${cls}" role="listitem">${esc(label)}</span>`;
 }).join('');
 const ids=shown?shown.tokenIds:prefix(),len=ids.length,triPairs=len*(len+1)/2;
 const stepFullProj=phase===0?0:phase===2?len:len;
 const stepCachedProj=phase===0?0:phase===1?len:phase===2?0:1;
 const stepFullPairs=phase===0?0:triPairs;
 const stepCachedPairs=phase===0?0:phase===1?triPairs:phase===2?0:phase===3?0:len;
 const maxRows=Math.max(1,fullRows),maxPairs=Math.max(1,fullPairs);
 const rowSaved=Math.max(0,fullRows-cachedRows),rowPct=fullRows>0?(rowSaved/fullRows*100).toFixed(1):'0.0';
 const pairSaved=Math.max(0,fullPairs-cachedPairs),pairPct=fullPairs>0?(pairSaved/fullPairs*100).toFixed(1):'0.0';
 const fullSub=phase===0?`等待 Prefill（长度 ${len}）`:phase===1?`Prefill：投影 ${len} 行 · 三角 ${triPairs} 对`:phase===2?`已选「${esc(word(pending))}」，下一步将把 0…${len} 全部重算`:`整段重算：投影 ${stepFullProj} 行 · 完整三角 ${stepFullPairs} 对`;
 const cachedSub=phase===0?`等待 Prefill（长度 ${len}）`:phase===1?`Prefill：首次写入 ${len} 列 K/V · ${triPairs} 对`:phase===2?`已选「${esc(word(pending))}」，缓存仍为 ${len} 列（不重算）`:phase===3?`仅投影新位置 ${len-1}：+1 列 K/V（旧 0…${len-2} 复用）`:`仅算 1 行 Q/K/V · 读取 0…${len-1} 共 ${stepCachedPairs} 对`;
 vis.innerHTML=`<div class="kv-compare-grid">
  <div class="kv-path-card full"><h5><span>无 KV Cache（每步重算完整因果三角）</span><span>${esc(fullSub)}</span></h5>${buildTriangle(ids,'full',phase)}<p class="small muted">每新增 1 个词，历史位置 0…t−1 的 Q/K/V 与上层三角都要重新计算一遍。</p></div>
  <div class="kv-path-card cached"><h5><span>有 KV Cache（仅追加 1 列 K/V + 复用历史）</span><span>${esc(cachedSub)}</span></h5>${buildTriangle(ids,'cached',phase)}<p class="small muted">横轴是键的位置，纵轴是查询的位置。上方两条带存 K 和 V，灰格跳过旧点积。${phase === 4 ? `本步只算 q${len-1} 与 ${len} 个键的点积，再加权汇总 ${len} 个值。本步 ${len} 对，整段重算 ${triPairs} 对。` : ""}</p></div>
 </div>
 <div class="kv-savings-box"><h5>累计计算量对照（同一冻结 212 参数 Decoder · 已完成 ${history.length} 步）</h5>
  <div class="kv-bar-row"><span>无 Cache 投影行数</span><div class="kv-bar-track"><div class="kv-bar-fill full" style="width:${(fullRows/maxRows*100).toFixed(1)}%"></div></div><span>${fullRows} 行</span></div>
  <div class="kv-bar-row"><span>有 Cache 投影行数</span><div class="kv-bar-track"><div class="kv-bar-fill cached" style="width:${(cachedRows/maxRows*100).toFixed(1)}%"></div></div><span>${cachedRows} 行</span></div>
  <div class="kv-bar-row"><span>无 Cache 注意力配对</span><div class="kv-bar-track"><div class="kv-bar-fill full" style="width:${(fullPairs/maxPairs*100).toFixed(1)}%"></div></div><span>${fullPairs} 对</span></div>
  <div class="kv-bar-row"><span>有 Cache 注意力配对</span><div class="kv-bar-track"><div class="kv-bar-fill cached" style="width:${(cachedPairs/maxPairs*100).toFixed(1)}%"></div></div><span>${cachedPairs} 对</span></div>
  <span class="kv-save-pill">${history.length<=1?'Prefill 阶段两条路径计算量相同；进入 Decode 后差距立即拉开':`已省去 ${rowSaved} 行 Q/K/V 投影（−${rowPct}%） · 省去 ${pairSaved} 次历史注意力点积（−${pairPct}%） · 最大 logits 误差 ${lastCompare?lastCompare.error.toExponential(2):'0'}`}</span>
 </div>`;
}
function render(){
 const n=cache?cache.tokenIds.length:0,shown=phase===3?plan.nextCache:cache,visibleCount=shown?shown.tokenIds.length:0;
 $('cachePhase').textContent=['准备：先运行整个提示词','Prefill 完成：末位置已给出第一个新 Token 的分布','已选定 Token：尚未送入模型，也未写入 K/V','新位置 Q/K/V 已计算，K/V 已追加；等待读取并完成该位置','Decode 完成：得到再下一个 Token 的分布'][phase];
 const labels=['执行 Prefill','选定下一 Token','计算新 Q/K/V 并写入','读取 K/V 并完成本步','选定下一 Token'];$('cacheNext').textContent=labels[phase];
 $('cacheNext').disabled=(phase===1||phase===4)&&n>=model.maxSequenceLength;
 $('cacheToken').disabled=phase===0||phase===2||phase===3;
 $('cachePrompt').disabled=phase!==0;
 $('cacheCurrent').innerHTML=(shown?shown.tokenIds:prefix()).map((id,i)=>`<span class="token ${shown&&i===visibleCount-1?'active':''}">${esc(word(id))}<small>位置 ${i}${phase===3&&i===visibleCount-1?' · 新写入':''}</small></span>`).join('')+(phase===2?`<span class="cache-pending">待处理：${esc(word(pending))}（还不在缓存里）</span>`:'');
 $('cacheLength').textContent=visibleCount;$('cacheShape').textContent=`[1, 1, ${visibleCount}, 4] × K/V 两份`;
 $('cacheNumericBytes').textContent=String(visibleCount*2*4*8)+' bytes（仅按每数 8 字节估算理论载荷）';
 $('cacheReadWrite').textContent=phase===0?'尚未写入。':phase===2?`缓存仍有 ${n} 对 K/V。选出 Token 并不会自动计算它的 K/V。`:phase===3?`只投影新位置 ${plan.projected.position}：1 个 Q、1 个 K、1 个 V；写入后可读取 0…${visibleCount-1}（包含当前 Token）。`:`本步读取位置 ${result.trace.readPositions.join('、')}。${phase===1?'Prefill 为每个提示位置计算并写入 K/V。':'只为新位置投影 Q/K/V，旧 K/V 保留。'}`;
 $('cacheVectors').innerHTML=shown?table(['位置','Token','K（4 维）','V（4 维）'],shown.keys.map((row,i)=>[i,word(shown.tokenIds[i]),row.map(fmt).join(', '),shown.values[i].map(fmt).join(', ')])):'<p class="small">Prefill 后显示实际缓存向量。</p>';
 $('cacheResultTitle').textContent=phase===2||phase===3?'上一步已完成的分布（新 Token 的结果尚未完成）':'最近完成位置的下一 Token 分布';
 $('cacheError').textContent=lastCompare?`${lastCompare.error.toExponential(3)}；容差 ≤ ${TOLERANCE}；${lastCompare.equivalent?'一致':'不一致'}`:'等待 Prefill';showResult();
 $('cacheQuery').textContent=phase===3?`新 Q = [${plan.projected.q.map(fmt).join(', ')}]；其位置是 ${plan.projected.position}。`:result&&result.trace.q?`本步 Q = [${result.trace.q.map(fmt).join(', ')}]；Attention 权重 = [${result.trace.weights.map(fmt).join(', ')}]。`:'Prefill 同时计算提示词的所有 Q；后续仅计算新位置的 Q。';
 $('cacheHistory').innerHTML=table(['已完成步骤','前缀长度','缓存路径新投影行数','整段路径投影行数','最大 logits 误差'],history.map(h=>[h.name,h.n,h.cached,h.full,h.error.toExponential(2)]));
 $('cacheWork').textContent=`累计已完成步骤的投影行数：缓存路径 ${cachedRows} 行，整段重算路径 ${fullRows} 行（每行分别计算一份 Q/K/V，写入中的步骤完成后计入）。此处衡量的是计算量，而非实际运行耗时。`;
 $('cacheLimit').textContent=n>=32?'已到 32 个缓存位置。当前仍有下一 Token 分布，但本教学模型不接受第 33 个输入位置。请重置。':'';
 renderAnim(shown);
 if(kvPlayer)kvPlayer.sync();
}
function completeStep(out,name){result=out;cache=out.cache;lastCompare=compare(result,cache.tokenIds,model);const n=cache.tokenIds.length;cachedRows+=out.trace.projectedRows;fullRows+=n;cachedPairs+=out.trace.attentionPairs;fullPairs+=n*(n+1)/2;history.push({name,n,cached:out.trace.projectedRows,full:n,cachedPairs:out.trace.attentionPairs,fullPairs:n*(n+1)/2,error:lastCompare.error});}
function advanceStep(autoPick){
 if(phase===0){completeStep(prefill(prefix(),model),'Prefill');phase=1;}
 else if(phase===1||phase===4){
  if(cache.tokenIds.length>=model.maxSequenceLength)return false;
  if(autoPick){
   const decodeIdx=Math.max(0,history.length-1);
   const chosen=decodeIdx===0?Number($('cacheToken').value):DEMO_TOKENS[decodeIdx%DEMO_TOKENS.length];
   $('cacheToken').value=String(chosen);
  }
  pending=Number($('cacheToken').value);phase=2;
 }else if(phase===2){plan=prepareDecode(pending,cache,model,{prefix:cache.tokenIds});phase=3;}
 else{completeStep(finishDecode(plan,model),'Decode '+(history.length));phase=4;plan=null;pending=null;}
 $('cacheActionError').textContent='';render();return true;
}
function reset(){if(kvPlayer)kvPlayer.stop();phase=0;cache=null;result=null;plan=null;pending=null;history=[];lastCompare=null;cachedRows=0;fullRows=0;cachedPairs=0;fullPairs=0;$('cacheToken').value='3';$('cacheActionError').textContent='';render();}
$('cacheNext').addEventListener('click',()=>{try{advanceStep(false);}catch(e){$('cacheActionError').textContent=e.message;}});
$('cacheReset').addEventListener('click',reset);$('cachePrompt').addEventListener('change',reset);
function renderFault(){const f=diagnoseFault($('cacheFault').value,model);$('cacheFaultGuard').textContent=f.guardMessage;$('cacheFaultSummary').textContent=`旧缓存前缀 [${f.original.join(', ')}]；本次目标前缀 [${f.changed.join(', ')}]；追加 Token ID ${f.token}，使用位置 ${f.position}（正确位置应为 3）。最大 logits 绝对误差 = ${f.error.toExponential(4)}，${f.equivalent?'在容差内':'超出容差'}。`;$('cacheFaultLogits').innerHTML=table(['词表项','复用旧缓存路径','目标前缀整段重算','误差'],C.vocabulary.map((w,i)=>[w,fmt(f.result.logits[i]),fmt(f.referenceLogits[i]),Math.abs(f.result.logits[i]-f.referenceLogits[i]).toExponential(3)]));}
$('cacheFault').addEventListener('change',renderFault);
function readInteger(id){const raw=$(id).value.trim();if(!/^\d+$/.test(raw))throw new Error('请填写完整的非负整数，不接受空值、小数或指数。');return Number(raw);}
function renderCapacity(){try{const config={layers:readInteger('cacheLayers'),batch:readInteger('cacheBatch'),tokens:readInteger('cacheTokens'),kvHeads:readInteger('cacheHeads'),headDim:readInteger('cacheDim'),bytesPerElement:readInteger('cacheBytes')},budget=readInteger('cacheBudget');if(!Number.isSafeInteger(budget))throw new Error('预算超出安全整数范围。');const estimate=estimateKV(config),limit=maxCacheTokens(BigInt(budget)*1073741824n,config);$('cacheCapacity').textContent=`2 × ${config.layers} × ${config.batch} × ${config.tokens} × ${config.kvHeads} × ${config.headDim} × ${config.bytesPerElement} = ${estimate.bytes.toString()} bytes ≈ ${(Number(estimate.bytes)/1073741824).toFixed(4)} GiB。`;$('cacheCapacityLimit').textContent=`若将 ${budget} GiB 全部用于存储 KV 数值，每条序列最多容纳 ${limit.toString()} 个位置（向下取整）；每增加 1 个位置，整个 batch 增加 ${estimate.bytesPerToken.toString()} bytes。按等长、不共享的 KV 数值载荷计算，净预算无需再扣权重。`;$('cacheCapacityError').textContent='';}catch(e){$('cacheCapacity').textContent='';$('cacheCapacityLimit').textContent='';$('cacheCapacityError').textContent=e.message;}}
$('cacheEstimate').addEventListener('submit',event=>{event.preventDefault();renderCapacity();});
$('cacheCapacityReset').addEventListener('click',()=>{for(const [id,v] of Object.entries({cacheLayers:32,cacheBatch:1,cacheTokens:4096,cacheHeads:32,cacheDim:128,cacheBytes:2,cacheBudget:4}))$(id).value=String(v);renderCapacity();});
render();renderFault();renderCapacity();
if(globalThis.Lesson&&typeof globalThis.Lesson.attachPlayer==='function'&&$('cachePlayerMount')){
 const DEMO_TOTAL=1+DEMO_TOKENS.length*3;
 kvPlayer=globalThis.Lesson.attachPlayer({
  mount:$('cachePlayerMount'),
  label:'Prefill 与 KV Cache Decode 动画控制',
  total:()=>Math.max(DEMO_TOTAL,microStepCount()),
  current:()=>microStepCount(),
  intervalMs:900,
  stopOnContainer:$('cacheLab'),
  reset:()=>{phase=0;cache=null;result=null;plan=null;pending=null;history=[];lastCompare=null;cachedRows=0;fullRows=0;cachedPairs=0;fullPairs=0;$('cacheToken').value='3';$('cacheActionError').textContent='';render();},
  step:()=>{
   if(microStepCount()>=DEMO_TOTAL)return false;
   try{const ok=advanceStep(true);return ok&&microStepCount()<DEMO_TOTAL;}
   catch(e){$('cacheActionError').textContent=e.message;return false;}
  },
  describe:(idx,max)=>{
   if(idx===0)return `待播放（Prefill + ${DEMO_TOKENS.length} 步 Decode 对比）`;
   return `步骤 ${idx}/${max} · ${KV_STAGES[phase]}（已省 ${Math.max(0,fullRows-cachedRows)} 行投影）`;
  }
 });
}
})(typeof globalThis!=='undefined'?globalThis:this);
