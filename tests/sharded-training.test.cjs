const test=require('node:test'),assert=require('node:assert/strict'),{ledger}=require('../assets/sharded-training.js'),r=require('../assets/sharded-training-evidence.js');
test('独立持久状态账本',()=>{assert.deepEqual(ledger(),{DDP:480,ZeRO1:360,ZeRO2:300,ZeRO3:240});assert.equal(ledger(1).ZeRO3,480);assert.throws(()=>ledger(4));});
test('实测聚集释放不是静态除卡数',()=>{const x=r.rank_reports[0];assert.deepEqual(x.rows.map(y=>y.parameter_storage_bytes),[60,100,80,60,60,60]);assert.equal(x.rows.at(-1).tracked_persistent_storage_bytes,256);assert.ok(x.profiler_tracked_cpu_peak_bytes>256);assert.ok(x.collectives.some(x=>x.name==='gloo:all_gather'&&x.calls===4));assert.ok(x.collectives.some(x=>x.name==='c10d::_reduce_scatter_base_'&&x.calls===2));});
test('checkpoint完整字段和跨world恢复误差',()=>{assert.deepEqual(r.errors['restore-w2-rank0'],{parameters:0,gradients:0,optimizer:0});for(const values of Object.values(r.errors))for(const e of Object.values(values))assert.ok(e<2e-6);});
test('ZeRO/FSDP2分片动画通过Lesson.attachPlayer驱动并同步各Rank内存与通信总线',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const src=fs.readFileSync(path.join(__dirname,'../assets/sharded-training.js'),'utf8');
 assert.doesNotMatch(src,/\bset(?:Timeout|Interval)\b/);
 class El{constructor(tag='div'){this.tag=tag;this.children=[];this.listeners={};this.value='';this.disabled=false;this.textContent='';this.innerHTML='';this.className='';}append(...n){this.children.push(...n);}setAttribute(){}addEventListener(e,fn){(this.listeners[e]??=[]).push(fn);}fire(e){(this.listeners[e]||[]).forEach(fn=>fn({target:this}));}}
 const ids=['shardLab','shardNext','shardReset','shardWorld','shardZeroMode','shardAnimPanel','shardAnimStages','shardPlayerMount','shardRankVisual','shardOutput','shardEstimate'];
 const nodes=Object.fromEntries(ids.map(id=>[id,new El()]));
 nodes.shardWorld.value='2';nodes.shardZeroMode.value='ZeRO3';
 let playerOpts=null,stopped=0;
 const ctx={ShardedEvidence:r,Lesson:{escape:s=>String(s),attachPlayer(opts){playerOpts=opts;return {play(){},stop(){stopped++;},sync(){},isPlaying:()=>false};}},document:{getElementById:id=>nodes[id],createElement:t=>new El(t)}};
 ctx.globalThis=ctx;
 vm.runInNewContext(src,ctx);
 assert.ok(playerOpts,'attachPlayer should be called');
 assert.equal(playerOpts.stopOnContainer,nodes.shardLab);
 assert.equal(playerOpts.current(),0);assert.equal(playerOpts.total(),5);
 assert.equal(nodes.shardAnimStages.children.length,6);
 assert.match(nodes.shardRankVisual.innerHTML,/本地分片 40B/);
 assert.equal(playerOpts.step(),true);assert.equal(playerOpts.current(),1);
 assert.match(nodes.shardRankVisual.innerHTML,/All-Gather \(Layer 0\)/);
 assert.match(nodes.shardRankVisual.innerHTML,/完整 80B（All-Gather）/);
 playerOpts.step();assert.match(nodes.shardRankVisual.innerHTML,/完整 40B（All-Gather）/);
 playerOpts.step();playerOpts.step();
 assert.match(nodes.shardRankVisual.innerHTML,/Reduce-Scatter/);
 assert.match(nodes.shardRankVisual.innerHTML,/60 B/);
 playerOpts.step();assert.equal(playerOpts.current(),5);assert.equal(nodes.shardNext.disabled,true);
 assert.match(nodes.shardRankVisual.innerHTML,/本地 AdamW 分片更新/);
 nodes.shardZeroMode.value='ZeRO2';nodes.shardZeroMode.fire('change');
 assert.match(nodes.shardRankVisual.innerHTML,/ZeRO-2/);
 assert.equal(JSON.parse(nodes.shardOutput.textContent).phase,'after_optimizer');
 assert.match(playerOpts.describe(4,5), /归约并分片梯度/);
 nodes.shardZeroMode.value='DDP';
 nodes.shardWorld.value='1';
 nodes.shardWorld.fire('change');
 assert.match(nodes.shardRankVisual.innerHTML,/Rank 0/);
 assert.doesNotMatch(nodes.shardRankVisual.innerHTML,/Rank 1|All-Gather|Reduce-Scatter|516/);
 assert.match(playerOpts.describe(4,5),/本地反向/);
 assert.equal(JSON.parse(nodes.shardOutput.textContent).world,2);
 nodes.shardWorld.value='3';
 nodes.shardWorld.fire('change');
 assert.match(playerOpts.describe(4,5),/同步完整梯度/);
 assert.match(nodes.shardRankVisual.innerHTML,/Rank 1/);
 const beforeStop=stopped;nodes.shardReset.fire('click');
 assert.ok(stopped>beforeStop);assert.equal(playerOpts.current(),0);assert.equal(nodes.shardZeroMode.value,'ZeRO3');
});
test('ideal ring per-rank sends separate the selected phase from the whole step',()=>{
  const {sends}=require('../assets/sharded-training.js');
  assert.deepEqual(sends('ZeRO3',2),{phases:[0,40,20,0,120,0],total:180});
  assert.deepEqual(sends('DDP',2),{phases:[0,0,0,0,120,0],total:120});
  for(const mode of ['ZeRO1','ZeRO2'])assert.deepEqual(sends(mode,2),{phases:[0,0,0,0,60,60],total:120});
  for(const mode of ['DDP','ZeRO1','ZeRO2','ZeRO3']){
    assert.deepEqual(sends(mode,1),{phases:[0,0,0,0,0,0],total:0});
    for(const w of [2,3,5,6])assert.equal(sends(mode,w).total,(mode==='ZeRO3'?360:240)*(w-1)/w);
  }
});
