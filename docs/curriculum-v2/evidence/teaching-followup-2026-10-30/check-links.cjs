// Run from the repository root. Only local pages and a fresh browser context.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=process.cwd(),out=path.join(root,'lab-runs/teaching-followup-20261030');
const base='http://127.0.0.1:8794/';
const report={schema:'teaching-links-browser-v1',routes:[],screenshots:[],errors:[],sourceSha256:{}};
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex');
for(const p of ['pca.html','low-rank-svd.html','generative-recommendation.html','recurrent-networks.html','learning-guide.html','training-diagnostics.html','assets/curriculum.js','assets/learning-guide.js'])report.sourceSha256[p]=hash(p);
(async()=>{
 const browser=await chromium.launch({headless:true});report.browser=browser.version();
 const context=await browser.newContext({viewport:{width:1280,height:1000}});
 await context.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 const page=await context.newPage();page.on('pageerror',e=>report.errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
 page.on('response',r=>{if(r.status()>=400)report.errors.push(`${r.status()} ${r.url()}`);});
 const go=async p=>{await page.goto(base+p);await page.evaluate(()=>document.fonts.ready);};
 const click=async(selector,file,anchor)=>{await page.locator(selector).first().click();await page.waitForURL(u=>u.pathname.endsWith('/'+file)&&u.hash==='#'+anchor);assert(await page.locator('#'+anchor).isVisible());report.routes.push({selector,target:file+'#'+anchor});};
 try{
  await go('pca.html?preview=1');
  await click('#pca-practice-route a[href^="low-rank-svd"]','low-rank-svd.html','ms-m10-rectangular');
  await click('#svd-pca-route a[href="pca.html#mg-a12-svd"]','pca.html','mg-a12-svd');
  await click('#mg-prerequisites a[href="#lab"]','pca.html','lab');
  await go('generative-recommendation.html?preview=1');
  await click('a[href="recurrent-networks.html#gates"]','recurrent-networks.html','gates');
  await go('generative-recommendation.html?preview=1');
  await click('a[href="recurrent-networks.html#lab"]','recurrent-networks.html','lab');
  await go('learning-guide.html?preview=1');
  await page.selectOption('#guideGoal','foundation');await page.selectOption('#guideDepth','implementation');await page.click('#guideRecommend');
  const last=page.locator('#guidePlan > ol a').last();assert.equal(await last.getAttribute('href'),'training-diagnostics.html?preview=1');
  await last.click();await page.waitForURL(u=>u.pathname.endsWith('/training-diagnostics.html'));
  assert.equal(new URL(page.url()).searchParams.get('preview'),'1');
  await page.selectOption('#tdFault','accumulate');await page.click('#tdStep');await page.selectOption('#tdGuess','none');await page.click('#tdCheck');assert.match(await page.locator('#tdFeedback').innerText(),/一致/);
  await page.click('#tdStep');await page.selectOption('#tdGuess','gradient');await page.click('#tdCheck');assert.match(await page.locator('#tdFeedback').innerText(),/一致/);
  report.routes.push({source:'guide foundation implementation, all self-tests unanswered',target:'training-diagnostics.html?preview=1',exercise:'first step normal; second step gradient residue'});
  await click('#diagnostics-entry a','learning-guide.html','foundation-completion');
  for(const width of [390,1280]){
   await page.setViewportSize({width,height:1000});
   for(const [file,selector,label] of [['pca.html','#mg-prerequisites','pca-prerequisites'],['generative-recommendation.html','#gr-state-shapes','gru-shapes'],['learning-guide.html','#foundation-completion','foundation-diagnostics']]){
    await go(file+'?preview=1');await page.locator(selector).scrollIntoViewIfNeeded();
    await page.screenshot({path:path.join(out,`${label}-${width}.png`)});report.screenshots.push(`${label}-${width}.png`);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   }
  }
  assert.equal(await page.evaluate(()=>localStorage.getItem('learning-lab-progress-v1')),null);
 }catch(e){report.errors.push(e.stack);}finally{await browser.close();fs.writeFileSync(path.join(out,'links-browser.json'),JSON.stringify(report,null,2)+'\n');}
 console.log(JSON.stringify({routes:report.routes.length,screenshots:report.screenshots.length,errors:report.errors}));
 if(report.errors.length)process.exitCode=1;
})();
