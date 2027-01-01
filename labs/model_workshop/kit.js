'use strict';

// Turn each group into an editable function block. Only the learner's code is
// concatenated with the checks. The skeleton omits the focus function's body.
function modelKit(plan,mount,sandbox) {
  const {stages,exam}=plan();
  const clean=f=>f.toString().replace(/\n  /g,'\n');
  const lessons=stages.map(([title,functions,focus,check])=>{
    const source=functions.map(clean);
    const signatures=source.map(fn=>fn.split('\n')[0].replace(/ \{$/,''));
    const starter=source.map((fn,i)=>functions[i].name===focus
      ? signatures[i]+' {\n  // 补完这个函数，再运行验收。\n  throw Error("请先实现 '+focus+'");\n}' : fn).join('\n\n');
    return {title,focus,signatures,starter,solution:source.join('\n\n'),test:clean(check)};
  });
  const reference=count=>lessons.slice(0,count).map(l=>l.solution).join('\n\n');
  function verify(checks,exam) {
    const ok=(condition,why)=>{if (!condition) throw Error(why);};
    const utils={
      ok,
      near:(a,b,why)=>ok(Number.isFinite(a)&&Math.abs(a-b)<1e-7,why+'，得到 '+a),
      eq:(a,b,why)=>ok(JSON.stringify(a)===JSON.stringify(b),why),
      reject:(fn,why)=>{
        try { fn(); } catch (e) { if (e instanceof ReferenceError || e instanceof TypeError) throw e; return; }
        throw Error(why);
      }
    };
    const results=[];
    function attempt(label,test) {
      try { results.push(label+' ✓ '+test(utils)); }
      catch (e) { throw Error(label+' · '+(e.message || e)); }
    }
    checks.forEach((test,i)=>attempt('第 '+(i+1)+' 章',test));
    if (exam) attempt('毕业任务',exam);
    return results.join('\n');
  }
  function checks(n,final=false) {
    return '('+verify.toString()+')([\n'+lessons.slice(0,n).map(l=>l.test).join(',\n')+'\n]'+
      (final?', '+exam.toString():'')+')';
  }
  function worker(source,expression) {
    return '"use strict";\ntry {\n'+source+'\n; const __value=('+expression+');\n'+
      'postMessage({ok:true,value:__value,text:String(__value)});\n'+
      '} catch(error) {postMessage({ok:false,text:String(error.message||error)})}';
  }
  function cli(code,advanced) {
    return '"use strict";\n'+code+'\n\nmodule.exports={run'+(advanced?',adapt,cached':'')+'};\n'+
      'if (require.main===module) {\n'+
      '  const input=process.argv[2]?JSON.parse(require("node:fs").readFileSync(process.argv[2],"utf8")):{};\n'+
      '  console.log(JSON.stringify(run(input),null,2));\n}\n';
  }
  function page(code,advanced) {
    return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'+
      '<meta name="viewport" content="width=device-width,initial-scale=1">'+
      '<title>信号灯 · 我的小语言模型</title></head>'+
      '<body style="margin:0;background:#f3f5fa"><main id="app" style="max-width:940px;margin:auto;padding:16px"></main>'+
      '<script>('+mount.toString()+')(document.getElementById("app"),'+
      JSON.stringify(code).replace(/</g,'\\u003c')+','+sandbox.toString()+','+Boolean(advanced)+');<\/script></body></html>';
  }
  function terminal() {
    const fs=require('node:fs'), path=require('node:path');
    const command=process.argv[2]||'9';
    const extended=command==='exam+'||command==='build+';
    const final=extended||command==='exam'||command==='build';
    const n=final?(extended?10:9):Number(command);
    if (!Number.isInteger(n)||n<1||n>10) throw Error('输入章节号 1 至 10、exam、exam+、build 或 build+');
    const code=fs.readFileSync('main.js','utf8');
    const expression=checks(n,final);
    const result=require('node:child_process').spawnSync(process.execPath,['-'],{
      encoding:'utf8',timeout:8000,input:'"use strict";\n'+code+'\n; console.log('+expression+');\n'
    });
    if (result.error) throw result.error;
    if (result.stderr) process.stderr.write(result.stderr);
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.status!==0) { process.exitCode=1; return; }
    if (command.startsWith('build')) {
      const target=process.argv[3]||'dist';
      fs.mkdirSync(target);
      fs.writeFileSync(path.join(target,'index.html'),page(code,extended),{flag:'wx'});
      fs.writeFileSync(path.join(target,'app.cjs'),cli(code,extended),{flag:'wx'});
      console.log('已生成 '+target+'，可打开 index.html 或运行 node '+target+'/app.cjs');
    }
  }
  function checker() {
    return '"use strict";\nconst mount='+mount.toString()+';\nconst sandbox='+sandbox.toString()+';\n'+
      'const lessons='+JSON.stringify(lessons.map(({test})=>({test})))+';\nconst exam='+JSON.stringify(exam.toString())+';\n'+
      [verify,checks,cli,page,terminal].map(fn=>fn.toString()).join('\n\n')+'\nterminal();\n';
  }
  return {lessons,reference,checks,exam:clean(exam),worker,cli,page,checker};
}
if (typeof module!=='undefined') module.exports=modelKit;
