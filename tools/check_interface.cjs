'use strict';
// Exercise the shared controls with empty storage and a saved learner profile, entirely offline.
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const cases = require('../assets/compare.js');
const status = require('../chapter-status.json');
const base = pathToFileURL(path.resolve(__dirname,'../index.html'));

(async()=>{
  const browser = await chromium.launch();
  const page = await browser.newPage({offline:true, reducedMotion:'reduce', hasTouch:true});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if (/^https?:/.test(r.url())) errors.push(r.url());});
  const get=selector=>page.locator(selector);
  const go=url=>page.goto(new URL(url,base).href);
  const click=selector=>get(selector).first().click();
  const escape=()=>page.keyboard.press('Escape');
  const width=async w=>{
    await page.setViewportSize({width:w,height:800});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  };
  const fits=async label=>{
    const dim=await page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth]);
    assert(dim[1]<=dim[0]+1,label+' '+dim.join(' / '));
  };
  const storage=()=>page.evaluate(()=>JSON.stringify({...localStorage}));
  const layout=async selector=>get(selector).evaluateAll(els=>els.filter(el=>el.offsetHeight).map(el=>{
    const box=el.getBoundingClientRect();
    return {top:box.top,width:box.width,height:box.height,right:box.right,left:box.left};
  }));
  try {
    await go('index.html?preview=1');
    const empty=await storage();
    for (const w of [320,375,390,430,768,900,901,1024,1366,1920]) {
      await width(w);
      await fits('home');
      const nav=await layout('.site-nav nav a');
      const expected=['#overview','#start','#build','#catalog','#mathematics'];
      if(w>900) expected.push('#method');
      assert.equal(nav.length,expected.length);
      assert.deepEqual(await page.locator('.site-nav nav a:visible').evaluateAll(links=>links.map(a=>a.hash)),expected);
      if(w<=900) {
        assert.equal(new Set(nav.map(x=>x.top)).size,1);
        assert(nav.every(d=>d.width>=44 && d.height>=44));
      }
      const tabs=await layout('#routeTabs button');
      assert.equal(tabs.length,5);
      assert(tabs.every(d=>d.left>=0 && d.right<=w && d.height>=44),'routes at '+w);
    }
    await width(390);
    for(const destination of ['#start','#catalog','#build','#mathematics','#overview']) {
      const link=get('.site-nav a[href="'+destination+'"]');
      await link.tap();
      await page.waitForFunction(hash=>location.hash===hash,destination);
      await page.waitForFunction(hash=>document.querySelector('.site-nav nav .active')?.hash===hash,destination);
    }
    await click('#openComparisons');
    assert.equal(await get('.comparison-groups a[href$="#compare"]').count(),18);
    assert.equal(await get('.comparison-groups a[href$="#request-walk"]').count(),1);
    await click('.comparison-groups a[href*="attention.html"]');
    await page.waitForURL('**/attention.html?preview=1#compare');
    await page.waitForLoadState('load');
    assert(await get('.compare-lab').isVisible());
    await click('.nav-mobile-toggle');
    assert(await get('#lessonToc a[href="#compare"]').isVisible());
    await escape();
    assert.equal(await get('.nav-mobile-toggle').getAttribute('aria-expanded'),'false');
    await click('.type-trigger');
    for(let i=0;i<3;i++)await click('button[aria-label="放大字号"]');
    assert.equal(await get('.type-panel output').textContent(),'24 px');
    await escape();
    assert.equal(await get('#weighted .prose').first().evaluate(el=>getComputedStyle(el).fontSize),'24px');
    await width(320);
    await fits('large type');
    await click('.figure-tools button');
    await click('.graph-choices button:nth-child(2)');
    assert.match(await get('.graph-frame img').getAttribute('src'),/-2\.svg/);
    await get('.graph-frame img').evaluate(img=>img.decode());
    await click('button[aria-label="放大图解"]');
    assert(await get('.graph-frame').evaluate(frame=>frame.scrollWidth>frame.clientWidth));
    await click('.graph-controls button:last-child');
    assert.equal(await get('.graph-controls output').innerText(),'100%');
    await escape();
    assert(await get('.figure-tools button').first().evaluate(el=>el===document.activeElement));
    await click('.exercise-trigger');
    assert.equal(await get('.exercise-list button').count(),5);
    await click('.exercise-list button');
    assert(await get('#attention-weight-exercise input').evaluate(el=>document.activeElement===el));
    const answer=get('#attention-weight-exercise input');
    const feedback=get('#attention-weight-exercise .feedback');
    const submit=()=>click('#attention-weight-exercise button');
    await answer.fill('0.731'); await submit();
    assert.match(await feedback.innerText(),/缩放/);
    await click('.exercise-trigger');
    assert.match(await get('.exercise-list button').first().innerText(),/再试一次/);
    await escape();
    await answer.fill('0.670'); await submit();
    assert.equal(await feedback.getAttribute('data-state'),'correct');
    await click('.exercise-trigger');
    assert.match(await get('.exercise-panel>p').innerText(),/1 \/ 5/);
    await escape();
    await answer.fill('0.5');
    assert.equal(await feedback.textContent(),'');
    assert.equal(await storage(),empty,'preview must not write storage');

    for (const [code,spec] of Object.entries(cases)) {
      const [,min,max,start,,,,unit,,calculate] = spec;
      await go(status[code].href+'?preview=1#compare');
      assert(await get('.compare-plot').isHidden(),code);
      await click('.compare-choices button');
      for(const n of [min,max,start]) {
        await get('#compare-input').evaluate((el,v)=>{
          el.value=v;
          el.dispatchEvent(new Event('input',{bubbles:true}));
        },n);
        assert.deepEqual(await get('.compare-row strong').allTextContents(),
          calculate(n).slice(0,2).map(v=>Number(v.toFixed(3))+unit),code);
        await fits(code);
      }
      await click('.compare-foot button');
      assert(await get('.compare-plot').isHidden());
      assert.equal(await get('#compare-input').inputValue(),String(start));
    }
    assert.equal(await storage(),empty);
    await go('index.html#comparisons');
    assert(await get('#comparisonLibrary').isVisible());
    await escape();
    await go('inference-performance.html#compare');
    await click('.type-trigger');
    await click('button[aria-label="放大字号"]');
    await escape();
    await get('#transfer-i-11-value').fill('5');
    await click('#transfer-i-11-count button');
    assert.equal(await get('#transfer-i-11-count .feedback').getAttribute('data-state'),'correct');
    await click('#transfer-i-11-why input[value=b]');
    await click('#transfer-i-11-why button');
    assert.match(await get('#transfer-i-11-why .feedback').innerText(),/相邻/);
    await click('#transfer-i-11-why input[value=a]');
    await click('#transfer-i-11-why button');
    await page.reload();
    assert.equal(await get('.compare-case>p').first().evaluate(el=>getComputedStyle(el).fontSize),'19px');
    await click('.exercise-trigger');
    assert.match(await get('.exercise-panel>p').innerText(),/0 \/ 4/);
    assert.equal(await get('.exercise-list small').filter({hasText:'曾经答对'}).count(),2);
    await escape();
    await go('llm-application.html');
    await click('.type-trigger');
    assert.equal(await get('.type-panel output').textContent(),'19 px');
    await click('.type-panel>button');
    assert.equal(await get('.type-panel output').textContent(),'17 px');
    await escape();
    await click('.course-figure .figure-tools button');
    assert.equal(await get('.graph-choices').count(),0);
    await escape();
    await click('#finishRead');
    await go('index.html');
    assert.match(await get('#librarySummary').textContent(),/已读 1 \/ 162/);

    await width(320);
    await go('attention.html');
    await click('.type-trigger');
    for(let i=0;i<3;i++) await click('button[aria-label="放大字号"]');
    await escape();
    let links=0;
    for(const {href} of Object.values(status)) {
      await go(href);
      await page.evaluate(async()=>{
        for(const d of document.querySelectorAll('main details')) d.open=true;
        await document.fonts.ready;
      });
      assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--reading')),'24px',href);
      await fits(href+' · largest reading size');
      const nav=await layout('.lesson-nav');
      if(nav.length) assert(nav[0].height<70,href+' · toolbar wraps');
      for (const link of await get('.section-path a').all()) {
        const destination=await link.getAttribute('href');
        await link.click();
        await page.waitForFunction(hash=>{
          const target=document.querySelector(hash);
          const rect=target.getBoundingClientRect();
          return location.hash===hash && target.matches('h3') && rect.top>=53 && rect.top<innerHeight && rect.height>0;
        },destination);
        links++;
      }
    }
    assert.equal(links,31);
    assert.deepEqual(errors,[]);
    console.log('Chromium',browser.version(),'offline · 10 viewports, navigation, reading size, diagrams, 18 comparisons, grades, history and preview passed');
    console.log(Object.keys(status).length,'lessons at 320px with 24px type,',links,'section links passed');
  } finally { await browser.close(); }
})().catch(err=>{ console.error(err); process.exitCode=1; });
