'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const A=require('../assets/recommendation-objectives.js');
const html=fs.readFileSync(path.join(__dirname,'../recommendation-objectives.html'),'utf8'),source=fs.readFileSync(path.join(__dirname,'../assets/recommendation-objectives.js'),'utf8');
let passed=0;function test(name,fn){fn();passed++;console.log('PASS '+name);}
const near=(a,b,eps=1e-11)=>assert.ok(Math.abs(a-b)<=eps,`${a} != ${b}`),clone=x=>JSON.parse(JSON.stringify(x));
const vectorNear=(a,b,eps)=>{assert.equal(a.length,b.length);a.forEach((x,i)=>near(x,b[i],eps));};
const sigmoid=x=>1/(1+Math.exp(-x));
test('known snapshot has 18 events, one positive and independent popular counts',()=>{
 const t=A.trainingSnapshot();assert.equal(t.events.length,18);assert.deepEqual(t.positive,['A']);assert.deepEqual(t.available.map(x=>x.id),['A','B','C','D','E']);assert.deepEqual(t.pool,[{id:'B',count:8},{id:'C',count:4},{id:'D',count:2},{id:'E',count:1}]);
 assert(!t.events.some(x=>['late-E','future-C','future-F'].includes(x.id)));assert.deepEqual(A.EVALUATION,{time:15,candidates:['B','C','D','E'],positives:['C'],k:2});
});
test('BPR independent single-pair hand calculation and gradients',()=>{
 const r=A.objective([0,1,.5,0,-.5],['B'],'bpr');near(r.loss,Math.log(1+Math.E));vectorNear(r.gradient,[-Math.E/(1+Math.E),Math.E/(1+Math.E),0,0,0]);assert.equal(r.denominator,1);
});
test('pointwise independent reference uses mean over two rows',()=>{
 const r=A.objective([0,1,.5,0,-.5],['B'],'pointwise');near(r.loss,(Math.log(2)+Math.log(1+Math.E))/2);vectorNear(r.gradient,[-.25,sigmoid(1)/2,0,0,0]);assert.equal(r.denominator,2);
});
test('two-item listwise equals one BPR pair but not pointwise',()=>{
 const scores=[-.3,.9,2,0,0],b=A.objective(scores,['B'],'bpr'),l=A.objective(scores,['B'],'listwise'),p=A.objective(scores,['B'],'pointwise');near(b.loss,l.loss);vectorNear(b.gradient,l.gradient);assert.notEqual(p.loss,b.loss);
});
test('three-item listwise matches independent softmax and CE',()=>{
 const r=A.objective([0,1,.5,0,-.5],['B','C'],'listwise'),z=1+Math.E+Math.exp(.5);near(r.loss,Math.log(z));vectorNear(r.gradient,[1/z-1,Math.E/z,Math.exp(.5)/z,0,0]);near(r.terms.reduce((s,x)=>s+x.probability,0),1);assert.equal(r.denominator,1);
});
test('two-pair BPR mean aggregates A contributions rather than duplicating full scale',()=>{
 const r=A.objective([0,1,.5,0,-.5],['B','C'],'bpr');near(r.loss,(Math.log(1+Math.E)+Math.log(1+Math.exp(.5)))/2);vectorNear(r.gradient,[-(sigmoid(1)+sigmoid(.5))/2,sigmoid(1)/2,sigmoid(.5)/2,0,0]);assert.equal(r.denominator,2);
});
test('all three gradients agree with central finite differences in 45 coordinates',()=>{
 const datasets=[{s:[0,1,.5,0,-.5],neg:['B']},{s:[-.7,.2,1.3,-1,.4],neg:['B','C','E']},{s:[3,-2,.1,.7,-.2],neg:['B','C','D','E']}];let n=0;
 for(const kind of Object.keys(A.NAMES))for(const {s,neg} of datasets){const analytic=A.objective(s,neg,kind);for(let i=0;i<5;i++){const hi=s.slice(),lo=s.slice(),h=1e-5;hi[i]+=h;lo[i]-=h;const fd=(A.objective(hi,neg,kind).loss-A.objective(lo,neg,kind).loss)/(2*h);near(analytic.gradient[i],fd,1e-9);n++;}}
 assert.equal(n,45);
});
test('pairwise and listwise are shift invariant; pointwise is not',()=>{
 const s=[.2,.7,-.4,0,.1],shift=s.map(x=>x+5);for(const kind of ['bpr','listwise']){const a=A.objective(s,['B','C'],kind),b=A.objective(shift,['B','C'],kind);near(a.loss,b.loss);vectorNear(a.gradient,b.gradient);near(a.gradient.reduce((a,b)=>a+b,0),0);}
 assert.ok(Math.abs(A.objective(s,['B','C'],'pointwise').loss-A.objective(shift,['B','C'],'pointwise').loss)>1);
});
test('stable softplus sigmoid and CE survive extreme accepted scores',()=>{
 near(A.softplus(1000),1000);near(A.softplus(-1000),0);assert.equal(A.sigmoid(1000),1);assert.equal(A.sigmoid(-1000),0);
 for(const s of [[-1000,1000,0,-1000,1000],[1000,-1000,0,1000,-1000]])for(const kind of Object.keys(A.NAMES)){const r=A.objective(s,['B','C','D','E'],kind);assert(Number.isFinite(r.loss));assert(r.gradient.every(Number.isFinite));assert(r.loss>=0);}
 near(A.objective([-1000,1000,0,0,0],['B'],'bpr').loss,2000);near(A.objective([-1000,1000,0,0,0],['B'],'listwise').loss,2000);
});
test('first random number matches independent exact integer recurrence',()=>{
 let state=7n;for(let i=0;i<20;i++){const next=(1664525n*state+1013904223n)%4294967296n,r=A.random(Number(state));assert.equal(r.state,Number(next));assert.equal(r.u,Number(next)/4294967296);assert(r.u>=0&&r.u<1);state=next;}
});
test('uniform and popular sampling execute distinct seeded sequences',()=>{
 const pool=A.trainingSnapshot().pool;const sequences={uniform:[],popular:[]};
 for(const kind of ['uniform','popular']){let state=7;for(let i=0;i<4;i++){const r=A.sample(pool,1,kind,state);sequences[kind].push(r.negative[0]);state=r.state;}}
 assert.deepEqual(sequences,{uniform:['B','E','D','E'],popular:['B','D','C','D']});
 near(A.sample(pool,1,'popular',7).draws[0].probability,8/15);near(A.sample(pool,1,'uniform',7).draws[0].probability,1/4);
});
test('without-replacement renormalizes remaining probability and covers pool',()=>{
 const r=A.sample(A.trainingSnapshot().pool,4,'popular',7);assert.equal(new Set(r.negative).size,4);assert.deepEqual(r.negative.slice().sort(),['B','C','D','E']);
 for(const d of r.draws)near(d.remaining.reduce((s,x)=>s+x.probability,0),1);
 assert.deepEqual(r.draws[1].remaining.map(x=>x.id),['C','D','E']);vectorNear(r.draws[1].remaining.map(x=>x.probability),[4/7,2/7,1/7]);assert.equal(r.draws[3].probability,1);
});
test('sampling includes future positive C and has no evaluation-label argument',()=>{
 const r=A.sample(A.trainingSnapshot().pool,4,'uniform',1);assert(r.negative.includes('C'));assert(!r.negative.includes('A'));assert(!r.negative.includes('F'));
});
test('three state transitions perform exactly one simultaneous update',()=>{
 const s0=A.create({steps:1}),s1=A.advance(s0),s2=A.advance(s1),s3=A.advance(s2);assert.equal(s1.phase,'sampled');assert.equal(s2.phase,'gradient');assert.equal(s3.phase,'done');assert.equal(s1.updates,0);assert.equal(s2.updates,0);assert.equal(s3.updates,1);assert.deepEqual(s2.scores,s0.scores);
 const g=Math.E/(1+Math.E);vectorNear(s3.scores,[.5*g,1-.5*g,.5,0,-.5]);near(s3.history[0].afterLoss,Math.log(1+Math.exp(1-g)));assert(s3.history[0].afterLoss<s3.history[0].beforeLoss);assert.deepEqual(A.advance(s3),s3);
});
test('nonparticipating parameters do not change; one step does not change heldout ranking',()=>{
 const r=A.finish(A.create({steps:1}));assert.deepEqual(r.scores.slice(2),[.5,0,-.5]);assert.deepEqual(r.evaluation.ranked,['B','C','D','E']);near(r.evaluation.ndcg,1/Math.log2(3));assert.equal(r.evaluation.recall,1);
});
test('fixed evaluation and ID ties ignore sampled batch membership',()=>{
 const r=A.evaluate([99,0,0,0,0]);assert.deepEqual(r.ranked,['B','C','D','E']);assert.equal(r.position,2);assert.equal(r.recall,1);near(r.ndcg,1/Math.log2(3));
 const r2=A.evaluate([-99,-2,-1,3,2]);assert.deepEqual(r2.ranked,['D','E','C','B']);assert.equal(r2.recall,0);assert.equal(r2.ndcg,0);
});
test('public failure case improves each sampled loss while harming heldout rank',()=>{
 const r=A.finish(A.create({seed:11,learningRate:1,steps:4}));assert.deepEqual(r.history.map(x=>x.negative),[['B'],['C'],['C'],['B']]);assert(r.history.every(x=>x.afterLoss<x.beforeLoss));assert.equal(r.initialEvaluation.recall,1);assert.equal(r.evaluation.recall,0);assert.deepEqual(r.evaluation.ranked,['B','D','C','E']);near(r.scores[2],-0.18923744505858806);
});
test('comparison starts from identical scores and uses identical batches and budgets',()=>{
 const runs=A.compare({ratio:2,steps:6,seed:19,distribution:'popular'});assert.equal(runs.length,3);
 for(const r of runs){assert.equal(r.updates,6);assert.deepEqual(r.history[0].before,[0,1,.5,0,-.5]);assert.deepEqual(r.history.map(x=>x.negative),runs[0].history.map(x=>x.negative));assert.deepEqual(r.initialEvaluation,runs[0].initialEvaluation);}
 assert.notDeepEqual(runs[1].scores,runs[2].scores);
});
test('sampling entire pool removes distribution effect on objective gradients',()=>{
 for(const objective of Object.keys(A.NAMES)){const uniform=A.finish(A.create({objective,ratio:4,distribution:'uniform'})),popular=A.finish(A.create({objective,ratio:4,distribution:'popular'}));vectorNear(uniform.scores,popular.scores);assert.deepEqual(uniform.evaluation,popular.evaluation);}
});
test('ratio changes explicit reduction and signal rather than secretly adding updates',()=>{
 const s=[0,1,.5,0,-.5];assert.equal(A.objective(s,['B','C','D','E'],'pointwise').denominator,5);assert.equal(A.objective(s,['B','C','D','E'],'bpr').denominator,4);assert.equal(A.objective(s,['B','C','D','E'],'listwise').denominator,1);
 near(A.objective(s,['B','C','D','E'],'pointwise').gradient[0],-.1);for(const ratio of [1,4])assert.equal(A.finish(A.create({ratio,steps:3})).updates,3);
});
test('bounded training respects maximum and continuation from partial gradient',()=>{
 const r=A.finish(A.create({steps:20,ratio:4,learningRate:1}));assert.equal(r.history.length,20);assert.equal(r.phase,'done');assert(r.scores.every(Number.isFinite));
 const partial=A.advance(A.advance(A.create()));assert.deepEqual(A.finish(partial),A.finish(A.create()));
});
test('empty unknown pool rejects update without mutating current state',()=>{
 const s=A.create({poolMode:'empty'}),before=JSON.stringify(s);assert.throws(()=>A.advance(s),/没有可采/);assert.equal(JSON.stringify(s),before);assert.throws(()=>A.finish(s),/没有可采/);assert.equal(s.updates,0);
});
test('invalid pools, empty target sets and zero popularity never create NaN',()=>{
 for(const args of [[[],1,'uniform',1],[[{id:'B',count:0}],1,'popular',1],[[{id:'A',count:1}],1,'uniform',1],[[{id:'B',count:1},{id:'B',count:1}],1,'uniform',1]])assert.throws(()=>A.sample(...args));
 for(const neg of [[],['A'],['F'],['B','B'],null])assert.throws(()=>A.objective([0,0,0,0,0],neg));
 const r=A.sample([{id:'B',count:0},{id:'C',count:0}],2,'uniform',0);assert.deepEqual(r.negative.slice().sort(),['B','C']);
});
test('configuration rejects empty, nonfinite, out-of-range and unknown fields',()=>{
 for(const raw of [{scores:''},{scores:'0,1,2,,4'},{scores:'0,1,NaN,3,4'},{scores:[0,0,0,0,Infinity]},{scores:[1001,0,0,0,0]},{ratio:''},{ratio:0},{ratio:5},{ratio:1.5},{seed:-1},{seed:4294967296},{seed:'1e1'},{learningRate:0},{learningRate:NaN},{steps:21},{steps:0},{objective:'__proto__'},{distribution:'bad'},{poolMode:'bad'},null,[]])assert.throws(()=>A.create(raw));
 for(const x of [NaN,Infinity,'1',null]){assert.throws(()=>A.sigmoid(x));assert.throws(()=>A.softplus(x));}
});
test('functions do not mutate fixtures, caller inputs or prior states',()=>{
 const c=clone(A.DEFAULT),snapshot=JSON.stringify(c),s=A.create(c),stateBefore=JSON.stringify(s);A.finish(s);assert.equal(JSON.stringify(c),snapshot);assert.equal(JSON.stringify(s),stateBefore);
 const pool=A.trainingSnapshot().pool,before=JSON.stringify(pool);A.sample(pool,4,'uniform',1);assert.equal(JSON.stringify(pool),before);assert(Object.isFrozen(A.EVENTS[0]));assert.deepEqual(A.finish(A.create()),A.finish(A.create()));
});
test('eight exercises have independent references and local assets',()=>{
 const L=require('../assets/lesson.js'),answers=[...html.matchAll(/class="numeric-exercise"[^>]*data-answer="([^"]+)"/g)].map(x=>Number(x[1]));vectorNear(answers,[Math.log(1+Math.E),-Math.E/(1+Math.E),.5*Math.E/(1+Math.E),8/15]);
 for(const answer of answers){assert(L.checkNumber(String(answer),answer).correct);for(const bad of ['', 'NaN','Infinity',String(answer+1)])assert(!L.checkNumber(bad,answer).correct);}
 assert.equal((html.match(/class="(?:numeric|choice)-exercise"/g)||[]).length,8);const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);assert.equal(new Set(ids).size,ids.length);
 for(const m of source.matchAll(/\$\('([^']+)'\)/g))assert(ids.includes(m[1]),m[1]);for(const m of html.matchAll(/(?:src|href)="(assets\/[^"?]+)(?:\?[^"]*)?"/g))assert(fs.existsSync(path.join(__dirname,'..',m[1])));
 assert.match(html,/data-chapter="C\.06"/);assert.match(html,/来源实际阅读日期：2026-10-24/);assert.doesNotMatch(source,/innerHTML|fetch\(|localStorage|Math\.random\(|eval\(/);
});
function ui(){class Element{constructor(){this.value='';this.textContent='';this.hidden=false;this.disabled=false;this.children=[];this.listeners={};}append(...children){this.children.push(...children);}replaceChildren(...children){this.children=[...children];}addEventListener(name,fn){this.listeners[name]=fn;}fire(name='click'){this.listeners[name]?.();}}
 const els=Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Element()]));vm.runInNewContext(source,{document:{getElementById:id=>els[id],createElement:()=>new Element()}});return els;}
test('UI reveals sample and gradient before actual update, then stops at budget',()=>{
 const e=ui();e.roSteps.value='1';e.roSteps.fire('input');e.roStep.fire();assert.equal(e.roSamplePanel.hidden,false);assert.equal(e.roGradientPanel.hidden,true);assert.match(e.roStatus.textContent,/已实际更新 0/);e.roStep.fire();assert.equal(e.roGradientPanel.hidden,false);assert.equal(e.roUpdatePanel.hidden,true);e.roStep.fire();assert.equal(e.roUpdatePanel.hidden,false);assert.match(e.roStatus.textContent,/已实际更新 1 \/ 1/);assert.equal(e.roStep.disabled,true);assert.equal(e.roRun.disabled,true);assert.match(e.roEvaluation.textContent,/NDCG@2=0.63093/);
});
test('every editable input invalidates both trajectory and comparison',()=>{
 const e=ui();for(const [id,event] of [['roObjective','change'],['roDistribution','change'],['roPool','change'],['roRatio','input'],['roSeed','input'],['roRate','input'],['roSteps','input'],['roScores','input']]){e.roRun.fire();e.roCompare.fire();assert.equal(e.roUpdatePanel.hidden,false);assert.equal(e.roComparisonPanel.hidden,false);e[id].fire(event);assert.equal(e.roUpdatePanel.hidden,true,id);assert.equal(e.roComparisonPanel.hidden,true,id);assert.equal(e.roStep.disabled,false);}
});
test('invalid input and empty pool clear old results; correction recovers',()=>{
 const e=ui();e.roRun.fire();e.roScores.value='';e.roScores.fire('input');e.roRun.fire();assert.equal(e.roUpdatePanel.hidden,true);assert.match(e.roError.textContent,/五个分数/);e.roReset.fire();e.roPool.value='empty';e.roPool.fire('change');e.roCompare.fire();assert.match(e.roError.textContent,/没有可采/);assert.equal(e.roComparisonPanel.hidden,true);e.roReset.fire();e.roRun.fire();assert.equal(e.roError.textContent,'');assert.equal(e.roUpdatePanel.hidden,false);
});
test('comparison does not consume or reset the main trajectory RNG',()=>{
 const e=ui();e.roStep.fire();const status=e.roStatus.textContent;e.roCompare.fire();assert.equal(e.roStatus.textContent,status);assert.equal(e.roComparisonPanel.hidden,false);assert.match(e.roCompareNote.textContent,/B \| E \| D \| E/);e.roStep.fire();assert.match(e.roStatus.textContent,/梯度已算/);assert.equal(e.roComparisonPanel.hidden,true);e.roReset.fire();assert.equal(e.roSeed.value,'7');assert.equal(e.roScores.value,'0, 1, 0.5, 0, -0.5');
});
console.log(JSON.stringify({chapter:'C.06',passed,finiteDifferenceCoordinates:45,exercises:8,defaultFirstUpdate:A.finish(A.create({steps:1})).scores}));
