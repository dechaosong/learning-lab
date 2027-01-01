'use strict';

// File URLs, ephemeral storage, network disabled. Optional argument is the unpacked course folder.
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const assert=require('node:assert/strict');
const create=require('../labs/from_zero/create-project.cjs');
const root=path.resolve(__dirname,'..');
const widths=[320,390,768,1280,1920,2560];
const target=(folder,file)=>pathToFileURL(path.resolve(folder,file)).href;
const courses=[['station','build-recommender.html','radio'],['mentor','build-agent.html','agent']];
const toc=id=>'#lessonToc a[href="#'+id+'"]';

async function download(page,selector) {
  const pending=page.waitForEvent('download');
  // Eleven report downloads in under a second can lose the last download in Chromium.
  // Pace the pointer presses, keeping the real download event and byte checks.
  await page.click(selector,{delay:110});
  const item=await pending;
  return fs.readFileSync(await item.path(),'utf8');
}

async function layout(page) {
  for (const width of widths) {
    await page.setViewportSize({width,height:812});
    const bad=await page.evaluate(async()=>{
      await document.fonts.ready;
      const failures=[];
      const pages=[...document.querySelectorAll('article.article-section')];
      const original=pages.find(x=>!x.hidden);
      for (const element of pages) {
        pages.forEach(p=>p.hidden=p!==element);
        const reveal=[...element.querySelectorAll('details:not([open])')];
        reveal.forEach(d=>d.open=true);
        if (document.documentElement.scrollWidth>innerWidth+1) failures.push([element.id,document.documentElement.scrollWidth]);
        reveal.forEach(d=>d.open=false);
      }
      pages.forEach(p=>p.hidden=p!==original);
      return failures;
    });
    assert.deepEqual(bad,[],width+'px '+JSON.stringify(bad));
  }
}

async function controls(page,station) {
  await page.click(toc('p4'));
  const read=()=>page.locator('#modelLab .bars b').allTextContents();
  const set=val=>page.locator('#epochs').evaluate((el,n)=>{
    el.value=n;el.dispatchEvent(new Event('input',{bubbles:true}));
  },val);
  await set(0);
  assert.deepEqual(await read(),Array(4).fill(station?'0.5000':'0.2500'));
  await set(station?35:240);
  if (station) {
    assert.deepEqual((await read()).slice(0,2),['0.9976','0.0677']);
    await page.click(toc('p8'));
    const scores=()=>page.locator('#diagnosisLab .bars b').allTextContents();
    assert.deepEqual(await scores(),['0.9091','0.5000','0.5000','0.3842']);
    await page.selectOption('#laneWidth','8');
    assert.equal((await scores())[0],'1.0000');
    await page.selectOption('#cost','0.4');
    assert.equal((await scores())[2],'0.4545');
  } else {
    assert.equal((await read())[1],'0.9668');
    await page.selectOption('#observed','11110');
    assert.ok(Number((await read())[2])>0.9);
    await page.click(toc('p7'));
    assert.match(await page.innerText('#reason'),/3 次 · 交付.*#3/);
    await page.selectOption('#budget','2');
    assert.match(await page.innerText('#reason'),/2 次 · 失败.*预算/);
    await page.selectOption('#inject','mismatch');
    assert.match(await page.innerText('#reason'),/1 次 · 失败.*错配/);
  }
}

// These widgets live in a shadow root and are also serialized into the exported files.
async function widgetSizes(page,scope) {
  const original=page.viewportSize();
  for (const width of [320,1280]) {
    await page.setViewportSize({width,height:810});
    const controls=page.locator(scope+' :is(input,textarea,select,button)');
    const visible=await controls.evaluateAll(nodes=>nodes.filter(e=>e.offsetHeight).map(el=>{
      const style=getComputedStyle(el), box=el.getBoundingClientRect();
      const check=el.type==='checkbox', hit=check ? el.labels[0].getBoundingClientRect() : box;
      return {name:el.id||el.innerText,mark:check?[box.width,box.height]:null,
        field:el.localName!=='button' && !check && el.type!=='range',
        font:parseFloat(style.fontSize),width:hit.width,height:hit.height,left:hit.left,right:hit.right};
    }));
    assert(visible.some(c=>c.field),scope+' has no visible inputs');
    for(const c of visible) {
      const details=scope+' @'+width+' '+JSON.stringify(c);
      assert(c.width>=44 && c.height>=44 && c.left>=-1 && c.right<=width+1,details);
      if(c.field) assert(c.height>=46 && c.font>=16,details);
      if(c.mark) assert.deepEqual(c.mark,[21,21],details);
    }
  }
  await page.setViewportSize(original);
}

async function app(page,file,station) {
  await page.goto(pathToFileURL(file).href);
  await page.waitForSelector('.shelf');
  const show=()=>page.innerText('#display');
  const send=async selector=>{
    await page.click(selector);
    await page.waitForSelector('#controls .go:enabled');
  };
  if (station) {
    assert.match(await show(),/432 条曝光/);
    await page.click('[data-index="0"]');
    await page.click('[data-index="0"]');
    await send('#next');
    assert.match(await show(),/435 条曝光/);
    await page.click('#save');
    await page.reload();
    await page.waitForSelector('.shelf');
    assert.match(await show(),/435 条曝光/);
    await page.click('#clear');
    await page.fill('#user','读者');
    await send('#controls .go');
    assert.match(await show(),/新听众/);
  } else {
    assert.match(await show(),/交付 · 共 42 分钟/);
    await send('[data-prompt="总共只有30分钟"]');
    assert.match(await show(),/交付 · 共 28 分钟/);
    await page.selectOption('#fault','once');
    await send('#controls .go');
    assert.match(await show(),/时长见 #3/);
    await page.selectOption('#fault','always');
    await send('#controls .go');
    assert.match(await show(),/失败 · 持续超时/);
    await page.click('#forget');
    await send('#controls .go');
    assert.match(await show(),/待澄清/);
    await page.selectOption('#fault','');
  }
  await page.click('#dataset summary');
  await widgetSizes(page,'#app');
  const original=await show();
  const data=JSON.parse(await download(page,'#export'));
  await page.fill('#json','null');
  await send('#apply');
  assert.match(await page.innerText('#status'),/未替换/);
  assert.equal(await show(),original);
  if (station) {
    data.items.push({id:'Z',title:'<b>海风</b>',topic:'自然',text:'潮水。'});
  } else {
    data[0].minutes=null;
    await page.fill('#ask','两节数据课');
  }
  await page.setInputFiles('#upload',{name:'new.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await page.waitForFunction(()=>document.querySelector('#app').shadowRoot.querySelector('#json').value.includes(
    document.title.includes('电台')?'海风':'"minutes":null'));
  await send('#apply');
  assert.match(await show(),station?/<b>海风<\/b>/ : /合理拒答.*A 的时长缺失/);
  if (station) {
    assert.equal(await page.locator('.shelf h3 b').count(),0);
    assert.match(await show(),/曝光不全 12 人/);
  }
  await page.setViewportSize({width:320,height:740});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
}

async function course(page,temp,[name,overview,legacy]) {
  const station=name==='station', file=name+'-workshop.html', kit=create(name);
  const key='learning-lab-project-v1-'+name+'-';
  await page.setViewportSize({width:1320,height:850});
  await page.goto(target(root,'index.html')+'#build');
  await page.evaluate(old=>localStorage.setItem(old,'step2'),'learning-lab-build-v1-'+legacy+'-last');
  await page.click('#build [data-project="'+legacy+'"] .project-go');
  await page.waitForURL(target(root,file)+'#p1');
  await page.click('#begin summary');
  assert.equal(await download(page,'#checker'),kit.checker());
  await page.click('#p1 .verify');
  assert.match(await page.innerText('#p1 .out'),/还是空的/);
  await page.fill('#p1 .author','// 这是我写的草稿');
  await page.click('#p1 .solution summary');await page.click('#p1 .fill');
  await page.click('#p1 .undo');
  assert.equal(await page.inputValue('#p1 .author'),'// 这是我写的草稿');
  await page.click('#p1 .verify');
  await page.waitForSelector('#p1 .out[data-kind=error]');
  await controls(page,station);
  await page.click(toc('app'));
  await page.waitForSelector('#example .shelf');
  await widgetSizes(page,'#example');
  const marker='// 我自己的版本';
  for (let n=1;n<=9;n++) {
    const id='p'+n, s='#'+id+' ';
    await page.click(toc(id));
    await page.click(s+'.ref');
    await page.waitForSelector(s+'.trace[data-kind=ok]');
    if (n===(station?2:1)) {
      await page.click(s+'.data');
      assert.match(await page.inputValue(s+'.author'),station?/function sample/:/function courses/);
    }
    await page.click(s+'.solution summary');await page.click(s+'.fill');
    if (n===1) await page.fill(s+'.author',marker+'\n'+kit.stages[0].solution);
    await page.click(s+'.verify');
    await page.waitForSelector(s+'.out[data-kind=ok]');
    await page.click(s+'.own');
    await page.waitForFunction(s=>document.querySelector(s+'.trace').textContent.startsWith('我的文件'),s);
    assert.equal(await page.getAttribute(s+'.trace','data-kind'),'ok');
    if (n===9) {
      const probe=page.locator('#p9 [data-extra]');
      await probe.locator('.ref').click();
      await probe.locator('.trace[data-kind=ok]').waitFor();
      const trace=await probe.locator('.trace').innerText();
      assert.match(trace,station?/0\.51522/:/失败 0/);
      await probe.locator('.own').click();
      await probe.locator('.trace[data-kind=ok]').waitFor();
      assert.equal(await probe.locator('.trace').innerText(),trace.replace('参考实现','我的文件'));
      const box=probe.locator('textarea');
      const original=await box.inputValue();
      await box.fill(station?original.replace("id='A'","id='L'"):original.replace('0.7411,0.1962','0.1962,0.7411'));
      await probe.locator('.own').click();
      await probe.locator('.trace[data-kind=ok]').waitFor();
      assert.match(await probe.locator('.trace').innerText(),station?/没有召回/:/没有录制/);
      await probe.locator('.original').click();
      assert.equal(await box.inputValue(),original);
    }
  }
  assert.equal(await page.locator('#lessonToc .done').count(),9);
  await page.click(toc('graduate'));
  await page.click('#finalCheck');
  await page.waitForSelector('#mine .shelf');
  await page.click('#exam');
  await page.waitForSelector('#examOutput[data-kind=ok]');
  assert.match(await page.innerText('#examOutput'),station?/排除 12 人/:/交付 2 \/ 4/);
  const src=marker+'\n'+kit.reference;
  assert.equal(await download(page,'#saveFile'),src);
  assert.equal(await download(page,'#getCli'),kit.cli(src));
  const html=await download(page,'#getHtml');
  assert.equal(html,kit.html(src));
  const saved=path.join(temp,name+'.html');
  fs.writeFileSync(saved,html,{flag:'wx'});
  await layout(page);
  await page.setViewportSize({width:320,height:780});
  await page.click('#toggle');
  await page.click(toc('p3'));
  await page.waitForSelector('#p3 .author');
  await page.reload();
  assert.equal(await page.locator('#lessonToc .done').count(),9);
  assert.equal(await page.inputValue('#p3 .author'),kit.stages[2].solution);
  await page.goto(target(root,'index.html'));
  const card='#build [data-project="'+legacy+'"] ';
  assert.match(await page.getAttribute(card+'.build-resume','href'),/#step2$/);
  assert.match(await page.getAttribute(card+'.project-go','href'),/#p3$/);
  await page.click(card+'h3 a');
  await page.waitForSelector('#projectStart');
  assert.equal(await page.locator('.chapters a.complete').count(),9);
  await page.click('#projectStart');
  await page.waitForSelector('#p3 .author');
  await page.fill('#p3 .author','// changed');
  assert.equal(await page.locator('#lessonToc .done').count(),2);
  await page.goto(target(root,overview)+'?preview=1');
  await page.click('#projectStart');
  await page.waitForURL(target(root,file)+'?preview=1#p1');
  assert.equal(await page.inputValue('#p1 .author'),'');
  await page.fill('#p1 .author','// 临时');
  await page.goto(target(root,file));
  await page.waitForSelector('#p3 .author');
  assert.equal(await page.evaluate(k=>localStorage.getItem(k+'code0'),key),marker+'\n'+kit.stages[0].solution);
  await app(page,saved,station);
  console.log(name,'9 章双路径、4 个验收环节、恢复与预览、6 档宽度、独立应用通过');
}

async function bundle(page,dir,[name,overview]) {
  await page.goto(target(dir,'index.html'));
  await page.click('a[href="'+overview+'"]');
  await page.click('#projectStart');
  await page.waitForSelector('#p1 .author');
  assert.equal(await page.locator('.local-model').count(),0);
  for (let i=1;i<=9;i++) {
    await page.click(toc('p'+i));
    await page.click('#p'+i+' .solution summary');
    await page.click('#p'+i+' .fill');
  }
  await page.click(toc('graduate'));
  await page.click('#finalCheck');
  await page.waitForSelector('#mine .shelf');
  await page.click('#exam');
  await page.waitForSelector('#examOutput[data-kind=ok]');
  console.log(name,'分享包独立完成、运行与毕业验收通过');
}

async function fieldControls(page,scope,station,standalone=false) {
  const inside=selector=>page.locator(scope+' '+selector);
  const read=async()=>{
    await inside('#save:enabled').waitFor();
    return JSON.parse(await download(page,scope+' #save'));
  };
  await inside('.stats').waitFor();
  await widgetSizes(page,scope);
  if (station) {
    const first=await read();
    assert.deepEqual(first.input,{at:3,width:4,lambda:0.6});
    assert.equal(first.output.summary.wins,2);
    assert.match(await inside('.paper').last().innerText(),/U4[\s\S]*-0.6934/);
    await inside('[data-person="5"]').click();
    assert.match(await inside('.paper').last().innerText(),/U6[\s\S]*0.0803/);
    await inside('#lambda').press('End');
    assert.equal((await read()).output.summary.ties,11);
    await inside('#width').selectOption('1');
    const thin=await read();
    assert.ok(thin.output.summary.covered<first.output.summary.covered);
    await inside('#reset').click();
    await inside('#lambda').press('ArrowRight');
    await inside('#lambda').press('ArrowRight');
    const tune=await read();
    assert.equal(tune.input.lambda,0.7);
    assert.match(await inside('.paper').first().innerText(),/^满足练习门槛/);
    await inside('#predict').selectOption({index:1});
    await inside('#freeze').click();
    const held=await read();
    assert.deepEqual(held.input,{at:4,width:4,lambda:0.7});
    assert.deepEqual(held.validation,{prediction:'会达标',summary:tune.output.summary});
    assert.match(await inside('#result').innerText(),/第 3 轮 · 达标[\s\S]*第 4 轮 · 未达标/);
    assert.equal(held.output.training,432);
    assert.equal(held.output.summary.b.reach,0.75);
    assert.match(await inside('.paper').first().innerText(),/^未满足练习门槛/);
    assert.ok(await inside('#lambda').isDisabled() && await inside('#width').isDisabled());
    await inside('#reset').click();
    assert.deepEqual(await read(),first);
  } else {
    const act=async action=>{
      await inside('[data-action="'+action+'"]:enabled').click();
      await inside('#save:enabled').waitFor();
    };
    const reset=async index=>{
      await inside('#reset').click();
      await inside('#task').selectOption({index});
      await inside('#save:enabled').waitFor();
    };
    assert.equal((await read()).output.answer.plan.minutes,42);
    await act('确认');await act('写后超时');
    const pending=await read();
    assert.equal(pending.output.verdict,'待核对');
    assert.deepEqual(pending.output.next,['查账']);
    assert.equal(await inside('[data-action]').count(),1);
    assert.equal(pending.output.rows.length,1);
    if (standalone) {
      await inside('#pause').click();
      await page.reload();
      await inside('#resume').click();
      assert.deepEqual(await read(),pending);
    }
    await act('查账');
    assert.equal((await read()).output.verdict,'交付');
    await inside('#ledger summary').click();
    assert.match(await inside('#ledger pre').innerText(),/day-1/);
    await reset(3);
    await act('确认');await act('写前超时');await act('查账');await act('正常');
    const replay=(await read()).output;
    assert.equal(replay.attempts,2);
    assert.equal(replay.rows.length,1);
    assert.deepEqual(replay.rows[0].items.map(r=>r.source),[[1,3],[1,3]]);
    await reset(2);
    assert.equal((await read()).output.verdict,'正确停止');
    assert.equal(await inside('[data-action]').count(),0);
    await reset(4);
    assert.equal((await read()).output.verdict,'失败');
    await reset(0);await act('确认');await act('改需求');
    const stale=(await read()).output;
    assert.equal(stale.status,'确认过期');
    assert.equal(stale.rows.length,0);
    await reset(0);await act('取消');
    assert.equal((await read()).output.verdict,'正确停止');
    await inside('details:not(#ledger) summary').click();
    await inside('#batch').click();
    await inside('#cases .stats').waitFor();
    assert.deepEqual(await inside('#cases strong').allInnerTexts(),['3/4','2/2','6/6']);
    const graded=await read();
    assert.equal(graded.output.status,'已取消');
    assert.deepEqual(graded.batch.map(r=>r.output.rows.length),[1,1,1,0,0,0]);
    assert.equal(graded.batch[3].ok,true);
    assert.equal(graded.batch[3].delivered,false);
    await reset(0);
  }
}

async function field(page,temp,dir,[name,overview,legacy]) {
  const station=name==='station', file=name+'-workshop.html', kit=create(name);
  const entry=target(dir,file), packed=dir!==root;
  const key='learning-lab-project-v1-'+name+'-';
  await page.goto(target(dir,overview));
  await page.click('.extension-list a[href$="#x1"]');
  await page.waitForURL(entry+'#x1');
  await page.click('#extraSetup summary');
  assert.equal(await download(page,'#extraChecker'),kit.extra.checker());
  assert.equal(await download(page,'#baseFile'),kit.reference+'\n');
  const reference=kit.reference+'\n\n'+kit.extra.reference;
  assert.equal(await download(page,'#extraFile'),reference+'\n');
  await page.click('#x1 .scaffold');
  await page.click('#x1 .verify');
  await page.waitForSelector('#x1 .out[data-kind=error]');
  await page.click('#x1 .undo');
  assert.equal(await page.inputValue('#x1 .author'),'');
  for (let i=1;i<=3;i++) {
    const s='#x'+i+' ';
    await page.click(toc('x'+i));
    await page.click(s+'.ref');
    await page.waitForSelector(s+'.trace[data-kind=ok]');
    const sample=await page.innerText(s+'.trace');
    await page.click(s+'.solution summary');
    await page.click(s+'.fill');
    await page.click(s+'.verify');
    await page.waitForSelector(s+'.out[data-kind=ok]');
    await page.click(s+'.own');
    await page.waitForSelector(s+'.trace[data-kind=ok]');
    assert.equal(await page.innerText(s+'.trace'),sample.replace('参考实现','我的文件'));
  }
  assert.equal(await page.locator('#lessonToc a.done').count(),3);
  assert.match(await page.innerText('#progress'),/0 \/ 9/);
  assert.equal(await download(page,'#x3 .save'),reference);
  assert.equal(await download(page,'#extraExample'),kit.extra.html(reference));
  await fieldControls(page,'#field',station);
  await page.click('#extraExam');
  await page.waitForSelector('#extraOutput[data-kind=ok]');
  await page.waitForSelector('#extraMine .stats');
  const html=await download(page,'#extraHtml');
  assert.equal(html,kit.extra.html(reference));
  const combined=station?null:await download(page,'#combinedHtml');
  if (!station) assert.equal(combined,kit.html(reference,require('../labs/from_zero/field.js')));
  assert.equal(await download(page,'#extraCli'),kit.extra.cli(reference));
  await layout(page);
  await page.setViewportSize({width:1280,height:820});
  await page.goto(target(dir,overview));
  assert.equal(await page.locator('.extension-list a.complete').count(),3);
  assert.equal(await page.locator('.chapters:not(.extension-list) a.complete').count(),0);
  assert.match(await page.getAttribute('#projectStart','href'),/#x3$/);
  await page.click('a[href^="workshop-reading.html#"]');
  await page.waitForURL(target(dir,'workshop-reading.html')+'#'+name);
  if (packed) {
    assert.equal(await page.locator('a[href^="http"]').count(),0);
    assert.ok(await page.locator('.address').count()>=15);
  } else {
    assert.ok(await page.locator('a[href^="https:"]').count()>=15);
    await page.goto(target(root,'index.html')+'#build');
    const home='#build [data-project="'+legacy+'"] .project-go';
    assert.match(await page.getAttribute(home,'href'),/#x3$/);
    await page.fill('#courseSearch',station?'MMR':'幂等');
    await page.waitForSelector('#buildMatches a[href="'+overview+'"]');
    await page.fill('#courseSearch','');
    await page.click(home);
    await page.waitForSelector('#x3 .author');
  }
  await page.goto(entry+'?preview=1#x3');
  assert.equal(await page.inputValue('#x3 .author'),'');
  await page.fill('#x3 .author','// 临时草稿');
  await page.goto(entry);
  await page.waitForSelector('#x3 .author');
  assert.equal(await page.inputValue('#x3 .author'),kit.extra.stages[2].solution);
  await page.selectOption('#x3 .foundation','own');
  assert.equal(await page.locator('#lessonToc .done').count(),0);
  await page.click('#x3 .verify');
  assert.match(await page.innerText('#x3 .out'),/九章主线/);
  for (let i=1;i<=9;i++) {
    await page.click(toc('p'+i));
    await page.click('#p'+i+' .solution summary');
    await page.click('#p'+i+' .fill');
    if (i===(station?5:3)) {
      const probe=page.locator('#p'+i+' [data-extra]');
      await probe.locator('.own').click();
      await probe.locator('.trace[data-kind=ok]').waitFor();
      assert.match(await probe.innerText(),station?/主题 6 \[\]/:/未授权/);
    }
    if (i===(station?8:7)) {
      const deep=page.locator('#p'+i+' .deep-dive');
      await deep.locator('summary').click();
      await deep.locator('.own').click();
      await deep.locator('.trace[data-kind=ok]').waitFor();
      const trace=await deep.locator('.trace').innerText();
      if (station) {
        assert.equal(trace.match(/0\.9 \{/g).length,2);
        assert.match(trace,/"recall": 1[\s\S]*"recall": 0.5/);
      } else {
        assert.equal(trace.match(/11111 finish/g).length,3);
        assert.match(trace,/最少需要 28 分钟/);
      }
    }
  }
  await page.click('#p9 .verify');
  await page.waitForSelector('#p9 .out[data-kind=ok]');
  await page.click(toc('x3'));
  await page.click('#x3 .verify');
  await page.waitForSelector('#x3 .out[data-kind=ok]');
  assert.equal(await page.locator('#lessonToc .done').count(),12);
  await page.click(toc('x2'));
  await page.fill('#x2 .author','// 修改第 2 章');
  assert.equal(await page.locator('#lessonToc .done').count(),10);
  await page.click(toc('p4'));
  await page.fill('#p4 .author','// 改了主线');
  assert.equal(await page.locator('#lessonToc .done').count(),3);
  assert.equal(await page.evaluate(k=>localStorage.getItem(k+'extraCode2'),key),kit.extra.stages[2].solution);
  const saved=path.join(temp,name+(packed?'-packed':'')+'-field.html');
  fs.writeFileSync(saved,html,{flag:'wx'});
  await page.goto(target(temp,saved));
  await page.setViewportSize({width:320,height:780});
  await fieldControls(page,'#app',station,true);
  if (combined) {
    const assistant=saved.replace('-field.html','-assistant.html');
    fs.writeFileSync(assistant,combined,{flag:'wx'});
    await page.goto(target(temp,assistant));
    await page.waitForSelector('#app #stagePlan');
    await page.fill('#app #ask','摄影课，总共28分钟');
    await page.selectOption('#app #fault','once');
    await page.press('#app #ask','Enter');
    await page.locator('#app #display').filter({hasText:'共 26 分钟'}).waitFor();
    await page.click('#app #stagePlan');
    const plan=page.locator('#planRun');
    await plan.locator('[data-action="确认"]').click();
    await plan.locator('.stats').filter({hasText:'待写入'}).waitFor();
    assert.match(await plan.locator('#result').innerText(),/证据 #1、#3/);
    assert.ok(await plan.locator('#task').isDisabled());
    for(const action of ['写后超时','查账']) await plan.locator('[data-action="'+action+'"]').click();
    await plan.locator('#shareTitles summary').click();
    const record=JSON.parse(await plan.locator('#shareTitles pre').textContent());
    assert.deepEqual(record.items.map(x=>x.title),['认识快门','窗边的光']);
    assert.match(await plan.locator('#ledger').textContent(),/共 1 份计划/);
    await page.fill('#app #ask','总共 20 分钟');
    assert.equal(await plan.locator('.stats').count(),0);
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  console.log(name,packed?'分享包':'完整站点','进阶三章、对照执行、故障演练、进度隔离与独立网页通过');
}

(async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ll-workshop-'));
  const browser=await chromium.launch();
  const errors=[];
  async function isolated(test) {
    const page=await browser.newPage({offline:true,reducedMotion:'reduce'});
    page.setDefaultTimeout(7000);
    page.on('request',r=>{if (/^https?:/.test(r.url())) errors.push(r.url());});
    page.on('pageerror',e=>errors.push(e.message));
    try {await test(page);} finally {await page.close();}
  }
  try {
    for (const tuple of courses) {
      await isolated(p=>course(p,temp,tuple));
      await isolated(p=>field(p,temp,root,tuple));
      if (process.argv[2]) {
        const dir=path.resolve(process.argv[2]);
        await isolated(p=>bundle(p,dir,tuple));
        await isolated(p=>field(p,temp,dir,tuple));
      }
    }
    assert.deepEqual(errors,[]);
    console.log('Chromium',browser.version(),'离线通过');
  } finally {
    await browser.close();
    fs.rmSync(temp,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
