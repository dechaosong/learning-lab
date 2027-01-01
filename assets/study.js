// Shared by the course home, lessons and reference pages. The catalog is local.
(function (root) {
  'use strict';

  function returnPoint(visit, plans, units, progress) {
    if (!visit) return null;
    const plan = plans.find(p => p.key === visit.route);
    if (visit.route && !plan) return null;
    // Older Agent routes had a recommendation detour just before P.03.
    if (plan?.key==='agent' && visit.code==='P.01' && !plan.steps.some(s=>s.code==='P.01')) {
      const prior=returnPoint({...visit,route:''},plans,units,progress);
      const challenge=plan.steps.find(s=>s.code==='P.03');
      return prior?.read && challenge ? {...prior,plan,step:challenge,advance:true} : prior;
    }
    const steps = plan ? plan.steps : units;
    const i = steps.findIndex(s => s.code === visit.code && (!s.part || s.part === visit.part));
    if (i < 0 || !steps[i].href) return null;
    const last = steps[i];
    const part = last.code === 'H.06' && ['basic','extended'].includes(visit.part) ? visit.part : last.part;
    const state = progress[last.code] || {};
    const read = part ? (state.readParts?.[part] ?? state.read) : state.read;
    const advance = Boolean(plan && read && steps[i + 1]?.href);
    const step = advance ? steps[i + 1] : {...last, part};
    // A split evaluation visit must still start inside its own half.
    if (!advance && !part && /^[\w.-]+$/.test(visit.section || '')) step.anchor = visit.section;
    if (!advance && part && !step.anchor) step.anchor = part === 'basic' ? 'basics' : 'extended';
    return {plan, last, step, read, advance};
  }

  // Supplemental activities share one index on the home page and in quick search.
  // The associated lessons remain the owners of their numbering and route state.
  const workshops = [
    ['station','从零搭建一个推荐系统','推荐系统实战 个人电台 召回 排序模型 点击率 重训 协同过滤 多样性 AUC Recall NDCG MMR 向量重排 历史目录 节目向量 改版','build-recommender.html','P.01'],
    ['model','从零训练一个小语言模型','LLM 实战 手写 Transformer 真实模型 微调 SmolLM2 Decoder 小模型 语言模型训练 Bigram 词表 语料 续写 采样 注意力 反向传播 保存恢复 微调','model-workshop.html','P.02 E.02 E.15 D.09 D.12 D.13'],
    ['mentor','从零构建一个 AI Agent','学习计划助手 选课助手 推荐助手 从零制作一个 AI Agent 长期记忆 智能体 幂等 追问 证据 工具调用 回执丢失 状态恢复 授权 动作分类器 独立判分 批量评测','build-agent.html','P.03']
  ].map(([id,title,tags,href,codes])=>({id,title,tags:'编程实战 '+tags,href,codes,group:'项目实战'}));
  const extensions = [
    ['station','用语言模型重排节目','LLM4Rec 电台 自然语言 推荐 融合 位置偏差','C.16 F.01 F.04 F.09 F.10'],
    ['model','部署模型与加速推理','本地推理服务 推理优化 KV Cache 缓存 延迟 HTTP','H.01 I.10 I.11 I.12'],
    ['mentor','搭建个人知识库 RAG','检索增强生成 笔记 资料 分块 引用 证据 学习计划','G.02 G.03 G.08']
  ].map(([id,title,tags,codes])=>({id,title,tags,href:id+'-extension.html',codes,group:'实战拓展'}));
  const clinics = [
    ['shift','模型没改，误报代价为什么变了？','分布变化 阈值 验证集 机器学习','A.01 A.02 A.04 A.06 A.07 A.08 A.13 M.06'],
    ['gradient','从第一次异常更新找出训练故障','梯度消失 梯度清零 发散 反向传播 优化器 深度学习','B.01 B.02 B.04 B.05 B.06 B.08 B.10 B.11 B.14 M.04'],
    ['request','同样显示 A、B，书 C 在哪一步消失？','书店 R07 召回 重排 超时 反馈 曝光 推荐系统','C.01 C.02 C.07 C.08 C.10 C.11 C.15 C.16 P.01'],
    ['rank','候选相同，换个顺序再比较','LLM4Rec 大模型重排 生成式推荐 位置偏差','F.01 F.02 F.04 F.05 F.07 F.10 F.11'],
    ['agent','Agent 说完成了，回执能证明吗？','长任务 上下文 工具调用 错配 恢复 证据','G.01 G.03 G.04 G.05 G.06 G.07 G.08 G.10 G.11 G.12 G.13 G.14 G.16 G.17 G.18 G.19 G.20 G.21 P.03'],
    ['evaluation','分数上涨，能证明模型进步吗？','数据污染 测试集 评估 评测 分组','H.06 H.07 G.08 E.01 E.16 M.12']
  ];
  const traces = [
    ['token','跟着一个词元看遮罩、位置和缓存','注意力 Embedding Mask RoPE KV Cache 矩阵 点积','D.01 D.03 D.04 D.05 D.06 D.07 D.08 D.09 D.11 D.13 D.15 D.P1 H.01 H.05 M.02 M.03'],
    ['training','同一批数据，哪些位置和参数参与训练？','预训练 SFT LoRA DPO 监督 微调 梯度','D.12 E.01 E.02 E.04 E.05 E.06 E.07 E.P1 E.08 E.09 E.10 M.05 M.08 P.02'],
    ['service','调显存和并发，查看谁在排队','推理服务 模拟器 显存 上下文 并发 延迟 超时 P95','H.02 H.05 I.01 I.02 I.06 I.10 I.11 I.12 I.13'],
    ['paper','拆读一份匿名模型报告','论文 开源 开放权重 模型史 技术演进','0.llm-history D.10 E.03 E.19 H.06']
  ];
  const labs = [clinics,traces].flatMap((items,i)=>items.map(([anchor,title,tags,codes])=>({
    href:(i?'trace-lab':'case-lab')+'.html#'+anchor,group:i?'联动实验':'排障训练',title,tags,codes
  })));
  const center = {title:'学习中心',tags:'错题本 重练 复习 备份 导入 导出 草稿 进度 收藏',href:'study-center.html',group:'我的学习'};
  function findActivities(query,history) {
    const q=query.trim().toLowerCase();
    if (!q || /^(?:[a-ipm0])\.(?:\d{2}|p\d)$/.test(q)) return [];
    const words=q.split(/\s+/);
    const results=[center,...workshops,...extensions,...labs].filter(item=>words.every(w=>
      [item.group,item.title,item.tags].join(' ').toLowerCase().includes(w)));
    const moments=history?.find(q) || [];
    if (moments.length || /^(llm\s*的?发展(史|之路)?|模型史|模型发展史|里程碑|开源模型|闭源模型)$/i.test(q)) {
      results.push({title:'LLM 的发展之路',href:'llm-history.html#timeline',group:'模型史'});
      for (const model of moments.slice(0,4))
        results.push({title:model.name,href:'llm-history.html#model-'+model.id,group:'模型史'});
    }
    return results;
  }
  function withPreview(href,preview) {
    return preview ? href.replace(/(?=#|$)/,href.includes('?')?'&preview=1':'?preview=1') : href;
  }
  const api={returnPoint,findActivities,withPreview,workshops,extensions,labs};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;
  const params = new URLSearchParams(location.search);
  const preview = params.get('preview') === '1';
  const sessionKey = 'learning-lab-position-v1';
  function session() {
    if (preview) return {};
    try { return JSON.parse(localStorage.getItem(sessionKey)) || {}; } catch { return {}; }
  }
  function save(fields) {
    if (preview) return;
    try { localStorage.setItem(sessionKey, JSON.stringify({...session(), ...fields})); }
    catch { /* Offline study still works without browser storage. */ }
  }
  root.LabStudy = {...api, session, save};
  const units = [...COURSE.modules.flatMap(m => m.chapters), ...COURSE.guides,
    ...COURSE.mathematicsPages, ...COURSE.projects].filter(c => c.href);
  const code = document.body.dataset.chapter;
  if (params.get('review')==='1' && location.hash) {
    const question=document.getElementById(location.hash.slice(1));
    if (question?.matches('form.numeric-exercise, form.choice-exercise, [data-quick-quiz]')) {
      const back=document.createElement('a');
      back.href=withPreview('study-center.html#retry',preview);
      back.textContent='← 返回错题本';
      back.className='reader-center';
      question.append(back);
      addEventListener('pageshow',()=>{
        for(let el=question.parentElement;el;el=el.parentElement) if(el.tagName==='DETAILS') el.open=true;
        question.scrollIntoView({block:'start'});
      },{once:true});
    }
  }
  if (preview) {
    for (const a of document.querySelectorAll('a[href^="index.html#module-projects"],a[href^="trace-lab.html"],a[href^="case-lab.html"],a[href^="model-workshop.html"],a[href$="-extension.html"],a[href^="study-center.html"]')) {
      const dest=new URL(a.href);
      dest.searchParams.set('preview','1');
      a.href=dest.href;
    }
  }
  const related = [...labs,...workshops,...extensions].filter(item=>item.codes.split(' ').includes(code));
  const hero = document.querySelector('main .lesson-hero,main .chapter-hero');
  if (related.length && hero) {
    const line=document.createElement('div');
    line.className='practice-bridges';
    for (const item of related) {
      const a=document.createElement('a');
      a.href=withPreview(item.href,preview);
      const name=document.createElement('b');
      name.textContent=item.group;
      a.append(name,document.createTextNode(item.title+' →'));
      line.append(a);
    }
    hero.append(line);
  }
  function rememberPosition() {
    if (preview || !code || params.get('review')==='1') return;
    const meta = COURSE.routes.routeMeta.find(m => m.key === params.get('route'));
    const part = code === 'H.06' && ['basic', 'extended'].includes(params.get('part')) ? params.get('part') : '';
    const step = meta && COURSE.routes[meta.stepsKey].find(s => s.code === code && (!s.part || s.part === (part || 'basic')));
    // Looking up a term, a prerequisite or a formula should not replace a route.
    if (!step && (/^(0|M)\./.test(code) || session().visit?.route)) return;
    const route = step ? meta.key : '';
    const sections = [...document.querySelectorAll('.article-section[id], .lesson[data-lesson][id]')]
      .filter(s => s.querySelector('h2'));
    let lastId, queued = false;
    function remember(force) {
      queued = false;
      if (document.hidden) return;
      const current = sections.filter(s => s.getClientRects().length && s.getBoundingClientRect().top <= innerHeight * 0.4).at(-1);
      const section = current?.id || '';
      if (!force && section === lastId) return;
      lastId = section;
      save({route, visit:{code, route, part:step?.part || part, section,
        heading:current?.querySelector('h2').textContent.trim().slice(0, 90) || ''}});
    }
    addEventListener('pageshow', () => remember(true));
    addEventListener('scroll', () => {
      if (!queued) { queued = true; requestAnimationFrame(() => remember(false)); }
    }, {passive:true});
    document.addEventListener('visibilitychange', () => { if (!document.hidden) remember(true); });
  }
  rememberPosition();

  const host = document.querySelector('.home-main .topbar, .lesson-nav, .course-quicklinks, .topbar');
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'find-study';
  trigger.setAttribute('aria-label', '搜索课程与术语');
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-keyshortcuts', 'Meta+k Control+k');
  trigger.innerHTML = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><span>搜索课程与术语</span><kbd></kbd>';
  trigger.querySelector('kbd').textContent = /Mac/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
  if (host?.classList.contains('lesson-nav')) host.querySelector('.brand').after(trigger);
  else host?.prepend(trigger);

  let dialog, input, results;
  function showResults() {
    const query = input.value.trim().toLowerCase();
    const words = query.split(/\s+/);
    const hits = query ? units.filter(c => {
      const content = [c.code,c.title,c.description,c.tags].join(' ').toLowerCase();
      return words.every(w => content.includes(w));
    }) : [];
    const terms = root.AiTerms?.search(query || 'LLM', '', true) || [];
    results.replaceChildren();
    function add(href, title, description) {
      const link = document.createElement('a');
      link.href = href;
      if (code) { link.target = '_blank'; link.rel = 'noopener'; }
      const label = document.createElement('b');
      label.textContent = title;
      link.append(label);
      if (description) {
        const detail = document.createElement('span');
        detail.textContent = description;
        link.append(detail);
      }
      results.append(link);
    }
    const suffix = preview ? '?preview=1' : '';
    if (!query) {
      add('ai-glossary.html'+suffix, '术语速查', '按分类查词、辨析相近概念，回看自己的收藏。');
      add('index.html'+suffix+'#catalog', '浏览课程总目录');
      add('bookstore.html'+suffix, '书店实验');
      add('papers.html'+suffix, '论文选读');
      add(center.href+suffix, '学习中心 · 错题与进度');
      add('llm-history.html'+suffix+'#timeline','模型史 · 按年代查发布');
      add('case-lab.html'+suffix,'排障训练 · 六组案例');
      add('trace-lab.html'+suffix,'联动实验 · 一条请求的四次实验');
      for (const w of workshops) add(w.href+suffix,w.title);
      return;
    }
    for (const t of terms.slice(0, 4)) add('ai-glossary.html'+suffix+'#term-'+t.id, t.name+' · '+t.zh, t.definition);
    const activities = findActivities(query,root.LLMHistory);
    for (const item of activities) add(withPreview(item.href,preview),item.group+' · '+item.title);
    const rank = c => c.code.toLowerCase() === query ? 0 : c.title.toLowerCase().includes(query) ? 1 : 2;
    for (const c of hits.sort((a,b)=>rank(a)-rank(b))) add(c.href+suffix, c.code+' · '+c.title);
    if (!results.children.length) results.textContent = '没有找到匹配项。试试章节编号、中文名称或英文缩写。';
  }
  function openFinder() {
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'study-finder';
      dialog.setAttribute('aria-label', '搜索课程与术语');
      dialog.innerHTML = '<div><input autofocus type="search" aria-label="输入章节或术语" placeholder="搜 SFT、D.13、梯度或 CLI" autocomplete="off"><button type="button">关闭</button></div><nav aria-label="搜索结果"></nav><small></small>';
      document.body.append(dialog);
      input = dialog.querySelector('input');
      results = dialog.querySelector('nav');
      dialog.querySelector('small').textContent = code ? '点开结果会在新标签页阅读，当前实验保留。' : '按回车打开第一项，按 Esc 关闭。';
      dialog.querySelector('button').onclick = () => dialog.close();
      dialog.addEventListener('click', e => { if (e.target === dialog || e.target.closest('a')) dialog.close(); });
      input.addEventListener('input', showResults);
      dialog.addEventListener('keydown', e => {
        if (e.isComposing) return;
        const a = e.target.closest('a');
        if (e.key === 'Escape') {
          e.preventDefault();
          dialog.close();
        } else if (e.key === 'Enter' && e.target === input) {
          e.preventDefault(); results.querySelector('a')?.click();
        } else if (['ArrowDown','ArrowUp'].includes(e.key)) {
          e.preventDefault();
          if (e.key === 'ArrowDown') (a ? a.nextElementSibling : results.firstElementChild)?.focus();
          else (a?.previousElementSibling || input).focus();
        }
      });
      for (const [name,src] of [['AiTerms','ai-terms'],['LLMHistory','llm-history-data']]) {
        if (root[name]) continue;
        const script = document.createElement('script');
        script.src = 'assets/'+src+'.js';
        script.onload = showResults;
        document.head.append(script);
      }
    }
    input.value = '';
    showResults();
    dialog.showModal();
    input.focus();
  }
  trigger.addEventListener('click', openFinder);
  document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !e.altKey && !e.isComposing) {
      e.preventDefault();
      if (!document.querySelector('dialog[open]')) openFinder();
    }
  });
})(globalThis);
