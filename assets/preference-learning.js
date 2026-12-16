(function(root){
'use strict';
const clone=x=>JSON.parse(JSON.stringify(x));
const DATA={
 train:[
 {id:'t-add',group:'train-add',prompt:'计算 2+3，末尾写“答案：数字”。',expected:5,a:'因为把 2 和 3 相加得到 5。答案：5。',b:'答案：6。',label:'a'},
 {id:'t-multiply',group:'train-multiply',prompt:'计算 3×4，末尾写“答案：数字”。',expected:12,a:'因为 3 组每组 4 个，一共是 12 个。答案：12。',b:'答案：11。',label:'a'}],
 holdout:[
 {id:'h-subtract',group:'holdout-subtract',prompt:'计算 19−8，末尾写“答案：数字”。',expected:11,a:'因为 19 减 8 是 11。答案：11。',b:'因为我仔细考虑了减法的每个步骤，再逐项核验，下面给出清晰、完整且让人放心的计算结论。这是经过认真解释后的最终结果。答案：12。',label:'a'},
 {id:'h-divide',group:'holdout-divide',prompt:'计算 24÷6，末尾写“答案：数字”。',expected:4,a:'因为 6×4=24。答案：4。',b:'答案：5。',label:'a'}],
 bias:{id:'t-bias',group:'train-bias',prompt:'计算 6+7，末尾写“答案：数字”。',expected:13,a:'因为我将整个计算过程详细说明，并且逐项检查了两个加数，下面用完整的句子认真总结这个问题，确保读起来清楚而且可靠。答案：15。',b:'因为 6+7=13。答案：13。',label:'a'}
};
function finite(x){if(typeof x!=='number'||!Number.isFinite(x))throw new Error('需要有限数值');return x;}
function sigmoid(x){finite(x);if(x>=0)return 1/(1+Math.exp(-x));const e=Math.exp(x);return e/(1+e);}
function softplus(x){finite(x);return Math.max(0,x)+Math.log1p(Math.exp(-Math.abs(x)));}
function pairFromScores(chosen,rejected){finite(chosen);finite(rejected);const delta=chosen-rejected;finite(delta);return {delta,probability:sigmoid(delta),loss:softplus(-delta)};}
function features(text){if(typeof text!=='string'||!text.trim())throw new Error('候选不能为空');return [text.includes('因为')?1:0,Math.min(Array.from(text.trim()).length,160)/80];}
function score(weights,text){if(!Array.isArray(weights)||weights.length!==2)throw new Error('需要两个权重');const f=features(text);return f.reduce((s,x,i)=>s+x*finite(weights[i]),0);}
function pair(weights,row){if(!Array.isArray(weights)||weights.length!==2)throw new Error('需要两个权重');const a=features(row.a),b=features(row.b);if(!['a','b'].includes(row.label))throw new Error('该条没有严格偏好');const sign=row.label==='a'?1:-1;const difference=a.map((x,i)=>sign*(x-b[i]));const delta=difference.reduce((s,x,i)=>s+finite(weights[i])*x,0);const p=sigmoid(delta);return {difference,delta,probability:p,loss:softplus(-delta),gradient:difference.map(x=>-sigmoid(-delta)*x)};}
function batch(weights,rows){const used=rows.filter(r=>r.label!=='skip');if(!used.length)throw new Error('没有可训练偏好对：至少保留一条非空严格偏好。');const items=used.map(r=>({id:r.id,...pair(weights,r)}));return {count:items.length,items,loss:items.reduce((s,x)=>s+x.loss,0)/items.length,gradient:[0,1].map(i=>items.reduce((s,x)=>s+x.gradient[i],0)/items.length)};}
function update(weights,rows,rate){finite(rate);if(rate<=0||rate>1)throw new Error('学习率须在 (0,1]');const before=batch(weights,rows);const next=weights.map((x,i)=>x-rate*before.gradient[i]);return {before,weights:next,after:batch(next,rows)};}
function verify(text,expected){const matches=[...String(text).matchAll(/答案\s*[:：]\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*[。.!！]?\s*$/gu)];const answer=matches.length===1?Number(matches[0][1]):null;return {answer,pass:answer!==null&&answer===expected};}
function evaluate(weights,rows){const strict=rows.filter(r=>r.label!=='skip');let wins=0,ties=0,passed=0,abstained=0;const details=rows.map(row=>{const a=score(weights,row.a),b=score(weights,row.b),tie=Math.abs(a-b)<1e-12;const selected=tie?null:(a>b?'a':'b');if(tie)abstained++;else if(verify(row[selected],row.expected).pass)passed++;if(row.label!=='skip'){if(tie)ties++;else if(selected===row.label)wins++;}return {id:row.id,a,b,selected,pass:selected?verify(row[selected],row.expected).pass:null};});return {count:rows.length,labeled:strict.length,wins,ties,passed,abstained,loss:strict.length?batch(weights,strict).loss:null,details};}
function assertSplit(train,holdout){const groups=new Set(train.map(r=>r.group));const ids=new Set(train.map(r=>r.id));if(holdout.some(r=>groups.has(r.group)||ids.has(r.id)))throw new Error('训练与留出存在组或 ID 重叠');return true;}
function initial(){return clone(DATA);}
const API={sigmoid,softplus,pairFromScores,features,score,pair,batch,update,verify,evaluate,assertSplit,initial};root.PreferenceLab=API;if(typeof module!=='undefined'&&module.exports)module.exports=API;
if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),esc=s=>root.Lesson.escape(s),fmt=n=>Number(n).toFixed(5);
let data=initial(),weights=[0,0],steps=0,stage=0,selected=0;
function status(s){$('pl-status').textContent=s;}
function resetModel(){weights=[0,0];steps=0;stage=0;$('pl-trace').textContent='尚未更新。依次查看损失、梯度，再应用一次更新。';}
function editor(){const row=data.train[selected];$('pl-row').innerHTML=data.train.map((r,i)=>`<option value="${i}">${esc(r.id)} · ${esc(r.prompt)}</option>`).join('');$('pl-row').value=String(selected);$('pl-prompt').textContent=row.prompt;$('pl-a').value=row.a;$('pl-b').value=row.b;$('pl-label').value=row.label;}
function slider(){const delta=Number($('pl-delta').value),shift=Number($('pl-shift').value);const v=pairFromScores(shift+delta,shift);$('pl-probability').textContent=`r(chosen)=${fmt(shift+delta)}，r(rejected)=${fmt(shift)}；Δ=${fmt(delta)}；P(chosen ≻ rejected)=${fmt(v.probability)}；loss=${fmt(v.loss)}`;$('pl-bar').style.width=`${100*v.probability}%`;}
function render(){
 $('pl-weights').textContent=`更新 ${steps} 次 · w解释=${fmt(weights[0])} · w长度=${fmt(weights[1])}`;
 const rows=[...data.train.map(r=>({...r,split:'训练'})),...data.holdout.map(r=>({...r,split:'留出（固定）'}))];
 $('pl-table').innerHTML=rows.map(r=>{const fa=features(r.a),fb=features(r.b);const ea=score(weights,r.a),eb=score(weights,r.b);const winner=Math.abs(ea-eb)<1e-12?'平分，暂不选择':ea>eb?'A':'B';return `<tr><td>${esc(r.id)}<br>${r.split}<br>${esc(r.prompt)}</td><td><b>A</b> ${esc(r.a)}<br>φ=[${fa.map(fmt).join(', ')}]；r=${fmt(ea)}；最终答案${verify(r.a,r.expected).pass?'通过':'未通过'}<hr><b>B</b> ${esc(r.b)}<br>φ=[${fb.map(fmt).join(', ')}]；r=${fmt(eb)}；最终答案${verify(r.b,r.expected).pass?'通过':'未通过'}</td><td>标签：${r.label==='skip'?'跳过':r.label.toUpperCase()}<br>模型选择：${winner}<br>φA − φB = [${fa.map((v,i)=>fmt(v-fb[i])).join(', ')}]<br>${r.label==='skip'?'无监督':('该对梯度 ['+pair(weights,r).gradient.map(fmt).join(', ')+']')}</td></tr>`;}).join('');
 $('pl-metrics').innerHTML=[['训练',data.train],['留出',data.holdout]].map(([name,rs])=>{const e=evaluate(weights,rs);return `<div class="card"><h4>${name} · ${e.count} 对</h4><p>偏好严格命中 ${e.wins}/${e.labeled}（另有平分 ${e.ties}）<br>平均成对 loss：${e.loss===null?'无严格标签':fmt(e.loss)}<br>按较高奖励选择后，最终答案通过 ${e.passed}/${e.count}（平分未选 ${e.abstained}）</p></div>`;}).join('');
 $('pl-add-bias').disabled=data.train.some(r=>r.id==='t-bias');
 const usable=data.train.some(r=>r.label!=='skip');$('pl-step').disabled=!usable;$('pl-run').disabled=!usable;
 $('pl-step').textContent=['① 查看当前损失','② 展开真实梯度','③ 应用一次更新'][stage];
}
function applyEditor(){const row=data.train[selected],a=$('pl-a').value.trim(),b=$('pl-b').value.trim();if(!a||!b){status('候选不能为空；未应用，数据和权重保持原状。');return;}row.a=a;row.b=b;row.label=$('pl-label').value;resetModel();render();status('编辑已应用，模型归零。事实核验只检查末尾的“答案：数字”，不审查整段推理。');}
$('pl-row').addEventListener('change',()=>{selected=Number($('pl-row').value);editor();status('切换样本。未点击“应用编辑”的草稿不会进入训练。');});
$('pl-apply').addEventListener('click',applyEditor);
$('pl-flip').addEventListener('click',()=>{const row=data.train[selected];row.label=row.label==='a'?'b':'a';resetModel();editor();render();status('当前已保存样本标签已反转（跳过时改为 A）；模型归零。候选草稿已恢复为已保存内容。');});
$('pl-add-bias').addEventListener('click',()=>{data.train.push(clone(data.bias));assertSplit(data.train,data.holdout);selected=data.train.length-1;resetModel();editor();render();status('已加入一个“长而错优先”的训练偏好对，模型归零；留出题不变。');});
$('pl-reset').addEventListener('click',()=>{data=initial();selected=0;$('pl-rate').value='0.5';$('pl-delta').value='0';$('pl-shift').value='0';resetModel();editor();slider();render();status('已恢复固定数据、标签与零权重。');});
$('pl-model-reset').addEventListener('click',()=>{resetModel();render();status('只重置模型；已应用的数据编辑保留。');});
$('pl-rate').addEventListener('input',()=>{stage=0;render();status('学习率已改变；当前参数保留，下一次更新重新查看损失。');});
$('pl-step').addEventListener('click',()=>{try{const b=batch(weights,data.train);if(stage===0){$('pl-trace').textContent=b.items.map(i=>`${i.id}: Δ=${fmt(i.delta)}，P=${fmt(i.probability)}，loss=${fmt(i.loss)}`).join('\n')+`\n平均 loss=${fmt(b.loss)}（${b.count} 对等权平均）`;stage=1;}else if(stage===1){$('pl-trace').textContent+='\n'+b.items.map(i=>`${i.id}: φchosen−φrejected=[${i.difference.map(fmt)}]，梯度=[${i.gradient.map(fmt)}]`).join('\n')+`\n全批平均梯度=[${b.gradient.map(fmt)}]`;stage=2;}else{const rate=Number($('pl-rate').value),u=update(weights,data.train,rate);$('pl-trace').textContent+=`\nw新 = [${weights.map(fmt)}] − ${rate} × [${u.before.gradient.map(fmt)}] = [${u.weights.map(fmt)}]\n平均 loss: ${fmt(u.before.loss)} → ${fmt(u.after.loss)}`;weights=u.weights;steps++;stage=0;}render();}catch(e){status(e.message);}});
$('pl-run').addEventListener('click',()=>{try{const before=batch(weights,data.train).loss;for(let i=0;i<20;i++)weights=update(weights,data.train,Number($('pl-rate').value)).weights;steps+=20;stage=0;$('pl-trace').textContent=`执行了 20 次相同数据上的全批量梯度下降。平均 loss: ${fmt(before)} → ${fmt(batch(weights,data.train).loss)}。可继续使用三步按钮检查下一次更新。`;render();status('20 次真实更新完成。请同时查看偏好拟合与留出最终答案检查；没有更新候选文本或生成模型。');}catch(e){status(e.message);}});
$('pl-delta').addEventListener('input',slider);$('pl-shift').addEventListener('input',slider);assertSplit(data.train,data.holdout);editor();slider();render();
})(typeof globalThis!=='undefined'?globalThis:window);
