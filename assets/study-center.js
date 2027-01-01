(function(){
  'use strict';
  const records=LearningRecords, $=id=>document.getElementById(id);
  const preview=new URLSearchParams(location.search).get('preview')==='1';
  const {routes,href,entry}=StudyRoutes, {withPreview}=LabStudy;
  const units=[...COURSE.modules.flatMap(m=>m.chapters),...COURSE.guides,...COURSE.mathematicsPages,...COURSE.projects];
  const supplements=[
    ['0.case-lab','排障训练','case-lab.html'],['0.trace-lab','联动实验','trace-lab.html'],
    ['0.llm-history','LLM 的发展之路','llm-history.html'],
    ['0.build-radio','电台基础练习','build-recommender.html'],['0.build-agent','助手基础练习','build-agent.html']
  ].map(([code,title,href])=>({code,title,href}));
  const byCode=new Map([...units,...supplements].map(u=>[u.code,u]));
  function el(tag,text,cls=''){
    const item=document.createElement(tag);
    item.className=cls;
    if(text) item.textContent=text;
    return item;
  }
  function link(title,dest,cls=''){
    const a=el('a',title,cls);
    a.href=withPreview(dest,preview);
    return a;
  }
  function row(title,note,dest){
    const a=link('',dest,'record-line');
    a.append(el('b',title),el('span',note));
    return a;
  }
  function read(key){
    if(preview) return null;
    try {return localStorage.getItem(key);} catch {
      $('mode').textContent='浏览器不允许读取学习记录。仍可在下方加练。';
      return null;
    }
  }
  function renderProgress(){
    const grades=preview?{}:Lesson.readProgress(), saved=LabStudy.session();
    const last=LabStudy.returnPoint(saved.visit,routes,units,grades);
    const track=routes.find(r=>r.key===saved.route) || routes[0];
    const next=last?.step || entry(track.key,saved.choices||{}).step;
    const plan=last?last.plan:track;
    $('currentRoute').textContent=plan?plan.label+'　·　第 '+next.number+' / '+plan.steps.length+' 步':'上次阅读';
    $('currentLesson').textContent=next.code+'　'+(next.routeTitle || next.title);
    $('currentTask').textContent=last && !last.advance && !next.part && saved.visit.heading ?
      '上次读到「'+saved.visit.heading+'」':next.description;
    $('resumeLesson').href=href(next,plan?.key,preview);
    $('resumeLesson').textContent=(last?(last.advance?'下一步':last.read?'回看本章':'继续学习'):'开始学习')+' →';
    const readCount=units.filter(u=>grades[u.code]?.read).length;
    $('readCount').replaceChildren(el('b',String(readCount)),el('span','已读 / '+units.length));
    $('readArc').setAttribute('stroke-dasharray',(readCount/units.length*100)+' 100');
    $('routes').replaceChildren(...routes.map(r=>{
      const count=r.steps.filter(s=>s.part?(grades[s.code]?.readParts?.[s.part] ?? grades[s.code]?.read):grades[s.code]?.read).length;
      const a=row(r.label,'已读 '+count+' / '+r.steps.length+' 步','index.html#'+r.panelId);
      const bar=el('progress');
      bar.max=r.steps.length;
      bar.value=count;
      bar.setAttribute('aria-label',r.label+'已读步数');
      a.append(bar);
      return a;
    }));
    $('workshops').replaceChildren(...records.projects.map(p=>{
      const step=read(p.prefix+'last');
      const point=p.valid.test(step)?step:'p1';
      const main=Number(read(p.prefix+'passed'))||0,extra=Number(read(p.prefix+'extraPassed'))||0;
      const container=el('div','','project-record');
      const extension=records.extensions.find(x=>x.id===p.id);
      const lastTask=read(extension.prefix+'last');
      const passed=[0,1].filter(i=>read(extension.prefix+'code'+i+'-ok')==='1' &&
        read(extension.prefix+'code'+i)?.trim()).length;
      const course=LabStudy.workshops.find(x=>x.id===p.id);
      const exercise=LabStudy.extensions.find(x=>x.id===p.id);
      const challenge=COURSE.projects.find(x=>x.code===course.codes.split(' ')[0]);
      container.append(
        row(p.title,'主线 '+main+'/9　进阶 '+extra+'/'+p.extras,p.id+'-workshop.html#'+point),
        row(exercise.title,'拓展 '+passed+'/2',exercise.href+(extension.valid.test(lastTask)?'#'+lastTask:''))
      );
      if(challenge?.href) container.append(row(challenge.code+' '+challenge.title,
        grades[challenge.code]?.read?'已读':'独立挑战',challenge.href));
      return container;
    }));
    const bookmark=read(records.history);
    const lastModel=LLMHistory.entries.find(e=>e.id===bookmark);
    $('supplements').replaceChildren(...supplements.map(s=>{
      const count=Object.values(grades[s.code]?.exercises||{}).filter(Boolean).length;
      const model=s.code==='0.llm-history' && lastModel;
      return row(s.title,model?'续读 '+model.name:count?'曾通过 '+count+' 项':'打开练习',s.href+(model?'#model-'+model.id:''));
    }));
    let ids=[];
    try {ids=JSON.parse(read(records.saved)||'[]');} catch { /* Keep glossary available. */ }
    const terms=AiTerms.entries.filter(t=>Array.isArray(ids)&&ids.includes(t.id));
    $('savedTitle').textContent='收藏的术语　'+terms.length+' 个';
    $('terms').replaceChildren(...terms.map(t=>link(t.name+' · '+t.zh,'ai-glossary.html#term-'+t.id)));
  }

  // Refetch on return from an exercise. A successful variant is independent of the original.
  let open=[],visible=6;
  function corrections(){
    const matches=open.filter(item=>!$('subject').value || item.unit.code===$('subject').value);
    $('corrections').replaceChildren();
    $('more').hidden=matches.length<=visible;
    if (!open.length) {
      const info=el('div','','empty');
      info.append(el('b',preview?'预览模式不读取个人错题':'暂时没有待重练的题目'),
        el('p','试试看，把正确率从 5/8 提高到 6/8，相差多少个百分点？'),
        link('去 H.06 算一遍 →','llm-evaluation.html?part=basic&review=1#eval-gap'));
      $('corrections').append(info);
      return;
    }
    for (const {unit,id,info} of matches.slice(0,visible)){
      const article=el('article','','retry-card');
      const part=info.part==='basic'?'基础':info.part==='extended'?'扩展':'';
      const code=unit.code.startsWith('0.') && !/^0\.\d\d$/.test(unit.code)?unit.title:unit.code+' · '+unit.title;
      article.append(el('small',code+' '+part+'　·　答错 '+info.misses+' 次'),el('h3',info.title));
      const explanation=el('details');
      explanation.append(el('summary','回看上次提示'),el('p',info.hint));
      const controls=el('div','','actions');
      const dest=unit.href+'?review=1'+(part?'&part='+info.part:'')+'#'+id;
      controls.append(link('重做原题 →',dest,'btn primary'));
      const related=ReviewPractice.forChapter(unit.code);
      if(related){
        const button=el('button','同主题加练','btn');
        button.type='button';
        button.onclick=()=>{
          $('topic').value=ReviewPractice.topics.indexOf(related);
          newQuestion();
          $('practice').scrollIntoView();
          $('answer').focus({preventScroll:true});
        };
        controls.append(button);
      }
      article.append(explanation,controls);
      $('corrections').append(article);
    }
  }
  function refresh(){
    renderProgress();
    open=Object.entries(preview?{}:Lesson.openQuestions()).map(([key,info])=>{
      const [code,id]=key.split('/');
      return {unit:byCode.get(code),id,info};
    }).filter(x=>x.unit && x.info && /^[\w.:-]+$/.test(x.id)).sort((a,b)=>b.info.at-a.info.at);
    const filter=$('subject'),old=filter.value;
    const subjects=[...new Set(open.map(r=>r.unit))];
    filter.replaceChildren(new Option('全部待重练',''),...subjects.map(s=>new Option(s.title,s.code)));
    if(subjects.some(s=>s.code===old)) filter.value=old;
    filter.parentElement.hidden=subjects.length<2;
    $('openCount').textContent=open.length+' 道待重练';
    $('routeSummary').textContent='查看五条路线　·　'+open.length+' 道待重练';
    corrections();
  }
  $('more').onclick=()=>{visible+=6;corrections();};
  $('subject').onchange=()=>{visible=6;corrections();};
  addEventListener('pageshow',refresh);
  addEventListener('storage',refresh);

  const topics=ReviewPractice.topics;
  for(const [i,t] of topics.entries()) $('topic').add(new Option(t.name,i));
  let turn=0,question;
  function clearFeedback(){
    $('answer').removeAttribute('aria-invalid');
    $('drillFeedback').textContent='';
  }
  function newQuestion(){
    const topic=topics[Number($('topic').value)];
    question=topic.make(turn);
    $('question').textContent=question.text;
    $('answerUnit').textContent='你的答案（'+question.unit+'）';
    $('answer').value='';
    $('solution').open=false;
    $('solution').querySelector('ol').replaceChildren(...question.steps.map(step=>el('li',step)));
    const lesson=byCode.get(topic.codes[0]);
    $('lessonLink').href=withPreview(lesson.href,preview);
    $('lessonLink').textContent='回到 '+lesson.code+' →';
    clearFeedback();
  }
  $('topic').onchange=newQuestion;
  $('another').onclick=()=>{turn=(turn+1)%5;newQuestion();$('answer').focus();};
  $('answer').oninput=clearFeedback;
  $('drill').onsubmit=event=>{
    event.preventDefault();
    const raw=$('answer').value;
    const result=Lesson.checkNumber(raw,question.answer,0.001,0);
    const known=raw.trim() && question.errors.find(([value])=>Lesson.checkNumber(raw,value,.001,0).correct);
    $('drillFeedback').textContent=result.correct?'答对了。试着说出这一步为什么这样算。':known?known[1]:result.message;
    $('drillFeedback').dataset.state=result.correct?'correct':'incorrect';
    $('answer').ariaInvalid=String(!result.correct);
  };
  newQuestion();

  const notice=$('backupStatus');
  let pending=null;
  function clearImport(message=''){
    pending=null;
    $('confirmation').hidden=true;
    $('backupFile').value='';
    notice.textContent=message;
  }
  function fail(error){
    clearImport(error instanceof SyntaxError?'无法解析 JSON。请使用本课程导出的备份。':error.message);
  }
  $('withCode').onchange=()=>clearImport();
  $('cancel').onclick=()=>clearImport('已取消，本机记录未变。');
  $('exportData').onclick=()=>{
    if (preview) return;
    clearImport();
    try {
      const backup=records.snapshot(localStorage,$('withCode').checked);
      const file=new Blob([JSON.stringify(backup)],{type:'application/json'});
      if (file.size>records.maxBytes) throw Error('文件超过 8 MB。请先分别下载作品代码，取消包含草稿后再备份。');
      const a=el('a');
      a.download='learning-lab-'+new Date().toISOString().slice(0,10)+'.json';
      a.href=URL.createObjectURL(file);
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      notice.textContent='已请求下载。请确认文件保存成功，再切换设备。';
    } catch(error){fail(error);}
  };
  $('loadData').onclick=()=>{if(!preview) {clearImport();$('backupFile').click();}};
  $('backupFile').onchange=async()=>{
    const file=$('backupFile').files[0];
    if (!file || preview) return;
    try {
      if (file.size>records.maxBytes) throw Error('备份超过 8 MB，未读取。');
      const data=JSON.parse(await file.text());
      if ($('backupFile').files[0]!==file) return;
      pending=records.plan(localStorage,data,$('withCode').checked);
      const labels=[[records.progress,'练习和阅读'],[records.saved,'收藏'],[records.review,'错题'],[records.position,'学习位置'],[records.size,'字号'],[records.history,'模型史位置']];
      const fields=labels.filter(([k])=>k in pending.changes).map(([,name])=>name);
      const parts=[...fields,...pending.copied];
      $('previewStats').textContent=(parts.length?'待合并内容包括'+parts.join('、')+'。':'没有需要合并的新内容。')+
        (pending.skipped.length?'未选择代码或本机已有草稿，跳过'+pending.skipped.join('、')+'。':'');
      $('applyBackup').disabled=!Object.keys(pending.changes).length;
      $('confirmation').hidden=false;
      notice.textContent='已读取文件，尚未写入。';
    } catch(error){fail(error);}
  };
  $('applyBackup').onclick=()=>{
    if (!pending || preview) return;
    try {
      records.commit(localStorage,pending);
      clearImport('已合并。其他打开的课程页请重新加载，编辑中的草稿请先另存。');
      refresh();
    } catch(error){fail(error);}
  };
  if (preview) {
    $('mode').textContent='预览模式不读写学习记录，备份和导入已停用。';
    document.querySelectorAll('#backup button,#backup input').forEach(b=>b.disabled=true);
    document.querySelectorAll('a[href*=".html"]').forEach(a=>{
      const url=new URL(a.href);
      url.searchParams.set('preview','1');
      a.href=url.href;
    });
  }
  refresh();
})();
