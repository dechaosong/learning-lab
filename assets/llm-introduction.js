(function (root) {
  'use strict';
  const tasks = [
    {name:'分类邮件', input:'mail', output:'label', feedback:'labels', why:'输入整封邮件，输出垃圾/正常标签，用人工标注的标签检查分类结果。生成模型也能输出标签，但评价对象仍是分类任务。'},
    {name:'续写句子', input:'prefix', output:'text', feedback:'next', why:'输入前缀，输出后续 Token；训练可从已有文本取得实际下一 Token。文字流畅与事实正确仍需分别检查。'},
    {name:'找文档', input:'query', output:'rank', feedback:'relevance', why:'输入查询与候选文档，输出排序列表，用相关性判断评估。检索器不一定是生成式语言模型。'},
    {name:'回答问题（带资料）', input:'question', output:'answer', feedback:'grounded', why:'输入问题与参考资料，输出回答及依据；需要核查答案正确性与引用支持程度，不能只评流畅度。'}
  ];
  function assess(index, selected) {
    const t = tasks[index];
    if (!t) throw new Error('未知任务');
    const fields = ['input','output','feedback'];
    const missing = fields.filter(k => !selected[k]);
    return {missing, correct: !missing.length && fields.every(k => selected[k] === t[k]), fields: fields.map(k => ({key:k, correct:selected[k] === t[k]})), explanation:t.why};
  }
  const api = {tasks, assess};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TaskMapLab = api;
  if (typeof document === 'undefined') return;
  const $ = id => document.getElementById(id);
  let index = 0, answers = tasks.map(() => ({input:'',output:'',feedback:''}));
  let passed = tasks.map(() => false);
  function render() {
    $('taskName').textContent = `任务 ${index+1}/4 · ${tasks[index].name}`;
    for (const key of ['input','output','feedback']) $('task-'+key).value = answers[index][key];
    $('taskFeedback').textContent = passed[index] ? '本任务已通过。更改选择后需重新检查。' : '选择输入、输出和反馈方式，再检查它们是否对应同一个任务。';
    $('taskProgress').textContent = `已通过 ${passed.filter(Boolean).length}/4 个任务`;
    $('taskPrev').disabled = index === 0; $('taskNext').disabled = index === 3;
    $('taskMap').replaceChildren(...tasks.map((t,i) => {const li = document.createElement('li'); li.textContent = `${t.name} · ${passed[i] ? '已通过' : i===index ? '正在思考' : '待完成'}`; return li;}));
  }
  for (const key of ['input','output','feedback']) $('task-'+key).addEventListener('change', e => {answers[index][key]=e.target.value; passed[index]=false; render(); $('taskFeedback').textContent='选择已更新，请重新检查。';});
  $('taskCheck').addEventListener('click', () => {
    const r = assess(index,answers[index]); passed[index]=r.correct;
    if (r.correct && root.Lesson && root.Lesson.recordExercise) root.Lesson.recordExercise(`task-map-${index + 1}`, true);
    render();
    const names = {input:'输入',output:'输出',feedback:'反馈'};
    $('taskFeedback').textContent = r.missing.length ? `还缺少：${r.missing.map(k=>names[k]).join('、')}。` : r.correct ? `对应正确。${r.explanation}` : `${r.fields.filter(x=>!x.correct).map(x=>names[x.key]).join('、')}还不匹配。先想清楚系统交给用户的结果是什么。`;
  });
  $('taskPrev').addEventListener('click',()=>{index--;render();});
  $('taskNext').addEventListener('click',()=>{index++;render();});
  $('taskReset').addEventListener('click',()=>{index=0;answers=tasks.map(()=>({input:'',output:'',feedback:''}));passed=tasks.map(()=>false);render();});
  const chat = [
    ['还没开始','参数 θ：固定','上下文：空','点击下方按钮推进对话，观察参数 θ 与当前上下文各自如何变化。'],
    ['用户输入：我喜欢猫。','参数 θ：固定','上下文：用户的第一句话','输入经分词后进入当前上下文；推理过程不会因此执行梯度更新。'],
    ['助手输出：你喜欢哪种猫？','参数 θ：固定','上下文：用户第一句话 + 助手回复','真实模型会逐个预测 Token，并把已经生成的内容并入后续上下文。'],
    ['用户输入：我喜欢橘猫。','参数 θ：固定','上下文：两轮用户输入 + 助手回复','后续回答可以利用前面出现的“猫”；这种会话记忆不等于模型参数被永久改写。'],
    ['助手输出：你喜欢橘猫。','参数 θ：固定','本轮实际输入含“我喜欢橘猫”。','因为“我喜欢橘猫”就在本轮输入里，模型无需改写参数就能回应。要确认参数是否变化，需要核对前后的权重版本。']
  ];
  let step = 0;
  function renderChat(){const c=chat[step]; $('chatTurn').textContent=c[0];$('chatParameters').textContent=c[1];$('chatContext').textContent=c[2];$('chatExplanation').textContent=c[3];$('chatNext').disabled=step===chat.length-1;}
  $('chatNext').addEventListener('click',()=>{step++;renderChat();});
  $('chatReset').addEventListener('click',()=>{step=0;renderChat();});
  const notice = $('tfSelect');
  if (notice) {
    function showVersion(source) {
      const library=source==='library';
      $('noticeVersion').textContent=library?'资料库 v2 · 尚未检索 · 本轮没有新版本内容':'资料库 v1 · 未发起检索 · '+(source==='context'?'用户直接提供正文':'此操作不读资料库');
    }
    notice.addEventListener('change',()=>showVersion(notice.value));
    $('tfReset').addEventListener('click',()=>showVersion('context'));
    showVersion(notice.value);
  }
  render(); renderChat();
})(typeof globalThis !== 'undefined' ? globalThis : this);
