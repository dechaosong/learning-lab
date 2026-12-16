(function(g){'use strict';
function visibleRows(row,targetsOnly){return row.input_ids.map((id,i)=>({position:i,id,token:row.tokens[i],label:row.labels[i]})).filter(x=>!targetsOnly||x.label!==-100);}
function reduction(loss,mode){if(mode==='token')return loss.manual_token_mean;if(mode==='sample')return loss.sample_mean;if(mode==='double')return loss.double_shift;throw Error('unknown reduction');}
if(typeof module!=='undefined')module.exports={visibleRows,reduction};if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),d=g.SFTContractEvidence,esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function render(){const i=Number($('scSample').value),r=d.rows[i],rows=visibleRows(r,$('scTargets').checked);$('scSummary').textContent=`保存样本${i+1}：${r.input_ids.length}个输入位置，${r.target_count}个直接监督目标；每个目标i由logits[i−1]预测。`;
$('scRows').innerHTML=rows.map(x=>'<tr><td>'+x.position+'</td><td>'+x.id+'</td><td>'+esc(x.token)+'</td><td>'+x.label+'</td></tr>').join('');$('scSerialized').textContent=r.rendered;$('scRaw').textContent=JSON.stringify(r,null,2);
if($('scReduction')){const mode=$('scReduction').value;const messages={token:'按13个有效目标取平均；样本权重3/13与10/13。',sample:'先各自平均再平均；每个样本权重1/2。',double:'故意错误：把logits[i−2]配目标i，错了预测位置。'};$('scLoss').textContent=`固定两样本batch的保存结果：${reduction(d.random_model_loss,mode).toFixed(6)}；${messages[mode]}样本下拉只切换查看行，不改变这个batch。`;}}
for(const id of ['scSample','scTargets','scReduction'])if($(id))$(id).addEventListener('change',render);$('scReset').addEventListener('click',()=>{$('scSample').value='0';$('scTargets').checked=true;if($('scReduction'))$('scReduction').value='token';render();});render();
})(typeof globalThis!=='undefined'?globalThis:this);
