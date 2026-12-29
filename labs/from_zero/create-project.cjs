'use strict';

const fs = require('node:fs');
const path = require('node:path');
const factories = {station:require('./station.js'),mentor:require('./mentor.js')};
function create(name) {
  if (!Object.hasOwn(factories,name)) throw Error('请选择 station 或 mentor');
  return require('./project.js')(name,factories[name],require('./product.js'),require('./run-practice.js'),require('./field.js'));
}
module.exports=create;
if (require.main===module) {
  const [name,dir]=process.argv.slice(2);
  if (!dir) throw Error('用法：node labs/from_zero/create-project.cjs station 新目录');
  const kit=create(name);
  fs.mkdirSync(dir);
  for (const [file,content] of [['main.js',''],['check.cjs',kit.checker()],['reference.js',kit.reference+'\n'],
    ['check-extra.cjs',kit.extra.checker()],['extra-reference.js',kit.reference+'\n\n'+kit.extra.reference+'\n']])
    fs.writeFileSync(path.join(dir,file),content,{flag:'wx'});
  console.log('在 main.js 里写第 1 章，执行 node check.cjs 1。完成后运行 node check.cjs build。');
}
