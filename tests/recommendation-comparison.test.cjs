'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const A=require('../assets/recommendation-comparison.js');let passed=0;
const near=(a,b)=>assert(Math.abs(a-b)<1e-12,`${a} != ${b}`);
function test(name,fn){fn();passed++;console.log('PASS '+name);}
const I=1+1/Math.log2(3);
test('default uses identical six training aggregates and exact counts',()=>{
 const r=A.run();assert.equal(r.version,'qinghe-comparison-v1');assert.deepEqual(r.baseline.counts,{A:9,B:8,C:4,D:3,E:1,F:2});assert.deepEqual(r.baseline,r.enhanced);assert.equal(r.baseline.rows.length,6);assert(r.valid);assert.deepEqual(r.query.labels,{C:1,E:1});
 assert.deepEqual(r.pool,['A','B','C','D','E','F']);assert.equal(r.query.at,40);assert.equal(r.query.end,50);
});
test('independent scores and rankings match the public formulas',()=>{
 const r=A.run();assert.deepEqual(r.baseOrder,['A','B','C','D','F','E']);assert.deepEqual(r.enhancedOrder,['C','D','B','A','E','F']);
 near(r.features.find(x=>x.id==='C').mixed,.54+.4*4/9);near(r.features.find(x=>x.id==='E').mixed,.18+.4/9);
 near(r.scoreBase.recall,.5);near(r.scoreEnhanced.recall,.5);near(r.scoreBase.dcg,.5);near(r.scoreBase.idcg,I);near(r.scoreBase.ndcg,.5/I);near(r.scoreEnhanced.ndcg,1/I);
});
test('semantic ablation recovers the exact baseline without reading labels',()=>{
 for(const pool of ['full','sampled','missing','empty']){const r=A.run({alpha:0,pool});assert.deepEqual(r.baseOrder,r.enhancedOrder);assert.deepEqual(r.scoreBase,r.scoreEnhanced);}
 const r=A.run({alpha:1});assert.deepEqual(r.enhancedOrder,['C','D','E','B','A','F']);assert.deepEqual(A.rank(['B','A','C'],{A:1,B:1,C:1}),['A','B','C']);
});
test('future text depends on availability, not solely event date',()=>{
 const good=A.run(),bad=A.run({text:'future'}),e=bad.features.find(x=>x.id==='E');assert.equal(good.features.find(x=>x.id==='E').version,'E1');assert.equal(e.version,'E2');assert.equal(e.event,38);assert.equal(e.visible,55);assert(e.leaked);assert(!bad.valid);near(e.mixed,.6+.4/9);
 assert.deepEqual(bad.enhancedOrder,['C','E','D','B','A','F']);near(bad.scoreEnhanced.recall,1);near(bad.scoreEnhanced.ndcg,1);assert.deepEqual(bad.baseline,good.baseline);assert.deepEqual(bad.scoreBase,good.scoreBase);
});
test('unequal split actually changes only enhanced training and flags future rows',()=>{
 const r=A.run({split:'mismatch'});assert.deepEqual(r.enhanced.counts,{A:9,B:8,C:7,D:3,E:10,F:2});assert.equal(r.enhanced.scale,10);assert.equal(r.enhanced.rows.length,8);assert.equal(r.baseline.rows.length,6);assert(!r.valid);assert(r.reasons.some(x=>x.includes('L1/L2')));
 assert(r.enhanced.rows.filter(x=>x.time>r.query.at).length===2);near(r.features.find(x=>x.id==='C').mixed,.6*.9+.4*.7);
});
test('same fixed sampled pool raises baseline score without changing scorer',()=>{
 const r=A.run({pool:'sampled'}),full=A.run();assert.deepEqual(r.pool,['C','E','F']);assert.deepEqual(r.baseOrder,['C','F','E']);assert.deepEqual(r.enhancedOrder,['C','E','F']);near(r.scoreBase.recall,1);near(r.scoreBase.ndcg,1.5/I);near(r.scoreEnhanced.ndcg,1);
 assert.deepEqual(r.features,full.features);assert.deepEqual(r.baseline,full.baseline);assert.equal(r.scoreBase.positives,2);
});
test('missing positive and empty list preserve the complete task denominator',()=>{
 const r=A.run({pool:'missing',k:6});assert(!r.pool.includes('E'));near(r.scoreBase.recall,.5);near(r.scoreEnhanced.recall,.5);near(r.scoreEnhanced.idcg,I);assert.equal(r.scoreEnhanced.effectiveK,5);
 const empty=A.run({pool:'empty'});assert.deepEqual(empty.pool,[]);assert.equal(empty.scoreBase.hits,0);assert.equal(empty.scoreBase.positives,2);assert.equal(empty.scoreBase.dcg,0);near(empty.scoreBase.idcg,I);assert.equal(empty.scoreBase.ndcg,0);assert.equal(empty.scoreBase.recall,0);
 const one=A.metrics(['C'],{C:1,E:1},6);near(one.recall,.5);near(one.ndcg,1/I);
});
test('metrics use binary gains, all positives, and no hallucinated positions',()=>{
 const s=A.metrics(['E','A','C'],{C:1,E:1},3);near(s.dcg,1.5);near(s.ndcg,1.5/I);assert.equal(s.rows[1].contribution,0);assert.equal(s.rows[2].discount,.5);
 const s1=A.metrics(['A','C','E'],{C:1,E:1},1);assert.equal(s1.dcg,0);assert.equal(s1.idcg,1);assert.equal(s1.recall,0);
 const z=A.metrics([],{},3);assert.equal(z.recall,null);assert.equal(z.ndcg,null);assert.equal(z.positives,0);assert.equal(z.idcg,0);
});
test('open label window defers scoring and label-conditioned sampling',()=>{
 const full=A.run({maturity:'open'});assert.equal(full.query.observed,49);assert.equal(full.scoreBase,null);assert.equal(full.scoreEnhanced,null);assert.equal(full.pool.length,6);assert(!full.valid);
 const sampled=A.run({maturity:'open',pool:'sampled'});assert.deepEqual(sampled.pool,[]);assert(sampled.pending);assert.equal(sampled.scoreBase,null);
});
test('synthetic costs use all ten observations and nearest-rank convention',()=>{
 const c=A.costs();assert.equal(c.logs.length,10);assert.equal(c.baseline.p50,11);assert.equal(c.baseline.p95,30);near(c.baseline.mean,12.6);assert.equal(c.enhanced.p50,12);assert.equal(c.enhanced.p95,35);assert.equal(c.enhanced.mean,14);assert.equal(c.offline,6000);assert.equal(c.amortized,6);assert.equal(c.workPerRequest,20);assert.equal(c.offlineCalls,6);assert.equal(c.onlineCalls,0);assert.equal(c.cachedValues,6);
 assert.equal(A.percentile([35,9,12,10,11,13,14,11,12,13],.95),35);assert.equal(A.percentile([1,2],.5),1);
});
test('online phases add per request and calls scale without changing scores',()=>{
 const c=A.costs('online',1000);assert.deepEqual(c.logs.map(x=>x.time),[59,65,71,76,82,87,93,98,104,235]);assert.equal(c.enhanced.p50,82);assert.equal(c.enhanced.p95,235);assert.equal(c.enhanced.mean,97);assert.equal(c.onlineCalls,1000);assert.equal(c.offlineCalls,0);assert.equal(c.amortized,0);assert.equal(c.workPerRequest,97);
 const a=A.run(),b=A.run({costMode:'online'});assert.deepEqual(a.features,b.features);assert.deepEqual(a.scoreEnhanced,b.scoreEnhanced);
});
test('amortization is a resource average, not a serving percentile',()=>{
 const a=A.costs('cached',100),b=A.costs('cached',1000);assert.equal(a.amortized,60);assert.equal(b.amortized,6);assert.equal(a.workPerRequest,74);assert.equal(b.workPerRequest,20);assert.deepEqual(a.enhanced,b.enhanced);assert.deepEqual(a.logs,b.logs);
});
test('invalid inputs never produce a run',()=>{
 for(const c of [null,[],false,'full',{alpha:''},{alpha:Infinity},{alpha:-.1},{alpha:1.1},{k:0},{k:7},{k:2.5},{k:'3e0'},{k:'0x3'},{requests:0},{requests:1e6},{requests:false},{split:'random'},{pool:'x'},{text:'x'},{maturity:'x'},{costMode:'x'},{unknown:1}])assert.throws(()=>A.run(c),JSON.stringify(c));
 for(const order of [['A','A'],['X']])assert.throws(()=>A.metrics(order,{C:1},3));for(const labels of [{C:2},{C:-1},{X:1},{C:NaN}])assert.throws(()=>A.metrics(['A'],labels,3));
 for(const xs of [[],[NaN],[-1],[Infinity]])assert.throws(()=>A.percentile(xs,.5));assert.throws(()=>A.percentile([1],0));assert.throws(()=>A.percentile([1],1.1));
});
test('all configuration combinations keep bounded metrics and distinct candidate IDs',()=>{
 for(const pool of ['full','sampled','missing','empty'])for(const split of ['fair','mismatch'])for(const text of ['asof','future'])for(const alpha of [0,.6,1])for(const k of [1,3,6]){
 const r=A.run({pool,split,text,alpha,k});assert.equal(new Set(r.pool).size,r.pool.length);for(const s of [r.scoreBase,r.scoreEnhanced]){assert.equal(s.positives,2);assert(s.recall>=0&&s.recall<=1);assert(s.ndcg>=0&&s.ndcg<=1+1e-12);assert.equal(s.rows.length,r.pool.length);}
 }
});
test('state transitions invalidate previous results before next computation',()=>{
 const s=A.makeState();assert.equal(s.stage,0);assert.equal(s.result,null);for(let i=1;i<=4;i++){A.advance(s);assert.equal(s.stage,i);}A.advance(s);assert.equal(s.stage,4);A.configure(s,{pool:'missing'});assert.equal(s.stage,0);assert.equal(s.result,null);A.advance(s,true);assert.equal(s.stage,4);assert.equal(s.result.pool.length,5);
 assert.throws(()=>A.configure(s,{k:''}));assert.equal(s.stage,0);assert.equal(s.result,null);
});
test('public snapshots and returned values cannot contaminate later runs',()=>{
 const baseline=A.run();A.ITEMS[0].text[0].value=999;A.EVENTS[0].count=999;A.LABELS.C=0;A.LOGS.cached[0]=999;const r=A.run();r.features[0].mixed=999;r.query.labels.C=0;r.baseline.rows[0].count=999;r.cost.logs[0].time=999;assert.deepEqual(A.run(),baseline);
});
const html=fs.readFileSync(path.join(__dirname,'../recommendation-comparison.html'),'utf8'),source=fs.readFileSync(path.join(__dirname,'../assets/recommendation-comparison.js'),'utf8');
test('HTML has eleven unique exercises, local assets and every UI ID',()=>{
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);assert.equal(ids.length,new Set(ids).size);assert.equal((html.match(/class="(?:numeric|choice)-exercise quiz"/g)||[]).length,11);for(const m of source.matchAll(/\$\('([^']+)'\)/g))assert(ids.includes(m[1]),m[1]);
 for(const m of html.matchAll(/(?:href|src)="(assets\/[^"?]+)(?:\?[^"]*)?"/g))assert(fs.existsSync(path.join(__dirname,'..',m[1])));
 assert(html.includes('data-chapter="F.02"'));assert(html.includes('data-experiments.html'));assert(html.includes('llm-recommendation-map.html'));for(const bad of ['fetch(','localStorage','eval(','Math.random'])assert(!source.includes(bad));
});
test('nine numeric answer keys independently match hand calculations',()=>{
 const answers=[...html.matchAll(/class="numeric-exercise quiz"[^>]*data-answer="([^"]+)"/g)].map(x=>+x[1]);const expected=[1/2,.5,.5/I,.54+.4*4/9,.6+.4/9,.5,35,6000/1000,14+6];assert.equal(answers.length,9);const L=require('../assets/lesson.js');answers.forEach((a,i)=>{near(a,expected[i]);assert(L.checkNumber(String(a),a).correct);for(const raw of ['', 'NaN','Infinity',String(a+1)])assert(!L.checkNumber(raw,a).correct);});
});
test('document guard and UI transitions hide stale outputs and recover invalid input',()=>{
 const nodes={};for(const m of html.matchAll(/\bid="([^"]+)"/g))nodes[m[1]]={value:'',hidden:false,disabled:false,innerHTML:'',textContent:'',listeners:{},addEventListener(event,fn){this.listeners[event]=fn;}};
 const context={document:{getElementById:id=>nodes[id]||null},console};vm.createContext(context);vm.runInContext(source,context);const click=id=>nodes[id].listeners.click();const input=(id,value,event='input')=>{nodes[id].value=value;nodes[id].listeners[event]();};
 assert(nodes.rcPanel1.hidden);click('rcNext');assert(!nodes.rcPanel1.hidden);assert(nodes.rcPanel2.hidden);click('rcRun');assert(!nodes.rcPanel4.hidden);assert(nodes.rcMetrics.innerHTML.includes('0.306574'));assert(nodes.rcBars.innerHTML.includes('0.613147'));
 input('rcAlpha','0');assert(nodes.rcPanel3.hidden);assert(nodes.rcStage.textContent.startsWith('0/4'));click('rcRun');assert(nodes.rcMetrics.innerHTML.includes('0.306574'));
 input('rcK','');assert(nodes.rcNext.disabled);assert(nodes.rcRun.disabled);assert(nodes.rcPanel4.hidden);assert(nodes.rcError.textContent.length>0);input('rcK','3');assert(!nodes.rcNext.disabled);assert(!nodes.rcRun.disabled);click('rcRun');assert(!nodes.rcPanel4.hidden);
 click('rcFutureDemo');assert(nodes.rcSummary.textContent.includes('仅作诊断'));assert(nodes.rcFeatures.innerHTML.includes('E2'));assert(nodes.rcFeatures.innerHTML.includes('越过请求时间'));
 click('rcReset');assert(nodes.rcPanel1.hidden);assert.equal(nodes.rcAlpha.value,.6);input('rcMaturity','open','change');click('rcRun');assert(nodes.rcMetrics.innerHTML.includes('尚未成熟'));assert(!nodes.rcBars.innerHTML.includes('NaN'));
 click('rcSampleDemo');assert(nodes.rcCandidate.textContent.includes('C、E、F'));assert(!nodes.rcSummary.textContent.includes('仅作诊断'));
 input('rcPool','empty','change');click('rcRun');assert(nodes.rcOrders.innerHTML.includes('空列表'));assert(nodes.rcMetrics.innerHTML.includes('0/2'));
});
console.log(JSON.stringify({test:'recommendation-comparison',passed,exercises:11}));
