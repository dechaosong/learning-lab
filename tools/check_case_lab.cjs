'use strict';
// Run with the project's cached Playwright. All state is in an isolated, offline context.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const file=pathToFileURL(path.resolve(__dirname,'..','case-lab.html')).href;
const cases={
  shift:[['mix','weights'],['threshold','restore'],['within','labels']],
  gradient:[['carry','clear'],['fade','gain'],['jump','rate']],
  request:[['late','ontime'],['pool','expand'],['rank','penalty']],
  rank:[['order','canonical'],['path','expand'],['title','restore']],
  agent:[['mismatch','query'],['context','refill'],['timeout','query'],['tool','restrict'],['timeout','query'],['timeout','query']],
  evaluation:['denominator','leak','composition'].map(key=>[key,'new','equal','all'])
};
const answers={
  cost:'21',unseen:'unknown',buffer:'0.6875',fade:'quarter',book:'delivery',assigned:'50',
  prefix:'0.36',order:'swap',proof:'query',delivery:'60',timeout:'10',test:'fresh'
};

async function diagnose(page,key,rows) {
  const desk=page.locator('#'+key+' [data-desk]');
  const question=desk.locator(':scope > .case-pick');
  const choice=question.locator('select');
  const check=question.locator('button');
  const hint=desk.locator(':scope > .case-note');
  const replay=desk.locator('.case-replay');
  const actions=replay.locator('select');
  const run=replay.locator('.case-pick button');
  const result=replay.locator('.case-note');
  const next=replay.locator('.case-actions button');
  const wrong=(field,right)=>field.evaluate((el,right)=>[...el.options].find(o=>o.value&&o.value!==right).value,right);
  const state=el=>el.getAttribute('data-result');
  for (const [i,[guess,...fix]] of rows.entries()) {
    const id=key+' #'+(i+1);
    assert.equal(await choice.inputValue(),'',id);
    assert.ok(await replay.isHidden());
    assert.ok(await hint.isHidden());
    if (key==='request') {
      const urls=await page.locator('#request .case-links a').evaluateAll(items=>items.map(a=>a.href));
      assert.equal(urls.length,3);
      for (const url of urls) {
        const params=new URL(url).searchParams;
        assert.deepEqual(['pool','cost','late','preview'].map(k=>params.get(k)),
          [['3','15','1','1'],['2','15','0','1'],['3','10','0','1']][i]);
      }
      assert.deepEqual(await desk.locator('.case-flow b').allTextContents(),['未调取','未调取','未调取']);
      await choice.selectOption(guess);
      await check.tap();
      assert.match(await hint.innerText(),/记录还不够/);
      assert.ok(await replay.isHidden());
      for (const btn of await desk.locator('[data-record]').all()) await btn.tap();
    }
    await choice.selectOption(await wrong(choice,guess));
    await check.tap();
    assert.equal(await state(hint),'retry',id);
    assert.match(await hint.innerText(),/^再查一处/);
    assert.ok(await replay.isHidden());
    await choice.selectOption(guess);
    await check.tap();
    assert.equal(await state(hint),'pass',id);
    assert.ok(await replay.isVisible());
    assert.equal(await actions.count(),fix.length);
    await run.tap();
    assert.match(await result.innerText(),/选好/);
    for (const [j,value] of fix.entries()) {
      const action=actions.nth(j);
      await action.selectOption(await wrong(action,value));
    }
    await run.tap();
    assert.equal(await state(result),'retry',id);
    for (const [j,value] of fix.entries()) await actions.nth(j).selectOption(value);
    assert.ok(await result.isHidden());
    await run.tap();
    assert.equal(await state(result),'pass',id);
    if (key==='agent' && i===5) assert.match(await result.innerText(),/正确停止，交付 0 笔/);
    if (key==='request') assert.match(await result.innerText(),/3\/4 = 75%/);
    if (key==='evaluation') assert.match(await result.innerText(),/0 个百分点/);
    if (i<rows.length-1) await next.tap();
  }
}

async function controls(page) {
  const cost=page.locator('#threshold-test');
  await page.locator('#shift .case-extra summary').tap();
  await page.locator('#fpCost').press('ArrowRight');
  await page.locator('#fpCost').press('ArrowRight');
  assert.match(await cost.innerText(),/选定 0\.8.*24 分/);
  await cost.locator('button').tap();
  assert.match(await cost.innerText(),/选定 0\.5.*29 分/);
  const gradient=page.locator('#gradient-test');
  await page.locator('#gradient .case-extra summary').tap();
  await page.locator('#stepSize').press('End');
  assert.match(await gradient.innerText(),/误差倍率为 -1\.5/);
  await page.locator('#layerGain').press('ArrowLeft');
  await page.locator('#layerGain').press('ArrowLeft');
  assert.match(await gradient.innerText(),/第一步梯度 -0\.015625/);
  await page.locator('#clearBuffer').press('Space');
  assert.match(await gradient.innerText(),/累加梯度/);
  await gradient.locator('button').tap();
  assert.ok(await page.locator('#clearBuffer').isChecked());
  assert.match(await gradient.innerText(),/误差倍率为 0\.5/);
  await page.locator('#rank .case-extra summary').tap();
  const orders=page.locator('#order-test');
  await orders.locator('select').selectOption('ZXY');
  assert.match(await orders.innerText(),/Z 排第 1，输出中排第 1，首位命中/);
  await orders.locator('select').selectOption('ZYX');
  assert.match(await orders.innerText(),/Z 排第 1，输出中排第 2，首位未中/);
  await orders.locator('button').tap();
  assert.equal(await orders.locator('tbody tr').count(),6);
  assert.match(await orders.innerText(),/共命中 3\/6/);
}

function layout(size) {
  document.documentElement.style.setProperty('--reading',size+'px');
  for (const detail of document.querySelectorAll('main details')) detail.open=true;
  const errors=[];
  if (document.documentElement.scrollWidth>innerWidth+1) errors.push('页面横向溢出');
  for (const el of document.querySelectorAll('main :is(button,select,input,.case-table,.case-bars,.case-error,.case-note)')) {
    if (!el.offsetHeight) continue;
    const box=el.getBoundingClientRect();
    const name=el.id||el.className||el.tagName;
    if (box.left< -1 || box.right>innerWidth+1) errors.push(name+' 超出屏幕');
    if (!el.matches('input') && el.scrollWidth>el.clientWidth+1) errors.push(name+' 溢出');
    if (!el.matches('button,select,input')) continue;
    const mark=el.matches('[type=checkbox],[type=radio]');
    const target=mark?el.labels[0].getBoundingClientRect():box;
    if (Math.min(target.width,target.height)<44) errors.push(name+' 触控区');
    if (!el.matches('button') && !el.labels.length && !el.getAttribute('aria-label')) errors.push(name+' 未标注');
  }
  return errors;
}

async function quizzes(page) {
  assert.equal(await page.locator('form.quiz').count(),Object.keys(answers).length);
  for (const [key,correct] of Object.entries(answers)) {
    const form=page.locator('#case-'+key);
    const feedback=form.locator('.feedback');
    const numeric=form.locator('input[type=text]');
    const isNumber=await numeric.count();
    const submit=async value=>{
      if (isNumber) {
        await numeric.fill(value);
        await numeric.press('Enter');
      } else {
        await form.locator('input[value="'+value+'"]').check();
        await form.locator('button').tap();
      }
    };
    const mistakes=isNumber?JSON.parse(await form.getAttribute('data-mistakes')):
      await form.locator('[data-feedback]').evaluateAll(items=>Object.fromEntries(items.map(i=>[i.value,i.dataset.feedback])));
    assert.ok(Object.keys(mistakes).length>=2);
    for (const [wrong,hint] of Object.entries(mistakes)) {
      await submit(wrong);
      assert.equal(await feedback.getAttribute('data-state'),'incorrect',key);
      assert.ok((await feedback.textContent()).includes(hint),key+' '+wrong);
    }
    await submit(correct);
    assert.equal(await feedback.getAttribute('data-state'),'correct',key);
  }
}

async function main() {
  const browser=await chromium.launch();
  try {
    const page=await browser.newPage({offline:true,viewport:{width:320,height:810},hasTouch:true,reducedMotion:'reduce'});
    page.setDefaultTimeout(5000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if (/^https?:/.test(r.url())) errors.push(r.url());});
    await page.goto(file+'?preview=1#request');
    assert.equal(await page.locator('body').getAttribute('data-chapter'),'0.case-lab');
    assert.equal(await page.locator('[data-desk]').count(),6);
    const links=await page.locator('.case-links a[href*=".html"]').evaluateAll(items=>items.map(a=>a.href));
    assert.ok(links.length>=12 && links.every(u=>new URL(u).searchParams.get('preview')==='1'));
    assert.ok(links.some(u=>new URL(u).searchParams.get('part')==='extended'));
    for (const [key,rows] of Object.entries(cases)) await diagnose(page,key,rows);
    await controls(page);
    await quizzes(page);
    for (const width of [320,390,768,1024,1440]) {
      await page.setViewportSize({width,height:810});
      for (const size of [18,24]) assert.deepEqual(await page.evaluate(layout,size),[],width+' px / '+size+' px');
    }
    await page.locator('#request .case-head button').first().tap();
    assert.ok(await page.locator('#request .case-replay').isHidden());
    assert.equal(await page.locator('#request [aria-pressed=true]').count(),0);
    await page.locator('#request .case-links a').last().tap();
    assert.equal(await page.locator('#requestPenalty').inputValue(),'10');
    assert.equal(await page.locator('#requestPool').inputValue(),'3');
    assert.ok(!(await page.locator('#requestLate').isChecked()));
    assert.deepEqual(await page.locator('.request-path b').allTextContents(),['A → B → C','A → B','A → B']);
    assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage)),[]);
    await page.evaluate(()=>localStorage.setItem('learning-lab-position-v1',JSON.stringify({visit:{code:'D.01',route:'llm'}})));
    await page.goto(file+'#case-buffer');
    await page.locator('#case-buffer-value').fill('0.4375');
    await page.locator('#case-buffer-value').press('Enter');
    const getMistakes=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('learning-lab-review-v1')||'{}'));
    assert.match((await getMistakes())['0.case-lab/case-buffer'].hint,/第二次先清零/);
    await page.locator('#case-buffer-value').fill('0.6875');
    await page.locator('#case-buffer-value').press('Enter');
    await page.reload();
    assert.deepEqual(await getMistakes(),{});
    const [visit,saved]=await page.evaluate(()=>[
      JSON.parse(localStorage.getItem('learning-lab-position-v1')).visit,
      JSON.parse(localStorage.getItem('learning-lab-progress-v1'))['0.case-lab'].exercises
    ]);
    assert.deepEqual(visit,{code:'D.01',route:'llm'});
    assert.deepEqual(saved,{'case-buffer':true});
    assert.deepEqual(errors,[]);
    console.log('Case Lab OK · 21 cases, 12 exercises, preview + local progress, 320–1440 px, offline Chromium');
  } finally {
    await browser.close();
  }
}
main().catch(err=>{console.error(err);process.exitCode=1;});
