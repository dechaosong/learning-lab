const assert = require('node:assert/strict');
const {tasks, assess} = require('../assets/llm-introduction.js');
tasks.forEach((t,i)=>assert.equal(assess(i,t).correct,true));
assert.equal(assess(0,{}).missing.length,3);
assert.equal(assess(0,{input:'mail',output:'text',feedback:'labels'}).correct,false);
assert.deepEqual(assess(0,{input:'mail',output:'text',feedback:'labels'}).fields.map(x=>x.correct),[true,false,true]);
assert.throws(()=>assess(8,{}));
// A changed answer must invalidate both current-run progress indicators.
const fs = require('node:fs');
const vm = require('node:vm');
const nodes = new Map();
function element() {
  return {textContent:'', value:'', children:[], listeners:{},
    addEventListener(type, handler) { this.listeners[type] = handler; },
    replaceChildren(...children) { this.children = children; }};
}
const document = {
  getElementById(id) { if (!nodes.has(id)) nodes.set(id, element()); return nodes.get(id); },
  createElement: element
};
const context = vm.createContext({document});
vm.runInContext(fs.readFileSync(require.resolve('../assets/llm-introduction.js'), 'utf8'), context);
function select(id, value) {
  const node = nodes.get(id); node.value = value;
  node.listeners.change({target:node});
}
select('tfSelect', 'library');
assert.match(nodes.get('noticeVersion').textContent, /v2/);
nodes.get('tfReset').listeners.click();
assert.match(nodes.get('noticeVersion').textContent, /v1.*用户直接提供正文/);
select('task-input', 'mail');
select('task-output', 'label');
select('task-feedback', 'labels');
nodes.get('taskCheck').listeners.click();
assert.equal(nodes.get('taskProgress').textContent, '已通过 1/4 个任务');
assert.equal(nodes.get('taskMap').children[0].textContent, '分类邮件 · 已通过');
select('task-output', 'text');
assert.equal(nodes.get('taskProgress').textContent, '已通过 0/4 个任务');
assert.equal(nodes.get('taskMap').children[0].textContent, '分类邮件 · 正在思考');
assert.equal(nodes.get('taskFeedback').textContent, '选择已更新，请重新检查。');
assert.equal(nodes.get('task-output').value, 'text');
console.log('llm-introduction: all assertions passed');
