const test=require('node:test'),assert=require('node:assert/strict'),{schedule,hand,groups}=require('../assets/hybrid-parallelism.js');
test('独立TP手算与漏归约反例',()=>{assert.deepEqual(hand().output,[2,4]);assert.deepEqual(hand(true).output,[1,2]);});
test('GPipe理想日程和全局batch',()=>{assert.equal(schedule().makespan,10);assert.equal(schedule().utilization,.8);assert.equal(schedule().globalBatch,16);assert.equal(schedule(1).utilization,.5);assert.equal(schedule(8).globalBatch,32);});
test('阶段无重叠、数据依赖满足',()=>{for(const m of [1,4,8]){const r=schedule(m),events=r.events;for(let s=0;s<2;s++){const es=events.filter(e=>e.stage===s).sort((a,b)=>a.start-b.start);for(let i=1;i<es.length;i++)assert.ok(es[i].start>=es[i-1].end);}for(let i=0;i<m;i++){const e=(s,k)=>events.find(e=>e.stage===s&&e.microbatch===i&&e.kind===k);assert.ok(e(0,'F').end<=e(1,'F').start);assert.ok(e(1,'B').end<=e(0,'B').start);}}});
test('EP重用组不虚增world',()=>{const r=groups();assert.equal(r.world,8);for(const key of ['DP','TP','PP'])assert.deepEqual(r[key].flat().sort((a,b)=>a-b),[0,1,2,3,4,5,6,7]);});

const { splitContext } = require('../assets/hybrid-parallelism.js');
test('八词置换保留原位置的每条因果边和旋转点积，单向传输独立于跳块', () => {
  const cases = [
    ['contiguous', [0,1,2,3], [10,26], [64,128], [10,6,10]],
    ['zigzag', [0,1,6,7], [18,18], [128,128], [6,2,18]],
    ['striped', [0,2,4,6], [16,20], [128,128], [4,0,25]]
  ];
  for (const [layout, first, edges, bytes, errors] of cases) {
    const r = splitContext(layout);
    assert.deepEqual(r.ranks[0].block, first);
    assert.deepEqual(r.ranks.flatMap(x => x.block).sort(), [0,1,2,3,4,5,6,7]);
    assert.deepEqual(r.ranks.map(x => x.edges), edges);
    assert.deepEqual(r.ranks.map(x => x.readBytes), bytes);
    assert.deepEqual(r.ranks.map(x => x.sentBytes), [64,64]);
    assert.deepEqual([r.extra,r.missing,r.changed], [0,0,0]);
    r.rows.forEach((q, i) => {
      assert.equal(q.position, i);
      assert.deepEqual(q.keys, Array.from({length:i+1}, (_,j) => j));
      q.keys.forEach(k => assert.ok(Math.abs(q.scores[k] - Math.cos(i-k)) < 1e-14));
    });
    const bad = splitContext(layout, true);
    assert.deepEqual([bad.extra,bad.missing,bad.changed], errors);
    assert.deepEqual(bad.ranks.map(x => x.edges), [20,20]);
  }
  assert.equal(splitContext('contiguous',true).rows[4].scores[0], 1);
  assert.throws(() => splitContext('other'), RangeError);
});
