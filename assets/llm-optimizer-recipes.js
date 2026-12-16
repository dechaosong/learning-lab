(function(g){'use strict';
function factor(gradient){
  if(!Array.isArray(gradient)||!gradient.length||!gradient[0].length||gradient.some(r=>r.length!==gradient[0].length||r.some(x=>!Number.isFinite(x))))throw Error('矩阵必须是有限实数且行等长');
  const n=gradient.length,m=gradient[0].length,row=gradient.map(r=>r.reduce((s,x)=>s+x*x,0)/m),col=Array.from({length:m},(_,j)=>gradient.reduce((s,r)=>s+r[j]*r[j],0)/n),mean=row.reduce((s,x)=>s+x,0)/n;
  return {row,col,estimate:row.map(r=>col.map(c=>r*c/Math.max(mean,1e-8))),raw:gradient.map(r=>r.map(x=>x*x))};
}
function ledger(n,m){if(!Number.isInteger(n)||!Number.isInteger(m)||n<1||m<1||n>8192||m>8192)throw Error('维度须为1–8192整数');return {weight:4*n*m,gradient:4*n*m,adam:8*n*m+4,adafactor:4*(n+m)+4,muon:4*n*m};}
function selectedTrial(data,method,seed){return data.trials.find(t=>t.method===method&&t.seed===seed&&t.lr===data.selection[method]);}
const recipeNames={adamw:'AdamW',adafactor:'Adafactor',muon:'Muon + AdamW'},ownerNames={adamw:'AdamW',adafactor:'Adafactor',muon:'Muon'};
if(typeof module!=='undefined')module.exports={factor,ledger,selectedTrial,recipeNames,ownerNames};if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),f=x=>Number(x).toFixed(6);
function table(headers,rows){return '<div class="lr-table"><table><thead><tr>'+headers.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';}
function renderFactor(){const rank=$('lrFactor').value==='rank1',a=factor(rank?[[1,2,3],[2,4,6]]:[[1,2,0],[0,1,3]]);$('lrFactors').innerHTML=table(['行均值 R','数值'],a.row.map((x,i)=>['R'+(i+1),f(x)]))+table(['列均值 C','数值'],a.col.map((x,i)=>['C'+(i+1),f(x)]));$('lrApproximation').innerHTML=table(['位置','真实 G²','因子近似 Ṽ','差值'],a.raw.flatMap((r,i)=>r.map((x,j)=>[`${i+1},${j+1}`,i===0&&j===2?'<mark>'+f(x)+'</mark>':f(x),i===0&&j===2?'<mark>'+f(a.estimate[i][j])+'</mark>':f(a.estimate[i][j]),f(a.estimate[i][j]-x)])));$('lrFactorVerdict').textContent=rank?'本例平方矩阵可分离为行×列，重建恰好相同；不能推及一般梯度。':'行列统计保留边际尺度，丢掉一般的逐元素结构；真实0也可能近似为非零。';}
function renderLedger(){try{const n=Number($('lrRows').value),m=Number($('lrCols').value),v=ledger(n,m);$('lrMemory').innerHTML=table(['单矩阵项目','逻辑字节 / B'],[['权重',v.weight],['梯度',v.gradient],['AdamW两矩+step',v.adam],['Adafactor行列因子+step',v.adafactor],['Muon动量',v.muon]]);$('lrMemoryError').textContent='';}catch(e){$('lrMemory').textContent='';$('lrMemoryError').textContent=e.message;}}
function renderTrial(){const data=g.LLMOptimizerEvidence,method=$('lrMethod').value,seed=Number($('lrSeed').value),t=selectedTrial(data,method,seed),test=data.final_tests.find(x=>x.method===method&&x.seed===seed).test;
 $('lrMetrics').innerHTML=table(['固定候选选择后','实际记录'],[['配方',recipeNames[method]],['所选候选',t.lr],['有效更新 / 目标读取',t.effective_updates+' / '+t.target_reads],['最终验证NLL',f(t.validation.nll)],['最终测试NLL',f(test.nll)],['测试逐token正确率',(test.accuracy*100).toFixed(2)+'% / 60目标'],['优化器状态逻辑字节',t.optimizer_state_bytes],['训练段用时（共享CPU）',t.train_seconds.toFixed(4)+' s'],['发生改变的参数张量',t.changed.length+' / 15']]);
 const rows=data.trials.filter(x=>x.method===method);$('lrCandidates').innerHTML=table(['候选','种子','最终验证NLL','命中 / 目标','三种子平均 NLL','选入测试'],rows.map(x=>[x.lr,x.seed,f(x.validation.nll),Math.round(x.validation.accuracy*60)+'/60',f(rows.filter(v=>v.lr===x.lr).reduce((sum,v)=>sum+v.validation.nll,0)/3),x.lr===data.selection[method]?'是':'否']));
 $('lrGroups').innerHTML=table(['参数','形状','优化器','衰减'],t.parameter_groups.map(x=>[x.name,x.shape.join(' × '),ownerNames[x.owner]||x.owner,x.decay]));
 const other=rows.find(x=>x.seed===seed&&x.lr!==t.lr);
 const max=Math.max(3,...[...t.history,...other.history].map(x=>x.loss_before_update));
 const points=h=>h.map(x=>(45+520*(x.update-1)/99).toFixed(2)+','+(210-170*x.loss_before_update/max).toFixed(2)).join(' ');
 $('lrCurve').innerHTML='<title>已保存训练批次NLL，横轴为有效更新次数</title><path d="M45 30V210H570" fill="none" stroke="#52677a"/><polyline points="'+points(other.history)+'" fill="none" stroke="#b15c31" stroke-width="2" stroke-dasharray="5 3"/><text x="110" y="20">蓝实线 '+t.lr+' · 橙虚线 '+other.lr+' · 种子 '+seed+'</text><polyline points="'+points(t.history)+'" fill="none" stroke="#3866d9" stroke-width="2"/><text x="5" y="25">NLL</text><text x="10" y="45">'+max.toFixed(2)+'</text><text x="20" y="214">0</text><text x="45" y="233">1</text><text x="535" y="233">100次更新</text>';
 $('lrRaw').textContent=JSON.stringify({trial:t,test},null,2);
}
$('lrFactor').addEventListener('change',renderFactor);for(const id of ['lrRows','lrCols'])$(id).addEventListener('input',renderLedger);for(const id of ['lrMethod','lrSeed'])$(id).addEventListener('change',renderTrial);$('lrReset').addEventListener('click',()=>{$('lrFactor').value='general';$('lrRows').value=32;$('lrCols').value=64;$('lrMethod').value='adamw';$('lrSeed').value='11';renderFactor();renderLedger();renderTrial();});renderFactor();renderLedger();renderTrial();
})(typeof globalThis!=='undefined'?globalThis:this);
