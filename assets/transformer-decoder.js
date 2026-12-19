(function(){
'use strict';if(typeof document==='undefined')return;
const C=globalThis.DecoderCore,$=id=>document.getElementById(id);if(!$('decoderLab'))return;
const model=C.createModel();let stage=0;
const steps=[
 ['embedding','Embedding 查表','E[tokenId]：按词元 ID 取出对应的 4 维词向量。','embedding'],
 ['position','固定正弦位置编码','按位置编号实时生成 4 维 sin / cos 向量，不含可训练参数。',null],
 ['input','相加得到输入 X','X = Embedding + Position：两者均为 n × 4，逐坐标相加。',null],
 ['norm1','Attention 前 LayerNorm','每个位置沿各自的 4 个特征求均值和方差，再乘 γ、加 β。','norm1'],
 ['q','投影得到 Q / K / V','同一份 LN(X) 分别乘以 WQ、WK、WV，得到三个 n × 4 矩阵。','wQ'],
 ['weights','因果 Mask 与权重','计算 QKᵀ / √4，把未来列设为 −∞，再逐行做 Softmax。',null],
 ['attention','汇总 V 与输出投影','先按权重加权汇总 V，再乘以 WO 回到残差主路的 4 维空间。','wO'],
 ['residual1','第一次残差相加','U = X + Attention(LN₁(X))：把注意力结果加回同位置、同坐标的主路。',null],
 ['norm2','FFN 前 LayerNorm','逐行对 U 做层归一化，不跨越不同位置求均值。','norm2'],
 ['ffn','两层前馈网络（FFN）','FFN = ReLU(LN₂(U)W₁ + b₁)W₂ + b₂，中间隐藏宽度为 8。','w1'],
 ['residual2','第二次残差相加','Y = U + FFN(LN₂(U))：保留主路信息并叠加上 FFN 的特征变换。',null],
 ['finalNorm','最终 LayerNorm','H = LN_final(Y)，得到送入输出头的最终隐藏表示。','finalNorm'],
 ['logits','输出头（LM head）','logits = H × W_out：每个位置映射到 6 个未归一化词表分数。','lmHead'],
 ['probabilities','词表概率分布','每行减去最大值后做 Softmax，预测各自对应的下一个词元。',null]
];
const fmt=x=>x===-Infinity?'−∞':Math.abs(x)<0.000005?'0.00000':x.toFixed(5),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function table(a,label,selected,columns){return `<div class="table-scroll"><table class="matrix-table"><caption>${esc(label)} · ${a.length} × ${a[0].length}</caption><thead><tr><th scope="col">行</th>${a[0].map((_,i)=>`<th scope="col">${esc(columns?columns[i]:i)}</th>`).join('')}</tr></thead><tbody>${a.map((row,i)=>`<tr><th scope="row">${i}</th>${row.map(x=>`<td${selected===i?' class="active"':''}>${fmt(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;}
function ids(){return $('decoderInput').value.split(',').map(Number);}
function parameterTable(key){const p=model[key];return Array.isArray(p)?table(Array.isArray(p[0])?p:[p],key,-1):table([p.gamma,p.beta],key+'（第 0 行 γ，第 1 行 β）',-1);}
function render(){const tokens=ids(),row=Number($('decoderRow').value),result=C.forward(tokens,model),s=result.stages,[key,title,explanation,param]=steps[stage],data=s[key];
 $('decoderTokens').innerHTML=tokens.map((id,i)=>`<span class="token ${i===row?'active':''}">${esc(C.vocabulary[id])}<small>位置 ${i} · ID ${id}</small></span>`).join('');
 $('decoderNodes').innerHTML=steps.map((v,i)=>`<button type="button" class="decoder-node ${i===stage?'active':''}" data-stage="${i}" ${i===stage?'aria-current="step"':''}><span>${String(i+1).padStart(2,'0')}</span>${v[1]}</button>`).join('');
 $('decoderStageTitle').textContent=`${stage+1} / ${steps.length} · ${title}`;$('decoderExplanation').textContent=`当前输入 [${tokens.join(', ')}] · 高亮行 ${row}。${explanation}`;
 $('decoderColumnLabel').hidden=key!=='probabilities';
 $('decoderStageShape').textContent=`${data.length} × ${data[0].length}`;
 let html=table(data,title,row,key==='probabilities'||key==='logits'?C.vocabulary:null);
 if(key==='residual1')html=table(s.input,'归一化前的残差旁路 X',row)+table(s.attention,'注意力子层输出',row)+html;
 if(key==='residual2')html=table(s.residual1,'归一化前的残差旁路 U',row)+table(s.ffn,'前馈子层输出',row)+html;
 if(key==='q')html+=table(s.k,'K',row)+table(s.v,'V',row);
 if(key==='weights')html=table(s.scores,'缩放并 Mask 后的打分',row)+html;
 if(key==='attention')html=table(s.context,'权重 × V（输出投影前）',row)+html;
 if(key==='ffn')html=table(s.ffnPre,'FFN 第一层（激活前）',row)+table(s.ffnActivated,'逐元素 ReLU 激活后',row)+html;
 $('decoderMatrices').innerHTML=html;
 let detail=`选中位置 ${row} 的第 0 维坐标 = ${fmt(data[row][0])}。`;
 if(key==='embedding')detail=`ID ${tokens[row]} 查阅 Embedding 表第 ${tokens[row]} 行，得到 [${s.embedding[row].map(fmt).join(', ')}]。`;
 if(key==='input')detail=`第 0 维相加：${fmt(s.embedding[row][0])} + ${fmt(s.position[row][0])} = ${fmt(data[row][0])}。`;
 if(key==='q')detail=`Q 第 0 维点积：${s.norm1[row].map((x,j)=>`${fmt(x)} × ${fmt(model.wQ[j][0])}`).join(' + ')} = ${fmt(data[row][0])}。`;
 if(key==='norm1'||key==='norm2'||key==='finalNorm'){const before=key==='norm1'?s.input:key==='norm2'?s.residual1:s.residual2;const mean=before[row].reduce((a,b)=>a+b,0)/4,variance=before[row].reduce((a,x)=>a+(x-mean)**2,0)/4;detail=`位置 ${row}：均值 μ = ${fmt(mean)}，方差 σ² = ${fmt(variance)}；第 0 维 = (${fmt(before[row][0])} − ${fmt(mean)}) / √(${fmt(variance)} + 0.00001) = ${fmt(data[row][0])}（初始 γ = 1、β = 0）。`;}
 if(key==='logits')detail=`词表 ID 0 的 logit 乘加明细：${s.finalNorm[row].map((x,j)=>`${fmt(x)} × ${fmt(model.lmHead[j][0])}`).join(' + ')} = ${fmt(data[row][0])}。`;
 if(key==='probabilities'){const col=Number($('decoderColumn').value),max=Math.max(...s.logits[row]),z=s.logits[row].map(x=>Math.exp(x-max)).reduce((a,b)=>a+b,0);detail=`位置 ${row}：max(logits) = ${fmt(max)}，稳定指数之和 = ${fmt(z)}。预测下一词（位置 ${row+1}）为 ID ${col}（${C.vocabulary[col]}）的概率 = exp(${fmt(s.logits[row][col])} − ${fmt(max)}) / ${fmt(z)} = ${data[row][col].toFixed(6)}；本行概率和 = ${data[row].reduce((a,b)=>a+b,0).toFixed(8)}。`;}
 $('decoderCellDetail').textContent=detail;$('decoderParams').hidden=!param;
 if(param){$('decoderParamName').textContent='展开本节点参数 · '+param;let phtml=parameterTable(param);if(key==='q')phtml+=parameterTable('wK')+parameterTable('wV');if(key==='ffn')phtml+=parameterTable('b1')+parameterTable('w2')+parameterTable('b2');$('decoderParamTables').innerHTML=phtml;}
 $('decoderPrev').disabled=stage===0;$('decoderNext').disabled=stage===steps.length-1;
 const before=C.forward([0,1,3],model),after=C.forward([0,1,4],model),broken=$('decoderMask').checked;
 const b1=C.forward([0,1,3],model,{causal:!broken}),b2=C.forward([0,1,4],model,{causal:!broken});
 const diff=(a,b)=>Math.max(...a.slice(0,2).flatMap((r,i)=>r.map((x,j)=>Math.abs(x-b[i][j]))));
 $('decoderCausalDiff').textContent=diff(before.hidden,after.hidden).toExponential(3);$('decoderBrokenDiff').textContent=diff(b1.hidden,b2.hidden).toExponential(3);
 $('decoderFailureStatus').textContent=broken?'已移除因果 Mask：末尾的“猫 / 狗”泄露到了前面，导致位置 0 和 1 的隐藏表示发生改变。张量形状依然完全合法，但因果语义已经出错。':'因果 Mask 生效中：仅修改末尾的“猫 / 狗”，前面位置 0 和 1 的隐藏表示严格保持不变。';
 $('decoderFailureTable').innerHTML=table([b1.probabilities[1],b2.probabilities[1]],'位置 1 的下一词概率分布对比：第 0 行末尾为“猫”，第 1 行末尾为“狗”',-1,C.vocabulary);
}
$('decoderInput').addEventListener('change',()=>{const old=$('decoderRow').value;$('decoderRow').innerHTML=ids().map((_,i)=>`<option value="${i}">位置 ${i}</option>`).join('');$('decoderRow').value=String(Math.min(Number(old),ids().length-1));stage=0;render();});
$('decoderColumn').addEventListener('change',render);
$('decoderRow').addEventListener('change',render);$('decoderMask').addEventListener('change',render);
$('decoderNodes').addEventListener('click',e=>{const button=e.target.closest('[data-stage]');if(button){stage=Number(button.dataset.stage);render();}});
$('decoderPrev').addEventListener('click',()=>{stage=Math.max(0,stage-1);render();});$('decoderNext').addEventListener('click',()=>{stage=Math.min(steps.length-1,stage+1);render();});$('decoderEnd').addEventListener('click',()=>{stage=steps.length-1;render();});
$('decoderReset').addEventListener('click',()=>{$('decoderInput').value='0,1,2';$('decoderRow').innerHTML='<option value="0">位置 0</option><option value="1">位置 1</option><option value="2" selected>位置 2</option>';$('decoderMask').checked=false;$('decoderColumn').value='0';stage=0;render();});render();
})();
