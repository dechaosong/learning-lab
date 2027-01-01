'use strict';

// Offline browser + real checkpoint + short-lived Node service.
// node tools/check_model_extension.cjs [extracted course directory]
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {spawn, execFileSync} = require('node:child_process');
const {once} = require('node:events');
const root = path.resolve(process.argv[2] || path.join(__dirname,'..'));

async function serve(file) {
  const child = spawn(process.execPath,['labs/model_workshop/serve.cjs',file],{cwd:root});
  const closed = once(child,'close');
  const timer = setTimeout(() => child.kill(),10000);
  let output = '';
  child.stderr.on('data', chunk => { output += chunk; });
  try {
    for await (const chunk of child.stdout) {
      output += chunk;
      const match = output.match(/http:\/\/127\.0\.0\.1:\d+\/generate/);
      if (!match) continue;
      assert.match(output,/已恢复，累计 80 步/);
      const call = (prompt,mode) => JSON.parse(execFileSync('curl',[
        '--silent','--show-error','--max-time','3','--noproxy','*','-H','Content-Type: application/json',
        '-d',JSON.stringify({prompt,limit:7,mode}),match[0]
      ],{encoding:'utf8'}));
      assert.deepEqual(call('红灯','cache'),{step:80,mode:'cache',text:'红灯停',tokens:['停','$'],stop:'句尾',rows:4});
      assert.equal(call('红灯','full').rows,7);
      assert.match(call('蓝灯','cache').error,/训练词表/);
      assert.equal(call('绿灯','cache').text,'绿灯行');
      return;
    }
    throw Error('Service did not print its URL: ' + output);
  } finally {
    clearTimeout(timer);
    child.kill('SIGINT');
    await closed;
  }
}

(async () => {
  const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL || undefined});
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'lamp-http-'));
  try {
    const page = await browser.newPage({offline:true,reducedMotion:'reduce',viewport:{width:320,height:840}});
    page.setDefaultTimeout(6000);
    const faults = [];
    page.on('pageerror',e => faults.push(e.message));
    page.on('request',req => { if (/^https?:/.test(req.url())) faults.push(req.url()); });
    page.on('requestfailed',req => { if (req.url().startsWith('file:')) faults.push(req.url()); });
    const open = (name,hash) => page.goto(pathToFileURL(path.join(root,name)).href + '?preview=1#' + hash);
    await open('model-workshop.html','app');
    await page.click('#example [data-id=start]');
    await page.waitForSelector('#example [data-id=result]');
    const [download] = await Promise.all([page.waitForEvent('download'),page.click('#example [data-id=save]')]);
    assert.equal(download.suggestedFilename(),'lamp-step-80.json');
    const file = path.join(temp,'lamp.json');
    await download.saveAs(file);
    await serve(file);

    await open('model-extension.html','compare');
    const read = name => page.innerText('#model-'+name);
    const run = () => page.click('#model-run');
    assert.match(await read('cache'),/红灯停.*4 行/);
    assert.match(await read('full'),/红灯停.*7 行/);
    await page.fill('#model-limit','1');
    assert.equal(await page.isVisible('#model-output'),false);
    await run();
    for (const mode of ['full','cache']) assert.match(await read(mode),/达到生成上限.*3 行/);
    await page.fill('#model-prompt','看');
    await page.fill('#model-limit','7');
    await page.click('#model-measure');
    assert.match(await read('time'),/实测耗时/);
    assert.match(await read('cost'),/还差 64 字节/);
    await page.fill('#model-prompt','蓝灯');
    await run();
    assert.match(await read('status'),/训练词表/);
    assert.equal(await page.isVisible('#model-output'),false);
    await page.click('#model-reset');
    assert.match(await read('cost'),/还剩 0 字节/);
    assert.match(await read('time'),/点击/);
    await page.evaluate(() => document.querySelectorAll('details').forEach(el => { el.open = true; }));
    for (const width of [320,1280]) {
      await page.setViewportSize({width,height:840});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('input,button,textarea')].every(el => {
          const r = el.getBoundingClientRect();
          return !r.height || (r.left >= 0 && r.right <= innerWidth && r.width >= 44 && r.height >= 44);
        })), 'Layout at ' + width);
    }
    assert.deepEqual(faults,[]);
    console.log('Offline ' + browser.version() + ' · workshop export, loopback service, comparison, timing, reset and 320/1280px layouts passed');
  } finally {
    await browser.close();
    fs.rmSync(temp,{recursive:true,force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
