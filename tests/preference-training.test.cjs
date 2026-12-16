const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const core=require('../assets/preference-training.js'),data=require('../assets/preference-training-evidence.js'),root=path.resolve(__dirname,'..');
test('all real DPO pair objectives independently rederive, mean changes the length-weighted target',()=>{
 for(const t of data.dpo.trials)for(const split of ['train','validation','test'])for(const row of t[split].records)assert.ok(Math.abs(core.pair(row).loss-row.loss)<1e-6);
 const r=data.dpo.trials[1].train.records[0];assert.ok(Math.abs(core.pair(r).delta-2.033047)<1e-5);assert.notEqual(core.pair(r).loss,core.pair(r,.1,'mean').loss);
});
test('annotation disagreement and cache identities cannot silently become training permission',()=>{
 assert.equal(core.annotation('chosen','rejected').train,false);assert.equal(core.annotation('tie','tie').train,false);assert.equal(core.annotation('rejected','rejected').label,'rejected');
 for(const key of Object.keys(data.dpo.cache_fault_rejections)){assert.equal(core.cacheCheck(data.dpo.reference_binding,key).valid,false);assert.equal(data.dpo.cache_fault_rejections[key],true);}
});
test('I06 ledger includes scalar Adam steps without confusing storage and profiler peak',()=>{
 assert.equal(data.memory.parameters,69248);assert.equal(core.memory(data.memory,2,false).predicted,16*69248+100);assert.equal(core.memory(data.memory,2,true).gap,100);assert.equal(core.memory(data.memory,0,true).gap,0);
 assert.equal(data.memory.baseline_profiler_tracked_cpu_peak,data.memory.checkpoint_profiler_tracked_cpu_peak);assert.equal(data.memory.cuda.measured,false);assert.equal(data.memory.cuda.allocated,null);
});
test('actual UI handlers change candidate/split, token reduction, cache, votes and memory stage',()=>{
 class Element extends EventTarget{constructor(value=''){super();this.value=value;this.checked=false;this.textContent='';this.children=[];}appendChild(x){this.children.push(x);}replaceChildren(){this.children=[];}}
 const values={ptRmCandidate:'1',ptRmSplit:'test',ptVoteA:'chosen',ptVoteB:'rejected',ptDpoCandidate:'1',ptDpoPair:'D1',ptDpoReduction:'sum',ptCacheChange:'none',ptMemoryStage:'2'};
 const nodes={};for(const id of [...Object.keys(values),'ptRmSummary','ptRmRows','ptRmRaw','ptVotesResult','ptDpoSummary','ptDpoRows','ptDpoRaw','ptCacheResult','ptOmitSteps','ptMemorySummary','ptMemoryRaw'])nodes[id]=new Element(values[id]);
 const doc={getElementById:id=>nodes[id]||null,createElement:()=>new Element()};vm.runInNewContext(fs.readFileSync(path.join(root,'assets/preference-training.js'),'utf8'),{document:doc,PreferenceEvidence:data});
 const change=(id,value)=>{nodes[id].value=value;nodes[id].dispatchEvent(new Event('change'));};
 assert.equal(nodes.ptRmRows.children.length,4);assert.match(nodes.ptRmSummary.textContent,/3→2/);change('ptRmSplit','train');assert.equal(nodes.ptRmRows.children.length,6);change('ptRmCandidate','0');assert.match(nodes.ptRmSummary.textContent,/0\.01/);
 assert.match(nodes.ptVotesResult.textContent,/存在分歧/);change('ptVoteB','chosen');assert.match(nodes.ptVotesResult.textContent,/两票一致/);
 assert.equal(nodes.ptDpoRows.children.length,9);change('ptDpoPair','DV2');assert.equal(nodes.ptDpoRows.children.length,10);change('ptDpoReduction','mean');assert.match(nodes.ptDpoSummary.textContent,/未用它训练/);change('ptCacheChange','event');assert.match(nodes.ptCacheResult.textContent,/拒绝复用/);change('ptCacheChange','none');assert.match(nodes.ptCacheResult.textContent,/绑定一致/);
 nodes.ptOmitSteps.checked=true;nodes.ptOmitSteps.dispatchEvent(new Event('change'));assert.match(nodes.ptMemorySummary.textContent,/差额100字节/);change('ptMemoryStage','0');assert.match(nodes.ptMemorySummary.textContent,/差额0字节/);
});
test('portable evidence, frozen training source bindings and I06 source hash match',()=>{
 const dir=path.join(root,'labs/preference_training/evidence'),manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'))),sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
 for(const [name,hash] of Object.entries(manifest.files)){const p=path.join(dir,name);assert.equal(sha(p),hash);assert.doesNotMatch(fs.readFileSync(p,'utf8'),/\/Users\//);}
 for(const report of [data.rm,data.dpo])for(const [name,hash] of Object.entries(report.sources_sha256))assert.equal(sha(path.join(root,'labs/preference_training',name)),hash);
 assert.equal(sha(path.join(root,'labs/rlvr/model.py')),data.dpo.shared_loader_sha256);assert.equal(sha(path.join(root,data.memory.source)),data.memory.source_sha256);
 for(const name of ['preference-learning.html','dpo.html','training-memory-engineering.html']){const html=fs.readFileSync(path.join(root,name),'utf8'),ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);assert.equal(ids.length,new Set(ids).size);for(const m of html.matchAll(/(?:href|src)="([^"#]+)"/g)){if(/^https?:/.test(m[1]))continue;assert.ok(fs.existsSync(path.join(root,m[1].split(/[?#]/)[0])),m[1]);}}
});
