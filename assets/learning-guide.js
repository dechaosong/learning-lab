(function(root){
'use strict';
const GROUPS=Object.freeze({
 algebra:{title:'代数',links:[{href:'math-notation.html',label:'M.01：函数、下标与求和'},{href:'linear-regression.html',label:'A.01：乘加与函数的本地解释'}],advanced:[{href:'vectors-geometry.html',label:'M.02：向量、范数与点积'},{href:'derivatives-gradients.html',label:'M.04：导数、偏导与梯度'},{href:'chain-rule-jacobian.html',label:'M.05：链式法则、Jacobian与累加'}],tip:'先回补两题直接涉及的代入、均值与先乘后加；这两题没有检验求导。'},
 probability:{title:'概率',links:[{href:'probability-bayes.html',label:'M.06：条件概率、独立与Bayes'},{href:'language-model-probability.html',label:'D.02：条件概率、计数与序列概率'},{href:'recommendation-feedback.html',label:'C.01：曝光与反馈分母'}],advanced:[{href:'random-variables-moments.html',label:'M.07：期望、方差与协方差'},{href:'statistical-evidence.html',label:'M.12：区间、重抽与实验检验'}],tip:'先圈定条件下的样本集合，再数分子和分母；这两题没有检验统计推断。'},
 matrix:{title:'矩阵',links:[{href:'vectors-geometry.html',label:'M.02：向量与点积'},{href:'matrix-shapes.html',label:'M.03：矩阵乘法、转置与轴'}],advanced:[{href:'text-representations.html',label:'D.04：文本向量与余弦'},{href:'attention.html',label:'D.05：Attention逐行乘加'},{href:'low-rank-svd.html',label:'M.10：投影、秩、SVD与低秩近似'}],tip:'点积先逐项相乘再相加，矩阵乘法先写行列数与内维；这两题没有检验SVD。'},
 code:{title:'代码',links:[{href:'learning-guide.html#code-check',label:'本页代码组：索引、共享列表与复制'},{href:'https://docs.python.org/3/tutorial/introduction.html#lists',label:'Python官方列表教程：逐行核对赋值与索引'},{href:'environment-setup.html',label:'0.03 实验环境、张量轴与框架梯度'}],tip:'先跟踪索引和变量指向；本页解释两题的列表规则，官方教程继续补语法。'}
});
const QUESTIONS=Object.freeze([
{id:'guide-a1',group:'algebra',type:'number',answer:7,explanation:'2×3+1=7；先做乘法，再加截距。'},
{id:'guide-a2',group:'algebra',type:'number',answer:4,explanation:'(2+4+6)/3=4；均值的分母是三个样本。'},
{id:'guide-p1',group:'probability',type:'number',answer:.75,explanation:'只在4次曝光中数点击：3/4=0.75。'},
{id:'guide-p2',group:'probability',type:'number',answer:.4,explanation:'条件限定在5本薄书内，其中2本科普：2/5=0.4。'},
{id:'guide-m1',group:'matrix',type:'number',answer:11,explanation:'[1,2]·[3,4]=1×3+2×4=11。'},
{id:'guide-m2',group:'matrix',type:'choice',answer:'2x4',explanation:'(2×3)(3×4)的内维3相同，结果保留外维2×4。'},
{id:'guide-c1',group:'code',type:'number',answer:5,explanation:'Python列表从0起：下标0为3，下标1为5，下标2为8。'},
{id:'guide-c2',group:'code',type:'choice',answer:'shared',explanation:'b=a把同一个列表绑定到两个名字；b[0]=9后a[0]也是9。复制可用a.copy()，本例为一层列表。'}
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
    "why": "先建立可手算模型，再固定数据与评估，连通求导、训练循环与优化器。实现层以B.14训练诊断收尾，先按章内入口回补B.04–B.08与M.14；概念阅读仍可直接进入。",
    "path": [
      [
        "environment-setup.html",
        "0.03 代码桥接（做Python实操前）"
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
        "A.05 Softmax与交叉熵"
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
        "A.12 降维与PCA"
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
        "B.10 Momentum与Nesterov（优化器扩展）"
      ],
      [
        "adaptive-optimizers.html",
        "B.11 自适应优化器（先回补M.13/M.14）"
      ],
      [
        "initialization-gradients.html",
        "B.06 初始化与梯度稳定性"
      ],
      [
        "curvature-hessian.html",
        "M.11 曲率与Hessian（按需回补）"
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
        "M.08 似然与MAP（按需回补）"
      ],
      [
        "entropy-cross-entropy-kl.html",
        "M.09 熵、交叉熵与KL（按需回补）"
      ],
      [
        "embeddings-representation.html",
        "B.09 Embedding与表示学习"
      ],
      [
        "convolutional-networks.html",
        "B.12 卷积网络"
      ],
      [
        "recurrent-networks.html",
        "B.13 RNN与门控网络"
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
function grade(id,raw){const q=QUESTIONS.find(x=>x.id===id);if(!q)throw Error('未知自测题');const value=typeof raw==='string'?raw.trim():'';if(!value)return {status:'pending',correct:false,message:'尚未提交有效答案；可以稍后再做，也可以跳过这一组。'};let correct=false;if(q.type==='number'){if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)||!Number.isFinite(Number(value)))return {status:'incorrect',correct:false,message:'请输入有限的十进制数值。'+q.explanation};correct=Math.abs(Number(value)-q.answer)<=.001;}else correct=value===q.answer;return {status:correct?'correct':'incorrect',correct,message:(correct?'当前回答正确。':'这题建议回补。')+q.explanation};}
function summarize(records={}){if(!records||typeof records!=='object'||Array.isArray(records))throw Error('答题状态须为对象');const groups={};Object.keys(GROUPS).forEach(group=>{const qs=QUESTIONS.filter(q=>q.group===group),states=qs.map(q=>{const status=records[q.id]||'pending';if(!['pending','correct','incorrect','skipped'].includes(status))throw Error('非法答题状态');return status;});groups[group]={total:qs.length,correct:states.filter(s=>s==='correct').length,incorrect:states.filter(s=>s==='incorrect').length,pending:states.filter(s=>s==='pending').length,skipped:states.filter(s=>s==='skipped').length};});return groups;}
function recommend({goal='llm',depth='concept',records={}}={}){if(!Object.hasOwn(ROUTES,goal)||!Object.hasOwn(DEPTHS,depth))throw Error('请选择有效目标与深度');const groups=summarize(records),numericReady=['algebra','probability','matrix'].every(g=>groups[g].correct===2),codeReady=groups.code.correct===2;let suggested=depth;if(depth==='calculation'&&!numericReady||depth==='implementation'&&!numericReady)suggested='concept';else if(depth==='implementation'&&!codeReady)suggested='calculation';const required=depth==='concept'?[]:depth==='calculation'?['algebra','probability','matrix']:Object.keys(GROUPS);const review=Object.keys(GROUPS).filter(g=>groups[g].correct<2);const reasons=Object.keys(GROUPS).map(g=>GROUPS[g].title+'：当前正确 '+groups[g].correct+'/2，答错 '+groups[g].incorrect+'，未答 '+groups[g].pending+'，跳过 '+groups[g].skipped+'。');return {goal,depth,suggested,route:ROUTES[goal],groups,review,required,reasons,rule:'概念层不设自测门槛；手算层看代数/概率/矩阵各2题；实现层再看代码2题。任何组未满2题只建议回补，不阻止进入课程。'};}
function previewHref(href,preview){if(!preview||!href.match(/^[^:#?]+\.html(?:[?#]|$)/))return href;const [base,...hash]=href.split('#'),parts=base.split('?'),query=new URLSearchParams(parts[1]||'');query.set('preview','1');return parts[0]+'?'+query.toString()+(hash.length?'#'+hash.join('#'):'');}
const api={GROUPS,QUESTIONS,ROUTES,DEPTHS,grade,summarize,recommend,previewHref};root.LearningGuide=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;if(typeof document==='undefined')return;
const $=id=>document.getElementById(id);if(!$('guideGoal'))return;const text=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;return e;};const preview=new URLSearchParams(root.location.search).get('preview')==='1';let records={};
document.querySelectorAll('a[href]').forEach(a=>{a.setAttribute('href',previewHref(a.getAttribute('href'),preview));});
function invalidate(message='答题或目标已改变，旧建议已隐藏；请重新生成。'){$('guidePlan').hidden=true;$('guidePlan').replaceChildren();$('guideNotice').textContent=message;}
function updateSummary(){const groups=summarize(records);$('guideSummary').replaceChildren(...Object.entries(groups).map(([id,g])=>{const e=text('li',GROUPS[id].title+'：当前正确 '+g.correct+'/2，答错 '+g.incorrect+'，未答 '+g.pending+'，跳过 '+g.skipped);return e;}));}
function clearFeedback(form){const out=form.querySelector('.feedback');out.textContent='';out.removeAttribute('data-state');out.classList.remove('correct','incorrect');}
QUESTIONS.forEach(q=>{const form=$(q.id);const read=()=>q.type==='choice'?(form.querySelector('input:checked')||{}).value||'':form.querySelector('input').value;form.addEventListener('submit',()=>{const r=grade(q.id,read());records[q.id]=r.status;invalidate('当前提交已纳入自测统计；请重新生成建议。');updateSummary();});form.querySelectorAll('input').forEach(input=>input.addEventListener(q.type==='choice'?'change':'input',()=>{records[q.id]='pending';clearFeedback(form);invalidate();updateSummary();}));});
document.querySelectorAll('[data-skip-group]').forEach(button=>button.addEventListener('click',()=>{const group=button.dataset.skipGroup;QUESTIONS.filter(q=>q.group===group).forEach(q=>{const form=$(q.id);form.reset();clearFeedback(form);records[q.id]='skipped';});invalidate('已跳过'+GROUPS[group].title+'；没有按答错处理，随时可以重做。');updateSummary();}));
['guideGoal','guideDepth','knowRec','knowGeneration','knowPython'].forEach(id=>$(id).addEventListener('change',()=>invalidate()));
function link(href,label){
  const match=label.match(/^(?:本页\s*)?([A-Z0-9]\.(?:P\d|\d{2}))\b/);
  const catalog=root.COURSE;
  if(match&&catalog){
    const entries=[...(catalog.guides||[]),...(catalog.mathematicsPages||[]),...(catalog.projects||[]),...(catalog.modules||[]).flatMap(m=>m.chapters)];
    const chapter=entries.find(c=>c.code===match[1]);
    if(chapter&&chapter.status!=='ready')return text('span',label+' · '+(chapter.status==='building'?'制作与验收中':'规划中'));
  }
  const a=text('a',label);a.href=previewHref(href,preview);return a;
}
function showCopy() {
  const a = [2,1];
  const b = $('guideCopy').value === 'copy' ? a.slice() : a;
  b[0] = 9;
  $('guideCopyResult').textContent = `执行 b[0] = 9 后，a → [${a}]，b → [${b}]。` +
    (a === b ? '两个名字共用同一个列表。' : '复制后有两个外层列表，只有 b 的第一项被改写。');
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
  if (suggested !== depth) holder.append(text('p','先做下方的回补练习，之后可以切回自己选的深度。'));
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
    holder.append(list,text('p','通用基础清单跨越多篇，单章页底按所属篇翻页。'));
  }
  if (review.length) {
    holder.append(text('h4','按本次答案回补'));
    for (const group of review) {
      const g = GROUPS[group];
      const p = text('p',g.title+(required.includes(group)?'（所选深度建议）':'（可选回顾）')+' '+g.tip+' ');
      g.links.forEach((l,i)=>{if(i)p.append(document.createTextNode(' · '));p.append(link(l.href,l.label));});
      holder.append(p);
      if (g.advanced) {
        const more = text('p','后续按章内先修扩展（不由这两题判定） ');
        g.advanced.forEach((l,i)=>{if(i)more.append(document.createTextNode(' · '));more.append(link(l.href,l.label));});
        holder.append(more);
      }
    }
  } else {
    holder.append(text('p','8 题覆盖了四项基础。再用上面的领域问题检查自己是否适合跳读。'));
  }
  holder.hidden = false;
  $('guideNotice').textContent = '建议已按当前提交重算。改变答案、基础、目标或深度后请重新生成。';
});
$('guideReset').addEventListener('click', () => {
  QUESTIONS.forEach(q=>{const form=$(q.id);form.reset();clearFeedback(form);});
  records = {};
  $('guideGoal').value = 'llm';
  $('guideDepth').value = 'concept';
  for (const id of ['knowRec','knowGeneration','knowPython']) $(id).checked = false;
  $('guideCopy').value = 'shared';
  showCopy();
  invalidate('本页自测已重置，可直接选择路线或重新做题。');
  updateSummary();
});
updateSummary();
invalidate('先选目标与深度，也可直接生成建议。');
})(typeof globalThis!=='undefined'?globalThis:this);
