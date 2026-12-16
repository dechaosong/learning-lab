(function(){
'use strict';
const panel=document.getElementById('sequenceStateLab');if(!panel)return;
const $=id=>document.getElementById(id),core=window.SequenceState;
const f=x=>Number(x.toFixed(3)).toString(),vector=x=>'['+x.map(f).join(', ')+']';
let count=1;
function matrix(values,x,y,latest){
 return values.flatMap((row,i)=>row.map((value,j)=>`<rect x="${x+j*76}" y="${y+i*48}" width="70" height="42" rx="5" fill="${latest?'#eaf6f2':'#edf2ff'}" stroke="${latest?'#188778':'#3866d9'}"/><text x="${x+j*76+35}" y="${y+i*48+27}" text-anchor="middle">${f(value)}</text>`)).join('');
}
function render(){
 const preset=$('ssPreset').value,a=Number($('ssQuery').value),items=core.tokens(preset),r=core.read(items,count,[a,2-a]);
 $('ssQueryValue').textContent=`q = ${vector([a,2-a])} → φ(q) = ${vector(r.q)}`;
 $('ssStepValue').textContent=`已写入 ${count} / 4 个 token`;
 $('ssPrev').disabled=count===1;$('ssNext').disabled=count===4;
 const tokenBoxes=items.map((item,i)=>`<g opacity="${i<count?1:.42}"><rect class="${i===count-1?'m-alt':'m-box'}" x="${20+i*185}" y="32" width="172" height="84" rx="7"/><text x="${106+i*185}" y="55" text-anchor="middle">token ${i+1}${i>=count?' · 尚未写入':''}</text><text class="m-small" x="${106+i*185}" y="79" text-anchor="middle">φ(k) = ${vector(core.phi(item.key))}</text><text class="m-small" x="${106+i*185}" y="100" text-anchor="middle">v = ${vector(item.value)}</text></g>`).join('');
 $('ssDiagram').innerHTML=`<svg viewBox="0 0 770 420" role="img" aria-labelledby="ssDiagramTitle ssDiagramDesc"><title id="ssDiagramTitle">第 ${count} 步：外积写入、累计状态与 query 读取</title><desc id="ssDiagramDesc">记忆矩阵按行是两个 key 特征，按列是信号与干扰两个 value 分量。只累计前 ${count} 个 token；分母为 ${f(r.denominator)}，输出 ${vector(r.output)}。</desc><defs><marker id="ssArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10" fill="#65788c"/></marker></defs>${tokenBoxes}<path class="m-line" d="M${106+(count-1)*185} 119 V135 H102 V158" marker-end="url(#ssArrow)"/><text x="20" y="182">本次外积 φ(kₜ)vₜᵀ</text>${matrix(r.write,20,196,true)}<text x="188" y="248">累加 →</text><text x="275" y="182">Sₜ：2 行 × 2 列</text>${matrix(r.S,275,196,false)}<text class="m-small" x="348" y="310" text-anchor="middle">列 1 信号 / 列 2 干扰</text><text class="m-small" x="348" y="330" text-anchor="middle">行 1、2：key 特征</text><path class="m-line" d="M431 244 H470" marker-end="url(#ssArrow)"/><rect class="m-warm" x="485" y="168" width="260" height="130" rx="8"/><text x="615" y="193" text-anchor="middle">用当前 φ(q) 读取</text><text x="615" y="221" text-anchor="middle">分子 = ${vector(r.numerator)}</text><text x="615" y="249" text-anchor="middle">zₜ = ${vector(r.z)}</text><text x="615" y="277" text-anchor="middle">分母 φ(q)ᵀzₜ = ${f(r.denominator)}</text><text x="20" y="375">Sₜ 和 zₜ 的格数固定；它们没有逐位置保存原始 KV。</text><text x="20" y="401">每次增加的是一项外积，不是给每个旧 token 再开一个格子。</text></svg>`;
 $('ssWeights').innerHTML=items.map((item,i)=>`<div class="ss-weight" data-future="${i>=count}"><span>token ${i+1}</span><span class="ss-track" aria-hidden="true"><span style="width:${i<count?r.weights[i]*100:0}%"></span></span><span>${i<count?(100*r.weights[i]).toFixed(1)+'% × '+vector(item.value):'未进入因果前缀'}</span></div>`).join('');
 $('ssResult').textContent=`状态读取 ${vector(r.output)} = 显式加权和 ${vector(r.explicit)}。两个分量依次为信号与干扰；这里是 value 坐标，不是词表概率。`;
 $('ssLimit').textContent=preset==='collision'?'同键干扰：所有 key 特征相同，改 query 也无法按位置区分它们。写满后信号只能占 1/4。':preset==='pulse'?'脉冲后都是零 value，但这些 key 仍进入 zₜ：分母变大，信号会被稀释。零 value 不等于忽略这个 token。':'加入干扰后，query 能改变两类 key 的相对权重，却不能把已经合并的每个位置完整还原。切换“同键干扰”再试。';
}
$('ssPreset').addEventListener('change',()=>{count=1;render();});
$('ssQuery').addEventListener('input',render);
$('ssPrev').addEventListener('click',()=>{count--;render();});
$('ssNext').addEventListener('click',()=>{count++;render();});
$('ssReset').addEventListener('click',()=>{count=1;$('ssPreset').value='distractor';$('ssQuery').value='1';render();});
render();
})();
