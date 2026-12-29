'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {spawnSync}=require('node:child_process');
const create=require('../labs/from_zero/create-project.cjs');
const api=name=>{
  const units=require('../labs/from_zero/'+name+'.js')();
  return Object.fromEntries([...units,...units.extra].flatMap(([fns])=>fns.map(fn=>[fn.name,fn])));
};
const station=api('station'), mentor=api('mentor');
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' ≠ '+b);

test('reconstruct the catalog and separate absent, partially exposed, empty and eligible listeners',()=>{
  const data=station.sample();
  const z={id:'Z',title:'新',text:'海面',topic:'自然',from:4};
  const extra={items:data.items.concat(z),events:data.events.slice()};
  const source=structuredClone(extra);
  const three=station.historyAt(extra,3);
  assert.equal(three.past.length,12*12*2);
  assert.equal(three.cases.length,11);
  assert.deepEqual(three.empty,['U12']);
  assert.deepEqual(three.partial,[]);
  assert.deepEqual(three.items,data.items);
  assert.deepEqual(extra,source);
  assert.equal(station.investigate({data:extra,at:4}).summary,null);
  const row={at:4,user:'U1',id:'Z',y:1};
  extra.events.push(row);
  const partial=station.investigate({data:extra,at:4});
  assert.deepEqual(partial.partial,['U1']);
  assert.equal(partial.summary,null);
  for (const item of data.items) extra.events.push({...row,id:item.id,y:0});
  const four=station.investigate({data:extra,at:4});
  assert.equal(four.training,432);
  assert.equal(four.available,13);
  assert.deepEqual(four.rows[0].truth,['Z']);
  assert.deepEqual(station.investigate({data:extra}),station.investigate({data}));
  for (const from of [0,1.5,null,'4',-1]) {
    assert.throws(()=>station.historyAt({...source,items:data.items.concat({...z,from})},3),/上架/);
  }
  assert.throws(()=>station.historyAt({...source,events:[{...row,at:3}]},3),/上架前/);
  assert.throws(()=>station.historyAt({...source,events:[row,row]},3),/重复曝光/);
  assert.throws(()=>station.historyAt(data,0),/轮次/);
});

test('cosine, the maximum across all picks and deterministic tie breaking match hand examples',()=>{
  close(station.overlap([3,4],[0,7]),4/5);
  close(station.overlap([3,4],[1,0]),3/5);
  assert.equal(station.overlap([1,0],[0,0]),0);
  assert.equal(station.overlap([1,0],[-1,0]),0);
  assert.equal(station.overlap([1,0],undefined),0);
  const pool=['C','B','A'].map((id,i)=>({id,score:[0.5,0.8,0.9][i]}));
  const vec=new Map([['A',[1,0]],['B',[3,4]],['C',[0,1]]]);
  const order=lambda=>station.diversify(pool,vec,lambda).map(r=>r.id).join('');
  assert.equal(order(0.6),'ACB');
  assert.equal(order(0.7),'ABC');
  assert.equal(order(1),'ABC');
  assert.equal(order(0),'ACB');
  const picked=station.diversify(pool,vec,0.6);
  [0.54,0.30,0.16].forEach((v,i)=>close(picked[i].value,v));
  assert.equal(pool.map(x=>x.id).join(''),'CBA');
  assert.deepEqual(station.diversify([],vec,0.5),[]);
  const tie=station.diversify(['Z','Y','X','W'].map(id=>({id,score:1})),new Map(),1);
  assert.equal(tie.map(x=>x.id).join(''),'WXY');
  for (const bad of [-0.1,1.1,'1',null,NaN]) assert.throws(()=>station.diversify(pool,vec,bad),/λ/);
});

test('use independent top-three hit positions for all 11 pairs, including unchanged recall with a rank gain',()=>{
  const r=station.investigate();
  const gain=[0,1,1/Math.log2(3),1/2];
  const byPosition=hits=>hits.reduce((n,i)=>n+gain[i],0)/(gain[1]+gain[2]);
  const a=[[3],[3],[3],[2,3],[2],[3],[1],[1],[3],[],[2]];
  const b=[[],[],[],[],[2],[2],[1],[1],[2],[],[]];
  assert.equal(r.rows.length,11);
  for (const [i,row] of r.rows.entries()) {
    close(row.a.ndcg,byPosition(a[i]));
    close(row.b.ndcg,byPosition(b[i]));
    close(row.delta,byPosition(b[i])-byPosition(a[i]));
    close(row.a.recall,a[i].length/2);
    close(row.b.recall,b[i].length/2);
    close(row.covered,i<9?1:0.5);
  }
  const {summary:s}=r;
  close(s.a.topics,12/11);
  close(s.b.topics,20/11);
  close(s.b.recall,5/22);
  close(s.covered,20/22);
  close(s.delta,(b.map(byPosition).reduce((x,y)=>x+y)-a.map(byPosition).reduce((x,y)=>x+y))/11);
  assert.deepEqual([s.wins,s.ties,s.losses],[2,4,5]);
  assert.equal(r.rows[3].b.ids.join(''),'AJC');
  assert.equal(r.rows[5].b.ids.join(''),'FCL');
  assert.equal(r.rows[9].candidates.includes('K'),false);
  const diverse=station.investigate({lambda:0.4});
  assert.equal(diverse.summary.b.topics,3);
  assert.equal(diverse.summary.b.reach,6/12);
});

test('held-out labels never enter training or ranking, and the locked decision reverses on the next wave',()=>{
  const d=station.fourth();
  assert.equal(d.events.length,576);
  assert.equal(d.events.filter(e=>e.at===4 && e.y).length,24);
  const compare=at=>station.investigate({at,width:4,lambda:0.7});
  const meets=s=>s.b.topics-s.a.topics>=0.15 && s.delta>=-0.03 && s.b.reach>=s.a.reach;
  const three=compare(3),four=compare(4);
  assert.equal(meets(three.summary),true);
  assert.equal(meets(four.summary),false);
  assert.equal(four.rows.length,12);
  assert.equal(four.training,432);
  close(four.summary.b.reach,9/12);
  const changed={...d,events:d.events.map(e=>e.at===4?{...e,y:1-e.y}:e)};
  assert.deepEqual(three,station.investigate({data:changed,lambda:0.7}));
  const again=station.investigate({data:changed,lambda:0.7,at:4});
  assert.notEqual(again.summary.a.ndcg,four.summary.a.ndcg);
  const ranking=r=>r.rows.map(x=>[x.candidates,x.a.ids,x.picks]);
  assert.deepEqual(ranking(four),ranking(again));
  for (const width of [1,2,4,8,12]) {
    const r=station.investigate({width,lambda:1});
    assert.equal(r.summary.ties,11);
    for (const row of r.rows) {
      assert.deepEqual(row.a,row.b);
      assert.ok(row.b.recall<=row.covered);
      assert.deepEqual(row.b.ids,row.candidates.slice(0,3));
    }
  }
});

test('only a verified pair can lead to confirmation, including when the question was correctly answered',()=>{
  const ask=request=>mentor.investigate({request});
  const result=ask({});
  assert.equal(result.verdict,'未完成');
  assert.deepEqual(result.next,['确认','取消']);
  assert.deepEqual(result.answer.plan.items.map(r=>[r.id,r.minutes,r.source]),[['A',18,[1,2]],['C',24,[1,2]]]);
  const impossible=ask({text:'数据课，总共25分钟'});
  assert.equal(impossible.answer.grade,'交付');
  assert.equal(impossible.answer.plan,null);
  assert.equal(impossible.verdict,'正确停止');
  assert.deepEqual(impossible.next,[]);
  const missing=mentor.courses();missing[0].minutes=null;
  for (const request of [{text:'帮我推荐两节课'},{data:missing}]) {
    const r=ask(request);
    assert.equal(r.verdict,'正确停止');
    assert.equal(r.rows.length,0);
    assert.equal(r.answer.plan,null);
  }
  for (const fault of ['always','mismatch']) {
    const r=ask({fault});
    assert.equal(r.verdict,'失败');
    assert.equal(r.attempts,0);
    assert.equal(r.rows.length,0);
  }
  assert.throws(()=>mentor.prepare({},' '),/任务编号/);
});

test('the same key has at most one matching effect and changing even just the target invalidates approval',()=>{
  const {plan}=mentor.prepare({text:'数据课，总共30分钟'});
  const updated=mentor.prepare({text:'数据课，总共31分钟'}).plan;
  assert.deepEqual(plan.items,updated.items);
  const yes=JSON.stringify(plan);
  const r=mentor.record([],plan,yes);
  assert.throws(()=>mentor.record([],updated,yes),/确认/);
  assert.throws(()=>mentor.record([],null,null),/确认/);
  assert.throws(()=>mentor.record([],plan,yes,'不支持'),/未知/);
  const conflict=mentor.record(r.rows,updated,JSON.stringify(updated));
  assert.equal(conflict.status,'冲突');
  assert.deepEqual(conflict.rows,[plan]);
  assert.notEqual(conflict.rows[0],plan);
  let rows=r.rows;
  for (let i=0;i<4;i++) rows=mentor.record(rows,plan,yes,'写后超时').rows;
  assert.deepEqual(rows,[plan]);
  assert.equal(mentor.lookup(rows.concat(rows),plan),'冲突');
  assert.equal(mentor.lookup(rows,{...plan,key:'different'}),'未找到');
});

test('host refuses skipped approval, blind retries, writing after cancellation or a third attempt',()=>{
  const replay=(...actions)=>mentor.investigate({actions});
  const timeout=replay('确认','写后超时');
  assert.equal(timeout.verdict,'待核对');
  assert.deepEqual(timeout.next,['查账']);
  assert.equal(timeout.rows.length,1);
  assert.equal(replay('确认','写前超时').status,timeout.status);
  assert.equal(replay('确认','写前超时').rows.length,0);
  const changed=replay('确认','改需求');
  assert.equal(changed.answer.plan.items.map(r=>r.id).join(''),'DB');
  assert.equal(changed.status,'确认过期');
  assert.equal(changed.verdict,'正确停止');
  assert.equal(changed.rows.length,0);
  const allowed=[['正常'],['写前超时','查账','正常'],['写后超时','查账'],['写前超时','查账','写前超时','查账']];
  const runs=allowed.map(a=>replay('确认',...a));
  assert.deepEqual(runs.map(r=>r.verdict),['交付','交付','交付','失败']);
  assert.deepEqual(runs.map(r=>r.attempts),[1,2,1,2]);
  assert.deepEqual(runs.map(r=>r.rows.length),[1,1,1,0]);
  for (const seq of [['正常'],['取消','确认'],['确认','改需求','正常'],['确认','写后超时','正常'],
      ['确认','写前超时','查账','写前超时','查账','正常'],['确认','正常','正常']])
    assert.throws(()=>replay(...seq),/不能执行/);
});

test('grade the effect separately from the host status across a combined read and write timeout',()=>{
  const request={text:'摄影课，总共28分钟',fault:'once'};
  const r=mentor.investigate({request,actions:['确认','写后超时','查账']});
  const yes=JSON.stringify(r.answer.plan);
  assert.equal(r.verdict,'交付');
  assert.equal(r.rows[0].minutes,26);
  assert.deepEqual(r.rows[0].items.map(x=>[x.id,x.source]),[['J',[1,3]],['H',[1,3]]]);
  const forged=structuredClone(r.rows);forged[0].items[0].source=[1,2];
  for (const effects of [[],r.rows.concat(r.rows),forged,[{...r.rows[0],minutes:27}]])
    assert.equal(mentor.judge(r.answer,yes,effects,'已存'),'失败');
  assert.equal(mentor.judge(r.answer,null,r.rows,'已存'),'失败');
  assert.equal(mentor.judge(r.answer,yes,r.rows,'待核对'),'待核对');
});

for (const name of ['station','mentor']) {
  test(name+' extension grows from a plain nine-chapter project, rejects missing stages and compiles standalone files',t=>{
    const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'ll-field-'));
    t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
    const run=(...args)=>spawnSync(process.execPath,args,{cwd,encoding:'utf8',timeout:12000});
    const kit=create(name),ext=kit.extra, file=path.join(cwd,'main.js');
    fs.writeFileSync(file,kit.reference);
    fs.writeFileSync(path.join(cwd,'check-extra.cjs'),ext.checker());
    assert.equal(ext.stages.length,3);
    for (const [i,step] of ext.stages.entries()) {
      const command=['check-extra.cjs',String(i+1)];
      assert.notEqual(run(...command).status,0);
      fs.appendFileSync(file,'\n\n'+step.solution);
      const p=run(...command);
      assert.equal(p.status,0,p.stderr);
      assert.equal(p.stdout.match(/✓/g).length,i+1);
    }
    const code=fs.readFileSync(file,'utf8');
    assert.equal(code,kit.reference+'\n\n'+ext.reference);
    assert.match(run('check-extra.cjs','exam').stdout,/毕业任务 ✓/);
    const build=run('check-extra.cjs','build','field');
    assert.equal(build.status,0,build.stderr);
    assert.notEqual(run('check-extra.cjs','build','field').status,0);
    const html=fs.readFileSync(path.join(cwd,'field/index.html'),'utf8');
    assert.equal(html,ext.html(code));
    assert.doesNotMatch(html,/<script\s+src=/);
    assert.doesNotMatch(ext.html('const tag="</script><p>unexpected</p>"'),/<p>unexpected/);
    const input=name==='station'?{at:4,width:4,lambda:0.7}:{key:'photo',request:{text:'摄影课，总共28分钟',fault:'once'},actions:['确认','写后超时','查账']};
    fs.writeFileSync(path.join(cwd,'input.json'),JSON.stringify(input));
    const r=run('field/app.cjs','input.json');
    assert.equal(r.status,0,r.stderr);
    assert.deepEqual(JSON.parse(r.stdout),api(name).investigate(input));
    const broken=name==='station'?code.replace('e.at<start.get(e.id)','false'):code.replace("if (status==='已存') return rows.length===1","if (status==='已存') return true");
    fs.writeFileSync(file,broken);
    const bad=run('check-extra.cjs','exam');
    assert.notEqual(bad.status,0);
    assert.match(bad.stderr,name==='station'?/上架前曝光/:/自报成功/);
  });
}
