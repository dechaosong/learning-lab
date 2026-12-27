'use strict';

// Use the exact same host and tools. Only model(x) is replaced.
const {spawnSync} = require('node:child_process');
const path = require('node:path');
const [text, file] = process.argv.slice(2).filter(arg=>arg!=='--bits');
const {run} = file ? require(path.resolve(file))
  : Object.fromEntries(require('./mentor.js')().flatMap(([fns])=>fns.map(f=>[f.name,f])));
function choose(x) {
  const p = spawnSync(process.env.PYTHON || 'python3',['-B',path.join(__dirname,'local_policy.py'),...(process.argv.includes('--bits')?['--bits']:[])], {
    input:JSON.stringify(x)+'\n', encoding:'utf8', timeout:120000
  });
  if (p.error) throw p.error;
  if (p.status !== 0) throw Error(p.stderr || '本地推理未完成');
  return JSON.parse(p.stdout);
}
const {report,grade} = run({text},choose);
console.log(JSON.stringify({model:'SmolLM2-135M-Instruct',grade,...report},null,2));
if (grade==='失败') process.exitCode=1;
