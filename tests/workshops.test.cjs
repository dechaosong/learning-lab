'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const book = require('../assets/bookstore.js');
const paper = require('../assets/papers.js');
const {runFunnel} = require('../assets/end-to-end-generative-rec.js');

test('分层抽样改变样本比例，按各自概率复原曝光分母', () => {
  assert.equal(book.sample('ninth').raw, 0.5);
  const focused = book.sample('hard');
  assert.equal(focused.raw, 10/23);
  assert.equal(focused.corrected, 0.1);
  assert.notEqual(10 / (10 + focused.kept*9), focused.corrected);
});

test('同一本书累加两行梯度，冻结时只更新标量系数', () => {
  const r = book.update('C',false);
  const frozen = book.update('C',true);
  assert.deepEqual(r.before[1].mean,[0.5,1]);
  assert(Math.abs(r.gradient.C[1] - (-(1/3)*0.8/6 - 0.1*0.8/4)) < 1e-12);
  assert(Math.abs(book.update('D',false).gradient.C[1] + (1/3)*0.8/6) < 1e-12);
  assert(r.updatedLoss < frozen.updatedLoss && frozen.updatedLoss < r.initialLoss);
  assert.deepEqual(frozen.table.C,[1,1]);
  assert.equal(frozen.weight,r.weight);
});

test('按新增访问选择，当前与等待同分时等', () => {
  assert.match(book.decision(79,60).action,/乙/);
  assert.match(book.decision(79,75).action,/等待/);
  assert.match(book.decision(50,100).action,/甲/);
});

test('合法路径、唯一映射、命中与理由相互独立', () => {
  const stale = book.decode('old','new','new');
  assert(stale.rows.every(row=>row.legal && row.unique && !row.hit));
  assert(book.decode('new','new','new').rows.every(row=>row.hit));
  assert.equal(book.decode('new','new','removed').rows[0].unique,false);
  assert.equal(book.decode('old','collision','new').rows[0].unique,false);
  assert.equal(book.checkAnswer(true,'repeat').hit,true);
  assert.equal(book.checkAnswer(true,'repeat').valid,false);
  assert.equal(book.checkAnswer(false,'other').inList,false);
  assert.equal(book.checkAnswer(true,'invent').grounded,false);
});

test('配对结果保留失败例，分位点来自整对重采样', () => {
  assert.deepEqual(book.pairedInterval([0,0]),[0,0]);
  assert.deepEqual(book.pairedInterval([-1,1]),[-1,1]);
  assert.deepEqual(book.compare('code').interval,[-2/12,6/12]);
  assert.equal(book.compare('search').delta,0);
  assert(book.compare('loss').delta<0);
});

test('一次编码与逐段编码保留同一排序，粗排与召回截断分别可见', () => {
  const original = paper.cascade(false,false,false);
  assert.deepEqual(original.ranked,runFunnel().finalTop4.map(x=>x.id));
  assert.deepEqual(paper.cascade(true,false,false),{...original, encodings:1});
  assert(!original.retrieved.includes('V03') && !original.selected.includes('V07'));
  assert(paper.cascade(true,true,false).ranked.includes('V07'));
  assert.equal(paper.cascade(true,false,true).hits,4);
});

test('语义编码的首级分布与命中、序列偏好与分叉偏好可相反', () => {
  assert.equal(paper.codes('uneven',1).winner,'A');
  assert.equal(paper.codes('even',1).winner,'C');
  assert.equal(paper.codes('even',2).winner,'A');
  const margin = paper.preference(-2,5);
  assert.equal(margin.total,0.3);
  assert(margin.fullLoss < Math.log(2) && margin.branchLoss > Math.log(2));
  assert.equal(paper.preference(-2,-5).branchLoss,margin.branchLoss);
  assert.equal(paper.ordering(0).flips,0);
  assert.equal(paper.ordering(25).ahead,3);
});

test('固定权重更新方向与总体梯度逐项一致，同奖时方向为零', () => {
  for (const reward of ['C','BC','ABC']) {
    const r = paper.limit(reward,4);
    r.weighted.forEach((v,i)=>assert(Math.abs(v-r.population[i]) < 1e-12));
  }
  assert(Math.abs(paper.limit('C',4).miss-0.4096) < 1e-12);
  assert.deepEqual(paper.limit('ABC',4).population,[0,0,0]);
});

test('逐题计算覆盖率后再平均，最后一个引用释放时才回收共享前缀', () => {
  assert(paper.coverage(1)[0] < paper.coverage(1)[1]);
  assert(Math.abs(paper.coverage(10)[0]-0.82560835115)<1e-12);
  assert(paper.coverage(10)[0] > paper.coverage(10)[1]);
  assert.deepEqual(paper.cache(true,true),{references:2,logical:260,physical:160});
  assert.equal(paper.cache(true,false).physical,160);
  assert.equal(paper.cache(false,false).physical,60);
});
