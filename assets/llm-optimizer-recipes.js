(function(g){'use strict';
function factor(gradient){
  if(!Array.isArray(gradient)||!gradient.length||!gradient[0].length||gradient.some(r=>r.length!==gradient[0].length||r.some(x=>!Number.isFinite(x))))throw Error('矩阵必须是有限实数且行等长');
  const n=gradient.length,m=gradient[0].length,row=gradient.map(r=>r.reduce((s,x)=>s+x*x,0)/m),col=Array.from({length:m},(_,j)=>gradient.reduce((s,r)=>s+r[j]*r[j],0)/n),mean=row.reduce((s,x)=>s+x,0)/n;
  return {row,col,estimate:row.map(r=>col.map(c=>r*c/Math.max(mean,1e-8))),raw:gradient.map(r=>r.map(x=>x*x))};
}
function ledger(n,m){if(!Number.isInteger(n)||!Number.isInteger(m)||n<1||m<1||n>8192||m>8192)throw Error('矩阵维度须为 1–8192 的整数');return {weight:4*n*m,gradient:4*n*m,adam:8*n*m+4,adafactor:4*(n+m)+4,muon:4*n*m};}
function selectedTrial(data,method,seed){return data.trials.find(t=>t.method===method&&t.seed===seed&&t.lr===data.selection[method]);}
const recipeNames={adamw:'AdamW',adafactor:'Adafactor',muon:'Muon + AdamW'},ownerNames={adamw:'AdamW',adafactor:'Adafactor',muon:'Muon'};
if(typeof module!=='undefined')module.exports={factor,ledger,selectedTrial,recipeNames,ownerNames};if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),f=x=>Number(x).toFixed(6);
function table(headers,rows){return '<div class="lr-table"><table><thead><tr>'+headers.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';}
function renderFactor(){const zero=$('lrFactor').value==='zero',rank=$('lrFactor').value==='rank1',a=factor(zero?[[0,0,0],[0,0,0]]:rank?[[1,2,3],[2,4,6]]:[[1,2,0],[0,1,3]]);$('lrFactors').innerHTML=table(['行均值 R','数值'],a.row.map((x,i)=>['R'+(i+1),f(x)]))+table(['列均值 C','数值'],a.col.map((x,i)=>['C'+(i+1),f(x)]));$('lrApproximation').innerHTML=table(['位置','真实 G²','因子近似 Ṽ','差值'],a.raw.flatMap((r,i)=>r.map((x,j)=>[`${i+1},${j+1}`,i===0&&j===2?'<mark>'+f(x)+'</mark>':f(x),i===0&&j===2?'<mark>'+f(a.estimate[i][j])+'</mark>':f(a.estimate[i][j]),f(a.estimate[i][j]-x)])));$('lrFactorVerdict').textContent=zero?'首步全零时，重建分母取 10⁻⁸，Ṽ 全零。逐元素再用 ε₁ 保护分母，U 全零。若有解耦衰减，权重仍可能变化。':rank?'本例平方梯度矩阵可分解为行向量与列向量的外积，因此重建恰好相同；一般梯度矩阵不满足这一条件。':'行列统计保留了边际尺度，但丢失了逐元素结构：真实值为 0 的位置也可能被近似成明显的非零值。';}
function renderLedger(){try{const n=Number($('lrRows').value),m=Number($('lrCols').value),v=ledger(n,m);$('lrMemory').innerHTML=table(['单矩阵项目','逻辑字节（B）'],[['权重',v.weight],['梯度',v.gradient],['AdamW 两矩 + step',v.adam],['Adafactor 行列因子 + step',v.adafactor],['Muon 动量',v.muon]]);$('lrMemoryError').textContent='';}catch(e){$('lrMemory').textContent='';$('lrMemoryError').textContent=e.message;}}
function renderTrial(){const data=g.LLMOptimizerEvidence,method=$('lrMethod').value,seed=Number($('lrSeed').value),t=selectedTrial(data,method,seed),test=data.final_tests.find(x=>x.method===method&&x.seed===seed).test;
 $('lrMetrics').innerHTML=table(['选定配置结果','实测数值'],[['优化器组合',recipeNames[method]],['入选学习率',t.lr],['有效更新 / 目标 token 读取',t.effective_updates+' / '+t.target_reads],['最终验证 NLL',f(t.validation.nll)],['最终测试 NLL',f(test.nll)],['测试逐 token 正确率',(test.accuracy*100).toFixed(2)+'%（60 个目标）'],['优化器状态字节数',t.optimizer_state_bytes],['训练段耗时（单线程 CPU）',t.train_seconds.toFixed(4)+' s'],['发生更新的参数张量',t.changed.length+' / 15']]);
 const rows=data.trials.filter(x=>x.method===method);$('lrCandidates').innerHTML=table(['候选学习率','种子','最终验证 NLL','命中 / 目标','三种子平均 NLL','选入测试'],rows.map(x=>[x.lr,x.seed,f(x.validation.nll),Math.round(x.validation.accuracy*60)+' / 60',f(rows.filter(v=>v.lr===x.lr).reduce((sum,v)=>sum+v.validation.nll,0)/3),x.lr===data.selection[method]?'是':'否']));
 $('lrGroups').innerHTML=table(['参数名','形状','负责优化器','权重衰减'],t.parameter_groups.map(x=>[x.name,x.shape.join(' × '),ownerNames[x.owner]||x.owner,x.decay]));
 const other=rows.find(x=>x.seed===seed&&x.lr!==t.lr);
 const max=Math.ceil(Math.max(...data.trials.flatMap(row=>row.history.map(x=>x.loss_before_update))));
 const index=Number($('lrStep').value)-1;
 $('lrComparison').textContent='第 '+(index+1)+' 步更新前的批次 NLL　'+[t,other].map(row=>'峰值学习率 '+row.lr+' → '+f(row.history[index].loss_before_update)).join('，');
 const cursor=45+520*index/99;
 const points=h=>h.map(x=>(45+520*(x.update-1)/99).toFixed(2)+','+(210-170*x.loss_before_update/max).toFixed(2)).join(' ');
 $('lrCurve').innerHTML='<title>已保存训练批次 NLL 随有效更新次数的变化</title><path d="M'+cursor+' 30V210" stroke="#65788c" stroke-dasharray="3 3"/><path d="M45 30V210H570" fill="none" stroke="#52677a"/><polyline points="'+points(other.history)+'" fill="none" stroke="#b15c31" stroke-width="2" stroke-dasharray="5 3"/><text x="110" y="20">蓝实线 '+t.lr+' · 橙虚线 '+other.lr+' · 种子 '+seed+'</text><polyline points="'+points(t.history)+'" fill="none" stroke="#3866d9" stroke-width="2"/><text x="5" y="25">NLL</text><text x="10" y="45">'+max.toFixed(2)+'</text><text x="20" y="214">0</text><text x="45" y="233">1</text><text x="530" y="233">100 次更新</text>';
 $('lrRaw').textContent=JSON.stringify({trial:t,test},null,2);
}
$('lrFactor').addEventListener('change',renderFactor);for(const id of ['lrRows','lrCols'])$(id).addEventListener('input',renderLedger);for(const id of ['lrMethod','lrSeed'])$(id).addEventListener('change',renderTrial);$('lrStep').addEventListener('input',renderTrial);$('lrReset').addEventListener('click',()=>{$('lrStep').value='1';$('lrFactor').value='general';$('lrRows').value=32;$('lrCols').value=64;$('lrMethod').value='adamw';$('lrSeed').value='11';renderFactor();renderLedger();renderTrial();});renderFactor();renderLedger();renderTrial();
})(typeof globalThis!=='undefined'?globalThis:this);
