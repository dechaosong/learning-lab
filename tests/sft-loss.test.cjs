'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const S=require('../assets/sft-loss.js'),C=require('../assets/decoder-core.js'),P=require('../assets/pretraining-core.js'),L=require('../assets/lesson.js');
const m=S.base(),initial=P.weights(m),batch=S.build();
assert.deepEqual(batch.targets,[[null,null,3,5,null,null,null],[null,null,1,3,5,null,null]]);
assert.equal(S.evaluate(m,batch).count,5);
{
 const masked=S.build(S.TRAIN,{fault:'prompt'});
 assert.deepEqual(masked.targets,batch.targets);
 assert.notDeepEqual(masked.keyMasks,batch.keyMasks);
 const embeddingNorm=b=>Math.hypot(...S.gradient(m,b).gradient.filter((_,i)=>P.paths[i][0]==='embedding'&&P.paths[i][1]===2));
 assert.ok(Math.abs(embeddingNorm(batch)-.06823047714628)<1e-12);
 assert.ok(Math.abs(embeddingNorm(masked)-.05040757596420)<1e-12);
 const direct=S.evaluate(m,batch).rows.filter(row=>row.sample===0&&row.nll!==null);
 assert.deepEqual(direct.map(row=>[row.t,row.targetPos,row.target]),[[2,3,3],[3,4,5]]);
}
assert.equal(S.evaluate(m,S.build(S.TRAIN,{eos:false})).count,3);
assert.equal(S.evaluate(m,S.build(S.TRAIN,{mode:'full'})).count,9);
assert.deepEqual(S.build(S.TRAIN,{owner:'model'}).targets,S.build(S.TRAIN,{owner:'dataset'}).targets);
assert.deepEqual(S.build(S.TRAIN,{owner:'double'}).targets[0],[null,3,5,null,null,null]);
assert.ok(S.evaluate(m,S.build(S.TRAIN,{fault:'padding'})).count>5);
assert.equal(S.evaluate(m,S.build(S.TRAIN,{fault:'ignore'})).count,14);
// Unpadded DecoderCore forward is independent of the SFT numeric path and tape.
let sum=0;for(const s of S.TRAIN){const f=C.forward(s.ids.slice(0,-1),m);for(let j=s.start;j<s.ids.length;j++)sum-=Math.log(f.probabilities[j-1][s.ids[j]]);}
assert.ok(Math.abs(S.evaluate(m,batch).loss-sum/5)<1e-13);
const noPadDocs=S.TRAIN.map(s=>s.ids),noPadTargets=S.TRAIN.map(s=>s.ids.slice(1).map((y,i)=>i+1>=s.start?y:null));
assert.deepEqual(P.gradients(m,noPadDocs,{targets:noPadTargets}).gradient,S.gradient(m,batch).gradient);
let configurations=0,maxForwardError=0;
for(const mode of ['response','full'])for(const owner of ['model','dataset','double'])for(const fault of ['none','ignore','padding','prompt'])for(const eos of [true,false])for(const reduction of ['token','sample']){
  const b=S.build(S.TRAIN,{mode,owner,fault,eos,reduction}),f=S.evaluate(m,b),g=S.gradient(m,b);
  assert.equal(f.count,g.count);const error=Math.abs(f.loss-g.loss);maxForwardError=Math.max(error,maxForwardError);assert.ok(error<2e-12);configurations++;
}
let entries=0,maxGradientError=0;
for(const cfg of [{},{reduction:'sample'},{fault:'prompt'},{owner:'double'},{fault:'ignore'},{fault:'padding',eos:false}]){
  const b=S.build(S.TRAIN,cfg),g=S.gradient(m,b).gradient,eps=1e-5;
  for(let i=0;i<212;i++){const plus=initial.slice(),minus=initial.slice();plus[i]+=eps;minus[i]-=eps;
    const fd=(S.evaluate(P.withWeights(m,plus),b).loss-S.evaluate(P.withWeights(m,minus),b).loss)/(2*eps),error=Math.abs(fd-g[i]);maxGradientError=Math.max(maxGradientError,error);assert.ok(error<2e-6,`${JSON.stringify(cfg)} parameter ${i}: ${error}`);entries++;}
}
const g=S.gradient(m,batch),promptNorm=Math.hypot(...g.gradient.filter((_,i)=>P.paths[i][0]==='embedding'&&P.paths[i][1]===2));assert.ok(promptNorm>0.001);
const zero=S.build();zero.targets.forEach(row=>row.fill(null));zero.records.forEach((r,i)=>r.targets=zero.targets[i]);assert.equal(S.evaluate(m,zero).loss,null);assert.equal(S.gradient(m,zero).loss,null);assert.deepEqual(S.gradient(m,zero).gradient,Array(212).fill(0));assert.throws(()=>S.step(m,zero,.03),/没有有效/);
const mixed=S.build(S.TRAIN,{reduction:'sample'});mixed.targets[0].fill(null);assert.ok(Math.abs(S.evaluate(m,mixed).loss-S.gradient(m,mixed).loss)<1e-12);
const one=S.step(m,batch,.03);assert.ok(one.after<one.before);assert.ok(one.maxDelta>0);assert.deepEqual(P.weights(m),initial);
const loop=n=>{let state=S.base();for(let i=0;i<n;i++)state=S.step(state,batch,.03).model;return state;};assert.deepEqual(loop(5),loop(5));
for(const rate of [NaN,Infinity,-1,0,.51])assert.throws(()=>S.step(m,batch,rate));
for(const cfg of [{mode:'bad'},{owner:'bad'},{fault:'bad'},{eos:1},{reduction:'bad'}])assert.throws(()=>S.build(S.TRAIN,cfg));
for(const samples of [[],[null],[{ids:[0,9,5],start:1}],[{ids:[0,1,5],start:3}]])assert.throws(()=>S.build(samples));
assert.throws(()=>P.gradients(m,noPadDocs,{targets:[[3],[4]]}));assert.throws(()=>P.gradients(m,noPadDocs,{keyMasks:[[false],[true]]}));
const html=fs.readFileSync(require('node:path').join(__dirname,'../sft-loss.html'),'utf8');
const numeric=[...html.matchAll(/<form class="numeric-exercise"[^>]*data-answer="([^"]+)"/g)].map(x=>Number(x[1]));
const expected=[5,Math.log(40)/5,(Math.log(8)/2+Math.log(5)/3)/2,-.3/5,.2-.1*(-.06)];assert.equal(numeric.length,expected.length);
numeric.forEach((v,i)=>{assert.ok(Math.abs(v-expected[i])<1e-8);assert.equal(L.checkNumber(String(expected[i]),v,.001,0).correct,true);for(const bad of ['', 'NaN','Infinity','0x10',String(v+1)])assert.equal(L.checkNumber(bad,v,.001,0).correct,false);});
assert.equal((html.match(/class="choice-exercise"/g)||[]).length,3);
// Regression: step=0 renders visible circles and parameter update preserves reveal progress.
{const vm=require('node:vm'),path=require('node:path');
 const ids=['sftMode','sftOwner','sftFault','sftEOS','sftReduction','sftSample','sftNext','sftReveal','sftStep','sftFive','sftReset','sftRate','sftError','sftContract','sftRaw','sftTokens','sftRows','sftPartial','sftMask','sftMean','sftDiagnosis','sftGrad','sftMetrics','sftUpdate','sftChart'];
 const nodes=Object.fromEntries(ids.map(id=>[id,{id,value:'',checked:true,disabled:false,innerHTML:'',textContent:'',listeners:{},addEventListener(t,fn){(this.listeners[t]??=[]).push(fn);},fire(t){for(const fn of this.listeners[t]||[])fn();}}]));
 nodes.sftMode.value='response';nodes.sftOwner.value='model';nodes.sftFault.value='none';nodes.sftEOS.checked=true;nodes.sftReduction.value='token';nodes.sftSample.value='0';nodes.sftRate.value='0.03';
 const ctx={DecoderCore:C,PretrainingCore:P,TinyPretrained:require('../assets/tiny-pretrained.js'),document:{getElementById:id=>nodes[id]}};ctx.globalThis=ctx;
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../assets/sft-loss.js'),'utf8'),ctx);
 assert.equal((nodes.sftChart.innerHTML.match(/<circle /g)||[]).length,3);
 nodes.sftReveal.fire('click');assert.match(nodes.sftPartial.textContent,/逐位置 7\/7/);
 nodes.sftStep.fire('click');assert.match(nodes.sftPartial.textContent,/逐位置 7\/7/);
}
// Verify SFT label-shift & -100 mask spotlight player wiring without raw timers.
{const vm=require('node:vm'),path=require('node:path');
 const src=fs.readFileSync(path.join(__dirname,'../assets/sft-loss.js'),'utf8');
 assert.doesNotMatch(src,/\bset(?:Timeout|Interval)\b/);
 const ids=['sftLab','sftMode','sftOwner','sftFault','sftEOS','sftReduction','sftSample','sftNext','sftReveal','sftStep','sftFive','sftReset','sftRate','sftError','sftContract','sftRaw','sftTokens','sftRows','sftPartial','sftMask','sftMean','sftDiagnosis','sftGrad','sftMetrics','sftUpdate','sftChart','sftAnimPanel','sftAnimStages','sftPlayerMount','sftAnimSpotlight'];
 const nodes=Object.fromEntries(ids.map(id=>[id,{id,value:'',checked:true,disabled:false,innerHTML:'',textContent:'',listeners:{},addEventListener(t,fn){(this.listeners[t]??=[]).push(fn);},fire(t){for(const fn of this.listeners[t]||[])fn({target:this});}}]));
 nodes.sftMode.value='response';nodes.sftOwner.value='model';nodes.sftFault.value='none';nodes.sftEOS.checked=true;nodes.sftReduction.value='token';nodes.sftSample.value='0';nodes.sftRate.value='0.03';
 let playerOpts=null,stopped=0;
 const ctx={DecoderCore:C,PretrainingCore:P,TinyPretrained:require('../assets/tiny-pretrained.js'),Lesson:{attachPlayer(opts){playerOpts=opts;return {play(){},stop(){stopped++;},sync(){},isPlaying:()=>false};}},document:{getElementById:id=>nodes[id]}};ctx.globalThis=ctx;
 vm.runInNewContext(src,ctx);
 assert.ok(playerOpts,'attachPlayer should be called');
 assert.equal(playerOpts.stopOnContainer,nodes.sftLab);
 assert.equal(playerOpts.current(),0);assert.equal(playerOpts.total(),7);
 assert.match(nodes.sftAnimStages.innerHTML,/Prompt 区域 mask=0 忽略/);
 assert.equal(playerOpts.step(),true);assert.match(nodes.sftAnimSpotlight.innerHTML,/mask=0.*−100/);
 playerOpts.step();playerOpts.step();
 assert.match(nodes.sftAnimSpotlight.innerHTML,/Prompt 末位预测首答/);
 assert.match(nodes.sftAnimSpotlight.innerHTML,/pos 3「猫」/);
 while(playerOpts.current()<playerOpts.total())playerOpts.step();
 assert.equal(playerOpts.current(),7);
 assert.match(nodes.sftAnimSpotlight.innerHTML,/最终有效 Token 分母（整批）= 5/);
 const stopsBefore=stopped;nodes.sftOwner.value='double';nodes.sftOwner.fire('change');
 assert.ok(stopped>stopsBefore);assert.equal(playerOpts.current(),0);assert.equal(playerOpts.total(),6);
 playerOpts.step();assert.match(nodes.sftAnimSpotlight.innerHTML,/shift\(\+2\)/);
 playerOpts.step();
 assert.match(nodes.sftAnimSpotlight.innerHTML,/logits\[1\].*首答提前一个位置.*目标 pos 3/);
 nodes.sftNext.fire('click');
 assert.match(nodes.sftAnimSpotlight.innerHTML,/logits\[2\].*目标 pos 4/);
 assert.doesNotMatch(nodes.sftAnimSpotlight.innerHTML,/Prompt 末位预测首答/);
}
console.log(JSON.stringify({test:'sft-loss',configurations,gradientEntries:entries,maxForwardError,maxGradientError,promptEmbeddingNorm:promptNorm,defaultLoss:g.loss,oneStepLoss:one.after,exercises:8},null,2));
