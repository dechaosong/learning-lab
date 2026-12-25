// Shared by the course home, lessons and reference pages. The catalog is local.
(function (root) {
  'use strict';

  function returnPoint(visit, plans, units, progress) {
    if (!visit) return null;
    const plan = plans.find(p => p.key === visit.route);
    if (visit.route && !plan) return null;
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

  if (typeof module !== 'undefined' && module.exports) module.exports = {returnPoint};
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
  root.LabStudy = {returnPoint, session, save};
  const units = [...COURSE.modules.flatMap(m => m.chapters), ...COURSE.guides,
    ...COURSE.mathematicsPages, ...COURSE.projects].filter(c => c.href);
  const code = document.body.dataset.chapter;
  function rememberPosition() {
    if (preview || !code) return;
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
      return;
    }
    for (const t of terms.slice(0, 4)) add('ai-glossary.html'+suffix+'#term-'+t.id, t.name+' · '+t.zh, t.definition);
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
      if (!root.AiTerms) {
        const dictionary = document.createElement('script');
        dictionary.src = 'assets/ai-terms.js';
        dictionary.onload = showResults;
        document.head.append(dictionary);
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
