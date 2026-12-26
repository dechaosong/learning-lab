'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process'),crypto=require('node:crypto');
const author=path.resolve(__dirname,'..'),shared=process.env.LEARNING_LAB_SHARED||author;
const P=require(path.join(shared,'assets/pretraining-core.js')),C=require(path.join(shared,'assets/decoder-core.js'));
const corePath=path.join(author,'assets/tiny-language-model-project-core.js'),A=require(corePath).create(P,C),UI=require(path.join(author,'assets/tiny-language-model-project.js'));
const html=fs.readFileSync(path.join(author,'tiny-language-model-project.html'),'utf8');
const protectedFiles=['assets/pretraining-core.js','assets/decoder-core.js','assets/tiny-pretrained.js'];
const hashes=()=>protectedFiles.map(f=>crypto.createHash('sha256').update(fs.readFileSync(path.join(shared,f))).digest('hex'));
const beforeHashes=hashes(),clone=A.clone,near=(a,b,e=1e-10)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}; tolerance ${e}`);
let passed=0;function test(name,fn){fn();passed++;console.log('PASS '+name);}
function refLoss(model,docs,ys=docs.map(s=>s.slice(1))){let sum=0,n=0;docs.forEach((s,b)=>{const f=C.forward(s.slice(0,-1),model);ys[b].forEach((y,t)=>{if(y===null)return;const z=f.logits[t],max=Math.max(...z),den=z.map(v=>Math.exp(v-max)).reduce((a,b)=>a+b,0);sum+=Math.log(den)+max-z[y];n++;});});return {loss:n?sum/n:null,sum,count:n};}

test('independent project/tokenizer/data identity and exact manual alignment',()=>{
 assert.equal(A.TRAIN.length,6);assert.equal(A.HOLDOUT.length,3);assert.notEqual(A.IDENTITY.data.version,P.DATA_VERSION);
 assert.equal(A.TRAIN.reduce((n,s)=>n+s.length-1,0),20);assert.equal(A.HOLDOUT.reduce((n,s)=>n+s.length-1,0),10);
 const trained=new Set(A.TRAIN.map(s=>s.join(',')));assert(A.HOLDOUT.every(s=>!trained.has(s.join(','))));
 assert.deepEqual(A.encode(' 我  喜欢\t猫 '),[0,1,2,3,5]);assert.deepEqual(A.encode(''),[0,5]);
 for(const s of [...A.TRAIN,...A.HOLDOUT,...A.TASK,...A.TASK_HOLDOUT,[0,5]])assert.deepEqual(A.encode(A.detokenize(s)),s);
 assert.throws(()=>A.detokenize([0,3,0,5]));assert.throws(()=>A.detokenize([0,3]));
 assert.throws(()=>A.encode('我喜欢猫'));assert.throws(()=>A.encode('<BOS> 猫'));assert.throws(()=>A.encode('未知'));
 const rows=A.alignment(A.TRAIN[0]);assert.deepEqual(rows.map(r=>r.target),[1,2,3,5]);assert.deepEqual(rows[2].prefix,[0,1,2]);assert.deepEqual(rows[2].mask,[true,true,true,false]);
 assert.deepEqual(A.alignment(A.TRAIN[4]).map(r=>r.target),[3,5]);assert.throws(()=>A.decode([6]));
 assert(Object.isFrozen(A.IDENTITY.data.train[0]));
});
test('project NLL matches independent stable-logit reference and AD on variable batches',()=>{
 for(const seed of [0,2026,4294967295])for(const docs of [A.TRAIN,A.HOLDOUT,[A.TRAIN[0],A.TRAIN[4]]]){
  const model=P.initialize(seed),before=JSON.stringify(model),actual=A.measure(model,docs),ref=refLoss(model,docs),g=P.gradients(model,docs);
  near(actual.loss,ref.loss,1e-13);near(actual.sum,ref.sum,1e-13);near(actual.loss,g.loss,1e-12);assert.equal(actual.count,ref.count);near(actual.ppl,Math.exp(ref.loss));assert.equal(JSON.stringify(model),before);
 }
 const m=P.initialize(2026),docs=[A.TRAIN[0],A.TRAIN[4]],ys=docs.map(s=>s.slice(1).map((y,t)=>t<1?null:y));
 near(A.measure(m,docs,ys).loss,P.gradients(m,docs,{targets:ys}).loss,1e-12);
 assert.equal(A.measure(m,docs,ys.map(r=>r.map(()=>null))).loss,null);
 const analytic=P.gradients(m,docs).gradient,w=P.weights(m);let maxError=0;
 // Sample every parameter family; shared engine already has exhaustive coverage.
 const selected=[0,8,20,24,29,40,55,70,85,100,125,140,155,160,163,170,183,190,199,203,207,211];
 for(const i of selected){const plus=w.slice(),minus=w.slice();plus[i]+=1e-5;minus[i]-=1e-5;
  const fd=(refLoss(P.withWeights(m,plus),docs).loss-refLoss(P.withWeights(m,minus),docs).loss)/2e-5;maxError=Math.max(maxError,Math.abs(fd-analytic[i]));near(fd,analytic[i],3e-7);}
 // Independent LM-head derivative from h * (p - one_hot) / effective tokens.
 const head=Array.from({length:4},()=>Array(6).fill(0));const total=6;
 docs.forEach(s=>{const f=C.forward(s.slice(0,-1),m);s.slice(1).forEach((y,t)=>head.forEach((row,d)=>row.forEach((_,v)=>head[d][v]+=f.hidden[t][d]*(f.probabilities[t][v]-(v===y?1:0))/total)));});
 P.paths.forEach((p,i)=>{if(p[0]==='lmHead')near(analytic[i],head[p[1]][p[2]],1e-12);});
 console.log('gradient sampled max error',maxError);
});
test('independent BigInt RNG and Fisher-Yates reference reproduce project sampling',()=>{
 function rng(s){return Number((1664525n*BigInt(s)+1013904223n)%4294967296n);}
 const s=A.initial(),ids=[0,1,2,3,4,5];let seed=(2026^0x85ebca6b)>>>0;
 for(let i=5;i>0;i--){seed=rng(seed);const j=Math.floor(seed/4294967296*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]];}
 assert.deepEqual(s.sampler.order,ids);assert.equal(s.sampler.rngState,seed);assert.deepEqual(A.plan(s).indices,[1,5]);
 assert.deepEqual(A.initial(),A.initial());assert.notDeepEqual(A.initial({seed:2027}).model,s.model);
 let cursor=s;for(let i=0;i<9;i++){const before=JSON.stringify(cursor),r=A.one(cursor);assert.equal(JSON.stringify(cursor),before);A.validate(r.state);cursor=r.state;}
 assert.equal(cursor.sampler.epoch,2);assert.equal(cursor.sampler.cursor,6);
});
test('all shared-supported batches 1/2/4 really train, preserve short final batches and restore every epoch boundary',()=>{
 assert.deepEqual(A.IDENTITY.allowedBatchSizes,[1,2,4]);assert.throws(()=>A.controller({batchSize:3}));
 for(const batchSize of [1,2,4]){const c=A.controller({batchSize});let previous=c.state(),targets=0;
  for(let i=0;i<12;i++){const batch=A.plan(previous),r=c.advance(1)[0];assert.equal(r.indices.length,Math.min(batchSize,6-(previous.sampler.cursor===6?0:previous.sampler.cursor)));assert.deepEqual(r.indices,batch.indices);assert.equal(r.targets,batch.docs.reduce((a,s)=>a+s.length-1,0));targets+=r.targets;
   const text=c.save(),restored=A.restore(text);assert.deepEqual(A.one(restored),A.one(c.state()));previous=c.state();}
  assert.equal(c.ledger().mainUpdates,12);assert.equal(c.ledger().gradientAttempts,12);assert.equal(c.ledger().trainingTargets,targets);
 }
 const four=A.controller({batchSize:4}),first=four.advance(3);assert.deepEqual(first.map(r=>r.indices.length),[4,2,4]);assert.deepEqual(first.map(r=>r.targets),[14,6,14]);assert.equal(four.state().sampler.epoch,1);assert.equal(four.state().sampler.cursor,4);
 const bad=JSON.parse(four.save());bad.state.config.batchSize=3;bad.configurationId=A.canonical(bad.state.config);const before=four.save();assert.throws(()=>four.load(JSON.stringify(bad)));assert.equal(four.save(),before);
 // The historical author protocol is intentionally rejected after identity v2.
 const forged=JSON.parse(four.save());forged.identity.implementation='p02-protocol-v1';assert.throws(()=>four.load(JSON.stringify(forged)));
});
test('rank1 true LoRA has independent finite-difference A/B gradients, a frozen base and exact column/row mapping',()=>{
 const base=P.initialize(2026),baseText=JSON.stringify(base),initial=A.makeLoRA(base),ys=A.taskTargets(A.TASK),g0=A.loraGradients(initial);
 assert.equal(initial.A.flat().length+initial.B.flat().length,10);assert.deepEqual(A.effectiveLoRA(initial),base);assert(g0.dA.flat().every(v=>v===0));assert(g0.dB.flat().some(v=>v!==0));
 const first=A.loraStep(initial),second=A.loraStep(first.state);assert.deepEqual(first.state.A,initial.A);assert.notDeepEqual(first.state.B,initial.B);assert.notDeepEqual(second.state.A,initial.A);assert.equal(first.stats.dANorm,0);assert(second.stats.dANorm>0);
 const s=clone(initial);s.B=s.B.map((_,i)=>[.03*Math.cos(i+1)]);
 function independentModel(v){const m=clone(v.baseModel);for(let i=0;i<6;i++)for(let j=0;j<4;j++){let delta=0;for(let k=0;k<v.rank;k++)delta+=v.B[i][k]*v.A[k][j];m.lmHead[j][i]+=v.alpha/v.rank*delta;}return m;}
 const g=A.loraGradients(s),ref=refLoss(independentModel(s),A.TASK,ys);near(g.loss,ref.loss,1e-12);let maxError=0;
 for(const [key,grad]of [['A',g.dA],['B',g.dB]])for(let i=0;i<s[key].length;i++)for(let j=0;j<s[key][i].length;j++){const plus=clone(s),minus=clone(s),epsilon=1e-5;plus[key][i][j]+=epsilon;minus[key][i][j]-=epsilon;const fd=(refLoss(independentModel(plus),A.TASK,ys).loss-refLoss(independentModel(minus),A.TASK,ys).loss)/(2*epsilon);maxError=Math.max(maxError,Math.abs(fd-grad[i][j]));near(fd,grad[i][j],2e-7);}
 // Direct column-vector branch, independent of merged-model construction.
 for(const seq of A.TASK){const f=C.forward(seq.slice(0,-1),base),merged=C.forward(seq.slice(0,-1),A.effectiveLoRA(s));f.hidden.forEach((x,t)=>{const ax=s.A.map(row=>row.reduce((sum,a,j)=>sum+a*x[j],0)),z=Array.from({length:6},(_,i)=>x.reduce((sum,h,j)=>sum+base.lmHead[j][i]*h,0)+s.alpha/s.rank*s.B[i].reduce((sum,b,k)=>sum+b*ax[k],0));z.forEach((v,i)=>near(v,merged.logits[t][i],1e-12));});}
 let trained=initial;for(let i=0;i<6;i++){trained=A.loraStep(trained).state;assert.equal(JSON.stringify(trained.baseModel),baseText);assert.equal(JSON.stringify(base),baseText);}assert.throws(()=>A.loraStep(trained));assert.deepEqual(initial,A.makeLoRA(base));
 const effective=A.effectiveLoRA(trained);for(const key of Object.keys(base))if(key!=='lmHead')assert.deepEqual(effective[key],base[key]);assert.notDeepEqual(effective.lmHead,base.lmHead);
 const reloaded=A.parseStrict(JSON.stringify(trained));A.validateLoRA(reloaded);assert.deepEqual(A.effectiveLoRA(reloaded),effective);
 for(const mutate of [v=>v.rank=2,v=>v.orientation='in,out',v=>v.B.pop(),v=>v.optimizer.velocity.pop(),v=>v.baseModel.embedding[0][0]+=.01,v=>v.A[0][0]=Infinity,v=>v.config.rate=.1]){const bad=clone(initial);mutate(bad);assert.throws(()=>A.loraGradients(bad));}
 console.log('LoRA r1 all 10 A/B finite-difference max error',maxError);
});
let trained;
test('default 60 real all-parameter updates, baseline and current-weight generation are reproducible',()=>{
 const c=A.controller();near(c.metrics().train.loss,1.9287893366669546);near(c.metrics().holdout.loss,1.9289858233976964);
 const first=c.advance(1)[0];assert.deepEqual(first.indices,[1,5]);assert.equal(first.targets,6);near(first.rate,.00625);
 c.advance(59);trained=c;const score=c.metrics();near(score.train.loss,.7803122545330992);near(score.holdout.loss,1.1489334540153835);near(score.bigram.loss,1.247683723240923);
 const changed=P.paths.reduce((set,p,i)=>{if(P.weights(c.state().model)[i]!==P.weights(A.initial().model)[i])set.add(p[0]);return set;},new Set());
 for(const family of ['embedding','wQ','wK','wV','wO','w1','b1','w2','b2','norm1','norm2','finalNorm','lmHead'])assert(changed.has(family),family);
 const state=JSON.stringify(c.state()),r=c.generate([0,1],{temperature:1,topK:3,seed:7,maxNew:6});assert.deepEqual(r.ids,[0,1,2,4,5]);assert.equal(r.stop,'EOS');assert.equal(r.trace.length,3);assert.equal(r.forwardRows,9);
 assert.equal(JSON.stringify(c.state()),state);assert.deepEqual(A.generation(c.state().model,[0,1],r.config).ids,r.ids);
 r.trace.forEach(t=>{assert.deepEqual(C.forward(t.prefix,c.state().model).logits.at(-1),t.logits);near(t.policy.reduce((a,b)=>a+b,0),1);assert(t.policy[t.id]>0);});
 let biSum=0,n=0;const counts=Array.from({length:6},()=>Array(6).fill(0));A.TRAIN.forEach(s=>s.slice(1).forEach((y,t)=>counts[s[t]][y]++));
 A.HOLDOUT.forEach(s=>s.slice(1).forEach((y,t)=>{const row=counts[s[t]];biSum-=Math.log((row[y]+.5)/(row.reduce((a,b)=>a+b,0)+3));n++;}));near(score.bigram.loss,biSum/n);
});
test('complete restore equals continuous next state; optimizer reset and weights-only diverge',()=>{
 const c=trained,before=c.save(),l=c.ledger(),proof=c.compare();assert(proof.fullStateEqual);assert.equal(proof.restoredMaxError,0);assert(proof.resetMomentumMaxError>.01);assert(proof.weightsOnlyMaxError>.01);assert.deepEqual(proof.indices,[5,4]);assert.deepEqual(proof.weightsOnlyIndices,[1,5]);near(proof.rate,.025);near(proof.weightsOnlyRate,.00625);assert.equal(c.save(),before);assert.equal(c.ledger().gradientAttempts,l.gradientAttempts+4);
 const expected=A.one(c.state()).state;assert.deepEqual(A.one(A.restore(before)).state,expected);
 const fresh=A.controller();fresh.load(before);fresh.advance();assert.deepEqual(fresh.state(),expected);
 const zero=A.controller({momentum:0});zero.advance(3);assert.equal(zero.compare().resetMomentumMaxError,0);
 // Step 0 genuinely has no historical momentum; do not require a false split.
 assert.equal(A.controller().compare().resetMomentumMaxError,0);
});
test('strict checkpoint structure, identity, dimensions and raw numeric errors reject atomically',()=>{
 const c=A.controller();c.advance(7);const saved=c.save(),expected=c.state(),spent=c.ledger().gradientAttempts;
 const alterations=[d=>d.unknown=1,d=>delete d.state.optimizer,d=>d.identity.data.train[0][1]=4,d=>d.identity.tokenizer.tokens[1]='you',d=>d.configurationId='wrong',d=>d.state.model.wQ.pop(),d=>d.state.model.embedding[0][0]=null,d=>d.state.model.norm1.gamma.push(1),d=>d.state.model.epsilon=1e-4,d=>d.state.model.version='other',d=>d.state.optimizer.kind='adam',d=>d.state.optimizer.velocity.pop(),d=>d.state.step++,d=>d.state.sampler.rngState++,d=>d.state.sampler.cursor=99,d=>d.state.sampler.order.reverse(),d=>d.state.config.rate=0,d=>d.state.optimizer.velocity[0]='1',d=>d.state.model.embedding[0][0]=1e308];
 for(const mutate of alterations){const obj=JSON.parse(saved);mutate(obj);assert.throws(()=>c.load(JSON.stringify(obj)));assert.deepEqual(c.state(),expected);assert.equal(c.ledger().gradientAttempts,spent);}
 const raw=JSON.stringify(JSON.parse(saved));
 for(const bad of ['{bad',' '.repeat(150001),raw.replace('"format":','"format":"duplicate","format":'),raw.replace(/"epsilon":0\.00001/,'"epsilon":1e999'),raw.replace(/"epsilon":0\.00001/,'"epsilon":1e-999'),raw+' garbage','\u00a0'+raw]){assert.throws(()=>c.load(bad));assert.deepEqual(c.state(),expected);}
 assert.equal(A.parseStrict('{"zero":0e-999}').zero,0);assert.equal(A.parseStrict('{"tiny":1e-320}').tiny,1e-320);assert.throws(()=>A.parseStrict('{"tiny":-1e-999}'));
 assert.throws(()=>A.parseStrict('{"x":1,"x":2}'));assert.throws(()=>A.parseStrict('[1,]'));assert.throws(()=>A.parseStrict('{"x":01}'));
 const init=JSON.parse(A.serialize(A.initial()));init.state.optimizer.velocity[0]=1;assert.throws(()=>A.restore(JSON.stringify(init)));
 const missing=JSON.parse(A.serialize(A.initial()));delete missing.state.config.rate;missing.configurationId=A.canonical(missing.state.config);assert.throws(()=>A.restore(JSON.stringify(missing)));
 c.load(saved);assert.deepEqual(c.state(),expected);assert.equal(c.ledger().imports,1);
});
test('strict budgets survive resets/restores and reject over-budget batches before work',()=>{
 const c=A.controller(),text=c.save();c.advance(60);c.advance(60);const max=c.state(),sp=c.ledger();assert.equal(max.step,120);assert.throws(()=>c.advance(1));assert.deepEqual(c.state(),max);assert.deepEqual(c.ledger(),sp);
 c.reset();assert.equal(c.state().step,0);assert.equal(c.ledger().gradientAttempts,120);c.advance(60);c.load(text);c.advance(55);assert.equal(c.ledger().gradientAttempts,235);
 const state=c.save();assert.throws(()=>c.advance(6));assert.equal(c.save(),state);assert.equal(c.ledger().gradientAttempts,235);
 c.compare();assert.equal(c.ledger().gradientAttempts,239);assert.throws(()=>c.diagnose());c.advance(1);c.reset();c.load(text);assert.throws(()=>c.advance());assert.equal(c.ledger().gradientAttempts,240);
 const d=A.controller();for(const n of [0,-1,1.5,61,NaN])assert.throws(()=>d.advance(n));assert.equal(d.ledger().gradientAttempts,0);
});
test('failed numeric update retains last complete state, counts actual attempted gradient only',()=>{
 let calls=0;const injected={...P,gradients(...args){if(++calls===2)throw Error('injected arithmetic failure');return P.gradients(...args);}};
 const B=require(corePath).create(injected,C),c=B.controller(),reference=A.controller();reference.advance();assert.throws(()=>c.advance(4),/injected/);assert.deepEqual(c.state(),reference.state());assert.equal(c.ledger().gradientAttempts,2);assert.equal(c.ledger().mainUpdates,1);assert.equal(c.history().length,1);
});
test('sampling temperature/top-k/CDF, EOS, caps and independent RNG have exact semantics',()=>{
 assert.deepEqual(A.policy([0,0,0,0,0,0],0,3),[1,0,0,0,0,0]);assert.deepEqual(A.policy([0,0,0,0,0,0],1,2),[.5,.5,0,0,0,0]);
 const p=A.policy([Math.log(.8),Math.log(.2),-100,-100,-100,-100],.5,2);near(p[0],16/17);
 const m=P.initialize(2026),greedy=A.generation(m,[0,1],{temperature:0,maxNew:1,seed:42});assert.equal(greedy.rngState,42);assert.equal(greedy.trace[0].u,null);assert.equal(greedy.trace.length,1);
 const k1=A.generation(m,[0,1],{temperature:1,topK:1,maxNew:1,seed:42});assert.notEqual(k1.rngState,42);near(k1.trace[0].u,1083814273/4294967296,0);
 const zero=clone(m);zero.lmHead=zero.lmHead.map(row=>row.map(()=>0));const capped=A.generation(zero,[0,1],{temperature:0,maxNew:8});assert.equal(capped.stop,'max_new_tokens');assert.deepEqual(capped.ids,[0,1,...Array(8).fill(0)]);
 const h=C.forward([0,1],m).hidden.at(-1),eos=clone(m);eos.lmHead=h.map(v=>[0,0,0,0,0,v*10]);const ended=A.generation(eos,[0,1],{temperature:0,maxNew:1});assert.equal(ended.stop,'EOS');assert.equal(ended.trace.length,1);
 for(const opts of [{temperature:-1},{temperature:1e-999},{temperature:Infinity},{topK:7},{maxNew:0},{maxNew:9},{seed:-1}]){if(opts.temperature===0)continue;assert.throws(()=>A.generation(m,[0,1],opts));}
 for(const prompt of [[],[1],[0,5],[0,8],Array(30).fill(0)])assert.throws(()=>A.generation(m,prompt));
 const c=A.controller();c.advance();const custom=c.state();custom.model=zero;c.load(A.serialize(custom));for(let i=0;i<30;i++)c.generate([0,1],{temperature:0,maxNew:8});assert.equal(c.ledger().newTokens,240);assert.throws(()=>c.generate([0,1],{maxNew:1}));c.reset();assert.equal(c.ledger().newTokens,240);
});
test('diagnostic and SFT branches are real, isolated, accounted, and preserve fixed holdout identity',()=>{
 const c=A.controller();c.advance(60);const before=c.save(),spent=c.ledger().gradientAttempts,d=c.diagnose();assert.equal(c.save(),before);assert.equal(c.ledger().gradientAttempts,spent+2);
 assert(d.doubleShiftCount<d.correctCount);assert(d.doubleShiftAfter<d.doubleShift);assert(d.pollutedBaseline<d.validBaseline);assert.notEqual(d.futureVisible,d.correct);
 const doc=clone(A.TRAIN[0]),x=C.forward(doc.slice(0,-1),c.state().model).logits[1];doc[3]=4;assert.deepEqual(C.forward(doc.slice(0,-1),c.state().model).logits[1],x);assert.notDeepEqual(C.forward(doc.slice(0,-1),c.state().model,{causal:false}).logits[1],x);
 const task=c.task();assert.equal(c.save(),before);assert.equal(c.ledger().gradientAttempts,spent+14);assert.deepEqual(task.targets,[[null,null,3,5],[null,null,4,5]]);assert.equal(A.taskTargets(A.TASK_HOLDOUT).flat().filter(y=>y!==null).length,4);
 const old=P.weights(c.state().model),lora=task.results.find(r=>r.scope==='lora'),full=task.results.find(r=>r.scope==='full');assert.equal(lora.parameters,10);assert.equal(full.parameters,212);assert(!task.results.some(r=>r.scope==='head'));assert.deepEqual(P.weights(lora.adapterState.baseModel),old);
 P.paths.forEach((p,i)=>{if(p[0]!=='lmHead')assert.equal(lora.weights[i],old[i]);});assert(task.results.every(r=>Number.isFinite(r.task)&&Number.isFinite(r.old)));
 assert.equal(full.baseWeightsId,lora.baseWeightsId);assert.equal(task.baseWeightsId,lora.adapterState.baseWeightsId);assert.deepEqual(full.initialEvaluation,lora.initialEvaluation);assert.equal(full.initialEvaluation.task,task.before.task);assert.equal(full.initialEvaluation.old,task.before.old);
 for(const key of ['rate','momentum','warmup','clip'])assert.equal(full.config[key],lora.config[key]);assert.equal(full.steps,lora.steps);assert.equal(lora.history.length,6);assert.equal(lora.history[0].dANorm,0);assert(lora.history[0].dBNorm>0);assert(lora.history[1].dANorm>0);
 near(lora.task,2.640908390811438);near(lora.old,1.149399863148844);assert.equal(lora.exactMatches,0);assert.equal(full.exactMatches,0);
 for(const r of task.results){assert.equal(r.generations.length,2);assert.equal(r.exactMatches,r.generations.filter(g=>A.canonical(g.actual)===A.canonical(g.expected)).length);for(const g of r.generations){assert(g.trace.length<=3);const m=P.withWeights(c.state().model,r.weights);assert.deepEqual(A.generation(m,g.prompt,g.config).ids,g.ids);}}
 const rep=c.report();assert.equal(rep.format,'p02-report-v1');assert.equal(rep.checkpoint.state.step,60);assert.deepEqual(rep.identity.data.holdout,A.HOLDOUT);assert(rep.observations.task);assert(rep.observations.diagnostic);assert(rep.events.some(e=>e.action==='task-compare'));
});
test('full/LoRA comparison prechecks complete gradient and generation budgets, and failing branch never changes main state',()=>{
 const c=A.controller();c.advance(60);c.advance(60);c.reset();c.advance(60);c.advance(49);const before=c.save(),ledger=c.ledger();assert.equal(ledger.gradientAttempts,229);assert.throws(()=>c.task());assert.equal(c.save(),before);assert.deepEqual(c.ledger(),ledger);
 const d=A.controller();d.advance(1);const state=d.state();state.model.lmHead=state.model.lmHead.map(r=>r.map(()=>0));d.load(A.serialize(state));for(let i=0;i<29;i++)d.generate([0,1],{temperature:0,maxNew:8});const used=d.ledger(),valid=d.save();assert.equal(used.newTokens,232);assert.throws(()=>d.task());assert.deepEqual(d.ledger(),used);assert.equal(d.save(),valid);
 let calls=0;const injected={...P,gradients(...args){if(++calls===8)throw Error('injected second LoRA step failure');return P.gradients(...args);}},B=require(corePath).create(injected,C),broken=B.controller(),original=broken.save();assert.throws(()=>broken.task(),/LoRA/);assert.equal(broken.save(),original);assert.equal(broken.ledger().gradientAttempts,8);assert.equal(broken.ledger().probeUpdates,8);assert.equal(broken.ledger().mainUpdates,0);
});

// Native EventTarget-based DOM contract double. No layout/focus/navigation emulation.
class Element extends EventTarget{
 constructor(tag,id,attrs=''){super();this.tagName=tag.toUpperCase();this.id=id;this.value=(attrs.match(/\bvalue="([^"]*)"/)||[])[1]||'';this.disabled=false;this.hidden=false;this.checked=false;this.dataset={};for(const [,k,v]of attrs.matchAll(/\bdata-([\w-]+)="([^"]*)"/g))this.dataset[k.replace(/-([a-z])/g,(_,x)=>x.toUpperCase())]=v;this._html='';this._text='';this.classList={toggle(){}};}
 set innerHTML(s){this._html=String(s);this._text='';}get innerHTML(){return this._html;}set textContent(s){this._text=String(s);this._html='';}get textContent(){return this._text;}setAttribute(){}removeAttribute(){}
 click(){if(!this.disabled)this.dispatchEvent(new Event('click',{cancelable:true}));}
}
function harness(preview=true){
 const elements=new Map();for(const [,tag,attrs,id]of html.matchAll(/<([a-z][\w-]*)\b([^>]*\bid="([^"]+)"[^>]*)>/g)){assert(!elements.has(id),id);elements.set(id,new Element(tag,id,attrs));}
 for(const [,id,body]of html.matchAll(/<select[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const opts=[...body.matchAll(/<option([^>]*)>/g)].map(([,a])=>({value:(a.match(/value="([^"]*)"/)||[])[1],selected:/\bselected\b/.test(a)}));elements.get(id).value=(opts.find(x=>x.selected)||opts[0]).value;}
 const forms=[];for(const [,attrs,body]of html.matchAll(/<form([^>]*)>([\s\S]*?)<\/form>/g)){const id=attrs.match(/id="([^"]+)"/)[1],f=elements.get(id),numeric=attrs.includes('numeric-exercise'),inputId=(body.match(/<input[^>]*id="([^"]+)"/)||[])[1],radios=[...body.matchAll(/<input([^>]*type="radio"[^>]*)>/g)].map(([,a])=>new Element('input','',a)),feedback=new Element('p','');f.numeric=numeric;f.radios=radios;f.feedback=feedback;f.querySelector=sel=>sel==='details'&&body.includes('<details')?{open:false}:sel==='.feedback'?feedback:sel==='input'?elements.get(inputId):sel==='input[type=radio]:checked'?radios.find(x=>x.checked):null;forms.push(f);}
 let reads=0,writes=0,downloaded=0,revoked=0;const timers=[];const doc={body:{dataset:{chapter:'P.02'}},getElementById:id=>['lessonNav','chapterPagination','lessonProgress','markRead'].includes(id)?null:elements.get(id)||null,querySelectorAll:sel=>sel==='.numeric-exercise'?forms.filter(f=>f.numeric):sel==='.choice-exercise'?forms.filter(f=>!f.numeric):[],createElement:()=>({click(){downloaded++;}})};
 const events=new EventTarget(),ctx={document:doc,location:{search:preview?'?preview=1':''},localStorage:{getItem(){reads++;return null;},setItem(){writes++;}},URLSearchParams,addEventListener:events.addEventListener.bind(events),requestAnimationFrame(){throw Error('unexpected animation');},setTimeout(fn,ms){timers.push({fn,ms});return timers.length;}};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(shared,'assets/lesson.js'),'utf8'),ctx);
 const nativeURL={createObjectURL(){return 'blob:test';},revokeObjectURL(){revoked++;}};
 const api=UI.boot({...ctx,TinyLanguageProject:A,Blob,URL:nativeURL});
 const get=id=>{assert(elements.has(id),id);return elements.get(id);};
 const change=(id,val,event='input')=>{get(id).value=String(val);get(id).dispatchEvent(new Event(event));};
 const click=id=>get(id).click();const flushTimers=()=>{while(timers.length)timers.shift().fn();};return {api,get,click,change,forms,timers,flushTimers,storage:()=>({reads,writes}),download:()=>({downloaded,revoked})};
}
test('native EventTarget UI: synchronous train, current generation, dirty config and recoverable input errors',()=>{
 const h=harness();assert.equal(h.api.state().step,0);assert(h.get('p02Curve').innerHTML.includes('<circle'),'step=0 curve must show point markers');h.click('p02Ten');assert.equal(h.api.state().step,10);assert(h.get('p02Curve').innerHTML.includes('polyline'));h.click('p02Generate');assert(h.get('p02GenerationTrace').innerHTML.includes('<table'));
 h.change('p02Rate','.03');assert(h.get('p02Step').disabled);assert(h.get('p02Results').hidden);assert.equal(h.get('p02GenerationTrace').innerHTML,'');h.click('p02Step');assert.equal(h.api.state().step,10);
 h.change('p02Rate','');h.click('p02Apply');assert.match(h.get('p02Error').textContent,/十进制/);assert.equal(h.api.state().step,10);h.change('p02Rate','.03');h.click('p02Apply');assert.equal(h.api.state().step,0);assert.equal(h.api.state().config.rate,.03);assert.equal(h.api.ledger().gradientAttempts,10);
 h.click('p02Reset');assert.equal(h.api.state().config.rate,.025);h.click('p02Ten');h.click('p02Save');const text=h.get('p02Checkpoint').value,valid=JSON.stringify(h.api.state());h.change('p02Checkpoint','{bad');h.click('p02Load');assert(h.get('p02Error').textContent);assert.equal(JSON.stringify(h.api.state()),valid);h.change('p02Checkpoint',text);h.click('p02Load');assert.equal(h.api.state().step,10);
 h.click('p02Compare');assert.match(h.get('p02Resume').textContent,/完整状态相同=true/);assert.equal(h.api.state().step,10);h.click('p02Generate');h.change('p02Temperature','');assert.equal(h.get('p02GenerationTrace').innerHTML,'');h.click('p02Generate');assert.equal(h.get('p02GenerationTrace').innerHTML,'');assert(h.get('p02Error').textContent);
 h.change('p02Temperature','0');h.click('p02GenerateOne');assert.match(h.get('p02Generation').textContent,/新Token=1/);h.click('p02Diagnose');h.click('p02TaskCompare');assert(h.get('p02Task').innerHTML.includes('LoRA'));assert(h.get('p02Task').innerHTML.includes('<td>10</td>'));assert(h.get('p02TaskLoRA').innerHTML.includes('A/B联合梯度范数'));assert(h.get('p02TaskLoRA').innerHTML.includes('212项全部冻结'));h.click('p02Export');const report=JSON.parse(h.get('p02ReportText').value);assert.equal(report.format,'p02-report-v1');assert.equal(report.observations.task.results.find(r=>r.scope==='lora').adapterState.A.length,1);h.click('p02Download');assert.deepEqual(h.download(),{downloaded:1,revoked:0});assert.equal(h.timers.at(-1).ms,1000);h.flushTimers();assert.deepEqual(h.download(),{downloaded:1,revoked:1});assert.deepEqual(h.storage(),{reads:0,writes:0});
});
test('native UI exposes exactly shared-supported batch choices and trains/resumes batch4 short last batch',()=>{
 const options=html.match(/<select id="p02Batch">([\s\S]*?)<\/select>/)[1];assert.deepEqual([...options.matchAll(/value="(\d+)"/g)].map(m=>Number(m[1])),[1,2,4]);
 const h=harness();h.change('p02Batch','4','change');h.click('p02Apply');h.click('p02Step');assert.equal(h.api.state().step,1);assert.equal(h.api.state().sampler.cursor,4);h.click('p02Save');const saved=h.get('p02Checkpoint').value;h.click('p02Step');const expected=h.api.state();assert.equal(expected.sampler.cursor,6);h.change('p02Checkpoint',saved);h.click('p02Load');h.click('p02Step');assert.deepEqual(h.api.state(),expected);assert.equal(h.api.ledger().gradientAttempts,3);assert.equal(h.api.ledger().trainingTargets,26);
});
test('UI budget at ceiling remains spent after default reset and checkpoint import',()=>{
 const h=harness();h.click('p02Save');const text=h.get('p02Checkpoint').value;for(let i=0;i<2;i++){h.click('p02Sixty');h.click('p02Sixty');h.click('p02Reset');}assert.equal(h.api.ledger().gradientAttempts,240);h.change('p02Checkpoint',text);h.click('p02Load');assert(h.get('p02Step').disabled);assert(h.get('p02Compare').disabled);assert(h.get('p02Diagnose').disabled);assert(h.get('p02TaskCompare').disabled);h.click('p02Step');assert.equal(h.api.state().step,0);
});
test('nine automatic exercises each reject empty/wrong and accept correct; open tenth is self-check only; preview writes zero storage',()=>{
 const h=harness();assert.equal(h.forms.length,9);for(const f of h.forms){const submit=()=>f.dispatchEvent(new Event('submit',{cancelable:true}));if(f.numeric){const input=f.querySelector('input');for(const value of ['','NaN','Infinity','999']){input.value=value;submit();assert.equal(f.feedback.dataset.state,'incorrect',f.id+' '+value);}input.value=f.dataset.answer;submit();assert.equal(f.feedback.dataset.state,'correct',f.id);}else{submit();assert.equal(f.feedback.dataset.state,'incorrect',f.id);const wrong=f.radios.find(x=>x.value!==f.dataset.answer);wrong.checked=true;submit();assert.equal(f.feedback.dataset.state,'incorrect',f.id);wrong.checked=false;f.radios.find(x=>x.value===f.dataset.answer).checked=true;submit();assert.equal(f.feedback.dataset.state,'correct',f.id);}}
 h.click('p02Reflection');assert.match(h.get('p02ReflectionFeedback').textContent,/先写/);h.change('p02ReflectionText','检查动量、下一批、步数与数据身份。');h.click('p02Reflection');assert.match(h.get('p02ReflectionFeedback').textContent,/不自动判定/);assert.deepEqual(h.storage(),{reads:0,writes:0});
 const normal=harness(false);const f=normal.forms[0];f.querySelector('input').value=f.dataset.answer;f.dispatchEvent(new Event('submit',{cancelable:true}));assert(normal.storage().writes>0);
});
test('independent Node project code executes complete train/restore/evaluate/generate loop',()=>{
 const code=html.match(/<pre id="p02-minimal-code"[^>]*><code>([\s\S]*?)<\/code><\/pre>/)[1].replace(/&gt;/g,'>').replace(/&lt;/g,'<').replace(/&amp;/g,'&');
 const out=cp.execFileSync(process.execPath,['-e',code],{cwd:shared,env:{...process.env,LEARNING_LAB_SHARED:shared,P02_CORE:corePath},encoding:'utf8'}),r=JSON.parse(out);assert.equal(r.step,60);assert.equal(r.proof.fullStateEqual,true);near(r.holdout,1.1489334540153835);assert.equal(r.stop,'EOS');assert.equal(r.ledger.gradientAttempts,76);assert.equal(r.adaptation.length,2);const lora=r.adaptation.find(v=>v.method==='lora');assert.equal(lora.parameters,10);near(lora.taskNLL,2.640908390811438);assert.equal(lora.exactMatches,0);
});
test('page/CSS contracts and protected shared dependencies remain intact',()=>{
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);assert(html.includes('data-chapter="P.02"'));assert.equal((html.match(/id="p02-q\d+"/g)||[]).length,10);
 const ui=fs.readFileSync(path.join(author,'assets/tiny-language-model-project.js'),'utf8');assert(!/setInterval|fetch\(/.test(ui));assert.equal((ui.match(/setTimeout\(/g)||[]).length,2);assert(ui.includes('setTimeout(revoke,1000)'));assert(!html.includes('assets/tiny-pretrained.js'));
 for(const [,tag]of html.matchAll(/(<(?:pre|div)[^>]*class="p02-scroll"[^>]*>)/g))assert(tag.includes('tabindex="0"')&&tag.includes('aria-label='));
 const css=fs.readFileSync(path.join(author,'assets/tiny-language-model-project.css'),'utf8');assert(css.includes('1776px'));assert(css.includes('margin-inline:0'));assert(css.includes('focus-visible'));assert.deepEqual(hashes(),beforeHashes);
 const statuses=JSON.parse(fs.readFileSync(path.join(shared,'chapter-status.json'),'utf8'));for(const [,href]of html.matchAll(/href="([^"#:?]+\.html)(?:[?#][^"]*)?"/g)){if(href.startsWith('http')||href==='index.html')continue;assert(Object.values(statuses).some(s=>s.href===href&&s.status==='ready'),'link not ready '+href);}
});
console.log(JSON.stringify({suite:'P.02 independent author tests',passed,default60:{train:.7803122545330992,holdout:1.1489334540153835},sharedSHA256:Object.fromEntries(protectedFiles.map((f,i)=>[f,beforeHashes[i]])),limits:'Native EventTarget DOM contract only; real browser/layout/file download not verified here.'},null,2));
