'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const A=require('../assets/agent-verification.js'),L=require('../assets/lesson.js');
const copy=x=>JSON.parse(JSON.stringify(x)),near=(a,b,t=1e-12)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
let passed=0;function test(name,fn){fn();passed++;console.log('PASS '+name);}
const strategy=(r,id)=>r.strategies.find(s=>s.id===id);
test('independent hand totals and five task fields define the same six-task denominator',()=>{
  const expected=[3200*2+800,3200+800,4500*3,4500*2+800,4500+800,3200*2+800];
  const x=A.suite();assert.equal(x.total,6);assert.equal(x.before,2);assert.deepEqual(x.rows.map(r=>r.before.expected.totalFen),expected);
  assert.deepEqual(x.rows.map(r=>r.initial.totalFen),[7400,4000,14300,9800,5000,5800]);
  assert.deepEqual(x.rows.map(r=>r.before.correct),[false,true,false,true,false,false]);
  for(const r of x.rows){const answer=copy(r.before.expected);assert.equal(A.audit(r.task,answer).correct,true);for(const key of ['bookId','quantity','unitFen','feeFen','totalFen']){const wrong={...answer,[key]:key==='bookId'?'C':answer[key]+1};assert.equal(A.audit(r.task,wrong).correct,false,key);}}
});
test('current-policy feedback repairs four errors without damaging correct answers',()=>{
  const x=A.suite(),t=x.totals.find(r=>r.id==='external');assert.deepEqual([t.correct,t.passed,t.repaired,t.broken,t.falseAccepted,t.falseRejected],[6,6,4,0,0,0]);
  assert.equal(t.generationStages,12);assert.equal(t.feedbackCalls,12);
  x.rows.forEach(r=>{const s=strategy(r,'external');assert.equal(s.correct,true);assert.equal(s.checkerPass,true);assert.equal(s.feedbackCalls,2);});
});
test('self modification repairs arithmetic and breaks a previously correct quote',()=>{
  const v1=A.compare({caseId:'V1'}),v2=A.compare({caseId:'V2'});assert.equal(strategy(v1,'self').candidate.totalFen,7200);assert.equal(strategy(v1,'self').repaired,true);
  assert.equal(v2.initial.totalFen,4000);assert.equal(strategy(v2,'self').candidate.totalFen,3200);assert.equal(strategy(v2,'self').broken,true);
  const t=A.suite().totals.find(r=>r.id==='self');assert.deepEqual([t.before,t.correct,t.repaired,t.broken],[2,2,1,1]);near(t.accuracy,1/3);assert.equal(t.feedbackCalls,0);
});
test('weak checkers accept arithmetic-consistent wrong facts and wrong task identity',()=>{
  const schema=A.suite({checker:'schema'}),arithmetic=A.suite({checker:'arithmetic'});
  assert.deepEqual(schema.totals.map(t=>[t.correct,t.passed,t.falseAccepted]),[[2,6,4],[2,6,4],[2,6,4]]);
  const ext=arithmetic.totals.find(t=>t.id==='external');assert.deepEqual([ext.correct,ext.passed,ext.repaired,ext.broken,ext.falseAccepted],[3,6,1,0,3]);
  for(const id of ['V3','V5','V6']){const r=A.compare({checker:'arithmetic',caseId:id});assert.equal(r.feedback.pass,true);assert.equal(strategy(r,'external').correct,false);}
});
test('stale full checker can pass all revised outputs while breaking correct tasks',()=>{
  const x=A.suite({source:'stale'}),ext=x.totals.find(t=>t.id==='external');assert.deepEqual([ext.correct,ext.passed,ext.repaired,ext.broken,ext.falseAccepted],[1,6,1,2,5]);near(ext.accuracy,1/6);near(ext.passRate,1);
  assert.deepEqual(x.rows.map(r=>strategy(r,'external').candidate.totalFen),[6900,3700,13500,9500,5000,6900]);
  assert.equal(x.totals[0].falseRejected,2);assert.equal(strategy(x.rows[1],'external').broken,true);assert.equal(strategy(x.rows[3],'external').broken,true);
});
test('feedback exposes source operands but never final-answer labels; reviser uses supplied data only',()=>{
  const r=A.compare(),feedback=copy(r.feedback);assert.equal(Object.hasOwn(feedback,'expected'),false);assert.equal(Object.hasOwn(feedback,'correct'),false);assert.equal(Object.hasOwn(feedback.materials,'totalFen'),false);
  const original=JSON.stringify(feedback);feedback.materials.book.unitFen=1000;feedback.materials.shipping.feeFen=300;
  const changed=A.reviseWithFeedback(r.task,r.initial,feedback);assert.equal(changed.unitFen,1000);assert.equal(changed.feeFen,300);assert.equal(changed.totalFen,2300);assert.equal(A.audit(r.task,changed).correct,false);
  const missing={taskId:r.task.id,checker:'full',pass:false,materials:null,operands:null};assert.equal(A.reviseWithFeedback(r.task,r.initial,missing).totalFen,7400);
  assert.equal(JSON.stringify(r.feedback),original);assert.throws(()=>A.reviseWithFeedback(r.task,r.initial,{...feedback,taskId:'OTHER'}),/绑定/);
  // A passed weak checker does not secretly invoke the current-policy oracle.
  const weak=A.compare({caseId:'V5',checker:'schema'});assert.equal(strategy(weak,'external').candidate.totalFen,5000);
});
test('confidence and verbosity never alter task, checker, repair or destruction metrics',()=>{
  const low=A.suite({confidence:0,long:false}),high=A.suite({confidence:100,long:true});assert.deepEqual(low.totals,high.totals);
  low.rows.forEach((r,i)=>{for(const id of ['self','external']){const a=strategy(r,id),b=strategy(high.rows[i],id);assert.equal(a.candidate.confidence,0);assert.equal(b.candidate.confidence,100);assert.ok(b.candidate.explanation.length>a.candidate.explanation.length);assert.equal(a.candidate.totalFen,b.candidate.totalFen);}});
});
test('money and integer bounds reject empty, nonfinite, fractional and coercible invalid inputs',()=>{
  for(const [input,want] of [['0',0],['0.01',1],['72.10',7210],['100000',10000000],[' 40.00 ',4000]])assert.equal(A.money(input),want);
  for(const raw of ['', ' ', 'NaN','Infinity','-1','0x10','1e2','1.001','100000.01',null,0])assert.throws(()=>A.money(raw));
  for(const confidence of ['',false,null,NaN,Infinity,-1,101,1.5,'1e2'])assert.throws(()=>A.options({confidence}));
  assert.throws(()=>A.options({source:'future'}));assert.throws(()=>A.options({checker:'other'}));assert.throws(()=>A.options({caseId:'V99'}));assert.throws(()=>A.options({long:1}));assert.throws(()=>A.options({totalOverride:-1}));
  const r=A.compare();for(const value of [null,Infinity,'100',-1])assert.equal(A.schema({...r.initial,totalFen:value}),false);
});
test('threshold inclusivity and per-order fee are computed from supplied materials',()=>{
  const task={id:'T',bookId:'C',quantity:4},materials=A.lookup(task,'current');assert.equal(A.totalFromMaterials(task,materials).totalFen,10000);assert.equal(A.totalFromMaterials(task,materials).feeFen,0);
  const before={...task,quantity:3};assert.equal(A.totalFromMaterials(before,materials).totalFen,8300);
  assert.throws(()=>A.totalFromMaterials(task,{...materials,book:{bookId:'A',unitFen:3200}}),/匹配/);
  assert.throws(()=>A.totalFromMaterials(task,{...materials,shipping:{feeFen:800,freeAtFen:0}}));
});
test('single-case edits cannot mutate fixed-suite candidates or other branches',()=>{
  const before=JSON.stringify({data:A.SNAPSHOT,cases:A.CASES}),r=A.compare({caseId:'V1',totalOverride:7200});assert.equal(r.before.correct,true);assert.equal(r.initial.totalFen,7200);
  const suite=A.suite({totalOverride:7200});assert.equal(suite.rows[0].initial.totalFen,7400);assert.equal(suite.before,2);
  r.strategies[0].candidate.totalFen=0;assert.equal(r.initial.totalFen,7200);assert.equal(strategy(r,'self').candidate.totalFen,7200);
  assert.equal(JSON.stringify({data:A.SNAPSHOT,cases:A.CASES}),before);assert.deepEqual(A.suite(),A.suite());
});
const html=fs.readFileSync(path.join(__dirname,'../agent-verification.html'),'utf8'),source=fs.readFileSync(path.join(__dirname,'../assets/agent-verification.js'),'utf8');
test('eight exercises have independent answers and local nonmodule assets',()=>{
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
  const answers=[...html.matchAll(/<form class="numeric-exercise quiz"[^>]*data-answer="([^"]+)"/g)].map(m=>Number(m[1])),expected=[32*2+8,45*3,(2+1-1)/6,(6-1)/6];assert.deepEqual(answers,expected);
  answers.forEach(v=>{assert.equal(L.checkNumber(String(v),v).correct,true);for(const invalid of ['', 'NaN','Infinity',String(v+1)])assert.equal(L.checkNumber(invalid,v).correct,false);});
  for(const [id,twoDec,wrongTwoDec] of [['av-rate-exercise','0.33','0.34'],['av-false-accept-exercise','0.83','0.84']]){
    const tag=html.match(new RegExp('<form[^>]*id="'+id+'"[^>]*>'))[0];
    const ans=Number(tag.match(/data-answer="([^"]+)"/)[1]),tol=Number((tag.match(/data-tolerance="([^"]+)"/)||[])[1]||0.001);
    assert.equal(L.checkNumber(twoDec,ans,tol,0).correct,true,id+' should accept '+twoDec);
    assert.equal(L.checkNumber(wrongTwoDec,ans,tol,0).correct,false,id+' should reject '+wrongTwoDec);
  }
  assert.equal((html.match(/class="choice-exercise quiz"/g)||[]).length,4);
  for(const match of html.matchAll(/(?:src|href)="(assets\/[^"]+)"/g))assert.ok(fs.existsSync(path.join(__dirname,'..',match[1].split(/[?#]/)[0])));
  assert.ok(!/<script[^>]+type="module"/.test(html));assert.ok(!/\bfetch\s*\(/.test(source));
});
// Event-contract harness only: no layout, focus, native validation or browser timing.
function ui(){const elements=new Map();for(const m of html.matchAll(/<([a-z]+)\b[^>]*\bid="([^"]+)"[^>]*>/g)){const [tag,name,id]=m,listeners={};let value=(tag.match(/\bvalue="([^"]*)"/)||[])[1]||'';if(name==='select'){const entire=html.match(new RegExp('<select[^>]*id="'+id+'"[^>]*>([\\s\\S]*?)</select>'))[1];value=(entire.match(/<option value="([^"]*)"/)||[])[1]||'';}elements.set(id,{children:[],replaceChildren(...items){this.children=items;},append(item){this.children.push(item);},value,checked:/\schecked(?:\s|>)/.test(tag),hidden:/\shidden(?:\s|>)/.test(tag),disabled:false,textContent:'',innerHTML:'',addEventListener(t,f){(listeners[t]??=[]).push(f);},fire(t){if(t==='click'&&this.disabled)return;for(const f of listeners[t]||[])f({target:this});}});}const context={document:{
  getElementById:id=>elements.get(id),
  createElement:()=>({
    children:[],append(item){this.children.push(item);},
    addEventListener(type,callback){this[type]=callback;}
  })
 }};vm.createContext(context);vm.runInContext(source,context);return {get:id=>elements.get(id),context};}
test('UI reveals stages, validates changed inputs, resets and isolates suite denominator',()=>{
  const u=ui();assert.equal(u.get('avTotal').value,'74.00');assert.equal(u.get('avAuditPanel').hidden,true);
  for(let i=0;i<4;i++)u.get('avNext').fire('click');assert.equal(u.get('avAuditPanel').hidden,false);assert.equal(u.get('avNext').disabled,true);assert.match(u.get('avReference').textContent,/7200/);
  u.get('avTotal').value='';u.get('avTotal').fire('input');assert.equal(u.get('avAuditPanel').hidden,true);u.get('avRun').fire('click');assert.match(u.get('avError').textContent,/金额/);assert.equal(u.get('avAuditPanel').hidden,true);
  u.get('avTotal').value='72.00';u.get('avTotal').fire('input');u.get('avRun').fire('click');assert.match(u.get('avReference').textContent,/改前任务正确/);
  u.get('avCompare').fire('click');assert.match(u.get('avSuiteRows').innerHTML,/2\/6 → 6\/6/);assert.match(u.get('avSuiteLabel').textContent,/金额编辑不进入/);
  u.get('avCase').value='V2';u.get('avCase').fire('change');assert.equal(u.get('avSuitePanel').hidden,true);assert.equal(u.get('avTotal').value,'40.00');u.get('avRun').fire('click');assert.match(u.get('avAuditRows').innerHTML,/破坏/);
  u.get('avChecker').value='schema';u.get('avChecker').fire('change');assert.equal(u.get('avSource').disabled,true);u.get('avReset').fire('click');assert.equal(u.get('avSource').disabled,false);assert.equal(u.get('avCase').value,'V1');
});
console.log(JSON.stringify({test:'agent-verification',passed,exercises:8,current:A.suite().totals.map(t=>({id:t.id,correct:t.correct,passed:t.passed,repaired:t.repaired,broken:t.broken})),stale:A.suite({source:'stale'}).totals[2]}));

test('the revision matrix opens actual cases and the secondary checker has its own totals',()=>{
 const u=ui();
 const repaired=u.get('afRevisionMatrix').children[0].children[2].children[0];
 assert.equal(repaired.textContent,'1');
 repaired.click();
 assert.match(u.get('avExamples').children[0].textContent,/V1/);
 u.get('avSource').value='stale';
 u.get('avSource').fire('change');
 assert.match(u.get('avCurrentBatch').textContent,/误接受 5\/6/);
});
