'use strict';

// Usage: node labs/model_workshop/create.cjs lab-runs/my-model
const fs=require('node:fs'), path=require('node:path');
const kit=require('./kit.js')(require('./program.js'),require('./app.js'),require('../from_zero/run-practice.js'));
const folder=process.argv[2];
if (!folder) throw Error('请指定尚未创建的目录');
fs.mkdirSync(folder);
const files={
  'main.js':'',
  'check.cjs':kit.checker(),
  'reference.js':kit.reference(10)+'\n',
  'input.json':JSON.stringify({prompt:'绿灯',steps:80,seed:18},null,2)+'\n'
};
for (const [name,text] of Object.entries(files)) fs.writeFileSync(path.join(folder,name),text,{flag:'wx'});
console.log('进入 '+folder+'，在 main.js 写出第一章函数，然后运行 node check.cjs 1');
