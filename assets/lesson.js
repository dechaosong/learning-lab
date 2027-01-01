(function (root) {
  'use strict';
  function checkNumber(raw, expected, absTolerance = 0.001, relTolerance = 0.001) {
    const trimmed = String(raw).trim().replace(/\u2212/g, '-');
    if (!trimmed) return { correct: false, message: '先填写你的计算结果，再验证。' };
    if (/^[+-]?\d+\s*\/\s*[+-]?\d+$/.test(trimmed)) return { correct: false, message: '请将分数换算成十进制小数后再输入（可多保留几位小数）。' };
    const normalized = /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(trimmed) ? trimmed.replace(/,/g, '') : trimmed;
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(normalized)) return { correct: false, message: '请输入有限的十进制数值，可以使用小数或科学计数法。' };
    const value = Number(normalized);
    if (!Number.isFinite(value) || !Number.isFinite(expected)) return { correct: false, message: '这个结果不是有限数值，请检查计算过程。' };
    if (!Number.isFinite(absTolerance) || !Number.isFinite(relTolerance) || absTolerance < 0 || relTolerance < 0) return { correct: false, message: '这道练习的容差配置需要检查。' };
    const diff = Math.abs(value - expected);
    const limit = Math.max(absTolerance, relTolerance * Math.abs(expected));
    const correct = diff <= limit;
    if (correct) return { correct: true, message: '计算正确。换一个条件，试着解释结果会怎样变化。' };
    if (diff <= Math.max(0.01, 0.01 * Math.abs(expected))) return { correct: false, message: '数值接近，但仍在允许误差之外。先核对单位和算式，最后一步再舍入。' };
    return { correct: false, message: '还没有对上。检查公式中的乘加顺序、归一化范围和小数精度，再试一次。' };
  }
  const KEY = 'learning-lab-progress-v1';
  const REVIEW = 'learning-lab-review-v1';
  function openQuestions() {
    try {
      const entries = JSON.parse(root.localStorage.getItem(REVIEW));
      return entries && typeof entries === 'object' && !Array.isArray(entries) ? entries : {};
    } catch { return {}; }
  }
  function readProgress(fallback = {}) {
    try { const raw = root.localStorage.getItem(KEY); if (raw === null) return fallback; const data = JSON.parse(raw); return data && typeof data === 'object' && !Array.isArray(data) ? data : fallback; } catch (_) { return fallback; }
  }
  function escape(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function attachPlayer(opts) {
    if (!opts || typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    const host = typeof opts.mount === 'string' ? document.querySelector(opts.mount) : opts.mount;
    if (!host) return null;
    const total = () => Math.max(1, Number(typeof opts.total === 'function' ? opts.total() : opts.total) || 1);
    const current = () => Math.max(0, Number(typeof opts.current === 'function' ? opts.current() : 0) || 0);
    const intervalMs = () => {
      const base = Number(opts.intervalMs) || 850;
      const mult = speedSelect ? Number(speedSelect.value) || 1 : 1;
      return Math.max(150, Math.round(base / mult));
    };
    const bar = document.createElement('div');
    bar.className = 'lesson-player';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', opts.label || '动画演示控制');
    const playBtn = document.createElement('button');
    playBtn.type = 'button'; playBtn.className = 'btn primary player-play';
    playBtn.textContent = '▶ 自动播放演示';
    const speedWrap = document.createElement('label');
    speedWrap.className = 'player-speed';
    speedWrap.textContent = '步速 ';
    const speedSelect = document.createElement('select');
    speedSelect.setAttribute('aria-label', '动画步速');
    speedSelect.innerHTML = '<option value="0.7">0.7×</option><option value="1" selected>1×</option><option value="1.6">1.6×</option>';
    speedWrap.append(speedSelect);
    const status = document.createElement('span');
    status.className = 'player-status';
    status.setAttribute('aria-live', 'polite');
    bar.append(playBtn, speedWrap, status);
    if (opts.insert === 'before' && host.parentNode) host.parentNode.insertBefore(bar, host);
    else if (opts.insert === 'after' && host.parentNode) host.parentNode.insertBefore(bar, host.nextSibling);
    else host.append(bar);
    let playing = false, timer = null;
    const reduced = () => typeof root.matchMedia === 'function' && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function sync() {
      const idx = current(), max = total();
      playBtn.textContent = playing ? '⏸ 暂停演示' : (idx >= max ? '↺ 重新播放演示' : '▶ 自动播放演示');
      const note = typeof opts.describe === 'function' ? opts.describe(idx, max) : `步骤 ${Math.min(idx, max)} / ${max}`;
      status.textContent = note;
    }
    function stop() {
      playing = false;
      if (timer !== null) { clearTimeout(timer); timer = null; }
      sync();
    }
    function tick() {
      if (!playing) return;
      if (current() >= total()) { stop(); return; }
      const cont = opts.step ? opts.step() : false;
      sync();
      if (cont === false || current() >= total()) { stop(); return; }
      timer = setTimeout(tick, intervalMs());
    }
    function play() {
      if (playing) { stop(); return; }
      if (current() >= total() && typeof opts.reset === 'function') opts.reset();
      if (reduced()) {
        let guard = 0;
        while (current() < total() && guard++ < 64) {
          if (opts.step && opts.step() === false) break;
        }
        sync();
        return;
      }
      playing = true;
      sync();
      tick();
    }
    playBtn.addEventListener('click', play);
    if (typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => { if (document.hidden && playing) stop(); });
    }
    if (typeof root.addEventListener === 'function') {
      root.addEventListener('pagehide', stop);
    }
    if (opts.stopOnContainer) {
      const container = typeof opts.stopOnContainer === 'string' ? document.querySelector(opts.stopOnContainer) : opts.stopOnContainer;
      if (container && typeof container.addEventListener === 'function') {
        const onEdit = e => {
          if (bar.contains(e.target)) return;
          if (playing) stop();
          sync();
        };
        container.addEventListener('input', onEdit);
        container.addEventListener('change', onEdit);
      }
    }
    sync();
    return { play, stop, sync, element: bar, isPlaying: () => playing };
  }
  root.Lesson = { checkNumber, readProgress, openQuestions, escape, attachPlayer };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Lesson;
  if (typeof document === 'undefined') return;
  const chapter = document.body.dataset.chapter;
  const params = new URLSearchParams(root.location.search);
  const preview = params.get('preview') === '1';
  const course = root.COURSE;
  const routeKey = params.get('route') || '';
  const routeSpecs = {
    llm: { steps: course?.routes?.llmSteps || (course?.routes?.llmCore || []).map(code => ({ code })), label: 'LLM 核心路线', badge: '核心路线', panel: '#llmStart', stepPrefix: '#core-step-' },
    'ml-rec': { steps: course?.routes?.mlRecSteps || [], label: 'ML 与推荐路线', badge: 'ML 与推荐路线', panel: '#mlStart', stepPrefix: '#mlrec-step-' },
    llmrec: { steps: course?.routes?.llmrecSteps || [], label: 'LLM4Rec 路线', badge: 'LLM4Rec 路线', panel: '#llmrecStart', stepPrefix: '#llmrec-step-' },
    agent: { steps: course?.routes?.agentSteps || [], label: 'Agent 路线', badge: 'Agent 路线', panel: '#agentStart', stepPrefix: '#agent-step-' },
    systems: { steps: course?.routes?.systemsSteps || [], label: '系统架构路线', badge: '系统架构路线', panel: '#systemsStart', stepPrefix: '#systems-step-' }
  };
  const activeRouteSpec = routeSpecs[routeKey] || null;
  const route = activeRouteSpec ? activeRouteSpec.steps : [];
  const rawPart = params.get('part');
  const part = rawPart === 'extended' ? 'extended' : 'basic';
  const routeIndex = activeRouteSpec
    ? route.findIndex(step => step.code === chapter && (!step.part || step.part === part)) : -1;
  const explicitPart = chapter === 'H.06' && (rawPart === 'basic' || rawPart === 'extended') ? rawPart : undefined;
  const stepPart = routeIndex >= 0 ? route[routeIndex]?.part : explicitPart;
  const basicQuestions = ['eval-gap','eval-leak','eval-group'];
  if (stepPart) document.body.dataset.lessonPart = stepPart;
  const partTitle = stepPart === 'basic' ? '评估基础' : '评估扩展';
  let memory = preview ? {} : readProgress();
  function markedRead(state) {
    return stepPart ? Boolean(state.readParts?.[stepPart] ?? state.read) : Boolean(state.read);
  }
  function record(kind, id, value) {
    if (!chapter) return;
    if (!preview) memory = readProgress(memory);
    if (!memory[chapter] || typeof memory[chapter] !== 'object') memory[chapter] = {};
    if (kind === 'read') {
      const state = memory[chapter];
      if (stepPart) {
        const full = Boolean(state.read);
        state.readParts = {basic:full, extended:full, ...state.readParts, [stepPart]:value};
        state.read = state.readParts.basic && state.readParts.extended;
      } else {
        state.read = value;
        delete state.readParts;
      }
    }
    else { if (!memory[chapter].exercises || typeof memory[chapter].exercises !== 'object') memory[chapter].exercises = {}; memory[chapter].exercises[id] = value; }
    if (!preview) try { root.localStorage.setItem(KEY, JSON.stringify(memory)); } catch (_) { /* Learning remains available when storage is disabled. */ }
    updateProgressLabel();
  }
  root.Lesson.recordExercise = (id, passed) => record('exercise', id, Boolean(passed));
  document.querySelectorAll('figure.ptf-figure,figure.cep-figure,figure.mss-figure,figure.msa-svg-box').forEach(fig => {
    fig.tabIndex = 0;
    fig.setAttribute('aria-label', (fig.querySelector('svg')?.getAttribute('aria-label') || '示意图') + '，窄屏可横向滚动');
  });
  // A grade describes the last submitted value. Editing does not undo past practice.
  document.querySelectorAll('form.numeric-exercise, form.choice-exercise').forEach(form => {
    if (chapter === 'H.06') form.dataset.evalPart = basicQuestions.includes(form.id) ? 'basic' : 'extended';
    const out = form.querySelector('.feedback');
    if (!out) return;
    out.setAttribute('aria-live', 'polite');
    if (!out.id && form.id) out.id = form.id + '-feedback';
    if (out.id) form.querySelectorAll('input').forEach(input => {
      const ids = new Set((input.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
      ids.add(out.id);
      input.setAttribute('aria-describedby', [...ids].join(' '));
    });
    function edited() {
      if (!out.dataset.state) return;
      form.querySelectorAll('input[aria-invalid]').forEach(input => input.removeAttribute('aria-invalid'));
      out.textContent = '';
      delete out.dataset.state;
      out.classList.remove('correct', 'incorrect');
    }
    form.addEventListener('input', edited);
    form.addEventListener('change', edited);
    form.addEventListener('reset', edited);
  });
  // The lifetime pass mark is independent of the last attempt. Keep only authored
  // prompts and hints in the retry list, never the learner's input or source code.
  function rememberAttempt(form, result) {
    if (preview || !chapter || !form.id) return;
    const key = chapter + '/' + form.id;
    const open = openQuestions();
    if (result.correct) {
      if (!open[key]) return;
      delete open[key];
    } else {
      const prompt = form.querySelector('legend,h3,h4,p,label,strong');
      const title = prompt?.textContent.trim().replace(/\s+/g,' ').slice(0,128) || '回到题目';
      const part = form.dataset.evalPart || '';
      open[key] = {title, part, hint:result.message.slice(0,280), at:Date.now(), misses:(open[key]?.misses || 0)+1};
    }
    try {
      if (Object.keys(open).length) root.localStorage.setItem(REVIEW, JSON.stringify(open));
      else root.localStorage.removeItem(REVIEW);
    } catch {
      const info = document.getElementById('lessonProgress');
      if (info) info.textContent += ' · 无法更新错题本';
    }
  }
  // The first two interactive chapters submit on option clicks. Keep their original grade IDs.
  root.Lesson.recordChoice = (question, correct, message) => {
    question.dataset.answerState = correct ? 'correct' : 'incorrect';
    if (correct) record('exercise', question.id, true);
    rememberAttempt(question, {correct, message});
  };
  function answerHelp(form, title) {
    const help = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = title;
    const reason = document.createElement('p');
    reason.textContent = form.dataset.explanation;
    help.append(summary, reason);
    form.append(help);
    return help;
  }
  function feedback(form, result) {
    const out = form.querySelector('.feedback');
    if (!out) return;
    out.setAttribute('role', 'status');
    out.textContent = result.message;
    out.dataset.state = result.correct ? 'correct' : 'incorrect';
    out.classList.toggle('correct', result.correct);
    out.classList.toggle('incorrect', !result.correct);
    const submitted = form.querySelector('input:checked, input:not([type=radio])');
    if (submitted) submitted.ariaInvalid = result.correct ? null : 'true';
    if (form.id && result.correct) record('exercise', form.id, true);
    if (submitted?.value.trim()) rememberAttempt(form,result);
  }
  document.querySelectorAll('.numeric-exercise').forEach(form => {
    if (form.dataset.explanation && !form.querySelector('details') && form.nextElementSibling?.tagName!=='DETAILS'
        && typeof form.append==='function') answerHelp(form,'核对本题算式');
    form.addEventListener('submit', event => {
      event.preventDefault();
      const input = form.querySelector('input');
      const tolerance = form.dataset.tolerance === undefined ? 0.001 : Number(form.dataset.tolerance);
      const result = checkNumber(input ? input.value : '', Number(form.dataset.answer), tolerance, 0);
      if (result.correct && form.dataset.explanation) result.message = '计算正确。' + form.dataset.explanation;
      if (!result.correct && form.dataset.mistakes) {
        const match = Object.entries(JSON.parse(form.dataset.mistakes))
          .find(([value]) => checkNumber(input?.value, Number(value), tolerance, 0).correct);
        if (match) result.message = match[1];
      }
      feedback(form, result);
    });
  });
  document.querySelectorAll('.choice-exercise').forEach(form => {
    let help = form.querySelector('details');
    if (!help && form.dataset.explanation) help = answerHelp(form,'查看本题解析');
    form.addEventListener('submit', event => {
      event.preventDefault();
      const selected = form.querySelector('input[type=radio]:checked');
      const correct = Boolean(selected && selected.value === form.dataset.answer);
      const detail = selected ? selected.dataset.feedback : '';
      const retry = help && !help.open ? '还没答对。可以展开本题下方的说明，核对后再试。' : '还没答对。找出这个选项不符合题目条件的地方，再试一次。';
      feedback(form, {correct, message: !selected ? '先选择一个答案，再检查。' : correct ? '判断正确。' + (form.dataset.explanation || detail || '') : detail || retry});
    });
  });
  const chapters = course ? [...course.modules.flatMap(m => m.chapters.map(c => ({...c, moduleId:m.id, moduleTitle:m.title}))), ...(course.guides || []).map(c=>({...c,moduleId:'guides',moduleTitle:'学习导学'})), ...(course.mathematicsPages || []).map(c=>({...c,moduleId:'mathematics',moduleTitle:'数学工具箱'})), ...(course.projects || []).map(c=>({...c,moduleId:'projects',moduleTitle:'独立挑战'}))] : [];
  const current = chapters.find(c => c.code === chapter);
  const sections = [...document.querySelectorAll('.article-section[id]')].filter(s => s.querySelector('h2'));
  // An unnumbered preface, lab or appendix must not renumber the author's sections.
  const sectionPrefix = /^\s*(\d{1,2})\s*[·.、/]\s*/;
  function sectionTitle(section) { return section.querySelector('h2').textContent.replace(sectionPrefix, '').trim(); }
  function sectionNumber(section) { return section.querySelector('h2').textContent.match(sectionPrefix)?.[1] || ''; }
  const nav = document.getElementById('lessonNav');
  if (nav) {
    const homeHref = preview ? 'index.html?preview=1' : 'index.html';
    const moduleHref = `${homeHref}#module-${escape(current ? current.moduleId : 'llm')}`;
    nav.innerHTML = `<a class="brand" href="${homeHref}"><span class="brandmark" aria-hidden="true">∂</span><span>学习实验室</span></a><button class="btn nav-mobile-toggle" type="button" aria-expanded="false" aria-controls="lessonToc">本章目录</button><div class="nav-chapter">${escape(chapter || '')} · ${escape(current ? current.moduleTitle : '交互式教程')}<b>${escape(current ? current.title : document.title)}</b></div><nav class="lesson-toc" id="lessonToc" aria-label="本章内容">${sections.map(s => `<a href="#${escape(s.id)}"><span>${sectionNumber(s)}</span>${escape(sectionTitle(s))}</a>`).join('')}</nav><div class="nav-bottom"><span id="readingLabel">阅读位置</span><div class="reading-track" aria-hidden="true"><i id="readingBar"></i></div><span class="progress-summary" id="lessonProgress"></span><button class="btn" id="markRead" type="button">标记本章已阅读</button><a href="${moduleHref}">← 返回课程总目录</a><span>${preview?'预览模式：练习不会写入学习记录。':'练习记录仅保存在此浏览器。'}</span></div>`;
    const glossary = chapters.find(c => c.code === '0.04');
    if (glossary?.href && chapter !== glossary.code) {
      const link = document.createElement('a');
      link.className = 'glossary-link';
      link.href = glossary.href + (preview ? '?preview=1' : '');
      link.textContent = '术语速查';
      link.target = '_blank';
      link.rel = 'noopener';
      link.title = '在新标签页查词，保留本章的阅读位置';
      nav.querySelector('.brand').after(link);
    }
    const toggle = nav.querySelector('.nav-mobile-toggle');
    toggle.addEventListener('click', () => {
      const expanded = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(expanded)); nav.dataset.expanded = String(expanded);
      if (expanded) revealActive(nav.querySelector('.lesson-toc a.active'));
    });
    nav.querySelectorAll('.lesson-toc a').forEach(a => a.addEventListener('click', () => { toggle.setAttribute('aria-expanded','false'); nav.dataset.expanded='false'; }));
  }
  const pagination = document.getElementById('chapterPagination');
  const hasFullDom = typeof document.createElement === 'function' && typeof document.querySelector === 'function';
  let finish, finishButton;
  if (hasFullDom && pagination && current) {
    finish = document.createElement('div');
    finish.className = 'lesson-finish';
    finish.innerHTML = '<span role="status"></span><button type="button" id="finishRead"></button>';
    finishButton = finish.querySelector('button');
    const basicEnd = stepPart === 'basic' && document.getElementById('basic-end');
    if (basicEnd) basicEnd.append(finish);
    else pagination.before(finish);
  }
  const markReadButton = document.getElementById('markRead');
  for (const button of [markReadButton, finishButton]) {
    button?.addEventListener?.('click', () => record('read', '', !markedRead(memory[chapter] || {})));
  }
  function updateProgressLabel() {
    const state = memory[chapter] || {};
    const count = Object.values(state.exercises || {}).filter(Boolean).length;
    const label = document.getElementById('lessonProgress');
    const read = markedRead(state);
    if (label) label.textContent = `${stepPart ? partTitle+' · ' : ''}${read ? '已标记阅读' : '尚未标记阅读'} · ${stepPart ? '本章累计 ' : ''}${count} 项练习已通过`;
    if (stepPart && label) {
      const tasks = [...document.querySelectorAll('[data-eval-part="'+stepPart+'"]')];
      const passed = tasks.filter(form=>state.exercises?.[form.id]).length;
      if (tasks.length) label.textContent += ' · 本阶段已通过 '+passed+' / '+tasks.length;
    }
    if (finish) finish.querySelector('span').textContent = label.textContent + (preview ? ' · 预览不会保存' : '');
    for (const button of [markReadButton, finishButton]) {
      if (!button) continue;
      button.textContent = read ? '撤销已阅读标记' : '标记' + (stepPart ? partTitle : '本章') + '已阅读';
      button.setAttribute?.('aria-pressed', String(read));
    }
  }
  updateProgressLabel();
  addEventListener('storage', event => { if (!preview && (event.key === KEY || event.key === null)) { memory = readProgress(); updateProgressLabel(); } });
  if (pagination && current) {
    // Enter a cross-module route explicitly; ordinary chapter links stay in their module.
    const inRoute = routeIndex >= 0 && Boolean(activeRouteSpec);
    const selected = inRoute
      ? route.map(step => { const c = chapters.find(c => c.code === step.code); return c ? {...c, ...step, title: step.routeTitle || c.title} : null; }).filter(Boolean)
      : chapters.filter(c => c.code[0] === chapter[0]);
    const index = selected.findIndex(c => c.code === chapter && (!c.part || c.part === part));
    const previous = selected[index - 1], next = selected[index + 1];
    const overview = 'index.html' + (preview ? '?preview=1' : '') + (activeRouteSpec ? activeRouteSpec.panel : '#llmStart');
    const routeLabel = activeRouteSpec ? activeRouteSpec.label : 'LLM 核心路线';
    function link(c, label) {
      if (c && c.href) {
        const query = new URLSearchParams();
        if (inRoute) query.set('route', routeKey);
        if (c.part) query.set('part', c.part);
        if (preview) query.set('preview', '1');
        const href = c.href + (query.size ? '?' + query.toString() : '') + (c.anchor ? '#' + c.anchor : '');
        const text = label === '上一章' ? `← ${c.code} · ${escape(c.title)}` : `${c.code} · ${escape(c.title)} →`;
        return `<a href="${escape(href)}"><small>${label}${inRoute ? ' · ' + escape(routeLabel) : ' · 本篇顺序'}</small><span>${text}</span></a>`;
      }
      if (!c && inRoute) return `<a href="${overview}"><small>${label === '下一章' ? '已到路线最后一步' : escape(routeLabel)}</small>返回路线总览</a>`;
      return c ? `<span><small>${label} · ${c.status === 'building' ? '制作中' : '规划中'}</small>${c.code} · ${escape(c.title)}<a href="index.html#module-${escape(c.moduleId)}">查看该篇目录 →</a></span>` : `<a href="index.html#catalog"><small>选择学习路线</small>返回课程总目录</a>`;
    }
    pagination.innerHTML = link(previous, '上一章') + link(next, '下一章');
    if (inRoute && typeof document.createElement === 'function' && typeof document.querySelector === 'function') {
      const position = document.createElement('a');
      position.href = overview.replace(activeRouteSpec.panel, activeRouteSpec.stepPrefix + (routeIndex + 1));
      position.textContent = `${activeRouteSpec.badge} · 第 ${routeIndex + 1} / ${selected.length} 步${stepPart ? ' · ' + partTitle : ''}`;
      const section = stepPart && route[routeIndex]?.anchor && document.getElementById(route[routeIndex].anchor);
      if (section) {
        const line = document.createElement('p');
        line.className = 'eyebrow'; line.append(position); section.prepend(line);
      } else {
        const eyebrow = document.querySelector('.lesson-hero .eyebrow, .chapter-hero .eyebrow, .hero .eyebrow');
        if (eyebrow) eyebrow.prepend(position, ' · ');
      }
      // A recap can link to a specific experiment in the adjacent lesson. Keep that fragment.
      const neighbors = [previous, next].filter(item => item?.href);
      for (const anchor of document.querySelectorAll('main a[href]')) {
        if (!anchor.closest || !anchor.closest('.article-section, .lesson, .chapter-links')) continue;
        let url;
        try { url = new URL(anchor.href); } catch (_) { continue; }
        const neighbor = neighbors.find(item => {
          const dest = new URL(item.href, document.baseURI);
          return url.origin === dest.origin && url.pathname === dest.pathname &&
            (!url.searchParams.has('part') || url.searchParams.get('part') === item.part);
        });
        if (!neighbor) continue;
        url.searchParams.set('route', routeKey);
        if (neighbor.part) url.searchParams.set('part', neighbor.part);
        if (!url.hash && neighbor.anchor) url.hash = neighbor.anchor;
        if (preview) url.searchParams.set('preview', '1');
        anchor.href = url.href;
      }
    }
  }
  if (hasFullDom && pagination && current) {
    const studies = course.studyLinks?.[chapter] || [];
    const more = document.createElement('aside');
    more.className = 'related-studies';
    function addLink(href, label) {
      const link = document.createElement('a');
      const url = new URL(href, document.baseURI);
      if (preview) url.searchParams.set('preview', '1');
      link.href = url.href;
      link.textContent = label;
      more.append(link);
    }
    if (chapter === 'F.03') {
      const title = document.createElement('strong');
      title.textContent = '接下来，选一个想做的任务';
      more.append(title);
      for (const [code, question] of [
        ['F.09','用简介推荐一本刚上架的书'],
        ['G.01','检查输出，再给现有候选重排'],
        ['F.05','从全目录生成下一本书的编码']
      ]) {
        const target = chapters.find(item => item.code === code);
        if (target?.href) addLink(target.href+'?route=llmrec', code+' · '+question);
      }
    }
    for (const study of studies) addLink(study.href, study.label+' · '+study.title);
    if (more.childElementCount) pagination.before(more);
  }
  // Auto-render clickable prerequisite pills from curriculum metadata.
  if (hasFullDom && current && Array.isArray(current.prerequisites) && current.prerequisites.length && !document.getElementById('lessonPrereqBar')) {
    const hero = document.querySelector('.lesson-hero, .chapter-hero');
    if (hero) {
      const byCode = new Map(chapters.map(c => [c.code, c]));
      const bar = document.createElement('div');
      bar.className = 'prereq-strip';
      bar.id = 'lessonPrereqBar';
      const heading = document.createElement('span');
      heading.className = 'prereq-label';
      heading.textContent = '先修建议';
      bar.append(heading);
      // Keep authored explanations intact. Only add prerequisites not already linked there.
      const explained = new Set([...document.querySelectorAll('main p, .reading-shell p')]
        .filter(p => /^(建议|推荐)?先修[：:]/.test(p.textContent.trim()) || /-prerequisites$/.test(p.id || ''))
        .flatMap(p => [...p.querySelectorAll('a[href]')].map(a => a.getAttribute('href').split(/[?#]/)[0])));
      for (const rawItem of current.prerequisites) {
        const item = String(rawItem).trim();
        if (!item) continue;
        const isOptional = /选修|回补|查阅|基础概念|深入|扩展|后续|仅|可先/.test(item);
        const matches = [...item.matchAll(/(?<![A-Za-z0-9])((?:0|M|[A-I]|P)\.(?:\d{2}|P\d))(?![A-Za-z0-9])/g)];
        if (matches.length === 1 && matches[0].index === 0) {
          const code = matches[0][1];
          const target = byCode.get(code);
          if (target && explained.has(target.href)) continue;
          const rest = item.slice(code.length).trim();
          const pill = document.createElement(target?.href ? 'a' : 'span');
          pill.className = 'prereq-pill' + (isOptional ? ' optional' : '');
          if (target?.href) {
            const href = target.href + (preview ? '?preview=1' : '');
            pill.href = href;
          }
          const shortTitle = target ? target.title.split(/[：:]/)[0] : '';
          pill.textContent = target ? `${code} ${shortTitle}${rest ? ' ' + rest : ''}` : item;
          bar.append(pill);
        } else {
          const span = document.createElement('span');
          span.className = 'prereq-pill' + (isOptional ? ' optional' : '');
          span.textContent = item;
          bar.append(span);
        }
      }
      if (bar.childElementCount > 1) hero.append(bar);
    }
  }
  // Whitelisted progressive-disclosure folding for post-patched CPU / SmolLM2实操 appendices.
  const alwaysFoldIds = new Set([
    'rm-cpu-practice', 'lrf-cpu-practice', 'gr-cpu-practice',
    'if-foundation', 'ep-foundation', 'ev2-foundation', 'enc3-foundation',
    'pretrained-dpo'
  ]);
  const collapsedDrawers = new Map();
  if (hasFullDom) {
    for (const sec of sections) {
      const id = sec.id;
      const shouldFold = alwaysFoldIds.has(id) ||
        (id === 'tf-foundation' && chapter !== 'D.01') ||
        (id === 'foundation-local' && chapter !== 'G.01');
      if (!shouldFold || sec.querySelector(':scope > details.appendix-drawer')) continue;
      const h2 = sec.querySelector(':scope > h2');
      if (!h2) continue;
      const nodesToMove = [];
      let cursor = h2.nextSibling;
      while (cursor) {
        const nextNode = cursor.nextSibling;
        nodesToMove.push(cursor);
        cursor = nextNode;
      }
      if (!nodesToMove.length) continue;
      const firstPara = nodesToMove.find(n => n.nodeType === 1 && n.tagName === 'P');
      const snippet = firstPara ? firstPara.textContent.replace(/\s+/g, ' ').trim() : '';
      const shortSnippet = snippet.length > 54 ? snippet.slice(0, 54) + '…' : snippet;
      const details = document.createElement('details');
      details.className = 'appendix-drawer';
      details.dataset.appendixFor = id;
      const summary = document.createElement('summary');
      const titleText = sectionTitle(sec).replace(/^真实评测桥接\s*·\s*/, '');
      summary.innerHTML = `<span class="appendix-badge">延伸实践 · 选读</span><span class="appendix-title">${escape(titleText)}</span>${shortSnippet ? `<span class="appendix-preview">${escape(shortSnippet)}</span>` : ''}`;
      const body = document.createElement('div');
      body.className = 'appendix-drawer-body';
      for (const node of nodesToMove) body.appendChild(node);
      details.append(summary, body);
      sec.appendChild(details);
      sec.classList.add('has-appendix-drawer');
      collapsedDrawers.set(id, details);
      details.addEventListener('toggle', scheduleReading);
    }
    // H.06 ?part=basic focus mode: show Evaluation Basics + 3 basic exercises cleanly, collapse extended sections.
    if (chapter === 'H.06' && stepPart === 'basic') {
      const basicsSec = document.getElementById('basics');
      const basicEnd = document.getElementById('basic-end');
      const extendedIds = ['extended', 'selection', 'judge', 'practice', 'recap', 'trace-evidence', 'ep-foundation', 'ev2-foundation', 'enc3-foundation'];
      const extendedEls = extendedIds.map(id => document.getElementById(id)).filter(Boolean);
      const llmSteps = routeIndex >= 0 ? route : (course?.routes?.llmSteps || []);
      const basicIdx = llmSteps.findIndex(s => s.code === 'H.06' && s.part === 'basic');
      const extIdx = llmSteps.findIndex(s => s.code === 'H.06' && s.part === 'extended');
      const basicStepNo = basicIdx >= 0 ? basicIdx + 1 : 3;
      const extStepNo = extIdx >= 0 ? extIdx + 1 : 20;
      if (basicsSec && !document.getElementById('evalBasicBanner')) {
        const banner = document.createElement('aside');
        banner.className = 'note eval-focus-banner';
        banner.id = 'evalBasicBanner';
        banner.innerHTML = `<strong>基础聚焦模式（第 ${basicStepNo} 步 · 评估基础）：</strong>本阶段只需读完「01 任务定义 → 02 数据切分 → 03 总体与分组指标」并完成下方 3 道基础自测，即可直接进入 <strong>D.03 分词</strong>。后半段进阶评估与本地实操已自动折叠，将在第 ${extStepNo} 步回访。`;
        basicsSec.insertBefore(banner, basicsSec.querySelector('h2')?.nextSibling || null);
      }
      if (basicEnd && !document.getElementById('basicPracticeBox')) {
        const box = document.createElement('div');
        box.className = 'basic-practice-box';
        box.id = 'basicPracticeBox';
        const h3 = document.createElement('h3');
        h3.textContent = '基础自测（3 题，完成后即可继续 D.03）';
        box.append(h3);
        for (const qid of basicQuestions) {
          const form = document.getElementById(qid);
          if (form) box.appendChild(form);
        }
        basicEnd.parentNode.insertBefore(box, basicEnd);
      }
      if (extendedEls.length && !document.getElementById('evalAdvancedDrawer')) {
        const drawer = document.createElement('details');
        drawer.className = 'eval-advanced-drawer';
        drawer.id = 'evalAdvancedDrawer';
        const sum = document.createElement('summary');
        sum.innerHTML = `<span class="appendix-badge">第 ${extStepNo} 步回访内容</span><span class="appendix-title">展开本页进阶评估（困惑度、测试选择偏差、Bootstrap、LLM 裁判与本地评测实操）</span>`;
        const wrap = document.createElement('div');
        wrap.className = 'eval-advanced-body';
        extendedEls[0].parentNode.insertBefore(drawer, extendedEls[0]);
        for (const el of extendedEls) wrap.appendChild(el);
        drawer.append(sum, wrap);
        drawer.addEventListener('toggle', scheduleReading);
      }
    }
    function openAncestorDrawers(targetId) {
      if (!targetId) return;
      const target = document.getElementById(targetId);
      if (!target) return;
      if (collapsedDrawers.has(targetId)) collapsedDrawers.get(targetId).open = true;
      let node = target;
      while (node && node !== document.body) {
        if (node.tagName === 'DETAILS') node.open = true;
        node = node.parentElement;
      }
    }
    const openFromHash = () => {
      const h = (root.location && root.location.hash || '').replace(/^#/, '');
      if (h) openAncestorDrawers(decodeURIComponent(h));
    };
    openFromHash();
    addEventListener('hashchange', openFromHash);
    if (nav) {
      nav.querySelectorAll('.lesson-toc a[href^="#"]').forEach(a => {
        a.addEventListener('click', () => openAncestorDrawers(a.getAttribute('href').slice(1)));
      });
    }
  }
  // Unmarked tables and code samples only need a tab stop while they scroll.
  if (hasFullDom && typeof root.ResizeObserver === 'function') {
    const observer = new root.ResizeObserver(entries => {
      for (const {target} of entries) {
        const overflow = target.clientWidth > 0 && target.scrollWidth > target.clientWidth + 1;
        if (target.matches('.lesson-wide-plot')) target.classList.toggle('has-overflow', overflow);
        else if (overflow) target.tabIndex = 0;
        else target.removeAttribute('tabindex');
      }
    });
    // Some lesson scripts build their matrix tables during page initialization.
    addEventListener('load', () => {
      document.querySelectorAll('main :is(.table-scroll, .formula, pre):not([tabindex]), main .lesson-wide-plot')
        .forEach(region => observer.observe(region));
    }, {once:true});
  }
  function revealActive(link) {
    if (!link) return;
    const list = link.parentElement;
    const {top, bottom} = link.getBoundingClientRect();
    const box = list.getBoundingClientRect();
    if (top < box.top) list.scrollTop += top - box.top;
    else if (bottom > box.bottom) list.scrollTop += bottom - box.bottom;
  }
  let scheduled = false, previousSection = -1, previousCount = 0;
  function reading() {
    scheduled = false;
    if (!sections.length) return;
    const visible = sections.filter(section => !section.closest('details:not([open])'));
    if (!visible.length) return;
    const active = visible.filter(section => section.getBoundingClientRect().top <= innerHeight * .4).at(-1) || visible[0];
    const index = sections.indexOf(active);
    if (index === previousSection && visible.length === previousCount) return;
    previousSection = index;
    previousCount = visible.length;
    const links = nav ? [...nav.querySelectorAll('.lesson-toc a')] : [];
    revealActive(links[index]);
    links.forEach((a,i) => { a.classList.toggle('active',i === index); if(i === index)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current'); });
    const label = document.getElementById('readingLabel'), bar = document.getElementById('readingBar');
    const position = visible.indexOf(active) + 1;
    if (label) label.textContent = '目录位置 · ' + position + ' / ' + visible.length;
    if (bar) bar.style.width = position / visible.length * 100 + '%';
  }
  function scheduleReading() {
    if (!scheduled) { scheduled = true; requestAnimationFrame(reading); }
  }
  addEventListener('scroll', scheduleReading, {passive:true});
  addEventListener('resize', scheduleReading);
  reading();
})(typeof globalThis !== 'undefined' ? globalThis : window);
