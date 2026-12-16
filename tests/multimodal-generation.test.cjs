const test = require('node:test');
const assert = require('node:assert/strict');
const { brightProbability, discreteFrame, velocity, flowFrame, gray } = require('../assets/multimodal-generation.js');
const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-12, a+' vs '+b);

test('同一抽样点在不同前缀或不同图案下可以选中不同的下一枚图码', () => {
  assert.equal(brightProbability('rows',[1]), .8);
  assert.equal(brightProbability('rows',[0]), .2);
  assert.equal(brightProbability('columns',[1]), .2);
  assert.deepEqual(discreteFrame('rows',.2,4).codes,[1,1,0,0]);
  assert.deepEqual(discreteFrame('rows',.9,4).codes,[0,0,1,1]);
  assert.deepEqual(discreteFrame('columns',.2,4).codes,[1,0,1,0]);
  assert.deepEqual(discreteFrame('rows',.8,1).codes,[0]);
  for (let n=0;n<4;n++) assert.deepEqual(discreteFrame('rows',.2,n).codes, [1,1,0,0].slice(0,n));
});

test('四个位置同时被欧拉法推进，第一步独立手算，时间中点速度等于均值', () => {
  const base=flowFrame('rows',4,0);
  const frame=flowFrame('rows',4,1);
  [.6,1.4,-.8,-1.2].forEach((v,i)=>close(base.next[i],v));
  [.55,-.05,-.4,-.1].forEach((v,i)=>close(frame.z[i],v));
  assert.equal(frame.t,.25);
  assert.deepEqual(velocity('columns',.5,[8,-5,1,3]),[1,-1,1,-1]);
  assert.equal(flowFrame('rows',4,4).next,null);
});

test('已知高斯边际的解析特征曲线可独立核对速度场和积分误差', () => {
  const x0=[.4,-.4,-.2,.2], mu=[1,-1,1,-1];
  for(const t of [0,.25,.5,.75,1]) {
    const sigma=Math.hypot(1-t,t);
    const z=x0.map((x,i)=>t*mu[i]+sigma*x);
    const derived=x0.map((x,i)=>mu[i]+(2*t-1)*x/sigma);
    velocity('columns',t,z).forEach((v,i)=>close(v,derived[i]));
  }
  const error=k=>Math.abs(flowFrame('columns',k,k).z[0]-(mu[0]+x0[0]));
  assert.ok(error(64)<error(8) && error(8)<error(2));
  assert.deepEqual([gray(-9),gray(-1),gray(1),gray(9)],[0,64,191,255]);
});
