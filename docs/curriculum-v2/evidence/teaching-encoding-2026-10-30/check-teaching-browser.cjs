'use strict';
// Run from the repository root against its loopback preview server.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=process.cwd(),out=path.join(root,'lab-runs/teaching-encoding-20261030');
const base='http://127.0.0.1:8795/';
const report={schema:'teaching-encoding-browser-detail-v1',routes:[],screenshots:[],keyboard:[],errors:[],sourceSha256:{}};
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex');
const files=['semantic-id-quantization.html','sequence-recommendation.html','pretraining.html','backpropagation.html','long-context.html','llm-evaluation.html','reliability.html'];
for(const p of files)report.sourceSha256[p]=hash(p);
(async()=>{
 const browser=await chromium.launch({headless:true});report.browser=browser.version();
 const context=await browser.newContext({viewport:{width:1280,height:1000}});
 await context.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 const page=await context.newPage();
 page.on('pageerror',e=>report.errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
 page.on('response',r=>{
  if(r.status()>=400)report.errors.push(`${r.status()} ${r.url()}`);
  const url=new URL(r.url());
  if(url.origin===new URL(base).origin){const name=decodeURIComponent(url.pathname).replace(/^\//,'');
   if(name&&fs.existsSync(path.join(root,name))&&fs.statSync(path.join(root,name)).isFile())report.sourceSha256[name]=hash(name);
  }
 });
 const go=async file=>{await page.goto(base+file+'?preview=1');await page.evaluate(async()=>{document.documentElement.style.scrollBehavior='auto';await document.fonts.ready;});};
 const click=async(selector,file,anchor)=>{
  const link=page.locator(selector).first();
  const details=page.locator('details').filter({has:link});
  if(await details.count()&&(await details.first().getAttribute('open'))===null)await details.first().locator('summary').first().click();
  await link.click();
  await page.waitForURL(u=>u.pathname.endsWith('/'+file)&&u.hash==='#'+anchor);
  assert(await page.locator('#'+anchor).isVisible());report.routes.push({selector,target:file+'#'+anchor});
 };
 try{
  await go('semantic-id-quantization.html');
  await click('header a[href="#gr-cpu-practice"]','semantic-id-quantization.html','gr-cpu-practice');
  await go('sequence-recommendation.html');
  await click('header a[href="#rm-cpu-practice"]','sequence-recommendation.html','rm-cpu-practice');
  for(const anchor of ['training','checkpoint']){
   await go('pretraining.html');await click(`a[href="pytorch-decoder-lab.html#${anchor}"]`,'pytorch-decoder-lab.html',anchor);
  }
  for(const anchor of ['idea','chain','practice','fd-b02-vjp','fd-B02-practice']){
   await go('backpropagation.html');await click(`#fd-prerequisites a[href="#${anchor}"]`,'backpropagation.html',anchor);
  }
  await go('backpropagation.html');
  await page.fill('#branchAnswerA','3');await page.fill('#branchAnswerB','8');
  await page.locator('#branchForm button[type="submit"], #branchForm button:not([type])').first().click();
  assert.match(await page.locator('#branchScore').innerText(),/2 \/ 2/);
  report.legacyBranchExercise='B.02 independent branch derivatives 3 and 8 accepted';
  for(const width of [390,1280]){
   await page.setViewportSize({width,height:1000});
   for(const [file,selector,label]of [
    ['semantic-id-quantization.html','header .small.muted','f06-scope'],
    ['sequence-recommendation.html','header .small.muted','c09-scope'],
    ['pretraining.html','#framework-bridge','e02-bridge'],
    ['backpropagation.html','#fd-prerequisites','b02-prerequisites'],
    ['long-context.html','#enc3-foundation','h05-encoding'],
    ['reliability.html','#enc3Lab','h07-comparison']]){
    await go(file);
    if(file==='reliability.html')await page.selectOption('#enc3Split','test');
    const target=page.locator(selector).first();assert(await target.isVisible());
    await target.evaluate(e=>window.scrollTo({top:window.scrollY+e.getBoundingClientRect().top-80,behavior:'instant'}));
    await page.waitForFunction(sel=>Math.abs(document.querySelector(sel).getBoundingClientRect().top-80)<3,selector);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const name=`${label}-${width}.png`;await page.screenshot({path:path.join(out,name)});
    report.screenshots.push({file,selector,width,path:name,targetTop:await target.evaluate(e=>e.getBoundingClientRect().top)});
   }
   await go('reliability.html');
   for(const id of ['enc3Comparison','enc3Candidates','enc3Tokens','enc3Record','enc3Prompt']){
    const target=page.locator('#'+id);
    await target.evaluate(e=>{for(let p=e.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;});
    await target.scrollIntoViewIfNeeded();
    const state=await target.evaluate(e=>({client:e.clientWidth,extent:e.scrollWidth,tabindex:e.getAttribute('tabindex'),label:e.getAttribute('aria-label')}));
    if(state.extent>state.client+2){
     await target.focus();assert(await target.evaluate(e=>document.activeElement===e));
     const before=await target.evaluate(e=>e.scrollLeft);await page.keyboard.press('ArrowRight');
     await page.waitForFunction(({id,before})=>document.getElementById(id).scrollLeft>before,{id,before});
     report.keyboard.push({width,id,...state,before,after:await target.evaluate(e=>e.scrollLeft)});
    }
   }
  }
  assert.equal(await page.evaluate(()=>localStorage.getItem('learning-lab-progress-v1')),null);
 }catch(e){report.errors.push(e.stack);}finally{
  await browser.close();fs.writeFileSync(path.join(out,'manual-browser.json'),JSON.stringify(report,null,2)+'\n');
 }
 console.log(JSON.stringify({routes:report.routes.length,screenshots:report.screenshots.length,keyboard:report.keyboard.length,errors:report.errors}));
 if(report.errors.length)process.exitCode=1;
})();
