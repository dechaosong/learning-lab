'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const P=require('../assets/pretraining-core.js'),C=require('../assets/decoder-core.js'),snapshot=require('../assets/tiny-pretrained.js');
const near=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<=tol,Math.abs(a-b)+' > '+tol);
assert.equal(P.paths.length,212);
const original=C.createModel(),beforeCore=JSON.stringify(original);
assert.deepEqual(P.initialize(42),P.initialize(42));
assert.notDeepEqual(P.initialize(42),P.initialize(43));
let independentRng=(1664525n*42n+1013904223n)%4294967296n;
near(P.initialize(42).embedding[0][0],(Number(independentRng)/4294967296*2-1)*.2,0);
assert.deepEqual(P.initialize(42).norm1.gamma,[1,1,1,1]);
let maxGradientError=0,gradientEntries=0,maxForwardError=0;
for(const [seed,docs] of [[42,P.TRAIN.slice(2)],[7,[[0,4,5],[0,1,2,3,5]]]]){
 const model=P.initialize(seed),copy=JSON.stringify(model),g=P.gradients(model,docs),values=P.weights(model);
 near(g.loss,P.evaluate(model,docs).loss,1e-12);
 docs.forEach((s,b)=>{const f=C.forward(s.slice(0,-1),model);f.logits.forEach((r,t)=>r.forEach((x,v)=>maxForwardError=Math.max(maxForwardError,Math.abs(x-g.logits[b][t][v]))));});
 for(let i=0;i<values.length;i++){
  const plus=values.slice(),minus=values.slice(),epsilon=1e-5;plus[i]+=epsilon;minus[i]-=epsilon;
  const fd=(P.evaluate(P.withWeights(model,plus),docs).loss-P.evaluate(P.withWeights(model,minus),docs).loss)/(2*epsilon);
  maxGradientError=Math.max(maxGradientError,Math.abs(fd-g.gradient[i]));near(fd,g.gradient[i],2e-7);gradientEntries++;
 }
 assert.equal(JSON.stringify(model),copy);
 P.paths.forEach((p,i)=>{if(p[0]==='embedding'&&p[1]===5)near(g.gradient[i],0,0);});
 const again=P.gradients(model,docs);assert.deepEqual(again.gradient,g.gradient); // fresh zeroed tape
}
near(maxForwardError,0,1e-12);
assert.equal(JSON.stringify(original),beforeCore);
const gradient=Array(212).fill(0);gradient[0]=3;gradient[1]=4;
const velocity=Array(212).fill(.5),config={...P.CONFIG,clip:2};
const update=P.applyUpdate(P.initialize(),gradient,velocity,config,0);
near(update.norm,5);near(update.clipScale,.4);near(update.rate,.006);
near(update.velocity[0],1.65);near(update.velocity[1],2.05);
near(P.weights(update.model)[0],P.weights(P.initialize())[0]-.0099);
near(P.learningRate(P.CONFIG,2),.018);near(P.learningRate(P.CONFIG,8),.03);
assert.deepEqual(P.clipGradient([3,4],0).gradient,[3,4]);
P.clipGradient([3,4],2).gradient.forEach((v,i)=>near(v,[1.2,1.6][i]));
assert.match(fs.readFileSync(path.join(__dirname,'../pretraining.html'),'utf8'),/if clip_limit &gt; 0:.*\n    clip_grad_norm_/);
near(P.clipGradient([0,0],1).scale,1);near(P.clipGradient([3,4],0).scale,1);
assert.throws(()=>P.clipGradient([NaN],1));assert.throws(()=>P.createSession({rate:0}));
assert.throws(()=>P.createSession({seed:-1}));assert.throws(()=>P.gradients(original,[]));
assert.throws(()=>P.evaluate(original,[[0,8]]));
const session=P.createSession(),frozen=JSON.stringify(session);assert.deepEqual(P.planBatch(session).indices,[2,3]);
P.planBatch(session);P.step(session);assert.equal(JSON.stringify(session),frozen);
let state=session,checkpoints=0;
for(let i=0;i<60;i++){
 if([0,1,2,3,5,19,58].includes(i)){assert.deepEqual(P.step(state),P.step(P.restore(P.serialize(state))));checkpoints++;}
 state=P.step(state).state;
}
assert.deepEqual(state,snapshot);
near(P.evaluate(state.model,P.TRAIN).loss,.5728172222353582);
near(P.evaluate(state.model,P.VALID).loss,.8169258488016956);
const compared=P.compareRestore(state);near(compared.restoredError,0,0);assert.ok(compared.resetMomentumError>.01);
const loaded=P.restore(P.serialize(state),true);
assert.deepEqual(P.weights(loaded.model),P.weights(state.model));assert.equal(loaded.step,0);assert.ok(loaded.optimizer.velocity.every(x=>x===0));assert.deepEqual(loaded.sampler,P.createSession(state.config).sampler);
let zero=P.createSession({momentum:0});for(let i=0;i<3;i++)zero=P.step(zero).state;
near(P.compareRestore(zero).resetMomentumError,0,0);
for(const mutate of [
 s=>s.version='other',s=>s.tokenizerVersion='other',s=>s.model.embedding[0][0]='0',s=>s.model.epsilon=0,
 s=>s.optimizer.velocity.pop(),s=>s.optimizer.velocity[0]=null,s=>s.step=121,s=>s.sampler.order=[0,0,1,2],
 s=>s.sampler.cursor=5,s=>s.sampler.rngState=-1,s=>s.config.batchSize=3
]){const copy=P.clone(state);mutate(copy);assert.throws(()=>P.restore(JSON.stringify(copy)));}
assert.throws(()=>P.restore('not json'));assert.throws(()=>P.restore(' '.repeat(100001)));
const maxed=P.clone(state);maxed.step=120;assert.throws(()=>P.step(maxed));
const packed=P.packing(P.TRAIN.slice(0,2),'isolated'),naive=P.packing(P.TRAIN.slice(0,2),'naive');
assert.equal(packed.input.length,8);assert.equal(packed.crossTargets,0);assert.equal(packed.mask.flat().filter(Boolean).length,20);
assert.deepEqual(packed.positions,[0,1,2,3,0,1,2,3]);assert.equal(naive.input.length,9);assert.equal(naive.crossTargets,1);
assert.equal(naive.input[4],5);assert.equal(naive.labels[4],0);assert.equal(naive.mask.flat().filter(Boolean).length,45);
near(P.bigramScore(P.TRAIN,P.VALID).loss,Math.log(140/9)/2);
const trainSet=new Set(P.TRAIN.map(s=>s.join(',')));assert.ok(P.VALID.every(s=>!trainSet.has(s.join(','))));
const generated=P.generate(state.model,[0,1],6);assert.deepEqual(generated.ids,[0,1,2,1,5]);assert.equal(generated.stop,'EOS');
const short=P.generate(state.model,[0,1],1);assert.equal(short.steps.length,1);assert.equal(short.stop,'预算上限');
let one=P.createSession({fit:'one'}),oneInitial=P.evaluate(one.model,[P.TRAIN[0]]).loss;
for(let i=0;i<40;i++)one=P.step(one).state;assert.ok(P.evaluate(one.model,[P.TRAIN[0]]).loss<oneInitial);
assert.deepEqual(P.planBatch(one).indices,[0]);
const html=fs.readFileSync(path.join(__dirname,'../pretraining.html'),'utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
for(const [id,answer] of [['pretrain-warmup',.03*3/5],['pretrain-clip',2/Math.hypot(3,4)],['pretrain-momentum',.9*.5+1.2],['pretrain-reduction',(2+2)/(4+2)]]){
 const form=html.match(new RegExp('<form[^>]+id="'+id+'"[^>]*>'))[0];near(Number(form.match(/data-answer="([^"]+)"/)[1]),answer,1e-9);
}
assert.equal((html.match(/class="(?:numeric|choice)-exercise quiz"/g)||[]).length,7);
console.log(JSON.stringify({test:'pretraining',parameters:212,gradientEntries,maxGradientError,maxForwardError,checkpointBoundaries:checkpoints,checkpoint60:{train:P.evaluate(state.model,P.TRAIN).loss,valid:P.evaluate(state.model,P.VALID).loss},resume:compared},null,2));

