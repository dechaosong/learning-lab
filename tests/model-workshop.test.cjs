'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {spawnSync}=require('node:child_process');
const plan=require('../labs/model_workshop/program.js');
const kit=require('../labs/model_workshop/kit.js')(plan,require('../labs/model_workshop/app.js'),require('../labs/from_zero/run-practice.js'));
const m=Object.fromEntries(plan().stages.flatMap(([,fns])=>fns.map(f=>[f.name,f])));
const near=(a,b,eps=1e-10)=>assert.ok(Math.abs(a-b)<eps,a+' vs '+b);
const clone=x=>JSON.parse(JSON.stringify(x));
const d=m.corpus(m.sample());
const execute=(source,n,final=false)=>{
  let sent;
  vm.runInNewContext(kit.worker(source,kit.checks(n,final)),{postMessage:value=>{sent=value;}},{timeout:3000});
  return sent;
};

test('信号灯 · 只从训练集编号，禁止串句、重叠、保留字符和未登录字',()=>{
  assert.deepEqual(d.vocab,['^','$','红','灯','停','绿','行','旗','看']);
  assert.equal(d.train.flat().length-d.train.length,26);
  assert.equal(d.dev.flat().length-d.dev.length,10);
  assert.deepEqual(m.corpus({train:'花🌷\r\n灯',dev:'🌷灯'}).dev,[[0,3,4,1]]);
  for (const train of ['','灯 绿','灯\n灯','灯\n\n绿灯','^绿','灯$','红灯红灯红灯红','红灯\n看红旗停'])
    assert.throws(()=>m.corpus({...m.sample(),train}));
  assert.throws(()=>m.corpus({...m.sample(),dev:'绿灯停\n绿灯行'}),/重复/);
  assert.throws(()=>m.corpus({...m.sample(),dev:'黄灯停'}),/黄/);
  assert.deepEqual(m.bigram(d,3),[1,1,1,1,3,1,3,1,1].map(x=>x/13));
  assert.deepEqual(m.bigram(d,1),Array(9).fill(1/9));
});

test('信号灯 · 手算缩放与读出，非均匀可见前缀没有未来信息',()=>{
  const out=m.attend([2,0,0,2],[[1,1,1,0],[1,0,0,1]],[[1,0],[0,2]]);
  near(out.context[0],1/(1+Math.E));near(out.context[1],2*Math.E/(1+Math.E));
  const net=m.init(9), rows=m.forward(net,[0,2,3]);
  assert.equal(Object.values(net).flat(2).length,180);
  assert.deepEqual(m.forward(net,[0,2,3,6,4]).slice(0,3),rows);
  rows.forEach((row,t)=>{
    assert.equal(row.a.length,t+1);
    near(row.a.reduce((a,b)=>a+b),1);
    near(row.p.reduce((a,b)=>a+b),1);
  });
  near(rows.at(-1).p[4],0.19187554525808628);
  assert.deepEqual(m.softmax([10000,10000,-10000]),[0.5,0.5,0]);
});

test('信号灯 · 重复字与变长句，每个可训练参数都核对中心差分',()=>{
  const net=m.init(6,9), g=m.zeros(net), docs=[[0,3,4,3,1],[0,5,1],[0,5,3,4,2,4,2,1]];
  // Mean over tokens, computed independently of the log-sum-exp implementation.
  const values=docs.flatMap(doc=>m.forward(net,doc.slice(0,-1)).map((row,i)=>-Math.log(row.p[doc[i+1]])));
  near(m.loss(net,docs,g),values.reduce((a,b)=>a+b)/13);
  for (const [name,matrix] of Object.entries(net)) for (const [i,row] of matrix.entries()) {
    row.forEach((v,j)=>{
      const eps=1e-5;
      row[j]=v+eps; const plus=m.loss(net,docs);
      row[j]=v-eps; const minus=m.loss(net,docs);
      row[j]=v;
      near(g[name][i][j],(plus-minus)/(2*eps),1e-8);
    });
  }
  const trained=clone(net);
  m.train(trained,docs,1,0.35);
  for (const key of Object.keys(net)) net[key].forEach((row,i)=>{
    row.forEach((v,j)=>near(trained[key][i][j],v-0.35*g[key][i][j]));
  });
});

test('信号灯 · 训练更久可以使验证恶化，给定同样前缀与种子可复现',()=>{
  const a=m.run({steps:40}), b=m.run({steps:80});
  near(a.after,1.1039514895609936);near(b.after,1.1714819602077502);
  assert.ok(a.after<b.after && a.history.at(-1)>b.history.at(-1));
  near(b.history.at(-1),0.44802027127688776);
  assert.equal(b.result.text,'红灯停');assert.equal(b.result.stop,'句尾');
  const green=m.run({state:b.checkpoint,steps:0,prompt:'绿灯'});
  assert.equal(green.result.text,'绿灯行');assert.deepEqual(green.base,b.base);
  assert.ok(green.p[6]>green.p[4] && b.p[4]>b.p[6]);
  const uniform=m.zeros(b.checkpoint.net);
  assert.deepEqual(m.generate(uniform,d.vocab,'红灯',1,18),
    {text:'红灯红看红灯停',trace:['红','看','红','灯','停'],stop:'位置用尽'});
  for (const x of [{seed:-1},{temperature:-0.5},{steps:1.5},{steps:161},{rate:0},{rate:0.51},{prompt:'红灯红灯红灯红'}])
    assert.throws(()=>m.run({steps:0,...x}));
});

test('信号灯 · 恢复的精确边界、错误状态和验证集隔离',()=>{
  const a=m.run({steps:8}), saved=clone(a.checkpoint);
  const b=m.run({state:saved,steps:7}), c=m.run({steps:15});
  assert.deepEqual(saved,a.checkpoint);assert.deepEqual(b.checkpoint,c.checkpoint);
  assert.deepEqual(b.history,c.history.slice(8));assert.deepEqual(b.result,c.result);
  const changed=m.run({steps:8,dev:'绿旗红\n灯停'});
  assert.deepEqual(changed.history,a.history);assert.deepEqual(changed.checkpoint.net,a.checkpoint.net);
  assert.throws(()=>m.run({state:saved,dev:'绿旗红\n灯停'}));
  for (const corrupt of [
    x=>x.net.P.pop(), x=>delete x.net.E, x=>x.net.S=[], x=>x.net.K[2].pop(),
    x=>x.net.V[0][0]=NaN,x=>x.net.V[0][0]=11,x=>x.version='lamp-2',x=>x.step=-1,
    x=>x.data.vocab.reverse(),x=>x.rate=0.25
  ]) {
    const state=clone(saved);corrupt(state);
    assert.throws(()=>m.run({state,steps:0}));
    assert.deepEqual(saved,a.checkpoint);
  }
});

test('信号灯 · 新任务只改输出层，增量概率等于完整重算',()=>{
  const net=m.run().checkpoint.net, base=clone(net), docs=[[0,2,3,2,1],[0,5,3,5,1]];
  m.adapt(net,docs,20,0.4);
  for (const k of Object.keys(net)) if (k!=='O') assert.deepEqual(net[k],base[k]);
  near(m.loss(net,docs),0.23476709584538868);
  near(m.loss(net,d.dev),2.4771452651124832);
  assert.equal(m.generate(net,d.vocab,'红灯',0,18).text,'红灯红');
  for (const seq of [[0,2,3],[0,5,3],[0,7,5,2,3,5,4]]) {
    const feed=m.cached(net);
    for (let t=0;t<seq.length;t++) {
      const p=m.forward(net,seq.slice(0,t+1)).at(-1).p;
      assert.deepEqual(feed(seq[t]),p);
    }
  }
});

test('信号灯 · 起步代码须补齐，逐章验收不提供后续函数',()=>{
  for (let n=1;n<=10;n++) {
    assert.equal(execute(kit.reference(n-1),n).ok,false);
    assert.equal(execute(kit.reference(n-1)+'\n'+kit.lessons[n-1].starter,n).ok,false);
    const pass=execute(kit.reference(n),n,n>=9);
    assert.ok(pass.ok,pass.text);
    assert.equal(pass.text.match(/✓/g).length,n+Number(n>=9));
  }
  const old=kit.reference(9);
  const bad=old.replace('const target = ids[t+1]', 'const target = ids[t]');
  assert.match(execute(bad,9,true).text,/第 7 章/);
  assert.doesNotMatch(kit.page('const note="</script><b>unexpected</b>"',false),/<b>unexpected/);
});

test('信号灯 · 从空目录到检查器、换数据验收和可独立运行的网页及 CLI',t=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'model-course-'));
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  const script=path.resolve(__dirname,'../labs/model_workshop/create.cjs');
  const dir=path.join(temp,'model');
  const run=(cwd,...args)=>spawnSync(process.execPath,args,{cwd,encoding:'utf8',timeout:12000});
  assert.equal(run(temp,script,dir).status,0);
  assert.notEqual(run(temp,script,dir).status,0);
  const file=path.join(dir,'main.js');
  assert.equal(fs.readFileSync(file,'utf8'),'');
  assert.match(run(dir,'check.cjs','1').stderr,/not defined/);
  for (const [i,stage] of kit.lessons.entries()) {
    fs.appendFileSync(file,stage.solution+'\n\n');
    const r=run(dir,'check.cjs',String(i+1));
    assert.equal(r.status,0,r.stderr);
    if (i===8 || i===9) {
      const extra=i===9?'+':'', destination='dist'+i;
      const check=run(dir,'check.cjs','exam'+extra);
      assert.match(check.stdout,/毕业任务 ✓/);
      const build=run(dir,'check.cjs','build'+extra,destination);
      assert.equal(build.status,0,build.stderr);
      assert.notEqual(run(dir,'check.cjs','build'+extra,destination).status,0);
      const html=fs.readFileSync(path.join(dir,destination,'index.html'),'utf8');
      assert.equal(html,kit.page(fs.readFileSync(file,'utf8'),i===9));
      assert.doesNotMatch(html,/<script\s+src=/);
      const app=run(dir,destination+'/app.cjs','input.json');
      assert.equal(app.status,0,app.stderr);
      assert.equal(JSON.parse(app.stdout).result.text,'绿灯行');
    }
  }
});
