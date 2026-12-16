const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),core=require('../assets/capstone-projects.js'),data=require('../assets/capstone-projects-evidence.js');
test('complete recommendation denominator and zero-positive rows remain explicit',()=>{
 assert.deepEqual(core.metric(['C','D','G'],['C','E']),{denominator:2,hits:1,recall:.5,ndcg:1/(1+1/Math.log2(3))});
 assert.equal(core.metric(['A'],[]).recall,null);assert.equal(data.recommendation.checks.omitted_candidate_Q1.denominator,2);
 const final=data.recommendation.methods.find(m=>m.method==='final');assert.equal(final.summary.total,6);assert.equal(final.summary.scored,5);assert.equal(final.summary.macro.recall,.4);
});
test('real model failures counted separately from host fixtures and replay',()=>{
 for(const rep of data.assistant.repetitions)assert.deepEqual(core.outcome(rep.rows),{total:12,deliveries:6,refusals:1,failures:5,intent:8});
 const q=data.assistant.repetitions[0].rows.find(r=>r.task_id==='Q02');assert.equal(q.stop,'intent_mismatch');assert.equal(q.calls,0);
 const q1=data.assistant.repetitions[0].rows[0];assert.equal(q1.responses[0].menu_size,4);assert.equal(q1.responses[2].branching_token_positions,0);
 assert.equal(data.assistant.host_probes.controller,'explicit fixture, not model output');assert.equal(data.assistant.recovery.new_empty_ledger_rejected,true);assert.equal(data.assistant.recovery.ledger_rows_after_recovery,3);
});
test('actual UI selects cold/zero, task failure, second real run and unknown/storage cases',()=>{
 class Element extends EventTarget{constructor(value=''){super();this.value=value;this.textContent='';this.children=[];}appendChild(x){this.children.push(x);}replaceChildren(){this.children=[];}}
 const values={cpMethod:'final',cpSlice:'all',cpActualRepeat:'0',cpActualTask:'Q01',cpRecoveryCase:'client'},nodes={};for(const id of [...Object.keys(values),'cpRecSummary','cpRecRows','cpRecRaw','cpAgentSummary','cpResponseRows','cpAgentOutcome','cpAgentRaw','cpRecoveryResult'])nodes[id]=new Element(values[id]);
 vm.runInNewContext(fs.readFileSync(path.join(root,'assets/capstone-projects.js'),'utf8'),{document:{getElementById:id=>nodes[id]||null,createElement:()=>new Element()},CapstoneEvidence:data});
 const change=(id,value)=>{nodes[id].value=value;nodes[id].dispatchEvent(new Event('change'));};
 assert.equal(nodes.cpRecRows.children.length,6);change('cpSlice','cold');assert.equal(nodes.cpRecRows.children.length,1);assert.match(nodes.cpRecRows.children[0].children[2].textContent,/P01-B → P01-A → P01-D/);change('cpSlice','zero');assert.equal(nodes.cpRecRows.children[0].children[4].textContent,'不定义');
 assert.equal(nodes.cpResponseRows.children.length,5);change('cpActualTask','Q02');assert.equal(nodes.cpResponseRows.children.length,1);assert.match(nodes.cpAgentSummary.textContent,/意图8\/12/);assert.match(nodes.cpAgentOutcome.textContent,/失败仍在12题/);change('cpActualRepeat','1');assert.match(nodes.cpAgentSummary.textContent,/第2轮/);change('cpRecoveryCase','lost');assert.match(nodes.cpRecoveryResult.textContent,/unknown/);change('cpRecoveryCase','replaced');assert.match(nodes.cpRecoveryResult.textContent,/拒绝恢复/);
});
test('evidence and code identity hashes, independent replay equality and preserved HTML links',()=>{
 const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
 for(const lab of ['capstone_recommendation','capstone_assistant']){const dir=path.join(root,'labs',lab,'evidence'),m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));for(const [name,hash]of Object.entries(m.files)){assert.equal(sha(path.join(dir,name)),hash);assert.doesNotMatch(fs.readFileSync(path.join(dir,name),'utf8'),/\/Users\//);}}
 const report=JSON.parse(fs.readFileSync(path.join(root,'labs/capstone_assistant/evidence/report.json')));for(const [name,hash]of Object.entries(report.bindings))assert.equal(sha(path.join(root,'labs/capstone_assistant',name)),hash);
 for(const row of report.replay)assert.ok(row.same_raw_responses&&row.same_ledger&&row.same_result&&row.same_grade);
 for(const name of ['small-recommender-project.html','recommender-assistant-project.html']){const html=fs.readFileSync(path.join(root,name),'utf8'),ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);for(const m of html.matchAll(/(?:href|src)="([^"#]+)"/g)){if(/^https?:/.test(m[1]))continue;assert.ok(fs.existsSync(path.join(root,m[1].split(/[?#]/)[0])),m[1]);}}
});
