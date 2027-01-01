(function (root) {
  'use strict';
  // Quantities in billions. The 6 in C ≈ 6ND cancels for the budget comparison.
  function tokensAtBudget(size) {
    if (!Number.isFinite(size) || size<=0) throw new RangeError('参数量需大于零');
    return 70*1400/size;
  }
  function storage([total,active]) {
    if (![total,active].every(n=>Number.isFinite(n) && n>0) || active>total)
      throw new RangeError('请核对总参数和激活参数');
    return {gb:total*2, share:active/total};
  }
  if (typeof module!=='undefined' && module.exports) module.exports={tokensAtBudget,storage};
  if (typeof document==='undefined') return;
  const {entries,eras,labels,find}=root.LLMHistory;
  const preview=new URLSearchParams(location.search).get('preview')==='1';
  const models=new Map(entries.map(e=>[e.id,e]));
  const introduction=new Set(['transformer','gpt','bert','gpt3','instructgpt','chatgpt',
    'llama2','olmo','v3','r1','qwen3','astra']);
  const chapters=new Map(root.COURSE.modules.flatMap(m=>m.chapters).map(c=>[c.code,c]));
  const $=id=>document.getElementById(id);
  const show=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:1});
  const bookmark='learning-lab-llm-history-last-v1';
  function node(tag,cls,text) {
    const el=document.createElement(tag);
    if (cls) el.className=cls;
    if (text!=null) el.textContent=text;
    return el;
  }
  function link(text,href) {
    const a=node('a','',text);
    a.href=href;
    return a;
  }
  function external(text,url) {
    const a=link(text+' ↗',url);
    a.target='_blank';
    a.rel='noopener noreferrer';
    return a;
  }
  document.querySelector('.nav-chapter').replaceChildren('语言模型 · 选读',node('b','','LLM 的发展之路'));
  if (preview) document.querySelectorAll('main a[href*=".html"]').forEach(a=>a.search='?preview=1');

  // Statements are deliberately authored examples, never samples from a model.
  const examples={
    mask:['BERT · 遮词','原句中留一个空，右边仍可见','读书会改到','[遮住]','，周五见。','右侧“周五”也提供线索。示例填入“周五”。','bert'],
    next:['GPT · 续写','只有左边的前文','读书会从周四改到','？','','可能接“周五”，也可能接“周六”。没有新日期的证据，续写通顺仍可能猜错。','gpt'],
    few:['GPT-3 · 上下文学习','示范　从周一改到周三 → 周三','从周四改到周五 → ','周五','','示范规定了提取新日期的格式。仅在输入中增加例子，没有执行参数更新。','gpt3'],
    act:['工具调用 · 宿主执行','目标　活动 A17 从周四改到周五','提议 → ','改 A17',' → 查回执','','claude35']
  };
  const receipts={
    pending:'未执行。宿主尚未获得修改权限，助手只能提出建议。',
    timeout:'状态未知。日历可能已写入。先查询 A17 的最终状态，不能直接报告成功或重复写入。',
    wrong:'证据不匹配。回执写的是 A18 已改到周五，仍需查询 A17。',
    ok:'可以确认。日历返回 A17 已改到周五，地点仍为 B 室，和本次目标相符。'
  };
  function task(key) {
    const [name,context,prefix,focus,suffix,result,id]=examples[key];
    document.querySelectorAll('[data-task]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.task===key)));
    const line=node('div','task-line');
    line.append(prefix,node('mark','',focus),node('span','',suffix));
    $('taskGraph').replaceChildren(node('strong','',name),node('div','task-context',context),line);
    $('receiptRow').hidden=key!=='act';
    $('taskResult').textContent=result || receipts[$('receipt').value];
    $('taskLink').href='#model-'+id;
    $('taskLink').textContent='看 '+models.get(id).name+' ↓';
  }
  document.querySelectorAll('[data-task]').forEach(b=>b.addEventListener('click',()=>task(b.dataset.task)));
  $('receipt').addEventListener('change',()=>task('act'));
  task('mask');

  const map=$('releaseMap');
  const headings=node('div','release-head');
  headings.append(node('b','','年份'),node('b','','可取权重'),node('b','','闭源服务'));
  map.append(headings);
  for (const [id,left,other,right] of [
    ['bloom','BLOOM','chatgpt','ChatGPT'], ['llama2','Llama 2','gpt4','GPT-4'],
    ['v3','DeepSeek-V3','o1','o1-preview'], ['qwen3','Qwen3','gpt5','GPT-5'],
    ['kimi25','Kimi K2.5','astra','GPT-6.3 Astra']
  ]) {
    const year=models.get(id).date.slice(0,4);
    const column=node('div','release-year');
    column.append(node('b','',year),link(left,'#model-'+id),link(right,'#model-'+other));
    map.append(column);
  }

  function badge(e) {
    const tag=node('span','history-badge',labels[e.access]);
    tag.dataset.access=e.access;
    return tag;
  }
  function refs(e) {
    const links=node('div','history-links');
    const lesson=chapters.get(e.study);
    const related=link(e.study+' · '+lesson.title.split('：')[0],lesson.href+(preview?'?preview=1':''));
    links.append(related,...e.refs.map(([title,url])=>external(title,url)));
    return links;
  }
  function accessNote(e) {
    if (e.grant) return e.grant;
    return e.access==='method'?'按方法或论文阅读，不据此判断许可':'所引版本未公开对应权重';
  }
  function remember(e) {
    if (preview) return;
    try { localStorage.setItem(bookmark,e.id); } catch { /* Reading also works without storage. */ }
  }
  if (!preview) {
    try {
      const last=models.get(localStorage.getItem(bookmark));
      if (last) {
        $('returnModel').hidden=false;
        $('returnModel').href='#model-'+last.id;
        $('returnModel').textContent='继续上次阅读 · '+last.name+' →';
      }
    } catch { /* No saved position available. */ }
  }
  function moment(e) {
    const item=node('details','moment');
    item.id='model-'+e.id;
    const summary=node('summary');
    const date=node('time','',e.date.replace('-','.'));
    date.dateTime=e.date;
    const head=node('span','moment-name');
    head.append(node('b','',e.name),badge(e));
    summary.append(date,head,node('span','turn',e.title));
    const content=node('div','moment-body');
    const meta=node('p','moment-meta',e.by+' · '+e.event+'　/　'+accessNote(e));
    const limit=node('p','moment-limit');
    limit.append(node('b','','读到这里要留意　'),e.limit);
    content.append(meta,node('p','',e.change),limit,refs(e));
    item.append(summary,content);
    // Native details supports Enter and Space. Programmatically expanding for print or QA
    // must not cause a page jump or overwrite the reader's bookmark.
    summary.addEventListener('click',()=>{
      if (!item.open) {
        remember(e);
        history.replaceState(null,'','#'+item.id);
      } else if (location.hash==='#'+item.id) history.replaceState(null,'','#timeline');
    });
    return item;
  }
  $('access').add(new Option('全部可取权重','download'));
  for (const key of ['custom','gated','closed','method']) $('access').add(new Option(labels[key],key));
  const eraNodes=[];
  for (const era of eras) {
    const group=node('div','history-era');
    group.id='era-'+era.id;
    const heading=node('h3');
    heading.append(node('span','',era.years),era.title);
    group.append(heading,node('p','era-intro',era.intro));
    const jump=link(era.years,'#'+group.id);
    jump.title=era.title;
    $('period').add(new Option(era.years,era.id));
    $('yearLinks').append(jump);
    const rows=entries.filter(e=>e.era===era.id).map(moment);
    group.append(...rows);
    const back=link('返回筛选 ↑','#timeline');
    back.className='back-top';
    group.append(back);
    $('milestones').append(group);
    eraNodes.push({group,rows,jump});
  }
  function filter() {
    const brief=$('introOnly').checked;
    $('introHint').hidden=!brief;
    const selected=find($('findModel').value,$('access').value,$('period').value)
      .filter(e=>!brief || introduction.has(e.id));
    const ids=new Set(selected.map(e=>'model-'+e.id));
    for (const {group,rows,jump} of eraNodes) {
      rows.forEach(row=>row.hidden=!ids.has(row.id));
      jump.hidden=group.hidden=rows.every(r=>r.hidden);
    }
    $('modelCount').textContent=selected.length?'显示 '+selected.length+' / '+entries.length+' 个节点':'没有匹配项，请换个词或清除筛选';
    if (location.hash.startsWith('#model-') && !ids.has(location.hash.slice(1))) history.replaceState(null,'','#timeline');
  }
  function clear() {
    $('findModel').value=$('access').value=$('period').value='';
    $('introOnly').checked=false;
    filter();
  }
  $('resetModels').addEventListener('click',()=>{ clear(); $('findModel').focus(); });
  $('findModel').addEventListener('input',filter);
  for (const id of ['access','period','introOnly']) $(id).addEventListener('change',filter);
  filter();
  function reveal() {
    const hash=location.hash.slice(1);
    if (!hash.startsWith('model-')) return;
    const e=models.get(hash.slice(6));
    if (!e) return;
    const item=$(hash);
    if (item.hidden) clear();
    item.open=true;
    remember(e);
    item.querySelector('summary').focus({preventScroll:true});
    item.scrollIntoView({block:'start',behavior:'instant'});
  }
  addEventListener('hashchange',reveal);
  addEventListener('pageshow',event=>{ if (!event.persisted) reveal(); });
  document.addEventListener('click',event=>{
    const a=event.target.closest('a[href^="#model-"]');
    if (a && a.hash===location.hash) reveal();
  });

  const pairs=[
    ['gpt','bert','预测时能看右边吗？','只给前文，预测紧随其后的词元。','训练遮词任务时，空位能同时读取左右两侧。','把右边含答案的句子删掉，BERT 就失去一条线索。两个任务的可见信息不同，不能直接比正确率。'],
    ['gpt3','instructgpt','为什么更小的模型反而更受偏好？','175B 基础模型可通过提示获得示例。','论文中 1.3B 版本在指定人评提示上更受偏好。','先对齐判分标准。这个对照测人是否喜欢回答，不能推导出所有知识题的高低。'],
    ['gopher','chinchilla','把同一量级的训练预算花在哪里？','约 280B 参数，300B 训练词元。','约 70B 参数，1,400B 训练词元。','后者的参数只有四分之一，训练词元超过四倍。下面可以亲手算出近似预算的差距。'],
    ['llama','olmo','拿到权重后，能否从头复核训练？','最初需要申请，采用非商业研究许可。','能继续检查训练代码、数据资料与中间检查点。','先把要复核的问题写出来。重复推理需要的材料比定位某个训练阶段的变化少得多。'],
    ['o1','r1','都能做推理，训练方法相同吗？','公布了训练与答题计算量对表现的影响。','可以核对 R1-Zero、R1 的训练流程，以及发布的模型权重。','公开的结果与训练信息量不同。相似的答题分数无法确定两套训练流程相同。'],
    ['v3','qwen35','总参数与激活参数能解释什么？','671B 总量，每词元约 37B 激活。','397B 总量，每词元约 17B 激活。','还要记录精度、硬件和批量。只用 37 除以 17，算不出服务延迟的比值。'],
    ['gpt-oss','gpt5','同一家发布，能下载到什么？','有可下载的 20b 与 120b 权重。','首发产品会路由到不同的回答路径。','两份公告仅隔两天。用本机权重搭一个助手时，必须另选工具和路由规则，无法据此重建 GPT-5 服务。'],
    ['claude35','kimi25','能看懂屏幕，就能完成任务吗？','文档介绍电脑操作接口与观察、行动循环。','模型卡提供视觉语言权重及使用说明。','把读准日期、发出正确动作、获得目标回执拆开打分。前两项通过也可能没有交付。'],
    ['qwen38','astra','比较长任务，先固定什么？','可取得 27B 权重，工具由运行环境提供。','产品提供更长的单次工作时间，发布方列出特定时限下的评估。','先约定同样的可用工具、截止时间、允许重试次数和验收条件。未做同条件实测，不能由此选出更快的一方。']
  ];
  function compare() {
    const [a,b,,first,second,conclusion]=pairs[Number($('pair').value)];
    const grid=node('div','pair-grid');
    for (const [id,line] of [[a,first],[b,second]]) {
      const e=models.get(id);
      const side=node('div','pair-side');
      side.append(node('span','pair-date',e.date+' · '+e.event),node('h3','',e.name),
        badge(e),node('p','',line),link('查看原始证据 ↑','#model-'+id));
      grid.append(side);
    }
    $('pairResult').replaceChildren(grid,node('p','pair-takeaway',conclusion));
  }
  pairs.forEach(([a,b,question],index)=>$('pair').add(new Option(question+'　'+models.get(a).name+' / '+models.get(b).name,index)));
  $('pair').addEventListener('change',compare);
  compare();

  function bar(label,value,max,unit) {
    const row=node('div','measure');
    const caption=node('div');
    caption.append(node('span','',label),node('b','',show(value)+unit));
    const track=node('div','bar-track');
    const fill=node('div','bar-fill');
    fill.style.width=value/max*100+'%';
    track.append(fill);
    row.append(caption,track);
    return row;
  }
  function training() {
    const size=Number($('size').value);
    const count=tokensAtBudget(size);
    $('sizeLabel').value=size+'B';
    $('volume').replaceChildren(bar('历史 · Chinchilla',1400,1400,'B'),bar('固定预算 · 假设方案',count,1400,'B'));
    $('trainingResult').textContent='训练词元量 D ≈ 70 × 1,400 ÷ '+size+' ≈ '+show(count)+'B。'+
      (size===280?'再看下方解析，和历史上的 300B 差在哪里？':'每个参数平均对应约 '+show(count/size)+' 个训练词元。');
  }
  $('size').addEventListener('input',training);
  document.querySelectorAll('[data-size]').forEach(b=>b.addEventListener('click',()=>{ $('size').value=b.dataset.size; training(); }));
  training();
  function memory() {
    const e=models.get($('moe').value);
    const [total,active]=e.parameters;
    const {gb,share}=storage(e.parameters);
    $('moeBars').replaceChildren(bar('全部参数',total,total,'B'),bar('每词元激活',active,total,'B'));
    $('memoryResult').textContent='每词元激活约 '+show(share*100)+'%。完整权重约需 '+total+' × 2 = '+show(gb)+' GB。';
    $('moeSource').href='#model-'+e.id;
  }
  for (const e of entries.filter(item=>item.parameters)) $('moe').add(new Option(e.name,e.id));
  $('moe').value='v3';
  $('moe').addEventListener('change',memory);
  memory();
})(globalThis);
