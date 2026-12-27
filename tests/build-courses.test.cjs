'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const {spawnSync} = require('node:child_process');
const make = require('../labs/from_zero/start.cjs');
const P = require('../assets/small-recommender-project-core.js');
const A = require('../assets/recommender-assistant-project-core.js');
const radio = make('radio'), agent = make('agent');
const ids = list => list.map(x => x.id);
const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-9, a+' vs '+b);

for (const book of [radio,agent]) {
  const {name, steps, initial} = book;
  test(name+' · 起步失败、逐课跟写和整个文件的检查结果一致', () => {
    const drafts = [...initial];
    const run = (n, repaired = false) => vm.runInNewContext(book.source(drafts, repaired ? n : undefined) +
      '\ncheck('+(n || '')+')', {}, {timeout:2000});
    for (let i = 0; i < steps.length; i++) {
      assert.throws(() => run(i+1), new RegExp('第 '+(i+1)+' 课'));
      drafts[i] = steps[i].answer;
      assert.match(run(i+1), /通过/);
      assert.match(run(i+1, true), /通过/);
    }
    assert.equal(run().split('\n').length, steps.length);
    drafts[0] = initial[0];
    assert.throws(() => run(), /第 1 课/);
    assert.match(run(steps.length,true), /通过/);
    assert.throws(() => run(steps.length + 1), /课号/);
  });
  test(name+' · 空目录生成、禁止覆盖、独立执行和检查', () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(),'learning-lab-build-'));
    const dir = path.join(temp,'my project');
    const cli = (...args) => spawnSync(process.execPath,args,{cwd:temp,encoding:'utf8',timeout:5000});
    const init = () => cli(require.resolve('../labs/from_zero/start.cjs'),name,dir);
    try {
      assert.equal(init().status,0);
      const work = path.join(dir,name+'.cjs'), reference = path.join(dir,'answer.cjs');
      assert.equal(cli(work,'start').status,0);
      assert.notEqual(cli(work,'check','1').status,0);
      assert.notEqual(cli(reference,'check','oops').status,0);
      const checked = cli(reference,'check');
      assert.equal(checked.status,0,checked.stderr);
      assert.equal(checked.stdout.trim().split('\n').length,steps.length);
      assert.match(cli(reference).stdout, name === 'radio' ? /0\.693426/ : /LC-C/);
      fs.writeFileSync(work,'已有草稿');
      assert.notEqual(init().status,0);
      assert.equal(fs.readFileSync(work,'utf8'),'已有草稿');
      assert.doesNotMatch(book.source(),/\/Users\/|\/home\/|https?:\/\//);
      assert.doesNotMatch(book.download(),/\/Users\/|\/home\//);
      // 唯一允许的地址是手动执行 serve 后打印的本机入口。
      assert.deepEqual(book.download().match(/https?:\/\/[^'"]*/g) || [],
        name === 'radio' ? ['http://127.0.0.1:'] : []);
    } finally { fs.rmSync(temp,{recursive:true,force:true}); }
  });
}

test('电台 · 原始时间戳还原 P.01 标签，泄漏与无正例单列', () => {
  const {app:a,data} = radio;
  const clean = a.train(), leak = a.train([],true);
  assert.deepEqual(clean.R,P.source().R);
  assert.deepEqual(clean.rows.map(x => x.y), P.EXPOSURES.map(x => x.y));
  assert.ok(data.exposures.every(e => !Object.hasOwn(e,'y')));
  assert.deepEqual(a.snapshot(data.history,31).hot, [2,3,1,2,3,2,1,2]);
  assert.equal(a.samples(data.exposures.map(r=>({...r,knownAt:22})),26).length,0);
  assert.deepEqual(leak.R[0],[1,1,1,0,1,0,0,0]);
  assert.notDeepEqual(clean.w,leak.w);
  for (const req of P.REQUESTS) {
    assert.equal(a.evaluate(clean,req.id,{now:49}).metric,null);
    assert.equal(a.evaluate(leak,req.id).metric,null);
    const {all,metric,list} = a.evaluate(clean,req.id);
    assert.deepEqual(all.map(r => r.y),req.exposures.map(e => e.y));
    const gold = new Set(req.positive.map(id=>id.slice(-1)));
    const expected = P.metrics(ids(list).map(x => 'P01-'+x),req.positive);
    assert.equal(metric.recall, expected.recall);
    assert.equal(metric.ndcg, expected.ndcg);
    if (!gold.size) { assert.equal(metric.auc,null); continue; }
    // Rank-sum AUC with average ranks for ties, independent of the pair-count implementation.
    const scores = all.map(r => r.score);
    const ranks = all.filter(r => gold.has(r.id)).map(r => 1 + scores.filter(s => s < r.score).length +
      (scores.filter(s => s === r.score).length-1)/2);
    const n = ranks.length;
    close(metric.auc,(ranks.reduce((x,y) => x+y,0)-n*(n+1)/2)/(n*(all.length-n)));
  }
  assert.deepEqual(ids(a.evaluate(clean,'Qcold').list),['B','A','D']);
  assert.throws(() => a.fit([]), /成熟/);
});

test('电台 · 手算 U1 × C，独立按行累加梯度，核对三路与位置效应', () => {
  const {app:a} = radio;
  const state = a.train(), sample = state.rows[2];
  const expected = [1,1/Math.sqrt(6),1/Math.sqrt(2),0.5,1/6];
  expected.forEach((v,i) => close(sample.x[i],v));
  const w = Array(5).fill(0);
  for(let step=0;step<200;step++) {
    const old = w.slice();
    for (const {x,y} of state.rows) {
      const z = old.reduce((v,n,i) => v + n*x[i],0);
      const p = (1+Math.tanh(z/2))/2;
      for(let i=0;i<5;i++) w[i] += (y-p)*x[i]/96;
    }
  }
  state.w.forEach((v,i) => close(v,w[i]));
  const q = opt => a.evaluate(state,'Q1',opt);
  assert.deepEqual(Object.values(q().lanes).map(l => ids(l.slice(0,4)).join('')),['BDAC','DCGE','ABCD']);
  assert.deepEqual(ids(q().list),['G','E','C']);
  close(q().list[2].value,0.19119398109675073);
  assert.deepEqual(ids(q({penalty:0}).list),['G','C','A']);
  assert.deepEqual(ids(q({width:3}).list),['G','C','D']);
  assert.equal(q({width:3}).metric.recall,0.5);
  for (const penalty of [0,0.08,0.4]) {
    const missed = q({penalty,dropE:true});
    assert.ok(!ids(missed.list).includes('E') && missed.metric.recall <= 0.5);
  }
  const other = a.evaluate(state,'Q3');
  assert.equal(other.metric.auc,1);
  assert.equal(other.metric.recall,0);
  assert.equal(other.ranked.some(r=>['D','G'].includes(r.id)),false);
});

test('电台 · 当前页外拒绝、重复只记一次、训练不污染固定评测', () => {
  const {app:a} = radio;
  const service = a.service(), old = service.view();
  assert.throws(() => service.click('B'),/曝光/);
  service.click('C'); service.click('C');
  assert.equal(old.page.length,3);
  assert.deepEqual(a.samples(old.page,66).map(x=>x.y),[0,0,1]);
  const next = service.next();
  assert.equal(next.count,51);
  assert.deepEqual(next.w,a.train(a.samples(old.page,66)).w);
  assert.equal(service.next().count,54);
  assert.equal(a.service().view().count,48);
});

test('助手 · 独立比较 P.03 全部 12 个任务，回放原始动作文本', () => {
  const {app:a,data} = agent;
  const saved = require('../labs/capstone_assistant/evidence/q01-recording.json');
  assert.deepEqual(data.responses,saved.responses.map(r=>r.raw));
  assert.deepEqual(a.run('Q01',{model:a.replay}),a.run());
  assert.throws(() => a.run('Q02',{model:a.replay}),/回放/);
  assert.throws(() => a.run('Q01',{total:-1}),/总时长/);
  for(const task of A.TASKS){
    const id=task.id, r=a.run(id);
    const old=A.run({taskId:id,maxPoints:task.maxPoints,maxCalls:task.maxCalls});
    assert.equal(r.result?.kind,old.output?.kind,id);
    assert.deepEqual(ids(r.result?.items || []),ids(old.output?.items || []),id);
    assert.equal(r.ledger.length,old.calls,id);
    assert.equal(r.points,old.toolCost+old.guardCost,id);
    assert.equal(a.judge(id,r),['Q10','Q12'].includes(id)?'失败':['Q07','Q08'].includes(id)?'合理拒答':'交付');
  }
});

test('助手 · 对照独立列举的可行组合和每个时长边界', () => {
  const a = agent.app;
  for (let total=0; total<=55; total++) {
    const r = a.run('Q01',{total});
    const best = [[42,19.4,'AC'],[34,17.7,'AD'],[36,11.8,'CB'],[28,10.1,'DB'],[40,15.5,'CD']]
      .filter(([minutes])=>minutes<=total).sort((x,y)=>y[1]-x[1])[0];
    assert.equal(ids(r.result.items).map(id=>id.slice(-1)).join(''),best?.[2] || '');
    assert.equal(a.judge('Q01',r,total),'交付');
    assert.equal(a.judge('Q01',r),'失败');
  }
});

test('助手 · 允许合法换序，越权、错回执、假引用、错结论不得交付', () => {
  const a = agent.app;
  const catalogFirst = (messages,menu) => JSON.stringify({action:menu.at(-1)});
  const ordered = a.run('Q01',{model:catalogFirst});
  assert.deepEqual(ordered.ledger.map(x=>x.tool),['catalog','details','policy']);
  assert.equal(a.judge('Q01',ordered),'交付');
  assert.equal(a.judge('Q07',a.run('Q07',{model:catalogFirst})),'合理拒答');
  for (const raw of ['{"action":"details"}','{"action":"finish"}','{"action":"catalog","args":{}}','null']) {
    const report = a.run('Q01',{model:()=>raw});
    assert.equal(report.ledger.length,0);
    assert.equal(a.judge('Q01',report),'失败');
  }
  for(const change of [r=>r.id='Q02',r=>r.points=0,r=>r.result.items[0].score=NaN,
    r=>r.result.items.reverse(), r=>r.result.items[0].title='另一节课',r=>r.result.items[0].evidence.pop(),
    r=>r.result.items[0].evidence[3].callId='假编号',r=>r.result.items[0].evidence[2].value=0,
    r=>r.ledger[1].args.topic='music',r=>r.ledger[0].output.at=39,r=>r.ledger.splice(1,1),
    r=>r.ledger[0].requestId='wrong',r=>r.result={kind:'insufficient',items:[]},r=>r.result=null]) {
    const r=a.run(); change(r);
    assert.equal(a.judge('Q01',r),'失败',String(change));
  }
  const bad=a.run('Q07'); bad.result.items.push({id:'LC-A'});
  assert.equal(a.judge('Q07',bad),'失败');
  assert.equal(a.run('Q03').result.items[0].evidence[2].callId,'Q03@p03:call-4');
  assert.equal(a.run('Q12').result,null);
});

test('电台 · 导出程序监听本机，刷新不增曝光、跨屏点击与重复结算被拒绝', async () => {
  const {spawn} = require('node:child_process');
  const {once} = require('node:events');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'radio-web-'));
  const file = path.join(temp,'radio.cjs');
  fs.writeFileSync(file,radio.download());
  const child = spawn(process.execPath,[file,'serve'],{cwd:temp,stdio:['ignore','pipe','inherit']});
  try {
    const [line] = await once(child.stdout,'data',{signal:AbortSignal.timeout(5000)});
    const base = line.toString().trim();
    assert.match(base,/^http:\/\/127\.0\.0\.1:\d+\/$/);
    const feed = async () => (await fetch(base+'feed')).json();
    const post = async url => (await fetch(base+url,{method:'POST',redirect:'manual'})).status;
    const first = await feed();
    assert.equal(first.count,48);
    assert.match(await (await fetch(base)).text(),/60-C/);
    assert.deepEqual(await feed(),first);
    const foreign = await fetch(base+'click/60-C',{
      method:'POST', headers:{Origin:'https://example.invalid'}, redirect:'manual'
    });
    assert.equal(foreign.status,403);
    assert.deepEqual(await feed(),first);
    assert.equal(await post('click/60-B'),409);
    assert.equal(await post('click/60-C'),303);
    assert.equal(await post('click/60-C'),303);
    assert.deepEqual((await feed()).page.map(r=>r.eventAt),[null,null,61]);
    assert.equal(await post('next/60'),303);
    assert.equal(await post('click/60-C'),409);
    assert.equal(await post('next/60'),409);
    assert.equal((await feed()).count,51);
  } finally {
    if (child.exitCode === null) { const ended = once(child,'exit'); child.kill(); await ended; }
    fs.rmSync(temp,{recursive:true,force:true});
  }
});
