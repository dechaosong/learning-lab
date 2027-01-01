'use strict';

// Offline, synthetic documents only, fresh context, no access to personal drafts.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const root=path.resolve(process.argv[2]||path.join(__dirname,'..'));

(async()=>{
  const browser=await chromium.launch();
  try {
    const page=await browser.newPage({offline:true});
    page.setDefaultTimeout(5000);
    const errors=[],requests=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if (/^https?:/.test(r.url())) requests.push(r.url());});
    page.on('dialog',d=>d.accept());
    const url=pathToFileURL(path.resolve(root,'mentor-extension.html')).href;
    const k=id=>page.locator('#kb-'+id);
    const run=()=>k('run').click();
    await page.goto(url+'?preview=1');
    for (const width of [320,390,768,1280]) {
      await page.setViewportSize({width,height:812});
      assert.deepEqual(await page.evaluate(()=>{
        document.querySelectorAll('details').forEach(d=>d.open=true);
        return [document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('.kb-lab label')]
          .filter(x=>x.scrollWidth>x.clientWidth+1).map(x=>x.textContent)];
      }),[0],width+'px');
    }
    assert.equal(await page.locator('.kb-answer').count(),2);
    await page.locator('.kb-quote button').first().click();
    assert.equal(await page.evaluate(()=>{
      const t=document.activeElement;
      return t.value.slice(t.selectionStart,t.selectionEnd);
    }),'表格里的规律 = 遮住最后一列，预测后再揭开。');

    await k('rerank').uncheck();
    assert.equal(await k('result').textContent(),'');
    assert.ok(await k('save').isDisabled());
    await k('step').click();
    assert.match(await k('status').textContent(),/第 1 步/);
    await k('step').click();
    assert.match(await k('result').textContent(),/超出剩余预算/);
    await k('step').click();
    assert.equal(await page.locator('.kb-record .warning').count(),2);
    await k('budget').fill('92');
    await run();
    assert.equal(await page.locator('.kb-answer').count(),2);
    await k('wrong').check();
    await run();
    assert.match(await k('result').textContent(),/错误引用/);
    await k('example').click();
    await k('sources').locator('input').first().check();
    await run();
    assert.match(await k('result').textContent(),/版本冲突/);

    await k('clear').click();
    const file={name:'练习.txt',mimeType:'text/plain',buffer:Buffer.from('🌱\r\n摄影 = <img src=x>\n另外一条私密记录')};
    await k('file').setInputFiles([file,{...file,name:'bad.txt',buffer:Buffer.from([255])}]);
    await page.getByText(/未追加文件/).waitFor();
    assert.equal(await k('sources').locator('textarea').count(),1);
    await k('file').setInputFiles(file);
    await page.getByText(/已在本地追加/).waitFor();
    await k('plan').fill('{"items":[{"title":"摄影","text":"干扰答案"}]}');
    await k('apply').click();
    assert.equal(await k('queries').inputValue(),'摄影');
    assert.equal(await k('plan').inputValue(),'');
    await run();
    assert.match(await k('result').textContent(),/证据不足/);
    await k('sources').locator('input').last().check();
    await run();
    assert.equal(await page.locator('.kb-answer').textContent(),'摘录所得　<img src=x>');
    assert.equal(await k('result').locator('img').count(),0);
    const [download]=await Promise.all([page.waitForEvent('download'),k('save').click()]);
    const artifact=await readFile(await download.path(),'utf8');
    assert.doesNotMatch(artifact,/另外一条私密记录|干扰答案/);
    assert.equal(JSON.parse(artifact).results[0].citations[0].start,2);
    await k('mode').selectOption('search');
    await run();
    assert.match(await k('result').textContent(),/仅展示命中/);
    assert.ok(await k('wrong').isDisabled());
    for (const id of ['task1','task2']) {
      const task=page.locator('#'+id);
      if (!await task.locator('details').evaluate(d=>d.open)) await task.locator('summary').click();
      await task.getByText('放入参考代码').click();
      await task.getByText('运行检查').click();
      await page.locator('#'+id+'[data-passed=true]').waitFor();
    }
    assert.equal(await page.evaluate(()=>localStorage.length),0);
    await page.goto(url);
    await k('sources').locator('textarea').first().fill('不会写入存储的笔记');
    await k('queries').fill('私密问题');
    await k('plan').fill('私密计划');
    await run();
    assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(localStorage)),/不会写入存储|私密/);
    await page.reload();
    assert.doesNotMatch(await k('sources').locator('textarea').first().inputValue(),/不会写入存储/);
    assert.equal(await k('plan').inputValue(),'');
    assert.deepEqual(errors,[]);
    assert.deepEqual(requests,[]);
    console.log('Mentor extension: offline layout 320/390/768/1280, retrieval, faults, plan, files, export, practice and reload passed.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e); process.exitCode=1;});
