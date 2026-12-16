'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const M=require('../assets/training-loop.js');
const near=(a,b,t=1e-10)=>assert.ok(Math.abs(a-b)<=t,`${a} ≠ ${b}`);
const cycle=e=>{for(let i=0;i<4;i++)e.advance();};
function clock(){let id=0;const queue=new Map(),all=new Map();return {schedule(fn){const k=++id;queue.set(k,fn);all.set(k,fn);return k;},cancel(k){queue.delete(k);},tick(){const row=queue.entries().next().value;assert.ok(row,'expected scheduled callback');queue.delete(row[0]);row[1]();return row[0];},get pending(){return queue.size;},get latest(){return id;},callback:k=>all.get(k),drain(){let n=0;while(queue.size){this.tick();assert.ok(++n<3000,'unbounded runner');}}};}
// Repeated parent edges and a reused intermediate must contribute on every path.
{
 const t=M.createTape(),a=t.leaf(2,'a'),u=t.mul(a,a),f=t.add(u,a);t.backward(f);near(f.value,6);near(a.grad,5);assert.equal(u.parents.length,2);assert.strictEqual(u.parents[0].parent,u.parents[1].parent);assert.throws(()=>t.backward(f),/一次/);
 const q=M.createTape(),b=q.leaf(3),v=q.mul(b,b),out=q.add(q.mul(v,v),v);q.backward(out);near(b.grad,114); // d(b^4+b²)/db = 4b³+2b
 assert.throws(()=>q.backward({id:0}),/一次|不属于/);
}
// Independent closed-form checkpoint, including a zero output-weight gradient
// while hidden parameters still receive a nonzero gradient.
{
 const p={w1:0,b1:0,w2:0,b2:0,v1:1,v2:2,c:0},rows=[{id:'one',x:1,y:1}],a=M.autodiff(p,rows);
 near(a.loss,.5);assert.deepEqual(a.gradient,{w1:-1,b1:-1,w2:-2,b2:-2,v1:0,v2:0,c:-1});
 const after={w1:.1,b1:.1,w2:.2,b2:.2,v1:1,v2:2,c:.1};near(M.evaluate(after,rows).loss,.001640112281257871);near(M.evaluate(after,rows).rows[0].pred,1.057273244735354);
}
// Three independent implementations agree at several nontrivial parameter points.
{
 const points=[M.INITIAL,{w1:-1.1,b1:.3,w2:.8,b2:-.2,v1:.7,v2:-.9,c:.4},{w1:3,b1:-2,w2:-4,b2:1,v1:-2,v2:1.5,c:-.1}];
 for(const p of points)for(const rows of [M.TRAIN,[M.TRAIN[0],M.TRAIN[3]]]){const a=M.autodiff(p,rows),m=M.manualGradient(p,rows),f=M.finiteDifference(p,rows);near(a.loss,M.evaluate(p,rows).loss);for(const k of M.KEYS){near(a.gradient[k],m[k],1e-12);near(a.gradient[k],f[k],5e-9);}}
 const repeated=[...M.TRAIN,...M.TRAIN.map(r=>({...r,id:r.id+'copy'}))];const one=M.autodiff(M.INITIAL),two=M.autodiff(M.INITIAL,repeated);near(one.loss,two.loss);for(const k of M.KEYS)near(one.gradient[k],two.gradient[k]);
 near(one.loss,.07814658051776015);assert.equal(one.graph.tape.nodes.length,78);assert.equal(one.graph.tape.nodes.reduce((s,n)=>s+n.parents.length,0),106);
}
// Real state transitions separate graph construction, gradient calculation and update.
{
 const e=M.createExperiment();e.apply();let s=e.snapshot();assert.equal(s.phase,'zero_grad');assert.equal(s.history.length,1);
 e.advance();assert.equal(e.snapshot().phase,'forward');e.advance();s=e.snapshot();assert.equal(s.phase,'backward');assert.equal(s.graph.nodes,78);assert.deepEqual(s.grads,Object.fromEntries(M.KEYS.map(k=>[k,0])));assert.deepEqual(s.model,M.INITIAL);
 e.advance();s=e.snapshot();assert.equal(s.phase,'step');assert.deepEqual(s.model,M.INITIAL);const expected=M.manualGradient(M.INITIAL);for(const k of M.KEYS)near(s.grads[k],expected[k]);
 e.advance();s=e.snapshot();assert.equal(s.phase,'zero_grad');assert.equal(s.steps,1);for(const k of M.KEYS)near(s.model[k],M.INITIAL[k]-.15*expected[k]);near(s.model.c,.04297761912037912);assert.deepEqual(s.grads,expected);for(const k of M.KEYS)near(s.last.after[k],s.last.before[k]-.15*s.last.gradient[k]);near(s.history.at(-1).train,M.evaluate(s.model).loss);near(s.history.at(-1).validation,M.evaluate(s.model,M.VALIDATION).loss);
 e.advance();assert.equal(e.snapshot().fresh,null);assert.ok(Object.values(e.snapshot().grads).every(g=>g===0));assert.equal(e.snapshot().steps,1);
 // Snapshot edits never alter the live state.
 s.model.c=999;assert.notEqual(e.snapshot().model.c,999);
}
// Evaluation is orthogonal to numerical predictions. This UI policy blocks steps,
// preserves a partial training stage, and never inserts validation data into AD.
{
 const e=M.createExperiment();e.apply();e.advance();e.advance();const before=e.snapshot(),prediction=M.numericForward(before.model,.75);e.setMode('eval');assert.equal(M.numericForward(e.snapshot().model,.75),prediction);assert.throws(()=>e.advance(),/eval/);assert.equal(e.snapshot().phase,before.phase);e.setMode('train');e.advance();assert.equal(e.snapshot().phase,'step');
 const original=M.VALIDATION.map(r=>r.y);try{M.VALIDATION.forEach(r=>r.y=1.9);const q=M.createExperiment();q.apply();q.advance();q.advance();q.advance();assert.deepEqual(q.snapshot().grads,e.snapshot().grads);}finally{M.VALIDATION.forEach((r,i)=>r.y=original[i]);}
}
// Faults are executable differences, not labels pasted on a precomputed curve.
{
 const good=M.createExperiment(),bad=M.createExperiment();good.apply(M.INITIAL,{fault:'none'});bad.apply(M.INITIAL,{fault:'nozero'});cycle(good);cycle(bad);assert.deepEqual(good.snapshot().model,bad.snapshot().model);const old=bad.snapshot().grads;for(let i=0;i<3;i++){good.advance();bad.advance();}const b=bad.snapshot();for(const k of M.KEYS){near(b.grads[k],old[k]+b.fresh[k]);near(good.snapshot().grads[k],b.fresh[k]);}good.advance();bad.advance();assert.notDeepEqual(good.snapshot().model,bad.snapshot().model);
 bad.apply();assert.equal(bad.snapshot().steps,0);assert.ok(Object.values(bad.snapshot().grads).every(g=>g===0));cycle(bad);assert.deepEqual(bad.snapshot().model,good.snapshot().last.before);
 const aligned=M.createExperiment(),wrong=M.createExperiment();aligned.apply(M.INITIAL,{dataset:'tiny'});wrong.apply(M.INITIAL,{dataset:'tiny',fault:'misalign'});for(let i=0;i<100;i++){cycle(aligned);cycle(wrong);}assert.ok(aligned.snapshot().history.at(-1).train<1e-14);near(aligned.snapshot().history.at(-1).validation,.00018726597060497385,1e-12);const w=wrong.snapshot().history.at(-1);assert.ok(w.objective<1e-10);near(w.train,1.2799972190826765,1e-10);assert.ok(w.train>1);assert.ok(wrong.check().every(r=>r.error<1e-8));assert.deepEqual(M.trainRows(M.config({dataset:'tiny',fault:'misalign'})).map(r=>r.y),[.8,-.8]);
}
// Failure atomicity: rejected parameter update cannot partly write another weight.
{
 const e=M.createExperiment();e.apply({w1:1,b1:0,w2:-1,b2:0,v1:1000,v2:1000,c:1000},{rate:3});e.advance();e.advance();e.advance();const before=e.snapshot();assert.throws(()=>e.advance(),/有限数/);assert.deepEqual(e.snapshot(),before);e.apply();cycle(e);assert.equal(e.snapshot().steps,1);
 for(const v of ['',NaN,Infinity,1001,'not a number'])assert.throws(()=>M.model({...M.INITIAL,c:v}));assert.throws(()=>M.evaluate(M.INITIAL,[]));assert.ok(Object.values(M.finiteDifference({...M.INITIAL,w1:1000,c:1000})).every(Number.isFinite));assert.throws(()=>M.config({rate:0}));assert.throws(()=>M.config({fault:'unknown'}));e.invalidate();assert.equal(e.snapshot(),null);assert.throws(()=>e.advance(),/应用/);
}
// Runner cancellation, stale callbacks, exact target count and budget admission.
{
 const e=M.createExperiment(),c=clock(),errors=[];e.apply();const r=M.createRunner(e,()=>{},err=>errors.push(err),c.schedule,c.cancel);r.start(2);const oldID=c.tick();assert.equal(e.snapshot().phase,'forward');r.stop();const before=e.snapshot();c.callback(oldID)();assert.deepEqual(e.snapshot(),before);assert.equal(c.pending,0);r.start(2);c.drain();assert.equal(e.snapshot().steps,2);assert.equal(e.snapshot().phase,'zero_grad');assert.equal(r.isRunning(),false);assert.equal(errors.length,0);
 r.start(1);r.stop();e.invalidate();c.callback(oldID)();assert.equal(e.snapshot(),null);e.apply();r.start(1);r.stop();e.apply();c.callback(oldID)();assert.equal(e.snapshot().steps,0);
 for(const n of [0,101,1.5,'',Infinity])assert.throws(()=>r.start(n));assert.equal(c.pending,0);
 for(let i=0;i<599;i++)cycle(e);const s=e.snapshot();assert.throws(()=>r.start(2),/预算/);assert.deepEqual(e.snapshot(),s);assert.equal(c.pending,0);r.start(1);c.drain();assert.equal(e.snapshot().steps,600);assert.equal(e.snapshot().history.length,601);assert.throws(()=>e.advance(),/预算/);assert.throws(()=>r.start(1),/预算/);
 // Numerical failure also terminates scheduled execution without a partial step.
 e.apply({w1:1,b1:0,w2:-1,b2:0,v1:1000,v2:1000,c:1000},{rate:3});r.start(2);c.drain();assert.equal(e.snapshot().steps,0);assert.equal(e.snapshot().phase,'step');assert.equal(errors.length,1);assert.equal(r.isRunning(),false);
}
// Minimal DOM harness executes actual event handlers (no browser dependency).
{
 const html=fs.readFileSync(path.join(__dirname,'../training-loop.html'),'utf8'),js=fs.readFileSync(path.join(__dirname,'../assets/training-loop.js'),'utf8');
 class Element{constructor(tag=''){this.tagName=tag;this.children=[];this.handlers={};this.dataset={};this.value='';this.hidden=false;this.disabled=false;this.classList={toggle(){}};}append(...x){this.children.push(...x);}replaceChildren(...x){this.children=x;}setAttribute(k,v){this[k]=v;}addEventListener(k,fn){this.handlers[k]=fn;}fire(k){this.handlers[k]?.({target:this});}}
 const ids=Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Element()])),phases=['zero_grad','forward','backward','step'].map(v=>{const e=new Element();e.dataset.tlPhase=v;return e;}),c=clock();
 const document={getElementById:id=>ids[id]||null,createElement:tag=>new Element(tag),createElementNS:(_ns,tag)=>new Element(tag),querySelectorAll:()=>phases};const lifecycle={};const context={document,setTimeout:c.schedule,clearTimeout:c.cancel,addEventListener(type,handler){lifecycle[type]=handler;},console};vm.runInNewContext(js,context);
 assert.equal(ids.tlResults.hidden,false);assert.match(ids.tlStatus.textContent,/0\/600/);ids.tlNext.fire('click');assert.match(ids.tlStatus.textContent,/下一阶段 forward/);ids.tlRun.fire('click');assert.equal(c.pending,1);c.tick();assert.match(ids.tlStatus.textContent,/backward/);ids.tlPause.fire('click');assert.equal(c.pending,0);
 ids.tlRun.fire('click');ids.tlRate.value='.2';ids.tlRate.fire('input');assert.equal(c.pending,0);assert.equal(ids.tlResults.hidden,true);assert.equal(ids.tlNext.disabled,true);ids.tlApply.fire('click');assert.equal(ids.tlResults.hidden,false);assert.match(ids.tlStatus.textContent,/0\/600/);
 ids.tlCheck.fire('click');assert.equal(ids.tlCheckResult.children.length,1);for(let i=0;i<4;i++)ids.tlNext.fire('click');assert.equal(ids.tlCheckResult.children.length,0);ids.tlMode.value='eval';ids.tlMode.fire('change');assert.equal(ids.tlNext.disabled,true);ids.tlMode.value='train';ids.tlMode.fire('change');assert.equal(ids.tlNext.disabled,false);
 ids.tlRun.fire('click');ids.tlReset.fire('click');assert.equal(c.pending,0);assert.match(ids.tlStatus.textContent,/0\/600/);ids.tl_c.value='';ids.tl_c.fire('input');ids.tlApply.fire('click');assert.equal(ids.tlResults.hidden,true);assert.match(ids.tlError.textContent,/不能为空/);ids.tlTiny.fire('click');assert.equal(ids.tlDataset.value,'tiny');assert.equal(ids.tlResults.hidden,false);
 // bfcache lifecycle: stop pending work and synchronize controls before suspension;
 // restoration stays paused, retains the partial stage, and rejects old callbacks.
 ids.tlReset.fire('click');ids.tlNext.fire('click');assert.match(ids.tlStatus.textContent,/下一阶段 forward/);ids.tlRun.fire('click');const suspendedCallback=c.callback(c.latest);assert.equal(ids.tlRun.disabled,true);assert.equal(ids.tlPause.disabled,false);
 lifecycle.pagehide({persisted:true});assert.equal(c.pending,0);assert.equal(ids.tlRun.disabled,false);assert.equal(ids.tlPause.disabled,true);assert.match(ids.tlStatus.textContent,/下一阶段 forward · 已暂停/);const suspendedStatus=ids.tlStatus.textContent;suspendedCallback();assert.equal(ids.tlStatus.textContent,suspendedStatus);assert.equal(c.pending,0);
 lifecycle.pageshow({persisted:true});assert.equal(c.pending,0);assert.equal(ids.tlStatus.textContent,suspendedStatus);assert.equal(ids.tlRun.disabled,false);assert.equal(ids.tlPause.disabled,true);ids.tlRun.fire('click');suspendedCallback();assert.equal(c.pending,1);assert.match(ids.tlStatus.textContent,/下一阶段 forward · 连续运行/);c.tick();assert.match(ids.tlStatus.textContent,/下一阶段 backward/);assert.match(ids.tlStatus.textContent,/0\/600/);ids.tlPause.fire('click');assert.equal(c.pending,0);
 // Tick formatting belongs only to chart labels; detailed numerical readouts keep precision.
 const yTicks=()=>ids.tlChart.children[0].children.filter(e=>e.tagName==='text'&&String(e.x)==='2').map(e=>e.textContent);
 ids.tlReset.fire('click');assert.deepEqual(yTicks(),['0.078','0.059','0.039','0.02','0']);assert.equal(ids.tlChart.children[0].children.filter(e=>e.tagName==='circle').length,3);
 for(const k of M.KEYS)ids['tl_'+k].value='1000';ids.tlApply.fire('click');assert.deepEqual(yTicks(),['4.5e+6','3.4e+6','2.3e+6','1.1e+6','0']);assert.ok(yTicks().every(t=>t.length<=8));assert.match(ids.tlMetrics.textContent,/4500000\.140833/);const detailedHistory=ids.tlHistory.children[0].children[1].children[0].children[3].textContent;assert.equal(detailedHistory,'4500000.140833');
 const small={w1:1.1,b1:0,w2:0,b2:0,v1:1,v2:0,c:0};for(const k of M.KEYS)ids['tl_'+k].value=String(small[k]);ids.tlApply.fire('click');assert.deepEqual(yTicks(),['0.001','7.5e-4','5.0e-4','2.5e-4','0']);assert.ok(yTicks().every(t=>t.length<=8));
 assert.equal((html.match(/class="quiz (?:numeric|choice)-exercise"/g)||[]).length,10);
}
console.log('training-loop: AD, independent gradients, training phases, fault diagnosis, atomicity, budget, timers and UI handlers passed');
