'use strict';
const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const {visibility,maskedAttention,maskedMeanLoss,tokenFixture}=require('../assets/attention-masks.js');
function near(a,b,t=1e-12){assert.ok(Math.abs(a-b)<=t,`${a} != ${b}`);}
const causal=visibility(4,4,'causal'),f=tokenFixture(),changed=tokenFixture(true);
const run=(x,mask=causal,keys,queries)=>maskedAttention(x.q,x.k,x.v,mask,keys,queries);
const c=run(f),d=run(changed);
// Hand result for row 1: exactly one allowed value. Row 2: two-way logistic.
assert.deepEqual(c.weights[0],[1,0,0,0]);assert.deepEqual(c.output[0],[2,0]);
const p=1/(1+Math.exp(-1/Math.sqrt(2)));
near(c.weights[1][1],p);near(c.output[1][0],2*(1-p));near(c.output[1][1],2*p);
// Row 3 independent closed form: [r,r,r²] normalized; V=[(2,0),(0,2),(2,2)].
const e=Math.exp(1/Math.sqrt(2)),third=2*(1+e)/(2+e);near(c.output[2][0],third);near(c.output[2][1],third);
for(let i=0;i<3;i++)assert.deepEqual(c.output[i],d.output[i]);
assert.notDeepEqual(c.output[3],d.output[3]);
c.weights.forEach((row,i)=>{near(row.reduce((s,x)=>s+x,0),1);row.forEach((x,j)=>{if(j>i)assert.equal(x,0);});});
const bidir=visibility(4,4,'bidirectional');assert.notDeepEqual(run(f,bidir).output[0],run(changed,bidir).output[0]);
const leaky=causal.map(r=>r.slice());leaky[0][3]=true;assert.notDeepEqual(run(f,leaky).output[0],run(changed,leaky).output[0]);
// Empty row is invalid zero sentinel; it is not normalized uniform attention.
const empty=causal.map(r=>r.slice());empty[0].fill(false);const noSource=run(f,empty);
assert.equal(noSource.validRows[0],false);assert.deepEqual(noSource.weights[0],[0,0,0,0]);assert.deepEqual(noSource.output[0],[0,0]);
assert.deepEqual(noSource.output[1],c.output[1]);assert.ok(noSource.output.flat().every(Number.isFinite));
// Padding Key exclusion is independent of Query validity.
const keys=[true,true,true,false],qvalid=[true,true,true,false],pad=run(f,bidir,keys),padNew=run(changed,bidir,keys);
pad.weights.forEach(row=>assert.equal(row[3],0));for(let i=0;i<3;i++)assert.deepEqual(pad.output[i],padNew.output[i]);
assert.notDeepEqual(pad.output[3],[0,0]);assert.notDeepEqual(pad.output[3],padNew.output[3]);
const invalid=run(f,bidir,keys,qvalid);assert.deepEqual(invalid.output[3],[0,0]);assert.equal(invalid.validRows[3],false);
const allPad=run(f,bidir,[false,false,false,false]);assert.ok(allPad.weights.flat().every(x=>x===0));assert.ok(allPad.output.flat().every(x=>x===0));
// Zero score is not an all-masked row: it produces a legitimate uniform average.
const zero=maskedAttention([[0]],[[1],[9]],[[2],[6]],[[true,true]]);near(zero.output[0][0],4);assert.equal(zero.validRows[0],true);
// Unequal Q/K lengths with source padding: each valid Query reads the same lone V.
const cross=maskedAttention([[1],[2]],[[1],[2],[3]],[[7,8],[9,10],[11,12]],[[true,true,true],[true,true,true]],[false,true,false]);
assert.deepEqual(cross.output,[[9,10],[9,10]]);assert.equal(cross.weights[0].length,3);
const extreme=maskedAttention([[1000]],[[1000],[-1000]],[[2],[6]],[[true,true]]);assert.deepEqual(extreme.output,[[2]]);
// Loss denominator is the count selected, not sequence length; no selected loss is undefined.
near(maskedMeanLoss([0.2,0.8,0.4,1.2],[true,true,true,false]).mean,1.4/3);
assert.deepEqual(maskedMeanLoss([0.2,0.8],[false,false]),{count:0,mean:null});
const saved=JSON.stringify(c);maskedMeanLoss([0.2,0.8],[true,false]);assert.equal(JSON.stringify(c),saved);
assert.throws(()=>maskedAttention([[1]],[[1]],[[1]],[[1]]),/布尔/);
assert.throws(()=>maskedAttention([[1]],[[1],[2]],[[1]],[[true,true]]),/不匹配/);
assert.throws(()=>maskedAttention([[NaN]],[[1]],[[1]],[[true]]),/有限/);
assert.throws(()=>run(f,causal,[true]),/不匹配/);
assert.throws(()=>maskedMeanLoss([1],[true,false]),/不匹配/);
assert.throws(()=>visibility(0,2,'causal'),/无效/);
const html=fs.readFileSync(path.join(__dirname,'../attention-masks.html'),'utf8');const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);assert.ok((html.match(/class="(?:numeric|choice)-exercise"/g)||[]).length>=3);

// Player wiring & mask stage visual checks (Batch 3).
{
  const vm = require('node:vm');
  const source = fs.readFileSync(path.join(__dirname, '../assets/attention-masks.js'), 'utf8');
  assert.doesNotMatch(source, /setTimeout|setInterval/);
  assert.ok(html.includes('id="maskStageStrip"'));
  assert.ok(html.includes('id="maskLossPanel"'));
  const makeClassList = () => {
    const s = new Set();
    return {
      add: c => s.add(c),
      remove: c => s.delete(c),
      toggle: (c, f) => (f === undefined ? (s.has(c) ? s.delete(c) : s.add(c)) : (f ? s.add(c) : s.delete(c))),
      contains: c => s.has(c)
    };
  };
  const makeNode = (id = '', extra = {}) => ({
    id, value: '', checked: false, hidden: false, disabled: false, innerHTML: '', textContent: '',
    dataset: {}, classList: makeClassList(), style: {}, parentNode: { style: {}, parentNode: {} },
    listeners: {},
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    querySelectorAll() { return []; },
    ...extra
  });
  const nodes = new Map();
  for (const id of ids) nodes.set(id, makeNode(id));
  nodes.get('maskMode').value = 'causal';
  nodes.get('maskClearQuery').checked = true;
  for (let i = 0; i < 4; i++) nodes.get('lossKeep' + i).checked = true;
  const stepBlocks = [1, 2, 3].map(n => makeNode('ms' + n, { hidden: true, dataset: { maskStep: String(n) } }));
  const pills = [1, 2, 3, 4].map(n => makeNode('mp' + n, { dataset: { maskPill: String(n) } }));
  nodes.get('maskStageStrip').querySelectorAll = () => pills;
  const maskLab = makeNode('maskLab');
  let attached = null;
  const sandbox = {
    console,
    Lesson: {
      attachPlayer(opts) {
        attached = opts;
        return { play() {}, stop() {}, sync() {}, isPlaying: () => false };
      }
    },
    document: {
      getElementById: id => nodes.get(id) || null,
      querySelector: sel => (sel === '.mask-lab' ? maskLab : null),
      querySelectorAll: sel => (sel === '[data-mask-step]' ? stepBlocks : [])
    }
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(source, sandbox);
  assert.ok(attached, 'Lesson.attachPlayer should be called');
  assert.equal(attached.total, 4);
  assert.equal(attached.current(), 0);
  assert.equal(attached.stopOnContainer, maskLab);
  assert.ok(stepBlocks.every(b => b.hidden));

  assert.equal(attached.step(), true);
  assert.equal(attached.current(), 1);
  assert.equal(stepBlocks[0].hidden, false);
  assert.equal(stepBlocks[1].hidden, true);
  assert.equal(pills[0].classList.contains('active'), true);

  assert.equal(attached.step(), true);
  assert.equal(attached.current(), 2);
  assert.equal(stepBlocks[1].hidden, false);
  assert.ok(nodes.get('maskAfter').innerHTML.includes('mask-cell-blocked'));
  assert.ok(nodes.get('maskAfter').innerHTML.includes('−∞'));

  assert.equal(attached.step(), true);
  assert.equal(attached.current(), 3);
  assert.equal(stepBlocks[2].hidden, false);
  assert.ok(nodes.get('maskWeights').innerHTML.includes('mask-cell-zero'));

  assert.equal(attached.step(), false);
  assert.equal(attached.current(), 4);
  assert.equal(pills[3].classList.contains('active'), true);
  assert.equal(nodes.get('maskLossPanel').style.borderColor, '#3866d9');
  assert.match(attached.describe(4, 4), /Loss Mask/);

  attached.reset();
  assert.equal(attached.current(), 0);
  assert.ok(stepBlocks.every(b => b.hidden));
}
console.log('attention-masks: independent numeric, causality, leakage, all-masked, padding, loss, structure and player checks passed');
