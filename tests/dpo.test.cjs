'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const d = require('../assets/dpo.js');
const near = (a, b, tol = 1e-10) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);
// Independent scalar reference: plain exp normalization is safe for these moderate fixtures.
function refLog(w, x, tokens) {
  let sum = 0, previous = null;
  for (const t of tokens) {
    const scores = [0, 1, 2].map(j => w[0][j] + x * w[1][j] + (previous === null ? 0 : w[previous + 2][j]));
    sum += scores[t] - Math.log(scores.reduce((s, v) => s + Math.exp(v), 0));
    previous = t;
  }
  return sum;
}
function refLoss(w, r, pair, beta) {
  const m = refLog(w, pair.x, pair.chosen) - refLog(w, pair.x, pair.rejected) - refLog(r, pair.x, pair.chosen) + refLog(r, pair.x, pair.rejected);
  return Math.log(1 + Math.exp(-beta * m));
}
const hand = d.four(.4, .2, .25, .25, .1);
near(hand.margin, Math.log(2)); near(hand.z, .1 * Math.log(2));
near(hand.loss, Math.log(1 + Math.pow(2, -.1))); near(hand.loss, .6590902676112267);
near(hand.policyRest, .4); near(hand.refRest, .5);
const conditioned = d.four(2/3, 1/3, 1/2, 1/2, .1);
near(conditioned.margin, hand.margin);
near(conditioned.loss, hand.loss);
near(conditioned.chosenRatio, Math.log(4/3));
near(hand.chosenRatio, Math.log(1.6));
for (const values of [[0,.2,.25,.25,.1],[-.1,.2,.25,.25,.1],[NaN,.2,.25,.25,.1],[Infinity,.2,.25,.25,.1],[.8,.3,.2,.2,.1],[.2,.2,.7,.4,.1],[.2,.2,.2,.2,0],[.2,.2,.2,.2,Infinity]]) assert.throws(() => d.four(...values));
near(d.four(.5,.5,.2,.8,1).policyRest,0);
near(d.softplus(1000),1000); near(d.softplus(-1000),0); near(d.softplus(0),Math.log(2));
near(d.objective(0,-1000,0,0,1).loss,0); near(d.objective(-1000,0,0,0,1).loss,1000);
const reference = d.clone(d.initial), saved = JSON.stringify(reference);
for (const pair of [d.train,d.held]) {
  const v = d.evaluate(d.initial,reference,pair,.5);
  near(v.loss,Math.log(2)); near(v.margin,0);
  for (const tokens of [pair.chosen,pair.rejected]) {
    const s = d.sequence(d.initial,pair,tokens);
    near(s.logp,refLog(d.initial,pair.x,tokens));
    near(s.logp,s.rows.reduce((n,r)=>n+r.logp,0));
    assert.notEqual(s.logp,s.logp/tokens.length);
  }
  const perturbed = d.initial.map((r,i)=>r.map((v,j)=>v + .07*(i-j)));
  const v2 = d.evaluate(perturbed,reference,pair,.7), eps = 1e-5;
  near(v2.loss,refLoss(perturbed,reference,pair,.7));
  for (let i=0;i<4;i++) for(let j=0;j<3;j++) {
    const plus=d.clone(perturbed), minus=d.clone(perturbed); plus[i][j]+=eps;minus[i][j]-=eps;
    near(v2.gradient[i][j],(refLoss(plus,reference,pair,.7)-refLoss(minus,reference,pair,.7))/(2*eps),2e-9);
  }
}
assert.equal(d.train.chosen.length,2);assert.equal(d.train.rejected.length,3);
assert.throws(()=>d.sequence(d.initial,d.train,[0]));assert.throws(()=>d.sequence(d.initial,d.train,[2,0,2]));
assert.throws(()=>d.distribution(d.initial,1,2));
const u=d.update(d.initial,reference,d.train,.5,.3);
near(u.before.chosen.probability,.1534908671863088);near(u.before.rejected.probability,.040660247619881726);
near(u.after.loss,.6517970503463864); near(u.after.margin,.1689682434182207);
near(u.after.chosen.probability,.1660792528260013); near(u.after.rejected.probability,.03715530973107711);
near(d.evaluate(u.weights,reference,d.held,.5).loss,.7033659989956094);
assert.ok(u.after.loss<u.before.loss);assert.ok(d.evaluate(u.weights,reference,d.held,.5).loss>Math.log(2));
for(let i=0;i<4;i++)for(let j=0;j<3;j++)near(u.weights[i][j],d.initial[i][j]-.3*u.before.gradient[i][j]);
let current=d.clone(d.initial);
for(let n=0;n<60;n++) {
  const next=d.update(current,reference,d.train,.5,.3);
  if(n===29){assert.ok(next.after.chosen.probability<next.before.chosen.probability);assert.ok(next.after.rejected.probability<next.before.rejected.probability);assert.ok(next.after.margin>next.before.margin);}
  current=next.weights;
  for(const x of [-1,1])for(const prev of [null,0,1]) {
    const p=d.distribution(current,x,prev).probs;
    near(p.reduce((a,b)=>a+b,0),1); assert.ok(p.every(a=>a>0&&a<1));
  }
  for(const pair of [d.train,d.held]){const v=d.evaluate(current,reference,pair,.5);assert.ok(Number.isFinite(v.loss));assert.ok(v.chosen.probability+v.rejected.probability<=1);}
}
assert.equal(JSON.stringify(reference),saved);assert.equal(JSON.stringify(d.initial),saved);
for(const [beta,trend,prev,now] of [[.1,'上升',.217802,.219513],[.5,'下降',.266983,.266897]]){
  let step, w=d.clone(d.initial);
  for(let i=0;i<30;i++){step=d.update(w,reference,d.train,beta,.3);w=step.weights;}
  near(step.before.chosen.probability,prev,5e-7);
  near(step.after.chosen.probability,now,5e-7);
  const text=d.feedback(step.before,step.after);
  assert.ok(text.includes('chosen 绝对概率 '+prev+' → '+now+'（'+trend));
  assert.match(text,/rejected 绝对概率 [^，]+下降/);
  if(beta===.5)assert.match(text,/下降 0.032194%.*下降 8.3697%/);
  const held=d.evaluate(w,reference,d.held,beta), snapshot=JSON.stringify(w);
  if(beta===.5)near(held.loss,.939272,5e-7);
  near(d.ablation(w,reference,beta,'detail'),Math.LN2);
  near(d.ablation(w,reference,beta,'both'),held.loss);
  near(d.ablation(w,reference,beta,'simple'),held.loss);
  assert.equal(JSON.stringify(w),snapshot);
  assert.equal(JSON.stringify(reference),saved);
  assert.match(d.feedback(held,held),/不变/);
}
const extreme=[[1000,-1000,0],[0,0,0],[0,0,0],[0,0,0]];
assert.ok(d.distribution(extreme,1,null).logs.every(Number.isFinite));
assert.ok(Number.isFinite(d.evaluate(extreme,reference,d.train,.5).loss));
assert.throws(()=>d.update(current,reference,d.train,.5,0));assert.throws(()=>d.update(current,reference,d.train,.5,3));
const html=fs.readFileSync(require('node:path').join(__dirname,'../dpo.html'),'utf8');
const L=require('../assets/lesson.js');
const numeric=[...html.matchAll(/class="quiz numeric-exercise" id="dpo-q(\d+)" data-answer="([^"]+)" data-tolerance="([^"]+)"/g)];
assert.equal(numeric.length,4);
const answers=[Math.log(.4*.5),.1*Math.log(2),Math.log(2),-.5*.5];
const threeDec=['-1.609','0.069','0.693','-0.25'];
numeric.forEach((m,i)=>{near(Number(m[2]),answers[i]);assert.equal(L.checkNumber(threeDec[i],Number(m[2]),Number(m[3]),0).correct,true);});
for(const [id,answer] of [[5,'b'],[6,'b'],[7,'a']])assert.match(html,new RegExp(`id="dpo-q${id}" data-answer="${answer}"`));
assert.equal((html.match(/class="quiz /g)||[]).length,7);
assert.ok(!html.includes('type="module"'));
console.log('DPO: independent formula, 24 finite differences, stability, normalization, frozen reference, default/held-out update and 7 quiz contracts passed.');
