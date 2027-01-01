// Independent coding tasks. Both the offline page and the downloaded checker
// use the same examples. Drafts never run during restoration or navigation.
(function (root) {
  'use strict';
  function program(source, check, cli=false) {
    const send = cli
      ? 'console.log(result.text); if (!result.ok) process.exitCode = 1;'
      : 'postMessage(result);';
    return `'use strict';
function verify() {
  const assert = (pass, reason) => { if (!pass) throw Error(reason); };
${source}

${check}
}
let result;
try { result = {ok:true, text:String(verify())}; }
catch (error) { result = {ok:false, text:error.message || String(error)}; }
${send}
`;
  }

  function mount(tasks) {
    const id = document.body.dataset.extension;
    const key = 'learning-lab-extension-v1-' + id + '-';
    const preview = new URLSearchParams(location.search).get('preview') === '1';
    const blocks = [...document.querySelectorAll('[data-exercise]')];
    if (tasks.length !== blocks.length) throw Error('练习数量与题目不符');
    const make = (tag, text, cls) => {
      const el = document.createElement(tag);
      if (text) el.textContent = text;
      if (cls) el.className = cls;
      return el;
    };
    if (preview) {
      for (const a of document.querySelectorAll('a[href*=".html"]')) {
        if (!/^[-\w]+\.html(?:[?#]|$)/.test(a.getAttribute('href'))) continue;
        const url = new URL(a.href);
        url.searchParams.set('preview','1');
        a.href = url.href;
      }
    }
    const meta = make('div', '', 'task-progress');
    const message = make('span', preview ? '预览模式，草稿仅本页有效。' : '代码草稿保存在本浏览器。');
    const resume = make('a');
    const jump = make('nav', '', 'extension-toc');
    jump.setAttribute('aria-label','本页目录');
    for (const heading of document.querySelectorAll('.article-section[id] > h2')) {
      const link = make('a', heading.textContent);
      link.href = '#' + heading.parentElement.id;
      jump.append(link);
    }
    meta.append(resume, message);
    document.querySelector('.lesson-hero').append(meta, jump);
    function save(name,value) {
      if (preview) return;
      try { localStorage.setItem(key+name, value); }
      catch { message.textContent = '未能保存草稿，请下载代码。'; }
    }
    function read(name) {
      if (preview) return null;
      try { return localStorage.getItem(key+name); }
      catch { message.textContent = '存储不可用，请下载代码。'; return null; }
    }
    const passed = tasks.map((_,i)=>!!read('code'+i)?.trim() && read('code'+i+'-ok')==='1');
    function update() {
      const count = passed.filter(Boolean).length;
      const last = read('last');
      const first = passed.findIndex(ok=>!ok) + 1;
      const target = blocks.find(b=>b.id===last && b.dataset.passed==='false');
      resume.href = '#' + (target?.id || 'task'+(first || 1));
      resume.textContent = `编程验收 ${count} / ${tasks.length} · ${first ? '去练习' : '回看代码'} →`;
    }
    const control = (label, handler, cls='btn')=>{
      const b = make('button',label,cls);
      b.type = 'button';
      b.onclick = handler;
      return b;
    };
    tasks.forEach(({title,prompt,starter,reference,check},i)=>{
      const box = blocks[i], codeKey = 'code'+i;
      const number = i+1;
      box.id = 'task'+number;
      box.dataset.passed = String(passed[i]);
      const heading = make('h3',number+' · '+title);
      const instructions = make('p',prompt);
      const editor = make('textarea');
      editor.setAttribute('aria-label',title+'，JavaScript 代码');
      editor.spellcheck = false;
      editor.autocapitalize = 'off';
      editor.rows = Math.max(6, Math.min(13, starter.split('\n').length+1));
      editor.value = read(codeKey) ?? starter;
      const result = make('p',passed[i] ? '上次验收通过。' : '请补全函数，再运行检查。');
      result.setAttribute('role','status');
      const details = make('details');
      const summary = make('summary','参考实现和验收条件');
      details.append(summary, make('pre',reference), make('pre',check));
      let revision=0, previous;
      function invalidate() {
        revision++;
        passed[i]=false;
        box.dataset.passed = 'false';
        save(codeKey+'-ok','0');
        save(codeKey,editor.value);
        save('last',box.id);
        result.textContent='代码有改动，请重新验收。';
        update();
      }
      editor.oninput = invalidate;
      function replace(value) {
        previous = editor.value;
        undo.hidden = false;
        editor.value = value;
        invalidate();
        editor.focus({preventScroll:true});
      }
      const undo = control('撤销替换',()=>{ editor.value = previous; undo.hidden = true; invalidate(); });
      undo.hidden=true;
      const run = control('运行检查', async ()=>{
        const current = revision;
        run.disabled=true;
        result.textContent='检查中…';
        const report = await runPractice(program(editor.value,check));
        run.disabled=false;
        if (current!==revision) return;
        passed[i]=report.ok;
        box.dataset.passed = String(report.ok);
        save(codeKey,editor.value);
        save(codeKey+'-ok',report.ok?'1':'0');
        save('last',box.id);
        result.textContent=(report.ok?'通过 · ':'未通过 · ')+report.text;
        update();
      },'btn primary');
      editor.addEventListener('keydown',event=>{
        if (event.key==='Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          run.click();
        }
      });
      const actions=make('div','','toolbar');
      actions.append(run,control('恢复起步代码',()=>replace(starter)),undo,control('下载代码与检查器',()=>{
        const blob = new Blob([program(editor.value,check,true)], {type:'text/plain;charset=utf-8'});
        const a = make('a');
        a.href = URL.createObjectURL(blob);
        a.download = id+'-task'+number+'.cjs';
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),4000);
      }));
      details.append(control('放入参考代码',()=>{replace(reference);details.open=false;}));
      box.append(heading,instructions,editor,actions,result,details);
      if (!i) box.append(make('p','可按 ⌘ / Ctrl + Enter 检查。下载后，用 Node.js 运行文件可复验。只运行自己信任的代码。','small muted'));
    });
    update();
    if (/^#task[12]$/.test(location.hash)) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }
  if (typeof module!=='undefined' && module.exports) module.exports={program};
  else root.ProjectExtension={mount};
})(globalThis);
