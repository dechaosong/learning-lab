// Shared by file: lessons and the self-contained project edition.
(() => {
  'use strict';
  const preview = new URLSearchParams(location.search).get('preview') === '1';
  const make = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  function button(title, action, label = title) {
    const control = make('button', '', title);
    control.type = 'button';
    control.setAttribute('aria-label', label);
    control.addEventListener('click', action);
    return control;
  }
  function sheet(name, kind) {
    const modal = make('dialog', 'reader-sheet ' + kind);
    modal.setAttribute('aria-label', name);
    const heading = make('header');
    const done = button('完成', () => modal.close());
    heading.append(make('strong', '', name), done);
    modal.append(heading);
    modal.addEventListener('click', e => {
      if (e.target !== modal) return;
      const box = modal.getBoundingClientRect();
      if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
        modal.close();
    });
    document.body.append(modal);
    modal.addEventListener('close', () => modal.remove(), {once:true});
    return modal;
  }

  const nav = document.querySelector('.lesson-nav');
  const legacy = document.querySelector('.course-shell .course-quicklinks, .workshop > .topbar, body > .course-nav nav');
  const allForms = Array.from(document.querySelectorAll('form.numeric-exercise, form.choice-exercise, [data-quick-quiz]'));
  const part = document.body.dataset.lessonPart;
  const forms = part ? allForms.filter(f=>f.dataset.evalPart===part) : allForms;
  const sectionName = part === 'basic' ? '评估基础' : '评估扩展';
  const setting = 'learning-lab-reading-size-v1';
  const sizes = [15,17,19,21,24];
  let size = 17;
  if (!preview) {
    try {
      const stored = Number(localStorage.getItem(setting));
      if (sizes.includes(stored)) size = stored;
    } catch { /* Private browsing can disable storage. */ }
  }
  const applySize = () => document.documentElement.style.setProperty('--reading',size+'px');
  // Focus mode lasts only on this page. Keep the text being read in view when the rail goes away.
  let strip;
  function focusReading(on) {
    const anchor = document.elementsFromPoint(innerWidth/2, innerHeight/3)
      .find(el=>el.closest('main') && el !== document.querySelector('main'));
    const top = anchor?.getBoundingClientRect().top;
    document.documentElement.classList.toggle('focus-reading',on);
    if (on) {
      strip = make('div','focus-strip');
      strip.append(button('退出专注',()=>focusReading(false)),button('Aa',showType,'正文字号'));
      if (forms.length) strip.append(button('练习',showExercises,'本章练习'));
      document.body.prepend(strip);
    } else strip?.remove();
    if (anchor) window.scrollBy({top:anchor.getBoundingClientRect().top-top,behavior:'instant'});
    (on ? strip.firstChild : document.querySelector('.type-trigger'))?.focus({preventScroll:true});
  }
  document.addEventListener('keydown',event=>{
    if (event.key === 'Escape' && strip?.isConnected && !document.querySelector('dialog[open]')) focusReading(false);
  });
  function centerLink(panel) {
    if (!window.LabStudy) return;
    const link = make('a','reader-center','学习中心 · 错题与进度 →');
    link.href = 'study-center.html'+(preview?'?preview=1':'')+'#retry';
    panel.append(link);
  }
  function showType() {
    const panel = sheet('正文字号', 'type-panel');
    const example = make('p','type-example','从一条直线开始，看看模型是怎样学会预测的。');
    const line = make('div','size-line');
    const value = make('output');
    const smaller = button('A', () => change(sizes[sizes.indexOf(size)-1]), '缩小字号');
    const larger = button('A', () => change(sizes[sizes.indexOf(size)+1]), '放大字号');
    const reset = button('恢复默认', () => change(17));
    const note = make('small','',preview ? '预览时只调整当前页。' : '本浏览器中的课程共用此设置。');
    const update = () => {
      applySize();
      smaller.disabled = size === sizes[0];
      larger.disabled = size === sizes.at(-1);
      value.textContent = size + ' px';
      reset.disabled = size === 17;
    };
    function change(next) {
      size = next;
      update();
      if (!preview) {
        try { localStorage.setItem(setting, String(size)); }
        catch { note.textContent = '浏览器无法保存设置，本次调整仅在当前页生效。'; }
      }
    }
    line.append(smaller, value, larger);
    panel.append(example, line, reset, note);
    if (document.querySelector('.lesson-shell .lesson-main, .course-shell .reading-shell') && !document.body.dataset.workshop) {
      const on = Boolean(strip?.isConnected);
      const toggle = button(on?'退出专注':'专注阅读',()=>{
        panel.close();
        focusReading(!on);
      });
      const row = make('div','focus-option');
      row.append(toggle);
      panel.append(row);
    }
    centerLink(panel);
    update();
    panel.showModal();
  }
  function showExercises() {
    const panel = sheet('本章练习', 'exercise-panel');
    const list = make('div','exercise-list');
    const chapter = document.body.dataset.chapter;
    const previous = !preview && window.Lesson?.readProgress?.()[chapter]?.exercises;
    const open = !preview && window.Lesson?.openQuestions?.();
    let passed = 0;
    for (const [index, form] of forms.entries()) {
      const state = form.dataset.answerState || form.querySelector('.feedback')?.dataset.state;
      const correct = state === 'correct';
      if (correct) passed++;
      const status = correct ? '本次答对' : state === 'incorrect' || open?.[chapter+'/'+form.id] ? '再试一次' :
        previous?.[form.id] ? '曾经答对' : '待作答';
      const prompt = form.querySelector('legend, p, label, h3, h4, strong');
      const title = prompt?.textContent.trim().replace(/\s+/g,' ') || form.closest('section')?.querySelector('h2')?.textContent || '练习';
      const label = part ? title.replace(/^\d+\.\s*/,'') : title;
      const row = button('', () => {
        panel.close();
        for (let el = form.parentElement; el; el = el.parentElement) {
          if (el.tagName === 'DETAILS') el.open = true;
        }
        const field = form.querySelector('input:checked, input:not([type="radio"]),[aria-pressed=true]') || form.querySelector('input,button[data-question]');
        field?.focus({preventScroll:true});
        form.scrollIntoView({block:'start'});
      }, (index+1) + ' · ' + label + '，' + status);
      row.append(make('b','',String(index+1)),make('span','',label),make('small',status==='再试一次'?'incorrect':state,status));
      list.append(row);
    }
    panel.append(make('p','',(part ? sectionName+' · ' : '')+'本次答对 ' + passed + ' / ' + forms.length + ' 道自动判分题。点击题目回到原文。'),list);
    if (part) {
      const other = part === 'basic' ? 'extended' : 'basic';
      const jump = make('a','reader-center',(other==='extended'?'评估扩展':'评估基础')+' · 另有 '+(allForms.length-forms.length)+' 题 →');
      const url = new URL(location.href);
      url.searchParams.set('part',other);
      url.hash = other==='extended'?'extended':'basics';
      jump.href = url.href;
      panel.append(jump);
    }
    centerLink(panel);
    panel.showModal();
  }

  if (nav || legacy) {
    applySize();
    const tools = make('div','reader-tools');
    const type = button('Aa',showType,'正文字号');
    type.className = 'type-trigger';
    type.setAttribute('aria-haspopup','dialog');
    tools.append(type);
    if (nav) {
      const toggle = nav.querySelector('.nav-mobile-toggle');
      const glossary = nav.querySelector('.glossary-link');
      if (glossary) {
        glossary.setAttribute('aria-label','术语速查');
        glossary.textContent = '术语';
        tools.prepend(glossary);
      }
      const brand = nav.querySelector('.brand');
      brand?.setAttribute('aria-label','返回学习实验室');
      (nav.querySelector('.find-study') || brand)?.after(tools);
      if (toggle) {
        toggle.setAttribute('aria-label',toggle.textContent.trim());
        toggle.textContent = '目录';
        document.addEventListener('keydown', e => {
          if (e.key === 'Escape' && nav.dataset.expanded === 'true' && !document.querySelector('dialog[open]')) {
            toggle.click();
            toggle.focus();
          }
        });
        document.addEventListener('click',e => {
          if (nav.dataset.expanded === 'true' && !nav.contains(e.target) && !e.target.closest('dialog')) toggle.click();
        });
      }
      // Keep links to the original module in the outline. Project toolbars have independent commands.
      const crumb = document.querySelector('.lesson-main > .topbar');
      if (crumb?.children.length === 2 && crumb.firstElementChild.matches('a') && crumb.lastElementChild.matches('span') && brand && nav.querySelector('#markRead')) {
        crumb.hidden = true;
        crumb.classList.add('reader-duplicate');
      }
    } else legacy.append(tools);
    if (forms.length) {
      const exercises = button('练习',showExercises,'本章练习');
      exercises.append(make('span','',String(forms.length)));
      exercises.setAttribute('aria-haspopup','dialog');
      exercises.className = 'exercise-trigger';
      tools.append(exercises);
    }
  }

  function showGraph(originals, initial, caption) {
    const panel = sheet('查看图解','graph-panel');
    const frame = make('div','graph-frame');
    frame.tabIndex = 0;
    frame.setAttribute('aria-label','放大后可滑动或用方向键查看各部分');
    const image = make('img');
    const info = make('div','graph-note');
    const controls = make('div','graph-controls');
    const fit = button('适应屏幕', () => zoom(1));
    const less = button('−', () => zoom(scale-.5),'缩小图解');
    const more = button('+', () => zoom(scale+.5),'放大图解');
    const percent = make('output');
    let scale = 1;
    function zoom(next) {
      const centerX = (frame.scrollLeft + frame.clientWidth/2) / frame.scrollWidth;
      const centerY = (frame.scrollTop + frame.clientHeight/2) / frame.scrollHeight;
      scale = next;
      image.style.width = scale * 100 + '%';
      percent.textContent = (scale * 100) + '%';
      less.disabled = fit.disabled = scale === 1;
      more.disabled = scale === 5;
      frame.scrollLeft = centerX * frame.scrollWidth - frame.clientWidth/2;
      frame.scrollTop = centerY * frame.scrollHeight - frame.clientHeight/2;
    }
    const tabs = make('div','graph-choices');
    function view(index) {
      const source = originals[index];
      image.alt = source.alt;
      image.src = source.src;
      info.textContent = source.alt || caption;
      Array.from(tabs.children).forEach((tab,i) => tab.setAttribute('aria-pressed',String(i===index)));
      zoom(1);
      frame.scrollTo(0,0);
    }
    if (originals.length > 1) {
      originals.forEach((_,i) => tabs.append(button('图 '+(i+1),()=>view(i))));
      panel.append(tabs);
    }
    controls.append(less,percent,more,fit);
    frame.append(image);
    panel.append(frame,controls,info);
    panel.showModal();
    view(initial);
  }
  for (const figure of document.querySelectorAll('figure.course-figure,figure.visual-pair')) {
    const pictures = Array.from(figure.querySelectorAll('img'));
    const caption = figure.querySelector('figcaption');
    if (!caption || !pictures.length) continue;
    const bar = make('div','figure-tools');
    pictures.forEach((img,i) => {
      const label = pictures.length > 1 ? '放大图 '+(i+1) : '放大图解';
      const trigger = button(label, () => showGraph(pictures,i,caption.textContent));
      trigger.setAttribute('aria-haspopup','dialog');
      bar.append(trigger);
    });
    figure.append(bar);
  }
})();
