// 选修 Q01。在 Python 环境中加载一次本地模型。仅有一种合法动作时直接由宿主选取。
'use strict';
const {spawnSync} = require('node:child_process');
const path = require('node:path');
const project = process.argv[2] ? require(path.resolve(process.argv[2])) : require('./start.cjs')('agent');
let calls = 0;
function localModel(messages, menu) {
  if (menu.length === 1) return JSON.stringify({action:menu[0]});
  if (calls++) throw Error('只演示 Q01 的首次工具选择');
  const proc = spawnSync(process.env.PYTHON || 'python3', ['-B',path.join(__dirname,'model.py')], {
    input:JSON.stringify({messages, menu}), encoding:'utf8', timeout:120_000
  });
  if (proc.error) throw proc.error;
  if (proc.status !== 0) throw Error(proc.stderr || '模型进程未完成');
  const response = JSON.parse(proc.stdout);
  console.log('本地模型 · 目标和首次工具', response.profile, response.raw);
  return response.raw;
}
const report = project.app.run('Q01', {model:localModel});
const grade = project.app.judge('Q01', report);
console.log(report.trace, report.result, grade);
if (calls !== 1 || grade !== '交付') process.exitCode = 1;
