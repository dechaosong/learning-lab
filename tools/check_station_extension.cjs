'use strict';

// Uses the project browser harness conventions: no network, file URL, disposable context.
// Optional stdin with --record: JSON from the Python script's single --request mode.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const root=resolve(process.argv.slice(2).find(arg=>arg!=='--record')||resolve(__dirname,'..'));
const {archive} = require(resolve(root,'assets/station-extension.js'));

async function verify(browser) {
  const page = await browser.newPage({offline:true,viewport:{width:320,height:800},reducedMotion:'reduce'});
  const errors = [];
  page.on('pageerror',err=>errors.push(err.message));
  const url = pathToFileURL(resolve(root,'station-extension.html'));
  await page.goto(url.href+'?preview=1');
  const field = key => page.locator('#station-'+key);
  const feed = () => field('feed').locator('strong').allTextContents();
  assert.equal((await feed()).length,3,errors.join('\n'));
  assert.match(await field('verdict').textContent(),/F、L 未召回/);
  await field('reverse').check();
  await field('language').check();
  assert.match((await feed())[0],/L · 风中的种子/);
  await field('user').selectOption('new');
  await field('language').uncheck();
  await field('width').press('ArrowLeft');
  assert.equal((await feed()).length,2);
  await field('request').selectOption('2');
  assert.match(await field('prompt').textContent(),/sunlight travel/);
  await field('raw').fill('[]');
  await field('import').click();
  assert.match(await field('message').textContent(),/保留上次结果/);
  assert.equal((await feed()).length,2);
  const record = process.argv.includes('--record')
    ? JSON.parse(readFileSync(0,'utf8')) : {...archive,runs:[archive.runs[0]]};
  await field('raw').fill(JSON.stringify(record));
  await field('truth').fill('D');
  await field('import').click();
  assert.ok((await field('prompt').textContent()).includes(record.runs[0].request));
  assert.match(await field('verdict').textContent(),/D《月面的脚印》/);
  await field('reset').click();
  assert.equal(await field('raw').inputValue(),'');
  assert.match(await field('verdict').textContent(),/F、L 未召回/);
  for(const task of await page.locator('[data-exercise]').all()){
    await task.locator('summary').click();
    await task.getByRole('button',{name:'放入参考代码'}).click();
    await task.getByRole('button',{name:'运行检查'}).click();
    await task.locator('[role=status]').filter({hasText:/^通过/}).waitFor({timeout:6000});
  }
  await page.locator('details').evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
  for (const width of [320,390,768,1280]) {
    await page.setViewportSize({width,height:820});
    const bad=await page.evaluate(async()=>{
      await document.fonts.ready;
      const outside=[...document.querySelectorAll('input,textarea,select,button,pre,.station-lab,.station-path')]
        .filter(node=>!node.hidden && (node.getBoundingClientRect().right>innerWidth+1 || node.getBoundingClientRect().left<0));
      return {overflow:document.documentElement.scrollWidth-innerWidth, outside:outside.map(n=>n.id || n.tagName)};
    });
    assert.deepEqual(bad,{overflow:0,outside:[]},width+'px '+JSON.stringify(bad));
  }
  assert.deepEqual(errors,[]);
  console.log('Station extension: offline replay, import, reset, both exercises and four widths passed.');
}
(async()=>{
  const browser=await chromium.launch();
  try { await verify(browser); } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
