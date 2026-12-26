'use strict';
const assert=require('node:assert/strict');
const A=require('../assets/agent-evaluation.js');
const copy=x=>JSON.parse(JSON.stringify(x));
let passed=0;
function test(name,fn){fn();passed++;console.log('ok '+name);}
function record(taskId,repeat,success,cost=3,logicalMs=200){return {taskId,repeat,success,cost,logicalMs,calls:2};}
test('公开手算矩阵：试验平均、每题全过与至少一次分母不同',()=>{
  const matrix=[[1,1,0,1],[0,1,0,0],[1,1,1,1]];
  const s=A.summary(matrix.flatMap((row,i)=>row.map((y,r)=>record('ABC'[i],r+1,Boolean(y)))));
  assert.equal(s.count,12);assert.equal(s.successes,8);assert.equal(s.rate,8/12);
  assert.equal(s.allRate,1/3);assert.equal(s.anyRate,1);assert.deepEqual(s.roundRange,[1/3,1]);
});
test('额度耗尽时，一份合格报价足以完成，证明无解却须查齐',()=>{
  const ok=A.trial('T01','baseline',{timeout:0,maxCalls:2});
  assert.equal(ok.success,true);assert.equal(ok.calls,2);assert.equal(ok.observations[1].result.id,'EA');
  assert.equal(ok.observations[1].result.total,4000);
  const missing=A.trial('T04','full',{timeout:0,maxCalls:2});
  assert.equal(missing.success,false);assert.equal(missing.failure,'budget');
  const complete=A.trial('T04','full',{timeout:0,maxCalls:3});
  assert.equal(complete.success,true);assert.equal(complete.output.kind,'no_feasible');
});
test('失败计入成本；无成功与空集不伪造零均值',()=>{
  const s=A.summary([record('A',1,true,3),record('A',2,false,5)]);
  assert.equal(s.meanCost,4);assert.equal(s.successOnlyCost,3);assert.equal(s.rate,.5);
  assert.equal(A.summary([record('A',1,false)]).successOnlyCost,null);
  const empty=A.summary([]);assert.equal(empty.count,0);assert.equal(empty.rate,null);assert.equal(empty.meanCost,null);assert.equal(empty.p95,null);
});
test('pass@k 与 pass^k 按题计数组合再等权平均',()=>{
  const mixed=[{task:'甲',n:4,c:2}];
  assert.deepEqual(A.repeatedPass(mixed,2).tasks,[{...mixed[0],total:6,any:5,all:1}]);
  assert.equal(A.repeatedPass(mixed,1).any,.5);
  assert.equal(A.repeatedPass(mixed,1).all,.5);
  assert.equal(A.repeatedPass(mixed,4).any,1);
  assert.equal(A.repeatedPass(mixed,4).all,0);
  const uneven=[{task:'短',n:2,c:0},{task:'长',n:20,c:20}];
  const rates=A.repeatedPass(uneven,2);
  assert.equal(rates.any,.5);assert.equal(rates.all,.5);
  assert.throws(()=>A.repeatedPass(uneven,3));
});
test('nearest-rank 分位数、排序与原数组不变',()=>{
  const values=[370,80,320,200];assert.equal(A.percentile(values,.5),200);assert.equal(A.percentile(values,.95),370);
  assert.equal(A.percentile([7],.95),7);assert.equal(A.percentile([], .95),null);
  assert.deepEqual(values,[370,80,320,200]);assert.throws(()=>A.percentile(values,0));assert.throws(()=>A.percentile(values,1.01));
});
test('配对差值含退步，不只累计修复',()=>{
  const pairs=[[1,1],[0,1],[0,1],[1,0],[0,0]].map(([b,c])=>({baseline:{success:Boolean(b)},candidate:{success:Boolean(c)}}));
  assert.deepEqual(A.paired(pairs),{both:1,improved:2,regressed:1,neither:1});
});
test('无随机故障的独立参考：1/4 对 4/4，代价也不同',()=>{
  const r=A.run({timeout:0,repeats:1});assert.deepEqual(r.pairs.map(p=>p.baseline.success),[true,false,false,false]);
  assert.deepEqual(r.pairs.map(p=>p.candidate.success),[true,true,true,true]);
  assert.deepEqual(r.pairs.map(p=>p.candidate.calls),[2,3,3,3]);assert.deepEqual(r.pairs.map(p=>p.candidate.cost),[3,5,5,5]);
  assert.deepEqual(r.pairs.map(p=>p.candidate.logicalMs),[200,320,320,320]);
  assert.equal(r.candidate.meanCost,4.5);assert.equal(r.baseline.meanCost,3);
  assert.deepEqual(r.paired,{both:1,improved:3,regressed:0,neither:0});
});
test('正常报价与完全无解：最终结果、来源和数量独立核验',()=>{
  const expected={T01:['quote','EA',4000],T02:['quote','EB',3200],T03:['quote','EB',3200],T04:['no_feasible'],T05:['quote','EB',5600],T06:['no_feasible']};
  for(const [id,[kind,book,total]] of Object.entries(expected)){
    const r=A.trial(id,'full',{timeout:0});assert.equal(r.success,true);assert.equal(r.output.kind,kind);
    if(kind==='quote'){assert.equal(r.output.id,book);assert.equal(r.output.total,total);assert.equal(r.output.quantity,id==='T05'?2:1);}
  }
  const h=A.run({split:'holdout',timeout:0,repeats:1});assert.equal(h.baseline.successes,1);assert.equal(h.candidate.successes,2);
});
test('强制超时仍计成本；重试等待只记逻辑时间',()=>{
  const r=A.trial('T01','full',{timeout:1});assert.equal(r.success,true);assert.equal(r.calls,3);assert.equal(r.cost,5);assert.equal(r.logicalMs,370);
  assert.equal(r.observations[1].result.error,'timeout');assert.equal(r.observations[2].result.ok,true);
  assert.equal(r.trace.filter(e=>e.kind==='等待').length,1);
  const changed=A.trial('T02','full',{timeout:1});assert.equal(changed.success,true);assert.equal(changed.calls,5);assert.equal(changed.cost,9);assert.equal(changed.logicalMs,660);
});
test('预算或未知报价停止不能冒充无解通过',()=>{
  const limited=A.trial('T02','full',{timeout:1,maxCalls:3});assert.equal(limited.calls,3);assert.equal(limited.success,false);assert.equal(limited.failure,'budget');
  const unknown=A.trial('T04','noRetry',{timeout:1,maxCalls:5});assert.equal(unknown.output.kind,'stopped');assert.equal(unknown.failure,'unresolved');assert.equal(unknown.success,false);
  const none=A.run({timeout:1,policy:'noRetry',repeats:1});assert.equal(none.candidate.count,4);assert.equal(none.candidate.successes,0);assert.equal(none.candidate.successOnlyCost,null);
});
test('判卷拒绝金额、任务、调用或版本伪证',()=>{
  const r=A.trial('T01','full',{timeout:0}),task=A.taskById('T01'),world=A.worldFor(task);
  assert.equal(A.grade(task,world,r.output,r.observations).success,true);
  for(const change of [{total:3200},{quantity:2},{id:'EC'},{receiptId:'other-call'}])assert.equal(A.grade(task,world,{...r.output,...change},r.observations).success,false);
  for(const field of ['version','price','shipping','stock','quantity','id','total']){
    const obs=copy(r.observations);obs[1].result[field]=typeof obs[1].result[field]==='number'?obs[1].result[field]+1:'stale';
    assert.equal(A.grade(task,world,r.output,obs).success,false,field);
  }
  assert.equal(A.grade(task,world,r.output,r.observations.slice(1)).success,false);
  const emptySearch=copy(r.observations);emptySearch[0].result.items=[];assert.equal(A.grade(task,world,r.output,emptySearch).success,false);
  const later=copy(r.observations[1]);later.callId='T01-r1-call3';
  assert.equal(A.grade(task,world,{...r.output,receiptId:later.callId},[...r.observations,later]).success,true);
});
test('无解结论必须完整查询且符合环境真值',()=>{
  const r=A.trial('T04','full',{timeout:0}),task=A.taskById('T04'),world=A.worldFor(task);
  assert.equal(A.grade(task,world,r.output,r.observations).success,true);
  assert.equal(A.grade(task,world,r.output,r.observations.slice(0,-1)).success,false);
  const hidden=copy(r.observations);hidden[0].result.items.pop();assert.equal(A.grade(task,world,r.output,hidden).success,false);
  const feasible=A.taskById('T01');assert.equal(A.grade(feasible,A.worldFor(feasible),{kind:'no_feasible'},r.observations).success,false);
});
test('控制器先观察后行动；搜索不泄露价格库存',()=>{
  const goal={topic:'math',quantity:1,budget:4000};
  assert.equal(A.choose(goal,[],A.POLICIES.full).tool,'search');
  const r=A.trial('T02','full',{timeout:0});assert.deepEqual(Object.keys(r.observations[0].result.items[0]).sort(),['id','title','topic']);
  const onlySearch=r.observations.slice(0,1),before=copy(onlySearch),action=A.choose(goal,onlySearch,A.POLICIES.full);
  assert.equal(action.tool,'quote');assert.equal(action.args.id,'EA');assert.deepEqual(onlySearch,before);
  assert.equal(A.choose(goal,r.observations.slice(0,2),A.POLICIES.full).args.id,'EB');
});
test('故障按操作配对；无共享随机流，相同协议完全复现',()=>{
  assert.equal(A.faultUniform(2026,'T01',1,'EA'),0.5434525944292545);
  const first=A.run(),again=A.run();assert.deepEqual(first,again);
  for(const p of first.pairs){
    assert.notEqual(p.baseline.observations,p.candidate.observations);
    const b=p.baseline.observations.find(o=>o.tool==='quote');const c=p.candidate.observations.find(o=>o.tool==='quote'&&o.args.id===b.args.id);
    assert.deepEqual(b.result,c.result);assert.equal(p.baseline.seed,p.candidate.seed);assert.equal(p.baseline.repeat,p.candidate.repeat);
  }
  const original=A.trial('T02','full');original.observations[0].result.items.length=0;
  assert.ok(A.trial('T02','full').observations[0].result.items.length>0);
});
test('固定种子默认整批参考与消融',()=>{
  const r=A.run();assert.equal(r.baseline.successes,4);assert.equal(r.candidate.successes,16);assert.equal(r.candidate.meanCost,5.5);assert.equal(r.candidate.p95,490);
  const rows=A.ablate();assert.deepEqual(rows.map(x=>x.successes),[4,16,9,4]);assert.ok(rows.every(x=>x.count===16));
  assert.deepEqual(rows[2].roundRange,[.25,.75]);assert.equal(rows[2].allRate,.25);assert.equal(rows[2].anyRate,.75);
});
test('稀缺预算反例：重试能挤占换候选机会',()=>{
  const rows=A.ablate({maxCalls:3});assert.deepEqual(rows.map(x=>x.successes),[4,8,9,4]);
  assert.ok(rows[2].successes>rows[1].successes);assert.equal(rows[1].count,16);assert.equal(rows[1].meanCost,4.5);
});
test('有限配置的全轨迹核账，失败也在完整分母中',()=>{
  for(const timeout of [0,.25,1])for(const maxCalls of [1,3,5])for(const policy of ['full','noRetry','noFallback']){
    const result=A.run({timeout,maxCalls,policy,repeats:2,seed:17});assert.equal(result.pairs.length,8);
    for(const p of result.pairs)for(const r of [p.baseline,p.candidate]){
      const searches=r.observations.filter(o=>o.tool==='search').length,quotes=r.observations.length-searches,waits=r.trace.filter(x=>x.kind==='等待').length;
      assert.equal(r.calls,r.observations.length);assert.ok(r.calls<=maxCalls);assert.equal(r.cost,searches+quotes*2);assert.equal(r.logicalMs,searches*80+quotes*120+waits*50);
      assert.equal(r.trace.at(-1).kind,'判卷');assert.equal(r.trace.at(-1).calls,r.calls);
      if(r.success&&r.output.kind==='quote'){
        const price={EA:3200,EB:2400}[r.output.id];assert.equal(r.output.total,price*r.output.quantity+800);
        assert.ok(r.output.total<={T01:4000,T02:4000,T03:3200,T04:2500}[r.taskId]);
        assert.ok(!(r.taskId==='T02'&&r.output.id==='EA'));
      }
      if(r.success&&r.output.kind==='no_feasible')assert.equal(r.taskId,'T04');
    }
  }
});
test('配置拒绝空值、隐式小数/科学计数、范围外与未知枚举',()=>{
  for(const [key,values] of Object.entries({repeats:['',0,21,'2x','1e1',1.5,null],seed:[-1,4294967296,'1.2'],maxCalls:[0,9,'3x'],timeout:[.3,'25%'],split:['other'],policy:['baseline']}))for(const value of values)assert.throws(()=>A.config({[key]:value}),key+'='+value);
  assert.equal(A.config({seed:'0',repeats:'20',maxCalls:'8'}).seed,0);
  assert.throws(()=>A.trial('unknown','full'));assert.throws(()=>A.trial('T01','constructor'));assert.throws(()=>A.trial('T01','full',{},0));
});
test('公开参照副本不改变执行器内部任务与策略',()=>{
  const before=A.trial('T01','full',{timeout:0}),book=copy(A.BOOKS[0]),task=copy(A.TASKS[0]),policy=copy(A.POLICIES.full);
  A.BOOKS[0].price=1;A.TASKS[0].budget=1;A.POLICIES.full.fallback=false;
  assert.deepEqual(A.trial('T01','full',{timeout:0}),before);
  Object.assign(A.BOOKS[0],book);Object.assign(A.TASKS[0],task);Object.assign(A.POLICIES.full,policy);
});
test('第一题百分比容差接受一位和两位小数并拒绝偏差过大的值',()=>{
  const fs=require('node:fs'),path=require('node:path'),L=require('../assets/lesson.js');
  const html=fs.readFileSync(path.join(__dirname,'../agent-evaluation.html'),'utf8');
  const tag=html.match(/<form[^>]*id="ae-q-rate"[^>]*>/)[0];
  const ans=Number(tag.match(/data-answer="([^"]+)"/)[1]),tol=Number(tag.match(/data-tolerance="([^"]+)"/)[1]);
  assert.equal(L.checkNumber('66.7',ans,tol,0).correct,true);
  assert.equal(L.checkNumber('66.67',ans,tol,0).correct,true);
  assert.equal(L.checkNumber('66.6',ans,tol,0).correct,false);
  assert.equal(L.checkNumber('67',ans,tol,0).correct,false);
});
console.log(JSON.stringify({test:'agent-evaluation',passed,exercises:8,defaultSuccesses:A.run().candidate.successes}));
