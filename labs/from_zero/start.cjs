'use strict';

const fs = require('node:fs');
const path = require('node:path');
const workbook = require('./workbook.js');

function make(name) {
  if (name === 'radio') {
    const {radioData, radioProject, radioMain} = require('./radio.js');
    const data = radioData(require('../../assets/small-recommender-project-core.js'));
    return workbook(name, radioProject, data, require('./radio-checks.js'), radioMain);
  }
  if (name === 'agent') {
    const {agentData, agentProject, agentMain} = require('./agent.js');
    const data = agentData(require('../../assets/recommender-assistant-project-core.js'),
      require('../../assets/capstone-projects-evidence.js'));
    return workbook(name, agentProject, data, require('./agent-checks.js'), agentMain);
  }
  throw Error('项目名应为 radio 或 agent');
}

module.exports = make;
if (require.main === module) {
  const [name, directory] = process.argv.slice(2);
  if (!directory) throw Error('用法：node labs/from_zero/start.cjs radio 新文件夹');
  const book = make(name);
  const starter = book.download(book.initial), answer = book.download();
  fs.mkdirSync(directory);
  fs.writeFileSync(path.join(directory, name + '.cjs'), starter, {flag:'wx'});
  fs.writeFileSync(path.join(directory, 'answer.cjs'), answer, {flag:'wx'});
  console.log('进入新目录，运行 node ' + name + '.cjs start，再编辑第一个函数。');
}
