'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const A=require('../assets/agent-workflows.js');
let checks=0;
function test(name,fn){fn();checks++;console.log('✓ '+name);}
test('integer cents have independent decimal references and reject invalid values',()=>{
  assert.equal(A.cents('32.10'),3210);assert.equal(A.cents('0.01'),1);assert.equal(A.cents('10000'),1000000);
  for(const x of ['', 'NaN','Infinity','-1','1e3','1.001','10000.01'])assert.throws(()=>A.cents(x));
  for(const p of [{quantity:''},{quantity:1.5},{maxCalls:0},{maxCalls:9},{mode:'other'},{scenario:'toString'},{topic:'none'}])assert.throws(()=>A.create(p));
});
test('default sequence separates proposal, execution, observation and checking',()=>{
  const init=A.create(),before=JSON.stringify(init);let s=A.step(init);assert.equal(s.calls,0);assert.equal(s.phase,'act');assert.equal(s.decisions,1);
  s=A.step(s);assert.equal(s.calls,1);assert.equal(s.observations.length,0);assert.equal(s.pending.callId,'call-1');
  s=A.step(s);assert.equal(s.observations.length,1);assert.equal(s.phase,'verify');s=A.step(s);assert.equal(s.phase,'decide');
  assert.equal(JSON.stringify(init),before);
});
test('normal task independently checks quantity shipping and exact goal',()=>{
  for(const mode of ['fixed','adaptive']){const s=A.run({mode});assert.equal(s.outcome,'success');assert.deepEqual(s.result,{id:'bk-01',quantity:1,totalCents:32*100+8*100});assert.equal(s.calls,2);assert.equal(s.decisions,3);assert.equal(s.steps,10);assert.equal(s.check.gates.length,6);assert(s.check.gates.every(x=>x.pass));}
  const two=A.run({quantity:2,budget:72});assert.equal(two.result.totalCents,32*100*2+8*100);
});
test('controller only sees returned data and does not know stock before quoting',()=>{
  const normal=A.create(),stock=A.create({scenario:'stock'});
  const searchAction={kind:'tool',tool:'search',args:{topic:'math'}};
  const n=A.execute(normal.world,searchAction,[],'normal'),o=A.execute(stock.world,searchAction,[],'stock');assert.deepEqual(n,o);assert(!('stock' in n.items[0]));assert(!('priceCents' in n.items[0]));
  const observations=[{tool:'search',args:{topic:'math'},result:n}];
  assert.deepEqual(A.decide({task:normal.task,mode:'adaptive',scenario:'normal',observations}),A.decide({task:stock.task,mode:'adaptive',scenario:'stock',observations}));
});
test('stock failure creates an observed branch with same budget and an extra quote',()=>{
  const c=A.compare({scenario:'stock'});assert.equal(c.fixed.outcome,'first_rejected');assert.equal(c.fixed.calls,2);assert.equal(c.adaptive.outcome,'success');assert.equal(c.adaptive.calls,3);
  assert.equal(c.adaptive.result.id,'bk-02');assert.equal(c.adaptive.result.totalCents,(24+8)*100);assert.deepEqual(c.fixed.task,c.adaptive.task);assert.deepEqual(c.fixed.world,c.adaptive.world);
});
test('transient read-only quote retries at most once with recorded error',()=>{
  const c=A.compare({scenario:'timeout'});assert.equal(c.fixed.outcome,'tool_error');assert.equal(c.adaptive.outcome,'success');assert.equal(c.adaptive.calls,3);
  assert.equal(c.adaptive.observations[1].result.error,'timeout');assert.equal(c.adaptive.observations[2].result.ok,true);
  const view={task:c.adaptive.task,mode:'adaptive',scenario:'timeout',observations:[c.adaptive.observations[0],c.adaptive.observations[1],c.adaptive.observations[1]]};
  assert.equal(A.decide(view).args.id,'bk-02');
});
test('budget prevents new execution but permits finishing with existing evidence',()=>{
  const short=A.run({maxCalls:1});assert.equal(short.outcome,'budget');assert.equal(short.calls,1);assert.equal(short.result,null);
  const exact=A.run({maxCalls:2});assert.equal(exact.outcome,'success');assert.equal(exact.calls,2);
  for(const scenario of Object.keys(A.SCENARIOS))for(let maxCalls=1;maxCalls<=8;maxCalls++){const x=A.run({scenario,maxCalls});assert(x.calls<=maxCalls);assert(x.done);assert(x.steps<=40);}
});
test('no feasible and no candidate states preserve the original goal',()=>{
  const s=A.run({scenario:'impossible'});assert.equal(s.outcome,'no_feasible');assert.equal(s.task.budgetCents,2500);assert.equal(s.calls,4);assert.equal(s.result,null);
  const none=A.run({topic:'art'});assert.equal(none.outcome,'no_candidates');assert.equal(none.calls,1);
  const budget=A.run({scenario:'impossible',maxCalls:3});assert.equal(budget.outcome,'budget');
  const recovered=A.run({scenario:'timeout',budget:25,maxCalls:8});assert.equal(recovered.outcome,'no_feasible');assert.equal(recovered.calls,5);
  const comparison=A.compare({scenario:'impossible'});assert.equal(comparison.adaptive.outcome,s.outcome);assert.deepEqual(comparison.adaptive.task,s.task);
});
test('repeated information stops despite changing call IDs',()=>{
  const s=A.run({scenario:'repeat',maxCalls:8});assert.equal(s.outcome,'no_progress');assert.equal(s.calls,3);assert.equal(s.stagnant,2);assert.equal(new Set(s.observations.map(o=>o.callId)).size,3);
});
test('independent verifier rejects stale mismatched or fabricated completion evidence',()=>{
  const s=A.run();assert(A.verify(s.task,s.result,s.world,s.observations).ok);
  for(const result of [null,{...s.result,totalCents:3200},{...s.result,quantity:2},{...s.result,id:'bk-03'},{...s.result,totalCents:Infinity}])assert(!A.verify(s.task,result,s.world,s.observations).ok);
  assert(!A.verify(s.task,s.result,s.world,[]).ok);const stale=JSON.parse(JSON.stringify(s.observations));stale[1].result.version='old';assert(!A.verify(s.task,s.result,s.world,stale).ok);
  const world=JSON.parse(JSON.stringify(s.world));world.books[0].stock=0;assert(!A.verify(s.task,s.result,world,s.observations).ok);
  for(const mismatch of [{id:'bk-02',quantity:1},{id:'bk-01',quantity:2}]){const obs=JSON.parse(JSON.stringify(s.observations));obs[1].args=mismatch;assert(!A.verify(s.task,s.result,s.world,obs).ok);}
});
test('suite reports the actual fixed rule outcomes, not model performance',()=>{
  const rows=A.suite();assert.equal(rows.filter(r=>r.fixed.outcome==='success').length,1);assert.equal(rows.filter(r=>r.adaptive.outcome==='success').length,3);
  assert.deepEqual(rows.map(r=>r.fixed.calls),[2,2,2]);assert.deepEqual(rows.map(r=>r.adaptive.calls),[2,3,3]);assert.equal(rows.reduce((n,r)=>n+r.adaptive.calls,0),8);
});
test('terminal steps are immutable and a reset creates fresh state',()=>{
  const s=A.run(),copy=JSON.stringify(s);assert.deepEqual(A.step(s),s);assert.equal(JSON.stringify(s),copy);const fresh=A.create();assert.equal(fresh.calls,0);assert.equal(fresh.observations.length,0);assert.equal(fresh.done,false);
  const a=A.create(),b=A.create();a.world.books[0].stock=999;assert.equal(b.world.books[0].stock,3);
});
test('stock scenario targets the top-ranked book of the selected topic',()=>{
  const dataStock=A.create({topic:'data',scenario:'stock'});
  assert.equal(dataStock.world.books.find(b=>b.id==='bk-03').stock,0);
  assert.equal(dataStock.world.books.find(b=>b.id==='bk-01').stock,3);
  const cmp=A.compare({topic:'data',scenario:'stock'});
  assert.equal(cmp.fixed.outcome,'first_rejected');
  assert.equal(cmp.adaptive.outcome,'no_feasible');
  const artStock=A.create({topic:'art',scenario:'stock'});
  assert.equal(artStock.world.books.find(b=>b.id==='bk-01').stock,3);
});
test('page has required controls, unique IDs, worked examples and eight exercises',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../agent-workflows.html'),'utf8'),ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
  for(const id of ['awConfig','awMode','awScenario','awBudget','awLimit','awStep','awRun','awReset','awCompare','awState','awTrace','awSuite','awOutcome'])assert(ids.includes(id));
  const forms=[...html.matchAll(/<form\b[^>]*class="(?:numeric|choice)-exercise"[^>]*>[\s\S]*?<\/form>/g)];assert.equal(forms.length,8);for(const [form] of forms)assert(form.includes('aria-live="polite"'));
  assert(html.includes('没有调用 LLM'));assert(html.includes('32 × 1 + 8 = 40'));assert(html.includes('8/3'));assert(!html.includes('八章'));
});
test('UI preserves existing trace details across steps, pauses on visibilitychange/suite, and respects reduced motion',()=>{
  const vm=require('node:vm'),src=fs.readFileSync(path.join(__dirname,'../assets/agent-workflows.js'),'utf8');
  class E{constructor(tag='div'){this.tagName=tag;this.value='';this.disabled=false;this.textContent='';this.innerHTML='';this.children=[];this.events={};this.dataset={};this.attrs={};this.scrollTop=0;this.scrollHeight=240;this.classList={classes:new Set(),add(c){this.classes.add(c);},remove(c){this.classes.delete(c);},toggle(c,on){if(on)this.classes.add(c);else this.classes.delete(c);}};}get lastElementChild(){return this.children[this.children.length-1]||null;}append(...xs){this.children.push(...xs);}replaceChildren(...xs){this.children=xs;}setAttribute(k,v){this.attrs[k]=String(v);}removeAttribute(k){delete this.attrs[k];}addEventListener(t,f){(this.events[t]??=[]).push(f);}fire(t,ev={}){if(t==='click'&&this.disabled)return;for(const f of this.events[t]||[])f(ev);}reset(){}}
  function boot(reduced){
    const ids=['awLab','awConfig','awMode','awScenario','awTopic','awBudget','awQuantity','awLimit','awError','awTask','awPhase','awCalls','awDecisions','awStepCount','awDecision','awState','awCatalog','awTrace','awOutcome','awGates','awStep','awRun','awReset','awCompare','awComparison','awSuite','awSuiteResult'];
    const els=Object.fromEntries(ids.map(id=>[id,new E()]));
    els.awMode.value='adaptive';els.awScenario.value='normal';els.awTopic.value='math';els.awBudget.value='40';els.awQuantity.value='1';els.awLimit.value='4';
    const docEvents={},winEvents={};let intervalId=0,cleared=0;const active=new Set();
    const doc={hidden:false,getElementById:id=>els[id]||null,querySelector:()=>new E(),querySelectorAll:()=>[],createElement:tag=>new E(tag),addEventListener:(t,f)=>{(docEvents[t]??=[]).push(f);}};
    const win={matchMedia:()=>({matches:reduced}),addEventListener:(t,f)=>{(winEvents[t]??=[]).push(f);}};
    const ctx={document:doc,window:win,setInterval:()=>{intervalId++;active.add(intervalId);return intervalId;},clearInterval:id=>{if(active.delete(id))cleared++;}};
    vm.runInNewContext(src,ctx);
    return {els,doc,docEvents,winEvents,active,get cleared(){return cleared;}};
  }
  const b=boot(false);
  b.els.awStep.fire('click');
  const firstLi=b.els.awTrace.children[0];firstLi.marker='kept';
  b.els.awStep.fire('click');
  assert.equal(b.els.awTrace.children[0],firstLi);assert.equal(b.els.awTrace.children.length,2);assert.equal(b.els.awTrace.scrollTop,240);
  b.els.awRun.fire('click');assert.equal(b.active.size,1);
  b.doc.hidden=true;b.docEvents.visibilitychange.forEach(f=>f());assert.equal(b.active.size,0);
  b.els.awRun.fire('click');assert.equal(b.active.size,1);
  b.els.awSuite.fire('click');assert.equal(b.active.size,0);
  const r=boot(true);
  r.els.awRun.fire('click');assert.equal(r.active.size,0);assert.match(r.els.awOutcome.textContent,/报价通过/);
});
console.log(`agent-workflows: ${checks} checks passed`);
