'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {groups, entries, byId, search} = require('../assets/ai-terms.js');
const status = require('../chapter-status.json');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const page = read(status['0.04'].href);

test('each entry has a unique bookmark, example, distinction, related terms and a real lesson', () => {
  assert.equal(new Set(groups.map(group => group.title)).size, groups.length);
  assert.equal(byId.size, entries.length);
  for (const item of entries) {
    assert.match(item.id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    for (const key of ['name','zh','definition','example','distinction']) assert(item[key].trim(), item.id + ' ' + key);
    const [code, anchor] = item.lesson.split('#');
    assert.equal(status[code]?.status, 'ready', item.lesson);
    if (anchor) assert(read(status[code].href).includes('id="'+anchor+'"'), item.lesson);
    assert(item.related.length >= 2 && !item.related.includes(item.id));
    for (const id of item.related) assert(byId.has(id), item.id + ' → ' + id);
  }
  for (const [, ids] of page.matchAll(/data-terms="([^"]+)"/g)) {
    for (const id of ids.split(' ')) assert(byId.has(id), id);
  }
});

test('all Chinese names, English headwords and expansions are the first match in both searches', () => {
  for (const item of entries) {
    for (const name of [item.zh,item.name,item.full].filter(Boolean)) {
      assert.equal(search(name)[0].id, item.id, name);
      assert.equal(search(name, '', true)[0].id, item.id, name);
    }
  }
  for (const [query, id] of [
    [' ＬlＭ ', 'llm'], ['智能体', 'agent'], ['Agent Skills','skill'], ['SKILL.md','skill'],
    ['command line interface','cli'], ['图形化界面','gui'], ['terminal user interface','tui'],
    ['tool calling','function-calling'], ['kv_cache','kv-cache'], ['top p','top-p'], ['MCP Server','mcp']
  ]) assert.equal(search(query, '', true)[0].id, id, query);
  assert.deepEqual(search('CLI').map(t => t.id), ['cli']);
  assert.deepEqual(search('推理').slice(0, 2).map(t => t.id), ['inference','reasoning']);
});

test('category restrictions, examples, name-only catalog search, and no matches', () => {
  for (const group of groups) {
    assert(group.items.length > 0);
    assert.deepEqual(search('', group.title).map(t => t.id), group.items.map(t => t.id));
  }
  assert.equal(search('库存', '', true).length, 0);
  assert(search('库存').some(t => t.id === 'skill'));
  assert.equal(search('LLM', '界面与开发工具').length, 0);
  assert.equal(search('not-in-the-dictionary-123').length, 0);
});

test('four quiz answer keys and offline-only glossary scripts', () => {
  const answers = Object.fromEntries([...page.matchAll(/class="quiz choice-exercise" id="terms-([^"]+)" data-answer="([^"]+)"/g)].map(m => [m[1],m[2]]));
  assert.deepEqual(answers, {ui:'b', tool:'c', context:'a', retrieval:'b'});
  for (const script of ['assets/ai-terms.js','assets/ai-glossary.js']) {
    assert.doesNotMatch(read(script), /fetch\(|XMLHttpRequest|WebSocket/);
  }
});
