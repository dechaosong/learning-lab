'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const L=require('../assets/lora.js');
const C=require('../assets/decoder-core.js');
const S=require('../assets/tiny-pretrained.js');
const Lesson=require('../assets/lesson.js');
const copy=x=>JSON.parse(JSON.stringify(x));
let checks=0;function test(name,fn){fn();checks++;console.log('✓ '+name);}
const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<=t,`${a} != ${b}`);
const data=L.features(L.TRAIN),holdout=L.features(L.VALID);
// Independent scalar loss: explicitly multiply BA, not the implementation's branch path.
function reference(s,samples,mode='lora'){
 let sum=0;
 for(const d of samples){const z=[];for(let i=0;i<6;i++){let yi=0;for(let j=0;j<4;j++){let weight=mode==='head'?s.head[i][j]:s.W[i][j];if(mode==='lora')for(let k=0;k<s.config.rank;k++)weight+=s.config.alpha/s.config.rank*s.B[i][k]*s.A[k][j];yi+=weight*d.x[j];}z.push(yi);}const m=Math.max(...z);sum+=m+Math.log(z.reduce((a,v)=>a+Math.exp(v-m),0))-z[d.target];}return sum/samples.length;
}
test('trainable factors and elements actually changed by each SGD step are distinct',()=>{
 const first=L.step(L.make()),second=L.step(first.state);
 assert.deepEqual(first.changed,{A:0,B:6,head:24});
 assert.equal(second.changed.A,4);
 for(const c of [{alpha:0},{init:'zero'}])assert.deepEqual(L.step(L.make(c)).changed,{A:0,B:0,head:24});
});
test('column-vector head equals the actual pretrained decoder logits',()=>{const s=L.make();for(const d of [...L.TRAIN,...L.VALID]){const f=C.forward(d.ids,S.model),x=L.features([d])[0].x;assert.deepEqual(x,f.hidden.at(-1));L.logits(s,x).forEach((v,i)=>near(v,f.logits.at(-1)[i],1e-12));}assert.equal(C.parameterCount(S.model),212);assert.equal(L.BASE.pretrainSteps,60);});
test('finite differences independently check every A, B and full-head gradient',()=>{const s=L.make({rank:2,alpha:1.7});s.B=s.B.map((row,i)=>row.map((_,k)=>0.09*Math.cos(i+2*k)));for(const mode of ['lora','head']){const g=L.gradients(s,data,mode);near(g.loss,reference(s,data,mode));for(const [key,gkey] of mode==='lora'?[['A','dA'],['B','dB']]:[['head','dW']])for(let i=0;i<s[key].length;i++)for(let j=0;j<s[key][i].length;j++){const p=copy(s),m=copy(s),h=1e-5;p[key][i][j]+=h;m[key][i][j]-=h;near(g[gkey][i][j],(reference(p,data,mode)-reference(m,data,mode))/(2*h),2e-8);}}});
test('input gradients flow through a frozen base and match independent differences',()=>{const s=L.step(L.make()).state;for(const mode of ['frozen','head','lora']){const g=L.gradients(s,data,mode);assert.ok(L.norm(g.dx)>0);for(let n=0;n<data.length;n++)for(let j=0;j<4;j++){const p=copy(data),m=copy(data),h=1e-5;p[n].x[j]+=h;m[n].x[j]-=h;near(g.dx[n][j],(reference(s,p,mode)-reference(s,m,mode))/(2*h),2e-8);}}});
test('initial no-op, first-step dA=0, dB nonzero; second-step A learns',()=>{const s=L.make(),g=L.gradients(s,data);assert.equal(L.norm(L.delta(s)),0);assert.equal(L.norm(g.dA),0);assert.ok(L.norm(g.dB)>0);const n=L.step(s,data).state;assert.deepEqual(n.A,s.A);assert.notDeepEqual(n.B,s.B);assert.ok(L.norm(L.gradients(n,data).dA)>0);const n2=L.step(n,data).state;assert.notDeepEqual(n2.A,n.A);});
test('W0, original snapshot and cached hidden stay unchanged across real updates',()=>{const orig=JSON.stringify(S),s=L.make(),old=copy(s);let n=s;for(let i=0;i<60;i++)n=L.step(n,data).state;assert.deepEqual(s,old);assert.deepEqual(n.W,old.W);assert.equal(JSON.stringify(S),orig);assert.deepEqual(L.features(L.TRAIN),data);assert.notDeepEqual(n.head,old.head);assert.ok(L.evaluate(n,data).loss<L.evaluate(s,data).loss);});
test('zero-zero initialization and alpha=0 prevent adapter learning but not head updates',()=>{for(const cfg of [{init:'zero'},{alpha:0}]){let s=L.make(cfg),before=copy(s);for(let i=0;i<20;i++)s=L.step(s,data).state;assert.deepEqual(s.A,before.A);assert.deepEqual(s.B,before.B);assert.equal(L.norm(L.delta(s)),0);assert.notDeepEqual(s.head,before.head);near(L.evaluate(s,data).loss,L.evaluate(before,data).loss);}});
test('all four ranks merge to the same outputs before and after training',()=>{for(let rank=1;rank<=4;rank++){let s=L.make({rank});assert.equal(s.A.flat().length+s.B.flat().length,10*rank);for(let i=0;i<13;i++)s=L.step(s,data).state;assert.ok(L.mergeError(s)<1e-12);for(const d of [...data,...holdout])L.mv(L.merged(s),d.x).forEach((v,i)=>near(v,L.logits(s,d.x)[i],1e-12));}});
test('deterministic replay, finite losses and 200-step cap',()=>{let a=L.make(),b=L.make();for(let i=0;i<200;i++){a=L.step(a,data).state;b=L.step(b,data).state;}assert.deepEqual(a,b);assert.ok(Number.isFinite(L.evaluate(a,holdout).loss));assert.throws(()=>L.step(a),/200/);});
test('config, token, hidden, mode, empty and malformed inputs reject',()=>{for(const c of [{rank:0},{rank:1.1},{rank:5},{alpha:NaN},{alpha:Infinity},{alpha:-1},{alpha:9},{rate:0},{rate:-1},{rate:Infinity},{rate:0.6},{init:'other'}])assert.throws(()=>L.make(c));for(const d of [[],[{ids:[],target:1}],[{ids:[0,6],target:1}],[{ids:[0],target:6}]])assert.throws(()=>L.features(d));assert.throws(()=>L.evaluate(L.make(),[]));for(const x of [[1,2],[NaN,0,0,0]])assert.throws(()=>L.logits(L.make(),x));assert.throws(()=>L.logits(L.make(),data[0].x,'bad'));assert.throws(()=>L.hand(NaN));});
test('adapter round-trip binds exact base, tokenizer, orientation and shapes',()=>{let s=L.make();for(let i=0;i<20;i++)s=L.step(s,data).state;const text=L.serialize(s),r=L.restore(text);for(const d of [...data,...holdout])assert.deepEqual(L.logits(r,d.x),L.logits(s,d.x));for(const key of ['modelVersion','tokenizerVersion','pretrainSteps','weightFingerprint','target','orientation','shape']){const a=JSON.parse(text);a.base[key]='wrong';assert.throws(()=>L.restore(JSON.stringify(a)),/不匹配/);}const bad=JSON.parse(text);bad.A[0][0]=null;assert.throws(()=>L.restore(JSON.stringify(bad)),/无效/);assert.throws(()=>L.restore('null'));assert.throws(()=>L.restore('{'));assert.throws(()=>L.restore('x'.repeat(30001)));});
test('adapter rejects overflow in products, branch intermediates and cross-entropy',()=>{
  const json=JSON.parse(L.serialize(L.make()));
  const product=copy(json);product.A[0].fill(1e308);product.B.forEach(row=>row.fill(1e308));assert.throws(()=>L.restore(JSON.stringify(product)),/溢出/);
  const intermediate=copy(json);intermediate.A[0]=data[0].x.map(x=>Math.sign(x)*1e308);intermediate.B.forEach(row=>row.fill(1e-308));assert.throws(()=>L.restore(JSON.stringify(intermediate)),/溢出/);
  const loss=copy(json);loss.A[0]=[1,0,0,0];loss.B.forEach((row,i)=>row.fill(i%2?-1e308:1e308));assert.throws(()=>L.restore(JSON.stringify(loss)),/溢出/);
  const before=L.make(),saved=JSON.stringify(before);assert.throws(()=>L.restore(JSON.stringify(product)),/溢出/);assert.equal(JSON.stringify(before),saved);assert.deepEqual(L.restore(L.serialize(before)).A,before.A);
});
test('hand example: nonzero delta can leave an input unchanged',()=>{const h=L.hand(2);assert.deepEqual(h.BA,[[3,6],[-1,-2]]);assert.deepEqual(h.delta,[[6,12],[-2,-4]]);assert.deepEqual(h.merged,[[7,12],[-2,-3]]);assert.deepEqual(h.ax,[0]);assert.deepEqual(h.y,[2,-1]);assert.deepEqual(L.mv(h.merged,[1,0]),[7,-2]);near(6/2,3);near(h.merged[1][1],-3);});
test('hand comparison keeps the same matrix and changes output with the input or scale',()=>{
  const unchanged=L.hand(2),active=L.hand(2,[1,0]);
  assert.deepEqual(active.delta,unchanged.delta);
  assert.deepEqual(active.ax,[1]);
  assert.deepEqual(active.update,[6,-2]);
  assert.deepEqual(active.y,[7,-2]);
  assert.deepEqual(L.mv(active.merged,active.x),active.y);
  for(const x of [[2,-1],[1,0]]){
    for(const alpha of [0,2]){
      const h=L.hand(alpha,x);
      const ax=x[0]+2*x[1];
      const up=[3*ax,-ax],scaled=up.map(value=>alpha*value);
      assert.deepEqual(h.base,x);
      assert.deepEqual(h.ax,[ax]);
      up.forEach((value,i)=>near(h.projection[i],value));
      scaled.forEach((value,i)=>near(h.update[i],value));
      h.y.forEach((value,i)=>near(value,x[i]+scaled[i]));
      assert.deepEqual(L.mv(h.merged,x),h.y);
    }
  }
});
test('exercise answers and HTML contracts',()=>{const html=fs.readFileSync(path.join(__dirname,'../lora.html'),'utf8');for(const [id,answer] of [['loraCountQuiz',20],['loraHandQuiz',7],['loraInitialQuiz',0],['loraScaleQuiz',3],['loraMergeQuiz',-3]]){const tag=html.match(new RegExp('<form[^>]*id="'+id+'"[^>]*>'))[0];assert.ok(tag.includes('data-answer="'+answer+'"'));assert.equal(Lesson.checkNumber(String(answer),answer,0,0).correct,true);for(const wrong of ['', 'NaN','Infinity',String(answer+1)])assert.equal(Lesson.checkNumber(wrong,answer,0,0).correct,false);}for(const id of ['loraWarmup','loraFreezeQuiz','loraBaseQuiz'])assert.ok(html.includes('id="'+id+'"'));const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);const js=fs.readFileSync(path.join(__dirname,'../assets/lora.js'),'utf8');for(const m of js.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),'missing '+m[1]);assert.ok(!/type="module"/.test(html));});
console.log(`E.07: ${checks} contract groups passed.`);
