'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Core=require('../assets/decoder-core.js'),K=require('../assets/kv-cache.js'),Lesson=require('../assets/lesson.js');
const close=(a,b,e=K.TOLERANCE)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=e,`${a} != ${b}`);
const nearVector=(a,b)=>{assert.equal(a.length,b.length);a.forEach((x,i)=>close(x,b[i]));};
const model=K.frozenModel(),snapshot=JSON.stringify(model);
assert.ok(Object.isFrozen(model));assert.ok(Object.isFrozen(model.lmHead[0]));assert.ok(Object.isFrozen(model.norm1.gamma));
assert.throws(()=>{model.embedding[0][0]=99;},TypeError);
let comparisons=0,maxError=0;
for(const seq of [[0,1,2,3,5],[0,1,1,1,1,1],[0,4,2,4,3,2,1,5],Array.from({length:32},(_,i)=>i%6)]){
 for(const split of [1,Math.min(3,seq.length)]){
  let prefix=seq.slice(0,split),out=K.prefill(prefix,model),full=Core.forward(prefix,model);
  assert.deepEqual(out.cache.keys,full.stages.k);assert.deepEqual(out.cache.values,full.stages.v);
  nearVector(out.logits,full.logits.at(-1));assert.equal(out.trace.projectedRows,split);
  for(const token of seq.slice(split)){
   const old=JSON.stringify(out.cache),oldCache=out.cache,plan=K.prepareDecode(token,out.cache,model,{prefix});
   assert.equal(JSON.stringify(oldCache),old);assert.equal(plan.nextCache.tokenIds.length,prefix.length+1);
   assert.equal(plan.projected.position,prefix.length);assert.equal(plan.projected.q.length,4);
   assert.deepEqual(plan.nextCache.keys.slice(0,-1),oldCache.keys);
   out=K.finishDecode(plan,model);prefix=[...prefix,token];full=Core.forward(prefix,model);
   nearVector(out.hidden,full.hidden.at(-1));nearVector(out.logits,full.logits.at(-1));nearVector(out.probabilities,full.probabilities.at(-1));
   const comparison=K.compare(out,prefix,model);assert.ok(comparison.equivalent);maxError=Math.max(maxError,comparison.error);comparisons++;
   assert.equal(out.trace.projectedRows,1);assert.equal(out.trace.writtenPairs,1);assert.equal(out.trace.attentionPairs,prefix.length);
   close(out.trace.weights.reduce((s,x)=>s+x,0),1);assert.equal(out.trace.weights.length,prefix.length);
   assert.deepEqual(out.cache.keys,full.stages.k);assert.deepEqual(out.cache.values,full.stages.v);
  }
 }
}
assert.equal(JSON.stringify(model),snapshot);
// A true incremental step must not call whole-sequence forward and all projections have one input row.
const initial=K.prefill([0,1,2],model),normalForward=Core.forward,normalMatmul=Core.matmul,rows=[];
try{Core.forward=()=>{throw new Error('unexpected full forward during incremental step');};Core.matmul=(a,b)=>{rows.push(a.length);return normalMatmul(a,b);};const out=K.decode(3,initial.cache,model);assert.equal(out.cache.tokenIds.length,4);assert.ok(rows.length>=8&&rows.every(n=>n===1));}finally{Core.forward=normalForward;Core.matmul=normalMatmul;}
assert.throws(()=>K.prepareDecode(3,initial.cache,model,{position:0}),/位置错位/);
assert.throws(()=>K.prepareDecode(3,initial.cache,model,{prefix:[0,1,4]}),/前缀改变/);
const changed=Core.createModel();changed.wK[0][0]+=.1;assert.throws(()=>K.decode(3,initial.cache,changed),/参数或配置改变/);
const headChanged=Core.createModel();headChanged.lmHead[0][0]+=.1;assert.throws(()=>K.decode(3,initial.cache,headChanged),/参数或配置改变/);
const prepared=K.prepareDecode(3,initial.cache,model);assert.throws(()=>K.finishDecode(prepared,changed),/计算途中参数改变/);
assert.throws(()=>K.decode(3,{...initial.cache,mask:'bidirectional'},model),/Mask/);
assert.throws(()=>K.decode(3,{...initial.cache,positions:[0,1,1]},model),/位置元数据/);
assert.throws(()=>K.decode(3,{...initial.cache,keys:[[1,2]]},model),/形状/);
for(const id of [-1,6,1.5,NaN])assert.throws(()=>K.decode(id,initial.cache,model),/Token ID/);
assert.throws(()=>K.prefill([],model),RangeError);
assert.throws(()=>K.prefill(Array(33).fill(0),model),RangeError);
const fullCache=K.prefill(Array(32).fill(1),model);assert.equal(fullCache.cache.keys.length,32);assert.throws(()=>K.decode(1,fullCache.cache,model),/上限/);
const repeat=K.prefill([1,1],model);assert.notDeepEqual(repeat.cache.keys[0],repeat.cache.keys[1]);
assert.equal(K.diagnoseFault('none',model).error,0);
assert.ok(K.diagnoseFault('position',model).error>1);
assert.ok(K.diagnoseFault('prefix',model).error>.01);
// Capacity fixtures use independent integer reference values, including exact rounding boundaries.
const small={layers:2,batch:1,tokens:3,kvHeads:2,headDim:4,bytesPerElement:2};
assert.equal(K.estimateKV(small).bytes,192n);assert.equal(K.estimateKV(small).elements,96n);assert.equal(K.estimateKV(small).bytesPerToken,64n);
assert.equal(K.maxCacheTokens(191n,small),2n);assert.equal(K.maxCacheTokens(192n,small),3n);assert.equal(K.maxCacheTokens(0n,small),0n);
const config={layers:32,batch:1,tokens:4096,kvHeads:32,headDim:128,bytesPerElement:2};
assert.equal(K.estimateKV(config).bytes,2147483648n);assert.equal(K.maxCacheTokens(4294967296n,config),8192n);
assert.equal(K.estimateKV({...config,kvHeads:8}).bytes,536870912n);
assert.equal(K.estimateKV({...config,tokens:0}).bytes,0n);
assert.equal(K.estimateKV({...small,tokens:Number.MAX_SAFE_INTEGER}).bytes,BigInt(Number.MAX_SAFE_INTEGER)*64n);
for(const invalid of [{tokens:-1},{layers:0},{batch:1.5},{kvHeads:NaN},{bytesPerElement:0},{headDim:Infinity},{tokens:Number.MAX_SAFE_INTEGER+1}])assert.throws(()=>K.estimateKV({...small,...invalid}),RangeError);
assert.throws(()=>K.maxCacheTokens(-1n,small),RangeError);assert.throws(()=>K.maxCacheTokens(192,small),RangeError);
assert.equal(Lesson.checkNumber('',192).correct,false);assert.equal(Lesson.checkNumber('NaN',192).correct,false);assert.equal(Lesson.checkNumber('96',192).correct,false);assert.equal(Lesson.checkNumber('192',192).correct,true);
const html=fs.readFileSync(path.join(__dirname,'../kv-cache.html'),'utf8');
for(const id of ['cacheNext','cacheReset','cachePrompt','cacheToken','cacheFault','cacheLayers','cacheCapacity','cacheAnimPanel','cacheAnimStages','cachePlayerMount','cacheAnimVisual','cache-first-token','cache-position-exercise','cache-bytes-exercise','cache-validity-exercise','cache-read-exercise'])assert.ok(html.includes(`id="${id}"`));
assert.ok(html.includes('context-instructions.html'));assert.ok(html.includes('llm-evaluation.html?part=extended#extended'));
// Verify Prefill + Decode KV Cache vs full-recompute animation player wiring and real ops savings.
{
 const vm=require('node:vm');
 const src=fs.readFileSync(path.join(__dirname,'../assets/kv-cache.js'),'utf8');
 assert.doesNotMatch(src,/\bset(?:Timeout|Interval)\b/);
 const ids=['cacheOffset','cacheOffsetReset','cacheOffsetValue','cacheOffsetResult','cacheOffsetAnswer','cacheOffsetTry','cacheLab','cachePrompt','cacheToken','cacheNext','cacheReset','cachePhase','cacheActionError','cacheLimit','cacheCurrent','cacheLength','cacheShape','cacheNumericBytes','cacheReadWrite','cacheQuery','cacheVectors','cacheResultTitle','cacheError','cacheLogits','cacheHistory','cacheWork','cacheFault','cacheFaultGuard','cacheFaultSummary','cacheFaultLogits','cacheEstimate','cacheLayers','cacheBatch','cacheTokens','cacheHeads','cacheDim','cacheBytes','cacheBudget','cacheCapacityReset','cacheCapacity','cacheCapacityLimit','cacheCapacityError','cacheAnimPanel','cacheAnimStages','cachePlayerMount','cacheAnimVisual'];
 const nodes=Object.fromEntries(ids.map(id=>[id,{id,value:'',disabled:false,innerHTML:'',textContent:'',listeners:{},addEventListener(t,fn){(this.listeners[t]??=[]).push(fn);},fire(t){(this.listeners[t]||[]).forEach(fn=>fn({preventDefault(){},target:this}));}}]));
 nodes.cacheOffset.value='0';nodes.cachePrompt.value='0,1,2';nodes.cacheToken.value='3';nodes.cacheFault.value='none';
 Object.assign(nodes.cacheLayers,{value:'32'});Object.assign(nodes.cacheBatch,{value:'1'});Object.assign(nodes.cacheTokens,{value:'4096'});Object.assign(nodes.cacheHeads,{value:'32'});Object.assign(nodes.cacheDim,{value:'128'});Object.assign(nodes.cacheBytes,{value:'2'});Object.assign(nodes.cacheBudget,{value:'4'});
 let playerOpts=null,stopped=0;
 const ctx={DecoderCore:Core,Lesson:{escape:Lesson.escape,attachPlayer(opts){playerOpts=opts;return {play(){},stop(){stopped++;},sync(){},isPlaying:()=>false};}},document:{getElementById:id=>nodes[id]}};
 ctx.globalThis=ctx;
 vm.runInNewContext(src,ctx);
 for (let offset=0;offset<=3;offset++) {
   nodes.cacheOffset.value=String(offset);nodes.cacheOffset.fire('input');
   const rows=K.chunkMask(offset);
   for (let i=0;i<3;i++) assert.deepEqual(rows[i],Array(1+i+offset).fill(true).concat(Array(5-i-offset).fill(false)));
   assert.equal((nodes.cacheOffsetTry.innerHTML.match(/✓/g)||[]).length,6+3*offset);
 }
 nodes.cacheOffsetReset.fire('click');
 assert.match(nodes.cacheOffsetResult.textContent,/1、2、3/);
 assert.ok(playerOpts,'attachPlayer should be called');
 assert.equal(playerOpts.stopOnContainer,nodes.cacheLab);
 assert.equal(playerOpts.current(),0);assert.equal(playerOpts.total(),13);
 assert.match(nodes.cacheAnimStages.innerHTML,/Prefill 整段写入/);
 assert.equal(playerOpts.step(),true);assert.equal(String(nodes.cacheLength.textContent),'3');
 while(playerOpts.current()<playerOpts.total())playerOpts.step();
 assert.equal(playerOpts.current(),13);assert.equal(String(nodes.cacheLength.textContent),'7');
 assert.match(nodes.cacheAnimVisual.innerHTML,/kv-cell-recompute/);
 assert.match(nodes.cacheAnimVisual.innerHTML,/kv-cell-reused/);
 assert.match(nodes.cacheAnimVisual.innerHTML,/已省去 18 行 Q\/K\/V 投影/);
 assert.match(nodes.cacheAnimVisual.innerHTML,/最大 logits 误差/);
 const beforeStop=stopped;nodes.cacheReset.fire('click');
 assert.ok(stopped>beforeStop);assert.equal(playerOpts.current(),0);assert.equal(String(nodes.cacheLength.textContent),'0');
}
console.log(JSON.stringify({test:'kv-cache',incrementalComparisons:comparisons,maxLogitError:maxError,tolerance:K.TOLERANCE,positionFaultError:K.diagnoseFault('position',model).error,prefixFaultError:K.diagnoseFault('prefix',model).error,defaultBytes:K.estimateKV(config).bytes.toString(),capacityTokensAt4GiB:K.maxCacheTokens(4294967296n,config).toString()},null,2));
