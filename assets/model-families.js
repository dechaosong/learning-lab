(function(root){
'use strict';
function visibility(rows,cols,causal=false){return Array.from({length:rows},(_,i)=>Array.from({length:cols},(_,j)=>!causal||j<=i));}
function build(tokens,selected){
 if(!Array.isArray(tokens)||tokens.length<1||tokens.some(t=>typeof t!=='string'))throw Error('需要非空 Token 序列');
 const chosen=new Set(selected); if([...chosen].some(i=>!Number.isInteger(i)||i<0||i>=tokens.length))throw Error('位置越界');
 const encoder=tokens.map((t,i)=>chosen.has(i)?'[MASK]':t), labels=tokens.map((t,i)=>chosen.has(i)?t:null);
 const source=[],target=[];let span=-1;
 tokens.forEach((t,i)=>{if(chosen.has(i)){if(!chosen.has(i-1)){span++;source.push(`<extra_id_${span}>`);target.push(`<extra_id_${span}>`);}target.push(t);}else source.push(t);});
 if(span>=0)target.push(`<extra_id_${span+1}>`); target.push('</s>'); source.push('</s>');
 const decoder=['<start>',...target.slice(0,-1)],gptInput=['<BOS>',...tokens],gptLabels=[...tokens,'<EOS>'];
 return {bert:{input:encoder,labels,mask:visibility(tokens.length,tokens.length)},t5:{source,input:decoder,labels:target,encoderMask:visibility(source.length,source.length),mask:visibility(decoder.length,decoder.length,true),crossMask:visibility(decoder.length,source.length),spans:span+1},gpt:{input:gptInput,labels:gptLabels,mask:visibility(gptInput.length,gptInput.length,true)}};
}
const api={visibility,build};root.ModelFamilies=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),esc=root.Lesson.escape;
let tokens=['我','喜欢','学习','语言','模型'],selected=[2,3],phase=1,queries={bert:2,t5:2,gpt:2},snapshot=null;
function strip(items){return '<div class="token-strip">'+items.map((t,i)=>`<span class="token ${String(t).startsWith('<extra_id_')?'active':''}">${esc(t===null?'—':t)}<small>位置 ${i}</small></span>`).join('')+'</div>';}
function matrix(m,rows,cols,q){return `<div class="table-scroll"><table class="matrix-table"><caption>行 = Query，列 = Key；● 可见，× 不可见</caption><thead><tr><th>Q \\ K</th>${cols.map((t,i)=>`<th>${i}<br>${esc(t)}</th>`).join('')}</tr></thead><tbody>${m.map((r,i)=>`<tr${i===q?' class="tracked"':''}><th>${i} ${esc(rows[i])}</th>${r.map(v=>`<td class="${v?'allowed':'blocked'}">${v?'●':'×'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;}
function render(){
 const data=build(tokens,selected);
 $('familyTokens').innerHTML=tokens.map((t,i)=>`<label class="mask-choice"><input type="checkbox" data-token="${i}" ${selected.includes(i)?'checked':''}>${i} · ${esc(t)}</label>`).join('');
 $('familyStage').textContent=`第 ${phase} / 3 步：${['','准备输入序列','展开注意力可见范围','对应监督标签'][phase]}。当前隐藏 ${selected.length} 个词：BERT 监督 ${selected.length} 项，T5 隐去 ${data.t5.spans} 段并预测 ${data.t5.labels.length} 个 Token，GPT 监督 ${data.gpt.labels.length} 项。`;
 $('familyNext').disabled=phase===3;
 for(const name of ['bert','t5','gpt']){const d=data[name];queries[name]=Math.min(queries[name],d.input.length-1);const q=queries[name];
 $(`${name}Query`).innerHTML=d.input.map((t,i)=>`<option value="${i}" ${i===q?'selected':''}>${i} · ${esc(t)}</option>`).join('');
 $(`${name}Input`).innerHTML=(name==='t5'?'<p>Encoder 输入（来源序列）：</p>'+strip(d.source)+'<p>Decoder 输入（真实目标右移一格）：</p>':'')+strip(d.input);
 $(`${name}Visibility`).hidden=phase<2;$(`${name}Targets`).hidden=phase<3;
 $(`${name}Visibility`).innerHTML=matrix(d.mask,d.input,d.input,q)+`<p class="small">当前 Query ${q} 可读取的本序列位置：${d.mask[q].flatMap((v,i)=>v?[i]:[]).join('、')}。</p>`+(name==='t5'?'<h4>交叉注意力（Cross-Attention）：Decoder 读取 Encoder</h4>'+matrix(d.crossMask,d.input,d.source,q)+'<details><summary>展开 Encoder 自注意力矩阵</summary>'+matrix(d.encoderMask,d.source,d.source,0)+'</details>':'');
 $(`${name}Targets`).innerHTML='<h4>监督标签（训练时的标准答案）</h4>'+strip(d.labels)+`<p class="small">${name==='bert'?'— 表示该位置不直接计入 MLM 损失，但它的表示仍会影响被选中的位置。':name==='t5'?'每个 Decoder 位置预测对应的目标标签，且该标签不会提前出现在这一行的输入前缀中。':'每个输入位置预测紧随其后的 Token；最后一个词用来预测结束符 EOS。'}</p>`;
 }
 $('familyComparison').textContent=snapshot?`已保存对照：原句「${snapshot.tokens.join(' / ')}」，隐藏位置 ${snapshot.selected.join('、')||'无'} — BERT 监督 ${snapshot.selected.length} 项，T5 隐去 ${snapshot.spans} 段、预测 ${snapshot.targets} 项，GPT 监督 ${snapshot.tokens.length+1} 项。当前配置：BERT 监督 ${selected.length} 项，T5 隐去 ${data.t5.spans} 段、预测 ${data.t5.labels.length} 项，GPT 监督 ${data.gpt.labels.length} 项。`:'尚未保存结构对照。建议先点击“保存结构对照”，再把相邻的隐藏位置改成不相邻位置，对比 T5 片段数的变化。';
}
$('familyTokens').addEventListener('change',e=>{if(e.target.dataset.token!==undefined){const i=Number(e.target.dataset.token);selected=e.target.checked?[...selected,i].sort((a,b)=>a-b):selected.filter(x=>x!==i);render();}});
for(const name of ['bert','t5','gpt'])$(`${name}Query`).addEventListener('change',e=>{queries[name]=Number(e.target.value);render();});
$('familyNext').addEventListener('click',()=>{phase=Math.min(3,phase+1);render();});$('familyAll').addEventListener('click',()=>{phase=3;render();});
$('familyReset').addEventListener('click',()=>{tokens=['我','喜欢','学习','语言','模型'];selected=[2,3];queries={bert:2,t5:2,gpt:2};phase=1;snapshot=null;$('familySentence').value='learn';render();});
$('familyPin').addEventListener('click',()=>{snapshot={tokens:[...tokens],selected:[...selected],targets:build(tokens,selected).t5.labels.length,spans:build(tokens,selected).t5.spans};render();});
$('familySentence').addEventListener('change',e=>{tokens=e.target.value==='learn'?['我','喜欢','学习','语言','模型']:['今天','我们','一起','观察','星空'];render();});render();
})(typeof globalThis!=='undefined'?globalThis:window);
