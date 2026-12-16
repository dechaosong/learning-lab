'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Core = require('../assets/decision-trees-core.js');

const TRAIN = [0,0,0,0,1,1,1,0,1,1,1,1].map((y,i) => ({id:'T'+(i+1),x:i+1,y}));
const VALIDATION = [1.5,2.5,3.5,4.25,5.5,7.75,8.25,9.5].map((x,i) => ({id:'V'+(i+1),x,y:i<4?0:1}));
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-12,`${a} != ${b}`);

// Independent exact rational oracle: no core calculation is used by reference fitting or pruning.
function gcd(a,b) { while(b) [a,b]=[b,a%b]; return a<0n?-a:a; }
function q(n,d=1n) {
  n=BigInt(n); d=BigInt(d);
  if(d<0n) { n=-n; d=-d; }
  const g=gcd(n,d);
  return {n:n/g,d:d/g};
}
const plus = (a,b) => q(a.n*b.d+b.n*a.d,a.d*b.d);
const minus = (a,b) => q(a.n*b.d-b.n*a.d,a.d*b.d);
const times = (a,b) => q(a.n*b.n,a.d*b.d);
const divide = (a,b) => q(a.n*b.d,a.d*b.n);
const cmp = (a,b) => a.n*b.d<b.n*a.d?-1:a.n*b.d>b.n*a.d?1:0;
const number = a => Number(a.n)/Number(a.d);
function impurity(rows) {
  const n=rows.length,p=rows.reduce((s,r)=>s+r.y,0);
  return q(2*p*(n-p),n*n);
}
function refCandidates(rows,minLeaf) {
  const values=[...new Set(rows.map(r=>r.x))].sort((a,b)=>a-b);
  return values.slice(1).map((value,i)=> {
    const threshold=(values[i]+value)/2;
    const left=rows.filter(r=>r.x<=threshold),right=rows.filter(r=>r.x>threshold);
    const weighted=plus(times(q(left.length,rows.length),impurity(left)),times(q(right.length,rows.length),impurity(right)));
    return {threshold,left,right,weighted,gain:minus(impurity(rows),weighted),allowed:Math.min(left.length,right.length)>=minLeaf};
  });
}
function refFit(rows,maxDepth,minLeaf,depth=0,path='root') {
  const node={rows,path,depth,threshold:null};
  if(depth>=maxDepth)return node;
  const eligible=refCandidates(rows,minLeaf).filter(c=>c.allowed&&number(c.gain)>1e-12);
  eligible.sort((a,b)=>-cmp(a.gain,b.gain)||a.threshold-b.threshold);
  const split=eligible[0];
  if(!split)return node;
  node.threshold=split.threshold;
  const prefix=path==='root'?'':path;
  node.left=refFit(split.left,maxDepth,minLeaf,depth+1,prefix+'L');
  node.right=refFit(split.right,maxDepth,minLeaf,depth+1,prefix+'R');
  return node;
}
const refLeaves = node => node.threshold===null?[node]:[...refLeaves(node.left),...refLeaves(node.right)];
function refRisk(node,total) {
  return refLeaves(node).reduce((risk,leaf)=>plus(risk,times(q(leaf.rows.length,total),impurity(leaf.rows))),q(0));
}
function coreShape(node) { return {path:node.path,threshold:node.threshold,ids:[...node.ids].sort(),...(node.isLeaf?{}:{left:coreShape(node.left),right:coreShape(node.right)})}; }
function refShape(node) { return {path:node.path,threshold:node.threshold,ids:node.rows.map(r=>r.id).sort(),...(node.threshold===null?{}:{left:refShape(node.left),right:refShape(node.right)})}; }
function variants(node) {
  const collapsed={...node,threshold:null,left:undefined,right:undefined};
  if(node.threshold===null)return [collapsed];
  return [collapsed,...variants(node.left).flatMap(left=>variants(node.right).map(right=>({...node,left,right})))];
}
function bestVariant(all,total,alpha) {
  const scored=all.map(tree=>({tree,L:refLeaves(tree).length,J:plus(refRisk(tree,total),times(alpha,q(refLeaves(tree).length)))}));
  scored.sort((a,b)=>cmp(a.J,b.J)||a.L-b.L);
  return scored[0].tree;
}
function refPath(tree) {
  const total=tree.rows.length,result=[{alpha:q(0),tree}];
  while(tree.threshold!==null) {
    const links=[];
    function collect(node) {
      if(node.threshold===null)return;
      const collapsed=times(q(node.rows.length,total),impurity(node.rows));
      links.push({path:node.path,alpha:divide(minus(collapsed,refRisk(node,total)),q(refLeaves(node).length-1))});
      collect(node.left); collect(node.right);
    }
    collect(tree);
    links.sort((a,b)=>cmp(a.alpha,b.alpha));
    const alpha=links[0].alpha,targets=new Set(links.filter(link=>cmp(link.alpha,alpha)===0).map(link=>link.path));
    function cut(node) {
      if(targets.has(node.path))return {...node,threshold:null,left:undefined,right:undefined};
      return node.threshold===null?node:{...node,left:cut(node.left),right:cut(node.right)};
    }
    tree=cut(tree); result.push({alpha,tree,prunedPaths:[...targets]});
  }
  return result;
}

test('original fixed data, clean toggle and deep immutability',()=> {
  assert.deepEqual(Core.DATA,{train:TRAIN,validation:VALIDATION});
  assert.deepEqual(Core.trainingRows(),TRAIN);
  const clean=Core.trainingRows(false);
  assert.deepEqual(clean.filter((r,i)=>r.y!==TRAIN[i].y),[{id:'T8',x:8,y:1}]);
  assert.ok(Object.isFrozen(Core.DATA.train[0]));
  assert.ok(Object.isFrozen(clean));
  assert.throws(()=>{clean[0].y=1;},TypeError);
  assert.equal(Core.DATA.train[7].y,0);
  const sandbox={};
  vm.runInNewContext(fs.readFileSync(require.resolve('../assets/decision-trees-core.js'),'utf8'),sandbox);
  assert.equal(typeof sandbox.DecisionTreesCore.growTree,'function');
});

test('Gini and node statistics use binary frequencies with class ties predicting zero',()=> {
  for(let n=1;n<=12;n++)for(let p=0;p<=n;p++) {
    const labels=Array.from({length:n},(_,i)=>i<p?1:0);
    close(Core.gini(labels),number(q(2*p*(n-p),n*n)));
  }
  const summary=Core.nodeStats(TRAIN);
  assert.equal(summary.n,12); assert.equal(summary.positive,7);
  close(summary.impurity,35/72); close(summary.p1,7/12);
  assert.equal(summary.prediction,1);
  assert.equal(Core.nodeStats(TRAIN.slice(3,5)).prediction,0);
});

test('all eleven root midpoint candidates have independently computed weighted Gini',()=> {
  const before=JSON.stringify(TRAIN),actual=Core.candidates(TRAIN),expected=refCandidates(TRAIN,1);
  assert.equal(actual.length,11);
  actual.forEach((candidate,i)=> {
    const ref=expected[i];
    assert.equal(candidate.threshold,i+1.5);
    assert.deepEqual(candidate.leftIds,ref.left.map(r=>r.id));
    assert.deepEqual(candidate.rightIds,ref.right.map(r=>r.id));
    assert.equal(candidate.leftN,ref.left.length); assert.equal(candidate.rightN,ref.right.length);
    assert.equal(candidate.leftPositive,ref.left.reduce((s,r)=>s+r.y,0));
    assert.equal(candidate.rightPositive,ref.right.reduce((s,r)=>s+r.y,0));
    close(candidate.leftImpurity,number(impurity(ref.left)));
    close(candidate.rightImpurity,number(impurity(ref.right)));
    close(candidate.weightedImpurity,number(ref.weighted)); close(candidate.gain,number(ref.gain));
    assert.equal(candidate.allowed,true); assert.equal(candidate.reason,null);
  });
  close(actual[3].weightedImpurity,7/48); close(actual[3].gain,49/144);
  assert.equal(JSON.stringify(TRAIN),before);
  for(let minimum=1;minimum<=6;minimum++) {
    Core.candidates(TRAIN,minimum).forEach(c=> {
      assert.equal(c.allowed,c.leftN>=minimum&&c.rightN>=minimum);
      assert.equal(c.reason,c.allowed?null:'minLeaf');
    });
  }
});

test('all 30 depth/minLeaf configurations match exact independent fitting in both noise modes',()=> {
  for(const noise of [true,false])for(let maxDepth=0;maxDepth<=4;maxDepth++)for(let minLeaf=1;minLeaf<=6;minLeaf++) {
    const rows=TRAIN.map(r=>({...r,y:r.id==='T8'&&!noise?1:r.y}));
    const result=Core.growTree(rows,{maxDepth,minLeaf});
    const expected=refFit(rows,maxDepth,minLeaf);
    assert.deepEqual(coreShape(result.tree),refShape(expected),`noise=${noise}, depth=${maxDepth}, minLeaf=${minLeaf}`);
    assert.equal(result.done,true); assert.deepEqual(result.queue,[]);
    for(const leaf of Core.leafList(result.tree)) {
      assert.ok(leaf.depth<=maxDepth);
      if(leaf.path!=='root')assert.ok(leaf.n>=minLeaf);
      close(leaf.impurity,number(impurity(leaf.rows)));
    }
  }
});

test('growth expands one BFS split per step, preserves old states, and stops without extra updates',()=> {
  let state=Core.createGrowth(TRAIN),snapshots=[];
  assert.equal(state.events.length,0); assert.equal(state.tree.isLeaf,true);
  assert.deepEqual(state.queue,['root']);
  while(!state.done) {
    const old=state,before=JSON.stringify(old);
    snapshots.push({old,before}); state=Core.stepGrowth(state);
    assert.equal(state.events.length,old.events.length+1);
    assert.equal(Core.leafList(state.tree).length,Core.leafList(old.tree).length+1);
    assert.notEqual(state,old); assert.equal(JSON.stringify(old),before);
  }
  assert.deepEqual(state.events.map(e=>[e.path,e.threshold]),[['root',4.5],['R',8.5],['RL',7.5]]);
  assert.deepEqual(state.events.map(e=>[e.leftPath,e.rightPath]),[['L','R'],['RL','RR'],['RLL','RLR']]);
  snapshots.forEach(({old,before})=>assert.equal(JSON.stringify(old),before));
  assert.equal(Core.stepGrowth(state),state);
  assert.equal(Core.stepGrowth(Core.stepGrowth(state)),state);
  assert.throws(()=>state.tree.rows.push(TRAIN[0]),TypeError);
  const done=Core.createGrowth(TRAIN,{maxDepth:0});
  assert.equal(done.done,true); assert.equal(Core.stepGrowth(done),done);
  assert.equal(Core.createGrowth(TRAIN.filter(r=>r.y===0)).done,true);
});

test('default tree predictions, routing boundaries, leaf frequencies and evaluations',()=> {
  const {tree}=Core.growTree(TRAIN);
  assert.equal(Core.leafList(tree).length,4);
  assert.equal(Core.evaluate(tree,TRAIN).errors,0);
  const validation=Core.evaluate(tree,VALIDATION);
  assert.equal(validation.n,8); assert.equal(validation.errors,2); close(validation.errorRate,1/4);
  assert.deepEqual(validation.predictions.filter(p=>p.prediction!==p.y).map(p=>p.id),['V6','V7']);
  assert.deepEqual(Core.predict(tree,4.5),{p1:0,prediction:0,path:[{path:'root',threshold:4.5,x:4.5,go:'L'}],leafPath:'L'});
  assert.equal(Core.predict(tree,7.5).leafPath,'RLL');
  assert.equal(Core.predict(tree,7.50000001).leafPath,'RLR');
  assert.equal(Core.predict(tree,8.5).leafPath,'RLR');
  assert.equal(Core.predict(tree,8.50000001).leafPath,'RR');
  assert.equal(Core.predict(tree,-1e6).prediction,0); assert.equal(Core.predict(tree,1e6).prediction,1);
  assert.deepEqual(Core.evaluate(tree,[]),{n:0,errors:0,errorRate:null,predictions:[]});
  const tie=Core.growTree(TRAIN.slice(3,5),{maxDepth:0}).tree;
  assert.equal(Core.predict(tie,4).p1,.5); assert.equal(Core.predict(tie,4).prediction,0);
  const clean=Core.growTree(Core.trainingRows(false)).tree;
  assert.equal(Core.leafList(clean).length,2); assert.equal(Core.evaluate(clean,VALIDATION).errors,0);
});

test('input permutations, repeated x, constant features, positive-gain stopping and threshold ties',()=> {
  assert.deepEqual(coreShape(Core.growTree([...TRAIN].reverse()).tree),refShape(refFit(TRAIN,3,1)));
  const repeated=[{id:'a',x:1,y:0},{id:'b',x:1,y:1},{id:'c',x:2,y:1},{id:'d',x:3,y:0}];
  assert.deepEqual(Core.candidates(repeated).map(c=>c.threshold),[1.5,2.5]);
  const constant=repeated.map(r=>({...r,x:1}));
  assert.deepEqual(Core.candidates(constant),[]);
  assert.equal(Core.growTree(constant).tree.stopReason,'constantFeature');
  const zeroGain=[{id:'a',x:1,y:0},{id:'b',x:1,y:1},{id:'c',x:2,y:0},{id:'d',x:2,y:1}];
  assert.equal(Core.growTree(zeroGain).tree.stopReason,'noGain');
  const tied=[0,1,0].map((y,i)=>({id:String(i),x:i,y}));
  assert.equal(Core.growTree(tied).tree.threshold,.5);
  const huge=[{id:'a',x:1e308,y:0},{id:'b',x:1.7e308,y:1}];
  assert.ok(Number.isFinite(Core.growTree(huge).tree.threshold));
});

test('weakest-link path equals independently derived fractions, weighted risks and global subtree optimum',()=> {
  const {tree}=Core.growTree(TRAIN),path=Core.pruningPath(tree),reference=refPath(refFit(TRAIN,3,1));
  assert.deepEqual(reference.map(s=>s.alpha),[q(0),q(7,96),q(49,144)]);
  assert.deepEqual(path.map(stage=>stage.leaves),[4,2,1]);
  assert.deepEqual(path.map(stage=>stage.alpha),reference.map(stage=>number(stage.alpha)));
  path.forEach((stage,i)=> {
    assert.deepEqual(coreShape(stage.tree),refShape(reference[i].tree));
    close(stage.risk,number(refRisk(reference[i].tree,12)));
    close(stage.objective,stage.risk+stage.alpha*stage.leaves);
  });
  close(path[1].risk,7/48); close(path[2].risk,35/72);
  const all=variants(reference[0].tree);
  for(const alpha of [q(0),q(1,100),q(7,96),q(8,100),q(49,144),q(1)]) {
    assert.deepEqual(coreShape(Core.pruneAt(tree,number(alpha))),refShape(bestVariant(all,12,alpha)));
  }
  assert.equal(Core.pruneAt(tree,0),tree);
  const stump=Core.pruneAt(tree,.08);
  assert.equal(Core.leafList(stump).length,2); assert.equal(stump.threshold,4.5);
  assert.equal(Core.evaluate(stump,TRAIN).errors,1); assert.equal(Core.evaluate(stump,VALIDATION).errors,0);
  assert.equal(Core.predict(stump,8).p1,7/8);
  assert.equal(Core.leafList(tree).length,4);
});

test('every critical alpha uses the pruned version at equality and retains its predecessor just below',()=> {
  for(let depth=0;depth<=4;depth++)for(let minLeaf=1;minLeaf<=6;minLeaf++) {
    const tree=Core.growTree(TRAIN,{maxDepth:depth,minLeaf}).tree;
    const path=Core.pruningPath(tree),reference=refPath(refFit(TRAIN,depth,minLeaf));
    assert.equal(path.length,reference.length);
    path.forEach((stage,i)=> {
      close(stage.alpha,number(reference[i].alpha));
      assert.deepEqual(coreShape(stage.tree),refShape(reference[i].tree));
      if(i===0)return;
      assert.ok(stage.alpha>path[i-1].alpha);
      assert.deepEqual(coreShape(Core.pruneAt(tree,stage.alpha-1e-10)),coreShape(path[i-1].tree));
      assert.deepEqual(coreShape(Core.pruneAt(tree,stage.alpha)),coreShape(stage.tree));
      assert.deepEqual(coreShape(Core.pruneAt(tree,stage.alpha+1e-10)),coreShape(stage.tree));
    });
  }
});

test('equal weakest links are pruned simultaneously including ancestor ties',()=> {
  // Enumerate small binary label sequences to exercise tied links beyond the main example.
  let ties=0;
  for(let mask=1;mask<255;mask++) {
    const rows=Array.from({length:8},(_,i)=>({id:'S'+i,x:i,y:(mask>>i)&1}));
    const ref=refFit(rows,4,1),path=refPath(ref);
    if(path.some(stage=>stage.prunedPaths&&stage.prunedPaths.length>1)) {
      ties++;
      const actual=Core.pruningPath(Core.growTree(rows,{maxDepth:4}).tree);
      assert.deepEqual(actual.map(s=>coreShape(s.tree)),path.map(s=>refShape(s.tree)));
      actual.forEach((s,i)=>close(s.alpha,number(path[i].alpha)));
    }
  }
  assert.ok(ties>0);
});

test('validation labels only affect evaluation and never fitting, growth or pruning',()=> {
  const rows=TRAIN.map(r=>({...r})),before=JSON.stringify(rows);
  const tree=Core.growTree(rows).tree,path=JSON.stringify(Core.pruningPath(tree));
  const changed=VALIDATION.map(r=>({...r,y:1-r.y}));
  assert.equal(Core.evaluate(tree,changed).errors,6);
  assert.equal(Core.evaluate(tree,VALIDATION).errors,2);
  assert.equal(JSON.stringify(Core.pruningPath(tree)),path);
  assert.deepEqual(coreShape(Core.growTree(rows).tree),coreShape(tree));
  assert.equal(JSON.stringify(rows),before);
  rows[0].y=1;
  assert.equal(tree.rows[0].y,0);
});

test('invalid datasets, missing/categorical/nonfinite x, duplicate ids and settings are rejected',()=> {
  for(const rows of [null,{},[],Array(1),[{id:'a',x:1,y:2}],[{id:'a',x:'1',y:0}],[{id:'a',y:0}],[{id:'a',x:NaN,y:0}],[{id:'a',x:Infinity,y:0}],[{id:'',x:1,y:0}],[{id:'a',x:1,y:0},{id:'a',x:2,y:1}]]) {
    for(const method of ['nodeStats','candidates','createGrowth','growTree'])assert.throws(()=>Core[method](rows),Error);
  }
  for(const labels of [[],Array(1),null,[2],['0'],[NaN]])assert.throws(()=>Core.gini(labels),Error);
  for(const config of [null,[],{other:1},{maxDepth:-1},{maxDepth:5},{maxDepth:1.1},{maxDepth:'2'},{maxDepth:NaN},{minLeaf:0},{minLeaf:7},{minLeaf:1.2}])assert.throws(()=>Core.growTree(TRAIN,config),Error);
  for(const minimum of [0,7,'1',NaN])assert.throws(()=>Core.candidates(TRAIN,minimum),Error);
  for(const noise of [0,1,'false',null])assert.throws(()=>Core.trainingRows(noise),Error);
  const tree=Core.growTree(TRAIN).tree;
  for(const x of [NaN,Infinity,'1',null])assert.throws(()=>Core.predict(tree,x),Error);
  for(const alpha of [-1,Infinity,NaN,'0',null])assert.throws(()=>Core.pruneAt(tree,alpha),Error);
  assert.throws(()=>Core.evaluate(tree,[{id:'a',x:NaN,y:0}]),Error);
  assert.throws(()=>Core.stepGrowth({}),Error);
  for(const method of ['leafList','predict','pruningPath','evaluate'])assert.throws(()=>Core[method]({}),Error);
});

// Persist the independent state-transition review as a regression guard.
test('real UI isolates growth, alpha and probe state; completed/invalid configurations recover',()=>{
const base=require('node:path').resolve(__dirname,'..')+require('node:path').sep;
const html=fs.readFileSync(base+'decision-trees.html','utf8');
class E {
 constructor(id,tag,value,hidden){this.id=id;this.tag=tag;this._value=value||'';this.hidden=hidden;this.disabled=false;this.textContent='';this._html='';this.events={};this.options=[];}
 set value(v){this._value=this.tag==='select'&&!this.options.includes(String(v))?'':String(v);}
 get value(){return this._value;}
 set innerHTML(v){this._html=v;if(this.tag==='select'){this.options=[...v.matchAll(/value="([^"]*)"/g)].map(m=>m[1]);this._value=this.options[0]||'';}}
 get innerHTML(){return this._html;}
 addEventListener(n,f){(this.events[n]??=[]).push(f);}
 emit(n,extra={}){for(const f of this.events[n]||[])f({key:null,preventDefault(){},...extra});}
}
const es={};
for(const m of html.matchAll(/<(\w+)\b([^>]*\bid="([^"]+)"[^>]*)>/g)){const [,tag,attrs,id]=m;es[id]=new E(id,tag,(attrs.match(/\bvalue="([^"]*)"/)||[])[1],/\bhidden\b/.test(attrs));}
es.dtDepth.options=['0','1','2','3','4'];es.dtNoise.options=['noisy','clean'];
const core=require(base+'assets/decision-trees-core.js');
vm.runInNewContext(fs.readFileSync(base+'assets/decision-trees.js','utf8'),{document:{getElementById:id=>es[id]},DecisionTreesCore:core});
const click=id=>es[id].emit('click'),edit=(id,v,n='input')=>{es[id].value=v;es[id].emit(n);};
assert(es.dtResults.hidden);assert(!es.dtNext.disabled);
click('dtAll');assert(!es.dtResults.hidden);assert(es.dtNext.disabled&&es.dtAll.disabled);assert.match(es.dtStatus.textContent,/3次真实划分.*4叶/);assert.match(es.dtPath.innerHTML,/叶RLR/);
assert.equal((es.dtCandidates.innerHTML.match(/<tr/g)||[]).length,12);assert.equal((es.dtTrace.innerHTML.match(/<tr/g)||[]).length,4);
click('dtPrune');assert(!es.dtPruned.hidden);assert.match(es.dtPruneReadout.textContent,/2叶.*1\/12.*0\/8/);assert.match(es.dtPrunedProbe.textContent,/叶R/);
const original=es.dtTree.innerHTML,metric=es.dtMetrics.innerHTML;
edit('dtProbe','5.5');assert.equal(es.dtPath.innerHTML,'');assert.equal(es.dtPrunedProbe.textContent,'');assert(!es.dtPruned.hidden);click('dtPredict');assert.match(es.dtPath.innerHTML,/叶RLL/);assert.match(es.dtPrunedProbe.textContent,/叶R/);
edit('dtAlpha','0.4');assert(es.dtPruned.hidden);assert.equal(es.dtPrunedProbe.textContent,'');assert.equal(es.dtTree.innerHTML,original);assert.equal(es.dtMetrics.innerHTML,metric);assert.match(es.dtPath.innerHTML,/叶RLL/);
click('dtPrune');assert.match(es.dtPruneReadout.textContent,/1叶/);
edit('dtMinLeaf','2');assert(es.dtResults.hidden&&es.dtPruned.hidden);assert(!es.dtNext.disabled);assert.equal(es.dtPruneError.textContent,'');click('dtAll');assert.match(es.dtStatus.textContent,/已按当前停止条件完成/);
edit('dtMinLeaf','oops');click('dtAll');assert(es.dtResults.hidden);assert.match(es.dtError.textContent,/整数/);edit('dtMinLeaf','1');click('dtAll');assert.match(es.dtStatus.textContent,/3次真实划分/);
edit('dtDepth','0','change');click('dtNext');assert.match(es.dtStatus.textContent,/0次真实划分.*1叶，深度0/);assert(es.dtNext.disabled&&es.dtAll.disabled);assert(!es.dtPruneResults.hidden);click('dtPrune');assert.match(es.dtPruneReadout.textContent,/1叶/);
edit('dtNoise','clean','change');edit('dtDepth','3','change');click('dtAll');assert.match(es.dtStatus.textContent,/1次真实划分.*2叶/);assert.match(es.dtMetrics.innerHTML,/0\/12/);click('dtPrune');assert(!es.dtPruned.hidden);
edit('dtAlpha','NaN');click('dtPrune');assert(es.dtPruned.hidden);assert.match(es.dtPruneError.textContent,/有限数值/);assert(!es.dtResults.hidden);edit('dtAlpha','0.08');click('dtPrune');assert(!es.dtPruned.hidden);
edit('dtProbe','1e-999');click('dtPredict');assert.equal(es.dtPath.innerHTML,'');assert.match(es.dtProbeError.textContent,/下溢/);assert(!es.dtPruned.hidden);edit('dtProbe','-100');es.dtProbe.emit('keydown',{key:'Enter'});assert.match(es.dtPath.innerHTML,/训练范围之外/);assert.equal(es.dtProbeError.textContent,'');
click('dtReset');assert(es.dtResults.hidden&&es.dtPruned.hidden);assert.equal(es.dtDepth.value,'3');assert.equal(es.dtMinLeaf.value,'1');assert.equal(es.dtAlpha.value,'0.08');
});

test('chapter structure, ten independently checked answers and content hashes match the delivered resources',()=>{
 const html=fs.readFileSync(require.resolve('../decision-trees.html'),'utf8');
 assert.match(html,/<body data-chapter="A\.09">/);
 for(const id of ['lessonNav','chapterPagination','rules','impurity','growing','pruning','lab','exercises','recap','sources'])assert.ok(html.includes('id="'+id+'"'));
 const expected=['0.4861111111','0.1458333333','0.3402777778','weighted','0.875','0','0.0729166667','0.3058333333','train','limited'];
 const forms=[...html.matchAll(/<form\b([^>]*)>/g)];assert.equal(forms.length,10);
 forms.forEach((m,i)=>{assert.ok(m[1].includes('id="dt-q'+(i+1)+'"'));assert.ok(m[1].includes('data-answer="'+expected[i]+'"'));});
 for(const file of ['assets/decision-trees.css','assets/decision-trees.js','assets/decision-trees-core.js']){
  const hash=require('node:crypto').createHash('sha256').update(fs.readFileSync(require.resolve('../'+file))).digest('hex').slice(0,12);assert.ok(html.includes(file+'?v='+hash));
 }
 assert.match(html,/没有测试集/);assert.match(html,/反事实/);assert.match(html,/验证用于比较候选复杂度/);
});
