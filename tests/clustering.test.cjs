'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const crypto = require('node:crypto');
const C = require('../assets/clustering.js');
const close = (a,b,tolerance=1e-10) => assert.ok(Math.abs(a-b)<=tolerance*Math.max(1,Math.abs(b)),`${a} != ${b}`);
const cfg = (extra={}) => ({points:C.PRESETS.books,k:2,mode:'farthest',scale:[1,1],seed:20261025,maxRounds:20,...extra});

// Independent objective oracle: a group's mean-centered SSE equals pairwise
// squared separations / group size. No implementation distance/update function is used.
function partitionCost(points,labels,k) {
  let cost=0;
  for(let group=0;group<k;group++) {
    const rows=points.filter((_,i)=>labels[i]===group);
    if(!rows.length)continue;
    let pairwise=0;
    for(let a=0;a<rows.length;a++)for(let b=0;b<a;b++)
      pairwise+=(rows[a][0]-rows[b][0])**2+(rows[a][1]-rows[b][1])**2;
    cost+=pairwise/rows.length;
  }
  return cost;
}
function allTwoPartitions(points) {
  const costs=[];
  // Fix first point in group 0; exclude the all-0 assignment.
  for(let mask=1;mask<2**(points.length-1);mask++) {
    const labels=[0,...points.slice(1).map((_,i)=>(mask>>i)&1)];
    costs.push({labels,cost:partitionCost(points,labels,2)});
  }
  return costs;
}

test('default first assignment is the independent hand-calculated 6×2 table',()=> {
  const before=C.create(cfg()),s=C.step(before);
  assert.deepEqual(s.init.indices,[0,5]);
  assert.deepEqual(s.distances,[[0,100],[4,80],[5,61],[61,5],[65,5],[100,0]]);
  assert.deepEqual(s.labels,[0,0,0,1,1,1]);
  assert.deepEqual(s.contributions,[0,4,5,5,5,0]);
  assert.equal(s.sse,19);assert.equal(s.round,0);assert.equal(s.phase,'update');
  assert.equal(before.labels,null);assert.equal(before.history.length,0);
});

test('default update, same-source contributions and stable stop have exact reference values',()=> {
  const first=C.step(C.create(cfg())),updated=C.step(first),done=C.step(updated);
  close(updated.centers[0][0],5/3);close(updated.centers[0][1],2);
  assert.deepEqual(updated.centers[1],[8,6]);
  const values=[13/9,13/9,16/9,1,1,2];
  updated.contributions.forEach((v,i)=>close(v,values[i]));
  close(updated.sse,26/3);close(updated.sse/6,13/9);
  assert.equal(updated.phase,'assign');assert.equal(updated.done,false);
  assert.equal(done.reason,'stable');assert.equal(done.round,1);
  assert.deepEqual(done.history.map(h=>h.action),['assign','update','assign']);
  done.history.forEach((h,i)=>close(h.sse,[19,26/3,26/3][i]));
  assert.strictEqual(C.step(done),done);assert.strictEqual(C.run(done),done);
  assert.deepEqual(first.centers,[[1,1],[9,7]]);
  assert.deepEqual(first.history[0].centers,[[1,1],[9,7]]);
});

test('one-center optimum is total mean, verified by pairwise variance identity',()=> {
  const s=C.run(C.create(cfg({k:1})));
  close(s.centers[0][0],29/6);close(s.centers[0][1],4);
  close(s.sse,557/6);
  close(s.sse,partitionCost(C.PRESETS.books,[0,0,0,0,0,0],1));
  assert.deepEqual(s.labels,[0,0,0,0,0,0]);assert.equal(s.reason,'stable');
});

test('exhaustive seven unlabeled bipartitions certify the four-corner global optimum',()=> {
  const costs=allTwoPartitions(C.PRESETS.rectangle).map(x=>x.cost).sort((a,b)=>a-b);
  assert.equal(costs.length,7);
  [4,80/3,80/3,80/3,80/3,36,40].forEach((v,i)=>close(costs[i],v));
  const bad=C.run(C.create(cfg({points:C.PRESETS.rectangle,mode:'first'})));
  const good=C.run(C.create(cfg({points:C.PRESETS.rectangle})));
  assert.deepEqual(bad.centers,[[3,0],[3,2]]);assert.equal(bad.sse,36);
  assert.deepEqual(good.centers,[[0,1],[6,1]]);assert.equal(good.sse,4);
  assert.equal(bad.reason,'stable');assert.equal(good.reason,'stable');
  assert.ok(bad.sse>Math.min(...costs));assert.equal(good.sse,Math.min(...costs));
});

test('scale changes the metric, its preferred partition and actual initialization outcome',()=> {
  const extra={points:C.PRESETS.rectangle,scale:[1,4]};
  const a=C.run(C.create(cfg({...extra,mode:'first'}))),b=C.run(C.create(cfg(extra))),seeded=C.run(C.create(cfg({...extra,mode:'seeded'})));
  assert.equal(a.sse,36);assert.equal(b.sse,36);assert.equal(seeded.sse,64);
  assert.deepEqual(b.centers,[[3,0],[3,8]]);
  const transformed=[[0,0],[0,8],[6,0],[6,8]];
  assert.equal(partitionCost(transformed,[0,0,1,1],2),64);
  assert.equal(partitionCost(transformed,[0,1,0,1],2),36);
  assert.equal(C.distance2([0,0],[6,8]),100);
});

test('equal distances prefer the smaller cluster ID, including identical centers',()=> {
  assert.deepEqual(C.assign([[1,0],[0,0]],[[0,0],[2,0]]).labels,[0,0]);
  assert.deepEqual(C.assign([[3,4]],[[1,2],[1,2],[1,2]]).labels,[0]);
  const s=C.step(C.create(cfg({mode:'same'})));
  assert.deepEqual(s.labels,[0,0,0,0,0,0]);assert.deepEqual(s.empty,[1]);
  const u=C.step(s);assert.deepEqual(u.centers[1],[1,1]);
  assert.deepEqual(u.counts,[6,0]);
});

test('duplicate coordinates cannot fill K; no fake observations or divide-by-zero',()=> {
  for(const mode of ['first','farthest','seeded','same','d2']) {
    const s=C.run(C.create(cfg({points:C.PRESETS.duplicate,k:3,mode})));
    assert.equal(s.points.length,4);assert.equal(s.sse,0);assert.equal(s.reason,'stable');
    assert.deepEqual(s.counts,[4,0,0]);assert.deepEqual(s.empty,[1,2]);
    assert.deepEqual(s.centers,[[2,2],[2,2],[2,2]]);
  }
  const u=C.update([[0,0],[4,0]],[0,0],[[0,0],[9,9]]);
  assert.deepEqual(u.centers,[[2,0],[9,9]]);assert.equal(u.sse,8);
});

test('seeded row initialization is reproducible, without replacement and documented',()=> {
  const a=C.create(cfg({mode:'seeded'})),b=C.create(cfg({mode:'seeded'}));
  assert.deepEqual(a.init,b.init);assert.deepEqual(a.init.indices,[4,1]);
  assert.equal(a.init.draws,5);assert.equal(a.init.state,3841273728);
  for(const seed of [0,1,42,20261025,4294967295]) {
    const s=C.create(cfg({seed,k:3,mode:'seeded'}));
    assert.equal(new Set(s.init.indices).size,3);
    assert.ok(s.init.indices.every(i=>i>=0 && i<6));
  }
  const after=C.run(a);assert.deepEqual(a.init,b.init);assert.equal(a.history.length,0);
  close(after.sse,26/3);
});

test('round limit includes final nearest assignment and does not falsely claim convergence',()=> {
  const s=C.run(C.create(cfg({mode:'first',maxRounds:1})));
  assert.equal(s.round,1);assert.equal(s.reason,'limit');assert.equal(s.done,true);
  assert.equal(s.history.length,3);assert.equal(s.lastAction,'assign');
  assert.deepEqual(s.labels,[0,0,0,1,1,1]);close(s.sse,20.625);
  assert.deepEqual(s.centers,[[2,1.5],[6.25,5.25]]);
  assert.notEqual(s.centers[0][0],5/3);
  assert.deepEqual(s.labels,C.assign(s.points,s.centers).labels);
  const stableAtLimit=C.run(C.create(cfg({maxRounds:1})));
  assert.equal(stableAtLimit.reason,'stable');
});

test('all small data/mode/K/scale cases preserve phase contracts and nonincreasing objective',()=> {
  let count=0;
  for(const points of Object.values(C.PRESETS))for(const k of [1,2,3])for(const mode of ['first','farthest','seeded','same','d2'])for(const scale of [[1,1],[1,4],[.1,10]]) {
    let s=C.create(cfg({points,k,mode,scale}));
    while(!s.done) {
      const old=s;s=C.step(s);
      assert.ok(s.history.length<=41);
      if(old.sse!==null)assert.ok(s.sse<=old.sse+1e-9);
      close(s.sse,s.contributions.reduce((a,b)=>a+b,0));
      if(s.lastAction==='assign') {
        s.distances.forEach((row,i)=>close(row[s.labels[i]],Math.min(...row)));
      } else {
        close(s.sse,partitionCost(s.points,s.labels,k));
      }
      assert.equal(s.points.length,points.length);
    }
    if(s.reason==='stable')close(s.sse,partitionCost(s.points,s.labels,k));
    count++;
  }
  assert.equal(count,135);
});

test('independent probe applies fitted scale and leaves complete training state unchanged',()=> {
  const s=C.run(C.create(cfg({scale:[2,3]}))),before=JSON.stringify(s);
  const p=C.probe(s,['4','4']);assert.deepEqual(p.point,[8,12]);
  assert.equal(p.distances[0].length,2);assert.equal(JSON.stringify(s),before);
  assert.throws(()=>C.probe(s,['','4']));assert.equal(JSON.stringify(s),before);
  assert.throws(()=>C.probe(null,[1,2]));
});

test('input parsing rejects blank/nonfinite/hex/out-of-range/incomplete values without mutating inputs',()=> {
  assert.deepEqual(C.parsePoints('1, 2\n3 4'),[[1,2],[3,4]]);
  for(const text of ['', '1,2', '1,2\n', '1,2\n3,', '1,2,3\n4,5', '1,2\nNaN,3','1,2\nInfinity,3','1,2\n0x10,3','1,2\n1e-9999,3']) assert.throws(()=>C.parsePoints(text),text);
  for(const extra of [{k:''},{k:4},{k:1.5},{scale:[0,1]},{scale:[1,11]},{scale:[1]},{seed:-1},{seed:4294967296},{seed:'NaN'},{mode:'k-means++'},{maxRounds:0},{maxRounds:21},{maxRounds:1.5},{points:[[1,2],[3,Infinity]]}]) assert.throws(()=>C.create(cfg(extra)),JSON.stringify(extra));
  const raw=cfg(),snapshot=JSON.stringify(raw);C.run(C.create(raw));assert.equal(JSON.stringify(raw),snapshot);
});

const html=fs.readFileSync(path.join(__dirname,'../clustering.html'),'utf8');
function ui() {
  const elements=new Map();
  class Element {
    constructor(id) { this.id=id;this.value='';this.textContent='';this.innerHTML='';this.hidden=false;this.disabled=false;this.events={}; }
    addEventListener(name,fn) { (this.events[name] ||= []).push(fn); }
    fire(name='click',extra={}) { for(const fn of this.events[name]||[])fn({target:this,preventDefault(){},...extra}); }
  }
  for(const match of html.matchAll(/\bid="([^"]+)"/g))elements.set(match[1],new Element(match[1]));
  const values={clPreset:'books',clPoints:C.PRESETS.books.map(p=>p.join(', ')).join('\n'),clK:'2',clInit:'farthest',clScaleX:'1',clScaleY:'1',clSeed:'20261025',clMax:'20',clProbeX:'4',clProbeY:'4'};
  for(const [id,value] of Object.entries(values))elements.get(id).value=value;
  const context={document:{getElementById:id=>{assert.ok(elements.has(id),'missing DOM id '+id);return elements.get(id);}}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../assets/clustering.js'),'utf8'),context);
  return id=>elements.get(id);
}

test('UI single steps expose correct values, stop controls, and reset invalidates the result',()=> {
  const $=ui();assert.equal($('clResults').hidden,true);
  $('clNext').fire();assert.match($('clSummary').textContent,/SSE=19；/);assert.match($('clNext').textContent,/更新/);
  $('clNext').fire();assert.match($('clSummary').textContent,/8.666667/);assert.match($('clNext').textContent,/重新分配/);
  $('clNext').fire();assert.equal($('clNext').disabled,true);assert.equal($('clAll').disabled,true);assert.match($('clStatus').textContent,/归属与上一轮相同/);
  $('clReset').fire();assert.equal($('clResults').hidden,true);assert.equal($('clNext').disabled,false);assert.equal($('clPoints').value,C.PRESETS.books.map(p=>p.join(', ')).join('\n'));
});

test('UI configuration edits hide old computations and comparison; invalid input cannot reuse old results',()=> {
  const $=ui();$('clAll').fire();$('clCompare').fire();assert.equal($('clComparison').hidden,false);
  $('clScaleY').value='0';$('clScaleY').fire('input');assert.equal($('clResults').hidden,true);assert.equal($('clComparison').hidden,true);
  $('clAll').fire();assert.equal($('clResults').hidden,true);assert.match($('clError').textContent,/尺度/);
  $('clScaleY').value='4';$('clScaleY').fire('input');$('clAll').fire();assert.equal($('clResults').hidden,false);
  $('clPoints').value='1,2\n3,';$('clPoints').fire('input');$('clNext').fire();assert.equal($('clResults').hidden,true);assert.ok($('clError').textContent);
});

test('UI probe and independent comparison keep current fit; probe error clears only local response',()=> {
  const $=ui();$('clAll').fire();const summary=$('clSummary').textContent,history=$('clHistory').innerHTML;
  $('clPredict').fire();assert.match($('clProbeResult').textContent,/最近C/);
  $('clProbeX').value='';$('clProbeX').fire('input');assert.equal($('clProbeResult').textContent,'');
  $('clPredict').fire();assert.ok($('clProbeError').textContent);assert.equal($('clResults').hidden,false);
  $('clCompare').fire();assert.equal($('clSummary').textContent,summary);assert.equal($('clHistory').innerHTML,history);
  assert.equal($('clComparison').hidden,false);
});

test('UI presets exercise local solution, scale and persistent empty clusters',()=> {
  const $=ui();$('clRectangle').fire();$('clAll').fire();assert.match($('clSummary').textContent,/SSE=36；/);
  $('clCompare').fire();assert.match($('clComparison').innerHTML,/>4<\/td>/);
  $('clDuplicate').fire();$('clAll').fire();assert.match($('clSummary').textContent,/SSE=0；/);assert.match($('clSummary').textContent,/1\/3/);assert.match($('clDiagnostic').textContent,/空簇 C2、C3/);
});

test('HTML exercises, label contracts and hashed asset references are internally complete',()=> {
  assert.equal((html.match(/class="quiz numeric-exercise"/g)||[]).length,7);
  assert.equal((html.match(/class="quiz choice-exercise"/g)||[]).length,3);
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
  for(const match of html.matchAll(/\bfor="([^"]+)"/g))assert.ok(ids.includes(match[1]),match[1]);
  for(const ext of ['js','css']) {
    const asset=fs.readFileSync(path.join(__dirname,'../assets/clustering.'+ext));
    const hash=crypto.createHash('sha256').update(asset).digest('hex').slice(0,12);
    assert.ok(html.includes('assets/clustering.'+ext+'?v='+hash));
  }
  assert.match(html,/运行明确显示“归属稳定”/);
  assert.match(html,/<a href="pca\.html">A\.12 PCA<\/a>/);assert.match(html,/<a href="semantic-id-quantization\.html">F\.06 离散量化<\/a>/);
});

test('full reset restores the independent probe and keyboard Enter only performs nearest-center inference',()=>{
 const $=ui();$('clAll').fire();const history=$('clHistory').innerHTML;
 $('clProbeX').value='3';$('clProbeY').value='2';$('clProbeX').fire('keydown',{key:'Enter'});
 assert.match($('clProbeResult').textContent,/最近C/);assert.equal($('clHistory').innerHTML,history);
 $('clReset').fire();assert.equal($('clProbeX').value,'4');assert.equal($('clProbeY').value,'4');assert.equal($('clResults').hidden,true);assert.equal($('clProbeResult').textContent,'');
});

test('decimal midpoint, a close non-tie, constant centers and duplicate markers',()=>{
  const centers=[[.1,0],[.3,0]];
  const initial=C.step(C.create(cfg({points:[...centers,[.2,0]],mode:'first'})));
  assert.deepEqual(initial.labels,[0,1,0]);
  assert.deepEqual(C.probe(initial,[.2,0]).labels,[0]);
  assert.deepEqual(C.probe(initial,[.200000001,0]).labels,[1]);
  const all=C.run(C.create(cfg({points:[[.1,0],[.1,0],[.1,0]],mode:'first'})));
  assert.equal(all.reason,'stable');assert.equal(all.round,1);
  assert.deepEqual(all.centers,[[.1,0],[.1,0]]);assert.equal(all.sse,0);
  assert.deepEqual(all.labels,[0,0,0]);
  const $=ui();
  $('clPoints').value='0.1,0\n0.3,0\n0.2,0';
  $('clInit').value='first';$('clNext').fire();
  assert.match($('clDistances').innerHTML,/P3.*并列.*并列.*C1/);
  $('clDuplicate').fire();$('clAll').fire();
  assert.match($('clScatter').innerHTML,/P × 4/);
  assert.match($('clScatter').innerHTML,/C × 3/);
  assert.match($('clDistances').innerHTML,/P1.*P2.*P3.*P4/);
});

test('D² sampling records weights and chosen rows, handles zero mass, reset hides trace',()=>{
  const points=[[0,0],[2,0],[6,0]];
  const {init}=C.create(cfg({points,mode:'d2',seed:1,k:3}));
  assert.deepEqual(init.indices,[0,2,1]);
  assert.deepEqual(init.trace[0].weights,[0,4,36]);
  assert.deepEqual(init.trace[0].probabilities,[0,.1,.9]);
  assert.equal(init.trace[0].u,1586005467/4294967296);
  assert.deepEqual(init.trace[1].probabilities,[0,1,0]);
  assert.equal(init.draws,3);
  const duplicate=C.create(cfg({points:C.PRESETS.duplicate,mode:'d2',seed:1,k:3}));
  assert.deepEqual(duplicate.init.indices,[0,1,2]);
  assert.equal(duplicate.init.draws,1);
  assert.ok(duplicate.init.trace.every(t=>t.probabilities===null && t.u===null));
  const $=ui();
  $('clPoints').value='0,0\n2,0\n6,0';$('clSeed').value='1';$('clInit').value='d2';$('clNext').fire();
  assert.match($('clInitReadout').textContent,/P1 → P3/);
  assert.match($('clD2').innerHTML,/P2.*0\.1.*P3.*0\.9.*选中/);
  $('clCompare').fire();assert.match($('clComparison').innerHTML,/D²/);
  $('clReset').fire();$('clNext').fire();assert.equal($('clD2').hidden,true);
});
