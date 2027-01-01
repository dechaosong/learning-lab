'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {entries,eras,labels,find}=require('../assets/llm-history-data.js');
const {tokensAtBudget,storage}=require('../assets/llm-history.js');
const catalog=require('../chapter-status.json');
const models=new Map(entries.map(e=>[e.id,e]));

test('模型史 · 年月有对应事件，来源与章节均可定位',()=>{
  assert.equal(entries.length,44);
  assert.equal(models.size,entries.length);
  assert.deepEqual(entries.map(e=>e.date),entries.map(e=>e.date).sort());
  for (const e of entries) {
    assert.match(e.id,/^[a-z0-9-]+$/);
    assert.match(e.date,/^20\d\d-(0[1-9]|1[0-2])$/);
    assert.ok(e.name && e.event && e.by && e.change && e.title && e.limit);
    assert.equal(catalog[e.study]?.status,'ready');
    assert.ok(labels[e.access]);
    if (!['method','closed'].includes(e.access)) assert.ok(e.grant,e.id);
    assert.ok(e.refs.length>=1,e.id);
    for (const [title,href] of e.refs) {
      assert.ok(title);
      const url=new URL(href);
      assert.equal(url.protocol,'https:');
      assert.equal(url.search,'');
      assert.ok(url.pathname.length>1);
    }
    if (e.event==='预印本' || e.event==='arXiv 首版') {
      assert.ok(e.refs.some(([,url])=>url.startsWith('https://arxiv.org/abs/'+e.date.slice(2).replace('-','')+'.')),e.id);
    }
  }
  assert.deepEqual(eras.map(e=>find('','',e.id).length),[4,6,7,8,7,6,6]);
  assert.deepEqual(eras.flatMap(e=>find('','',e.id)),entries);
});

test('区别论文、完整权重和产品日期，不把后续版本的许可带回旧版',()=>{
  assert.equal(models.get('gpt2').date,'2019-02');
  assert.match(models.get('gpt2').grant,/11 月/);
  assert.equal(models.get('chatgpt').event,'产品预览');
  assert.equal(models.get('llama').access,'gated');
  assert.equal(models.get('llama2').access,'custom');
  assert.equal(models.get('gpt4').parameters,undefined);
  assert.match(models.get('v3').grant,/代码 MIT.*权重依模型许可/);
  assert.match(models.get('r1').grant,/MIT.*蒸馏/);
  assert.equal(models.get('gpt-oss').access,'open');
  assert.equal(models.get('gpt5').access,'closed');
  assert.equal(models.get('qwen').access,'custom');
  assert.match(models.get('qwen3').grant,/Apache/);
});

test('组合搜索保留时间次序，按版本筛选可下载范围',()=>{
  const ids=(...args)=>find(...args).map(e=>e.id);
  assert.deepEqual(ids('  DEEPSEEK r1 '),['r1']);
  assert.deepEqual(ids('DeepSeek','download'),['v3','r1','v4flash']);
  assert.deepEqual(ids('DeepSeek','download','systems'),['v3']);
  assert.deepEqual(ids('DeepSeek','closed'),[]);
  assert.deepEqual(ids('LLaMa','download'),['llama2','llama31']);
  assert.deepEqual(ids('Mixtral 8x7B'),['mixtral']);
  assert.deepEqual(ids('GPT‑4'),['gpt4','gpt4o']);
  assert.deepEqual(ids('中文 双语'),['chatglm']);
  assert.deepEqual(ids('Qwen3.8'),['qwen38']);
  assert.deepEqual(ids('....'),[]);
  assert.equal(ids('','download').length,22);
});

test('固定计算预算与 Gopher 的历史训练量分别核对',()=>{
  assert.deepEqual([70,140,280].map(tokensAtBudget),[1400,700,350]);
  assert.match(models.get('gopher').change,/300B/);
  for (let n=70;n<=280;n+=10) {
    const flops=6*n*1e9*tokensAtBudget(n)*1e9;
    assert.ok(Math.abs(flops/5.88e23-1)<1e-12);
  }
  for (const n of [0,-1,NaN,Infinity]) assert.throws(()=>tokensAtBudget(n),RangeError);
});

test('稀疏模型容量用总量计，逐词激活量用于计算占比',()=>{
  const expected={mixtral:[94,13],v3:[1342,37],qwen3:[470,22],qwen35:[794,17],v4flash:[568,13]};
  assert.deepEqual(entries.filter(e=>e.parameters).map(e=>e.id),Object.keys(expected));
  for (const [id,[gb,active]] of Object.entries(expected)){
    const result=storage(models.get(id).parameters);
    assert.equal(result.gb,gb);
    assert.equal(result.share,active/(gb/2));
  }
  for(const p of [[0,0],[10,-1],[10,11],[Infinity,1]]) assert.throws(()=>storage(p),RangeError);
});

test('专题六道独立题与主线分开，题面数字不读取滑块数值',()=>{
  const html=fs.readFileSync(path.resolve(__dirname,'../llm-history.html'),'utf8');
  assert.match(html,/data-chapter="0.llm-history"/);
  assert.ok(!catalog['0.llm-history']);
  const keys=Object.fromEntries(Array.from(html.matchAll(/<form [^>]+id="history-([^"]+)" data-answer="([^"]+)"/g),m=>[m[1],m[2]]));
  assert.deepEqual(keys,{context:'example',access:'check',training:String(80*300/40),capacity:String(120*2),reason:'cold',receipt:'verify'});
});
