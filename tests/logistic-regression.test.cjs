'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const A=require('../assets/logistic-regression.js');let passed=0;const near=(a,b,tol=1e-12)=>assert(Math.abs(a-b)<=tol,`${a} != ${b}`);function test(name,fn){fn();passed++;console.log('PASS '+name);}
test('independent sigmoid, odds and Bernoulli scalar references',()=>{
 near(A.sigmoid(0),.5);near(A.sigmoid(Math.log(4)),.8);near(A.sigmoid(-Math.log(4)),.2);near(A.bce(Math.log(4),1),-Math.log(.8));near(A.bce(Math.log(4),0),-Math.log(.2));near(A.softplus(0),Math.log(2));
 const p=A.predict({w:Math.log(2),b:0},1).p;near(p/(1-p),2);near(p,2/3);
});
test('stable loss stays finite for extreme logits without clipping',()=>{
 for(const z of [-1000,1000]){assert(Number.isFinite(A.sigmoid(z)));assert(Number.isFinite(A.softplus(z)));assert(Number.isFinite(A.bce(z,0)));assert(Number.isFinite(A.bce(z,1)));}
 near(A.bce(1000,0),1000);near(A.bce(-1000,1),1000);near(A.bce(1000,1),0);near(A.bce(-1000,0),0);
 const t=A.objective({w:20,b:0},[{id:'p',x:2.5,y:1}],0);assert.equal(A.sigmoid(50),1);assert(t.terms[0].dz<0);assert(t.terms[0].loss>0);near(t.terms[0].loss,Math.exp(-50),1e-35);
});
test('default public training and validation data are distinct and fixed',()=>{
 assert.deepEqual(A.dataset('overlap').map(x=>[x.x,x.y]),[[-2,0],[-1,0],[-.5,1],[.5,0],[1,1],[2,1]]);assert.deepEqual(A.VALIDATION.map(x=>[x.x,x.y]),[[-1.5,0],[-.25,0],[.25,1],[1.5,1]]);
 const s=A.create();assert.equal(s.history.length,1);assert.deepEqual(s.model,{w:0,b:0});assert.equal(s.steps,0);
});
test('default threshold accuracy plateaus from step 1 through 21 as both BCEs decrease',()=>{
 const state=A.create();
 for(let i=1;i<=21;i++){
   A.step(state);
   const s=A.snapshot(state);
   assert.equal(s.trainEval.accuracy,4/6);assert.equal(s.validation.accuracy,1);
   assert.ok(state.history[i].trainBce<state.history[i-1].trainBce);
   assert.ok(state.history[i].validationBce<state.history[i-1].validationBce);
 }
 near(state.history[21].objective,.5196467649770188);
});
test('zero-model six-row gradient and first update match hand calculation',()=>{
 const s=A.create(),r=A.snapshot(s);near(r.train.bceMean,Math.log(2));near(r.validation.bceMean,Math.log(2));near(r.train.gw,-5/12);near(r.train.gb,0);assert.deepEqual(r.train.terms.map(x=>x.dz*x.x),[-1,-.5,.25,.25,-.5,-1]);near(r.trainEval.accuracy,.5);
 A.step(s);near(s.model.w,5/24);near(s.model.b,0);assert.equal(s.steps,1);near(s.history[1].trainBce,.6157807872974613);near(s.history[1].validationBce,.6082497110231166);near(s.history[1].objective,.6179509261863501);assert.equal(s.history.length,2);
});
test('nonzero intercept and weight update synchronously from old parameters',()=>{
 const s=A.create({w:.4,b:.3,lr:.2}),before=A.objective(s.model,A.dataset('overlap'),.1);const old={...s.model};A.step(s);near(s.model.w,old.w-.2*before.gw);near(s.model.b,old.b-.2*before.gb);near(s.lastUpdate.gw,before.gw);near(s.lastUpdate.gb,before.gb);assert.deepEqual(s.lastUpdate.old,old);
});
test('finite-difference gradient checks both parameters, mean/sum and regularization',()=>{
 const rows=A.dataset('overlap'),eps=1e-6;
 for(const reduction of ['mean','sum'])for(const lambda of [0,.1,1.3])for(const m of [{w:.4,b:-.3},{w:-1.2,b:.7}]){
 const a=A.objective(m,rows,lambda,reduction);for(const key of ['w','b']){const plus={...m,[key]:m[key]+eps},minus={...m,[key]:m[key]-eps};const numerical=(A.objective(plus,rows,lambda,reduction).loss-A.objective(minus,rows,lambda,reduction).loss)/(2*eps);near(a[key==='w'?'gw':'gb'],numerical,2e-9);}
 }
});
test('regularization affects w only and is not silently multiplied by sample count',()=>{
 const m={w:2,b:3},rows=A.dataset('overlap'),plain=A.objective(m,rows,0),regular=A.objective(m,rows,.2);near(regular.penalty,.4);near(regular.loss-plain.loss,.4);near(regular.gw-plain.gw,.4);near(regular.gb,plain.gb);
 const sum=A.objective(m,rows,.2,'sum');near(sum.loss,plain.loss*6+.4);near(sum.gw,plain.gw*6+.4);near(sum.gb,plain.gb*6);
 const doubled=rows.concat(rows.map(x=>({...x,id:x.id+'copy'})));near(A.objective(m,doubled,.2).loss,regular.loss);near(A.objective(m,doubled,.2).gw,regular.gw);
});
test('twenty updates match an independent symmetric one-parameter recurrence',()=>{
 let w=0;const sig=x=>1/(1+Math.exp(-x));for(let i=0;i<20;i++){const gradient=(4*(sig(2*w)-1)+2*(sig(w)-1)+sig(.5*w))/6+.1*w;w-=.5*gradient;}
 const s=A.create();A.train(s,20);near(s.model.w,w);near(s.model.b,0);near(s.model.w,.8843020579059012);assert.equal(s.steps,20);assert.equal(s.history.length,21);for(let i=1;i<s.history.length;i++)assert(s.history[i].objective<s.history[i-1].objective);
 near(s.history.at(-1).trainBce,.4805572428640971);near(s.history.at(-1).validationBce,.41205401816495224);
});
test('threshold changes decisions but not parameters, probabilities, BCE or gradients',()=>{
 const s=A.create();A.step(s);const original=JSON.stringify(s),a=A.snapshot(s,.5),b=A.snapshot(s,.9);assert.equal(JSON.stringify(s),original);assert.deepEqual(a.model,b.model);assert.deepEqual(a.train,b.train);assert.deepEqual(a.history,b.history);assert.deepEqual(a.validation.terms.map(x=>x.p),b.validation.terms.map(x=>x.p));near(a.validation.bceMean,b.validation.bceMean);near(a.validation.accuracy,1);near(b.validation.accuracy,.5);assert.notDeepEqual(a.validation.terms.map(x=>x.pred),b.validation.terms.map(x=>x.pred));
});
test('boundary handles slope sign, nonhalf thresholds, and zero-slope constants',()=>{
 near(A.boundary({w:2,b:-1},.5).x,.5);near(A.boundary({w:2,b:-1},.8).x,(Math.log(4)+1)/2);assert.equal(A.boundary({w:-2,b:1},.5).direction,'<=');near(A.boundary({w:-2,b:1},.5).x,.5);
 const constant=A.boundary({w:0,b:0},.5);assert.equal(constant.kind,'constant');assert.equal(constant.x,null);assert.equal(constant.pred,1);assert.equal(A.boundary({w:0,b:0},.8).pred,0);assert.equal(A.boundary({w:1e-320,b:0},.8).kind,'outside');
});
test('high confidence mistake is explained without modifying the model or datasets',()=>{
 const m={w:-8,b:0},rows=A.dataset('overlap'),p=A.probe(m,1,1);near(p.z,-8);near(p.p,.00033535013046647816);near(p.loss,8.000335406372896);assert(p.dz<-.99);assert.deepEqual(m,{w:-8,b:0});assert.deepEqual(A.dataset('overlap'),rows);const other=A.probe(m,1,0);assert(other.loss<p.loss);
});
test('validation empty set remains undefined while empty training is rejected',()=>{
 const r=A.evaluate({w:1,b:0},[]);assert.equal(r.n,0);assert.equal(r.bceMean,null);assert.equal(r.accuracy,null);assert.deepEqual(r.confusion,{tp:0,tn:0,fp:0,fn:0});assert.throws(()=>A.objective({w:0,b:0},[]));assert.throws(()=>A.create({dataset:'empty'}));
});
test('separable unregularized training keeps finite-step losses positive and obeys cap',()=>{
 const s=A.create({dataset:'separable',lambda:0});A.train(s,20);const w20=s.model.w,loss20=s.history.at(-1).trainBce;near(A.snapshot(s).trainEval.accuracy,1);A.train(s,100);assert(s.model.w>w20);assert(s.history.at(-1).trainBce<loss20);assert(s.history.at(-1).trainBce>0);
 while(s.steps<500&&!s.stop)A.train(s,100);const model={...s.model};assert.equal(s.steps,500);A.step(s);assert(s.stop.includes('500'));assert.deepEqual(s.model,model);assert.equal(s.history.length,501);
});
test('exactly twenty-five batches stop immediately after the valid 500th update',()=>{
 const s=A.create({dataset:'separable',lambda:0});for(let i=0;i<25;i++)A.train(s,20);
 assert.equal(s.steps,500);assert(s.stop.includes('500步教学上限'));assert.equal(s.history.length,501);assert.equal(s.history.at(-1).step,500);assert.equal(s.lastUpdate.at,500);assert.deepEqual(s.lastUpdate.next,s.model);near(s.history.at(-1).w,s.model.w);near(s.history.at(-1).b,s.model.b);
 const stopped=JSON.stringify(s);A.step(s);A.train(s,20);assert.equal(JSON.stringify(s),stopped);
});
test('unsafe proposed step is atomic and preserves last valid model/history',()=>{
 const s=A.create({w:20,lr:20,lambda:2});A.step(s);assert(s.lastUpdate.increased);const before={model:{...s.model},steps:s.steps,history:JSON.stringify(s.history),update:JSON.stringify(s.lastUpdate)};A.step(s);assert(s.stop.includes('拒绝整步'));assert.deepEqual(s.model,before.model);assert.equal(s.steps,before.steps);assert.equal(JSON.stringify(s.history),before.history);assert.equal(JSON.stringify(s.lastUpdate),before.update);
});
test('sum reduction increases first data gradient by n while mean is default',()=>{
 const s=A.create({reduction:'sum'});A.step(s);near(s.model.w,1.25);near(s.model.b,0);assert.equal(A.defaults().reduction,'mean');
});
test('invalid values and malformed sample contracts are rejected',()=>{
 for(const c of [null,[],false,{w:''},{w:Infinity},{w:21},{b:-21},{lr:0},{lr:21},{lr:'1e0'},{lambda:-1},{lambda:3},{dataset:'unknown'},{reduction:'none'},{extra:1}])assert.throws(()=>A.create(c));
 for(const x of [NaN,Infinity,-Infinity,'0']){assert.throws(()=>A.sigmoid(x));assert.throws(()=>A.softplus(x));}
 for(const y of [2,-1,.5,NaN,'1'])assert.throws(()=>A.bce(0,y));
 for(const rows of [null,[{id:'x',x:4,y:1}],[{id:'x',x:NaN,y:1}],[{id:'x',x:0,y:.5}],[{id:'x',x:0,y:0},{id:'x',x:1,y:1}]])assert.throws(()=>A.objective({w:0,b:0},rows));
 for(const t of ['',0,1,NaN,Infinity])assert.throws(()=>A.snapshot(A.create(),t));for(const n of [0,101,1.5,'1'])assert.throws(()=>A.train(A.create(),n));assert.throws(()=>A.probe({w:0,b:0},0,.5));
});
test('snapshots and exposed data cannot contaminate another run',()=>{
 const expected=A.snapshot(A.create());const train=A.dataset('overlap'),val=A.VALIDATION;train[0].y=1;val[0].y=1;const r=A.snapshot(A.create());r.train.terms[0].x=999;r.history[0].trainBce=999;r.config.lr=20;assert.deepEqual(A.snapshot(A.create()),expected);
});
const html=fs.readFileSync(path.join(__dirname,'../logistic-regression.html'),'utf8'),source=fs.readFileSync(path.join(__dirname,'../assets/logistic-regression.js'),'utf8');
test('ten exercises have unique IDs and all local resources and UI controls exist',()=>{
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);assert.equal(ids.length,new Set(ids).size);assert.equal((html.match(/class="(?:numeric|choice)-exercise quiz"/g)||[]).length,10);for(const m of source.matchAll(/\$\('([^']+)'\)/g))assert(ids.includes(m[1]),m[1]);
 for(const m of html.matchAll(/(?:href|src)="(assets\/[^"?]+)(?:\?[^"]*)?"/g))assert(fs.existsSync(path.join(__dirname,'..',m[1])));assert(html.includes('data-chapter="A.04"'));for(const link of ['data-experiments.html','multivariable-regression.html','softmax-classification.html'])assert(html.includes(link));for(const bad of ['fetch(','localStorage','eval(','Math.random'])assert(!source.includes(bad));
});
test('all numeric answer keys match independent scalar references and reject blanks',()=>{
 const expected=[4,Math.log(4),.5,-Math.log(.8),-Math.log(.2),-.4,-5/12,5/24],answers=[...html.matchAll(/class="numeric-exercise quiz"[^>]*data-answer="([^"]+)"/g)].map(x=>+x[1]);assert.equal(answers.length,8);const L=require('../assets/lesson.js');answers.forEach((a,i)=>{near(a,expected[i]);assert(L.checkNumber(String(a),a).correct);for(const raw of ['','NaN','Infinity',String(a+1)])assert(!L.checkNumber(raw,a).correct);});
});
test('UI training, threshold-only edits, stale-state invalidation, failures and reset',()=>{
 const nodes={};for(const m of html.matchAll(/\bid="([^"]+)"/g))nodes[m[1]]={value:'',hidden:false,disabled:false,innerHTML:'',textContent:'',listeners:{},addEventListener(e,fn){this.listeners[e]=fn;}};
 const context={document:{getElementById:id=>nodes[id]||null},console};vm.createContext(context);vm.runInContext(source,context);const click=id=>nodes[id].listeners.click(),edit=(id,value,event='input')=>{nodes[id].value=value;nodes[id].listeners[event]();};
 assert(!nodes.lgCurrent.hidden);assert(nodes.lgStatus.textContent.includes('0步'));click('lgStep');assert(nodes.lgStatus.textContent.includes('1步'));assert(nodes.lgStatus.textContent.includes('0.208333'));const rows=nodes.lgRows.innerHTML,history=nodes.lgLossCurve.innerHTML;edit('lgThreshold','0.9');assert.equal(nodes.lgRows.innerHTML,rows);assert.equal(nodes.lgLossCurve.innerHTML,history);assert(nodes.lgBoundary.textContent.includes('图示范围之外'));
 edit('lgB','1');assert(nodes.lgCurrent.hidden);assert(nodes.lgStep.disabled);assert(nodes.lgStatus.textContent.includes('旧模型'));click('lgLoad');assert(!nodes.lgCurrent.hidden);assert(nodes.lgStatus.textContent.includes('0步'));assert(nodes.lgBoundary.textContent.includes('w=0'));assert(!nodes.lgProbeResult.textContent.includes('0.208333'));
 edit('lgRate','');assert(nodes.lgCurrent.hidden);click('lgLoad');assert(nodes.lgError.textContent.length>0);assert(nodes.lgCurrent.hidden);click('lgReset');assert(!nodes.lgCurrent.hidden);assert.equal(nodes.lgRate.value,.5);assert.equal(nodes.lgThreshold.value,.5);
 click('lgWrong');assert(nodes.lgProbeResult.textContent.includes('8.000335'));click('lgSeparable');assert(nodes.lgScope.textContent.includes('严格可分'));click('lgMany');assert(nodes.lgStatus.textContent.includes('20步'));
 edit('lgData','empty','change');click('lgLoad');assert(nodes.lgCurrent.hidden);assert(nodes.lgError.textContent.includes('为空'));click('lgReset');edit('lgThreshold','');assert(nodes.lgCurrent.hidden);assert(nodes.lgStep.disabled);edit('lgThreshold','.5');assert(!nodes.lgCurrent.hidden);assert(!nodes.lgStep.disabled);assert(!nodes.lgCurve.innerHTML.includes('NaN'));
});
test('UI disables both training controls at exactly 25 times 20 steps without an extra click',()=>{
 const nodes={};for(const m of html.matchAll(/\bid="([^"]+)"/g))nodes[m[1]]={value:'',hidden:false,disabled:false,innerHTML:'',textContent:'',listeners:{},addEventListener(e,fn){this.listeners[e]=fn;}};
 const context={document:{getElementById:id=>nodes[id]||null},console};vm.createContext(context);vm.runInContext(source,context);
 const click=id=>{if(!nodes[id].disabled)nodes[id].listeners.click();};click('lgSeparable');for(let i=0;i<25;i++)click('lgMany');
 assert(nodes.lgStatus.textContent.includes('500步；'));assert(nodes.lgStatus.textContent.includes('达到500步教学上限'));assert(!nodes.lgStatus.textContent.includes('可继续'));assert(nodes.lgStep.disabled);assert(nodes.lgMany.disabled);assert(nodes.lgUpdate.textContent.includes('刚完成第500步'));assert(nodes.lgLossCurve.innerHTML.includes('500步'));assert(!nodes.lgCurrent.hidden);
 const current=()=>[nodes.lgStatus.textContent,nodes.lgSummary.innerHTML,nodes.lgRows.innerHTML,nodes.lgUpdate.textContent,nodes.lgLossCurve.innerHTML];const stopped=current();click('lgMany');click('lgStep');assert.deepEqual(current(),stopped);
 nodes.lgStep.listeners.click();nodes.lgMany.listeners.click();assert.deepEqual(current(),stopped);
 click('lgReset');assert(nodes.lgStatus.textContent.includes('0步；'));assert(!nodes.lgStep.disabled);assert(!nodes.lgMany.disabled);
});
console.log(JSON.stringify({test:'logistic-regression',passed,exercises:10}));
