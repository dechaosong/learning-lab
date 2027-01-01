'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const {once} = require('node:events');
const {loadModel, infer, compare, measure, exercises} = require('../assets/model-extension.js');
const {loadFile, createService} = require('../labs/model_workshop/serve.cjs');
const {program} = require('../assets/project-extension.js');
const lessons = require('../labs/model_workshop/program.js')();
const {run, cached, encode, generate, forward} = Object.fromEntries(
  lessons.stages.flatMap(([, functions]) => functions.map(fn => [fn.name, fn]))
);
const model = loadModel();

test('lamp generation counts predictions including EOS, never feeds back the last output', () => {
  const a = compare(model, '红灯', 7, 256);
  assert.equal(a.full.text, '红灯停');
  assert.equal(a.cache.text, '红灯停');
  assert.deepEqual(a.full.steps.map(s => [s.prefix,s.token,s.rows]), [['^红灯','停',3],['^红灯停','$',4]]);
  assert.deepEqual(a.cache.steps.map(s => s.rows), [3,1]);
  assert.deepEqual(a.gaps, [0,0]);
  assert.deepEqual([a.same,a.full.rows,a.cache.rows,a.peak,a.fits], [true,7,4,256,true]);
  const b = compare(model, '绿灯', 7, 255);
  assert.equal(b.cache.text, '绿灯行');
  assert.equal(b.fits, false);
  for (const [prompt,limit,stop,rows] of [
    ['红灯',1,'达到生成上限',3],['红灯停',7,'句尾',4],['红灯红灯红灯',7,'位置用尽',7]
  ]) {
    const {full,cache} = compare(model, prompt, limit, 0);
    assert.equal(full.stop, stop);
    assert.equal(cache.stop, stop);
    assert.equal(full.rows, rows);
    assert.equal(cache.rows, rows);
  }
});

test('both paths match chapter 8 decoding and chapter 10 probabilities at each actual prefix', () => {
  for (const prompt of ['', ...model.data.vocab.slice(2), '红旗','看绿灯','看红旗停','行行行行行行']) {
    const expected = generate(model.net, model.data.vocab, prompt, 0, 18);
    const {full,cache,same,gaps} = compare(model,prompt,7,448);
    assert.ok(same && gaps.every(d => d === 0));
    assert.equal(cache.text,expected.text);
    assert.equal(cache.stop,expected.stop);
    assert.deepEqual(cache.steps.map(s => s.token),expected.trace);
    const next = cached(model.net);
    const ids = [0,...encode(model.data.vocab,prompt)];
    let probabilities = ids.map(next).at(-1);
    for (const [i,step] of cache.steps.entries()) {
      assert.deepEqual(step.p,probabilities);
      assert.deepEqual(full.steps[i].p,forward(model.net,ids).at(-1).p);
      if (i + 1 < cache.steps.length) {
        const id = model.data.vocab.indexOf(step.token);
        ids.push(id);
        probabilities = next(id);
      }
    }
  }
});

test('bad controls are rejected and measured times never imply a required speedup', () => {
  assert.throws(() => compare(model,'蓝灯',7,256),/训练词表/);
  assert.throws(() => compare(model,'红灯红灯红灯红',7,256),/6/);
  for (const x of [0,-1,1.5,'7',8,NaN]) assert.throws(() => compare(model,'',x,256),/上限/);
  for (const x of [449,-1,1.5,'0',NaN]) assert.throws(() => compare(model,'',1,x),/预算/);
  const time = measure(model,'看',7);
  for (const ms of [time.full,time.cache]) assert.ok(Number.isFinite(ms) && ms >= 0);
});

test('actual workshop JSON with a different vocabulary resumes without updates and rejects broken files', t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'model-extension-'));
  t.after(() => fs.rmSync(temp,{recursive:true,force:true}));
  const config = {train:'风起船行\n风停船停\n风起舟行\n风停舟停',dev:'舟停\n船行',
    prompt:'风起',steps:8,rate:0.25,temperature:0,seed:3};
  const {checkpoint:state,result} = run(config);
  const file = path.join(temp,'boat.json');
  fs.writeFileSync(file,JSON.stringify({config,state}));
  const loaded = loadFile(file);
  assert.deepEqual(loaded,state);
  assert.equal(infer(loaded,'风起',7,'cache').text,result.text);
  assert.throws(() => infer(loaded,'红灯',7,'cache'),/训练词表/);
  assert.throws(() => loadModel({state}),/完整 JSON/);
  assert.throws(() => loadModel({config,state:{...state,version:'other'}}),/版本/);
  state.net.K[1].pop();
  assert.throws(() => loadModel({config,state}),/坏矩阵 K/);
  fs.writeFileSync(file,' '.repeat(131073));
  assert.throws(() => loadFile(file),/128 KiB/);
});

test('loopback POST uses the loaded model, validates requests and isolates successive caches', async t => {
  const server = createService(model);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const {address:host,port} = server.address();
  function request(input, headers = {}, path = '/generate', method = 'POST') {
    return new Promise((resolve,reject) => {
      const req = http.request({host,port,path,method,headers:{'Content-Type':'application/json',...headers}}, res => {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', chunk => { raw += chunk; });
        res.on('end',() => resolve({status:res.statusCode,data:JSON.parse(raw)}));
      });
      req.on('error',reject);
      req.end(typeof input === 'string' ? input : JSON.stringify(input));
    });
  }
  const first = await request({prompt:'红灯'});
  assert.deepEqual(first,{status:200,data:{step:80,mode:'cache',text:'红灯停',tokens:['停','$'],stop:'句尾',rows:4}});
  assert.equal((await request({prompt:'绿灯',mode:'full'})).data.rows,7);
  assert.equal((await request({prompt:'绿灯',limit:1})).data.text,'绿灯行');
  for (const input of ['{',null,{},[],{prompt:'蓝灯'},{prompt:'红',limit:8},{prompt:'灯',mode:'bad'},{prompt:'',steps:1}])
    assert.equal((await request(input)).status,400);
  assert.equal((await request('灯'.repeat(350))).status,413);
  assert.equal((await request('',{'Content-Type':'text/plain'})).status,415);
  assert.equal((await request('',{Origin:'null'})).status,403);
  assert.equal((await request('',{Host:'example.invalid'})).status,403);
  assert.equal((await request('',{},'/')).status,404);
  assert.equal((await request('',{},'/generate','GET')).status,405);
  assert.deepEqual(await request({prompt:'红灯'}),first);
});

test('both coding exercises accept their references and reject starters and off-by-one solutions', () => {
  const wrong = [
    'function countRows(p,n){return {full:n*p+n*(n-1)/2,cache:p+n}}',
    'function admit(p,limit,bytes){return Math.min(7,p+limit-1)*64 < bytes}'
  ];
  assert.equal(exercises.length,2);
  for (const [i,task] of exercises.entries()) {
    function grade(code) {
      let response;
      new Function('postMessage',program(code,task.check))(value => { response=value; });
      return response.ok;
    }
    assert.equal(grade(task.reference),true);
    assert.equal(grade(task.starter),false);
    assert.equal(grade(wrong[i]),false);
  }
});
