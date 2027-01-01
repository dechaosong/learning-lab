'use strict';
// Checks the generated home catalog, navigation, and representative final panels.
// Uses the local project server and temporary browser profiles.
const {chromium} = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const args=process.argv.slice(2);
const option=(name,fallback)=>{const i=args.indexOf(name);return i<0?fallback:args[i+1];};
const base=new URL(option('--base','http://127.0.0.1:8765/'));
assert.equal(base.hostname,'127.0.0.1');
const output = path.resolve(root, option('--output','lab-runs/home-final'));
assert(output.startsWith(path.join(root,'lab-runs')+path.sep));
fs.mkdirSync(output, {recursive: true});
const status = JSON.parse(fs.readFileSync(path.join(root, 'chapter-status.json'), 'utf8'));
const published = Object.entries(status).filter(([, c]) => c.status === 'ready');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
(async () => {
  const browser = await chromium.launch({headless: true});
  const context = await browser.newContext();
  const report = {schema: 'course-home-browser-v1', browser: browser.version(),
    htmlSha256: hash('index.html'), catalogSha256: hash('assets/curriculum.js'),
    errors: [], layouts: [], controls: [], panels: []};
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === base.origin || ['data:', 'blob:'].includes(url.protocol)) return route.continue();
    report.errors.push('Unexpected external request: ' + url.origin + url.pathname);
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', e => report.errors.push(e.message));
  page.on('requestfailed', r => report.errors.push('Request failed: '+r.url()+' '+r.failure()?.errorText));
  page.on('response', r => {if (r.status() >= 400) report.errors.push(r.status() + ' ' + r.url());});
  try {
    for (const width of [320, 390, 768, 1280, 1920, 2560]) {
      await page.setViewportSize({width, height: 900});
      await page.goto(new URL('index.html?preview=1',base).href);
      await page.evaluate(() => document.fonts.ready);
      for (const expanded of [false, true]) {
        if (expanded) await page.click('#expandAll');
        const layout = await page.evaluate(() => ({width: innerWidth, extent: document.documentElement.scrollWidth}));
        report.layouts.push({...layout, expanded});
        assert(layout.extent <= layout.width + 1, 'Home horizontal overflow');
      }
      if ([390, 1280].includes(width)) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({path: path.join(output, 'home-' + width + '.png')});
      }
    }
    const entries = await page.locator('#catalogList .chapter-row, #mathCards h3 a, #projectCards a.challenge, #module-guides b a')
      .evaluateAll(es => es.map(e => e.href).sort());
    assert.deepEqual(entries, published.map(([code, c]) => new URL(c.href + (code.startsWith('P.') ? '?preview=1' : ''),base).href).sort());
    assert.match(await page.locator('#heroSummary').innerText(), new RegExp('9 篇主线 · '+published.length+' 个单元'));
    assert.equal(await page.locator('.map-node').count(), 9);
    assert.equal(await page.locator('#mathCards article').count(), 14);
    assert.equal(await page.locator('#projectCards article').count(), 3);
    for (const [code, file] of [['0.03', 'environment-setup.html'], ['0.04', 'ai-glossary.html'], ['M.14', 'numerical-stability.html'],
      ['P.03', 'recommender-assistant-project.html'], ['d.p2', 'moe-paper.html']]) {
      await page.fill('#courseSearch', code);
      const matches = page.locator('#catalogList .chapter-row:visible, #extraRows .chapter-row:visible');
      assert.equal(await matches.count(), 1);
      assert.equal(await matches.getAttribute('href'), file);
      assert.match(await page.locator('#resultCount').innerText(), /找到 1 个单元/);
    }
    for (const [query, id] of [['图形界面','gui'], ['terminal user interface','tui'], ['Cli','cli'], ['技能包','skill']]) {
      await page.fill('#courseSearch', query);
      assert.equal(await page.locator('#termMatches a').first().getAttribute('href'), 'ai-glossary.html?preview=1#term-' + id);
      assert(await page.locator('#extraRows [data-code="0.04"]').isVisible());
    }
    await page.fill('#courseSearch', '数值稳定');
    assert(await page.locator('#termMatches').isHidden());
    assert(await page.locator('#extraRows a[href="numerical-stability.html"]').isVisible());
    await page.click('#clearSearch');
    const allReady = published.length === Object.keys(status).length;
    assert.equal(await page.locator('.status-filter').isHidden(),allReady);
    if (!allReady) await page.click('[data-filter="ready"]');
    else await page.click('#expandAll');
    const readySelector = allReady ? '#catalogList .chapter-row:visible, #module-guides b a:visible, #mathCards h3 a:visible, #projectCards a.challenge:visible'
      : '#catalogList .chapter-row:visible, #extraRows .chapter-row:visible';
    assert.equal(await page.locator(readySelector).count(), published.length);
    if (!allReady) await page.click('[data-filter="all"]');
    await page.fill('#courseSearch', 'FlashAttention');
    assert(await page.locator('#catalogList a[href="flash-attention-paper.html"]').isVisible());
    await page.click('#clearSearch');
    await page.fill('#courseSearch', '稀疏MoE');
    assert(await page.locator('#catalogList a[href="moe-paper.html"]').isVisible());
    await page.click('#clearSearch');
    for (const [query, file] of [
      ['VQ recall', 'ann-vq-retrieval.html'],
      ['GR', 'llm-recommendation-map.html'],
      ['OneRec 缓存降级', 'end-to-end-generative-rec.html'],
      ['Scaling Up', 'industrial-rec-scaling.html'],
      ['benchmark', 'recommendation-benchmark.html'],
      ['JEPA', 'jepa.html']
    ]) {
      await page.fill('#courseSearch', query);
      assert(await page.locator('#catalogList a[href="' + file + '"]').isVisible(), query);
      await page.click('#clearSearch');
    }
    for (const [query, file] of [['掩码扩散','diffusion-language-models.html'],['连续潜变量','multimodal-generation.html'],['Gated DeltaNet','architecture-evolution.html'],['在策略蒸馏','distillation.html'],['推测解码','speculative-decoding.html'],['ELMo','model-families.html'],['发展脉络','llm-introduction.html'],['DoReMi','training-data.html']]) {
      await page.fill('#courseSearch', query);
      assert(await page.locator('#catalogList a[href="'+file+'"]').isVisible());
      await page.click('#clearSearch');
    }
    assert.equal(await page.locator('[data-filter="planned"]').isVisible(), !allReady);
    await page.fill('#courseSearch', 'no-matching-topic');
    assert(await page.locator('#catalogEmpty').isVisible());
    await page.locator('.map-node[href="#module-architecture"]').click();
    assert.equal(await page.locator('#courseSearch').inputValue(), '');
    assert.equal(await page.locator('#module-architecture').evaluate(e => e.open), true);
    assert.equal(await page.locator('[data-filter="all"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => localStorage.getItem('learning-lab-progress-v1')), null);
    report.controls = [published.length+' published entries match status exactly', '9-node map including architecture',
      'paper and historical/theory topic search', 'publication filter reflects availability', 'map clears filters and opens target', 'preview makes no learning writes'];
    // Follow actual anchors through both visits to H.06, not a synthetic route lookup.
    const steps=await page.evaluate(()=>COURSE.routes.llmSteps);
    const cards=await page.locator('#llmStart .llm-stages a').evaluateAll(es=>es.map(e=>({href:e.href,id:e.id})));
    assert.equal(cards.length,steps.length);
    for(const [index,step] of steps.entries()){
      const url=new URL(cards[index].href);
      assert.equal(cards[index].id,'core-step-'+(index+1));
      assert.equal(url.pathname,new URL(status[step.code].href,base).pathname);
      assert.equal(url.searchParams.get('part'),step.part||null);
      assert.equal(url.hash,step.anchor?'#'+step.anchor:'');
    }
    const first=cards[0].href;
    assert.equal(await page.locator('#primaryStart').evaluate(a=>a.href),first);
    assert.equal(await page.locator('.quick-chapters a').first().evaluate(a=>a.href),first);
    await page.click('#primaryStart');
    report.controls.push('chapter codes and topics include guides, math and projects', 'hero starts the same core route as the route panel');
    report.coreRoute=[];
    for(let i=0;i<steps.length;i++){
      const step=steps[i],url=new URL(page.url());
      assert.equal(await page.locator('body').getAttribute('data-chapter'),step.code);
      assert.equal(url.searchParams.get('route'),'llm');
      assert.equal(url.searchParams.get('preview'),'1');
      if(step.part)assert.equal(url.searchParams.get('part'),step.part);
      report.coreRoute.push({code:step.code,part:url.searchParams.get('part')});
      const position=page.getByRole('link',{name:new RegExp('^核心路线 · 第 '+(i+1)+' / '+steps.length+' 步')});
      assert.equal(await position.evaluate(a=>new URL(a.href).hash),'#core-step-'+(i+1));
      if(i+1<steps.length){
        const next=page.locator('#chapterPagination a').last();
        if(step.part==='basic'||step.part==='extended'){
          const continuation=page.locator(step.part==='basic'?'#basic-end a[data-core-next]':'#recap a[href*="reliability"]');
          assert.equal(await continuation.evaluate(a=>a.href),await next.evaluate(a=>a.href));
          await continuation.click();
        }else{
          const dest=new URL(await next.evaluate(a=>a.href));
          const inline=page.locator('main .article-section a[href]');
          const matches=await inline.evaluateAll((es,href)=>{
            const to=new URL(href);
            return es.map((a,index)=>({href:a.href,index})).filter(({href})=>{
              const u=new URL(href);
              return u.origin===to.origin && u.pathname===to.pathname &&
                (!u.searchParams.has('part') || u.searchParams.get('part')===to.searchParams.get('part'));
            });
          },dest.href);
          for(const match of matches){
            const url=new URL(match.href);
            assert.equal(url.searchParams.get('route'),'llm');
            assert.equal(url.searchParams.get('part'),dest.searchParams.get('part'));
            assert.equal(url.searchParams.get('preview'),'1');
          }
          const continuation=matches.filter(m=>new URL(m.href).hash===dest.hash).at(-1);
          assert(continuation,step.code+' has no in-text continuation to '+steps[i+1].code);
          await inline.nth(continuation.index).click();
        }
      }
    }
    await page.locator('#chapterPagination a').last().click();
    assert.equal(new URL(page.url()).hash,'#llmStart');
    assert.equal(new URL(page.url()).searchParams.get('preview'),'1');
    assert.equal(await page.evaluate(()=>localStorage.getItem('learning-lab-progress-v1')),null);
    // Check split-step progress in a fresh profile, including previously saved whole-chapter marks.
    const learner=await browser.newContext();
    try{
      const tab=await learner.newPage();
      const visit=part=>tab.goto(new URL('llm-evaluation.html?route=llm&part='+part,base).href);
      const mark=()=>tab.locator('#markRead').click();
      const label=()=>tab.locator('#lessonProgress').innerText();
      const homeMark=async position=>{
        const link=tab.locator('#core-step-'+position);
        const phase=tab.locator('#llmStart .phase').filter({has:link});
        if (!await phase.evaluate(d=>d.open)) await phase.locator('summary').click();
        assert(await link.isVisible());
        return (await link.innerText()).includes('已标记阅读');
      };
      const firstVisit = steps.findIndex(step => step.part === 'basic') + 1;
      const revisit = steps.findIndex(step => step.part === 'extended') + 1;
      assert(firstVisit > 0 && revisit > firstVisit);
      await visit('basic');await mark();await tab.reload();
      assert.match(await label(),/评估基础 · 已标记阅读/);
      await visit('extended');
      assert.match(await label(),/评估扩展 · 尚未标记阅读/);
      await tab.goto(new URL('index.html',base).href);
      assert.equal(await tab.locator('#primaryStart').getAttribute('href').then(h=>new URL(h,base).hash),'#extended');
      assert(await tab.locator('#core-step-'+revisit).isVisible());
      assert(await homeMark(firstVisit));assert.equal(await homeMark(revisit),false);
      const review = tab.locator('#llmStart .review-questions');
      await review.locator('summary').click();
      const reviewLinks = await review.locator('a').evaluateAll(links => links.map(a => a.href));
      assert(reviewLinks.length > 0);
      assert.equal(new Set(reviewLinks).size, reviewLinks.length);
      await review.locator('a').first().click();
      await tab.waitForURL(reviewLinks[0], {waitUntil: 'load'});
      assert.equal(tab.url(), reviewLinks[0]);
      assert(await tab.evaluate(() => document.getElementById(location.hash.slice(1)).open));
      await visit('extended');await mark();
      await tab.goto(new URL('llm-evaluation.html',base).href);
      assert.match(await label(),/^已标记阅读/);
      await tab.evaluate(()=>localStorage.setItem('learning-lab-progress-v1',JSON.stringify({'H.06':{read:true,exercises:{older:true}}})));
      await visit('extended');assert.match(await label(),/已标记阅读 · 本章累计 1 项/);
      await mark();await visit('basic');
      assert.match(await label(),/评估基础 · 已标记阅读 · 本章累计 1 项/);
      await tab.goto(new URL('index.html',base).href);
      assert(await homeMark(firstVisit));assert.equal(await homeMark(revisit),false);
      report.controls.push(`${steps.length} direct route entries and adjacent lesson links`, 'split evaluation visits, saved progress and legacy whole-chapter reads');
    }finally{await learner.close();}
    report.moduleRoutes=[];
    for(const [start,expected] of [['inference-throughput.html',['H.02','H.P1','H.03']],['long-context.html',['H.05','H.06','H.07']],['scaling-compute-budget.html',['E.03','E.04','E.05']],['moe-routing.html',['D.16','D.P2','D.17']],['multimodal.html',['H.08','H.09','H.10']],['online-experiment-diagnostics.html',['C.15','C.16']]]){
      await page.goto(new URL(start+'?preview=1',base).href);
      for(let i=0;i<expected.length;i++){
        assert.equal(await page.locator('body').getAttribute('data-chapter'),expected[i]);
        assert.equal(new URL(page.url()).searchParams.get('route'),null);
        if(i+1<expected.length)await page.locator('#chapterPagination a').last().click();
      }
      report.moduleRoutes.push(expected);
    }
    for (const [file, selector] of [
      ['small-recommender-project.html', '#cpMethod'],
      ['tiny-language-model-project.html', '#pdSelect'],
      ['recommender-assistant-project.html', '#cpActualTask'],
      ['text-recommendation-lab.html', '#trSlice']
    ]) {
      await page.setViewportSize({width: 390, height: 900});
      await page.goto(new URL(file+'?preview=1',base).href);
      await page.locator(selector).scrollIntoViewIfNeeded();
      await page.screenshot({path: path.join(output, file.replace('.html', '') + '-panel-390.png')});
      report.panels.push({file, selector, htmlSha256: hash(file)});
    }
    await page.goto(new URL('index.html?preview=1#llmrecStart',base).href);
    const start = page.locator('#llmrecStart .button.primary');
    const entryCode = () => start.evaluate(a=>a.textContent);
    assert.match(await entryCode(), /A\.01/);
    await page.check('#knowRec');
    assert.match(await entryCode(), /D\.01/);
    await page.check('#knowGeneration');
    assert.match(await entryCode(), /F\.01/);
    await page.goto(new URL('learning-guide.html?preview=1#route-lab',base).href);
    await page.selectOption('#guideGoal','llmrec');
    await page.check('#knowRec');
    await page.click('#guideRecommend');
    assert.match(await page.locator('#guidePlan').innerText(),/从 D\.01 开始/);
    await page.check('#knowGeneration');
    assert(await page.locator('#guidePlan').isHidden());
    await page.click('#guideRecommend');
    assert.match(await page.locator('#guidePlan').innerText(),/从 F\.01 开始/);
    report.controls.push('matching LLM4Rec starting points on home and guide');

    for (const file of ['bookstore.html','papers.html']) {
      await page.goto(new URL(file,base).href);
      for (const width of [320,390,768,1280,1920,2560]) {
        await page.setViewportSize({width,height:900});
        for (const expanded of [false,true]) {
          const extent = await page.evaluate(open=>{
            document.querySelectorAll('details').forEach(d=>d.open=open);
            return document.documentElement.scrollWidth;
          },expanded);
          assert(extent<=width+1,`${file} overflows at ${width}px`);
        }
      }
      if (file === 'bookstore.html') {
        assert.equal(await page.locator('form.lab').count(),6);
        await page.selectOption('[name=sampling]','hard');
        assert.match(await page.locator('#sampleResult').innerText(), /10 \/ 23/);
        await page.click('#takeStep');
        assert(await page.locator('#takeStep').isDisabled());
        await page.check('[name=frozen]');
        assert(await page.locator('#takeStep').isEnabled());
        await page.click('#takeStep');
        assert.match(await page.locator('#stepResult').innerText(),/书表冻结/);
        await page.selectOption('[name=guess]','1');
        assert.equal(await page.locator('.paired > div').count(),12);
      } else {
        assert.equal(await page.locator('.paper').count(),26);
        await page.fill('#paperSearch','Lim-PO');
        assert.deepEqual(await page.locator('.paper:visible').evaluateAll(es=>es.map(e=>e.id)),['paper-2612.19841']);
        await page.click('a[href="#paper-2609.28589"]');
        await page.locator('#cascade').waitFor({state:'visible'});
        assert.equal(new URL(page.url()).hash,'#paper-2609.28589');
        await page.check('#cascade [name=open]');
        assert.match(await page.locator('#cascade .reading').innerText(),/4\/4/);
        await page.click('#cascade button[type=reset]');
        await page.locator('#cascade .reading').filter({hasText:'1/4'}).waitFor({state:'visible'});
        assert.match(await page.locator('#cascade .reading').innerText(),/1\/4/);
        assert.equal(await page.locator('.paper form .reading:empty').count(),0);
        await page.check('#receipt [name=lost]');
        assert.match(await page.locator('#receipt .reading').innerText(), /只需补发回执/);
        await page.selectOption('#receipt [name=writes]', '0');
        assert.match(await page.locator('#receipt .reading').innerText(), /没有预留记录/);
        await page.selectOption('#receipt [name=writes]', '2');
        assert.match(await page.locator('#receipt .reading').innerText(), /多扣了两本/);
      }
    }
    report.controls.push('bookstore calculations, paper links, filtering and reset at six widths');
    assert.deepEqual(report.errors, []);
    report.passed = true;
  } catch (error) {
    report.errors.push(error.stack); report.passed = false; process.exitCode = 1;
  } finally {
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(report, null, 2));
    await browser.close();
  }
})().catch(error => {console.error(error); process.exitCode = 1;});
