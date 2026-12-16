(function(){
'use strict';
const panel=document.getElementById('retrievalObjectivesLab');if(!panel)return;
const $=id=>document.getElementById(id),f=x=>Number(x.toFixed(4)).toString();
function render(){
 const r=window.RetrievalObjectives.compare(Number($('roPrior').value)),sequence=$('roMode').value==='sequence';
 const paths=sequence?r.sequencePaths:r.tokenPaths,total=sequence?r.sequence:r.token;
 $('roPriorValue').textContent=`p(A|x) = ${f(r.prior[0])}；p(B|x) = ${f(r.prior[1])}`;
 const y=[105,245],labels=['A','B'];
 const routes=paths.map(path=>`<path d="M295 ${y[path.from]} C355 ${y[path.from]},405 ${y[path.to]},465 ${y[path.to]}" fill="none" stroke="${path.from===path.to?'#3866d9':path.from===0?'#a64204':'#d49a5b'}" stroke-width="${2+path.mass*55}" opacity="${path.from===0&&path.to===1?1:0.65}"/>`).join('');
 const nodes=[0,1].map(t=>[0,1].map(d=>`<rect class="${d===0?'m-box':'m-alt'}" x="${t===0?110:465}" y="${y[d]-40}" width="185" height="80" rx="8"/><text x="${t===0?202:557}" y="${y[d]-12}" text-anchor="middle">文档 ${labels[d]} → y${t+1}</text><text x="${t===0?202:557}" y="${y[d]+15}" text-anchor="middle">条件概率 ${f(r.conditional[d][t])}</text>`).join('')).join('');
 $('roDiagram').innerHTML=`<svg viewBox="0 0 780 410" role="img" aria-labelledby="roDiagramTitle roDiagramDesc"><title id="roDiagramTitle">${sequence?'RAG-Sequence：同一文档贯穿两个目标 token':'RAG-Token：逐位置混合形成四条潜变量路径'}</title><desc id="roDiagramDesc">${paths.map(p=>labels[p.from]+'到'+labels[p.to]+'贡献'+f(p.mass)).join('；')}。总概率 ${f(total)}。</desc><text x="202" y="28" text-anchor="middle">目标第 1 步 y₁</text><text x="557" y="28" text-anchor="middle">目标第 2 步 y₂ | y₁</text>${routes}${nodes}<text class="m-small" x="16" y="102">先验 ${f(r.prior[0])}</text><text class="m-small" x="16" y="242">先验 ${f(r.prior[1])}</text><text class="m-small" x="380" y="310" text-anchor="middle">${sequence?'同一 z，只计一次先验':'z₁、z₂ 各计一次先验'}</text><path class="m-line" d="M650 105 H696 V321 M650 245 H696"/><rect class="m-warm" x="215" y="327" width="445" height="57" rx="8"/><text x="437" y="361" text-anchor="middle">所有路径相加：p(y₁,y₂|x) = ${f(total)}</text><path class="m-line" d="M696 321 V355 H660"/></svg>`;
 $('roResult').textContent=sequence?`先连乘、后混合：${r.prior.map((p,d)=>f(p)+' × '+r.conditional[d].map(f).join(' × ')).join(' + ')} = ${f(total)}。每条路径固定同一文档。`:`先逐 token 混合、再连乘：${r.marginals.map(f).join(' × ')} = ${f(total)}。跨文档路径也有贡献，但没有按正确答案挑选唯一文档。`;
 $('roPaths').innerHTML=paths.map(p=>`<tr class="${p.from===0&&p.to===1?'rag-active-fragment':''}"><td>${labels[p.from]} → ${labels[p.to]}</td><td>${f(p.mass)}</td></tr>`).join('');
 $('roCompare').textContent=`同一组条件概率下，Sequence = ${f(r.sequence)}，Token = ${f(r.token)}。这只是这条目标序列的似然差异，不是两种模型的质量排名。`;
}
$('roMode').addEventListener('change',render);$('roPrior').addEventListener('input',render);
$('roReset').addEventListener('click',()=>{$('roMode').value='sequence';$('roPrior').value='.5';render();});
render();
})();
