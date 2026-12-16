const test=require('node:test'),assert=require('node:assert/strict'),{compare}=require('../assets/architecture-evolution.js');
test('独立数对与末行读取',()=>{const r=compare();assert.equal(r.modes.full.pairs,36);assert.equal(r.modes.window.pairs,21);assert.equal(r.modes.sparse.pairs,26);assert.deepEqual(r.modes.window.lastKeys,[5,6,7]);assert.deepEqual(r.modes.sparse.lastKeys,[0,5,6,7]);});
test('状态预算和长度依赖',()=>{const a=compare(),b=compare(16);assert.deepEqual(a.bytes,{mha:1024,gqa:512,mqa:256,latentPlusRotary:320,windowGQA:192,recurrentToy:24});assert.equal(b.bytes.gqa,a.bytes.gqa*2);assert.equal(b.bytes.recurrentToy,a.bytes.recurrentToy);});
test('未来一律不可见；覆盖窗口等于全量',()=>{const r=compare(8,8);assert.deepEqual(r.modes.full.mask,r.modes.window.mask);for(const m of Object.values(r.modes))m.mask.forEach((row,i)=>row.forEach((x,j)=>{if(j>i)assert.equal(x,false);}));assert.throws(()=>compare(3,4));});

const {gatedDeltaStep} = require('../assets/gated-delta-memory.js');
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-12, actual + ' vs ' + expected);

test('衰减后读键、按残差写入，并且能下调已过时的值', () => {
  const previous = [2, 4];
  const step = gatedDeltaStep(previous, [1, 0], 6, 0.5, 0.5);
  assert.deepEqual(step.retained, [1, 2]);
  assert.equal(step.prediction, 1);
  assert.deepEqual(step.correction, [2.5, 0]);
  assert.deepEqual(step.updated, [3.5, 2]);
  assert.deepEqual(gatedDeltaStep(previous, [1, 0], 1, 1, 1).updated, [1, 4]);
  assert.deepEqual(gatedDeltaStep(previous, [0, 1], 6, 0, 1).updated, [0, 6]);
  assert.deepEqual(gatedDeltaStep(previous, [1, 0], 6, 0.5, 0).updated, [1, 2]);
  assert.deepEqual(previous, [2, 4]);
});

test('斜键干扰两个读方向，与原论文矩阵乘积独立核对', () => {
  const s = [2, 4];
  for (const k of [[1, 0], [0, 1], [0.6, 0.8]]) {
    for (const v of [1, 6]) {
      for (const a of [0, 0.25, 0.5, 0.75, 1]) {
        for (const b of [0, 0.25, 0.5, 0.75, 1]) {
          const step = gatedDeltaStep(s, k, v, a, b);
          // Independently multiply alpha * S * (I - beta * k k^T) + beta * v * k^T.
          for (let j = 0; j < 2; j++) {
            const transformed = s.reduce((sum, si, i) => sum + si * ((i === j ? 1 : 0) - b*k[i]*k[j]), 0);
            close(step.updated[j], a * transformed + b * v * k[j]);
          }
          close(step.updated[0]*k[0] + step.updated[1]*k[1], (1-b)*step.prediction + b*v);
        }
      }
    }
  }
  const sample = gatedDeltaStep(s, [0.6, 0.8], 6, 0.5, 0.5);
  close(sample.updated[0], 2.14);
  close(sample.updated[1], 3.52);
});

test('首位只在窗口外另占一份 KV', () => {
  assert.equal(compare(8, 3).anchorBytes, 256);
  assert.equal(compare(8, 8).anchorBytes, 512);
  assert.equal(compare(1, 1).anchorBytes, 64);
});
