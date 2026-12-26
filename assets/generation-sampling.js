(function(root){
'use strict';
const vocabulary=['猫','狗','睡','跑','。','EOS'],EOS=5;
const rows={start:[.4,.3,.15,.1,.04,.01],0:[.02,.02,.6,.25,.08,.03],1:[.02,.03,.2,.6,.1,.05],2:[.02,.01,.15,.02,.7,.1],3:[.01,.02,.02,.2,.65,.1],4:[.03,.02,.01,.01,.03,.9],loop:[.05,.05,.8,.05,.04,.01]};
function normalize(values){
 if(!Array.isArray(values)||!values.length||values.some(x=>!Number.isFinite(x)||x<0))throw Error('概率权重必须为非负有限数值');
 const sum=values.reduce((s,x)=>s+x,0);if(!Number.isFinite(sum)||sum<=0)throw Error('至少需要一个正权重');
 return values.map(x=>x/sum);
}
function softmax(logits,temperature=1){
 if(!Array.isArray(logits)||!logits.length||logits.some(x=>typeof x!=='number'||Number.isNaN(x)||x===Infinity)||!logits.some(Number.isFinite))throw Error('Logits 需要至少一个有限值，且不能包含 NaN 或正无穷');
 if(!Number.isFinite(temperature)||temperature<=0)throw Error('Softmax 温度必须大于 0；T=0 使用 greedy 分支');
 const max=Math.max(...logits);return normalize(logits.map(x=>Math.exp((x-max)/temperature)));
}
function policy(logits,options={}){
 const mode=options.mode??'sample',temperature=options.temperature??1,topK=options.topK??0,topP=options.topP??1;
 if(!['sample','greedy'].includes(mode)||!Number.isFinite(temperature)||temperature<0||!Number.isInteger(topK)||topK<0||!Number.isFinite(topP)||topP<=0||topP>1)throw Error('策略参数无效：T≥0，k 为非负整数，0<p≤1');
 const base=softmax(logits),order=logits.map((_,i)=>i).sort((a,b)=>logits[b]-logits[a]||a-b),greedy=mode==='greedy'||temperature===0;
 if(greedy){const final=logits.map((_,i)=>i===order[0]?1:0);return {base,tempered:final.slice(),afterK:final.slice(),final,keptK:[order[0]],keptP:[order[0]],kMass:1,pMass:1,greedy:true,chosen:order[0]};}
 const tempered=softmax(logits,temperature),rank=order.filter(i=>tempered[i]>0),keptK=topK?rank.slice(0,topK):rank;
 const kMass=keptK.reduce((s,i)=>s+tempered[i],0),afterK=normalize(tempered.map((p,i)=>keptK.includes(i)?p:0));
 const keptP=[];let pMass=0;
 for(const i of keptK){keptP.push(i);pMass+=afterK[i];if(topP<1&&pMass+1e-12>=topP)break;}
 const final=normalize(afterK.map((p,i)=>keptP.includes(i)?p:0));
 return {base,tempered,afterK,final,keptK,keptP,kMass,pMass,greedy:false,chosen:null};
}
function sample(probabilities,u){
 if(!Number.isFinite(u)||u<0||u>=1)throw Error('抽样值 u 必须满足 0≤u<1');
 if(!Array.isArray(probabilities)||!probabilities.length||probabilities.some(p=>!Number.isFinite(p)||p<0)||Math.abs(probabilities.reduce((s,p)=>s+p,0)-1)>1e-10)throw Error('抽样分布必须非负且归一化');
 let cumulative=0,last=-1;
 for(let i=0;i<probabilities.length;i++){if(probabilities[i]===0)continue;last=i;cumulative+=probabilities[i];if(u<cumulative)return i;}
 return last; // Floating-point rounding near 1 stays on the last positive interval.
}
function seededRandom(seed){
 if(!Number.isInteger(seed)||seed<0||seed>4294967295)throw Error('种子必须是 0 至 4294967295 的整数');
 let state=seed>>>0;return ()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296;};
}
function conditional(tokens=[],scenario='normal'){
 if(!Array.isArray(tokens)||tokens.some(x=>!Number.isInteger(x)||x<0||x>=vocabulary.length)||tokens.includes(EOS))throw Error('前缀 Token 无效，EOS 后不再预测');
 if(!['normal','loop'].includes(scenario))throw Error('未知教学场景');
 const probabilities=(scenario==='loop'?rows.loop:rows[tokens.length?tokens[tokens.length-1]:'start']).slice();
 return {probabilities,logits:probabilities.map(Math.log)};
}
function validateRun(options){
 seededRandom(options.seed);if(!Number.isInteger(options.maxNewTokens)||options.maxNewTokens<1||options.maxNewTokens>12)throw Error('max_new_tokens 必须是 1 至 12 的整数');
 const c=conditional([],options.scenario);policy(c.logits,options);
}
function generate(options){
 validateRun(options);const next=seededRandom(options.seed),tokens=[],trace=[];let reason='max_new_tokens';
 for(let n=0;n<options.maxNewTokens;n++){
  const dist=policy(conditional(tokens,options.scenario).logits,options),u=dist.greedy?null:next(),id=dist.greedy?dist.chosen:sample(dist.final,u);
  trace.push({prefix:tokens.slice(),id,u,baseProbability:dist.base[id],samplingProbability:dist.final[id]});tokens.push(id);
  if(id===EOS){reason='EOS';break;}
 }
 return {tokens,trace,reason,modelLogProbability:trace.reduce((s,r)=>s+Math.log(r.baseProbability),0),samplingLogProbability:trace.reduce((s,r)=>s+Math.log(r.samplingProbability),0)};
}
function beamExample(width=2){
 if(![1,2].includes(width))throw Error('这个两层例子仅展示 beam width 1 或 2');
 const first=[{path:['A'],probability:.6},{path:['B'],probability:.4}].slice(0,width);
 const branches={A:[['X',.5],['Y',.5]],B:[['X',.9],['Y',.1]]};
 const expanded=first.flatMap(b=>branches[b.path[0]].map(([token,p])=>({path:[...b.path,token],probability:b.probability*p,logProbability:Math.log(b.probability)+Math.log(p)}))).sort((a,b)=>b.probability-a.probability||a.path.join('').localeCompare(b.path.join('')));
 return {first,expanded,survivors:expanded.slice(0,width)};
}
const api={vocabulary,EOS,normalize,softmax,policy,sample,seededRandom,conditional,generate,beamExample};root.GenerationLab=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof document==='undefined')return;const $=id=>document.getElementById(id);if(!$('genMode'))return;
const fmt=x=>Number(x.toFixed(6)).toString(),word=id=>vocabulary[id];let tokens=[],trace=[],reason=null,rng=null,active=null;
function readOptions(){const seedRaw=$('genSeed').value.trim(),maxRaw=$('genMax').value.trim();return {mode:$('genMode').value,temperature:Number($('genTemperature').value),topK:Number($('genTopK').value),topP:Number($('genTopP').value),seed:/^\d+$/.test(seedRaw)?Number(seedRaw):NaN,maxNewTokens:/^\d+$/.test(maxRaw)?Number(maxRaw):NaN,scenario:$('genScenario').value};}
function prefixText(ids){return ($('genScenario').value==='loop'?'重复':'看')+(ids.length?' / '+ids.map(word).join(' / '):'');}
function intervalGraph(r){
 if(r.u===null)return '直接取最大';
 const end=r.interval+r.samplingProbability;
 return `<svg width="150" height="20" viewBox="0 0 150 20" role="img" aria-label="区间内抽样"><rect width="150" height="20" fill="#e4eaf2"/><rect x="${150*r.interval}" width="${150*r.samplingProbability}" height="20" fill="#50ac99"/><path d="M${150*r.u} 0v20" stroke="#263957" stroke-width="2"/></svg><br>[${fmt(r.interval)}, ${fmt(end)})`;
}
function drawTable(dist){let sum=0;return '<table class="matrix-table"><caption>下一 Token：词表顺序固定为 ID 0–5；抽样区间左闭右开</caption><thead><tr><th>Token</th><th>原始概率</th><th>温度后</th><th>Top-k 后</th><th>最终概率</th><th>u 区间</th></tr></thead><tbody>'+dist.final.map((p,i)=>{const start=sum;sum+=p;return '<tr'+(p===0?' class="removed"':'')+'><th scope="row">'+i+' · '+word(i)+'</th><td>'+fmt(dist.base[i])+'</td><td>'+(dist.greedy?'—':fmt(dist.tempered[i]))+'</td><td>'+(dist.greedy?'—':fmt(dist.afterK[i]))+'</td><td>'+fmt(p)+'</td><td>'+(dist.greedy?'—':p?'['+fmt(start)+', '+fmt(sum)+')':'不入选')+'</td></tr>';}).join('')+'</tbody></table>';}
function manualValue(){
 const raw=$('genU').value.trim();
 if(!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)||!Number.isFinite(Number(raw))||Number(raw)>=1)throw Error('请填入 0 ≤ u < 1 的十进制数。');
 return Number(raw);
}
function renderDistribution(dist){
 const bars=$('genBars'), hint=$('genPreview');
 $('genU').disabled=!dist||dist.greedy;
 $('genManual').disabled=$('genU').disabled;
 $('genManual').classList.toggle('primary',Boolean(dist&&!dist.greedy));
 $('genNext').classList.toggle('primary',Boolean(dist&&dist.greedy));
 if(!dist){
  bars.textContent=reason?'生成已停止。重开后可再次比较候选词。':'修正参数后再查看分布。';
  hint.textContent='';
  return;
 }
 let selected;
 if(dist.greedy){
  selected=dist.chosen;
  const mode=active.mode==='greedy'?'贪心直接选择':'T = 0，按贪心选择';
  hint.textContent=mode+'「'+word(selected)+'」，不使用 u。';
 }else{
  try{
   const u=manualValue();
   selected=sample(dist.final,u);
   const left=dist.final.slice(0,selected).reduce((a,b)=>a+b,0);
   const right=left+dist.final[selected];
   hint.textContent='手动预览选「'+word(selected)+'」。实际比较 '+(u<right?left+' ≤ '+u+' < '+right:'累计舍入后回退到最后一个正概率项')+'。自动生成使用种子。';
  }catch(err){hint.textContent=err.message;$('genManual').disabled=true;}
 }
 const percent=p=>p===0?'0%':p===1?'100%':p<0.001?'&lt;0.1%':p>0.999?'&gt;99.9%':(p*100).toFixed(1)+'%';
 const heading='<div class="gen-row gen-key"><span>词元</span><span>原模型</span><span>选择概率</span></div>';
 bars.innerHTML=heading+dist.final.map((v,i)=>
  '<div class="gen-row'+(i===selected?' picked':'')+'"><b>'+word(i)+'</b><span>'+percent(dist.base[i])+
  '</span><span><i aria-hidden="true" style="width:'+100*v+'%"></i><b>'+percent(v)+'</b></span></div>'
 ).join('');
}
function render(){
 $('genTValue').textContent=$('genTemperature').value;$('genPValue').textContent=$('genTopP').value;
 $('genTokens').innerHTML='<span class="token">提示：'+($('genScenario').value==='loop'?'重复':'看')+'</span>'+tokens.map(id=>'<span class="token'+(id===EOS?' active':'')+'">'+word(id)+'</span>').join('');
 const disabled=!active||Boolean(reason);['genNext','genRun','genManual'].forEach(id=>{$(id).disabled=disabled;});$('genCompare').disabled=!active;
 $('genManual').disabled=disabled||(active&&(active.mode==='greedy'||active.temperature===0));
 $('genTemperature').disabled=$('genMode').value==='greedy';$('genTopK').disabled=$('genMode').value==='greedy'||Number($('genTemperature').value)===0;$('genTopP').disabled=$('genTopK').disabled;
 if(!active){renderDistribution(null);$('genDistribution').innerHTML='';$('genPolicy').textContent='先修正参数。';$('genStatus').textContent='参数无效，生成未开始。';return;}
 $('genStatus').textContent=reason?'已停止：'+(reason==='EOS'?'选中了 EOS（序列结束符）':'达到 max_new_tokens 上限；本轨迹没有自然结束')+'。共生成 '+tokens.length+' 个 Token（含 EOS，不含提示）。':'已生成 '+tokens.length+' / '+active.maxNewTokens+' 个 Token。下一次读取前缀：'+prefixText(tokens)+'。';
 if(!reason){const d=policy(conditional(tokens,active.scenario).logits,active);renderDistribution(d);$('genDistribution').innerHTML=drawTable(d);$('genPolicy').textContent=d.greedy?'当前为贪心（greedy）模式：直接取最大 logit，不除以 0、不抽随机数；分数并列时选较小 Token ID。':'计算顺序：温度缩放 → Top-k 截断 → 归一化 → Top-p 截断 → 归一化。Top-k 阶段保留概率和 '+fmt(d.kMass)+'；Top-p 阶段保留概率和 '+fmt(d.pMass)+'；最终概率之和 '+fmt(d.final.reduce((s,x)=>s+x,0))+'。';}
 else{renderDistribution(null);$('genDistribution').innerHTML='<p class="note">当前轨迹已结束，不再计算下一步分布。下方保留了完整的逐步抽样记录；点击“按当前参数重开”可重新生成。</p>';$('genPolicy').textContent='停止后不再消耗随机数。若同一步同时满足 EOS 与长度上限，优先将停止原因记为 EOS。';}
 $('genTrace').innerHTML='<table class="matrix-table"><caption>已发生的选择（每步概率均按当时的前缀实时计算）</caption><thead><tr><th>步</th><th>旧前缀</th><th>实际 u / 来源</th><th>选中区间（0 到 1）</th><th>选择</th><th>原模型 p</th><th>策略 q</th></tr></thead><tbody>'+trace.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+prefixText(r.prefix)+'</td><td>'+(r.u===null?'— / greedy':String(r.u)+' / '+r.source+(r.source==='种子'?' #'+trace.slice(0,i+1).filter(x=>x.source==='种子').length:''))+'</td><td>'+intervalGraph(r)+'</td><td>'+word(r.id)+'</td><td>'+fmt(r.baseProbability)+'</td><td>'+fmt(r.samplingProbability)+'</td></tr>').join('')+'</tbody></table>';
 $('genLast').textContent=trace.length?(()=>{const r=trace[trace.length-1];return '刚完成第 '+trace.length+' 步：'+(r.u===null?'直接取最高分':(r.source+' u = '+r.u+' 落入该词的累计区间'))+'，选出「'+word(r.id)+'」并追加到前缀。';})():active.mode==='greedy'||active.temperature===0?'每一步都选择分数最高的词元。':'用手动值验证绿色标出的词，或点“自动生成一步”观察种子产生的抽样结果。';
 if(trace.length){const lp=trace.reduce((s,r)=>s+Math.log(r.baseProbability),0),lq=trace.reduce((s,r)=>s+Math.log(r.samplingProbability),0);$('genPath').textContent='已生成序列的原模型概率乘积 = '+Math.exp(lp).toPrecision(6)+'，log P = '+fmt(lp)+'；采样策略下的概率乘积 = '+Math.exp(lq).toPrecision(6)+'，log Q = '+fmt(lq)+'。'+(trace.some(r=>r.source==='手动')?'（含手动指定 u：Q 表示策略分布赋给这条路径的理论概率，不是手动实验的发生频率。）':'注意：路径概率高低并不等于事实正确率。');}else $('genPath').textContent='尚未生成；空续写的概率乘积约定为 1。';
}
function restart(message='已按当前参数重开；随机数状态回到种子起点。'){
 tokens=[];trace=[];reason=null;$('genError').textContent='';$('genRepeats').innerHTML='';
 try{const o=readOptions();validateRun(o);active=o;rng=seededRandom(o.seed);$('genNotice').textContent=message;}catch(e){active=null;rng=null;$('genError').textContent=e.message;$('genNotice').textContent='';$('genTrace').innerHTML='';$('genLast').textContent='';$('genPath').textContent='';}
 render();
}
function step(manual=false){
 if(!active||reason)return;
 try{const d=policy(conditional(tokens,active.scenario).logits,active);let u=null,source='greedy';
 if(!d.greedy){if(manual){u=manualValue();source='手动';}else{u=rng();source='种子';}}
 const id=d.greedy?d.chosen:sample(d.final,u);trace.push({prefix:tokens.slice(),id,u,source,interval:d.final.slice(0,id).reduce((a,b)=>a+b,0),baseProbability:d.base[id],samplingProbability:d.final[id]});tokens.push(id);reason=id===EOS?'EOS':tokens.length>=active.maxNewTokens?'max_new_tokens':null;$('genError').textContent='';render();
 }catch(e){$('genError').textContent=e.message;}
}
$('genU').addEventListener('input',()=>{if(active&&!reason)renderDistribution(policy(conditional(tokens,active.scenario).logits,active));});
function parametersChanged(){restart('参数已改变，轨迹已重置。');}
['genSeed','genMax','genTemperature','genTopP'].forEach(id=>$(id).addEventListener('input',parametersChanged));
['genMode','genTopK','genScenario'].forEach(id=>$(id).addEventListener('change',parametersChanged));
 $('genNext').addEventListener('click',()=>step());$('genManual').addEventListener('click',()=>step(true));$('genRun').addEventListener('click',()=>{while(active&&!reason)step();});$('genRestart').addEventListener('click',()=>restart());
 $('genReset').addEventListener('click',()=>{$('genMode').value='sample';$('genTemperature').value='1';$('genTopK').value='0';$('genTopP').value='1';$('genSeed').value='42';$('genMax').value='6';$('genScenario').value='normal';$('genU').value='0.5';restart('已恢复所有默认值。');});
 $('genCompare').addEventListener('click',()=>{if(!active)return;const list=Array.from({length:5},(_,i)=>{const seed=(active.seed+i)>>>0,r=generate({...active,seed});return {seed,...r};});$('genRepeats').innerHTML='<table class="matrix-table"><caption>同策略、同上限下连续 5 个种子的独立轨迹（不影响主轨迹的随机状态）</caption><thead><tr><th>种子</th><th>续写结果</th><th>停止原因</th></tr></thead><tbody>'+list.map(r=>'<tr><td>'+r.seed+'</td><td>'+r.tokens.map(word).join(' / ')+'</td><td>'+r.reason+'</td></tr>').join('')+'</tbody></table><p class="small">词表较小时，不同种子很可能抽出相同的句子；这 5 条轨迹仅用于直观观察随机波动，不足以评判真实模型质量。</p>';});
 $('genBeam').addEventListener('change',()=>{const r=beamExample(Number($('genBeam').value));$('genBeamResult').textContent='第 1 层保留：'+r.first.map(x=>x.path.join('')+' ('+fmt(x.probability)+')').join('、')+'。第 2 层展开候选：'+r.expanded.map(x=>x.path.join(' → ')+' = '+fmt(x.probability)).join('；')+'。最终保留：'+r.survivors.map(x=>x.path.join(' → ')).join('、')+'。';});
 $('genBeam').dispatchEvent(new Event('change'));restart('默认配置：采样模式，T = 1，k = 0（不截断），p = 1，种子 42，最多生成 6 个新 Token。');
})(typeof globalThis!=='undefined'?globalThis:this);
