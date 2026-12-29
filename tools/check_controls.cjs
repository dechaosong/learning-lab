'use strict';
// Offline sweep of the rendered controls, plus native input and cross-lesson checks.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const root = path.resolve(__dirname,'..');
const home = pathToFileURL(path.join(root,'index.html'));
const widths = [320,360,390,768,820,1024,1101,1280,1440];

function measure() {
  const errors = [], counts = {};
  const elements = document.querySelectorAll('input,button,select,textarea');
  if (document.documentElement.scrollWidth > innerWidth + 1) errors.push('页面横向溢出');
  for (const el of elements) {
    if (!el.offsetHeight || getComputedStyle(el).visibility==='hidden') continue;
    const kind = el.localName==='input' ? el.type : el.localName;
    const key = kind+' '+(el.id || el.name || el.className || el.innerText.slice(0,15));
    counts[kind]=(counts[kind]||0)+1;
    const field = el.localName!=='button';
    const mark = kind==='radio'||kind==='checkbox';
    const box=el.getBoundingClientRect(), style=getComputedStyle(el);
    const label=el.labels?.[0];
    if (field && !label && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby'))
      errors.push(key+' 缺少名称');
    const target=mark && label ? label.getBoundingClientRect() : box;
    if (Math.min(target.height,target.width)<44) errors.push(key+' 点击区域 '+target.width+'×'+target.height);
    if (box.x < -1 || box.right>innerWidth+1) errors.push(key+' 超出屏幕');
    const table=el.closest('.table-scroll')?.getBoundingClientRect();
    if (table && (box.left<table.left-1 || box.right>table.right+1)) errors.push(key+' 在表格外');
    if (mark && (box.width!==21 || box.height!==21)) errors.push(key+' 标记尺寸');
    if (field && !mark && kind!=='range') {
      if (parseFloat(style.fontSize)<16 || box.height<46) errors.push(key+' 字号或高度');
      if (el.id!=='courseSearch' && style.borderRadius!=='12px') errors.push(key+' 圆角 '+style.borderRadius);
      if (kind==='select' && el.scrollWidth>el.clientWidth+1) errors.push(key+' 当前选项横向溢出');
    }
  }
  return {counts,errors};
}

// Submit all distractors rather than assuming one working radio verifies the others.
function checkChoices() {
  const errors=[], forms=document.querySelectorAll('form.choice-exercise');
  let options=0;
  for (const form of forms) {
    const out=form.querySelector('.feedback');
    const radios=[...form.querySelectorAll('input[type=radio]')];
    const correct=radios.filter(x=>x.value===form.dataset.answer);
    const messages=new Set();
    if (!out || correct.length!==1 || radios.length<2) { errors.push(form.id+' 题目结构'); continue; }
    for (const el of radios.filter(x=>x!==correct[0])) {
      options++;
      const detail=el.dataset.feedback?.trim();
      if (!detail || messages.has(detail)) errors.push(form.id+' 缺少独立错因 '+el.value);
      messages.add(detail);
      el.click();
      form.requestSubmit();
      if (out.dataset.state!=='incorrect' || out.textContent.trim()!==detail || el.getAttribute('aria-invalid')!=='true' ||
          !el.getAttribute('aria-describedby')?.split(/\s+/).includes(out.id)) errors.push(form.id+' 错误反馈 '+el.value);
      correct[0].click();
      if (out.textContent || el.hasAttribute('aria-invalid')) errors.push(form.id+' 编辑后未清除');
    }
    form.requestSubmit();
    if (out.dataset.state!=='correct' || correct[0].hasAttribute('aria-invalid')) errors.push(form.id+' 判分');
  }
  return {forms:forms.length, options, errors};
}

async function exercise(page) {
  await page.setViewportSize({width:320,height:810});
  const go=file=>page.goto(new URL(file,home).href);
  const get=s=>page.locator(s);
  await go('?preview=1#comparisons');
  await get('#comparisonLibrary a[href$="#request-walk"]').tap();
  await get('#requestPool').selectOption('3');
  const tab=async n=>{
    await get('.request-next a').filter({hasText:n}).tap();
    await get('#requestPenalty').waitFor();
    assert.equal(await page.locator('body').getAttribute('data-chapter'),n);
    assert.equal(new URL(page.url()).searchParams.get('preview'),'1');
    assert.equal(await get('#requestPool').inputValue(),'3');
  };
  const chain=()=>get('.request-path b').allTextContents();
  await tab('C.10');
  await get('#requestPenalty').focus();
  for (let i=0;i<2;i++) await page.keyboard.press('ArrowRight');
  assert.deepEqual(await chain(),['A → B → C','A → B','A → B']);
  await page.keyboard.press('ArrowRight');
  assert.deepEqual(await chain(),['A → B → C','A → C','A → C']);
  await tab('C.15');
  assert.equal(await get('#requestPenalty').inputValue(),'15');
  assert.match(await get('.request-detail').innerText(),/3\/4 = 75%/);
  await get('.request-timeout').tap({position:{x:70,y:22}});
  assert(await get('#requestLate').isChecked(),'点标签文字也应切换');
  assert.deepEqual(await chain(),['A → B → C','A → C','A → B']);
  assert.match(await get('.request-detail').innerText(),/2\/4 = 50%.*\n.*66.7%/s);
  await tab('C.07');
  assert(await get('#requestLate').isChecked());
  await get('.request-head button').tap();
  assert.equal(await get('#requestPool').inputValue(),'2');
  assert.equal(await get('#requestPenalty').inputValue(),'0');
  assert(!(await get('#requestLate').isChecked()));
  const quiz=get('#transfer-r08-1'), answer=quiz.locator('input');
  await answer.fill('0.5');
  await answer.press('Enter');
  assert.equal(await answer.getAttribute('aria-invalid'),'true');
  assert.match(await quiz.locator('.feedback').innerText(),/百分数/);
  await answer.fill('50');
  assert.equal(await answer.getAttribute('aria-invalid'),null);
  await answer.press('Enter');
  assert.equal(await quiz.locator('.feedback').getAttribute('data-state'),'correct');
  await go('tiny-language-model-project.html?preview=1#p02-q2');
  const form=get('#p02-q2');
  await form.locator('label').first().tap({position:{x:68,y:22}});
  const first=form.locator('input').first();
  assert(await first.isChecked());
  await first.press('ArrowDown');
  assert(await form.locator('input').nth(1).isChecked());
  assert(await form.locator('input').nth(1).evaluate(el=>getComputedStyle(el.labels[0]).outlineStyle!=='none'));
  await go('collaborative-filtering.html?preview=1');
  const cell=get('#cfMatrix input').first();
  const original=await cell.isChecked();
  await cell.press('Space');
  assert.equal(await cell.isChecked(),!original);
  assert.equal(await cell.evaluate(el=>el.nextElementSibling.textContent),original?'0':'1');
  // Older chapters styled every input like a text box, including unchecked boxes.
  for (const [file,selector] of [['multivariable-regression','#mvConstant'],['error-analysis','#eaRepair']]) {
    await go(file+'.html?preview=1');
    const mark=get(selector);
    await mark.uncheck();
    const border=el=>getComputedStyle(el).borderTopColor;
    assert.equal(await mark.evaluate(border),await get('select').first().evaluate(border),file+' 复选框边界');
    await mark.check();
    assert.equal(await mark.evaluate(border),await mark.evaluate(el=>getComputedStyle(el).accentColor),file+' 选中颜色');
  }
  await go('recommendation-evaluation.html?preview=1');
  await get('#ceGaucModel').selectOption('bias_inverted');
  const long=await get('#ceGaucModel').evaluate(el=>[el.clientWidth,el.scrollWidth,el.offsetHeight]);
  assert(long[0]>=long[1]-1 && long[2]>46,'长选项应换行');
  assert.equal(await page.evaluate(()=>localStorage.length),0);
}

(async()=>{
  const browser=await chromium.launch();
  const files=fs.readdirSync(root).filter(f=>f.endsWith('.html')).sort();
  const errors=[], counts={};
  let choices=0, distractors=0;
  try {
    const page=await browser.newPage({offline:true,hasTouch:true,reducedMotion:'reduce'});
    page.setDefaultTimeout(8000);
    page.on('pageerror',e=>errors.push(page.url()+' '+e.message));
    page.on('request',r=>{if (/^https?:/.test(r.url())) errors.push(r.url());});
    await exercise(page);
    for (const file of files) {
      await page.goto(new URL(file+'?preview=1',home).href);
      await page.locator('details').evaluateAll(nodes=>nodes.forEach(d=>d.open=true));
      for(const width of widths) {
        await page.setViewportSize({width,height:820});
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
        const result=await page.evaluate(measure);
        errors.push(...result.errors.map(m=>file+' @'+width+' '+m));
        if (width===390) for(const [type,n] of Object.entries(result.counts)) counts[type]=(counts[type]||0)+n;
      }
      const result=await page.evaluate(checkChoices);
      errors.push(...result.errors.map(e=>file+' '+e));
      choices+=result.forms;
      distractors+=result.options;
    }
    console.log(JSON.stringify({browser:browser.version(),pages:files.length,widths,countsAt390:counts,choices,distractors,errors},null,2));
    assert(choices>=428 && distractors>=615);
    assert.equal(errors.length,0);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
