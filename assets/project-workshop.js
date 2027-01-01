'use strict';

(function () {
  const $ = id=>document.getElementById(id);
  const name = document.body.dataset.workshop;
  const station = name==='station';
  const factory = station?stationLessons:mentorLessons;
  const kit = projectKit(name,factory,mountProduct,runPractice,mountField);
  const {stages,reference}=kit;
  const chapters=[...document.querySelectorAll('article[data-unit]')];
  const extras=[...document.querySelectorAll('article[data-extension]')];
  const prefix='learning-lab-project-v1-'+name+'-';
  const preview=new URLSearchParams(location.search).get('preview')==='1';
  const note=$('storage');
  const warn=()=>{note.textContent='本地存储不可用，离开前请下载 main.js。';};
  function read(key) {
    if (preview) return null;
    try {return localStorage.getItem(prefix+key);} catch {warn();return null;}
  }
  function write(key,value) {
    if (preview) return;
    try {localStorage.setItem(prefix+key,value);} catch {warn();}
  }
  if (preview) {
    note.textContent='预览模式，草稿与通过记录只在本页有效。';
    for (const a of document.querySelectorAll('a[href*=".html"]:not([href^="http"])')) {
      const href=new URL(a.href);
      href.searchParams.set('preview','1');
      a.href=href.href;
    }
  }
  const editors=stages.map((_,i)=>read('code'+i) ?? '');
  const source=n=>editors.slice(0,n).join('\n\n');
  let revision=0, passed=Math.max(0,Math.min(stages.length,Number(read('passed'))||0));
  const tasks=[];
  const extraTasks=[], drafts=extras.map((_,i)=>read('extraCode'+i) ?? '');
  let ownBase=read('extraBase')==='own';
  let extraPassed=Math.max(0,Math.min(extras.length,Number(read('extraPassed'))||0));
  const foundation=()=>ownBase?source(stages.length):reference;
  const extraSource=n=>[foundation(),...drafts.slice(0,n)].join('\n\n');
  const fullReference=reference+'\n\n'+kit.extra.reference;
  const toc=$('lessonToc');

  // These fixed-data illustrations call only the course implementation. Drafts run in Workers.
  const api = Object.fromEntries(factory().flatMap(([fns])=>fns.map(f=>[f.name,f])));
  function bars(panel,rows) {
    const nodes=rows.map(([label,value])=>{
      const row=document.createElement('div');
      const title=document.createElement('span'), track=document.createElement('span');
      const fill=document.createElement('i'), number=document.createElement('b');
      title.textContent=label;
      fill.style.width=(100*value)+'%';
      track.append(fill);
      number.textContent=value.toFixed(4);
      row.append(title,track,number);
      return row;
    });
    panel.querySelector('.bars').replaceChildren(...nodes);
  }
  function drawTraining() {
    const epochs=Number($('epochs').value);
    $('count').textContent=epochs;
    if (station) {
      const m=api.factors(api.sample().events.filter(e=>e.at===1),epochs);
      const predict=(u,id)=>api.sigmoid(api.dot(m.people.get(u),m.shows.get(id)));
      bars($('modelLab'),['U1','U2'].flatMap(u=>['A','B'].map(id=>[u+' × '+id,predict(u,id)])));
    } else {
      const x=Array.from($('observed').value,Number);
      bars($('modelLab'),Object.entries(api.learn(epochs)(x).scores));
    }
  }
  function drawDiagnosis() {
    if (station) {
      const {rows}=api.evaluate(api.sample(),3,Number($('laneWidth').value),Number($('cost').value));
      const mean=f=>rows.reduce((sum,r)=>sum+f(r),0)/rows.length;
      bars($('diagnosisLab'),[['候选覆盖',mean(r=>r.covered)],['排序 Recall@3',mean(r=>r.ranked.recall)],
        ['重排 Recall@3',mean(r=>r.final.recall)],['重排 NDCG@3',mean(r=>r.final.ndcg)]]);
    } else {
      const {report,grade}=api.run({limit:Number($('budget').value),fault:$('inject').value});
      const {result,trace,spent}=report;
      $('diagnosisLab').querySelector('.turns').replaceChildren(...trace.map(step=>{
        const li=document.createElement('li');
        const detail=step.status || (result.kind==='failed'?result.why:'根据回执提交');
        li.textContent=step.x.join('')+'　'+JSON.parse(step.raw).action+'　'+(step.call?'#'+step.call:'未调用工具')+'　'+detail;
        return li;
      }));
      $('reason').textContent='参考实现 · 执行 '+spent+' 次 · '+grade+' · '+
        (result.why || '每节 25 分钟，时长见 #'+result.items[0].source[1]);
    }
  }
  $('modelLab').oninput=drawTraining;
  $('diagnosisLab').oninput=drawDiagnosis;
  drawTraining();
  drawDiagnosis();
  function download(filename,text) {
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
    link.download=filename;
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  }
  function saveCode() {download('main.js',source(stages.length));}
  function update() {
    $('progress').textContent='连续通过 '+passed+' / '+stages.length+' 章';
    $('bar').style.width=100*passed/stages.length+'%';
    tasks.forEach(({link},i)=>link.classList.toggle('done',i<passed));
    $('extraProgress').textContent='进阶项目　'+extraPassed+' / '+extras.length;
    extraTasks.forEach(({link,select},i)=>{
      link.classList.toggle('done',i<extraPassed);
      select.value=ownBase?'own':'reference';
    });
    $('graduateStatus').textContent=passed===stages.length?'各章均已通过，最后再用完整文件验收一次。':
      '从第 '+(passed+1)+' 章继续。改动前面的代码后，需要重验后续章节。';
    $('continue').href=passed===stages.length?'#graduate':'#p'+(passed+1);
    $('continue').textContent=passed===stages.length?'验收我的应用 →':'继续第 '+(passed+1)+' 章 →';
  }
  function display(output,text,kind='') {
    output.textContent=text;
    output.dataset.kind=kind;
  }
  async function checkTo(n,button,out,extra=false) {
    const now=revision;
    if (extra && ownBase && passed!==stages.length) {
      display(out,'请先验收自己的九章主线，或切换到九章参考实现。进阶草稿会保留。','error');
      return false;
    }
    const missing=(extra?drafts:editors).slice(0,n).findIndex(code=>!code.trim());
    if (missing>=0) {
      display(out,(extra?'进阶':'')+'第 '+(missing+1)+' 章还是空的。这里从头执行你的文件，请先补齐前面的章节。','error');
      return false;
    }
    button.disabled=true;
    display(out,(extra?'进阶项目 · ':'')+'从第一章运行至第 '+n+' 章…');
    const result=await runPractice(extra?kit.extra.runChecks(extraSource(n),n):kit.runChecks(source(n),n));
    button.disabled=false;
    if (revision!==now) {display(out,'文件已变动，请重新验收。');return false;}
    if (extra) {
      extraPassed=result.ok?Math.max(extraPassed,n):Math.min(extraPassed,n-1);
      write('extraPassed',String(extraPassed));
    } else {
      passed=result.ok?Math.max(passed,n):Math.min(passed,n-1);
      write('passed',String(passed));
      if (ownBase && !result.ok) invalidateExtra(0);
    }
    display(out,result.text,result.ok?'ok':'error');
    update();
    return result.ok;
  }
  function invalidateExtra(i) {
    revision++;
    extraPassed=Math.min(i,extraPassed);
    write('extraPassed',String(extraPassed));
    for (const task of extraTasks.slice(i)) {
      display(task.out,'');
      for (const trace of task.traces) display(trace,'');
    }
    display($('extraOutput'),'');
    $('extraDelivery').hidden=true;
    $('extraMine').replaceChildren();
    update();
  }
  function invalidate(i) {
    revision++;
    passed=Math.min(i,passed);
    write('passed',String(passed));
    for (const task of tasks.slice(i)) {
      display(task.out,'');
      for (const trace of task.traces) display(trace,'');
    }
    display($('finalOutput'),'');
    display($('examOutput'),'');
    $('delivery').hidden=true;
    $('mine').replaceChildren();
    if (ownBase) invalidateExtra(0);
    update();
  }
  function experiment(js,example) {
    return `"use strict";try {
    const log=[];
    console.log=(...args)=>{if(log.length<12)log.push(args.map(x=>typeof x==='string'?x:JSON.stringify(x,null,2)).join(' '))};
    ${js}
    ;(()=>{
    ${example}
    })();postMessage({ok:true,text:log.join("\\n")||'没有打印内容。试试 console.log(变量)。'});
    }catch(e){postMessage({ok:false,text:String(e.message||e)})}`;
  }
  function menu(id,index,label) {
    const a=document.createElement('a');
    a.href='#'+id;
    const num=document.createElement('span');num.textContent=index;
    a.append(num,label);toc.append(a);
    return a;
  }
  function wireProbe(probe,n,extra) {
    const initial=probe.textContent.trim();
    probe.innerHTML=`<div class="microhead">实验 · 改一个输入再比较</div>
      <textarea class="probe" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="第 ${n} 章实验"></textarea>
      <div class="toolbar"><button class="btn ref">运行参考实验</button><button class="btn own">用我的代码跑</button><button class="plain original">还原输入</button></div>
      <output class="trace" role="status"></output>`;
    const box=probe.querySelector('textarea'), trace=probe.querySelector('output');
    if (probe.hasAttribute('data-extra')) box.setAttribute('aria-label','第 '+n+' 章追踪实验');
    box.value=initial;box.rows=Math.min(14,initial.split('\n').length+1);
    box.oninput=()=>display(trace,'');
    probe.querySelector('.original').onclick=()=>{box.value=initial;display(trace,'');};
    for (const mode of ['ref','own']) {
      const button=probe.querySelector('.'+mode);
      button.onclick=async()=>{
        const sample=(extra?kit.extra:kit).stages.slice(0,n).map(s=>s.solution).join('\n\n');
        const code=mode==='ref'?(extra?reference+'\n\n':'')+sample:(extra?extraSource(n):source(n));
        const query=box.value,now=revision;
        const buttons=probe.querySelectorAll('.ref,.own');
        buttons.forEach(b=>b.disabled=true);
        display(trace,'本机运行中…');
        const r=await runPractice(experiment(code,query));
        buttons.forEach(b=>b.disabled=false);
        if (query===box.value && now===revision)
          display(trace,(mode==='ref'?'参考实现':'我的文件')+' · '+r.text,r.ok?'ok':'error');
      };
    }
    return trace;
  }
  function addLesson(chapter,i,extra=false) {
    const group=extra?extras:chapters, n=i+1, step=(extra?kit.extra:kit).stages[i];
    const label=extra?'进阶第 '+n+' 章':'第 '+n+' 章';
    const link=menu(chapter.id,extra?'+'+n:String(n).padStart(2,'0'),chapter.dataset.extension || chapter.dataset.unit);
    const traces=Array.from(chapter.querySelectorAll('[data-probe]'),probe=>wireProbe(probe,n,extra));
    const previous=group[i-1]?.id || (extra?'graduate':'app');
    const next=group[n];
    const panel=document.createElement('section');
    const supplied=chapter.dataset.fixture;
    panel.className='work';
    panel.innerHTML=`<div class="fileline"><span>main.js</span><span>${extra?'进阶 ':''}第 ${n} 段 / 共 ${group.length} 段</span></div>
      <h3>把这一段写进项目</h3>
      ${extra?'<label class="base">九章主线代码<select class="foundation"><option value="reference">使用九章参考实现</option><option value="own">接上我的九章代码</option></select></label>':''}
      <p class="small">${extra?'只追加本节函数，运行时会接在主线和之前的进阶代码之后。切换主线会重置进阶验收，保留草稿。':i?'下面的代码接在前 '+i+' 段后面。请只写新函数，不用复制上文。':'从一个空文件开始。写出完整函数，先不要加用于试验的调用。'} 保持约定的输入与返回值。</p>
      <pre class="contract"></pre>
      ${i || extra?'<details class="earlier"><summary>回看接入的前文代码</summary><pre></pre></details>':''}
      <textarea class="author" spellcheck="false" autocomplete="off" autocapitalize="off" rows="10" aria-label="${label}项目代码" placeholder="在这里写代码。需要起步提示时，展开下面的参考实现。"></textarea>
      <div class="toolbar"><button class="btn primary verify">验收到${label}</button>
        ${extra?'<button class="btn scaffold">插入函数骨架</button>':''}
        ${supplied?'<button class="btn data">插入样本数据函数</button>':''}
        <button class="plain save">下载 main.js</button><button class="plain undo" hidden>撤销替换</button></div>
      <output class="out" role="status"></output>
      <details class="test"><summary>看检查程序怎么判</summary><pre></pre></details>
      <details class="solution"><summary>分步对照参考实现</summary><div class="pieces"></div>
        <button class="btn fill">将这章的参考实现放入编辑器</button></details>
      <div class="toolbar end"><a href="#${previous}">← ${i?'上一章':extra?'主线验收':'试用成品'}</a>
        ${extra && !next?'':`<a class="btn primary" href="#${next?.id || 'graduate'}">${next?'下一章 · '+(next.dataset.extension || next.dataset.unit):'验收应用'} →</a>`}</div>`;
    chapter.append(panel);
    const el=s=>panel.querySelector(s),editor=el('.author'),out=el('.out');
    el('.contract').textContent=step.signatures.join('\n');
    el('.test pre').textContent=step.test;
    const pieces=step.solution.split(/\n\n(?=function )/);
    for (const part of pieces) {
      const pre=document.createElement('pre');
      pre.textContent=part;
      el('.pieces').append(pre);
    }
    const files=extra?drafts:editors, select=el('.foundation');
    editor.value=files[i];
    let last;
    function change(){
      files[i]=editor.value;write((extra?'extraCode':'code')+i,editor.value);
      if (extra) invalidateExtra(i); else invalidate(i);
      el('.undo').hidden=true;
    }
    function replace(text){
      last=editor.value;editor.value=text;change();
      el('.solution').open=false;el('.undo').hidden=false;editor.focus();
    }
    editor.oninput=change;
    el('.verify').onclick=()=>checkTo(n,el('.verify'),out,extra);
    editor.onkeydown=e=>{
      if (e.key==='Enter' && (e.metaKey||e.ctrlKey) && !e.isComposing) {e.preventDefault();el('.verify').click();}
    };
    if (i || extra) el('.earlier').ontoggle=()=>{if (el('.earlier').open) el('.earlier pre').textContent=(extra?extraSource(i):source(i))||'还没有写入代码。';};
    if (extra) {
      select.onchange=()=>{
        ownBase=select.value==='own';
        write('extraBase',select.value);
        for (const earlier of document.querySelectorAll('[data-extension] .earlier')) earlier.open=false;
        invalidateExtra(0);
      };
      el('.scaffold').onclick=()=>replace(step.signatures.map((sig,j)=>
        sig+" {\n  // 用自己的实现替换下一行\n  throw Error('请补全 "+step.names[j]+"')\n}").join('\n\n'));
    }
    if (supplied) el('.data').onclick=()=>{
      if (editor.value.includes('function '+supplied+'(')) {display(out,'样本函数已在编辑器中。');return;}
      replace(pieces[0]+'\n\n'+editor.value);
    };
    el('.fill').onclick=()=>replace(step.solution);
    el('.undo').onclick=()=>{replace(last);el('.undo').hidden=true;};
    el('.save').onclick=extra?()=>download('main.js',extraSource(extras.length)):saveCode;
    (extra?extraTasks:tasks).push({link,out,traces,select});
  }
  menu('app','◎','先试成品');
  chapters.forEach((chapter,i)=>addLesson(chapter,i));
  menu('graduate','✓','验收与导出');
  const marker=document.createElement('small');
  marker.id='extraProgress';toc.append(marker);
  extras.forEach((chapter,i)=>addLesson(chapter,i,true));
  const pages=[$('app'),...chapters,$('graduate'),...extras];
  function show() {
    const current=pages.find(p=>location.hash==='#'+p.id) || pages.find(p=>p.id===read('last')) || chapters[0];
    for (const p of pages) p.hidden=p!==current;
    for (const a of toc.children) {
      const active=a.hash==='#'+current.id;
      a.classList.toggle('active',active);
      if (active) a.setAttribute('aria-current','step');
      else a.removeAttribute('aria-current');
    }
    if (current!==$('app')) write('last',current.id);
    const n=chapters.indexOf(current);
    $('position').textContent=n>=0?'第 '+(n+1)+' 章 / 共 9 章':current===$('app')?'成品试用':'最终验收';
    if (current.dataset.extension) $('position').textContent='进阶第 '+(extras.indexOf(current)+1)+' 章 / 共 '+extras.length+' 章';
    $('toggle').setAttribute('aria-expanded','false');
    $('lessonNav').dataset.expanded='false';
    const selected=toc.querySelector('.active');
    if (selected && toc.clientHeight && toc.scrollHeight>toc.clientHeight)
      selected.scrollIntoView({block:'nearest',behavior:'instant'});
    if (current===$('app') && !$('example').children.length) {
      const frame=document.createElement('div');$('example').append(frame);
      const planner=station?null:{mount:mountField,stage:$('planStage'),code:fullReference};
      mountProduct(frame,name,reference,runPractice,false,planner);
    }
    if (current===extras.at(-1) && !$('field').shadowRoot) mountField($('field'),name,fullReference,runPractice);
    document.title=current.querySelector('h2').textContent+' · '+$('projectTitle').textContent;
    window.scrollTo({top:0,behavior:'instant'});
  }
  $('toggle').onclick=()=>{
    const open=$('toggle').getAttribute('aria-expanded')!=='true';
    $('toggle').setAttribute('aria-expanded',String(open));
    $('lessonNav').dataset.expanded=String(open);
  };
  toc.onclick=e=>{
    const a=e.target.closest('a');
    if (a && a.hash===location.hash) {e.preventDefault();show();}
  };
  window.addEventListener('hashchange',show);
  $('checker').onclick=()=>download('check.cjs',kit.checker());
  $('reference').onclick=()=>download('reference.js',reference+'\n');
  $('referenceApp').onclick=()=>download(name+'-example.html',station?kit.html(reference):kit.html(fullReference,mountField));
  $('saveFile').onclick=saveCode;
  $('finalCheck').onclick=async()=>{
    $('delivery').hidden=true;
    if (await checkTo(stages.length,$('finalCheck'),$('finalOutput'))) {
      const frame=document.createElement('div');$('mine').replaceChildren(frame);
      mountProduct(frame,name,source(stages.length),runPractice);
      $('delivery').hidden=false;
    }
  };
  $('getHtml').onclick=()=>download(name+'.html',kit.html(source(stages.length)));
  $('getCli').onclick=()=>download('app.cjs',kit.cli(source(stages.length)));
  $('examCode').textContent=kit.exam;
  $('exam').onclick=async()=>{
    const now=revision, out=$('examOutput');
    if (passed!==stages.length) { display(out,'请先验收前九章，再用毕业数据检查。','error'); return; }
    $('exam').disabled=true;
    display(out,'把一份新数据交给你的程序…');
    const r=await runPractice(kit.runChecks(source(stages.length),'exam'));
    $('exam').disabled=false;
    if (now===revision) display(out,r.ok?r.text.slice(r.text.lastIndexOf('毕业任务 ✓')):r.text,r.ok?'ok':'error');
  };
  $('extraSetup').innerHTML=`<summary>进阶项目怎样跟写和保存</summary>
    <p>浏览器默认接入九章参考实现，三节进阶从空白开始。也可以在编辑器上方选择自己已通过的九章代码。下载 main.js 包含当前接入的主线与全部进阶草稿。请存到新文件夹，以免覆盖主线。</p>
    <p>在终端跟写时，另建空目录，放入下方的检查器。用自己的九章代码或下载的九章参考源码作为 main.js，逐节在文件末尾追加函数。</p>
    <div class="toolbar"><button class="btn" id="extraChecker">下载 check-extra.cjs</button><button class="btn" id="baseFile">下载九章参考源码</button><button class="btn" id="extraFile">下载完整进阶参考源码</button></div>
    <pre>node check-extra.cjs 1
node check-extra.cjs 2
node check-extra.cjs 3
node check-extra.cjs exam
node check-extra.cjs build field
node field/app.cjs</pre>
    <p>进阶检查器只测新增能力。先用主线的 check.cjs 检查自己的九章。build 生成可单独打开的 field/index.html 和接收请求文件的 field/app.cjs。</p>`;
  $('extraChecker').onclick=()=>download('check-extra.cjs',kit.extra.checker());
  $('baseFile').onclick=()=>download('main.js',reference+'\n');
  $('extraFile').onclick=()=>download('extra-reference.js',fullReference+'\n');
  $('extraExample').onclick=()=>download(name+'-field-example.html',kit.extra.html(fullReference));
  extras.at(-1).append($('extraFinish'));
  $('extraExamCode').textContent=kit.extra.exam;
  $('extraExam').onclick=async()=>{
    const now=revision, out=$('extraOutput'), button=$('extraExam');
    if (extraPassed!==extras.length) {display(out,'请先验收三节进阶代码。','error');return;}
    button.disabled=true;
    $('extraDelivery').hidden=true;
    display(out,'正在用新条件验证完整进阶项目…');
    const code=extraSource(extras.length);
    const r=await runPractice(kit.extra.runChecks(code,'exam'));
    button.disabled=false;
    if (now!==revision) {display(out,'文件已修改，请重新验收。');return;}
    display(out,r.text,r.ok?'ok':'error');
    if (!r.ok) return;
    const frame=document.createElement('div');
    $('extraMine').replaceChildren(frame);
    mountField(frame,name,code,runPractice);
    $('extraDelivery').hidden=false;
    if (!station) $('combinedHtml').onclick=()=>download('mentor-plan.html',kit.html(code,mountField));
    $('extraHtml').onclick=()=>download(name+'-field.html',kit.extra.html(code));
    $('extraCli').onclick=()=>download('app.cjs',kit.extra.cli(code));
  };
  update();show();
})();
