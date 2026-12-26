const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const C=require('../assets/context-instructions.js'),Lesson=require('../assets/lesson.js');
const A=C.tasks[0],D=C.tasks[3],snapshot=JSON.stringify(C.tasks);
assert.deepEqual(C.tasks.map(C.answer),[15,16,10,13]);
assert.deepEqual(C.programs.map(p=>p.run(4,3)),[16,7,12,15,13]);
assert.deepEqual(C.consistent(C.examples('one')).map(p=>p.id),['unit-gift','per-box']);
assert.deepEqual(C.consistent(C.examples('two')).map(p=>p.id),['per-box']);
assert.equal(C.consistent(C.examples('conflict')).length,0);
assert.equal(C.solve(A).result,16);
assert.equal(C.solve(A,{mode:'few',examples:'one'}).result,16);
assert.equal(C.solve(A,{mode:'few',examples:'two'}).result,15);
assert.equal(C.solve(A,{mode:'few',examples:'conflict'}).result,null);
assert.equal(C.solve(A,{mode:'few',examples:'none'}).result,16);
assert.equal(C.solve(A,{mode:'few',examples:'two'}).exampleChecks,7);
assert.equal(C.solve(A,{mode:'split'}).result,15);
assert.equal(C.solve(A,{mode:'split',gift:'a'}).result,16);
assert.equal(C.solve(A,{mode:'split',product:'add',gift:'0'}).result,7);
assert.equal(C.solve(D,{mode:'split',gift:'1'}).result,13);
const exact=C.solve(A,{mode:'verified',budget:4}),weak=C.solve(A,{mode:'verified',budget:4,verifier:'parity'});
assert.equal(exact.result,15);assert.equal(exact.candidates,4);assert.equal(exact.checks,4);assert.equal(exact.correct,true);
assert.deepEqual(exact.events.filter(e=>e.type==='check').map(e=>e.passed),[false,false,false,true]);
assert.equal(weak.result,7);assert.equal(weak.accepted,true);assert.equal(weak.correct,false);assert.equal(weak.checks,2);
assert.equal(C.solve(A,{mode:'verified',budget:3}).result,null);
assert.equal(C.solve(D,{mode:'verified',budget:4}).result,null);
assert.equal(C.solve(D,{mode:'verified',budget:5}).result,13);
assert.equal(C.solve(D,{mode:'verified',budget:5}).checks,5);
for(const mode of ['zero','few','split','verified']){
 const score=C.tasks.map(t=>C.solve(t,{mode})).filter(r=>r.correct).length;
 assert.equal(score,mode==='zero'?0:3);
}
for(let a=0;a<8;a++)for(let b=0;b<8;b++)for(const rule of ['box','order']){
 const t={a,b,rule},sum=Array.from({length:b},()=>a).reduce((s,v)=>s+v,0)+(rule==='box'?b:1);
 assert.equal(C.answer(t),sum);
 const r=C.solve(t,{mode:'verified',budget:5});assert.equal(r.result,sum);assert.ok(r.checks<=5);assert.equal(r.weightsUpdated,0);
}
assert.equal(C.atLeastOne(.5,3),.875);assert.equal(C.atLeastOne(0,3),0);assert.equal(C.atLeastOne(1,3),1);assert.equal(C.atLeastOne(1,0),0);
assert.equal(C.atLeastOne(1e-18,2),2e-18);
const byTask=(C.atLeastOne(.8,2)+C.atLeastOne(.4,2))/2;
assert.ok(Math.abs(byTask-.80)<1e-12);
assert.ok(Math.abs(C.atLeastOne((.8+.4)/2,2)-.84)<1e-12);
assert.throws(()=>C.atLeastOne(NaN,1));assert.throws(()=>C.atLeastOne(.5,-1));assert.throws(()=>C.atLeastOne(1.1,1));assert.throws(()=>C.atLeastOne(.5,1.5));
for(const bad of [{...A,a:-1},{...A,b:Infinity},{...A,a:1.5},{...A,rule:'unknown'}])assert.throws(()=>C.answer(bad));
for(const bad of [{mode:'bad'},{mode:'verified',budget:0},{mode:'verified',budget:6},{mode:'verified',budget:NaN},{gift:'bad'},{verifier:'bad'}])assert.throws(()=>C.solve(A,bad));
assert.equal(C.verify(NaN,A),false);assert.equal(C.verify(7,A,'parity'),true);assert.equal(C.verify(7,A,'exact'),false);assert.throws(()=>C.serialize([{role:'bad',content:'x'}]));
const messages=C.solve(A,{mode:'few',examples:'two'}).messages;
assert.deepEqual(messages.map(m=>m.role),['system','user','assistant','user','assistant','user']);
assert.equal(messages[2].content,'6');assert.equal(messages[4].content,'8');
assert.ok(C.serialize(messages).endsWith('⟦assistant⟧'));assert.ok(!C.serialize(messages,false).includes('⟦user⟧'));
assert.ok(C.serialize([{role:'user',content:'a\nb "quoted"'}]).includes(JSON.stringify('a\nb "quoted"')));
assert.equal(JSON.stringify(C.tasks),snapshot);
for(const answer of [15,2,.875]){assert.equal(Lesson.checkNumber('',answer).correct,false);assert.equal(Lesson.checkNumber('abc',answer).correct,false);assert.equal(Lesson.checkNumber('Infinity',answer).correct,false);assert.equal(Lesson.checkNumber(String(answer),answer).correct,true);assert.equal(Lesson.checkNumber(String(answer+1),answer).correct,false);}
const html=fs.readFileSync(path.join(__dirname,'../context-instructions.html'),'utf8'),js=fs.readFileSync(path.join(__dirname,'../assets/context-instructions.js'),'utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
for(const m of html.matchAll(/\bfor="([^"]+)"/g))assert.ok(ids.includes(m[1]),'label '+m[1]);
for(const m of js.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),'JS ID '+m[1]);
assert.equal((html.match(/class="(?:numeric|choice)-exercise"/g)||[]).length,6);
console.log('context-instructions: rules, ambiguity/conflict, exact/weak verification, budget, role serialization, 128 arithmetic boundary cases, numeric feedback and static IDs passed');
console.log(JSON.stringify({zero:C.solve(A).result,fewTwo:C.solve(A,{mode:'few'}).result,verified:exact.result,attempts:exact.candidates,weakAccepted:weak.result,weakCorrect:weak.correct,defaultScores:['zero','few','split','verified'].map(mode=>C.tasks.filter(t=>C.solve(t,{mode}).correct).length)},null,2));

{
 const {countVotes,patch,clean}=require('../assets/context-interventions.js');
 assert.equal(countVotes(0,12).winner,null);
 assert.deepEqual([...countVotes(6,12).counts],[[16,2],[15,3],[12,1]]);
 assert.equal(countVotes(6,12).winner,15);
 assert.equal(countVotes(6,16).tie,true);
 assert.equal(countVotes(6,16).winner,16);
 assert.deepEqual(clean,{h:[1,-1,-1],logits:[3,-3],diff:6});
 assert.deepEqual(patch(null),{h:[-1,1,1],logits:[-3,3],diff:-6});
 for(const [site,diff] of [[0,2],[1,-6],[2,-2]]){
  const experiment=patch(site);
  assert.equal(experiment.diff,diff);
  assert.deepEqual(experiment.h,patch(null).h.map((x,i)=>i===site?clean.h[i]:x));
 }
 assert.throws(()=>patch(3),RangeError);
 const rows=require('../assets/inference-foundations-evidence.js').icl.rows;
 const few=rows.filter(r=>r.few_shot),zero=rows.filter(r=>!r.few_shot);
 assert.equal(zero.filter(r=>r.first_correct).length,0);
 assert.equal(zero.filter(r=>r.trials[0].format_pass).length,0);
 assert.deepEqual(zero.map(r=>r.trials[0].text),['Item K0 is red.','Item K1 is blue.','Item K2 is green.','Item K3 is yellow.']);
 assert.equal(few.flatMap(r=>r.trials).filter(t=>t.format_pass).length,12);
 assert.equal(few.flatMap(r=>r.trials).filter(t=>t.correct).length,3);
 for(const key of ['first_correct','majority_correct','format_selected_correct'])assert.equal(few.filter(r=>r[key]).length,1);
 assert.equal(few.find(r=>r.answer==='BLUE').majority_text,'YELLOW');
}
