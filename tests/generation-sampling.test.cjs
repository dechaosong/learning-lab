'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const g=require('../assets/generation-sampling.js');
const near=(a,b,tol=1e-12)=>assert.ok(Math.abs(a-b)<=tol,`${a} != ${b}`);
const vec=(a,b)=>{assert.equal(a.length,b.length);a.forEach((x,i)=>near(x,b[i]));};
const log=xs=>xs.map(x=>x===0?-Infinity:Math.log(x));
// Independent rational references, not a second implementation of softmax/truncation.
vec(g.policy(log([.8,.2]),{temperature:.5}).final,[16/17,1/17]);
vec(g.policy(log([.8,.2]),{temperature:2}).final,[2/3,1/3]);
vec(g.policy([0,0,0],{temperature:3}).final,[1/3,1/3,1/3]);
vec(g.policy(log([.4,.3,.15,.1,.04,.01]),{topK:2}).final,[4/7,3/7,0,0,0,0]);
vec(g.policy(log([.4,.3,.15,.1,.04,.01]),{topP:.8}).final,[8/17,6/17,3/17,0,0,0]);
const both=g.policy(log([.4,.3,.15,.1,.04,.01]),{topK:2,topP:.5});assert.deepEqual(both.keptP,[0]);vec(both.final,[1,0,0,0,0,0]);
// With no top-k, the same p=.5 retains two candidates. Filtering order is observable.
vec(g.policy(log([.4,.3,.15,.1,.04,.01]),{topP:.5}).final,[4/7,3/7,0,0,0,0]);
vec(g.policy(log([.5,.25,.25]),{topP:.5}).final,[1,0,0]);
// Top-p ULP boundary regression: row 3 ([.01,.02,.02,.20,.65,.10]) and row 0 ([.02,.02,.60,.25,.08,.03]).
assert.deepEqual(g.policy(g.conditional([3]).logits,{topP:.65}).keptP,[4]);
assert.deepEqual(g.policy(g.conditional([3]).logits,{topP:.85}).keptP,[4,3]);
assert.deepEqual(g.policy(g.conditional([3]).logits,{topP:.95}).keptP,[4,3,5]);
assert.deepEqual(g.policy(g.conditional([0]).logits,{topP:.93}).keptP,[2,3,4]);
vec(g.policy(log([.4,.3,.3]),{topK:2}).final,[4/7,3/7,0]);
// Boundary handling: exact tie IDs, T=0, k>=vocab, tiny p and masked zero probability.
const zero=g.policy([2,2,1],{temperature:0});assert.equal(zero.greedy,true);assert.equal(zero.chosen,0);vec(zero.final,[1,0,0]);
vec(g.policy([2,2,1],{mode:'greedy',temperature:2,topK:3,topP:.9}).final,[1,0,0]);
vec(g.policy(log([.5,.3,.2]),{topK:100,topP:1}).final,[.5,.3,.2]);
vec(g.policy(log([.5,.3,.2]),{topP:Number.MIN_VALUE}).final,[1,0,0]);
vec(g.policy([1000,-1000],{temperature:Number.MIN_VALUE}).final,[1,0]);
vec(g.policy([-Infinity,0,-Infinity]).final,[0,1,0]);
assert.throws(()=>g.policy([-Infinity,-Infinity]),/至少一个/);
for(const temperature of [-1,NaN,Infinity])assert.throws(()=>g.policy([1,2],{temperature}));
for(const topP of [0,-.1,1.1,NaN])assert.throws(()=>g.policy([1,2],{topP}));
for(const topK of [-1,.5,NaN])assert.throws(()=>g.policy([1,2],{topK}));
assert.throws(()=>g.softmax([1,2],0));assert.throws(()=>g.softmax([1,NaN]));assert.throws(()=>g.softmax([Infinity]));
// CDF uses left-closed/right-open intervals and skips zero-probability IDs.
assert.equal(g.sample([.25,.5,.25],0),0);assert.equal(g.sample([.25,.5,.25],.25),1);assert.equal(g.sample([.25,.5,.25],.75),2);assert.equal(g.sample([0,1,0],0),1);
assert.equal(g.sample([0,.4,.6,0],1-Number.EPSILON),2);assert.equal(g.sample([4/7,3/7],.72),1);
for(const u of [-.1,1,NaN,Infinity])assert.throws(()=>g.sample([.5,.5],u));assert.throws(()=>g.sample([.2,.2],.1));
// Equally spaced uniform quantiles give exact counts for rational interval widths.
const counts=[0,0,0];for(let i=0;i<100;i++)counts[g.sample([.2,.3,.5],(i+.5)/100)]++;assert.deepEqual(counts,[20,30,50]);
// Published arithmetic contract checked with BigInt, independent of Math.imul overflow.
const rng=g.seededRandom(42);let state=42n;for(let i=0;i<10;i++){state=(1664525n*state+1013904223n)%(2n**32n);near(rng(),Number(state)/4294967296,0);}
for(const seed of [-1,4294967296,.2,NaN])assert.throws(()=>g.seededRandom(seed));
const opts={scenario:'normal',mode:'sample',temperature:1,topK:0,topP:1,seed:42,maxNewTokens:6};
const out=g.generate(opts);assert.deepEqual(out.tokens,[0,2,4,5]);assert.equal(out.reason,'EOS');assert.deepEqual(out,g.generate(opts));
vec(out.trace.map(r=>r.baseProbability),[.4,.6,.7,.9]);near(Math.exp(out.modelLogProbability),.1512);near(out.samplingLogProbability,out.modelLogProbability);
vec(out.trace.map(r=>r.u),[.2523451747838408,.08812504541128874,.5772811982315034,.22255426598712802]);
const short=g.generate({...opts,maxNewTokens:2});assert.deepEqual(short.tokens,[0,2]);assert.equal(short.reason,'max_new_tokens');
assert.equal(g.generate({...opts,maxNewTokens:4}).reason,'EOS');
const greedy=g.generate({...opts,mode:'greedy'});assert.deepEqual(greedy.tokens,[0,2,4,5]);assert.ok(greedy.trace.every(r=>r.u===null&&r.samplingProbability===1));near(greedy.samplingLogProbability,0);
const loop=g.generate({...opts,scenario:'loop',mode:'greedy',maxNewTokens:5});assert.deepEqual(loop.tokens,[2,2,2,2,2]);assert.equal(loop.reason,'max_new_tokens');
assert.throws(()=>g.generate({...opts,maxNewTokens:0}));assert.throws(()=>g.conditional([5]));assert.throws(()=>g.conditional([99]));
// Conditional source changes after each actual token and returns copies.
near(g.conditional([0]).probabilities[2],.6);near(g.conditional([1]).probabilities[3],.6);const copy=g.conditional([]);copy.probabilities[0]=9;near(g.conditional([]).probabilities[0],.4);
for(const scenario of ['normal','loop'])for(const prefix of [[],[0],[1],[2],[3],[4]])for(const temperature of [0,.25,1,2.5])for(const topK of [0,1,2,6])for(const topP of [.05,.5,.8,1]){
 const d=g.policy(g.conditional(prefix,scenario).logits,{temperature,topK,topP});near(d.final.reduce((s,p)=>s+p,0),1);assert.ok(d.final.some(p=>p>0));assert.ok(d.final.every(p=>Number.isFinite(p)&&p>=0));
}
// Exact two-level path enumeration: AX=.30, AY=.30, BX=.36, BY=.04.
const beam=g.beamExample(2);assert.deepEqual(beam.survivors.map(x=>x.path.join('')),['BX','AX']);near(beam.survivors[0].probability,.36);near(beam.survivors[0].logProbability,Math.log(.36));assert.deepEqual(g.beamExample(1).survivors[0].path,['A','X']);
const lesson=require('../assets/lesson.js');assert.equal(lesson.checkNumber('',4/7).correct,false);assert.equal(lesson.checkNumber('NaN',4/7).correct,false);assert.equal(lesson.checkNumber('0.4',4/7).correct,false);assert.equal(lesson.checkNumber('0.571429',4/7).correct,true);
// Static integration checks, independent of a browser or shared-file mutation.
const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'generation-sampling.html'),'utf8'),js=fs.readFileSync(path.join(root,'assets/generation-sampling.js'),'utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]),idSet=new Set(ids);assert.equal(ids.length,idSet.size);
for(const [,id]of js.matchAll(/\$\('([^']+)'\)/g))assert.ok(idSet.has(id),'Missing control '+id);
for(const [,ref]of html.matchAll(/(?:href|src)="([^"]+)"/g)){
 if(/^https?:/.test(ref))continue;const [file,hash]=ref.split('#'),filename=file.split('?')[0];
 if(!filename){assert.ok(idSet.has(hash),'Missing anchor '+hash);continue;}
 assert.ok(fs.existsSync(path.join(root,filename)),'Missing local link '+ref);
 if(hash){const target=fs.readFileSync(path.join(root,filename),'utf8');assert.ok(target.includes('id="'+hash+'"'),'Missing cross-page anchor '+ref);}
}
assert.equal((html.match(/class="(?:numeric|choice)-exercise"/g)||[]).length,6);
console.log('generation-sampling: temperature, truncation order, CDF, RNG, EOS/budget, repeatability, beam, inputs and static integration passed');

const replay=require('../assets/generation-budget-data.js');
const six=require('../assets/inference-foundations-evidence.js').main.generation;
const {score}=require('../assets/generation-budget.js');
assert.equal(replay.model_digest,six.model_digest);
assert.equal(replay.trials.length,18);
for (const [i,r] of replay.trials.entries()){
 const ref=replay.expected[r.template], original=six.trials[i];
 assert.deepEqual([r.template,r.mode,r.seed],[original.template,original.mode,original.seed]);
 assert.deepEqual(ref,[...Array.from({length:7},(_,j)=>2+(2+(j+1)*Number(r.template.at(-1)))%8),1]);
 const a=score(r.outputs,ref,6), b=score(r.outputs,ref,8);
 assert.deepEqual(a.ids,original.outputs);
 assert.equal(a.timing,'预算截断');assert.equal(a.exact,false);
 assert.equal(b.timing,'按时');assert.equal(b.ids.length,8);
 const hit=r.mode==='sample'&&r.seed===3&&r.template==='start2-step1';
 assert.equal(a.prefix,hit);assert.equal(b.exact,hit);
}
assert.equal(score([5,1,7],[5,6,1],3).timing,'提前');
assert.equal(score([5,6,7],[5,6,1],3).timing,'到期未停');
const boundary=g.policy(g.conditional([0]).logits).final;
assert.equal(boundary[0],0.020000000000000007);
assert.equal(g.sample(boundary,.02),0);assert.equal(g.sample(boundary,boundary[0]),1);
