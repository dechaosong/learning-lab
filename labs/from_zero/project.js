'use strict';

// The learner file only contains plain JavaScript functions. The same tests run in the
// browser and with node check.cjs N. No later implementation is injected into either one.
function projectKit(name, lessons, mount, sandbox, extension) {
  const units = lessons();
  const kit = programKit(name,units,mount,sandbox,false);
  if (units.extra && extension) kit.extra=programKit(name,units.extra,extension,sandbox,true);
  return kit;
}

function programKit(name, units, mount, sandbox, advanced) {
  const stages = units.map(([functions, test]) => ({
    names:functions.map(fn => fn.name),
    signatures:functions.map(fn => fn.toString().split('\n')[0].replace(/\s*\{$/,'')),
    solution:functions.map(fn => fn.toString().replace(/\n  /g,'\n')).join('\n\n'),
    test:test.toString().replace(/\n    /g,'\n')
  }));
  const exam = units.exam.toString();
  const checks = [...stages.map(step=>step.test),exam];
  const reference = stages.map(step=>step.solution).join('\n\n');
  function verify(tests,advanced) {
    const log=[];
    for (let n=0; n<tests.length; n++) {
      const expect=(ok,why)=>{if (!ok) throw Error(why);};
      const step = n===(advanced?3:9) ? '毕业任务' : (advanced?'进阶第 ':'第 ')+(n+1)+' 章';
      try { log.push(step+' ✓ '+tests[n](expect)); }
      catch (error) { throw Error(step+' · '+error.message); }
    }
    return log.join('\n');
  }
  function runChecks(code,count) {
    const n=count==='exam'?checks.length:count;
    const call = '('+verify.toString()+')([\n'+checks.slice(0,n).join(',\n')+'\n],'+advanced+')';
    return '"use strict";\ntry {\nconst logs=[];console.log=(...a)=>{if(logs.length<6)logs.push(a.map(v=>typeof v==="object"?JSON.stringify(v):String(v)).join(" "))};\n'+
      code+'\n;const results='+call+';\npostMessage({ok:true,text:logs.concat(results).join("\\n")});'+
      '\n} catch(e) {postMessage({ok:false,text:String(e.message||e)})}';
  }
  function cli(code) {
    const entry=advanced?'investigate':'run';
    return "'use strict';\n"+code+'\n\nmodule.exports = {'+entry+'};\n'+
      'if (require.main === module) {\n'+
      "  const input = process.argv[2] ? JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8')) : {};\n"+
      '  console.log(JSON.stringify('+entry+'(input),null,2));\n}\n';
  }
  function html(code,planner) {
    // All authored code remains a quoted worker payload, including literal closing script tags.
    const title=advanced?(name==='station'?'声间 · 改版评测':'两节课 · 计划执行'):
      (name==='station'?'声间 · 我的电台':'两节课 · 我的学习计划助手');
    return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'+
      '<meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'</title></head>'+
      '<body style="background:#f4f7fb;margin:0"><main id="app" style="max-width:980px;margin:auto;padding:16px"></main>'+
      (planner?'<section id="planStage" tabindex="-1" hidden style="max-width:980px;margin:auto;padding:16px"><div id="planRun"></div></section>':'')+
      '<script>('+mount.toString()+')(document.getElementById("app"),"'+name+'",'+
      JSON.stringify(code).replace(/</g,'\\u003c')+','+sandbox.toString()+',true'+
      (planner?',{stage:document.getElementById("planStage"),mount:'+planner.toString()+'}':'')+');<\/script></body></html>';
  }
  function harness(tests,buildCli,buildPage) {
    const fs=require('node:fs');
    const {spawnSync}=require('node:child_process');
    const file='main.js';
    const command=process.argv[2];
    const n=command==='exam'?tests.length:!command || command==='build'?tests.length-1:Number(command);
    if (!Number.isInteger(n) || n<1 || (command!=='exam' && n>=tests.length))
      throw Error('请输入 1 至 '+(tests.length-1)+'、exam 或 build');
    if (!fs.existsSync(file)) throw Error('先在当前目录新建 main.js，写入第 1 章函数');
    const code=fs.readFileSync(file,'utf8');
    const check=spawnSync(process.execPath,['-'],{
      input:'"use strict";\n'+code+'\n;console.log('+tests[n-1]+');\n',encoding:'utf8',timeout:8000
    });
    if (check.error) throw check.error;
    if (check.stdout) process.stdout.write(check.stdout);
    if (check.stderr) process.stderr.write(check.stderr);
    if (check.status!==0) { process.exitCode=1; return; }
    if (command==='build') {
      const dir=process.argv[3] || 'dist';
      fs.mkdirSync(dir);
      fs.writeFileSync(require('node:path').join(dir,'app.cjs'),buildCli(code),{flag:'wx'});
      fs.writeFileSync(require('node:path').join(dir,'index.html'),buildPage(code),{flag:'wx'});
      console.log('已生成 '+dir+' 目录。可直接打开其中的 index.html 或运行 app.cjs。');
    }
  }
  function checker() {
    const body=verify.toString();
    return "'use strict';\nconst name="+JSON.stringify(name)+';\nconst advanced='+advanced+';\nconst mount='+mount.toString()+
      ';\nconst sandbox='+sandbox.toString()+';\nconst verify='+body+
      ';\nconst checks='+JSON.stringify(checks)+';\n'+
      'const tests=checks.map((_,i)=>"("+verify.toString()+")(["+checks.slice(0,i+1).join(",\\n")+"],"+advanced+")");\n'+
      '('+harness.toString()+')(tests,'+cli.toString()+','+html.toString()+');\n';
  }
  return {stages,reference,exam,runChecks,html,cli,checker};
}
if (typeof module!=='undefined') module.exports=projectKit;
