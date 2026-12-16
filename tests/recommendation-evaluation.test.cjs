'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const A=require('../assets/recommendation-evaluation.js');let passed=0;
function test(name,fn){fn();passed++;console.log('PASS '+name);}
const near=(a,b)=>assert(Math.abs(a-b)<1e-12,`${a} != ${b}`);
test('historical counts independently match eight visible interactions',()=>{
  const r=A.run();assert.deepEqual(r.training.records.map(e=>e.id),['H1','H2','H3','H4','H5','H6','H7','H8']);
  assert.deepEqual(r.training.counts,{A:3,B:2,C:1,D:1,E:1,F:0});assert.deepEqual(r.order,['A','B','C','D','E']);
  assert.equal(r.score.recall,0);assert.equal(r.score.ndcg,0);assert(r.valid);
});
test('user split is disjoint and respects the same time cutoff',()=>{
  const r=A.run({split:'user',queryId:'Q3'});assert.deepEqual(r.training.users,['U1','U2']);
  assert.deepEqual(r.training.records.map(e=>e.id),['H1','H2','H4','H6']);assert.deepEqual(r.training.counts,{A:2,B:1,C:1,D:0,E:0,F:0});
  for(const q of A.allowedQueries('user'))assert(!r.training.users.includes(q.user));assert.equal(r.fold,'验证');assert.equal(A.run({split:'user',queryId:'Q4'}).fold,'测试');
});
test('future leakage changes actual counts but never introduces unavailable items',()=>{
  const r=A.run({leak:true});assert.deepEqual(r.training.counts,{A:3,B:3,C:2,D:3,E:3,F:2});assert.equal(r.training.future.length,8);
  assert.deepEqual(r.order,['A','B','D','E','C']);assert(!r.pool.eligible.includes('F'));assert(!r.valid);near(r.score.recall,0.5);near(r.score.ndcg,1.5/(3+1/Math.log2(3)));
  const u=A.run({split:'user',queryId:'Q3',leak:true});assert.equal(u.training.records.length,8);assert(u.training.records.every(e=>['U1','U2'].includes(e.user)));
});
test('candidate availability follows query time and repeat historical items are allowed',()=>{
  assert.deepEqual(A.run().pool.eligible,['A','B','C','D','E']);assert.deepEqual(A.run({queryId:'Q3'}).pool.eligible,['A','B','C','D','E','F']);
  assert(A.run().order.includes('A'));assert(A.run().training.records.some(e=>e.user==='U1'&&e.item==='A'));
});
test('sampled pool is seeded, without replacement, retaining all positives',()=>{
  const r=A.run({candidateMode:'sampled'});assert.deepEqual(r.pool.sample,['B']);assert.deepEqual(r.order,['B','D','E']);
  near(r.score.recall,1);near(r.score.ndcg,(3/Math.log2(3)+0.5)/(3+1/Math.log2(3)));
  for(const seed of [0,1,7,42,999999])for(const negatives of [0,1,2,3,4]){
    const a=A.run({candidateMode:'sampled',seed,negatives});assert.equal(new Set(a.order).size,a.order.length);
    assert(a.order.includes('D')&&a.order.includes('E'));assert.equal(a.order.length,2+Math.min(negatives,3));assert.deepEqual(a,A.run({candidateMode:'sampled',seed,negatives}));
    assert.deepEqual(a.training,A.run().training);
  }
});
test('ranking cannot consume labels and ties are resolved by ID',()=>{
  assert.deepEqual(A.rank(['E','D','C'],{C:1,D:1,E:1}),['C','D','E']);
  const counts={A:3,B:2,C:1,D:1,E:1};assert.deepEqual(A.rank(Object.keys(counts),counts),['A','B','C','D','E']);
  assert.equal(A.run({candidateMode:'sampled',negatives:4}).score.ndcg,A.run().score.ndcg);
});
test('manual five-item reference uses exponential gains, one-based discounts and ideal denominator',()=>{
  const s=A.metrics(['B','D','A','E','C'],{D:2,E:1},3);near(s.recall,1/2);near(s.dcg,3/Math.log2(3));near(s.idcg,3+1/Math.log2(3));near(s.ndcg,0.52129602861432);
  assert.deepEqual(s.rows.map(x=>x.gain),[0,3,0,1,0]);assert.equal(s.rows[3].contribution,0);
  const first=A.metrics(['D','B','A','E','C'],{D:2,E:1},3);near(first.recall,s.recall);near(first.ndcg,0.8262346571285599);
  assert.equal(A.metrics(['D','E','B','A','C'],{D:2,E:1},3).ndcg,1);
});
test('K larger than result list uses real positions only, while recall includes all positives',()=>{
  const r=A.run({candidateMode:'sampled',negatives:0,k:6});assert.equal(r.score.effectiveK,2);assert.equal(r.score.rows.length,2);assert.equal(r.score.ndcg,1);
  const x=A.metrics(['A','D','E'],{D:2,E:1},1);assert.equal(x.positives,2);assert.equal(x.recall,0);
});
test('zero-positive and empty candidate queries stay undefined, not perfect or zero',()=>{
  for(const candidateMode of ['full','sampled']){const r=A.run({queryId:'Q0',candidateMode,negatives:0});assert.equal(r.score.recall,null);assert.equal(r.score.ndcg,null);assert.equal(r.score.idcg,0);}
  assert.equal(A.metrics([],{},3).effectiveK,0);
});
test('unclosed windows withhold metrics and sampled pools, without future training',()=>{
  for(const candidateMode of ['full','sampled']){const r=A.run({maturity:'open',candidateMode});assert.equal(r.observedAt,49);assert.equal(r.score,null);assert(!r.valid);assert.equal(r.pool.pending,candidateMode==='sampled');assert.equal(r.order.length,candidateMode==='sampled'?0:5);}
  assert.equal(A.run({queryId:'Q3',maturity:'open'}).observedAt,79);
});
test('test macro has three retained queries and two defined terms',()=>{
  const b=A.batch({queryId:'Q3'});assert.deepEqual(b.rows.map(r=>r.query.id),['Q3','Q4','Q0']);assert.equal(b.summary.total,3);assert.equal(b.summary.scored,2);assert.equal(b.summary.zeroPositive,1);
  near(b.summary.macroRecall,(0.5+0)/2);near(b.summary.macroNdcg,(1/Math.log2(3)/(3+1/Math.log2(3)))/2);
  const v=A.batch();assert.equal(v.fold,'验证');assert.deepEqual(v.rows.map(r=>r.query.id),['Q1','Q2']);near(v.summary.macroRecall,0.25);
});
test('batch user population is different and pending/invalid denominators are disclosed',()=>{
  assert.equal(A.batch({split:'user',queryId:'Q3'}).rows.length,1);assert.deepEqual(A.batch({split:'user',queryId:'Q4'}).rows.map(r=>r.query.id),['Q4','Q0']);
  const p=A.batch({queryId:'Q3',maturity:'open'}).summary;assert.equal(p.pending,3);assert.equal(p.scored,0);assert.equal(p.macroRecall,null);
  const leaked=A.batch({queryId:'Q3',leak:true}).summary;assert.equal(leaked.invalid,3);assert.notEqual(leaked.macroNdcg,null);
});
test('manual reordering preserves training and the exact candidate universe',()=>{
  const order=A.run().order,next=A.move(order,3,0),r=A.run({},next);assert.deepEqual(order,['A','B','C','D','E']);assert.deepEqual(next,['D','A','B','C','E']);
  assert(r.manual);assert.deepEqual(r.training,A.run().training);assert.deepEqual(r.pool,A.run().pool);near(r.score.ndcg,3/(3+1/Math.log2(3)));
  for(const invalid of [['D','D','A','B','C'],['A','B'],['A','B','C','D','F']])assert.throws(()=>A.run({},invalid));
  assert.throws(()=>A.move(order,-1,0));assert.throws(()=>A.move([],0,0));
});
test('invalid configurations and labels are rejected before scoring',()=>{
  for(const raw of [null,[],false,'time',{split:'wrong'},{queryId:'Q8'},{split:'user',queryId:'Q1'},{maturity:'maybe'},{leak:1},{candidateMode:'wrong'}])assert.throws(()=>A.run(raw));
  for(const k of ['',null,false,0,7,2.5,'1e0','3x',Infinity,NaN])assert.throws(()=>A.run({k}));
  for(const patch of [{seed:-1},{seed:1e6},{negatives:5},{negatives:'0x2'}])assert.throws(()=>A.run(patch));
  for(const labels of [{X:1},{A:3},{A:-1},{A:1.5},{A:NaN}])assert.throws(()=>A.metrics(['A'],labels,1));
});
test('public snapshots and returned rows cannot corrupt subsequent runs',()=>{
  const before=A.run();A.EVENTS[0].item='F';A.QUERIES[0].labels.D=0;A.ITEMS[0].available=999;
  const q=A.query('Q1');q.labels.D=0;const r=A.run();r.training.records[0].item='F';r.training.counts.A=99;r.query.labels.D=0;
  assert.deepEqual(A.run(),before);
});
const html=fs.readFileSync(path.join(__dirname,'../recommendation-evaluation.html'),'utf8'),source=fs.readFileSync(path.join(__dirname,'../assets/recommendation-evaluation.js'),'utf8');
test('eight exercises and all UI IDs/local resources exist',()=>{
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);assert.equal(ids.length,new Set(ids).size);assert.equal((html.match(/class="(?:numeric|choice)-exercise"/g)||[]).length,8);
  for(const m of source.matchAll(/\$\('([^']+)'\)/g))assert(ids.includes(m[1]),m[1]);
  for(const m of html.matchAll(/(?:href|src)="(assets\/[^"?]+)(?:\?[^"]*)?"/g))assert(fs.existsSync(path.join(__dirname,'..',m[1])));
  assert(html.includes('data-chapter="C.02"'));assert(html.includes('2026-10-24'));for(const bad of ['fetch(','localStorage','eval('])assert(!source.includes(bad));
});
test('numeric quiz keys match an independent hand calculation and reject blank/nonfinite input',()=>{
  const answers=[...html.matchAll(/class="numeric-exercise"[^>]*data-answer="([^"]+)"/g)].map(x=>+x[1]),expected=[1/2,4-1,3/Math.log2(3),(3/Math.log2(3))/(3+1/Math.log2(3)),(0.5+0)/2],L=require('../assets/lesson.js');
  answers.forEach((a,i)=>{near(a,expected[i]);assert(L.checkNumber(String(a),a).correct);for(const raw of ['', 'NaN','Infinity',String(a+1)])assert(!L.checkNumber(raw,a).correct);});assert.equal(answers.length,5);
});
test('UI reordering at step 4 keeps step 4 metrics visible and updates NDCG',()=>{
  const vm=require('node:vm');
  class E{constructor(){this.value='';this.checked=false;this.hidden=false;this.disabled=false;this.innerHTML='';this.textContent='';this.listeners={};}addEventListener(k,f){this.listeners[k]=f;}fire(k,e){this.listeners[k]?.(e||{});}}
  const nodes={};for(const [,id]of html.matchAll(/\bid="([^"]+)"/g))nodes[id]=new E();
  nodes.ceSplit.value='time';nodes.ceQuery.value='Q1';nodes.ceCandidates.value='full';nodes.ceNegatives.value='1';nodes.ceSeed.value='42';nodes.ceK.value='3';nodes.ceMaturity.value='closed';
  const ctx={document:{getElementById:id=>nodes[id]},Lesson:require('../assets/lesson.js')};ctx.globalThis=ctx;
  vm.runInNewContext(source,ctx);
  nodes.ceAll.fire('click');
  assert.equal(nodes.ceScorePanel.hidden,false);
  const before=nodes.ceScores.innerHTML;
  nodes.ceRanking.fire('click',{target:{closest:()=>({disabled:false,dataset:{from:'3',to:'2'}})}});
  assert.equal(nodes.ceScorePanel.hidden,false);
  assert.notEqual(nodes.ceScores.innerHTML,before);
  nodes.ceOriginal.fire('click');
  assert.equal(nodes.ceScorePanel.hidden,false);
});
test('Global AUC vs GAUC counterexample inflates Global AUC while dropping every user intra-user AUC and excludes single-label users',()=>{
  // Default U3=all_neg (1 excluded single-label user)
  const normNeg=A.evaluateGaucDemo({model:'normal',u3Mode:'all_neg'});
  const invNeg=A.evaluateGaucDemo({model:'bias_inverted',u3Mode:'all_neg'});
  const tied=A.computeAuc([{label:1,score:0.5},{label:0,score:0.5}]);
  assert.deepEqual([tied.strictWins,tied.ties,tied.auc],[0,1,0.5]);
  assert.equal(A.computeAuc([{label:1,score:0.5}]).auc,null);
  assert.deepEqual([normNeg,invNeg].map(r=>[r.within.wins,r.within.pairs,r.across.wins,r.across.pairs]),
    [[5,6,19,26],[2,6,25,26]]);
  near(normNeg.global.auc,24/32);near(invNeg.global.auc,27/32);
  assert(invNeg.global.auc>normNeg.global.auc,'counterexample must inflate Global AUC');
  near(normNeg.macroGauc,5/6);near(invNeg.macroGauc,1/3);
  near(normNeg.sampleWeightedGauc,5/6);near(invNeg.sampleWeightedGauc,1/3);
  assert.equal(normNeg.excludedSingleLabel,1);assert.equal(invNeg.excludedSingleLabel,1);
  assert.deepEqual(normNeg.perUser.map(u=>[u.user,u.pairs,u.auc]),[['U1',3,1],['U2',3,2/3],['U3',0,null]]);
  assert.deepEqual(invNeg.perUser.map(u=>[u.user,u.pairs,u.auc]),[['U1',3,1/3],['U2',3,1/3],['U3',0,null]]);

  // U3=mixed (0 excluded single-label users)
  const normMix=A.evaluateGaucDemo({model:'normal',u3Mode:'mixed'});
  const invMix=A.evaluateGaucDemo({model:'bias_inverted',u3Mode:'mixed'});
  near(normMix.global.auc,23/35);near(invMix.global.auc,24/35);
  assert(invMix.global.auc>normMix.global.auc);
  near(normMix.macroGauc,7/9);near(invMix.macroGauc,1/3);
  assert.equal(normMix.excludedSingleLabel,0);assert.equal(invMix.validUsers,3);
  for(let i=0;i<3;i++)assert(invMix.perUser[i].auc<normMix.perUser[i].auc);

  // U3=all_pos (1 excluded single-label user)
  const normPos=A.evaluateGaucDemo({model:'normal',u3Mode:'all_pos'});
  const invPos=A.evaluateGaucDemo({model:'bias_inverted',u3Mode:'all_pos'});
  near(normPos.global.auc,16/32);near(invPos.global.auc,27/32);
  near(normPos.macroGauc,5/6);near(invPos.macroGauc,1/3);
  assert.equal(normPos.excludedSingleLabel,1);assert.equal(invPos.perUser[2].singleLabelType,'全正（无负例）');

  // Uneven user sample counts distinguish Macro GAUC vs Sample-weighted GAUC, and ties count as 0.5
  const uneven=A.computeGaucMetrics([
    {user:'Heavy',items:[{label:1,score:0.9},{label:1,score:0.8},{label:1,score:0.7},{label:0,score:0.3},{label:0,score:0.2},{label:0,score:0.1}]}, // 6 samples, AUC=1
    {user:'Light',items:[{label:1,score:0.5},{label:0,score:0.5}]} // 2 samples, tie => AUC=0.5
  ]);
  near(uneven.macroGauc,(1+0.5)/2);
  near(uneven.sampleWeightedGauc,(6*1+2*0.5)/8);
  assert(uneven.sampleWeightedGauc>uneven.macroGauc);
  for(const bad of [null,[],{model:'bad'},{u3Mode:'bad'}])assert.throws(()=>A.evaluateGaucDemo(bad));
});
test('GAUC UI controls toggle counterexample and U3 single-label mode cleanly, zero banned APIs',()=>{
  for(const bad of ['Math.random','setTimeout','setInterval'])assert(!source.includes(bad));
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
  for(const m of html.matchAll(/<label\b[^>]*\bfor="([^"]+)"/g))assert(ids.includes(m[1]),'missing label-for '+m[1]);
  const vm=require('node:vm');
  class E{constructor(){this.value='';this.checked=false;this.hidden=false;this.disabled=false;this.innerHTML='';this.textContent='';this.className='';this.listeners={};}addEventListener(k,f){this.listeners[k]=f;}fire(k,e){this.listeners[k]?.(e||{});}}
  const nodes={};for(const id of ids)nodes[id]=new E();
  nodes.ceSplit.value='time';nodes.ceQuery.value='Q1';nodes.ceCandidates.value='full';nodes.ceNegatives.value='1';nodes.ceSeed.value='42';nodes.ceK.value='3';nodes.ceMaturity.value='closed';
  nodes.ceGaucModel.value='normal';nodes.ceGaucU3Mode.value='all_neg';
  const ctx={document:{getElementById:id=>nodes[id]},Lesson:require('../assets/lesson.js')};ctx.globalThis=ctx;
  vm.runInNewContext(source,ctx);
  assert(nodes.ceGaucCards.innerHTML.includes('0.7500'));assert(nodes.ceGaucCards.innerHTML.includes('0.8333'));
  nodes.ceGaucToggleModel.fire('click');
  assert.equal(nodes.ceGaucModel.value,'bias_inverted');
  assert(nodes.ceGaucCards.innerHTML.includes('0.8438'));assert(nodes.ceGaucCards.innerHTML.includes('0.3333'));
  nodes.ceGaucU3Mode.value='mixed';nodes.ceGaucU3Mode.fire('change');
  assert(nodes.ceGaucCards.innerHTML.includes('0 位'));
  nodes.ceGaucReset.fire('click');
  assert.equal(nodes.ceGaucModel.value,'normal');assert.equal(nodes.ceGaucU3Mode.value,'all_neg');
});
console.log(JSON.stringify({test:'recommendation-evaluation',passed,exercises:8}));
