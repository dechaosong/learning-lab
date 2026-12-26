'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const P=require('../assets/preference-learning.js');
const Lesson=require('../assets/lesson.js');
const near=(a,b,t=1e-10)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
const data=P.initial();
assert.equal(data.train[0].id,'t-add');
assert.equal(P.verify('因为 2+3=999。答案：5。',data.train[0].expected).pass,true);
assert.ok(data.holdout.some(r=>r.expected===11));
assert.ok(!data.train.some(r=>r.expected===11));
// Independent analytic reference values.
near(P.sigmoid(Math.log(3)),.75);near(P.softplus(-Math.log(3)),Math.log(4/3));
near(P.softplus(0),Math.log(2));
for(const x of [-1000,-100,-1,0,1,100,1000]){assert.ok(Number.isFinite(P.softplus(x)));assert.ok(P.sigmoid(x)>=0&&P.sigmoid(x)<=1);near(P.sigmoid(x)+P.sigmoid(-x),1);}
near(P.softplus(1000),1000);near(P.softplus(-1000),0);
assert.throws(()=>P.sigmoid(Infinity));assert.throws(()=>P.softplus(NaN));
for(const [c,r] of [[0,0],[2,1],[-3,2]]){const before=P.pairFromScores(c,r),after=P.pairFromScores(c+50,r+50);near(before.loss,after.loss);near(before.probability,after.probability);}
assert.notEqual(P.pairFromScores(1,0).probability,P.pairFromScores(2,0).probability);
assert.deepEqual(P.features(' 因为🙂 '),[1,3/80]);assert.deepEqual(P.features('甲'.repeat(500)),[0,2]);
for(const text of ['', ' \n ',null])assert.throws(()=>P.features(text));
for(const weights of [[0],[],[NaN,0]])assert.throws(()=>P.pair(weights,data.train[0]));
assert.throws(()=>P.batch([0,0],[]));assert.throws(()=>P.batch([0,0],data.train.map(r=>({...r,label:'skip'}))));
assert.throws(()=>P.update([0,0],data.train,0));assert.throws(()=>P.update([0,0],data.train,2));
// Finite differences of full-batch loss, both signs and nonzero weights.
for(const w of [[0,0],[.7,-.3],[-2,1]])for(let i=0;i<2;i++){
 const eps=1e-6,plus=[...w],minus=[...w];plus[i]+=eps;minus[i]-=eps;
 near(P.batch(w,data.train).gradient[i],(P.batch(plus,data.train).loss-P.batch(minus,data.train).loss)/(2*eps),1e-8);
}
const first=P.update([0,0],data.train,.5);
near(first.before.loss,Math.log(2));near(first.before.gradient[0],-.5);near(first.before.gradient[1],-.121875);
assert.deepEqual(first.weights,[.25,.0609375]);near(first.after.loss,.5694637820778885);
const a=P.pair([.7,.2],data.train[0]),flipped=P.pair([.7,.2],{...data.train[0],label:'b'});
near(a.probability+flipped.probability,1);near(a.delta,-flipped.delta);
const a0=P.pair([0,0],data.train[0]),f0=P.pair([0,0],{...data.train[0],label:'b'});a0.gradient.forEach((v,i)=>near(v,-f0.gradient[i]));
const swapped=P.pair([.7,.2],{...data.train[0],a:data.train[0].b,b:data.train[0].a,label:'b'});near(a.loss,swapped.loss);a.gradient.forEach((v,i)=>near(v,swapped.gradient[i]));
assert.equal(P.assertSplit(data.train,data.holdout),true);assert.equal(P.assertSplit([...data.train,data.bias],data.holdout),true);
assert.throws(()=>P.assertSplit(data.train,[{...data.holdout[0],group:data.train[0].group}]));
assert.throws(()=>P.assertSplit(data.train,[{...data.holdout[0],id:data.train[0].id}]));
// Held-out labels/answers are absent from the update's arguments and cannot affect weights.
const altered=P.initial();altered.holdout[0].label='b';altered.holdout[0].expected=-99;
assert.deepEqual(P.update([0,0],data.train,.5).weights,P.update([0,0],altered.train,.5).weights);
assert.notEqual(P.initial().train[0],data.train[0]);
assert.equal(P.verify('答案：11。',11).pass,true);assert.equal(P.verify('答案：12。',11).pass,false);
assert.equal(P.verify('答案：11 另有解释',11).pass,false);assert.equal(P.verify('',0).pass,false);
assert.equal(P.verify('答案：Infinity',0).pass,false);
assert.equal(P.verify('因为 19−8=999。答案：11。',11).pass,true); // Deliberately scoped final-answer check.
const equal=P.evaluate([0,0],data.train);assert.equal(equal.wins,0);assert.equal(equal.ties,2);assert.equal(equal.passed,0);assert.equal(equal.abstained,2);
let w=[0,0];for(let i=0;i<20;i++)w=P.update(w,data.train,.5).weights;
near(w[0],2.1517447303693844);near(w[1],.5240718332278425);
const train=P.evaluate(w,data.train),hold=P.evaluate(w,data.holdout);
assert.equal(train.wins,2);assert.equal(train.passed,2);assert.equal(hold.wins,1);assert.equal(hold.passed,1);assert.equal(hold.details[0].selected,'b');assert.equal(hold.details[0].pass,false);
const biasRows=[...data.train,data.bias];let bw=[0,0];for(let i=0;i<20;i++)bw=P.update(bw,biasRows,.5).weights;
const biased=P.evaluate(bw,biasRows);assert.equal(biased.wins,3);assert.equal(biased.passed,2);assert.ok(biased.loss<Math.log(2));assert.equal(biased.details[2].selected,'a');assert.equal(biased.details[2].pass,false);
// Truth labels never enter reward features; changing expected cannot alter the gradient.
assert.deepEqual(P.batch(w,data.train).gradient,P.batch(w,data.train.map(r=>({...r,expected:-123}))).gradient);
// Verify the actual markup's exercise contracts and IDs, including empty input rejection.
const html=fs.readFileSync(path.join(__dirname,'../preference-learning.html'),'utf8');
const exercises=[...html.matchAll(/<form class="(numeric|choice)-exercise" id="([^"]+)" data-answer="([^"]+)"[\s\S]*?<\/form>/g)];assert.equal(exercises.length,7);
const expected={'pl-q-prob':.75,'pl-q-loss':Math.log(4/3),'pl-q-update':.05};
for(const [whole,type,id,answer] of exercises){if(type==='numeric'){near(Number(answer),expected[id],1e-8);assert.equal(Lesson.checkNumber('',Number(answer)).correct,false);assert.equal(Lesson.checkNumber('NaN',Number(answer)).correct,false);assert.equal(Lesson.checkNumber('99',Number(answer)).correct,false);assert.equal(Lesson.checkNumber(String(expected[id]),Number(answer)).correct,true);}else assert.ok(whole.includes(`value="${answer}"`));}
const choices={'pl-q-shift':'same','pl-q-pair':'align','pl-q-tie':'preserve','pl-q-quality':'separate'};for(const [,type,id,answer] of exercises)if(type==='choice')assert.equal(answer,choices[id]);
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);assert.equal(new Set(ids).size,ids.length);
const js=fs.readFileSync(path.join(__dirname,'../assets/preference-learning.js'),'utf8');for(const [,id] of js.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(id),`missing UI element ${id}`);
assert.ok(!/type="module"|https?:[^"']+\.js|fetch\(/.test(html+js));
console.log('preference-learning: analytic, finite-difference, stability, swaps, split, counterexample, input and 7 exercise checks passed');
console.log(JSON.stringify({firstWeights:first.weights,firstLoss:first.after.loss,after20:{weights:w,trainLoss:train.loss,holdoutLoss:hold.loss},biased:{loss:biased.loss,preferenceWins:biased.wins,taskPass:biased.passed}},null,2));
