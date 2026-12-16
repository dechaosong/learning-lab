(function(){
'use strict';if(typeof document==='undefined')return;
const C=globalThis.DecoderCore,$=id=>document.getElementById(id);if(!$('decoderLab'))return;
const model=C.createModel();let stage=0;
const steps=[
 ['embedding','Embedding 查表','E[tokenId]：一行 Token ID 取出一行四维向量。','embedding'],
 ['position','固定位置编码','按位置生成四维 sin/cos；这些值不是可训练参数。',null],
 ['input','相加得到 X','X = Embedding + Position；两者都是 n×4，逐元素相加。',null],
 ['norm1','Attention 前 LN','每个位置沿四个特征求均值和方差，再乘 γ、加 β。','norm1'],
 ['q','投影 Q / K / V','同一份 LN(X) 分别乘 WQ、WK、WV，得到三个 n×4 矩阵。','wQ'],
 ['weights','Mask 与权重','QKᵀ / √4；未来列设为 −∞，Softmax 沿每行计算。',null],
 ['attention','汇总与输出投影','先按权重汇总 V，再乘 WO，恢复到残差通路的四维空间。','wO'],
 ['residual1','第一次残差','U = X + Attention(LN(X))；相加的是同位置、同坐标。',null],
 ['norm2','FFN 前 LN','逐行归一化 U；不跨位置求均值。','norm2'],
 ['ffn','两层 FFN','FFN = ReLU(LN(U)W1+b1)W2+b2；中间宽度为 8。','w1'],
 ['residual2','第二次残差','Y = U + FFN(LN(U))；保留主通路并加入计算结果。',null],
 ['finalNorm','最后一次 LN','H = LN(Y)。这是提供给 LM head 的 hidden。','finalNorm'],
 ['logits','LM head','logits = H × Wout；每个位置得到六个未归一化分数。','lmHead'],
 ['probabilities','词表概率','每行减最大值后做 Softmax。每个位置预测它之后的 Token。',null]
];
const fmt=x=>x===-Infinity?'−∞':Math.abs(x)<0.000005?'0.00000':x.toFixed(5),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function table(a,label,selected,columns){return `<div class="table-scroll"><table class="matrix-table"><caption>${esc(label)} · ${a.length} × ${a[0].length}</caption><thead><tr><th scope="col">行</th>${a[0].map((_,i)=>`<th scope="col">${esc(columns?columns[i]:i)}</th>`).join('')}</tr></thead><tbody>${a.map((row,i)=>`<tr><th scope="row">${i}</th>${row.map(x=>`<td${selected===i?' class="active"':''}>${fmt(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;}
function ids(){return $('decoderInput').value.split(',').map(Number);}
function parameterTable(key){const p=model[key];return Array.isArray(p)?table(Array.isArray(p[0])?p:[p],key,-1):table([p.gamma,p.beta],key+'（第0行 γ，第1行 β）',-1);}
function render(){const tokens=ids(),row=Number($('decoderRow').value),result=C.forward(tokens,model),s=result.stages,[key,title,explanation,param]=steps[stage],data=s[key];
 $('decoderTokens').innerHTML=tokens.map((id,i)=>`<span class="token ${i===row?'active':''}">${esc(C.vocabulary[id])}<small>位置 ${i} · ID ${id}</small></span>`).join('');
 $('decoderNodes').innerHTML=steps.map((v,i)=>`<button type="button" class="decoder-node ${i===stage?'active':''}" data-stage="${i}" ${i===stage?'aria-current="step"':''}><span>${String(i+1).padStart(2,'0')}</span>${v[1]}</button>`).join('');
 $('decoderStageTitle').textContent=`${stage+1} / ${steps.length} · ${title}`;$('decoderExplanation').textContent=`输入 [${tokens}] · 行 ${row}。${explanation}`;
 $('decoderColumnLabel').hidden=key!=='probabilities';
 $('decoderStageShape').textContent=`${data.length} × ${data[0].length}`;
 let html=table(data,title,row,key==='probabilities'||key==='logits'?C.vocabulary:null);
 if(key==='residual1')html=table(s.input,'归一化前的旁路 X',row)+table(s.attention,'注意力分支',row)+html;
 if(key==='residual2')html=table(s.residual1,'归一化前的旁路 U',row)+table(s.ffn,'前馈分支',row)+html;
 if(key==='q')html+=table(s.k,'K',row)+table(s.v,'V',row);
 if(key==='weights')html=table(s.scores,'缩放并 Mask 后的分数',row)+html;
 if(key==='attention')html=table(s.context,'权重 × V，输出投影前',row)+html;
 if(key==='ffn')html=table(s.ffnPre,'FFN 第一层，激活前',row)+table(s.ffnActivated,'逐元素 ReLU',row)+html;
 $('decoderMatrices').innerHTML=html;
 let detail=`选中位置 ${row} 的第 0 个坐标 = ${fmt(data[row][0])}。`;
 if(key==='embedding')detail=`ID ${tokens[row]} 查 embedding 的第 ${tokens[row]} 行，得到 [${s.embedding[row].map(fmt).join(', ')}]。`;
 if(key==='input')detail=`第 0 维：${fmt(s.embedding[row][0])} + ${fmt(s.position[row][0])} = ${fmt(data[row][0])}。`;
 if(key==='q')detail=`Q 第 0 维：${s.norm1[row].map((x,j)=>`${fmt(x)} × ${fmt(model.wQ[j][0])}`).join(' + ')} = ${fmt(data[row][0])}。`;
 if(key==='norm1'||key==='norm2'||key==='finalNorm'){const before=key==='norm1'?s.input:key==='norm2'?s.residual1:s.residual2;const mean=before[row].reduce((a,b)=>a+b,0)/4,variance=before[row].reduce((a,x)=>a+(x-mean)**2,0)/4;detail=`位置 ${row}：μ=${fmt(mean)}，σ²=${fmt(variance)}；第0维=(${fmt(before[row][0])}−${fmt(mean)}) / √(${fmt(variance)}+0.00001) = ${fmt(data[row][0])}（γ=1、β=0）。`;}
 if(key==='logits')detail=`词表 ID 0 的分数：${s.finalNorm[row].map((x,j)=>`${fmt(x)} × ${fmt(model.lmHead[j][0])}`).join(' + ')} = ${fmt(data[row][0])}。`;
 if(key==='probabilities'){const col=Number($('decoderColumn').value),max=Math.max(...s.logits[row]),z=s.logits[row].map(x=>Math.exp(x-max)).reduce((a,b)=>a+b,0);detail=`位置 ${row}，max(logits)=${fmt(max)}，稳定指数之和=${fmt(z)}。词表 ID ${col} 预测位置 ${row+1} 的概率 = exp(${fmt(s.logits[row][col])}−${fmt(max)}) / ${fmt(z)} = ${data[row][col].toFixed(6)}；本行概率和=${data[row].reduce((a,b)=>a+b,0).toFixed(8)}。`;}
 $('decoderCellDetail').textContent=detail;$('decoderParams').hidden=!param;
 if(param){$('decoderParamName').textContent='展开本节点参数 · '+param;let phtml=parameterTable(param);if(key==='q')phtml+=parameterTable('wK')+parameterTable('wV');if(key==='ffn')phtml+=parameterTable('b1')+parameterTable('w2')+parameterTable('b2');$('decoderParamTables').innerHTML=phtml;}
 $('decoderPrev').disabled=stage===0;$('decoderNext').disabled=stage===steps.length-1;
 const before=C.forward([0,1,3],model),after=C.forward([0,1,4],model),broken=$('decoderMask').checked;
 const b1=C.forward([0,1,3],model,{causal:!broken}),b2=C.forward([0,1,4],model,{causal:!broken});
 const diff=(a,b)=>Math.max(...a.slice(0,2).flatMap((r,i)=>r.map((x,j)=>Math.abs(x-b[i][j]))));
 $('decoderCausalDiff').textContent=diff(before.hidden,after.hidden).toExponential(3);$('decoderBrokenDiff').textContent=diff(b1.hidden,b2.hidden).toExponential(3);
 $('decoderFailureStatus').textContent=broken?'已移除 Mask：未来 Token 改变了更早位置的表示。形状仍然正确，但因果语义已经错误。':'因果 Mask 生效：只更改最后的猫/狗，前两个位置的 hidden 不变。';
 $('decoderFailureTable').innerHTML=table([b1.probabilities[1],b2.probabilities[1]],'位置1的下一Token分布：第0行末尾是猫，第1行末尾是狗',-1,C.vocabulary);
}
$('decoderInput').addEventListener('change',()=>{const old=$('decoderRow').value;$('decoderRow').innerHTML=ids().map((_,i)=>`<option value="${i}">位置 ${i}</option>`).join('');$('decoderRow').value=String(Math.min(Number(old),ids().length-1));stage=0;render();});
$('decoderColumn').addEventListener('change',render);
$('decoderRow').addEventListener('change',render);$('decoderMask').addEventListener('change',render);
$('decoderNodes').addEventListener('click',e=>{const button=e.target.closest('[data-stage]');if(button){stage=Number(button.dataset.stage);render();}});
$('decoderPrev').addEventListener('click',()=>{stage=Math.max(0,stage-1);render();});$('decoderNext').addEventListener('click',()=>{stage=Math.min(steps.length-1,stage+1);render();});$('decoderEnd').addEventListener('click',()=>{stage=steps.length-1;render();});
$('decoderReset').addEventListener('click',()=>{$('decoderInput').value='0,1,2';$('decoderRow').innerHTML='<option value="0">位置 0</option><option value="1">位置 1</option><option value="2" selected>位置 2</option>';$('decoderMask').checked=false;$('decoderColumn').value='0';stage=0;render();});render();
})();
