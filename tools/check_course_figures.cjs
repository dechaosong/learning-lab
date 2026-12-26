'use strict';
// Check the diagrams as rendered assets; this does not establish teaching effectiveness.
// Existing course browser checks cover the lesson controls and quizzes separately.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const base = new URL(option('--base', 'http://127.0.0.1:8797/'));
assert.equal(base.hostname, '127.0.0.1');
const output = path.resolve(root, option('--output', 'lab-runs/course-figures-20261031/visual'));
assert(output.startsWith(path.join(root, 'lab-runs') + path.sep));
fs.mkdirSync(output, {recursive:true});
const prefix = option('--prefix', '').split(',').filter(Boolean);
const ids = option('--ids', '').split(',').filter(Boolean);
const all = Object.entries(JSON.parse(fs.readFileSync(path.join(root, 'chapter-status.json'))));
const pages = all.map(([id, row]) => ({id, file:row.href, text:fs.readFileSync(path.join(root, row.href), 'utf8')}))
  .filter(row => /<figure\b[^>]*class="(?:course-figure|visual-pair)(?:\s|")/.test(row.text) && (!prefix.length || prefix.some(p => row.id.startsWith(p))) && (!ids.length || ids.includes(row.id)));
const assets = [...new Set(pages.flatMap(row => [...row.text.matchAll(/<img[^>]+src="(assets\/[^"?#]+\.svg)"/g)].map(m=>m[1])))];
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex');
(async()=>{
 const browser = await chromium.launch({headless:true});
 const context = await browser.newContext({viewport:{width:1280,height:960}});
 await context.route('**/*',route=>/^(file|data|blob):/.test(route.request().url()) || route.request().url().startsWith(base.href) ? route.continue() : route.abort());
 const page = await context.newPage();
 const report={pages:[],assets:[],screenshots:[],errors:[],cssSha256:hash('assets/course-figures.css')};
 async function openLesson(url) {
   await page.goto(url);
   // Exercise hints can contain lazy-loaded images. Reveal their containers before decoding.
   await page.locator('details:has(.course-figure, .visual-pair)').evaluateAll(panels => {
     for (const panel of panels) panel.open = true;
   });
   await page.evaluate(() => document.fonts.ready);
 }
 page.on('pageerror',e=>report.errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400) report.errors.push(r.url()+': '+r.status());});
 try {
  for(const asset of assets){
   await page.goto(new URL(asset,base).href);await page.evaluate(()=>document.fonts.ready);
   const details=await page.evaluate(()=>{
    const svg=document.documentElement,b=svg.viewBox.baseVal;
    const texts=[...svg.querySelectorAll('text')].map(e=>{const q=e.getBBox();return {text:e.textContent,x:q.x,y:q.y,width:q.width,height:q.height};});
    return {title:svg.querySelector('title')?.textContent,description:svg.querySelector('desc')?.textContent,
     width:b.width,height:b.height,texts:texts.length,outside:texts.filter(t=>t.x<-.5||t.y<-.5||t.x+t.width>b.width+.5||t.y+t.height>b.height+.5)};
   });
   assert(details.title && details.description,asset+': missing accessible title/description');
   assert.deepEqual(details.outside,[],asset+': text outside viewBox');
   report.assets.push({file:asset,sha256:hash(asset),...details});
  }
  for(const row of pages){
   const checks=[];
   for(const width of [390,1280]){
    await page.setViewportSize({width,height:960});await openLesson(new URL(row.file+'?preview=1',base).href);
    const figs=page.locator('.course-figure');
    const pairs=page.locator('.visual-pair');
    assert(await figs.count() + await pairs.count() > 0, row.file);
    for (const pair of await pairs.all()) {
      await pair.scrollIntoViewIfNeeded();
      const pictures = pair.locator('img');
      assert.equal(await pictures.count(), 2, row.file);
      await pictures.evaluateAll(images => Promise.all(images.map(img => img.decode())));
      const result = await pair.evaluate(fig => ({
        id:fig.id, caption:fig.querySelector('figcaption')?.innerText,
        bodyWidth:document.documentElement.scrollWidth,
        images:Array.from(fig.querySelectorAll('img'), img => {
          const {x,y,width,height} = img.getBoundingClientRect();
          return {x,y,width,height,alt:img.alt,src:img.getAttribute('src'),
            link:img.closest('a')?.getAttribute('href'),loaded:img.complete && img.naturalWidth > 0};
        })
      }));
      assert(result.id && result.caption && result.bodyWidth <= width+1, row.file);
      const [a,b] = result.images;
      for (const img of result.images) {
        assert(img.loaded && img.alt && img.width > 0 && img.height > 0, result.id);
        assert.equal(img.link, img.src, result.id);
      }
      assert.notEqual(a.src, b.src, result.id);
      assert(Math.abs(a.width-b.width) <= 1, result.id + ': inconsistent scales');
      if (width === 390) assert(Math.abs(a.x-b.x) <= 1 && a.y+a.height <= b.y, result.id + ': expected stacked images');
      else assert(Math.abs(a.y-b.y) <= 1 && a.x+a.width <= b.x, result.id + ': expected side by side');
      checks.push({width,...result});
    }
    for(let i=0;i<await figs.count();i++){
     const fig=figs.nth(i);await fig.scrollIntoViewIfNeeded();const img=fig.locator('img');await img.evaluate(e=>e.decode());
     const result=await fig.evaluate(e=>{const image=e.querySelector('img'),scroller=e.querySelector('.course-figure-scroll'),a=e.querySelector('.course-figure-open');return {id:e.id || image.getAttribute("src"),alt:image.alt,width:image.naturalWidth,loaded:image.complete&&image.naturalWidth>0,tabindex:scroller?.tabIndex,link:a?.getAttribute('href'),src:image.getAttribute('src'),caption:e.querySelector('figcaption')?.textContent,bodyWidth:document.documentElement.scrollWidth,viewport:innerWidth};});
     assert(result.loaded&&result.alt&&result.caption,result.id+': incomplete image');assert.equal(result.tabindex,0);assert.equal(result.link,result.src);assert(result.bodyWidth<=width+1,row.file+': page overflow');
     if(width===390){
       const scroll=fig.locator('.course-figure-scroll');
       await scroll.focus();
       const start=await scroll.evaluate(e=>e.scrollLeft);
       await page.keyboard.press('ArrowRight');
       await page.waitForFunction(({region, start}) => region.scrollLeft > start,
         {region: await scroll.elementHandle(), start}, {timeout:3000});
       await scroll.evaluate(e=>e.scrollLeft=0);
     }
     checks.push({width,...result});
     if(width===390 && i===0){const name=row.id.replace('.','-')+'-mobile.png';await fig.screenshot({path:path.join(output,name)});report.screenshots.push(name);}
    }
   }
   await openLesson(pathToFileURL(path.join(root,row.file)).href+'?preview=1');
   const localImages=page.locator('.course-figure img, .visual-pair img');for(let i=0;i<await localImages.count();i++){await localImages.nth(i).scrollIntoViewIfNeeded();await localImages.nth(i).evaluate(e=>e.decode());}
   report.pages.push({id:row.id,file:row.file,sha256:hash(row.file),localFileImages:await localImages.count(),checks});
  }
  // A local gallery renders original SVGs at 940 CSS px for visual inspection.
  for(let offset=0;offset<assets.length;offset+=6){
   await page.setViewportSize({width:2000,height:1900});
   const subset=assets.slice(offset,offset+6);const html='<!doctype html><meta charset="utf-8"><style>body{font:18px system-ui;background:#edf2f6;margin:20px}main{display:grid;grid-template-columns:1fr 1fr;gap:18px}figure{background:white;margin:0;padding:14px;border:1px solid #b8cad7}img{display:block;width:100%}figcaption{margin:8px;color:#244258}</style><main>'+subset.map(a=>'<figure><figcaption>'+a+'</figcaption><img src="'+new URL(a,base).href+'"></figure>').join('')+'</main>';
   await page.setContent(html);await page.locator('img').evaluateAll(es=>Promise.all(es.map(e=>e.decode())));await page.evaluate(()=>document.fonts.ready);
   const name='gallery-'+String(offset/6+1).padStart(2,'0')+'.png';await page.screenshot({path:path.join(output,name),fullPage:true});report.screenshots.push(name);
  }
  assert.deepEqual(report.errors,[]);
  fs.writeFileSync(path.join(output,'report.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({pages:report.pages.length,assets:report.assets.length,screenshots:report.screenshots.length,errors:report.errors.length,report:path.join(output,'report.json')}));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
