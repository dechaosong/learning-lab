(function(root){
'use strict';
const GROUPS=Object.freeze({
  algebra:{
    title:'代数',
    links:[{href:'math-notation.html',label:'M.01：函数、下标与求和'},{href:'linear-regression.html',label:'A.01：线性回归中的乘加与函数'}],
    advanced:[{href:'vectors-geometry.html',label:'M.02：向量、范数与点积'},{href:'derivatives-gradients.html',label:'M.04：导数、偏导与梯度'},{href:'chain-rule-jacobian.html',label:'M.05：链式法则、Jacobian 与累加'}],
    tip:'先巩固这两题涉及的代入、均值与运算顺序（这两题没有检验求导）。'
  },
  probability:{
    title:'概率',
    links:[{href:'probability-bayes.html',label:'M.06：条件概率、独立与贝叶斯公式'},{href:'language-model-probability.html',label:'D.02：条件概率、计数与序列概率'},{href:'recommendation-feedback.html',label:'C.01：曝光与反馈分母'}],
    advanced:[{href:'random-variables-moments.html',label:'M.07：期望、方差与协方差'},{href:'statistical-evidence.html',label:'M.12：置信区间、重抽样与假设检验'}],
    tip:'先圈定条件成立的样本集合，再数清分子与分母（这两题没有检验统计推断）。'
  },
  matrix:{
    title:'矩阵',
    links:[{href:'vectors-geometry.html',label:'M.02：向量与点积'},{href:'matrix-shapes.html',label:'M.03：矩阵乘法、转置与轴'}],
    advanced:[{href:'text-representations.html',label:'D.04：文本向量与余弦相似度'},{href:'attention.html',label:'D.05：注意力（Attention）逐行乘加'},{href:'low-rank-svd.html',label:'M.10：投影、秩、SVD 与低秩近似'}],
    tip:'点积是对应相乘再相加，矩阵乘法先核对行列数与内维是否一致（这两题没有检验 SVD）。'
  },
  code:{
    title:'代码',
    links:[{href:'learning-guide.html#code-check',label:'本页代码组：索引、共享列表与复制'},{href:'https://docs.python.org/3/tutorial/introduction.html#lists',label:'Python 官方列表教程：逐行核对赋值与索引'},{href:'environment-setup.html',label:'0.03 实验环境、张量轴与框架梯度'}],
    tip:'先画图跟踪下标和变量指向；本页先掌握列表规则，完整语法可看官方教程。'
  }
});
const QUESTIONS=Object.freeze([
  {id:'guide-a1',group:'algebra',type:'number',answer:7,explanation:'先做乘法再加截距：2 × 3 + 1 = 7。'},
  {id:'guide-a2',group:'algebra',type:'number',answer:4,explanation:'(2 + 4 + 6) / 3 = 4，均值的分母是样本数 3。'},
  {id:'guide-p1',group:'probability',type:'number',answer:.75,explanation:'只在 4 次已曝光记录里统计点击：3 / 4 = 0.75。'},
  {id:'guide-p2',group:'probability',type:'number',answer:.4,explanation:'条件把范围限定在 5 本薄书内，其中 2 本是科普：2 / 5 = 0.4。'},
  {id:'guide-m1',group:'matrix',type:'number',answer:11,explanation:'对应位置相乘再相加：[1, 2] · [3, 4] = 1 × 3 + 2 × 4 = 11。'},
  {id:'guide-m2',group:'matrix',type:'choice',answer:'2x4',explanation:'(2 × 3) 与 (3 × 4) 的内维 3 相等，结果保留外维 2 × 4。'},
  {id:'guide-c1',group:'code',type:'number',answer:5,explanation:'Python 列表从 0 开始计数：下标 0 是 3，下标 1 是 5，下标 2 是 8。'},
  {id:'guide-c2',group:'code',type:'choice',answer:'shared',explanation:'b = a 让两个变量名指向同一个列表，因此修改 b[0] 后 a[0] 也变成 9；本例可用 b = a.copy() 复制。'}
].map(q=>Object.freeze(q)));
if (typeof module !== 'undefined' && module.exports) {
  require('./curriculum.js');
  require('./study-routes.js');
}
const {routes, href, choices, entry} = root.StudyRoutes;
const goals = {'ml-rec':'recommendation', llm:'llm', llmrec:'llmrec', agent:'agent', systems:'systems'};
const ROUTES=Object.freeze({
  "foundation": {
    "title": "通用机器学习基础",
    "why": "先从可以手算的线性模型起步，再建立数据与实验规范，随后打通反向传播、训练循环与优化器。实现层以 B.14 训练诊断收尾，可按需要回看 B.04–B.08 与 M.14；如果只想先读概念，也可以随时直接进入主线。",
    "path": [
      [
        "environment-setup.html",
        "0.03 实验环境与 Python / PyTorch 入门（运行本地代码前）"
      ],
      [
        "linear-regression.html",
        "A.01 线性回归"
      ],
      [
        "data-experiments.html",
        "A.02 数据、基线与有效实验"
      ],
      [
        "multivariable-regression.html",
        "A.03 多变量回归"
      ],
      [
        "logistic-regression.html",
        "A.04 逻辑回归"
      ],
      [
        "softmax-classification.html",
        "A.05 Softmax 与交叉熵"
      ],
      [
        "classification-metrics.html",
        "A.06 指标、阈值与概率可靠性"
      ],
      [
        "generalization-regularization.html",
        "A.07 泛化与正则化"
      ],
      [
        "error-analysis.html",
        "A.08 错误分析与模型改进"
      ],
      [
        "decision-trees.html",
        "A.09 决策树"
      ],
      [
        "ensemble-learning.html",
        "A.10 集成学习"
      ],
      [
        "clustering.html",
        "A.11 聚类与无标签结构"
      ],
      [
        "pca.html",
        "A.12 降维与 PCA"
      ],
      [
        "neural-networks.html",
        "B.01 神经元与非线性"
      ],
      [
        "backpropagation.html",
        "B.02 计算图与反向传播"
      ],
      [
        "batch-tensors.html",
        "B.03 向量化、张量与批量"
      ],
      [
        "training-loop.html",
        "B.04 完整训练循环与自动微分"
      ],
      [
        "optimizers-learning-rate.html",
        "B.05 优化器与学习率"
      ],
      [
        "momentum-nesterov.html",
        "B.10 Momentum 与 Nesterov（优化器扩展）"
      ],
      [
        "adaptive-optimizers.html",
        "B.11 自适应优化器（可先回补 M.13 / M.14）"
      ],
      [
        "initialization-gradients.html",
        "B.06 初始化与梯度稳定性"
      ],
      [
        "curvature-hessian.html",
        "M.11 曲率与 Hessian（按需回补）"
      ],
      [
        "normalization-residuals.html",
        "B.07 归一化与残差"
      ],
      [
        "deep-generalization.html",
        "B.08 深度网络的泛化"
      ],
      [
        "likelihood-map.html",
        "M.08 似然与 MAP（按需回补）"
      ],
      [
        "entropy-cross-entropy-kl.html",
        "M.09 熵、交叉熵与 KL 散度（按需回补）"
      ],
      [
        "embeddings-representation.html",
        "B.09 Embedding 与表示学习"
      ],
      [
        "convolutional-networks.html",
        "B.12 卷积网络"
      ],
      [
        "recurrent-networks.html",
        "B.13 RNN 与门控网络"
      ],
      [
        "numerical-stability.html",
        "M.14 数值稳定（训练诊断前按需回补）"
      ],
      [
        "training-diagnostics.html",
        "B.14 训练诊断与完整恢复（实现层收尾）"
      ]
    ]
  },
  ...Object.fromEntries(routes.map(plan => [goals[plan.key], {
    title: plan.key === 'ml-rec' ? '机器学习与推荐系统' : plan.label,
    key: plan.key,
    why: plan.summary,
    path: plan.steps.map(step => [href(step, plan.key), step.code + ' ' + (step.routeTitle || step.title)])
  }]))
});
const DEPTHS=Object.freeze({concept:'概念层',calculation:'手算层',implementation:'实现层'});
function grade(id,raw){const q=QUESTIONS.find(x=>x.id===id);if(!q)throw Error('未知自测题');const value=typeof raw==='string'?raw.trim().replace(/\u2212/g,'-'):'';if(!value)return {status:'pending',correct:false,message:'尚未填写答案；可以先跳过这一组，稍后再来作答。'};let correct=false;if(q.type==='number'){if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)||!Number.isFinite(Number(value)))return {status:'incorrect',correct:false,message:'请输入有限的十进制数值。'+q.explanation};correct=Math.abs(Number(value)-q.answer)<=.001;}else correct=value===q.answer;return {status:correct?'correct':'incorrect',correct,message:(correct?'回答正确！':'这道题建议复习一下。')+q.explanation};}
function summarize(records={}){if(!records||typeof records!=='object'||Array.isArray(records))throw Error('答题状态须为对象');const groups={};Object.keys(GROUPS).forEach(group=>{const qs=QUESTIONS.filter(q=>q.group===group),states=qs.map(q=>{const status=records[q.id]||'pending';if(!['pending','correct','incorrect','skipped'].includes(status))throw Error('非法答题状态');return status;});groups[group]={total:qs.length,correct:states.filter(s=>s==='correct').length,incorrect:states.filter(s=>s==='incorrect').length,pending:states.filter(s=>s==='pending').length,skipped:states.filter(s=>s==='skipped').length};});return groups;}
function recommend({goal='llm',depth='concept',records={}}={}){if(!Object.hasOwn(ROUTES,goal)||!Object.hasOwn(DEPTHS,depth))throw Error('请选择有效的学习目标与深度');const groups=summarize(records),numericReady=['algebra','probability','matrix'].every(g=>groups[g].correct===2),codeReady=groups.code.correct===2;let suggested=depth;if(depth==='calculation'&&!numericReady||depth==='implementation'&&!numericReady)suggested='concept';else if(depth==='implementation'&&!codeReady)suggested='calculation';const required=depth==='concept'?[]:depth==='calculation'?['algebra','probability','matrix']:Object.keys(GROUPS);const review=Object.keys(GROUPS).filter(g=>groups[g].correct<2);const reasons=Object.keys(GROUPS).map(g=>GROUPS[g].title+'：当前正确 '+groups[g].correct+'/2，答错 '+groups[g].incorrect+'，未答 '+groups[g].pending+'，跳过 '+groups[g].skipped+'。');return {goal,depth,suggested,route:ROUTES[goal],groups,review,required,reasons,rule:'概念层不设前置门槛；手算层建议先完成代数、概率与矩阵三组；实现层建议再补上代码组。任何一组未满 2 题都只会提示复习入口，不会锁住课程。'};}
function previewHref(href,preview){if(!preview||!href.match(/^[^:#?]+\.html(?:[?#]|$)/))return href;const [base,...hash]=href.split('#'),parts=base.split('?'),query=new URLSearchParams(parts[1]||'');query.set('preview','1');return parts[0]+'?'+query.toString()+(hash.length?'#'+hash.join('#'):'');}
const api={GROUPS,QUESTIONS,ROUTES,DEPTHS,grade,summarize,recommend,previewHref};root.LearningGuide=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;if(typeof document==='undefined')return;
const $=id=>document.getElementById(id);if(!$('guideGoal'))return;const text=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;return e;};const preview=new URLSearchParams(root.location.search).get('preview')==='1';let records={};
document.querySelectorAll('a[href]').forEach(a=>{a.setAttribute('href',previewHref(a.getAttribute('href'),preview));});
function invalidate(message='答案或目标已更新，请重新点击生成建议。'){$('guidePlan').hidden=true;$('guidePlan').replaceChildren();$('guideNotice').textContent=message;}
function updateSummary(){const groups=summarize(records);$('guideSummary').replaceChildren(...Object.entries(groups).map(([id,g])=>{const e=text('li',GROUPS[id].title+'：当前正确 '+g.correct+'/2，答错 '+g.incorrect+'，未答 '+g.pending+'，跳过 '+g.skipped);return e;}));}
function clearFeedback(form){const out=form.querySelector('.feedback');out.textContent='';out.removeAttribute('data-state');out.classList.remove('correct','incorrect');}
QUESTIONS.forEach(q=>{const form=$(q.id);const read=()=>q.type==='choice'?(form.querySelector('input:checked')||{}).value||'':form.querySelector('input').value;form.addEventListener('submit',()=>{const r=grade(q.id,read());records[q.id]=r.status;invalidate('本题结果已计入自测统计，请点击重新生成建议。');updateSummary();});form.querySelectorAll('input').forEach(input=>input.addEventListener(q.type==='choice'?'change':'input',()=>{records[q.id]='pending';clearFeedback(form);invalidate();updateSummary();}));});
document.querySelectorAll('[data-skip-group]').forEach(button=>button.addEventListener('click',()=>{const group=button.dataset.skipGroup;QUESTIONS.filter(q=>q.group===group).forEach(q=>{const form=$(q.id);form.reset();clearFeedback(form);records[q.id]='skipped';});invalidate('已跳过'+GROUPS[group].title+'组（不按答错计算），随时可以回来重做。');updateSummary();}));
['guideGoal','guideDepth','knowRec','knowGeneration','knowPython'].forEach(id=>$(id).addEventListener('change',()=>invalidate()));
function link(href,label){
  const match=label.match(/^(?:本页\s*)?([A-Z0-9]\.(?:P\d|\d{2}))\b/);
  const catalog=root.COURSE;
  if(match&&catalog){
    const entries=[...(catalog.guides||[]),...(catalog.mathematicsPages||[]),...(catalog.projects||[]),...(catalog.modules||[]).flatMap(m=>m.chapters)];
    const chapter=entries.find(c=>c.code===match[1]);
    if(chapter&&chapter.status!=='ready')return text('span',label+' · '+(chapter.status==='building'?'制作中':'规划中'));
  }
  const a=text('a',label);a.href=previewHref(href,preview);return a;
}
function showCopy() {
  const a = [2,1];
  const b = $('guideCopy').value === 'copy' ? a.slice() : a;
  b[0] = 9;
  $('guideCopyResult').textContent = `执行 b[0] = 9 后，a → [${a.join(', ')}]，b → [${b.join(', ')}]。` +
    (a === b ? '两个变量名指向同一个列表。' : '复制后得到两个独立的外层列表，只有 b 的第一项被修改。');
}
$('guideCopy').addEventListener('change',showCopy);
showCopy();

$('guideRecommend').addEventListener('click', () => {
  const result = recommend({goal:$('guideGoal').value, depth:$('guideDepth').value, records});
  const {route, suggested, depth, review, required} = result;
  const holder = $('guidePlan');
  holder.replaceChildren(text('h3',route.title+' · 建议先读'+DEPTHS[suggested]),text('p',route.why));
  if (route.key) {
    const {step, task, links} = entry(route.key,choices(document));
    const first = text('p',task+' ');
    first.append(link(href(step,route.key), '从 '+step.code+' 开始'));
    holder.append(first);
    const hints = text('ul','');
    for (const item of links) {
      const li = text('li','');
      li.append(link(href(item.step,item.key),item.step.code+' '+item.label));
      hints.append(li);
    }
    holder.append(hints);
  }
  const reasons = text('ul','');
  result.reasons.forEach(reason => reasons.append(text('li',reason)));
  holder.append(reasons,text('p',result.rule));
  if (suggested !== depth) holder.append(text('p','可以先按下方入口补一补基础，之后随时切回你原本选择的深度。'));
  const list = text('ol','');
  for (const [url,label] of route.path) {
    const li = text('li','');
    li.append(link(url,label));
    list.append(li);
  }
  if (route.key) {
    const details = text('details','');
    details.append(text('summary','展开完整路线，按课号跳转'),list);
    holder.append(details);
  } else {
    holder.append(list,text('p','通用基础清单跨越多个篇章，单章页底的翻页按钮按各自所属篇章跳转。'));
  }
  if (review.length) {
    holder.append(text('h4','按本次答题推荐的复习入口'));
    for (const group of review) {
      const g = GROUPS[group];
      const p = text('p',g.title+(required.includes(group)?'（所选深度建议复习）':'（可选回顾）')+'：'+g.tip+' ');
      g.links.forEach((l,i)=>{if(i)p.append(document.createTextNode(' · '));p.append(link(l.href,l.label));});
      holder.append(p);
      if (g.advanced) {
        const more = text('p','后续按章节需要再扩展（不由这两题判定）：');
        g.advanced.forEach((l,i)=>{if(i)more.append(document.createTextNode(' · '));more.append(link(l.href,l.label));});
        holder.append(more);
      }
    }
  } else {
    holder.append(text('p','8 道基础自测题已全部答对！接下来可以用上方的四道深度学习进阶题，决定是否跳读基础章节。'));
  }
  holder.hidden = false;
  $('guideNotice').textContent = '已按当前选择生成学习建议；修改答案、基础或目标后可重新生成。';
});
$('guideReset').addEventListener('click', () => {
  QUESTIONS.forEach(q=>{const form=$(q.id);form.reset();clearFeedback(form);});
  records = {};
  $('guideGoal').value = 'llm';
  $('guideDepth').value = 'concept';
  for (const id of ['knowRec','knowGeneration','knowPython']) $(id).checked = false;
  $('guideCopy').value = 'shared';
  showCopy();
  invalidate('本页自测和选项已重置，可以直接选择路线或重新作答。');
  updateSummary();
});
updateSummary();
invalidate('先选择学习目标和深度，也可以直接点击生成建议。');
})(typeof globalThis!=='undefined'?globalThis:this);
