'use strict';
// Run against the packaged file in a disposable offline browser context.
const {chromium}=require('playwright');
const path=require('node:path');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const home=pathToFileURL(path.resolve(__dirname,'../trace-lab.html'));

(async()=>{
  const browser=await chromium.launch();
  try {
    const page=await browser.newPage({offline:true,hasTouch:true,reducedMotion:'reduce',viewport:{width:390,height:850}});
    page.setDefaultTimeout(5000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',req=>{if (/^https?:/.test(req.url())) errors.push(req.url());});
    page.on('requestfailed',req=>errors.push(req.url()));
    const get=s=>page.locator(s);
    const go=query=>page.goto(new URL(query,home).href);
    const value=sel=>get(sel).innerText();
    const stats=name=>get('#'+name+'Stats b').allTextContents();
    const state=()=>page.evaluate(()=>({...localStorage}));
    const fits=async width=>{
      await page.setViewportSize({width,height:850});
      const bad=await page.evaluate(()=>{
        const problems=[];
        if(document.documentElement.scrollWidth>innerWidth+1)problems.push('page');
        for(const tag of document.querySelectorAll('main :is(a,summary,button,input,select)')){
          const r=tag.getBoundingClientRect();
          if(!r.height) continue;
          if(r.right>innerWidth+1||r.left< -1)problems.push(tag.outerHTML.slice(0,90));
          if(tag.matches('.tl-links a,.tl-work :is(button,select,input),.quiz :is(input,button)')) {
            const target=tag.matches('[type=radio],[type=checkbox]')?tag.closest('label').getBoundingClientRect():r;
            if(Math.min(target.width,target.height)<44)problems.push('target '+tag.outerHTML.slice(0,65));
          }
        }
        return problems;
      });
      assert.deepEqual(bad,[],'layout at '+width+' '+JSON.stringify(bad.slice(0,4)));
    };

    await go('?preview=1');
    for(const id of ['paper','service','training','token']){
      await get('.lesson-hero a[href="#'+id+'"]').tap();
      assert.equal(new URL(page.url()).hash,'#'+id);
      await get('#'+id+' h2').waitFor();
    }
    const links=await get('main .tl-links a[href*=".html"]').evaluateAll(list=>list.map(a=>a.href));
    assert.ok(links.length>=19&&links.every(link=>new URL(link).searchParams.get('preview')==='1'));
    assert.ok(links.some(link=>link.endsWith('llm-evaluation.html?part=extended&preview=1#extended')));
    assert.equal(await get('main a[href^="https://arxiv.org/"]').count(),7);
    const initial=['[0.2302, 0.7698]','[0.2302, 0.7698]','0'];
    assert.deepEqual(await stats('token'),initial);
    assert.ok(await get('#prevStep').isDisabled());
    await get('#nextStep').tap();
    assert.equal(await get('#variables [aria-pressed=true]').getAttribute('data-step'),'1');
    await get('#matrix [data-j="2"]').press('Enter');
    await get('#variables [data-step="3"]').tap();
    assert.match(await value('#mathLine'),/第 2 列被拦住/);
    assert.match(await value('#codeLine .tl-here'),/softmax/);
    assert.match(await value('#matrix .tl-selected'),/−∞/);
    await get('#replaceDay').check();
    assert.deepEqual(await stats('token'),initial);
    await get('#fault').selectOption('future');
    assert.notDeepEqual(await stats('token'),initial);
    await get('#replaceDay').uncheck();
    assert.equal((await stats('token'))[2],'0.2542');
    await get('#queries [data-i="3"]').tap();
    assert.equal((await stats('token'))[2],'0');
    await get('#queries [data-i="1"]').tap();
    await get('#fault').selectOption('restart');
    assert.equal((await stats('token'))[2],'0.1');
    await get('#variables [data-step="5"]').tap();
    assert.match(await value('#mathLine'),/用位置 0/);
    assert.ok(await get('#nextStep').isDisabled());
    await get('#angle').selectOption('0');
    assert.equal((await stats('token'))[2],'0');
    await get('#resetToken').tap();
    assert.deepEqual(await stats('token'),initial);

    assert.equal(await get('#supervision .plus').count(),2);
    assert.match(await value('#prediction'),/第一名是“。”[\s\S]*此时选“周五”/);
    await get('#day').selectOption('1');
    assert.match(await value('#prediction'),/此时选“周六”/);
    await get('#resetTraining').tap();
    await get('#goals [data-mode="text"]').tap();
    assert.equal(await get('#supervision .plus').count(),6);
    const pretrain=await value('#compareTrain .tl-now b');
    await get('#day').selectOption('1');
    assert.equal(await value('#compareTrain .tl-now b'),pretrain);
    await get('#goals [data-mode="dpo"]').tap();
    assert.equal(await get('#supervision .plus').count(),2);
    assert.equal(await get('#supervision .minus').count(),2);
    await get('#param').selectOption('adapter');
    await get('#updates').press('Home');
    assert.deepEqual(await stats('train'),['7 个 · A 和 B','0.6931','0.6931']);
    await get('#updates').press('End');
    assert.ok(Number((await stats('train'))[2])<.6931);
    await get('#resetTraining').tap();
    assert.equal((await stats('train'))[0],'10 个 · W');

    const service=['3 / 4','50 ms','39 ms'];
    assert.deepEqual(await stats('service'),service);
    await get('#budget').press('ArrowLeft');
    await get('#timeline [data-row="1"]').tap();
    assert.match(await value('#detailJob'),/24 ms 开始.*缓存不足/);
    await get('#archive').selectOption('2048');
    assert.equal(await get('.tl-job .rejected').count(),1);
    await get('#deadline').selectOption('15');
    assert.equal((await stats('service'))[2],'无样本');
    await get('#slots').press('Home');
    assert.equal(await value('#slotsLabel'),'1 条');
    await get('#resetService').tap();
    assert.deepEqual(await stats('service'),service);

    const keys=[['answer'],['local','deadline'],['answer','local','train']];
    for (const [index,key] of keys.entries()){
      await get('#sources [data-doc="'+index+'"]').tap();
      assert.equal(await get('.tl-claims input:checked').count(),0);
      await get('#verifyPaper').tap();
      assert.match(await value('#paperResult'),/再核对/);
      for (const item of key) await get('.tl-claims input[value="'+item+'"]').check();
      assert.equal(await value('#paperResult'),'');
      await get('#verifyPaper').tap();
      assert.match(await value('#paperResult'),/全部符合资料/);
    }
    await get('#resetPaper').tap();
    assert.equal(await value('#paperResult'),'');

    assert.equal(await get('form.quiz').count(),8);
    for(const form of await get('form.quiz').all()){
      const correct=await form.getAttribute('data-answer');
      const mistakes=JSON.parse(await form.getAttribute('data-mistakes'));
      const submit=form.locator('button[type=submit]');
      const feedback=form.locator('.feedback');
      if(mistakes){
        const [wrong,explain]=Object.entries(mistakes)[0];
        await form.locator('input').fill(wrong);
        await submit.tap();
        assert.ok((await feedback.innerText()).includes(explain));
        await form.locator('input').fill(correct);
      }else{
        const wrong=form.locator('input[data-feedback]').first();
        await wrong.check();
        await submit.tap();
        assert.ok((await feedback.innerText()).includes(await wrong.getAttribute('data-feedback')));
        await form.locator('input[value="'+correct+'"]').check();
      }
      await submit.tap();
      assert.equal(await feedback.getAttribute('data-state'),'correct');
    }
    await get('.type-trigger').tap();
    for(let i=0;i<3;i++) await get('[aria-label="放大字号"]').tap();
    await page.keyboard.press('Escape');
    assert.equal(await get('main').evaluate(el=>getComputedStyle(el).fontSize),'24px');
    await page.evaluate(()=>document.querySelectorAll('details').forEach(d=>d.open=true));
    await get('#variables [data-step="1"]').tap();
    await get('#queries [data-i="3"]').tap();
    await get('#goals [data-mode="dpo"]').tap();
    await get('#param').selectOption('adapter');
    for(const width of [320,360,390,768,820,1024,1101,1280,1440]) await fits(width);
    assert.deepEqual(await state(),{});

    await page.evaluate(()=>{
      localStorage.setItem('learning-lab-position-v1',JSON.stringify({visit:{route:'llm',code:'D.01'}}));
      localStorage.setItem('learning-lab-progress-v1',JSON.stringify({'D.01':{read:true}}));
    });
    await go('#token');
    await get('#traceKeys').fill('6');
    await get('#trace-keys button[type=submit]').click();
    const saved=await state();
    const grades=JSON.parse(saved['learning-lab-progress-v1']);
    assert.deepEqual(grades['D.01'],{read:true});
    assert.equal(grades['0.trace-lab'].exercises['trace-keys'],true);
    assert.equal(JSON.parse(saved['learning-lab-position-v1']).visit.code,'D.01');
    await go('?preview=1#service');
    await get('#service h2').waitFor();
    assert.deepEqual(await state(),saved);
    assert.deepEqual(errors,[]);
    console.log('Chromium',browser.version(),'offline · 4 sections, 8 exercises, keyboard, touch, nine widths at 24px, preview and saved progress passed');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
