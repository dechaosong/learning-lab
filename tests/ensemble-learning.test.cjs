'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const C=require('../assets/ensemble-learning-core.js');
const near=(a,b,tol=1e-11)=>assert.ok(Math.abs(a-b)<=tol,`${a} != ${b}`);
const mean=ys=>ys.reduce((s,y)=>s+y,0)/ys.length;
const sse=ys=>ys.reduce((s,y)=>s+(y-mean(ys))**2,0);
const mse=(rows,predict)=>mean(rows.map(row=>(row.y-predict(row))**2));
const fitOptions=(s,mtry=2)=>({maxDepth:s.config.maxDepth,minLeaf:s.config.minLeaf,mtry});
function run(config={}) { let state=C.create(config); while(!state.done)state=C.step(state); return state; }
function assertFrozen(value) {
  if (!value || typeof value!=='object') return;
  assert.ok(Object.isFrozen(value));
  Object.values(value).forEach(assertFrozen);
}
// Independent arithmetic: BigInt multiplication, high bucket division, tail rejection.
function oracleDraw(rng,n) {
  const range=1n<<32n,width=range/BigInt(n),limit=width*BigInt(n);
  let value;
  do { rng.state=Number((1664525n*BigInt(rng.state)+1013904223n)%range); rng.calls++; value=BigInt(rng.state); } while(value>=limit);
  return Number(value/width);
}
// Exhaustive independent CART oracle. No core candidate helpers or fitting code.
function oracleTree(rows,maxDepth,minLeaf,depth=0) {
  const values=rows.map(r=>r.y),node={mean:mean(values),sse:sse(values),n:rows.length,isLeaf:true};
  if(depth>=maxDepth)return node;
  const candidates=[];
  for(const feature of ['x','z']) {
    const unique=Array.from(new Set(rows.map(r=>r[feature]))).sort((a,b)=>a-b);
    for(let i=1;i<unique.length;i++) {
      const threshold=(unique[i-1]+unique[i])/2,left=rows.filter(r=>r[feature]<=threshold),right=rows.filter(r=>r[feature]>threshold);
      if(left.length<minLeaf||right.length<minLeaf)continue;
      candidates.push({feature,threshold,left,right,sse:sse(left.map(r=>r.y))+sse(right.map(r=>r.y))});
    }
  }
  candidates.sort((a,b)=>Math.abs(a.sse-b.sse)>1e-12?a.sse-b.sse:['x','z'].indexOf(a.feature)-['x','z'].indexOf(b.feature)||a.threshold-b.threshold);
  const chosen=candidates[0];
  if(!chosen||node.sse-chosen.sse<=1e-12)return node;
  return {...node,isLeaf:false,feature:chosen.feature,threshold:chosen.threshold,left:oracleTree(chosen.left,maxDepth,minLeaf,depth+1),right:oracleTree(chosen.right,maxDepth,minLeaf,depth+1)};
}
function compareTrees(tree,expected) {
  assert.equal(tree.n,expected.n); near(tree.mean,expected.mean);near(tree.sse,expected.sse);assert.equal(tree.isLeaf,expected.isLeaf);
  if(!tree.isLeaf){assert.equal(tree.feature,expected.feature);near(tree.threshold,expected.threshold);compareTrees(tree.left,expected.left);compareTrees(tree.right,expected.right);}
}
const oracleValue=(tree,p)=>tree.isLeaf?tree.mean:oracleValue(p[tree.feature]<=tree.threshold?tree.left:tree.right,p);

test('UMD loads without DOM, network, storage, or CommonJS',()=>{
  const sandbox={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../assets/ensemble-learning-core.js'),'utf8'),sandbox);
  assert.equal(typeof sandbox.EnsembleLearningCore.create,'function');
  assert.equal(sandbox.EnsembleLearningCore.DATA.train.length,16);
});

test('public synthetic train/validation identity, noise, mean and variance',()=>{
  assert.equal(C.DATA.train.length,16);assert.equal(C.DATA.validation.length,8);
  C.DATA.train.forEach((r,i)=>{assert.deepEqual(r,{id:'T'+(i+1),x:1+Math.floor(i/4),z:i%4,y:2*Number(i>=8)+Number(i%4>=2)});});
  const clean=C.trainingRows(false),noisy=C.trainingRows();
  assert.deepEqual(noisy.filter((r,i)=>r.y!==clean[i].y).map(r=>r.id),['T11']);assert.equal(noisy[10].y,7);
  near(mean(noisy.map(r=>r.y)),1.75);near(sse(noisy.map(r=>r.y))/16,2.9375);
  assert.deepEqual(C.nodeStats(noisy),{n:16,mean:1.75,sse:47});
  assert.deepEqual(C.DATA.validation.map(r=>r.y),[0,0,1,1,2,2,3,3]);
  assertFrozen(C.DATA);assertFrozen(noisy);
});

test('CART independent oracle, full candidate SSE, tie order, thresholds, and work',()=>{
  for(const noise of [false,true])for(const maxDepth of [1,2])for(const minLeaf of [1,2,3,4]) {
    const rows=C.trainingRows(noise),fit=C.fitTree(rows,{maxDepth,minLeaf,mtry:2},{state:0,calls:0});
    compareTrees(fit.tree,oracleTree(rows,maxDepth,minLeaf));
    assert.equal(fit.work.candidateScores,fit.trace.reduce((s,e)=>s+e.candidates.length,0));
    for(const event of fit.trace)for(const candidate of event.candidates) {
      const source=event.path==='root'?rows:(function find(node){if(node.path===event.path)return node;return node.isLeaf?null:find(node.left)||find(node.right);})(fit.tree).sourceIds.map(id=>rows.find(r=>r.id===id));
      const left=source.filter(r=>r[candidate.feature]<=candidate.threshold),right=source.filter(r=>r[candidate.feature]>candidate.threshold);
      near(candidate.leftSSE,sse(left.map(r=>r.y)));near(candidate.rightSSE,sse(right.map(r=>r.y)));
      near(candidate.sse,candidate.leftSSE+candidate.rightSSE);near(candidate.gain,event.sse-candidate.sse);
      assert.equal(candidate.allowed,left.length>=minLeaf&&right.length>=minLeaf);
    }
  }
  const tied=[{id:'a',x:0,z:0,y:0},{id:'b',x:1,z:1,y:1},{id:'c',x:2,z:2,y:0}];
  const fit=C.fitTree(tied);assert.equal(fit.tree.feature,'x');assert.equal(fit.tree.threshold,.5);
  const single=C.create().single.tree;
  assert.equal(single.feature,'x');assert.equal(single.threshold,2.5);near(single.left.mean,.5);near(single.right.mean,3);
  const stats=C.summary(C.create()).single;near(stats.trainMSE,1.375);near(stats.validationMSE,.375);
  assert.equal(C.predictTree(single,{x:2.5,z:99}),.5);assert.equal(C.predictTree(single,{x:2.50001,z:0}),3);
  assert.deepEqual(C.leafList(single).map(l=>l.path),['L','R']);
});

test('bootstrap repeated records contribute multiplicity to mean, n, SSE and minLeaf',()=>{
  const a={id:'a',x:0,z:0,y:0},b={id:'b',x:1,z:1,y:4};
  const rows=[a,a,a,b],fit=C.fitTree(rows,{minLeaf:2,maxDepth:2});
  assert.equal(fit.tree.n,4);near(fit.tree.mean,1);near(fit.tree.sse,12);assert.equal(fit.tree.isLeaf,true);
  assert.deepEqual(fit.tree.sourceIds,['a','a','a','b']);
  assert.ok(fit.trace[0].candidates.every(c=>c.leftN===3&&c.rightN===1&&!c.allowed));
  const split=C.fitTree(rows,{minLeaf:1,maxDepth:1}).tree;
  assert.equal(split.left.n,3);assert.equal(split.right.n,1);near(split.left.sse+split.right.sse,0);
  assert.throws(()=>C.fitTree([a,{...a,y:1}]),/conflicting/);
});

test('LCG uint32 and unbiased high-bucket sampling independently reproduce boundary seeds',()=>{
  for(const seed of [0,7,0x80000000,0xffffffff])for(const n of [1,2,3,16,2147483649,4294967296]) {
    let actual={state:seed,calls:0};const expected={...actual};
    for(let i=0;i<40;i++) {
      const value=oracleDraw(expected,n),next=C.randomInt(actual,n);
      assert.equal(next.value,value);assert.deepEqual(next.rng,expected);assert.ok(value>=0&&value<n);actual=next.rng;
    }
    if(n===2147483649)assert.ok(actual.calls>40,'tail rejection must count calls');
  }
});

test('every round independently reproduces shared BAG/RF bootstrap and separate per-node feature RNG',()=>{
  for(const seed of [0,7,0xffffffff])for(const maxDepth of [1,2]) {
    let state=C.create({seed,maxDepth,rounds:20});const sample={state:seed,calls:0},feature={state:(seed^0x9e3779b9)>>>0,calls:0};
    while(!state.done) {
      const prevSample=sample.calls,prevFeature=feature.calls,indices=Array.from({length:16},()=>oracleDraw(sample,16));
      state=C.step(state);const event=state.last;
      assert.deepEqual(event.sampleIndices,indices);assert.deepEqual(state.bag.at(-1).sampleIndices,state.forest.at(-1).sampleIndices);
      assert.deepEqual(event.sampleIds,indices.map(i=>'T'+(i+1)));assert.equal(event.sampleCalls,sample.calls-prevSample);
      assert.deepEqual(state.rng.sample,sample);
      const trace=state.forest.at(-1).trace;
      for(const node of trace)if(node.featuresTried.length)assert.deepEqual(node.featuresTried,[['x','z'][oracleDraw(feature,2)]]);
      assert.deepEqual(state.rng.feature,feature);assert.equal(event.featureCalls,feature.calls-prevFeature);
      assert.deepEqual(event.featureChoices,trace.filter(n=>n.featuresTried.length).map(n=>({path:n.path,featuresTried:n.featuresTried})));
      const sampled=indices.map(i=>state.rows[i]);compareTrees(state.bag.at(-1).tree,oracleTree(sampled,maxDepth,1));
      event.counts.forEach((entry,i)=>{assert.equal(entry.id,'T'+(i+1));assert.equal(entry.count,indices.filter(j=>j===i).length);});
      assert.equal(event.counts.reduce((s,r)=>s+r.count,0),16);
      assert.deepEqual(event.oobIds,event.counts.filter(r=>r.count===0).map(r=>r.id));
      assert.equal(state.bag.at(-1).tree.n,16);assert.deepEqual(state.bag.at(-1).tree.sourceIds,event.sampleIds);
    }
  }
  const first=C.step(C.create());
  assert.deepEqual(first.last.sampleIndices,[3,14,9,14,0,13,5,0,1,15,15,8,7,8,9,12]);
  assert.deepEqual(first.rng,{sample:{state:3338981911,calls:16},feature:{state:1129305605,calls:1}});
});

test('RF draws per node, can differ across children and stops without feature fallback',()=>{
  let varied=false;
  for(let seed=0;seed<20;seed++) {
    const state=run({seed,rounds:2,maxDepth:2,bootstrap:false,noise:false});
    for(const item of state.forest) {
      const visited=item.trace.filter(e=>e.featuresTried.length);
      assert.equal(visited.length,3);
      if(new Set(visited.map(e=>e.featuresTried[0])).size>1)varied=true;
    }
  }
  assert.ok(varied);
  const rows=[{id:'a',x:0,z:0,y:0},{id:'b',x:1,z:0,y:2}];
  // seed 682 gives a first uint32 in the high half, choosing z, a constant feature.
  let zSeed=0;while(oracleDraw({state:zSeed,calls:0},2)!==1)zSeed++;
  const rf=C.fitTree(rows,{maxDepth:2,minLeaf:1,mtry:1},{state:zSeed,calls:0});
  assert.deepEqual(rf.tree.featuresTried,['z']);assert.equal(rf.tree.isLeaf,true);assert.equal(rf.tree.stopReason,'constantFeature');
  assert.equal(rf.featureState.calls,1);assert.equal(rf.trace[0].selected,null);
  assert.equal(C.fitTree(rows,{mtry:2}).tree.isLeaf,false);
});

test('BAG/RF aggregate numeric means, GB baseline/residual projection and eta update',()=>{
  const initial=C.create();near(C.summary(initial).boost.trainMSE,2.9375);near(C.summary(initial).boost.validationMSE,1.3125);
  for(const method of ['bag','forest']){assert.equal(C.predict(initial,method,{x:1,z:0}).value,null);assert.equal(C.summary(initial)[method].trainMSE,null);}
  let state=C.step(initial);near(C.summary(state).boost.trainMSE,2.140625);near(C.summary(state).boost.validationMSE,.703125);
  for(const eta of [.05,.3,1,2])for(const noise of [false,true])for(const maxDepth of [1,2]) {
    let s=C.create({eta,noise,maxDepth,rounds:8}),values=s.rows.map(()=>s.boost.initial),previous=C.summary(s).boost.trainMSE;
    while(!s.done) {
      const prior=s;s=C.step(s);const residualRows=s.rows.map((r,i)=>({...r,y:r.y-values[i]}));
      const expected=oracleTree(residualRows,maxDepth,1);compareTrees(s.boost.trees.at(-1).tree,expected);
      s.last.residuals.forEach((row,i)=>{
        near(row.y,s.rows[i].y);near(row.before,values[i]);near(row.residual,row.y-values[i]);near(row.h,oracleValue(expected,s.rows[i]));
        values[i]+=eta*row.h;near(row.after,values[i]);
      });
      const stats=C.summary(s).boost;near(stats.trainMSE,mean(s.rows.map((r,i)=>(r.y-values[i])**2)));
      if(eta===2)near(stats.trainMSE,previous,1e-10);else assert.ok(stats.trainMSE<=previous+1e-11);
      previous=stats.trainMSE;
      for(const row of [...s.rows,...C.DATA.validation])for(const method of ['single','bag','forest','boost']) {
        const actual=C.predict(s,method,row);
        if(method==='single')near(actual.value,C.predictTree(s.single.tree,row));
        else if(method==='boost')near(actual.value,s.boost.initial+eta*s.boost.trees.reduce((sum,item)=>sum+C.predictTree(item.tree,row),0));
        else near(actual.value,mean(s[method].map(item=>C.predictTree(item.tree,row))));
      }
      assert.equal(s.single,prior.single,'single tree must be fitted once');
    }
  }
  const low=C.step(C.create({eta:.1})),high=C.step(C.create({eta:1.8}));
  assert.deepEqual(low.boost.trees[0].tree,high.boost.trees[0].tree,'eta must not change this round residual target');
});

test('OOB membership, covered denominator and MSE independently recompute at each prefix',()=>{
  let s=C.create({rounds:20,maxDepth:2});
  for(let round=0;round<=20;round++) {
    for(const method of ['bag','forest']) {
      const actual=C.oob(s,method),errors=[];
      s.rows.forEach((row,i)=>{
        const eligible=s[method].filter(item=>!item.sampleIndices.includes(i));const item=actual.rows[i];
        assert.equal(item.id,row.id);assert.equal(item.y,row.y);assert.equal(item.count,eligible.length);
        if(!eligible.length){assert.equal(item.prediction,null);assert.equal(item.errorSquared,null);}
        else {const expected=mean(eligible.map(t=>C.predictTree(t.tree,row)));near(item.prediction,expected);near(item.errorSquared,(row.y-expected)**2);errors.push((row.y-expected)**2);}
      });
      assert.equal(actual.total,16);assert.equal(actual.covered,errors.length);
      if(errors.length)near(actual.mse,mean(errors));else assert.equal(actual.mse,null);
    }
    if(round<20)s=C.step(s);
  }
  const first=C.step(C.create());assert.equal(C.oob(first).covered,5);assert.equal(C.oob(first).rows[3].prediction,null);
});

test('without bootstrap BAG clones single, RF remains random, OOB is uncovered',()=>{
  const s=run({bootstrap:false,maxDepth:2,rounds:20});
  for(const item of s.bag)assert.deepEqual(item.tree,s.single.tree);
  assert.equal(s.rng.sample.calls,0);assert.equal(s.rng.sample.state,7);
  assert.ok(s.rng.feature.calls>=20);assert.ok(new Set(s.forest.map(item=>JSON.stringify(item.tree))).size>1);
  for(const event of s.events){assert.deepEqual(event.sampleIndices,Array.from({length:16},(_,i)=>i));assert.equal(event.sampleCalls,0);assert.deepEqual(event.oobIds,[]);}
  for(const method of ['bag','forest']){const report=C.oob(s,method);assert.equal(report.covered,0);assert.equal(report.mse,null);assert.ok(report.rows.every(row=>row.prediction===null&&row.count===0));}
  for(const r of C.DATA.validation)near(C.predict(s,'bag',r).value,C.predictTree(s.single.tree,r));
});

test('all discrete configuration axes and eta boundaries have recomputable histories and stable prefixes',()=>{
  for(const seed of [0,7,0xffffffff])for(const maxDepth of [1,2])for(const minLeaf of [1,2,3,4])for(const noise of [false,true])for(const bootstrap of [false,true])for(const eta of [.01,.3,2]) {
    const config={seed,maxDepth,minLeaf,noise,bootstrap,eta,rounds:4};let s=C.create(config);
    while(!s.done) {
      const before=s;s=C.step(s);const stats=C.summary(s),history=s.history.at(-1);
      assert.equal(history.round,s.bag.length);assert.equal(s.events.length,s.bag.length);assert.equal(s.last,s.events.at(-1));
      for(const method of ['single','bag','forest','boost']) {
        assert.deepEqual(history[method],stats[method]);
        const direct=mse(s.rows,row=>C.predict(s,method,row).value),validation=mse(C.DATA.validation,row=>C.predict(s,method,row).value);
        near(stats[method].trainMSE,direct);near(stats[method].validationMSE,validation);
        const trees=method==='single'?[s.single]:method==='boost'?s.boost.trees:s[method];
        assert.equal(stats[method].models,trees.length);assert.equal(stats[method].leaves,trees.reduce((n,t)=>n+C.leafList(t.tree).length,0));
        trees.forEach(t=>C.leafList(t.tree).forEach(leaf=>assert.ok(leaf.n>=minLeaf)));
      }
      assert.equal(s.single,before.single);assert.equal(before.bag.length,s.bag.length-1);assert.equal(before.events.length,s.events.length-1);
    }
    const shorter=run({...config,rounds:2});
    assert.deepEqual(shorter.history,s.history.slice(0,2));assert.deepEqual(shorter.events,s.events.slice(0,2));
    assert.deepEqual(shorter.bag,s.bag.slice(0,2));assert.deepEqual(shorter.forest,s.forest.slice(0,2));assert.deepEqual(shorter.boost.trees,s.boost.trees.slice(0,2));
  }
});

test('immutable ownership, completion budget, clean depth2 exact fit, and validation excluded from training',()=>{
  const raw={rounds:1},s=C.create(raw);raw.rounds=20;assert.equal(s.config.rounds,1);assert.equal(s.done,false);
  const next=C.step(s);assert.equal(next.done,true);assert.equal(C.step(next),next);assert.equal(s.last,null);assert.equal(s.history.length,0);assert.equal(s.rng.sample.calls,0);
  assertFrozen(next);assert.throws(()=>{next.last.sampleIndices[0]=999;},TypeError);
  const rows=[{id:'a',x:0,z:0,y:0},{id:'b',x:1,z:1,y:2}],rng={state:7,calls:0},options={maxDepth:2};
  const fit=C.fitTree(rows,options,rng);rows[0].y=999;rng.state=42;options.maxDepth=1;
  near(fit.tree.mean,1);assert.equal(fit.featureState.state,7);assert.equal(Object.isFrozen(rows),false);assert.equal(Object.isFrozen(rng),false);
  const clean=C.create({noise:false,maxDepth:2});near(C.summary(clean).single.trainMSE,0);near(C.summary(clean).single.validationMSE,0);
  const full=run({maxDepth:2});for(const state of [clean,full]) {
    const all=[state.single,...state.bag,...state.forest,...state.boost.trees];
    for(const item of all)for(const node of item.trace)assert.ok(node.candidates.every(c=>[...c.leftIds,...c.rightIds].every(id=>/^T\d+$/.test(id))));
    for(const item of all)assert.ok(item.tree.sourceIds.every(id=>/^T\d+$/.test(id)));
  }
  const s0=C.create({seed:0});assert.equal(s0.rng.sample.state,0);assert.equal(C.step(s0).last.sampleIndices.length,16);
});

test('strict input validation rejects empty, nonfinite, out of range, unknown and malformed inputs',()=>{
  const invalid=[null,[],0,'',false,{seed:-1},{seed:4294967296},{seed:1.5},{seed:NaN},{seed:Infinity},{rounds:0},{rounds:21},{rounds:'2'},{maxDepth:0},{maxDepth:3},{minLeaf:0},{minLeaf:5},{minLeaf:1.1},{eta:0},{eta:-.1},{eta:2.01},{eta:NaN},{eta:Infinity},{eta:'0.3'},{noise:0},{bootstrap:'true'},{unknown:1}];
  for(const raw of invalid)assert.throws(()=>C.create(raw));
  for(const raw of [null,[],{},[{id:'a',x:0,z:0,y:NaN}],[{id:'',x:0,z:0,y:1}],[{id:'a',x:Infinity,z:0,y:1}],[{id:'a',x:0,z:null,y:1}],Array(2)])assert.throws(()=>C.fitTree(raw));
  for(const options of [{maxDepth:0},{maxDepth:3},{minLeaf:5},{mtry:0},{mtry:3},{mtry:1.5},{extra:0},null,[]])assert.throws(()=>C.fitTree(C.trainingRows(),options));
  for(const rng of [null,{state:-1,calls:0},{state:4294967296,calls:0},{state:0,calls:-1},{state:NaN,calls:0},{state:1,calls:1.5}])assert.throws(()=>C.fitTree(C.trainingRows(),{},rng));
  assert.throws(()=>C.randomInt({state:0,calls:Number.MAX_SAFE_INTEGER},2),/exhausted/);
  for(const n of [0,-1,1.5,4294967297,NaN])assert.throws(()=>C.randomInt({state:0,calls:0},n));
  assert.throws(()=>C.trainingRows(null));assert.throws(()=>C.nodeStats([]));assert.throws(()=>C.step({}));assert.throws(()=>C.summary({}));
  const s=C.create();for(const p of [null,{},[],{x:0,z:NaN},{x:Infinity,z:0},{x:'1',z:0}])assert.throws(()=>C.predict(s,'single',p));
  for(const method of ['',null,'rf','bogus'])assert.throws(()=>C.predict(s,method,{x:0,z:0}));
  assert.throws(()=>C.oob(s,'boost'));assert.throws(()=>C.predictTree({}, {x:0,z:0}));assert.throws(()=>C.leafList(null));
  const cyclic={mean:0,sse:1,n:2,isLeaf:false,feature:'x',threshold:0};cyclic.left=cyclic;cyclic.right=cyclic;
  assert.throws(()=>C.predictTree(cyclic,{x:0,z:0}));
});

test('constant targets retain exact mean and zero SSE instead of inventing rounding dispersion',()=>{
 const rows=Array.from({length:6},(_,i)=>({id:'K'+i,x:i,z:i%2,y:2}));
 assert.deepEqual(C.nodeStats(rows),{n:6,mean:2,sse:0});
 const fitted=C.fitTree(rows,{maxDepth:2,minLeaf:1,mtry:2});assert.equal(fitted.tree.isLeaf,true);assert.equal(fitted.tree.mean,2);assert.equal(fitted.tree.sse,0);
});
test('real UI keeps model history, probe, completion and input recovery separate',()=>{
 const root=path.resolve(__dirname,'..')+path.sep;
 const html=fs.readFileSync(root+'ensemble-learning.html','utf8');
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10);
class E {
 constructor(id){this.id=id;this.value='';this.textContent='';this.hidden=false;this.disabled=false;this.events={};this._html='';}
 setAttribute(name,value){(this.attrs??={})[name]=String(value);}
 set innerHTML(v){this._html=v;if(this.id==='elRound'){this.value=(v.match(/value="([^"]+)"/)||[])[1]||'';}}
 get innerHTML(){return this._html;}
 addEventListener(n,f){(this.events[n]??=[]).push(f);}
 fire(n,extra={}){(this.events[n]||[]).forEach(f=>f({preventDefault(){},...extra}));}
}
const els=Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new E(m[1])]));
let current,creates=0,steps=0;
const M={...C,create(...a){creates++;return current=C.create(...a);},step(...a){steps++;return current=C.step(...a);}};
vm.runInNewContext(fs.readFileSync(root+'assets/ensemble-learning.js','utf8'),{document:{getElementById:id=>els[id]},EnsembleLearningCore:M});
const click=id=>els[id].fire('click');
assert.equal(creates,0);assert.equal(els.elResults.hidden,true);
for (const [mode,build,scan] of [['bins',400000,320],['goss',120000,640],['efb',200000,620],['base',400000,640]]) {
  els.elHistogram.value=mode;els.elHistogram.fire('change');
  assert.equal(els.elBuildBar.attrs.width,String(build/1000));
  assert.equal(els.elScanBar.attrs.width,String(scan*5/8));
  assert.ok(els.elHistogramRead.textContent.includes(build+' 个单元格'));
  assert.ok(els.elHistogramRead.textContent.includes(scan+' 个桶'));
}
assert.equal(creates,0);
click('elInit');assert.equal(creates,1);assert.equal(steps,0);assert.equal(current.events.length,0);assert.equal(els.elRoundResults.hidden,true);
assert.match(els.elProbeNote.textContent,/0\.3×\(0\)/);assert.match(els.elSummary.innerHTML,/未定义/);assert.equal(els.elProbeResults.hidden,false);
click('elNext');assert.equal(steps,1);assert.equal(current.events.length,1);assert.equal(els.elRoundResults.hidden,false);assert.match(els.elResiduals.innerHTML,/-1\.75/);
click('elAll');assert.equal(steps,8);assert.equal(current.events.length,8);assert.equal(els.elNext.disabled,true);assert.equal(els.elAll.disabled,true);
const before=els.elSummary.innerHTML,probeBefore=els.elComponents.innerHTML;
els.elRound.value='1';els.elRound.fire('change');assert.equal(steps,8);assert.equal(els.elSummary.innerHTML,before);assert.equal(els.elComponents.innerHTML,probeBefore);assert.match(els.elTreeNote.textContent,/第1轮/);
els.elMethod.value='boost';els.elMethod.fire('change');assert.match(els.elTreeNote.textContent,/更新前残差/);assert.equal(steps,8);
els.elProbeX.value='4.1';els.elProbeX.fire('input');assert.equal(els.elProbeResults.hidden,true);assert.equal(els.elResults.hidden,false);click('elPredict');assert.match(els.elProbeNote.textContent,/超出训练坐标范围/);
els.elProbeX.value='bad';els.elProbeX.fire('input');click('elPredict');assert.equal(els.elProbeResults.hidden,true);assert.ok(els.elProbeError.textContent.length);
els.elEta.value='0';els.elEta.fire('input');assert.equal(els.elResults.hidden,true);click('elInit');assert.match(els.elError.textContent,/大于0/);assert.equal(els.elResults.hidden,true);
click('elReset');els.elSeed.value='44366';els.elSeed.fire('input');click('elNext');
assert.equal(current.config.bootstrap,true);
assert.deepEqual(current.events[0].sampleIndices.map(i=>i+1),[7,8,10,15,14,9,12,11,3,6,13,2,1,4,16,5]);
for(const method of ['bag','forest']) {
  const oob=C.oob(current,method);assert.equal(oob.covered,0);assert.equal(oob.mse,null);
}
assert.match(els.elOobSummary.textContent,/0\/16.*未定义/);
click('elClone');assert.equal(current.config.bootstrap,false);assert.equal(current.events.length,8);assert.match(els.elOobSummary.textContent,/0\/16/);assert.match(els.elOobSummary.textContent,/未定义/);near(C.summary(current).bag.validationMSE,.375);assert.equal(current.rng.sample.calls,0);
click('elLargeEta');assert.equal(current.config.eta,2);current.history.forEach(r=>near(r.boost.trainMSE,2.9375));assert.equal(current.history[0].boost.validationMSE,2.5625);
click('elPerfect');assert.equal(current.config.noise,false);assert.equal(current.config.maxDepth,2);near(C.summary(current).single.validationMSE,0);near(C.summary(current).single.trainMSE,0);
assert.equal([...html.matchAll(/<form class="(?:numeric|choice)-exercise quiz"/g)].length,10);
const answers=[...html.matchAll(/<form class="numeric-exercise quiz"[^>]*data-answer="([^"]+)"/g)].map(m=>Number(m[1]));
[8/3,.84,1.75,-1.75,1.375,1.3].forEach((x,i)=>near(answers[i],x));

});
test('delivered chapter resource hashes and navigation structure match actual files',()=>{
 const html=fs.readFileSync(require.resolve('../ensemble-learning.html'),'utf8');
 assert.match(html,/<body data-chapter="A\.10">/);
 for(const id of ['lessonNav','chapterPagination','one-tree','bagging','forest','boosting','comparison','lab','exercises','recap','sources'])assert.ok(html.includes('id="'+id+'"'));
 for(const f of ['assets/ensemble-learning-core.js','assets/ensemble-learning.js','assets/ensemble-learning.css']){
  const h=require('node:crypto').createHash('sha256').update(fs.readFileSync(require.resolve('../'+f))).digest('hex').slice(0,12);assert.ok(html.includes(f+'?v='+h));
 }
 const answers=[...html.matchAll(/<form class="choice-exercise quiz"[^>]*data-answer="([^"]+)"/g)].map(m=>m[1]);assert.deepEqual(answers,['node','missing','count','work']);
 assert.match(html,/没有测试集|没有在线模型/);assert.match(html,/不再额外查另一个/);
});
