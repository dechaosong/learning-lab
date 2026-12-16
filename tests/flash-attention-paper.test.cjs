const test=require('node:test'),assert=require('node:assert/strict'),{trace}=require('../assets/flash-attention-paper.js');
test('独立手算：跨块重新缩放旧分母与分子',()=>{const r=trace([0,0,Math.log(2),Math.log(2)],[0,2,4,6]);assert.equal(r.rows[0].l,2);assert.equal(r.rows[1].alpha,.5);assert.equal(r.rows[1].l,3);assert.equal(r.rows[1].a,11);assert.equal(r.output,11/3);});
test('漏掉rescale真实失败',()=>{const r=trace([0,0,Math.log(2),Math.log(2)],[0,2,4,6],2,true);assert.equal(r.output,3);assert.ok(r.error>.66);});
test('块大小不改变数学结果；平移稳定',()=>{for(const b of [1,2,3,9]){const r=trace([1000,1000,1000+Math.log(2),1000+Math.log(2)],[0,2,4,6],b);assert.ok(Math.abs(r.output-11/3)<1e-12);}});
test('空块跳过，空分布拒绝',()=>{assert.equal(trace([-Infinity,-Infinity,0],[8,9,4],2).output,4);assert.throws(()=>trace([-Infinity],[0]),/全部/);assert.equal(trace([0,-Infinity],[2,50]).output,2);assert.throws(()=>trace([0],[1],0));});
test('独立均值及value线性不变量',()=>{assert.equal(trace([0,0,0],[2,4,9],2).output,5);const s=[1,-3,2,5],v=[7,-2,3,4];assert.ok(Math.abs(trace(s,v.map(x=>2*x+3)).output-(2*trace(s,v).output+3))<1e-12);});
test('首块全遮时部分输出未定义，已累积后的全遮块只保留旧量', () => {
  const initial = trace([-Infinity, -Infinity, 0, 0], [9, 8, 4, 6]).rows;
  assert.equal(initial[0].l, 0);
  assert.equal(initial[0].alpha, null);
  assert.equal(initial[0].output, null);
  assert.equal(initial[1].output, 5);
  const masked = trace([0, 0, -Infinity, -Infinity], [4, 6, 9, 8]).rows[1];
  assert.deepEqual([masked.carriedL, masked.blockL, masked.output], [2, 0, 5]);
});
