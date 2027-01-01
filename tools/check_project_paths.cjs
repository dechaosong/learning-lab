'use strict';

// node tools/check_project_paths.cjs [extracted directory] [E.16 report.json] [mentor draft.json]
// Local file URLs, synthetic tasks and temporary Chromium storage only.
const {chromium}=require('playwright');
const {readFileSync,existsSync}=require('node:fs');
const {pathToFileURL}=require('node:url');
const {resolve}=require('node:path');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const repo=resolve(__dirname,'..');
const root=resolve(process.argv[2]||repo);
const report=process.argv[3]||resolve(repo,'labs/pretrained_adaptation/evidence/report.json');
const draft=process.argv[4]||require('../assets/mentor-extension.js').recordedDraft;
const full=existsSync(resolve(root,'chapter-status.json'));
const jsonFile=data=>({name:'record.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});

(async()=>{
  const browser=await chromium.launch();
  try {
    const page=await browser.newPage({offline:true,viewport:{width:390,height:844},reducedMotion:'reduce'});
    page.setDefaultTimeout(6500);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if (/^https?:/.test(r.url())) errors.push(r.url());});
    page.on('requestfailed',r=>{if (r.url().startsWith('file:')) errors.push(r.url());});
    const visit=(name,hash,preview=false)=>page.goto(pathToFileURL(resolve(root,name+'.html')).href+
      (preview?'?preview=1':'')+'#'+hash);
    const el=selector=>page.locator(selector);
    const wait=(selector,pattern)=>el(selector).filter({hasText:pattern}).first().waitFor();
    const read=key=>page.evaluate(k=>localStorage.getItem(k),key);
    const download=async button=>{
      const [d]=await Promise.all([page.waitForEvent('download'),button.click()]);
      return readFileSync(await d.path(),'utf8');
    };
    const names=['station','model','mentor'];
    if (full) {
      for (const h of ['projects','module-projects','build']) {
        await visit('index',h,true);
        await page.waitForFunction(()=>Math.abs(document.getElementById('build').getBoundingClientRect().top)<150);
        const cards=el('#projectCards article');
        assert.deepEqual(await cards.evaluateAll(els=>els.map(e=>e.id)),names);
        assert.deepEqual(await el('#build .challenge').evaluateAll(els=>els.map(e=>e.dataset.code)),['P.01','P.02','P.03']);
        assert.equal(await el('#build .project-more:not(.challenge)').count(),3);
        assert.ok(await el('#build a[href]').evaluateAll(els=>els.every(a=>a.search==='?preview=1')));
      }
      for (const [i,q] of ['LLM4Rec','推理优化','RAG'].entries()) {
        await el('#courseSearch').fill(q);
        await el('#buildMatches a[href*="'+names[i]+'-extension.html"]').waitFor();
      }
    }

    await visit('station-workshop','app');
    const app=id=>el('#example #'+id);
    const screen=async (width,count)=>{
      await app('width').selectOption(width);
      await app('controls').locator('.go').click();
      await el('#example .shelf article:nth-child('+count+'):last-child').waitFor();
    };
    await el('#example .shelf article:nth-child(3)').waitFor();
    await screen('1',1);
    await app('track').selectOption('9');
    await wait('#example #lookup',/J 没被任何一路召回/);
    await app('expand').click();
    await wait('#example #comparison',/最终第 2 名.*A、J、G/);
    assert.equal(await el('#example .shelf article').count(),1);
    await screen('4',3);
    await el('#example [data-index="0"]').click();
    await app('next').click();
    await wait('#example #feedbackReceipt',/A、J、G → A、D、J/);
    const feedback=await app('feedbackReceipt').textContent();
    assert.match(feedback,/288 → 291/);
    assert.match(feedback,/0\.5152.*0\.4420/);
    console.log('Station candidate coverage, counterfactual and retraining passed');

    await visit('model-workshop','pretrained');
    await wait('#reviewDecision',/有 LoRA 微调。/);
    await el('#reviewMinimum').selectOption('5');
    await wait('#reviewDecision',/都不满足/);
    await el('#reviewBudget').selectOption('135000000');
    await el('#reviewMinimum').selectOption('2');
    await wait('#reviewDecision',/有 全参数微调、LoRA 微调/);
    await el('#reviewSplit').selectOption('retention');
    await wait('#reviewQuestion',/2 \+ 2/);
    await wait('#reviewTarget',/4/);
    await el('#reviewFile').setInputFiles(report);
    await wait('#reviewSource',/本机导入/);
    const cards=await el('#reviewCards').textContent();
    assert.match(cards,/保留题 4\/6/);
    await el('#reviewFile').setInputFiles(jsonFile({complete:false}));
    await wait('#reviewSource',/未替换/);
    assert.equal(await el('#reviewCards').textContent(),cards);
    await el('#reviewReset').click();
    await wait('#reviewQuestion',/K70: red/);
    console.log('Model review, thresholds, retained skills, import and reset passed');

    await visit('mentor-workshop','app');
    const stage=()=>app('stagePlan').click();
    const act=action=>el('#planRun [data-action="'+action+'"]').click();
    await wait('#example #display',/共 42 分钟/);
    await stage();
    await act('确认');
    await act('写后超时');
    await wait('#planRun .stats',/待核对/);
    assert.equal(await el('#planRun #shareTitles').count(),0);
    await act('查账');
    await wait('#planRun .stats',/已存.*1 \/ 2.*交付/);
    await el('#planRun #shareTitles summary').click();
    const titles=await el('#planRun #shareTitles pre').textContent();
    assert.deepEqual(JSON.parse(titles),{items:[{title:'表格里的规律'},{title:'做一张散点图'}]});
    await el('#example [data-prompt="总共只有25分钟"]').click();
    await wait('#example #display',/正确停止.*最少需要 28 分钟/);
    assert.equal(await app('stagePlan').count(),0);
    assert.equal(await el('#planStage').isVisible(),false);
    await el('#example [data-prompt="总共只有30分钟"]').click();
    await wait('#example #display',/共 28 分钟/);
    await stage();
    await wait('#planRun',/合计 28 分钟/);
    await act('确认');
    await app('ask').fill('摄影课，总共28分钟');
    assert.equal(await el('#planRun [data-action]').count(),0);
    assert.equal(await app('stagePlan').isVisible(),false);
    await app('preferences').locator('summary').click();
    await app('style').selectOption('故事');
    await app('remember').click();
    await page.reload();
    await app('preferences').locator('summary').click();
    await app('recall').click();
    assert.match(await app('memory').textContent(),/保留你的原话/);
    await app('ask').fill('摄影课，总共28分钟');
    await app('recall').click();
    assert.equal(await app('ask').inputValue(),'摄影课，总共28分钟，喜欢故事');
    await app('erase').click();
    await page.reload();
    await wait('#example #display',/共 42 分钟/);
    assert.match(await app('memory').textContent(),/还没有保存/);
    console.log('Agent consent, timeout, refusal, changed goal and preference deletion passed');

    await visit('mentor-extension','connect');
    await el('#kb-plan').fill(titles);
    await el('#kb-apply').click();
    await el('#kb-run').click();
    const evidence=JSON.parse(await download(el('#kb-save')));
    assert.equal(evidence.schema,'mentor-evidence/v1');
    assert.deepEqual(evidence.results.map(r=>r.citations[0].value),['遮住最后一列，预测后再揭开。','调换横纵轴，解释单位怎样变化。']);
    await el('#kb-generation summary').click();
    await el('#kb-replay').click();
    await wait('#kb-verdict',/未通过逐字核对，保留原文/);
    const record=typeof draft==='string'?JSON.parse(readFileSync(draft,'utf8')):draft;
    const upload=data=>el('#kb-draft').setInputFiles(jsonFile(data));
    await upload(record);
    await wait('#kb-verdict',/未通过逐字核对，保留原文/);
    await upload({...record,response:evidence.results[0].citations[0].value});
    await wait('#kb-verdict strong',/^通过逐字核对$/);
    const source=el('#kb-sources textarea').nth(1);
    await source.fill((await source.inputValue()).replace('遮住','盖住'));
    assert.equal(await el('#kb-verdict').textContent(),'');
    await el('#kb-run').click();
    await upload(record);
    await wait('#kb-verdict',/不匹配/);
    console.log('Plan titles, citation transfer, model replay, exact quote and stale draft checks passed');

    for (const project of names) {
      const prefix='learning-lab-extension-v1-'+project+'-';
      await visit(project+'-extension','task1');
      for(const n of [1,2]) {
        const task=el('#task'+n);
        const button=name=>task.getByRole('button',{name,exact:true});
        const run=()=>button('运行检查').click();
        const editor=task.locator('textarea');
        const starter=await editor.inputValue();
        await run();
        await wait('#task'+n+' [role=status]',/^未通过/);
        await task.locator('summary').click();
        await button('放入参考代码').click();
        const reference=await editor.inputValue();
        assert.notEqual(reference,starter);
        await button('恢复起步代码').click();
        assert.equal(await editor.inputValue(),starter);
        await button('撤销替换').click();
        assert.equal(await editor.inputValue(),reference);
        await run();
        await el('#task'+n+'[data-passed=true]').waitFor();
        const program=await download(button('下载代码与检查器'));
        assert.ok(execFileSync(process.execPath,['-'],{input:program,encoding:'utf8',timeout:3000}).trim());
      }
      await page.reload();
      await wait('.task-progress',/2 \/ 2/);
      assert.equal(await read(prefix+'last'),'task2');
      const saved=await read(prefix+'code0');
      await visit(project+'-extension','task1',true);
      await wait('.task-progress',/0 \/ 2/);
      await el('#task1 textarea').fill('preview only');
      assert.equal(await read(prefix+'code0'),saved);
      if (full) {
        await visit('index','build');
        assert.equal(await el('#'+project+' .project-more:not(.challenge)').evaluate(a=>a.hash),'#task2');
      }
    }
    assert.deepEqual(errors,[]);
    console.log('All six exercises, independent downloads, reload and preview isolation passed');
  } finally { await browser.close(); }
})().catch(error=>{ console.error(error); process.exitCode=1; });
