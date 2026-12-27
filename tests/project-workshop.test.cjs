'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const create = require('../labs/from_zero/create-project.cjs');
const api = name=>Object.fromEntries(require('../labs/from_zero/'+name+'.js')()
  .flatMap(([group])=>group.map(fn=>[fn.name,fn])));
const station = api('station'), mentor = api('mentor');
const close = (a,b)=>assert.ok(Math.abs(a-b)<1e-9, a+' ≠ '+b);

for (const name of ['station','mentor']) {
  test(name+' starts empty, checks cumulative code, runs the transfer task and builds outside the repo',t=>{
    const temp=fs.mkdtempSync(path.join(os.tmpdir(),'learning-lab-workshop-'));
    t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
    const run=(cwd,...args)=>spawnSync(process.execPath,args,{cwd,encoding:'utf8',timeout:12000});
    const script=require.resolve('../labs/from_zero/create-project.cjs');
    const dir=path.join(temp,name);
    assert.equal(run(temp,script,name,dir).status,0);
    const kit=create(name), file=path.join(dir,'main.js');
    assert.equal(fs.readFileSync(file,'utf8'),'');
    assert.match(run(dir,'check.cjs','1').stderr,/not defined/);
    assert.equal(kit.stages.length,9);
    for (const [i,unit] of kit.stages.entries()) {
      // The next unit cannot be satisfied by an automatically injected solution.
      if (i) assert.notEqual(run(dir,'check.cjs',String(i+1)).status,0);
      fs.appendFileSync(file,unit.solution+'\n\n');
      const p=run(dir,'check.cjs',String(i+1));
      assert.equal(p.status,0,p.stderr);
      assert.equal(p.stdout.match(/✓/g).length,i+1);
    }
    assert.equal(fs.readFileSync(file,'utf8').trim(),kit.reference);
    const exam=run(dir,'check.cjs','exam');
    assert.equal(exam.status,0,exam.stderr);
    assert.match(exam.stdout,/毕业任务 ✓/);
    assert.equal(run(dir,'check.cjs','build').status,0);
    assert.notEqual(run(dir,'check.cjs','build').status,0);
    assert.notEqual(run(temp,script,name,dir).status,0);
    const html=fs.readFileSync(path.join(dir,'dist','index.html'),'utf8');
    assert.equal(html,kit.html(fs.readFileSync(file,'utf8')));
    assert.doesNotMatch(html,/<script\s+src=/);
    assert.doesNotMatch(kit.html('const tag="</script><p>unexpected</p>"'),/<p>unexpected/);
    const input=name==='station'?{user:'U2'}:{text:'摄影课，总共28分钟'};
    fs.writeFileSync(path.join(dir,'input.json'),JSON.stringify(input));
    const result=run(dir,'dist/app.cjs','input.json');
    assert.equal(result.status,0,result.stderr);
    const actual=JSON.parse(result.stdout);
    if (name==='station') assert.deepEqual(actual.receipt.ids,['E','B','H']);
    else assert.deepEqual(actual.report.result.items.map(r=>r.id),['J','H']);
    fs.writeFileSync(file,kit.stages.slice(1).map(x=>x.solution).join('\n'));
    assert.match(run(dir,'check.cjs','9').stderr,/第 1 章/);
  });
}

test('station uses simultaneous factor updates, smoothed history and a batch gradient',()=>{
  const s=station;
  const model=s.factors([{user:'p',id:'q',y:0}],1);
  for (let d=0;d<4;d++) {
    const before=Math.sin(d+1)/5;
    close(model.people.get('p')[d],before*(1-0.0012));
    close(model.shows.get('q')[d],-0.06*before);
  }
  const items=['A','B'].map(id=>({id,title:id,topic:'新',text:'一段文字'}));
  const events=[{at:10,user:'p',id:'B',y:1},{at:30,user:'p',id:'A',y:0}];
  const [r]=s.training(items,events);
  assert.equal(r.at,30);
  assert.deepEqual(r.x,[1,0.5,2/3,0.5]);
  const rows=[{x:[1,1,0,1],y:1},{x:[1,0,0,0],y:0}];
  const next=s.fit(rows,2);
  const p=1/(1+Math.exp(-0.4));
  close(next[0],0.4*(0.5-p));
  close(next[1],0.2+0.4*(1-p));
  assert.equal(next[2],0);
  close(next[3],next[1]);
});

test('station separates fitting from the held-out wave and verifies per-list gains by hand',()=>{
  const {items,events}=station.sample();
  const flip=events.map(e=>e.at===3?{...e,y:1-e.y}:e);
  const before=station.training(items,events), after=station.training(items,flip);
  assert.deepEqual(before.map(r=>r.x),after.map(r=>r.x));
  assert.notDeepEqual(station.fit(before),station.fit(after));
  const r=station.evaluate({items,events},3,4,0.08);
  // U1..U11 respectively. The top-three positions with a true click can be counted on paper.
  const hitRanks=[[3],[3],[3],[2,3],[2],[3],[1],[1],[3],[],[2]];
  assert.equal(r.empty,1);
  assert.equal(r.rows.length,11);
  const gain=[0,1,1/Math.log2(3),0.5];
  for (const [i,x] of r.rows.entries()) {
    assert.equal(x.user,'U'+(i+1));
    assert.equal(x.covered,i<9?1:0.5);
    assert.equal(x.final.recall,hitRanks[i].length/2);
    close(x.final.ndcg,hitRanks[i].reduce((v,k)=>v+gain[k],0)/(gain[1]+gain[2]));
  }
  const mean=(report,f)=>report.rows.reduce((sum,row)=>sum+f(row),0)/11;
  close(mean(r,x=>x.hot.recall),3/22);
  close(mean(r,x=>x.final.ndcg),0.3842085805028106);
  const wide=station.evaluate({items,events},3,8,0.08);
  close(mean(wide,x=>x.covered),1);
  close(mean(wide,x=>x.final.recall),0.5);
  close(mean(station.evaluate({items,events},3,4,0.4),x=>x.final.recall),10/22);
  const sparse=station.evaluate({items,events},3,1,0);
  assert.ok(sparse.rows.every(x=>x.final.recall<=x.covered));
  assert.equal(station.metrics([],new Set()),null);
});

test('station records exactly one label per visible item, and never reuses a receipt',()=>{
  const r=station.run();
  assert.deepEqual(r.receipt,{user:'U1',at:4,ids:['A','J','G']});
  assert.deepEqual(r.feed[0].x.slice(2),[9/14,10/38]);
  const input={data:r.data,receipt:r.receipt,clicked:['A','A']};
  const updated=station.run(input);
  assert.deepEqual(updated.receipt.ids,['A','D','J']);
  assert.equal(updated.data.events.length,435);
  assert.deepEqual(updated.report,r.report);
  assert.equal(updated.data.events.filter(e=>e.at===4 && e.y).length,1);
  assert.equal(station.evaluate(updated.data,4,4,0).partial,1);
  assert.throws(()=>station.run({...input,clicked:['B']}),/未展示/);
  assert.throws(()=>station.run({...input,data:updated.data}),/不符/);
  assert.throws(()=>station.run({...input,user:'U2'}),/不符/);
  assert.throws(()=>station.run({data:{items:[],events:'bad'}}),/曝光/);
  const cold=station.run({data:{items:r.data.items,events:[]},user:'未见'});
  assert.deepEqual(cold.receipt.ids,['A','B','C']);
  assert.equal(cold.cold,true);
});

test('mentor learns action probabilities, independent host rejects premature or unauthorized actions',()=>{
  const m=mentor, x=[1,1,0,0,0];
  assert.deepEqual(m.learn(0)(x).scores,{ask:0.25,search:0.25,read:0.25,finish:0.25});
  const p=m.learn()(x).scores;
  close(Object.values(p).reduce((a,b)=>a+b),1);
  assert.equal(p.search.toFixed(4),'0.9668');
  assert.equal(m.run({},m.learn(0)).grade,'失败');
  for (const raw of ['{"action":"finish"}','{"action":"read"}','{"action":"write"}',
    '{"action":"read","action":"search"}','{"action":"search","path":"A"}']) {
    const a=m.run({},()=>({raw}));
    assert.equal(a.grade,'失败');
    assert.equal(a.report.spent,0);
  }
  assert.throws(()=>m.accepted({error:'timeout',call:5},{call:1}),/错配/);
});

test('mentor respects joint budgets, follows up without modifying the original and stops on ambiguity',()=>{
  const a=mentor.run(), previous=a.report.goal;
  const ids=v=>v.report.result.items.map(r=>r.id).join('');
  assert.equal(ids(a),'AC');
  assert.equal(ids(mentor.run({text:'推荐两门数据课，每节课不超过25分钟，喜欢图解和实操'})),'AC');
  for (const [total,pair] of [[25,''],[27,''],[28,'DB'],[30,'DB'],[34,'AD'],[42,'AC']]) {
    const b=mentor.run({text:'总共'+total+'分钟',previous});
    assert.equal(ids(b),pair);
    assert.equal(b.report.goal.each,null);
    assert.equal(b.grade,'交付');
    if (!pair) assert.equal(b.report.result.why,'不同作者的两节课最少需要 28 分钟');
  }
  assert.equal(ids(mentor.run({text:'每节17分钟，总共42分钟',previous})),'DB');
  assert.deepEqual([previous.each,previous.total],[25,null]);
  for (const text of ['总共25分钟','数据和自然','摄影课 25 分钟','数据课每节0分钟','摄影课每节15分钟每节20分钟']) {
    const a=mentor.run({text});
    assert.equal(a.grade,'待澄清',text);
    assert.equal(a.report.spent,0);
  }
});

test('mentor validates the content of receipts, citations, and even a correct refusal',()=>{
  const ok=mentor.run({fault:'once'}), {data,report}=ok;
  assert.equal(ok.grade,'交付');
  assert.deepEqual(report.trace.map(s=>s.x.join('')),['11000','11110','11110','11111']);
  assert.deepEqual(report.result.items[0].source,[1,3]);
  for (const alter of [
    r=>r.result.items[0].source[1]=2,
    r=>r.result.items.reverse(),
    r=>r.result.minutes++,
    r=>r.ledger[1].rows[0].minutes++,
    r=>r.trace[0].raw='{"action":"se arch"}',
    r=>r.trace[0].turn++,
    r=>r.trace[0].raw=null,
    r=>r.ledger[0]=null
  ]) {
    const copy=structuredClone(report); alter(copy);
    assert.equal(mentor.audit(data,report.goal,copy),'失败');
  }
  for (const [fault,limit,spent] of [['once',2,2],['always',3,3],['mismatch',3,1],['',0,0]]) {
    const bad=mentor.run({fault,limit});
    assert.equal(bad.grade,'失败');
    assert.equal(bad.report.spent,spent);
    assert.deepEqual(bad.report.result.items,[]);
  }
  const copy=structuredClone(data);
  copy[2].minutes=null;
  const missing=mentor.run({data:copy});
  assert.equal(missing.grade,'合理拒答');
  assert.match(missing.report.result.why,/C/);
  missing.report.result.why='B 的时长缺失';
  assert.equal(mentor.audit(copy,missing.report.goal,missing.report),'失败');
  const none=mentor.run({text:'摄影课总共15分钟'}).report;
  none.result.why='没有时间了';
  assert.equal(mentor.audit(data,none.goal,none),'失败');
});
