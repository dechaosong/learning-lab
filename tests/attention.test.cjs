const assert = require('node:assert/strict');
const {stableSoftmax, attention} = require('../assets/attention.js');
const near = (a,b,tol=1e-12) => assert.ok(Math.abs(a-b)<tol, `${a} != ${b}`);
const vecNear = (a,b) => { assert.equal(a.length,b.length); a.forEach((x,i)=>near(x,b[i])); };
// Independent analytical two-key reference from the course specification.
const two = attention([[1,0]],[[1,0],[0,1]],[[2,0],[0,2]]);
near(two.weights[0][0],0.6697615493266569);
near(two.output[0][0],1.3395230986533138);
near(two.output[0][1],0.6604769013466862);
// Three-key reference: e = exp(1/sqrt(2)), denominator 2e+1.
const e = Math.exp(1/Math.sqrt(2)), den=2*e+1;
const Q=[[1,0],[0,1],[1,1]], V=[[2,0],[0,2],[2,2]];
const result=attention(Q,Q,V);
const q0=[[0,0],Q[1],Q[2]], beforeV=attention(q0,Q,V),afterV=attention(q0,Q,[[3,0],[-1,2],[2,2]]);
assert.deepEqual(beforeV.weights,afterV.weights);
vecNear(beforeV.output[0],afterV.output[0]);
near(afterV.output[1][0]-beforeV.output[1][0],(1-e)/den);
assert.deepEqual(result.raw,[[1,0,1],[0,1,1],[1,1,2]]);
vecNear(result.weights[0],[e/den,1/den,e/den]);
vecNear(result.output[0],[4*e/den,2*(1+e)/den]);
assert.equal(result.output.length,3); assert.equal(result.output[0].length,2);
const unequal = attention([[1,0]], [[1,0],[0,1]], [[1,2,3],[4,5,6]]);
assert.equal(unequal.output.length,1); assert.equal(unequal.output[0].length,3);
near(unequal.output[0][2], 3 * two.weights[0][0] + 6 * two.weights[0][1]);
const valueOnly = attention(Q,Q,[[2,0],[2,2],[2,2]]);
assert.deepEqual(valueOnly.weights,result.weights);
near(valueOnly.output[0][0]-result.output[0][0],2*result.weights[0][1]);
result.weights.forEach(row=>near(row.reduce((a,b)=>a+b,0),1));
near(result.weights.flat().reduce((a,b)=>a+b,0),3);
// Row normalization: changing query row 0 must not affect other rows.
const changed=attention([[2,-1],Q[1],Q[2]],Q,V);
assert.deepEqual(changed.weights.slice(1),result.weights.slice(1));
assert.deepEqual(changed.output.slice(1),result.output.slice(1));
// Zero query and equal values are separate invariants.
vecNear(attention([[0,0]],Q,V).weights[0],[1/3,1/3,1/3]);
vecNear(attention([[0,0]],Q,V).output[0],[4/3,4/3]);
attention(Q,Q,[[2,-1],[2,-1],[2,-1]]).output.forEach(row=>vecNear(row,[2,-1]));
vecNear(stableSoftmax([1000,1000,1000]),[1/3,1/3,1/3]);
vecNear(stableSoftmax([10000,10001]),[1/(1+Math.E),Math.E/(1+Math.E)]);
vecNear(stableSoftmax([-10000,-9999]),[1/(1+Math.E),Math.E/(1+Math.E)]);
vecNear(stableSoftmax([1e308,-1e308]),[1,0]);
vecNear(stableSoftmax([1,2,3]),stableSoftmax([1001,1002,1003]));
const extreme=attention([[1000,0]],Q,V);
extreme.output[0].forEach(x=>assert.ok(Number.isFinite(x)));
vecNear(extreme.weights[0],[.5,0,.5]);
assert.ok(attention([[1,0]],[[1,0],[0,1]],[[2,0],[0,2]],false).weights[0][0]>two.weights[0][0]);
for(const bad of [[],[NaN],[Infinity],[-Infinity]]) assert.throws(()=>stableSoftmax(bad));
assert.throws(()=>attention([[1,0]],[[1]],[[1,2]]));
assert.throws(()=>attention([[1,0]],[[1,0],[2,0]],[[1,2]]));
assert.throws(()=>attention([[1,0],[1]],Q,V));
assert.throws(()=>attention([[1e300]],[[1e300]],[[1]]));

// Player wiring & stage visual checks (Batch 3).
{
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const html = fs.readFileSync(path.join(__dirname, '../attention.html'), 'utf8');
  const source = fs.readFileSync(path.join(__dirname, '../assets/attention.js'), 'utf8');
  assert.doesNotMatch(source, /setTimeout|setInterval/);
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(html.includes('id="attentionStageStrip"'));
  assert.ok(html.includes('id="attentionFlowDiagram"'));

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
    dataset: {}, classList: makeClassList(), style: {}, parentNode: { parentNode: {} },
    listeners: {}, attrs: {},
    setAttribute(k, v) { this.attrs[k] = String(v); },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    ...extra
  });
  const nodes = new Map();
  for (const id of ids) nodes.set(id, makeNode(id));
  nodes.get('queryRow').value = '0';
  nodes.get('keyCol').value = '0';
  nodes.get('attentionFlowDiagram').hidden = true;
  const stageBlocks = [1, 2, 3, 4].map(n => makeNode('stage' + n, { hidden: true, dataset: { attnStage: String(n) } }));
  const pills = [1, 2, 3, 4].map(n => makeNode('pill' + n, { dataset: { stagePill: String(n) } }));
  nodes.get('attentionStageStrip').querySelectorAll = () => pills;
  const matrixInputs = [];
  const initVals = { Q: [[1,0],[0,1],[1,1]], K: [[1,0],[0,1],[1,1]], V: [[2,0],[0,2],[2,2]] };
  for (const m of ['Q', 'K', 'V']) {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 2; c++) {
        matrixInputs.push(makeNode('', { value: String(initVals[m][r][c]), dataset: { matrix: m, row: String(r), col: String(c) } }));
      }
    }
  }
  let attached = null, synced = 0, stopped = 0;
  const workbench = makeNode('workbench');
  const sandbox = {
    console,
    Lesson: {
      attachPlayer(opts) {
        attached = opts;
        return { play() {}, stop() { stopped++; }, sync() { synced++; }, isPlaying: () => false };
      }
    },
    document: {
      getElementById: id => nodes.get(id) || null,
      querySelector: sel => {
        if (sel === '.attention-workbench') return workbench;
        const m = sel.match(/^\[data-attn-stage="(\d+)"\]$/);
        if (m) return stageBlocks[Number(m[1]) - 1];
        return null;
      },
      querySelectorAll: sel => {
        if (sel === '[data-attn-stage]') return stageBlocks;
        if (sel === '[data-matrix]') return matrixInputs;
        if (sel === '.attention-editors') return [makeNode('editors')];
        return [];
      }
    }
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(source, sandbox);
  assert.ok(attached, 'Lesson.attachPlayer should be called');
  assert.equal(attached.total, 4);
  assert.equal(attached.current(), 0);
  assert.equal(attached.stopOnContainer, workbench);
  assert.ok(stageBlocks.every(b => b.hidden));
  assert.equal(nodes.get('attentionFlowDiagram').hidden, true);

  for (let s = 1; s <= 4; s++) {
    const cont = attached.step();
    assert.equal(attached.current(), s);
    assert.equal(cont, s < 4);
    assert.equal(stageBlocks[s - 1].hidden, false);
    assert.equal(pills[s - 1].classList.contains('active'), true);
    if (s > 1) assert.equal(pills[s - 2].classList.contains('done'), true);
  }
  assert.equal(nodes.get('attentionFlowDiagram').hidden, false);
  assert.ok(nodes.get('attentionFlowDiagram').innerHTML.includes('Q·K'));
  assert.ok(nodes.get('attentionFlowDiagram').innerHTML.includes('1.6'));
  assert.match(attached.describe(4, 4), /加权求和 V/);
  attached.reset();
  assert.equal(attached.current(), 0);
  assert.ok(stageBlocks.every(b => b.hidden));
  assert.equal(nodes.get('attentionFlowDiagram').hidden, true);
  assert.ok(synced > 0);
}
console.log('attention: independent reference, row reduction, extreme logits, shape, invariant and player checks passed');
