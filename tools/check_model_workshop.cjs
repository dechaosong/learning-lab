'use strict';

// Exercise both the full checkout and an optional extracted offline edition.
// node tools/check_model_workshop.cjs [directory containing model-workshop.html]
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const root=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const base=pathToFileURL(path.join(root,'model-workshop.html')).href;
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'model-offline-'));
const prefix='learning-lab-project-v1-model-';

(async()=>{
  const browser=await chromium.launch();
  try {
    const page=await browser.newPage({offline:true,viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
    page.setDefaultTimeout(6000);
    const faults=[];
    page.on('pageerror',err=>faults.push(err.message));
    page.on('request',req=>{if (/^https?:/.test(req.url())) faults.push(req.url());});
    page.on('requestfailed',req=>{if (req.url().startsWith('file:')) faults.push(req.url());});
    const el=selector=>page.locator(selector);
    const read=key=>page.evaluate(k=>localStorage.getItem(k),prefix+key);
    const click=selector=>el(selector).tap();
    const goto=async(id,preview=false)=>{
      await page.goto(base+(preview?'?preview=1':'')+'#'+id);
      await el('#'+id).waitFor();
    };
    async function download(selector,name) {
      const [file]=await Promise.all([page.waitForEvent('download'),click(selector)]);
      const target=path.join(temp,name);
      await file.saveAs(target);
      return target;
    }
    async function fit(width) {
      await page.setViewportSize({width,height:840});
      const issues=await page.evaluate(()=>{
        const bad=[];
        if (document.documentElement.scrollWidth>innerWidth+1) bad.push('page overflow');
        for (const item of document.querySelectorAll('input,select,button,textarea')) {
          const rect=item.getBoundingClientRect(), css=getComputedStyle(item);
          if (!rect.height) continue;
          if (rect.width<44 || rect.height<44 || rect.left< -1 || rect.right>innerWidth+1 ||
              (!item.matches('button')&&(Number.parseFloat(css.fontSize)<16 || rect.height<46 || css.borderRadius!=='12px')))
            bad.push(item.outerHTML.slice(0,120));
        }
        return bad;
      });
      assert.deepEqual(issues,[],'layout at '+width+' '+issues.join(' | '));
    }
    await goto('p1',true);
    assert.ok(await page.evaluate(()=>document.querySelector('.topbar').getBoundingClientRect().top>=0));
    assert.deepEqual(await el('.lesson-toc a').evaluateAll(links=>links.map(a=>a.getAttribute('href'))),
      [...Array.from({length:10},(_,i)=>'#p'+(i+1)),'#graduate','#pretrained']);
    await click('#toggle');await click('#lessonToc a[href="#p4"]');await el('#p4').waitFor();
    assert.equal(await el('#toggle').getAttribute('aria-expanded'),'false');
    await el('#draft4').fill('preview only');
    assert.equal(await read('code3'),null);
    assert.equal(await read('last'),null);
    await goto('p1');
    await click('#p1 .work .toolbar button:first-child');
    await el('#p1 output[data-kind=error]').waitFor();
    await click('#p1 .work .toolbar button:nth-child(2)');
    const starter=await el('#draft1').inputValue();
    assert.match(starter,/请先实现 corpus/);
    await page.reload();
    assert.equal(await el('#draft1').inputValue(),starter);
    await click('#p1 .work .toolbar button:nth-child(3)');
    assert.equal(await el('#draft1').inputValue(),'');
    await click('#p1 .work .toolbar button:nth-child(3)');
    assert.equal(await el('#draft1').inputValue(),starter);

    for (let n=1;n<=10;n++) {
      const selector='#p'+n;
      await goto('p'+n);
      await page.evaluate(()=>document.querySelectorAll('article:not([hidden]) details').forEach(d=>d.open=true));
      const solution=await el(selector+' .solution pre').textContent();
      await el('#draft'+n).fill(solution);
      const count=await el('#input'+n+' option').count();
      for (let j=0;j<count;j++) {
        await el('#input'+n).selectOption(String(j));
        await click(selector+' .bench button:first-child');
        const result=el(selector+' .probe-result');
        await result.locator('strong,.notice').waitFor();
        const reference=await result.innerText();
        const expectedFailure=(n===1&&j>=2)||(n===9&&j>=1);
        assert.equal(!!await result.locator('.notice').count(),expectedFailure,reference);
        await click(selector+' .bench button:last-child');
        await result.locator('strong,.notice').waitFor();
        assert.equal(await result.innerText(),reference.replace('参考实验','我的代码'));
      }
      await el('#draft'+n).press('Control+Enter');
      await el(selector+' .work output[data-kind=ok]').waitFor();
      const result=await el(selector+' .work output').textContent();
      assert.equal(result.match(/✓/g)?.length,n);
      await fit(320);
      await fit(1280);
      await fit(390);
      if (n===9 || n===10) {
        await goto('graduate');
        await click('#exam');
        await el('#delivery').waitFor();
        assert.match(await el('#examOutput').textContent(),/毕业任务 ✓/);
        await click('#mine [data-id=start]');
        await el('#mine [data-id=result]').waitFor();
        assert.equal(await el('#mine [data-id=line]').textContent(),'红灯停');
        assert.equal(await el('#mine [data-id=speed]').isVisible(),n===10);
        await download('#saveWeb','index'+n+'.html');
        await download('#saveCli','app'+n+'.cjs');
      }
    }
    assert.equal(await read('passed'),'9');assert.equal(await read('extraPassed'),'1');
    await goto('app');assert.equal(await read('last'),'graduate');
    await goto('p5');
    await el('#draft5').fill('function forward() { throw Error("test") }');
    assert.equal(await read('passed'),'4');assert.equal(await read('extraPassed'),'0');
    await goto('graduate');await click('#exam');assert.match(await el('#examOutput').textContent(),/先验收/);
    await goto('p6',true);assert.equal(await el('#draft6').inputValue(),'');
    await goto('p6');assert.match(await el('#draft6').inputValue(),/function backward/);

    for (const n of [9,10]) {
      await page.goto(pathToFileURL(path.join(temp,'index'+n+'.html')).href);
      const field=name=>'[data-id="'+name+'"]';
      await el(field('steps')).fill('40');await click(field('start'));
      await el(field('result')).waitFor();
      assert.match(await el(field('loss')).innerText(),/1\.1040/);
      const save=await download(field('save'),'checkpoint'+n+'.json');
      const checkpoint=JSON.parse(fs.readFileSync(save,'utf8'));
      assert.equal(checkpoint.state.step,40);
      await click(field('resume'));await el(field('resume')+':enabled').waitFor();
      assert.match(await el(field('loss')).innerText(),/1\.1715/);
      await page.evaluate(()=>document.querySelectorAll('details').forEach(d=>d.open=true));
      await el(field('file')).setInputFiles(save);await click(field('load'));
      await el(field('resume')+':enabled').waitFor();
      assert.equal(await el(field('steps')).inputValue(),'0');
      assert.match(await el(field('loss')).innerText(),/累计更新 40 步/);
      checkpoint.state.net.E[0].pop();
      await el(field('file')).setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(checkpoint))});
      await click(field('load'));await el(field('resume')+':enabled').waitFor();
      assert.match(await el(field('status')).innerText(),/坏矩阵/);
      await el(field('prompt')).fill('绿灯');
      await el(field('steps')).fill('40');
      await click(field('resume'));await el(field('resume')+':enabled').waitFor();
      assert.equal(await el(field('line')).innerText(),'绿灯行');
      const app=path.join(temp,'app'+n+'.cjs');
      const input=path.join(temp,'green.json');
      fs.writeFileSync(input,JSON.stringify({prompt:'绿灯'}));
      const cli=JSON.parse(execFileSync(process.execPath,[app,input],{encoding:'utf8',timeout:6000}));
      const saved=await download(field('save'),'green'+n+'.json');
      const {net,...state}=JSON.parse(fs.readFileSync(saved,'utf8')).state;
      const {net:terminal,...expected}=cli.checkpoint;
      assert.deepEqual(state,expected);
      // Math.exp and Math.tanh can differ in the lowest bits between JS engines.
      // Within a single engine the resumed and uninterrupted runs must match exactly.
      assert.deepEqual(Object.keys(net),Object.keys(terminal));
      for (const key of Object.keys(net)) {
        assert.deepEqual(net[key].map(row=>row.length),terminal[key].map(row=>row.length));
        net[key].forEach((row,i)=>row.forEach((value,j)=>assert.ok(Math.abs(value-terminal[key][i][j])<1e-10)));
      }
      await el(field('steps')).fill('80');await click(field('start'));
      await el(field('resume')+':enabled').waitFor();
      const continuous=await download(field('save'),'continuous'+n+'.json');
      assert.deepEqual(JSON.parse(fs.readFileSync(continuous,'utf8')).state,JSON.parse(fs.readFileSync(saved,'utf8')).state);
      assert.equal(await el(field('extra')).isVisible(),n===10);
      if (n===10) {
        assert.match(await el(field('speed')).innerText(),/6 行 K\/V，增量处理共 3 行/);
        await click(field('tune'));await el(field('resume')+':enabled').waitFor();
        assert.match(await el(field('change')).innerText(),/3\.1755 → 0\.2348.*1\.1715 → 2\.4771.*绿灯行 → 绿灯绿/);
        await el(field('task')).fill('黄灯');
        await click(field('tune'));await el(field('resume')+':enabled').waitFor();
        assert.match(await el(field('change')).innerText(),/黄/);
        const unmodified=await download(field('save'),'untouched.json');
        assert.equal(fs.readFileSync(unmodified,'utf8'),fs.readFileSync(continuous,'utf8'));
      }
      await fit(320);await fit(1280);
    }
    assert.deepEqual(faults,[]);
    console.log('Chromium '+browser.version()+' offline · 10 chapters, all probes, cumulative validation, drafts, 2 exported apps, restore, bad checkpoint and 320px layouts passed');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fs.rmSync(temp,{recursive:true,force:true}));
