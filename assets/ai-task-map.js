(function(root){
'use strict';
const AXES=Object.freeze({
  input:{numbers:'数值特征（温度 / 活动 / 库存）',vectors:'无类别标签的书籍向量',text:'文本序列',context:'请求、用户历史与候选信息',state:'环境状态与当前观察'},
  goal:{value:'预测一个数值',cluster:'把样本分成若干簇',next:'预测下一个 Token',click:'预测点击概率',answer:'生成文字回答',act:'选择并执行动作',rule:'执行固定规则'},
  feedback:{label:'已有目标标签',structure:'距离或结构目标',self:'从原始数据构造目标',reward:'动作后的环境奖励',none:'本次没有训练反馈'},
  phase:{train:'训练：更新参数或聚类中心',infer:'推理：参数保持固定',rule:'规则执行：不涉及学习模型'}
});
const CASES=Object.freeze([
  {
    id:'regression',
    title:'销量回归：离线拟合',
    text:'给定过去的温度、门店活动强度和实际销量，线性模型反复预测销量，并用预测值与实际销量的平方差更新权重。请只针对这里的拟合阶段做判断。',
    input:'numbers',goal:'value',feedback:'label',phase:'train',
    domains:['AI','ML','回归'],
    flow:['读取数值特征与历史实际销量','计算预测销量','对照实际销量计算平方误差','根据误差更新权重，随后在独立数据上评估'],
    why:['输入是有明确单位的数值特征。','希望预测的是一个具体销量数值，而不是类别或文字。','历史实际销量就是观测标签，标签不必由人工逐条手写。','这里明确根据误差更新权重，属于监督学习训练阶段。']
  },
  {
    id:'clusters',
    title:'书籍分组：K-means 聚类',
    text:'把每本书的两维特征向量交给 K-means（K 均值聚类），不提供任何预先定义的类别或点击标签。算法按到聚类中心的距离给书分组，再更新中心位置以缩小各组内部的平方距离。',
    input:'vectors',goal:'cluster',feedback:'structure',phase:'train',
    domains:['AI','ML','无监督学习','可用作推荐组件'],
    flow:['读取没有类别标签的书籍向量','按距离把每本书分配到最近的中心','计算组内平方距离这一结构目标','根据分组结果更新聚类中心'],
    why:['输入是没有预设类别标签的书籍特征向量。','输出是数据驱动形成的簇编号，不是人工预先定好的类别。','没有类别标签不代表没有目标——组内距离就是明确的优化目标。','不断更新聚类中心属于拟合阶段；用固定中心给新书分组才是推理。']
  },
  {
    id:'language-training',
    title:'小语言模型：下一 Token 训练',
    text:'把原文“春 风 来”切分为 Token，用“春”预测“风”、用“春 风”预测“来”；多层 Transformer 模型根据目标 Token 的预测概率计算负对数损失，并更新全部权重。',
    input:'text',goal:'next',feedback:'self',phase:'train',
    domains:['AI','ML','DL','语言模型'],
    flow:['从原文自动切出前缀与下一个 Token 目标','Transformer 计算下一个 Token 的概率分布','对照真实下一个 Token 计算负对数损失','反向传播梯度并更新模型权重'],
    why:['输入是文本前缀组成的 Token 序列。','训练目标是预测下一个 Token 的条件概率分布。','预测目标直接取自原始文本，自监督学习同样有清晰的目标与损失。','多层神经网络在更新权重，属于深度学习训练。']
  },
  {
    id:'click-training',
    title:'深度推荐：点击预测训练',
    text:'整理每次曝光时的请求、用户历史和候选书籍属性，把已经成熟的点击记录（0 或 1）作为标签。多层感知机（MLP）输出点击概率，并用二元交叉熵更新参数；这里没有按长期奖励做策略更新。',
    input:'context',goal:'click',feedback:'label',phase:'train',
    domains:['AI','ML','DL','推荐'],
    flow:['整理每次曝光对应的请求、历史、候选特征与点击标签','MLP 计算每条曝光的点击概率','对照 0/1 点击标签计算二元交叉熵损失','更新预测器权重，并用独立切分的数据做检验'],
    why:['输入包含请求、用户历史和候选属性等上下文信息。','输出是服务于排序的点击概率，而不是直接学习环境动作策略。','点击标签来自历史观测日志，属于监督信号，并不会自动变成强化学习。','这里明确用交叉熵损失更新了预测模型参数。']
  },
  {
    id:'llm-answer',
    title:'固定参数的语言模型：带示例回答',
    text:'已经训练好的对话语言模型读入用户问题和两条示例，保持参数不变，逐个 Token 生成回答。虽然对话上下文在不断变长，但过程中没有优化器、梯度更新或奖励训练。',
    input:'text',goal:'answer',feedback:'none',phase:'infer',
    domains:['AI','ML 模型的使用','DL 模型的使用','LLM 应用'],
    flow:['把用户问题与示例拼接为当前文本上下文','参数固定的模型计算下一个 Token 的概率分布','按规则选出下一个 Token 并追加到上下文末尾','遇到结束条件后返回完整回答，模型参数未变'],
    why:['问题和示例都以文本形式放进了输入上下文。','从整段任务看，目标是生成一段回答（底层则是逐 Token 预测）。','本次推理没有训练反馈，但模型在上线前早已完成训练。','上下文变长属于推理时的输入变化，并不等同于微调权重。']
  },
  {
    id:'tool-agent',
    title:'书店推荐助手：工具调用循环',
    text:'参数固定的对话模型观察用户请求和目录工具的返回结果，建议下一次只读查询；程序（控制器）负责执行查询并核对结果，再决定继续查询还是回复读者。整个过程不会根据本次成败更新模型权重。',
    input:'state',goal:'act',feedback:'none',phase:'infer',
    domains:['AI 系统','LLM 应用','Agent','推荐'],
    flow:['读取当前任务状态与已返回的工具观察','固定参数的模型提出工具调用建议与参数','控制器执行只读查询并核对返回结果','更新任务状态并继续决策，模型权重保持不变'],
    why:['这一步的输入是当前的任务状态和工具回执。','系统不只是输出一段文字，而是在选择动作并核验外部结果。','工具成功或失败只是新的观察信息，没有被用来更新模型参数。','Agent 可以基于固定参数的模型运行，调用工具不等于强化学习。']
  },
  {
    id:'rl-policy',
    title:'网格导航：策略训练',
    text:'机器人在教学网格中读取当前位置，从上、下、左、右中选择移动方向，并在移动后获得到达终点的奖励或步数代价。系统收集完整轨迹并更新策略参数，以提高长期期望累计回报。',
    input:'state',goal:'act',feedback:'reward',phase:'train',
    domains:['AI','ML','强化学习','Agent'],
    flow:['观察当前所处位置与允许采取的动作','策略采样一个动作并改变环境状态','记录每一步的奖励与后续状态，形成轨迹','根据累计回报估计更新策略参数'],
    why:['输入是机器人当前的环境状态。','输出是会真正改变后续状态的动作。','反馈来自行动后的环境奖励，优化目标是长期期望累计回报。','这里确实利用交互轨迹更新了策略参数，而不只是执行已有策略。']
  },
  {
    id:'fixed-rule',
    title:'固定库存规则：无学习模型',
    text:'书店目录程序读取每本书的库存数；如果库存等于 0 就隐藏该条目，否则保留。规则由工程师预先写定，不从数据中拟合任何阈值、权重或策略。',
    input:'numbers',goal:'rule',feedback:'none',phase:'rule',
    domains:['规则系统','推荐系统组件'],
    flow:['读取商品当前的库存数值','判断库存是否等于 0','按照固定规则隐藏或保留条目','不计算训练损失，也不更新任何模型参数'],
    why:['输入是代表库存数量的数值。','任务本身就是执行一条预先写定的筛选规则。','这里没有模型拟合过程，因此不存在训练反馈。','推荐系统里可以包含普通规则代码，不能因此把每个组件都称作机器学习。']
  }
].map(c=>Object.freeze({...c,domains:Object.freeze(c.domains),flow:Object.freeze(c.flow),why:Object.freeze(c.why)})));
const keys=Object.freeze(Object.keys(AXES));
function classify(id,answers={}){const item=CASES.find(x=>x.id===id);if(!item)throw Error('未知场景');const checks=keys.map((key,i)=>{const value=answers[key]===undefined?'':answers[key];if(typeof value!=='string'||value!==''&&!Object.hasOwn(AXES[key],value))throw Error('非法的 '+key+' 选项');return {key,answered:value!=='',correct:value===item[key],expected:item[key],why:item.why[i]};});return {item,checks,complete:checks.every(x=>x.answered),correct:checks.every(x=>x.correct),passed:checks.filter(x=>x.correct).length};}
function reveal(id,stage){const item=CASES.find(x=>x.id===id);if(!item)throw Error('未知场景');if(!Number.isInteger(stage)||stage<0||stage>4)throw Error('步骤须为 0 至 4');return item.flow.slice(0,stage);}
function scalarExample(w=2){if(!Number.isFinite(w))throw Error('权重须为有限数值');const x=3,b=1,target=9,prediction=w*x+b,loss=(prediction-target)**2,gradient=2*(prediction-target)*x,nextWeight=w-.05*gradient;const nextPrediction=nextWeight*x+b;if(![prediction,loss,gradient,nextWeight,nextPrediction].every(Number.isFinite))throw Error('计算超出有限范围');return {prediction,loss,gradient,nextWeight,nextPrediction};}
function previewHref(href,preview){if(!preview||!href.match(/^[^:#?]+\.html(?:[?#]|$)/))return href;const [base,...hash]=href.split('#'),parts=base.split('?'),query=new URLSearchParams(parts[1]||'');query.set('preview','1');return parts[0]+'?'+query.toString()+(hash.length?'#'+hash.join('#'):'');}
const api={AXES,CASES,classify,reveal,scalarExample,previewHref};root.AITaskMap=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;if(typeof document==='undefined')return;
const $=id=>document.getElementById(id);
$('guideStock')?.addEventListener('change', e => {
  $('guideDelivery').textContent=e.target.checked?'A → C → D　跳过缺货的 B，由 D 补位。':'A → B → C　允许缺货时，B 保持原来的第二名。排序分数始终没变。';
});
if(!$('taskCase'))return;const preview=new URLSearchParams(root.location.search).get('preview')==='1';document.querySelectorAll('a[href]').forEach(a=>a.setAttribute('href',previewHref(a.getAttribute('href'),preview)));const text=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;return e;};let stage=0;
CASES.forEach(c=>{const op=text('option',c.title);op.value=c.id;$('taskCase').append(op);});keys.forEach(key=>{Object.entries(AXES[key]).forEach(([value,label])=>{const op=text('option',label);op.value=value;$('task-'+key).append(op);});});
function clearFeedback(){const f=$('taskFeedback');f.textContent='';f.classList.remove('correct','incorrect');$('taskChecks').replaceChildren();}
function render(){const c=CASES.find(c=>c.id===$('taskCase').value);$('taskScenario').textContent=c.text;$('taskSteps').replaceChildren(...reveal(c.id,stage).map((value,i)=>{const li=text('li',(i+1)+' · '+value);return li;}));$('taskStage').textContent=stage+'/4 · '+(stage===4?'完整流程已展开，现在可以独立提交四个维度的判断。':'每次点击展开一步，建议先猜猜下一步会发生什么。');$('taskNext').disabled=stage===4;$('taskDomains').hidden=stage<4;$('taskDomains').textContent='可以同时适用的标签：'+c.domains.join(' / ')+'（它们描述不同侧面，并不互相排斥）。';}
function resetCase(){stage=0;keys.forEach(key=>$('task-'+key).value='');clearFeedback();render();}
$('taskCase').addEventListener('change',resetCase);keys.forEach(key=>$('task-'+key).addEventListener('change',()=>{clearFeedback();}));$('taskNext').addEventListener('click',()=>{stage=Math.min(4,stage+1);render();});$('taskReveal').addEventListener('click',()=>{stage=4;render();});$('taskReset').addEventListener('click',()=>{$('taskCase').value=CASES[0].id;resetCase();});$('taskClassify').addEventListener('submit',event=>{event.preventDefault();const answer=Object.fromEntries(keys.map(key=>[key,$('task-'+key).value]));const r=classify($('taskCase').value,answer),out=$('taskFeedback');out.textContent=r.complete?(r.correct?'四个维度全部判断正确！':'当前答对 '+r.passed+'/4 项，请对照下方逐项解析。'):'请先选完四个维度再核对（未选不按正确计）。';out.classList.toggle('correct',r.correct);out.classList.toggle('incorrect',!r.correct);$('taskChecks').replaceChildren(...r.checks.map(c=>{const li=text('li',(c.correct?'✓ ':c.answered?'✕ ':'未选 · ')+c.why);li.className=c.correct?'task-ok':'task-review';return li;}));});resetCase();
})(typeof globalThis!=='undefined'?globalThis:this);
