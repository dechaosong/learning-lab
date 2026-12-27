// 练习页只保存本页的草稿与续读位置。公共答题、目录和术语沿用 lesson 与 study。
(function () {
  'use strict';
  const byId = id => document.getElementById(id);
  const preview = new URLSearchParams(location.search).get('preview') === '1';
  const name = document.body.dataset.project;
  const book = name === 'radio'
    ? workbook(name, radioProject, radioData(SmallRecommenderProject), radioLessons, radioMain)
    : workbook(name, agentProject, agentData(RecommenderAssistantProject, CapstoneEvidence), agentLessons, agentMain);
  const {steps, initial} = book;
  const prefix = 'learning-lab-build-v1-' + name + '-';
  const storageNote = byId('saveNote');
  const unavailable = () => { storageNote.textContent = '无法保存到浏览器。离开前可下载自己的代码。'; };
  function get(key) {
    if (preview) return null;
    try { return localStorage.getItem(prefix + key); } catch { unavailable(); return null; }
  }
  function save(key, value) {
    if (preview) return;
    try { localStorage.setItem(prefix + key, value); } catch { unavailable(); }
  }
  if (preview) storageNote.textContent = '预览模式，草稿与学习记录仅本页有效。';
  const title = document.querySelector('.nav-chapter');
  title.textContent = '编程实战 · ' + steps.length + ' 课';
  const heading = document.createElement('b');
  heading.textContent = document.querySelector('h1').textContent;
  title.append(heading);
  document.querySelector('.nav-bottom a').href = 'index.html#build';
  document.querySelector('.nav-bottom a').textContent = '← 返回实战课';
  const links = [...document.querySelectorAll('#lessonToc a')];
  const saved = get('last');
  const resume = byId('resume');
  if (links.some(a => a.hash === '#' + saved)) {
    resume.hidden = false;
    resume.href = '#' + saved;
    resume.textContent = saved === 'finish' ? '继续验收' : '继续第 ' + saved.slice(4) + ' 课';
  }
  // 直接打开封面不会清掉此前的续读点。
  let last = saved, queued = false;
  function remember() {
    queued = false;
    const active = document.querySelector('#lessonToc .active');
    if (!active || active.hash.slice(1) === last) return;
    if (document.querySelector(active.hash).getBoundingClientRect().top <= innerHeight * 0.4) {
      last = active.hash.slice(1);
      save('last', last);
    }
  }
  addEventListener('scroll', () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(remember);
  }, {passive:true});
  addEventListener('pagehide', remember);
  if (preview) {
    for (const link of document.querySelectorAll('a[href*=".html"]')) {
      const url = new URL(link.href);
      url.searchParams.set('preview','1');
      link.href = url.href;
    }
  }

  // 学习者的代码只在无同源权限的临时 frame 内运行。Worker 独立线程可被限时终止。
  // frame 的程序固定，用户输入作为消息传给 Worker，绝不放进页面 HTML。
  function execute(code) {
    return new Promise(resolve => {
      const frame = document.createElement('iframe');
      frame.hidden = true;
      frame.sandbox = 'allow-scripts';
      frame.title = '离线练习检查';
      frame.srcdoc = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; worker-src blob:; connect-src \'none\'">' +
        '<script>onmessage = ({data}) => {' +
        'const done = value => parent.postMessage(value, "*");' +
        'try {const worker = new Worker(URL.createObjectURL(new Blob([data], {type:"text/javascript"})));' +
        'worker.onmessage = event => {worker.terminate(); done(event.data)};' +
        'worker.onerror = e => {e.preventDefault(); worker.terminate(); done({ok:false, text:e.message})};' +
        'setTimeout(()=>{worker.terminate();done({ok:false,text:"超过 3 秒，请检查循环停止条件。"})},3000);' +
        '}catch(e){done({ok:false,text:e.message})}};<\/script>';
      const timer = setTimeout(() => finish({ok:false,text:'未能启动检查。可下载代码，在 Node.js 中检查。'}), 5000);
      function finish(result) {
        clearTimeout(timer);
        window.removeEventListener('message', receive);
        frame.remove();
        resolve(result);
      }
      function receive(event) {
        if (event.source !== frame.contentWindow || typeof event.data?.text !== 'string') return;
        finish({ok:event.data.ok === true, text:event.data.text.slice(0, 3000)});
      }
      window.addEventListener('message', receive);
      frame.onload = () => frame.contentWindow.postMessage(code, '*');
      document.body.append(frame);
    });
  }

  const editors = [], passed = new Set();
  function refresh() {
    byId('codeCount').textContent = '当前代码通过 ' + passed.size + ' / ' + steps.length + ' 课';
    links.forEach((a,i) => a.classList.toggle('checked', passed.has(i)));
  }
  const drafts = () => editors.map(el => el.value);
  function result(out, message, state = '') {
    out.textContent = message;
    out.dataset.state = state;
  }
  const all = byId('allResult');
  let revision = 0;
  function collectLogs() {
    const log = [];
    console.log = (...values) => {
      if (log.length < 6) log.push(values.map(x => typeof x === 'object' ? JSON.stringify(x) : String(x)).join(' ').slice(0,300));
    };
    return log;
  }
  function workerCheck(number, log) {
    try {
      const message = check(number);
      postMessage({ok:true, text:[message, ...log].join('\n')});
    } catch (e) {
      postMessage({ok:false, text:[String(e.message || e), ...log].join('\n')});
    }
  }

  async function run(button, out, single) {
    const current = revision;
    result(out, '正在本地检查…');
    button.disabled = true;
    const code = "'use strict';\n" + collectLogs.toString() + '\nconst printed = collectLogs();\n' +
      book.source(drafts(), single) + '\n' + workerCheck.toString() +
      '\nworkerCheck(' + (single || 'undefined') + ', printed);';
    const res = await execute(code);
    button.disabled = false;
    if (revision !== current) { result(out, '代码有变化，请重新运行。'); return; }
    result(out, res.text, res.ok ? 'correct' : 'incorrect');
    if (res.ok) {
      steps.forEach(({key}, i) => {
        if (single && i + 1 !== single) return;
        passed.add(i);
        save(key + '-ok', '1');
        Lesson.recordExercise('code-' + key, true);
      });
      refresh();
    }
  }

  steps.forEach(({key, answer, starter}, i) => {
    const n = i + 1;
    const host = document.querySelector('[data-code="' + key + '"]');
    const next = i + 1 < steps.length ? '#step' + (n + 1) : '#finish';
    host.insertAdjacentHTML('afterbegin', '<h3>动手写 <code>' + key + '</code></h3>');
    host.insertAdjacentHTML('beforeend',
      '<label class="sr-only" for="edit-' + key + '">第 ' + n + ' 课 JavaScript 代码</label>' +
      '<textarea id="edit-' + key + '" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea>' +
      '<div class="toolbar"><button type="button" class="btn primary run">运行本课</button>' +
      '<button type="button" class="btn reset">恢复起步代码</button><button type="button" class="btn undo" hidden>撤销替换</button>' +
      '<a href="' + next + '">' + (next === '#finish' ? '验收项目' : '下一课') + ' →</a></div>' +
      '<output class="feedback" role="status"></output>' +
      '<details class="solution"><summary>参考实现与排错</summary><pre tabindex="0"></pre>' +
      '<div class="toolbar"><button type="button" class="btn fill">将参考实现放入编辑器</button></div></details>');
    const box = host.querySelector('textarea'), out = host.querySelector('output');
    const details = host.querySelector('.solution');
    details.querySelector('pre').after(host.querySelector('.hint'));
    details.querySelector('pre').textContent = answer;
    box.value = get(key) ?? starter;
    box.rows = Math.max(5, Math.min(15, box.value.split('\n').length + 1));
    editors.push(box);
    if (get(key + '-ok') === '1') { passed.add(i); result(out, '上次已通过本课检查。', 'correct'); }
    const undo = host.querySelector('.undo');
    let previous;
    function changed() {
      revision++;
      passed.delete(i);
      refresh();
      save(key + '-ok', '0');
      save(key, box.value);
      last = 'step' + n;
      save('last', last);
      result(out, '');
      result(all, '');
      result(sample, '');
    }
    function replace(code) {
      previous = box.value;
      box.value = code;
      box.rows = Math.max(5, Math.min(18, code.split('\n').length + 1));
      changed();
      undo.hidden = false;
      details.open = false;
      box.focus();
    }
    box.addEventListener('input', () => { undo.hidden = true; changed(); });
    undo.onclick = () => { replace(previous); undo.hidden = true; };
    host.querySelector('.fill').onclick = () => replace(answer);
    host.querySelector('.reset').onclick = () => replace(starter);
    const button = host.querySelector('.run');
    button.onclick = () => run(button, out, n);
    box.addEventListener('keydown', e => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) { e.preventDefault(); button.click(); }
    });
  });
  byId('checkAll').onclick = e => run(e.currentTarget, all);
  // 从控件取固定场景，只执行学习者当前版本，结果仅以纯文本展示。
  const scenario = byId('scenario');
  const sample = byId('sampleResult');
  scenario.onchange = () => result(sample, '');
  byId('tryMine').onclick = async e => {
    const button = e.currentTarget, current = revision, choice = scenario.value;
    button.disabled = true;
    result(sample, '正在运行你的代码…');
    const code = book.source(drafts()) + '\n' + showExample.toString() +
      '\nshowExample(' + JSON.stringify(name) + ', ' + JSON.stringify(choice) + ');';
    const res = await execute(code);
    button.disabled = false;
    if (current === revision && choice === scenario.value)
      result(sample, res.text, res.ok ? '' : 'incorrect');
  };
  function showExample(project, choice) {
    try {
      let message;
      if (project === 'radio') {
        const service = app.service();
        const describe = page => page.count + ' 行 · ' + page.feed.map(r =>
          r.id + ' ' + r.title + ' ' + r.score.toFixed(4)).join(' → ');
        message = describe(service.view());
        if (choice !== 'skip') service.click(choice);
        message += '\n' + describe(service.next());
      } else {
        const id = choice === 'total' ? 'Q01' : choice;
        const total = choice === 'total' ? 25 : null;
        const r = app.run(id, {total});
        message = r.trace.join('\n') + '\n' + app.judge(id,r,total) + ' · ' +
          (r.result?.kind || '无结果') + ' ' + (r.result?.items || []).map(x => x.title).join('、');
      }
      postMessage({ok:true,text:message});
    } catch (error) { postMessage({ok:false,text:error.message}); }
  }
  refresh();
  document.querySelectorAll('[data-download]').forEach(btn => {
    btn.onclick = () => {
      const kind = btn.dataset.download;
      const text = book.download(kind === 'starter' ? initial : kind === 'mine' ? drafts() : null);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], {type:'text/plain;charset=utf-8'}));
      a.download = name + (kind === 'answer' ? '-answer' : '') + '.cjs';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    };
  });
  if (name === 'radio') radioLab(book.app, book.data);
  else agentLab(book.app, book.data);
})();
