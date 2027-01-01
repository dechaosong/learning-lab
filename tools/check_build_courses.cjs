'use strict';

// Exercise the real file:// entry points in an isolated, offline browser profile.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const fs = require('node:fs');
const make = require('../labs/from_zero/start.cjs');
const root = path.resolve(__dirname, '..');
const url = file => pathToFileURL(path.join(root,file)).href;
const pages = [['radio','build-recommender.html'],['agent','build-agent.html']];

// The standalone edition has its own home and glossary, without the curriculum scripts.
async function checkBundle(page, directory) {
  const home = pathToFileURL(path.resolve(directory,'index.html')).href;
  await page.setViewportSize({width:390,height:800});
  await page.goto(home);
  assert.equal(await page.locator('#entries details').count(),require('../assets/ai-terms.js').entries.length);
  await page.fill('input','Skill');
  assert.match(await page.innerText('#entries'),/Skill/);
  for (const [name,href] of pages) {
    const book = make(name);
    await page.click('a[href="'+href+'"]');
    await page.waitForURL(new URL(href,home).href);
    assert.equal(await page.locator('textarea').count(),book.steps.length);
    await page.click('#step1 .run');
    await page.waitForSelector('#step1 [data-state=incorrect]');
    for (let i=1;i<=book.steps.length;i++) {
      await page.click('#step'+i+' .solution summary');
      await page.click('#step'+i+' .fill');
    }
    await page.click('#checkAll');
    await page.waitForSelector('#allResult[data-state=correct]');
    await page.click('#tryMine');
    await page.waitForFunction(()=>!document.getElementById('tryMine').disabled);
    assert.match(await page.innerText('#sampleResult'), name==='radio' ? /51 行.*0\.2808/ : /交付.*表格里的规律/);
    const pending = page.waitForEvent('download');
    await page.click('#finish [data-download=answer]');
    assert.equal(fs.readFileSync(await (await pending).path(),'utf8'),book.download());
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    await page.reload();
    assert.equal(await page.locator('#lessonToc .checked').count(),book.steps.length);
    assert.equal(await page.locator('#resume').getAttribute('href'),'#finish');
    await page.click('.topbar a[href="index.html#build"]');
    await page.waitForURL(home+'#build');
    console.log(name,'分享包 · 离线验收、试跑、下载与恢复通过');
  }
}

async function checkPage(page, name, href) {
  const book = make(name);
  const get = selector => page.locator(selector);
  const text = s => get(s).innerText();
  const click = s => get(s).click();
  const choose = (s,v) => get(s).selectOption(v);
  const settle = () => page.evaluate(() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const go = async (file, suffix='') => { await page.goto(url(file)+suffix); await settle(); };
  const key = 'learning-lab-build-v1-'+name+'-';
  const progress = 'learning-lab-progress-v1';
  const position = 'learning-lab-position-v1';
  const last = () => page.evaluate(key=>localStorage.getItem(key+'last'), key);
  const storage = () => page.evaluate(()=>({...localStorage}));
  await page.setViewportSize({width:1280,height:850});
  await go('index.html');
  await page.evaluate(({progress,position})=>{
    localStorage.setItem(progress,JSON.stringify({'P.01':{read:true},'P.03':{exercises:{raQ1:true}}}));
    localStorage.setItem(position,JSON.stringify({route:'agent',visit:{code:'G.01',route:'agent',section:'laLab'}}));
    localStorage.setItem('learning-lab-saved-terms-v1','["skill"]');
  },{progress,position});
  const startState = await storage();
  await go('index.html','#build');
  const section = '#build [data-project="'+name+'"]';
  await click(section+' h3 a');
  await page.waitForURL(url(href));
  await settle();
  assert.equal(await get('textarea').count(),book.steps.length);
  await click('a[href="#step1"].btn');
  await click('#step1 .run');
  await get('#step1 .feedback[data-state=incorrect]').waitFor();
  await click('#step1 .solution summary');
  assert.equal(await get('#step1 .solution pre').textContent(),book.steps[0].answer);
  assert.equal(await get('.lesson-toc .checked').count(),0);
  await click('#step1 .fill');
  await click('#step1 .undo');
  assert.equal(await get('#step1 textarea').inputValue(),book.initial[0]);
  const exercise = get('#step1 textarea');
  await exercise.fill('function broken( {');
  await click('#step1 .run');
  await get('#step1 .feedback[data-state=incorrect]').waitFor();
  await exercise.fill('while (true) {}');
  await click('#step1 .run');
  await get('#step1 .feedback[data-state=incorrect]').waitFor();
  assert.match(await text('#step1 .feedback'),/3 秒/);
  await click('#step1 .reset');
  assert.equal(await exercise.inputValue(),book.initial[0]);
  await exercise.fill('console.log("我的草稿");\n'+book.steps[0].answer);
  await exercise.press('Control+Enter');
  await get('#step1 .feedback[data-state=correct]').waitFor();
  assert.match(await text('#step1 .feedback'),/我的草稿/);
  await click('#checkAll');
  await get('#allResult[data-state=incorrect]').waitFor();
  assert.match(await text('#allResult'), /第 2 课/);
  await click('#lessonToc a[href="#step3"]');
  await settle();
  assert.equal(await last(),'step3');
  await page.reload(); await settle();
  assert.match(await exercise.inputValue(),/我的草稿/);
  assert.equal(await get('#resume').getAttribute('href'),'#step3');
  assert.equal(await get('.lesson-toc .checked').count(),1);
  await click('.topbar a[href*="index.html"]');
  await page.waitForURL(url('index.html')+'#build');
  await click(section+' .build-resume');
  await page.waitForURL(url(href)+'#step3');
  await settle();
  for(let i=1;i<book.steps.length;i++) {
    const prefix='#step'+(i+1);
    await click(prefix+' .solution summary');
    await click(prefix+' .fill');
    await click(prefix+' .run');
    await get(prefix+' .feedback[data-state=correct]').waitFor();
  }
  await click('#checkAll');
  await get('#allResult[data-state=correct]').waitFor();
  assert.equal((await text('#allResult')).match(/课通过/g).length,book.steps.length);
  assert.equal(await get('.lesson-toc .checked').count(),book.steps.length);
  await click('#tryMine');
  await get('#sampleResult:not(:empty)').waitFor();
  await page.waitForFunction(()=>!document.getElementById('tryMine').disabled);
  assert.match(await text('#sampleResult'), name==='radio' ? /51 行.*0\.2808/ : /交付.*表格里的规律/);

  const download = async selector => {
    const pending = page.waitForEvent('download');
    await click(selector);
    const file = await pending;
    return fs.readFileSync(await file.path(),'utf8');
  };
  assert.equal(await download('[data-download=mine]'),
    book.download(['console.log("我的草稿");\n'+book.steps[0].answer,...book.steps.slice(1).map(s=>s.answer)]));
  assert.equal(await download('#finish [data-download=answer]'),book.download());
  await click('#setup summary');
  assert.equal(await download('[data-download=starter]'),book.download(book.initial));
  await click('#setup summary');
  await click('#step2 .reset');
  assert.equal(await text('#allResult'),'');
  assert.equal(await text('#sampleResult'),'');
  assert.equal(await get('.lesson-toc .checked').count(),book.steps.length-1);
  await click('#step2 .undo');
  await click('#markRead');
  assert.equal(await get('#markRead').getAttribute('aria-pressed'),'true');
  const state = await storage();
  assert.equal(state[position],startState[position]);
  assert.equal(state['learning-lab-saved-terms-v1'],startState['learning-lab-saved-terms-v1']);
  for(const old of ['P.01','P.03']) assert.deepEqual(JSON.parse(state[progress])[old],JSON.parse(startState[progress])[old]);
  await click('.find-study');
  await get('.study-finder input').fill('Skill');
  await get('.study-finder a[href*="term-skill"]').first().waitFor();
  await page.keyboard.press('Escape');

  if (name==='radio') {
    await choose('#clock','27'); assert.match(await text('#eventRead'),/0 行/);
    await click('#eventReset'); assert.match(await text('#eventRead'),/48 行/);
    await choose('#cut','31'); assert.match(await text('#hotRead'),/B → E → A/);
    await choose('#cfItem','F'); assert.equal(await text('#peopleSum'),'0.0000');
    await choose('#historyChoice',''); assert.match(await text('#dotRead'),/无历史/);
    await choose('#width','3'); assert.match(await text('#mergeRead'),/漏掉/);
    await choose('#epochs','0'); assert.match(await text('#ctrRead'),/0\.5000/);
    await choose('#epochs','1'); assert.match(await text('#terms'),/-0\.1250/);
    await click('#dropE'); assert.match(await text('#rankRead'),/0\.5/);
    await click('#rankReset'); assert.match(await text('#rankRead'),/= 1/);
    await choose('#request','Q3'); assert.match(await text('#evalRead'),/Recall@3 = 0\.0000.*AUC = 1\.0000/);
    await choose('#request','Qzero'); assert.match(await text('#evalRead'),/无定义/);
    await choose('#observed','49'); assert.match(await text('#evalRead'),/未成熟/);
    await click('#metricReset'); await click('#leak'); assert.match(await text('#evalRead'),/无效评测/);
    assert.equal((await text('#onlineRead')).match(/点击 0 次/g).length,2);
    await choose('#depth','3'); assert.match(await text('#onlineRead'),/点击 2 次/);
    await click('[data-item=C]'); await click('[data-item=C]'); await click('#settle');
    assert.match(await text('#feedRead'),/51 行/); assert.match(await text('[data-item=C]'),/0\.2808/);
    await click('#playReset'); assert.match(await text('#feedRead'),/48 行/);
  } else {
    await choose('#reply','write'); assert.match(await text('#decision'),/越权/);
    await choose('#memory','3'); assert.match(await text('#memoryRead'),/finish/);
    await choose('#tool','details'); assert.match(await text('#args'),/拒绝/);
    await click('#known'); assert.match(await text('#args'),/LC-A/);
    await click('#toolReset'); assert.match(await text('#args'),/data/);
    await choose('#fault','Q12'); assert.match(await text('#repair'),/失败/);
    await choose('#fault','Q05'); assert.match(await text('#repairTrace'),/恢复原件/);
    await choose('#budget','25'); assert.match(await text('#choice'),/无可行/);
    await choose('#budget','30'); assert.match(await text('#choice'),/LC-D.*LC-B/);
    await click('#forge'); assert.match(await text('#refRead'),/失败/);
    await choose('#mode','replay'); assert.match(await text('#trace'),/录制动作/);
    for (const id of Object.keys(book.data.cases)) {
      await choose('#case',id);
      assert.match(await text('#process'),new RegExp(book.app.judge(id,book.app.run(id))));
    }
    await click('#agentReset'); assert.equal(await get('#case').inputValue(),'Q01');
    for(const damage of ['swap','forged','ref','stop']) {
      await choose('#damage',damage); assert.match(await text('#damageRead'),/失败/);
    }
    await click('#suite');
    assert.match(await text('#suiteRead'),/交付 8.*合理拒答 2.*失败 2/);
    assert.equal(await get('#suiteRows tr').count(),12);
  }
  await go('index.html','?preview=1');
  const before = await storage();
  await get('#courseSearch').fill('从零');
  assert.equal(await get('#buildMatches a').count(),3);
  assert.equal(await get('#buildMatches a[href="model-workshop.html?preview=1"]').count(),1);
  await click('#buildMatches a[href*="'+href+'"]');
  await page.waitForURL(url(href)+'?preview=1');
  assert.ok(await get('#resume').isHidden());
  assert.equal(await exercise.inputValue(),book.initial[0]);
  await page.setViewportSize({width:320,height:760});
  await click('.nav-mobile-toggle');
  await click('#lessonToc a[href="#step1"]');
  await click('#step1 .solution summary');
  await click('#step1 .fill');
  await click('#step1 .run');
  await get('#step1 .feedback[data-state=correct]').waitFor();
  await page.evaluate(()=>document.querySelectorAll('details').forEach(d=>d.open=true));
  await settle();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await click('.topbar a:last-child');
  await page.waitForLoadState();
  assert.match(page.url(),/preview=1/);
  assert.deepEqual(await storage(),before);
  console.log(name,book.steps.length,'课 · 离线、恢复、预览、故障、整体验收、下载一致');
}

async function offline(browser, exercise) {
  const context = await browser.newContext({reducedMotion:'reduce'});
  try {
    const errors = [];
    await context.route('**/*',route=>{
      const url = new URL(route.request().url());
      if (['file:','blob:','data:'].includes(url.protocol)) return route.continue();
      errors.push(url.protocol);
      return route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    page.on('pageerror',e=>errors.push(e.message));
    await exercise(page);
    assert.deepEqual(errors,[]);
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch();
  try {
    await offline(browser,async page=>{
      for (const [name,href] of pages) await checkPage(page,name,href);
    });
    if (process.argv[2]) await offline(browser,page=>checkBundle(page,process.argv[2]));
    console.log('Chromium',browser.version(),'通过');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
