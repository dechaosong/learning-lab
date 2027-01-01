'use strict';
// Isolated file: validation. The bibliography is read locally, never fetched by the test.
const {chromium}=require('playwright');
const path=require('node:path');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {entries}=require('../assets/llm-history-data.js');
const catalog=require('../chapter-status.json');
const home=pathToFileURL(path.resolve(__dirname,'../index.html'));
(async()=>{
  const browser=await chromium.launch();
  try {
    const page=await browser.newPage({offline:true,hasTouch:true,reducedMotion:'reduce',viewport:{width:390,height:850}});
    page.setDefaultTimeout(5000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',req=>{if (req.url().startsWith('http')) errors.push(req.url());});
    const get=s=>page.locator(s);
    const go=file=>page.goto(new URL(file,home).href);
    const value=sel=>get(sel).innerText();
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
          if(tag.closest('#releaseMap,.history-links,.history-jumps,#yearLinks') && Math.min(r.width,r.height)<44)problems.push('target '+tag.textContent);
        }
        return problems;
      });
      assert.deepEqual(bad,[],'layout at '+width+' '+JSON.stringify(bad.slice(0,4)));
    };
    await go('?preview=1');
    assert.match(await get('#historyStart').getAttribute('href'),/llm-history\.html\?preview=1/);
    assert.equal(await get('#llmStart .history-route').count(),1);
    await get('#courseSearch').fill('DeepSeek R1');
    assert.equal(await get('#catalogEmpty').isVisible(),false);
    await get('#historyMatches a[href$="#model-r1"]').tap();
    await get('#model-r1[open]').waitFor();
    assert.match(await value('#model-r1'),/冷启动/);
    assert.match(page.url(),/preview=1#model-r1$/);
    for (const file of ['llm-introduction.html','papers.html']) {
      await go(file+'?preview=1');
      assert.match(await get('#historyGuide').getAttribute('href'),/llm-history\.html\?preview=1#timeline$/);
    }
    await go('llm-history.html?preview=1');
    assert.equal(await get('.moment').count(),entries.length);
    const destinations=await get('.moment').evaluateAll(nodes=>nodes.map(item=>[
      item.id,Array.from(item.querySelectorAll('.history-links a'),a=>a.getAttribute('href'))
    ]));
    assert.deepEqual(destinations,entries.map(e=>['model-'+e.id,[catalog[e.study].href+'?preview=1',...e.refs.map(r=>r[1])]]));
    for(const a of await get('#releaseMap a').all()){
      const id=await a.getAttribute('href');
      await a.tap();
      await get(id+'[open]').waitFor();
      assert.equal(await get(id+' summary').evaluate(el=>document.activeElement===el),true);
    }
    await get('.intro-only').tap();
    assert.equal(await get('.moment:visible').count(),12);
    assert.equal(await get('.history-era:visible').count(),7);
    await get('#access').selectOption('download');
    assert.equal(await get('.moment:visible').count(),7);
    await get('#resetModels').tap();
    assert(!await get('#introOnly').isChecked());
    await get('#findModel').fill('DeepSeek');
    assert.equal(await get('.moment:visible').count(),3);
    await get('#period').selectOption('reason');
    assert.equal(await get('.moment:visible').count(),1);
    await get('#access').selectOption('closed');
    assert.match(await value('#modelCount'),/没有匹配/);
    await get('#releaseMap a[href="#model-v3"]').tap();
    await get('#model-v3[open]').waitFor({state:'visible'});
    assert.equal(await get('#findModel').inputValue(),'');
    await get('#access').selectOption('download');
    assert.equal(await get('.moment:visible').count(),22);
    await get('#resetModels').tap();
    assert.equal(await get('.moment:visible').count(),44);
    for (const [key,match] of Object.entries({mask:/右侧/,next:/周六/,few:/没有执行参数更新/,act:/未执行/})) {
      await get('[data-task='+key+']').tap();
      assert.match(await value('#taskResult'),match);
    }
    for (const [v,pattern] of Object.entries({timeout:/状态未知/,wrong:/不匹配/,ok:/可以确认/})) {
      await get('#receipt').selectOption(v);
      assert.match(await value('#taskResult'),pattern);
    }
    for(let i=0;i<9;i++) {
      await get('#pair').selectOption(String(i));
      assert.equal(await get('.pair-side').count(),2);
      const targets=await get('.pair-side a').evaluateAll(nodes=>nodes.map(a=>document.querySelector(a.hash)?.id));
      assert(targets.every(Boolean) && targets[0]!==targets[1]);
      await fits(320);
    }
    await get('[data-size="280"]').tap();
    assert.match(await value('#trainingResult'),/350B/);
    await get('#size').press('Home');
    assert.match(await value('#trainingResult'),/1,400B/);
    for (const [id,gb] of Object.entries({v3:'1,342',qwen35:'794',v4flash:'568',mixtral:'94',qwen3:'470'})){
      await get('#moe').selectOption(id);
      assert.ok((await value('#memoryResult')).includes(gb+' GB'));
      assert.equal(await get('#moeSource').getAttribute('href'),'#model-'+id);
    }
    for (const [key,correct] of Object.entries({training:'600',capacity:'240'})) {
      const form=get('#history-'+key);
      const input=form.locator('input'),button=form.locator('button');
      for (const answer of ['', '24', correct]) {
        await input.fill(answer);
        await button.tap();
        assert.equal(await form.locator('.feedback').getAttribute('data-state'),answer===correct?'correct':'incorrect');
      }
      await input.fill('1');
      assert.equal(await form.locator('.feedback').innerText(),'');
    }
    await get('.type-trigger').tap();
    for(let i=0;i<3;i++) await get('[aria-label="放大字号"]').tap();
    await page.keyboard.press('Escape');
    assert.equal(await get('main').evaluate(el=>getComputedStyle(el).fontSize),'24px');
    await page.evaluate(()=>document.querySelectorAll('details').forEach(d=>d.open=true));
    for(const width of [320,360,390,768,820,1024,1101,1280,1440]) await fits(width);
    assert.deepEqual(await state(),{});
    await go('llm-history.html');
    await page.evaluate(()=>{
      localStorage.setItem('learning-lab-position-v1',JSON.stringify({visit:{route:'llm',code:'D.01'}}));
      localStorage.setItem('learning-lab-progress-v1',JSON.stringify({'D.01':{read:true}}));
    });
    await page.reload();
    await get('#model-bert summary').press('Enter');
    await get('#model-bert[open]').waitFor();
    await get('#history-context input[value=example]').check();
    await get('#history-context button').click();
    const saved=await state();
    assert.equal(saved['learning-lab-llm-history-last-v1'],'bert');
    assert.equal(JSON.parse(saved['learning-lab-position-v1']).visit.code,'D.01');
    const grades=JSON.parse(saved['learning-lab-progress-v1']);
    assert.deepEqual(grades['D.01'],{read:true});
    assert.equal(grades['0.llm-history'].exercises['history-context'],true);
    await go('llm-history.html?preview=1#model-chatglm');
    await get('#model-chatglm[open]').waitFor();
    assert.deepEqual(await state(),saved);
    assert(!await get('#returnModel').isVisible());
    await go('llm-history.html');
    await get('#returnModel').click();
    await get('#model-bert[open]').waitFor();
    await get('.exercise-trigger').click();
    assert.match(await value('.exercise-list'),/曾经答对/);
    assert.deepEqual(errors,[]);
    console.log('Chromium',browser.version(),'offline · 44 entries, 10 map links, 9 pairs, 5 MoE examples, receipts, keyboard, preview, saved progress and 24px type passed');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
