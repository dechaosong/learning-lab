(() => {
  'use strict';
  const kit=modelKit(modelLessons,mountModel,runPractice), $=id=>document.getElementById(id);
  const preview=new URLSearchParams(location.search).get('preview')==='1';
  const prefix='learning-lab-project-v1-model-';
  const key=i=>i===9?'extraCode0':'code'+i;
  const warning=()=>$('storage').textContent='不能保存草稿，离开前请下载 main.js。';
  function read(name) {
    if (preview) return null;
    try {return localStorage.getItem(prefix+name);} catch {warning();return null;}
  }
  function write(name,value) {
    if (!preview) try {localStorage.setItem(prefix+name,value);} catch {warning();}
  }
  if (preview) {
    $('storage').textContent='预览模式，只在本页临时练习。';
    document.querySelectorAll('a[href*=".html"]').forEach(a=>a.search='?preview=1');
  }
  const drafts=kit.lessons.map((_,i)=>read(key(i))??'');
  const code=n=>drafts.slice(0,n).join('\n\n');
  let passed=Number(read('passed')), revision=0;
  if (!Number.isInteger(passed)||passed<0||passed>9) passed=0;
  if (passed===9 && read('extraPassed')==='1') passed=10;
  const firstEmpty=drafts.findIndex(t=>!t.trim());
  if (firstEmpty>=0) passed=Math.min(passed,firstEmpty);
  const links=[];
  const element=(tag,name='',text='')=>{
    const el=document.createElement(tag);el.className=name;el.textContent=text;return el;
  };
  function control(name,action,style='btn') {
    const el=element('button',style,name);el.type='button';el.onclick=action;return el;
  }
  function download(file,text) {
    const a=element('a');
    a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
    a.download=file; a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  }
  function output(out,text,kind='') {
    out.dataset.kind=kind;out.textContent=text;
  }

  // A probe is serialized next to the chosen program in the isolated worker.
  // Its dataset and parameter are the same for both buttons.
  const probes=[
    ['给一句话编号','选一组语料',['红灯停和绿灯行','换成星与海','验证生词','训练与验证重叠'],i=>{
      const d=corpus(i===0?sample():{train:'星海\n星河',dev:['','海星','海风','星海'][i]});
      const doc=d.train[0];
      return {lines:[['词表',d.vocab.join(' ')],['输入',doc.slice(0,-1).join(' ')],['目标',doc.slice(1).join(' ')]],
        note:'训练目标共 '+d.train.reduce((n,r)=>n+r.length-1,0)+' 个。'};
    }],
    ['猜下一个字','给出前文',['红灯','绿灯','红旗','绿旗','红灯停'],i=>{
      const d=corpus(sample()), last=['灯','灯','旗','旗','停'][i];
      return {labels:d.vocab,values:bigram(d,d.vocab.indexOf(last)),note:'只查“'+last+'”这一行。试着只换颜色。'};
    }],
    ['查看嵌入的一行','同一个字换位置',['红在位置 1','红在位置 2','红在位置 3'],i=>{
      const m=init(9),t=i+1,fmt=row=>row.map(v=>v.toFixed(4)).join('  ');
      return {lines:[['E[2]',fmt(m.E[2])],['P['+t+']',fmt(m.P[t])],['相加',fmt(embed(m,2,t))]],note:'四个坐标各自相加，显示值在最后才舍入。'};
    }],
    ['只改变第一项的打分','查询首坐标',['2','0','−2'],i=>{
      const r=attend([[2,0,-2][i],0,0,0],[[1,0,0,0],[0,0,0,0]],[[0,2],[3,2]]);
      return {labels:['键一','键二'],values:r.a,note:'读出 ['+r.context.map(x=>x.toFixed(4)).join(', ')+']。两份值的第二维相同，所以输出的第二维不动。'};
    }],
    ['看词表概率','读哪一个位置',['^ 红 灯','^ 绿 灯','^ 红 灯 停，回看“灯”'],i=>{
      const d=corpus(sample()), ids=[0,...encode(d.vocab,['红灯','绿灯','红灯停'][i])];
      const r=forward(init(9),ids)[2];
      return {labels:d.vocab,values:r.p,note:'读位置 2，可见的 '+r.a.length+' 项权重为 '+r.a.map(x=>x.toFixed(4)).join('、')+'。比较第一个与第三个选项。'};
    }],
    ['用两次前向检查一格梯度','选择权重',['O[0][3]','Q[0][0]','E[2][0]','P[1][3]'],i=>{
      const d=corpus(sample()),net=init(9),g=zeros(net),h=1e-5;
      const [key,r,c]=[['O',0,3],['Q',0,0],['E',2,0],['P',1,3]][i];
      loss(net,d.train,g);
      const row=net[key][r], x=row[c];
      row[c]=x+h;const right=loss(net,d.train);
      row[c]=x-h;const left=loss(net,d.train);
      const difference=(right-left)/(2*h),gradient=g[key][r][c];
      return {lines:[['左 / 右',left.toFixed(9)+' / '+right.toFixed(9)],['中心差分',difference.toFixed(9)],['反向梯度',gradient.toFixed(9)]],
        note:'绝对差 '+Math.abs(gradient-difference).toExponential(2)+'。每次只动一格权重。'};
    }],
    ['固定初值，改变步数','从头训练',['0 步','1 步','40 步','80 步','160 步'],i=>{
      const net=init(9),d=corpus(sample()),steps=[0,1,40,80,160][i];
      const history=train(net,d.train,steps,0.4);
      return {lines:[['更新前',history[0].toFixed(5)],['训练损失',history.at(-1).toFixed(5)],['验证损失',loss(net,d.dev).toFixed(5)]],
        note:'训练看 26 个目标，验证看 10 个目标。选 40 步、80 步分别跑一次，哪组更低？'};
    }],
    ['看生成如何停止','输入与温度',['红灯 · 0','绿灯 · 0','红灯 · 1.5','红灯红灯红灯 · 3'],i=>{
      const d=corpus(sample()),net=init(9);
      train(net,d.train,80,0.4);
      const r=generate(net,d.vocab,['红灯','绿灯','红灯','红灯红灯红灯'][i],[0,0,1.5,3][i],18);
      return {lines:[['新词元',r.trace.join(' → ')],['完整输出',r.text],['停止',r.stop]],note:'每次都从种子 18 训练 80 步。换温度时没有重新挑选权重。'};
    }],
    ['在第 3 步中断','干预方式',['完整恢复','删掉一列','改变学习率'],i=>{
      const state=JSON.parse(JSON.stringify(run({steps:3}).checkpoint));
      if (i===1) state.net.O[1].pop();
      const b=run({state,steps:2,rate:i===2?0.2:0.4}), c=run({steps:5});
      return {lines:[['续训',b.after.toFixed(7)],['连续训练',c.after.toFixed(7)],
        ['快照逐项比较',JSON.stringify(b.checkpoint)===JSON.stringify(c.checkpoint)?'一致':'存在差异']],
        note:'上方两个小数是验证损失。逐项比较使用完整值，不先舍入。'};
    }],
    ['只改输出头，再核验缓存','微调步数',['0 步','5 步','20 步'],i=>{
      const r=run(), {net,data}=r.checkpoint;
      const docs=['红灯红','绿灯绿'].map(s=>[0,...encode(data.vocab,s),1]);
      adapt(net,docs,[0,5,20][i],0.4);
      const ids=[0,2,3],feed=cached(net);
      const delta=ids.map((id,t)=>{
        const p=feed(id),q=forward(net,ids.slice(0,t+1)).at(-1).p;
        return Math.max(...p.map((v,k)=>Math.abs(v-q[k])));
      });
      return {lines:[['新任务损失',loss(net,docs).toFixed(5)],['旧验证损失',loss(net,data.dev).toFixed(5)],
        ['红灯 →',generate(net,data.vocab,'红灯',0,18).text]],
        note:'逐前缀核对全部概率，最大绝对差 '+Math.max(...delta)+'。比较微调前后，新任务与旧任务同时改善了吗？'};
    }]
  ];
  function draw(host,result,kind) {
    host.replaceChildren();
    try {
      if (!result.ok) throw Error(result.text);
      const {lines,labels,values,note}=result.value;
      host.append(element('strong','',kind+' · 本次结果'));
      if (lines) {
        const table=element('div','probe-lines');
        for (const [name,value] of lines) table.append(element('span','',name),element('b','',String(value)));
        host.append(table);
      } else {
        const bars=element('div','probability');
        labels.forEach((label,j)=>{
          const value=values[j];
          if (!Number.isFinite(value) || value<0 || value>1) throw Error('请检查 '+label+' 的概率范围');
          const track=element('span'),bar=element('i');
          bar.style.width=100*value+'%';track.append(bar);
          bars.append(element('b','',label),track,element('span','',(100*value).toFixed(2)+'%'));
        });
        host.append(bars,element('small','','每行满格为 100%'));
      }
      host.append(element('p','',note));
    } catch(error) {
      host.replaceChildren(element('p','notice',kind+' · '+error.message));
    }
  }
  function update() {
    $('progress').textContent='主线 '+Math.min(passed,9)+' / 9　进阶 '+Number(passed===10)+' / 1';
    $('bar').style.width=(10*passed)+'%';
    $('continue').href=passed>=9?'#graduate':'#p'+(passed+1);
    $('continue').textContent=passed>=9?'验收我的应用 →':'继续第 '+(passed+1)+' 章 →';
    $('graduateStatus').textContent=passed>=9?(passed===10?'将验收九章和进阶。':'将验收全部九章。'):'请先完成第 '+(passed+1)+' 章验收。';
    links.forEach((a,i)=>a.classList.toggle('done',i<passed));
  }
  function record(count) {
    passed=count;
    write('passed',Math.min(passed,9));write('extraPassed',Number(passed===10));
    update();
  }
  const panels=[];
  async function check(n,button,out,final=false) {
    const rev=revision, source=code(n);
    button.disabled=true;output(out,'正在用你的代码重新验收…');
    try {
      const r=await runPractice(kit.worker(source,kit.checks(n,final)));
      if (rev!==revision) return;
      output(out,r.text,r.ok?'ok':'error');
      if (!r.ok) return;
      record(Math.max(passed,n));
      if (!final) return;
      const advanced=n===10;
      mountModel($('mine'),source,runPractice,advanced);
      $('saveWeb').onclick=()=>download('index.html',kit.page(source,advanced));
      $('saveCli').onclick=()=>download('app.cjs',kit.cli(source,advanced));
      $('delivery').hidden=false;
    } finally {button.disabled=false;}
  }
  function build(i) {
    const n=i+1, article=$('p'+n), stage=kit.lessons[i];
    const [title,label,options,probe]=probes[i];
    const a=element('a');a.href='#p'+n;a.append(element('span','',String(n).padStart(2,'0')),stage.title);
    $('lessonToc').append(a);links.push(a);
    const panel=element('div','bench');
    const select=element('select');
    select.id='input'+n;
    options.forEach((name,j)=>select.add(new Option(name,String(j))));
    const caption=element('label','',label);
    caption.htmlFor=select.id;caption.append(select);
    const strip=element('div','toolbar'), result=element('div','probe-result');
    result.setAttribute('role','status');
    const run=async own=>{
      const rev=revision, choice=select.value;
      const program=own?code(n):kit.reference(n);
      ref.disabled=mine.disabled=true;
      result.textContent='正在本地运行…';
      try {
        const r=await runPractice(kit.worker(program,'('+probe.toString()+')('+choice+')'));
        if (choice!==select.value || (own && rev!==revision)) {result.replaceChildren();return;}
        draw(result,r,own?'我的代码':'参考实验');
      } finally {ref.disabled=mine.disabled=false;}
    };
    const ref=control('运行参考实验',()=>run(false),'btn primary');
    const mine=control('用我的代码跑',()=>run(true));
    select.onchange=()=>{result.textContent='选项已改变，请先预测再运行。';};
    strip.append(ref,mine);
    panel.append(element('h3','',title),caption,strip,result);
    article.append(panel);
    const work=element('section','work');
    const header=element('div','fileline');
    header.append(element('span','','main.js'),element('span','','第 '+n+' 章追加'));
    const labelEditor=element('label','','本章代码');
    const editor=element('textarea');
    editor.id='draft'+n;editor.rows=12;editor.value=drafts[i];editor.spellcheck=false;
    editor.autocapitalize='off';editor.setAttribute('autocorrect','off');editor.setAttribute('autocomplete','off');
    labelEditor.htmlFor=editor.id;
    const out=element('output');out.setAttribute('role','status');
    const toolbar=element('div','toolbar'),submit=control('验收到第 '+n+' 章',()=>check(n,submit,out),'btn primary');
    const save=control('下载我的 main.js',()=>download('main.js',code(10)));
    const starter=control('插入起步代码',()=>{
      if (editor.value) return;
      editor.value=stage.starter;
      editor.dispatchEvent(new Event('input'));
      const at=editor.value.indexOf('throw Error("请先实现');
      editor.focus();editor.setSelectionRange(at,editor.value.indexOf(';',at)+1);
    });
    starter.disabled=!!editor.value;
    let undo=null;
    const reset=control('清空本章',()=>{
      if (undo!==null) {
        editor.value=undo;undo=null;
      } else {
        if (!editor.value) return;
        undo=editor.value;editor.value='';
      }
      editor.dispatchEvent(new Event('input'));
    });
    editor.oninput=()=>{
      revision++;
      if (editor.value) undo=null;
      reset.textContent=undo!==null?'撤销清空':'清空本章';
      starter.disabled=!!editor.value;
      drafts[i]=editor.value;
      record(Math.min(passed,i));
      write(key(i),editor.value);
      $('delivery').hidden=true;$('mine').replaceChildren();
      output($('examOutput'),'');
      for (const item of panels.slice(i)) {
        output(item.out,'');item.result.replaceChildren();
      }
    };
    editor.onkeydown=event=>{
      if ((event.metaKey||event.ctrlKey) && event.key==='Enter' && !event.isComposing) {
        event.preventDefault();submit.click();
      }
    };
    toolbar.append(submit,starter,reset,save);
    work.append(header,element('p','small','仅追加以下函数。起步代码已给出辅助步骤，补完 '+stage.focus+' 后重新验收。'),element('pre','contract',stage.signatures.join('\n')),labelEditor,editor,toolbar,out);
    for (const [name,body,cls] of [
      ['参考实现 · 不会写入你的草稿',stage.solution,'solution'],
      ['检查程序 · 看输入和预期',stage.test,'test'],
      ['实验程序 · 怎样得到上面的数字',probe.toString(),'probe']
    ]) {
      const d=element('details',cls);d.append(element('summary','',name),element('pre','',body));work.append(d);
    }
    const footer=element('nav','toolbar end');
    if (i) {
      const prev=element('a','','← 第 '+i+' 章');prev.href='#p'+i;footer.append(prev);
    }
    const next=element('a','btn',n>=9?'毕业任务 →':'第 '+(n+1)+' 章 · '+kit.lessons[n].title+' →');
    next.href=n>=9?'#graduate':'#p'+(n+1);
    if (n===9) {
      const extra=element('a','','选修第 10 章');extra.href='#p10';footer.append(extra);
    }
    footer.append(next);work.append(footer);article.append(work);
    panels.push({result,out,editor});
  }
  kit.lessons.forEach((_,i)=>build(i));
  const graduate=element('a','','毕业任务与导出');graduate.href='#graduate';$('lessonToc').append(graduate);
  const real=element('a','','选修 · 真实模型微调与评测');
  real.href='#pretrained';
  $('lessonToc').append(real);
  $('examCode').textContent=kit.exam;
  $('exam').onclick=()=>{
    if (passed<9) {output($('examOutput'),'先验收到第 9 章。','error');return;}
    check(passed,$('exam'),$('examOutput'),true);
  };
  $('save').onclick=()=>download('main.js',code(10));
  $('checker').onclick=$('terminal').onclick=()=>download('check.cjs',kit.checker());
  $('answer').onclick=()=>download('reference.js',kit.reference(10));
  $('exampleExport').onclick=()=>download('index.html',kit.page(kit.reference(10),true));
  mountModel($('example'),kit.reference(10),runPractice,true);
  function expand(value) {
    $('lessonNav').dataset.expanded=String(value);
    $('toggle').setAttribute('aria-expanded',String(value));
  }
  $('toggle').onclick=()=>expand($('lessonNav').dataset.expanded!=='true');
  const articles=[...document.querySelectorAll('article.article-section')];
  const known=id=>articles.some(a=>a.id===id);
  function show() {
    const id=location.hash.slice(1), last=read('last');
    const current=known(id)?id:known(last)?last:'p1';
    if (current!=='app' && current!=='pretrained') write('last',current);
    for (const a of [...links,graduate,real]) {
      const active=a.hash==='#'+current;
      a.classList.toggle('active',active);
      if (active) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current');
    }
    articles.forEach(a=>{a.hidden=a.id!==current;});
    const title=current==='pretrained'?'真实模型选修':current==='app'?'试用成品':current==='graduate'?'毕业任务':current==='p10'?'第 10 章 · 进阶':'第 '+current.slice(1)+' 章 / 共 9 章';
    $('position').textContent=title;
    document.title=title+' · 从零训练一个小语言模型';
    expand(false);
    scrollTo(0,0);
  }
  $('lessonToc').addEventListener('click',()=>expand(false));
  addEventListener('hashchange',show);
  update();show();
})();
