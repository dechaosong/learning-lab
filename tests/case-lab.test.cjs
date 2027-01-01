'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const lab=require('../assets/case-lab-core.js');

test('只换一个条件，每份记录都可定位并且只有一种有效干预',()=>{
  const fixes={
    shift:{mix:'weights',threshold:'restore',within:'labels'},
    gradient:{carry:'clear',fade:'gain',jump:'rate'},
    request:{late:'ontime',pool:'expand',rank:'penalty'},
    rank:{order:'canonical',path:'expand',title:'restore'},
    agent:{mismatch:'query',context:'refill','timeout-after':'query',tool:'restrict','timeout-before':'query',unavailable:'query'}
  };
  for (const [section,answers] of Object.entries(fixes)) {
    assert.deepEqual(lab.decks[section],Object.keys(answers));
    for (const [fault,fix] of Object.entries(answers)) {
      const observed=lab[section](fault);
      assert.equal(observed.ok,false);
      assert.equal(observed.cause,/timeout|unavailable/.test(fault)?'timeout':fault);
      for (const attempt of new Set(Object.values(answers))) {
        const result=lab[section](fault,attempt);
        assert.deepEqual(result.now,observed.now);
        assert.equal(result.ok,attempt===fix,[section,fault,attempt].join(' '));
      }
    }
  }
});

test('A · 阈值只在验证集选择，按误报/漏报分别核算',()=>{
  const charges=r=>[r.fp,r.fn,r.cost];
  const {scores,validation,before}=lab.shift('mix');
  assert.deepEqual(scores,[.8,.5,.1]);
  assert.deepEqual(validation.map(charges),[[9,1,11],[1,9,19]]);
  assert.deepEqual(charges(before),[9,1,11]);
  assert.deepEqual(lab.decks.shift.map(f=>charges(lab.shift(f).now)),[[21,4,29],[1,9,19],[17,1,19]]);
  for (const k of [1,2,3,4,5]) {
    const {cutoff,live,validation}=lab.selectThreshold(k);
    assert.deepEqual(validation.map(r=>r.cost),[9*k+2,k+18]);
    assert.equal(cutoff,k<=2 ? .5 : .8);
    assert.deepEqual(charges(live),k<=2?[21,4,21*k+8]:[4,6,4*k+12]);
  }
});

test('B · 用闭式误差递推式验算六次更新，并区分累加与清零',()=>{
  for (const q of [.25,.5,.75,1]) {
    for (const rate of [.25,.5,2,2.5]) {
      for (const r of lab.trajectory(q,rate,true)) {
        const error=-((1-rate*q**12)**r.step);
        assert.ok(Math.abs(r.next*q**6-1-error)<1e-12);
        assert.ok(Math.abs(r.loss-error**2/2)<1e-12);
      }
    }
  }
  assert.equal(lab.gradient('fade').now[0].grad,-1/64);
  assert.deepEqual(lab.gradient('carry').now.map(r=>r.next),[.5,1.25,1.875,2.0625,1.71875,1.015625]);
  assert.equal(lab.trajectory(1,.25,false)[1].next,.6875);
});

test('C · 三份 R07 的曝光相同，候选、计划或超时日志不同',()=>{
  for (const [fault,pool,plan,served,fix] of [
    ['late','ABC','AC',3,'ontime'],['pool','AB','AB',4,'expand'],['rank','ABC','AB',4,'penalty']
  ]) {
    const {now,after}=lab.request(fault,fix);
    assert.deepEqual([now.pool.join(''),now.ranked.join(''),now.served],[pool,plan,served]);
    assert.deepEqual(now.shown,['A','B']);
    assert.deepEqual(after.shown,['A','C']);
    assert.equal(now.clicks/now.assigned,.5);
    assert.equal(after.clicks/after.assigned,.75);
  }
  assert.equal(lab.request('rank').now.next[0].net,83-10);
});

test('F · 核对候选集合、路径概率和三种方法的首位命中',()=>{
  const {before,now}=lab.rank('order');
  assert.deepEqual(before.paths.map(row=>row.mass),[.33,.27,.4]);
  assert.deepEqual(before.hits,[0,1,1]);
  assert.deepEqual(now.input,[...before.input].reverse());
  assert.equal(now.name,before.name);
  assert.deepEqual(now.hits,[0,0,1]);
  assert.deepEqual(lab.rank('path').now.hits,[0,1,0]);
  assert.deepEqual(lab.rank('title').now.picks,['X','Y','Z']);
  for (const fault of lab.decks.rank) {
    const {now}=lab.rank(fault);
    for (const ids of [now.input,now.llm,now.traditional,now.paths.map(row=>row.id)])
      assert.deepEqual([...ids].sort(),['X','Y','Z']);
  }
});

test('F · 六次回放保持书号集合，区分目标书的位置和其他候选的顺序',()=>{
  const {rows,groups,hits}=lab.compareOrders();
  assert.equal(new Set(rows.map(r=>r.input)).size,6);
  for (const {input,output} of rows) {
    assert.equal([...input].sort().join(''),'XYZ');
    assert.equal([...output].sort().join(''),'XYZ');
  }
  assert.deepEqual(groups.map(g=>[g.hits,g.n]),[[1,2],[0,2],[2,2]]);
  assert.equal(hits,3);
  assert.deepEqual(rows.filter(r=>r.position===1).map(r=>r.hit),[true,false]);
});

test('G · 同样的超时观察对应不同的账本，确认前不重写，正确停止不计交付',()=>{
  const before=lab.agent('timeout-before','query');
  const after=lab.agent('timeout-after','query');
  const unknown=lab.agent('unavailable','query');
  assert.deepEqual(after.now,before.now);
  assert.deepEqual(unknown.now,after.now);
  assert.deepEqual([before.attempts,after.attempts,unknown.attempts],[2,1,1]);
  for (const result of [before,after,unknown]) {
    assert.equal(result.queries,1);
    assert.equal(result.written,1);
    assert.equal(result.delivered,result!==unknown);
    assert.equal(result.stopped,result===unknown);
  }
  for (const fault of ['context','tool']) {
    assert.equal(lab.agent(fault).attempts,0);
    assert.equal(lab.agent(fault,'query').written,0);
  }
  const mismatch=lab.agent('mismatch');
  assert.equal(mismatch.now.receipt.id,'R19');
  assert.equal(mismatch.delivered,false);
  assert.equal(lab.agent('mismatch','query').receipt.id,'R18');
});

test('H · 分母、题库和题型配比可以独立改变，只有预定的规则符合协议',()=>{
  assert.deepEqual(lab.decks.evaluation,['denominator','leak','composition']);
  for (const fault of lab.decks.evaluation) {
    const {now,cause,ok:initial}=lab.evaluation(fault);
    assert.equal(initial,false);
    assert.equal(cause,fault);
    assert.deepEqual([now.a,now.n,now.b,now.m],fault==='denominator'?[4,8,4,6]:[4,8,6,8]);
    for (const seen of [true,false]) for (const skew of [true,false]) for (const drop of [true,false]) {
      const {after,ok}=lab.evaluation(fault,{seen,skew,drop});
      assert.equal(ok,!seen&&!skew&&!drop);
      assert.equal(after.short,skew?6:4);
      assert.equal(after.b,(skew?6:4)+(seen?2:0));
      assert.equal(after.m,drop&&!skew?6:8);
      assert.equal(after.a,4);
      assert.equal(new Set(after.rows.map(r=>r.id)).size,8);
      assert.ok(after.rows.every(r=>r.id[0]===(seen?'D':'T')));
      if (ok) {
        assert.equal(after.delta,0);
        assert.deepEqual(after.rows.map(r=>Number(r.b)),[1,1,1,1,0,0,0,0]);
        assert.equal(after.rows.filter(r=>r.timeout).length,2);
      }
    }
  }
});
