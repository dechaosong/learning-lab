'use strict';
// Unpacked file URLs, ephemeral learner profiles and synthetic records.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const fs=require('node:fs');
const root=path.resolve(__dirname,'..'), base=pathToFileURL(path.join(root,'index.html'));
const R=require('../assets/learning-records.js');
const {topics}=require('../assets/review-practice.js');
const catalog=require('../chapter-status.json');

(async()=>{
  const browser=await chromium.launch();
  const errors=[];
  async function student(){
    const page=await browser.newPage({offline:true,hasTouch:true,reducedMotion:'reduce',viewport:{width:390,height:850}});
    page.on('pageerror',e=>errors.push(page.url()+': '+e.message));
    page.on('request',r=>{if(/^https?:/.test(r.url())) errors.push(r.url());});
    page.setDefaultTimeout(5000);
    return page;
  }
  try {
    const p=await student(), get=s=>p.locator(s);
    const go=file=>p.goto(new URL(file,base).href);
    const read=key=>p.evaluate(k=>localStorage.getItem(k),key);
    const seed=(page,values)=>page.evaluate(v=>{for(const [k,item] of Object.entries(v)) localStorage.setItem(k,item);},values);
    const press=s=>get(s).tap();
    const gap=async value=>{await get('#evalGapAnswer').fill(value); await press('#eval-gap button[type=submit]');};
    const all=page=>page.evaluate(()=>({...localStorage}));
    const fits=async selector=>{
      const problems=await p.evaluate(q=>{
        const bad=[];
        if(document.documentElement.scrollWidth>innerWidth+1) bad.push('body');
        for(const el of document.querySelectorAll(q)) if(el.offsetHeight && el.scrollWidth>el.clientWidth+2) bad.push(el.id||el.tagName);
        return bad;
      },selector);
      assert.deepEqual(problems,[],p.url());
    };
    await go('index.html?preview=1');
    for(const [query,href] of [['个人电台','build-recommender.html'],['从零制作一个 AI Agent','build-agent.html'],
      ['小语言模型','model-workshop.html'],['模型史','llm-history.html'],['DeepSeek R1','llm-history.html?preview=1#model-r1'],
      ['错题','study-center.html'],['位置偏差','case-lab.html?preview=1#rank'],['调显存','trace-lab.html?preview=1#service']]) {
      await get('#courseSearch').fill(query);
      const items=()=>p.locator('#buildMatches a,#historyMatches a,#labMatches a').evaluateAll(a=>a.map(x=>x.href));
      const found=await items();
      assert(found.some(a=>a.includes(href)),query);
      assert(found.every(a=>new URL(a).searchParams.get('preview')==='1'));
      await p.keyboard.press('Meta+k');
      await get('.study-finder input').fill(query);
      const quick=await get('.study-finder a').evaluateAll(a=>a.map(x=>x.href));
      assert(found.every(h=>quick.includes(h)),query);
      await p.keyboard.press('Escape');
    }
    await go('two-tower-retrieval.html?route=ml-rec&preview=1#request-walk');
    await get('#requestPool').selectOption('3');
    await get('.request-next a').filter({hasText:'C.10'}).tap();
    await get('#requestPenalty').waitFor();
    assert.equal(new URL(p.url()).searchParams.get('route'),'ml-rec');
    for(const n of [0,5,10]) {
      assert((await get('.request-note').textContent()).includes('从 '+n+' 改成 15'));
      await get('#requestPenalty').press('ArrowRight');
    }
    assert.match(await get('.request-note').innerText(),/第二位并展示/);
    await go('vectors-geometry.html?preview=1#vgAttention');
    if(!await get('#vgAttention').evaluate(d=>d.open)) await press('#vgAttention summary');
    await press('#vgShort');
    const weight=await get('#vgWeight').innerText(), contrast=await get('#vgContrast').innerText();
    await press('#vgLong');
    assert.notEqual(await get('#vgWeight').innerText(),weight);
    assert.equal(await get('#vgContrast').innerText(),contrast);
    await press('#vgReverse');
    assert.match(await get('#vgWeight').innerText(),/33\.02%/);
    await press('#vgZero');
    assert.match(await get('#vgContrast').innerText(),/零向量/);
    await go('llm-evaluation.html?route=llm&part=basic&preview=1#basicPracticeBox');
    await gap('20');
    await go('study-center.html?preview=1');
    assert(await get('#exportData').isDisabled() && await get('#loadData').isDisabled());
    assert.deepEqual(await all(p),{});
    for (const [code,key,answers] of [['A.01','lr-q',[0,2,0,1]],['B.02','bp-q',[0,1,2]]]){
      await go(catalog[code].href);
      await fits('main,.reader-tools,.course-quicklinks');
      for(const [i,right] of answers.entries()){
        const id=key+i;
        await press('#'+id+' [data-option="'+((right+1)%3)+'"]');
        assert.ok(JSON.parse(await read(R.review))[code+'/'+id].hint);
        await press('#'+id+' [data-option="'+right+'"]');
        assert.equal(await read(R.review),null);
        assert.ok(JSON.parse(await read(R.progress))[code].exercises[id]);
      }
      await press('.exercise-trigger');
      assert.equal(await get('.exercise-list button').count(),answers.length);
      assert((await get('.exercise-panel>p').innerText()).includes(answers.length+' / '+answers.length));
      await p.keyboard.press('Escape');
    }
    await go('llm-evaluation.html?route=llm&part=basic#basicPracticeBox');
    assert.equal(await get('#basicPracticeBox form').count(),3);
    assert.match(await get('.exercise-trigger').innerText(),/3/);
    await gap('');
    assert.equal(await read(R.review),null);
    await gap('20');
    assert.match(await get('#eval-gap .feedback').innerText(),/相对提升/);
    await p.reload();
    await press('.exercise-trigger');
    assert.equal(await get('.exercise-list button').count(),3);
    assert.match(await get('.exercise-list button').first().innerText(),/再试一次/);
    await get('.exercise-panel .reader-center').last().tap();
    await get('#openCount').waitFor();
    assert.match(await get('#openCount').innerText(),/^1 /);
    assert.match(await get('.retry-card details').textContent(),/相对提升/);
    const visit=await read(R.position);
    assert.match(visit,/H\.06/);
    await press('.retry-card button');
    await get('#answer').fill('0.1');
    await press('#drill button');
    assert.match(await get('#drillFeedback').innerText(),/百分点/);
    await get('#answer').fill('10');
    await press('#drill button');
    assert.equal(await get('#drillFeedback').getAttribute('data-state'),'correct');
    await press('#solution summary');
    assert.equal(await get('#solution li').count(),3);
    await press('#another');
    assert.equal(await get('#answer').inputValue(),'');
    assert(await get('#solution ol').isHidden());
    assert.match(await get('#openCount').innerText(),/^1 /);
    await press('.retry-card a.primary');
    await gap('12.5');
    assert.equal(await read(R.review),null);
    for(const [id,value] of [['eval-leak','dev'],['eval-group','limited']]) {
      await get('#'+id+' input[value='+value+']').check();
      await press('#'+id+' button[type=submit]');
    }
    await press('.exercise-trigger');
    assert.match(await get('.exercise-panel>p').innerText(),/评估基础.*3 \/ 3/);
    assert.match(await get('#lessonProgress').textContent(),/本阶段已通过 3 \/ 3/);
    await p.keyboard.press('Escape');
    await gap('0.125');
    assert.match(await get('#eval-gap .feedback').innerText(),/换成百分点/);
    assert(JSON.parse(await read(R.progress))['H.06'].exercises['eval-gap']);
    assert.equal(await read(R.position),visit);
    await p.reload();
    await press('.exercise-trigger');
    assert.match(await get('.exercise-list button').first().innerText(),/再试一次/);
    await get('.exercise-panel .reader-center').first().tap();
    await get('#evalAdvancedDrawer').waitFor({state:'detached'});
    await press('.exercise-trigger');
    assert.match(await get('.exercise-panel>p').innerText(),/评估扩展.*0 \/ 3/);
    assert.equal(await get('.exercise-list button').count(),3);
    await p.keyboard.press('Escape');
    await press('.type-trigger');
    await press('.focus-option button');
    assert(await get('.lesson-nav').isHidden());
    await press('.focus-strip button[aria-label="本章练习"]');
    await p.keyboard.press('Escape');
    assert(await get('.focus-strip').isVisible());
    await p.keyboard.press('Escape');
    assert(await get('.lesson-nav').isVisible());
    await go('llm-evaluation.html?part=basic&review=1#eval-gap');
    await gap('12.5');
    await press('#eval-gap .reader-center');
    await get('#openCount').waitFor();
    assert.match(await get('#openCount').innerText(),/^0 /);
    assert.equal(await read(R.position),visit);
    assert.match(await get('#resumeLesson').getAttribute('href'),/part=basic#basics/);
    const draft=R.projects.find(p=>p.id==='model').prefix;
    await seed(p,{[draft+'code0']:'globalThis.draftExecuted=true',[draft+'last']:'p10',
      [R.saved]:'["llm"]',[R.history]:'r1',[R.size]:'24',other:'never include'});
    await p.reload();
    assert.match(await get('#workshops a[href^="model-workshop.html"]').getAttribute('href'),/model-workshop\.html#p10/);
    assert.match(await get('#supplements').textContent(),/DeepSeek/);
    assert.equal(await get('#terms a').count(),1);
    const download=async()=>{
      const [file]=await Promise.all([p.waitForEvent('download'),press('#exportData')]);
      return fs.readFileSync(await file.path());
    };
    const ordinary=JSON.parse(await download());
    assert(!('other' in ordinary.records || draft+'code0' in ordinary.records));
    await get('#withCode').check();
    const complete=await download();
    assert.equal(JSON.parse(complete).records[draft+'code0'],'globalThis.draftExecuted=true');
    const other=await student();
    await other.goto(new URL('study-center.html#backup',base).href);
    const load=async buffer=>other.locator('#backupFile').setInputFiles({name:'my.json',mimeType:'application/json',buffer});
    await load(Buffer.from('{"format":"foreign","records":{}}'));
    await other.locator('#backupStatus').filter({hasText:'格式'}).waitFor();
    assert.deepEqual(await all(other),{});
    await load(complete);
    await other.locator('#confirmation').waitFor();
    assert.match(await other.locator('#previewStats').innerText(),/跳过小语言模型/);
    await other.locator('#cancel').tap();
    assert.deepEqual(await all(other),{});
    await other.locator('#withCode').check();
    await load(complete);
    await other.locator('#confirmation').waitFor();
    assert.deepEqual(await all(other),{});
    await other.locator('#applyBackup').tap();
    assert.deepEqual(await all(other),JSON.parse(complete).records);
    assert.equal(await other.evaluate(()=>globalThis.draftExecuted),undefined);
    await other.locator('#workshops a[href^="model-workshop.html"]').tap();
    await other.locator('#p10').waitFor();
    assert.equal(await other.evaluate(()=>globalThis.draftExecuted),undefined);
    await other.goto(new URL('study-center.html#backup',base).href);
    await seed(other,{[draft+'code0']:'// my own work'});
    await other.locator('#withCode').check();
    await load(complete);
    await other.locator('#confirmation').waitFor();
    assert.match(await other.locator('#previewStats').innerText(),/跳过小语言模型/);
    assert.equal((await all(other))[draft+'code0'],'// my own work');
    await other.close();

    await press('#routeSummary');
    await press('#savedTitle');
    assert.equal(await get('#routes progress').count(),5);
    for(const width of [320,360,390,768,820,1024,1101,1280,1440]){
      await p.setViewportSize({width,height:810});
      await fits('main,section,.work,select,.record-line,button');
    }
    for(const [i,t] of topics.entries()) {
      await get('#topic').selectOption(String(i));
      for(let j=0;j<5;j++) {
        const question=t.make(j);
        assert.equal(await get('#question').textContent(),question.text);
        await get('#answer').fill(String(question.errors[0][0]));
        await get('#answer').press('Enter');
        assert.equal(await get('#drillFeedback').innerText(),question.errors[0][1]);
        await get('#answer').fill(question.answer.toFixed(4));
        await get('#answer').press('Enter');
        assert.equal(await get('#drillFeedback').getAttribute('data-state'),'correct');
        await get('#another').press('Enter');
      }
    }
    const before=await all(p);
    let forms=0,known=0;
    for(const {href} of Object.values(catalog)){
      if(!fs.readFileSync(path.join(root,href),'utf8').includes('data-mistakes=')) continue;
      await go(href+'?preview=1');
      const counts=await p.evaluate(()=>{
        let n=0,m=0;
        for(const form of document.querySelectorAll('form.numeric-exercise[data-mistakes]')){
          const input=form.querySelector('input'),out=form.querySelector('.feedback');
          for(const [x,hint] of Object.entries(JSON.parse(form.dataset.mistakes))){
            input.value=x;
            form.requestSubmit();
            // Some chapters append a second worked hint after the shared diagnosis.
            if(out.dataset.state!=='incorrect'||!out.textContent.startsWith(hint)) throw Error(form.id+' '+x);
            m++;
          }
          input.value=form.dataset.answer;
          form.requestSubmit();
          if(out.dataset.state!=='correct') throw Error(form.id);
          n++;
        }
        return [n,m];
      });
      forms+=counts[0]; known+=counts[1];
    }
    assert.equal(forms,181);
    assert.deepEqual(await all(p),before);
    assert.deepEqual(errors,[]);
    console.log('Chromium',browser.version(),'offline · search, focus, H.06, retries, transfer, project conflicts, 9 widths, 75 variants,',forms,'forms,',known,'diagnostics');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
