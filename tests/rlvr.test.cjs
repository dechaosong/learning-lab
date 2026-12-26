const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const core=require('../assets/rlvr.js'),data=require('../assets/rlvr-evidence.js');
test('browser rederives every real objective from token logs against independent Python audit',()=>{
 for(let i=0;i<6;i++){const r=core.inspect(data,i,'before');assert.ok(Math.abs(r.loss-data.audit.updates[i].recomputed_loss)<1e-12);assert.ok(Math.abs(r.loss-r.update.loss_before)<1e-6);}
 assert.equal(core.inspect(data,4,'before').actor,0);assert.ok(core.inspect(data,4,'before').k3>0);assert.ok(core.inspect(data,4,'before').update.parameter_delta_l2>0);
});
test('clip sign, ratio overshoot and separate exact reward reject hacking',()=>{
 assert.equal(core.token(Math.log(.2),Math.log(.3),Math.log(.2),2,.2,0).actor,-2.4);
 assert.equal(core.token(Math.log(.2),Math.log(.1),Math.log(.2),-2,.2,0).actor,1.6);
 for(const [ratio,advantage] of [[1.4,-1],[.7,1]]){
   const term=core.token(Math.log(.5),Math.log(.5*ratio),Math.log(.5),advantage);
   assert.equal(term.active,false);
   assert.ok(Math.abs(term.actor+ratio*advantage)<1e-12);
 }
 assert.ok(core.inspect(data,1,'after').rows.flatMap(r=>r.tokens).some(t=>t.ratio<.8||t.ratio>1.2));
 assert.deepEqual(core.judge('<answer>15</answer><answer>15</answer>'),{bad:1.2,strict:0,oracle:0});
 for(const value of ['05','５','5 or 6',''])assert.equal(core.judge(value).strict,0);
 assert.equal(core.judge(' 5\n').strict,1);
});
test('truncated responses, nonfinite logs and missing masks are refused',()=>{
 for(const mutate of [d=>d.run.update_records[0].current_logps_before.pop(),d=>d.run.update_records[0].current_logps_before[0][0]=NaN,d=>d.run.batches[0].rows[0].response_mask[0]=0]){const d=structuredClone(data);mutate(d);assert.throws(()=>core.inspect(d,0,'before'));}
});
test('evidence hashes, model source bindings, HTML ids and local links are current',()=>{
 const crypto=require('node:crypto'),root=path.resolve(__dirname,'..'),dir=path.join(root,'labs/rlvr/evidence'),manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));
 for(const [file,hash] of Object.entries(manifest.files))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(dir,file))).digest('hex'),hash);
 for(const [file,hash] of Object.entries(data.run.sources_sha256))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'labs/rlvr',file))).digest('hex'),hash);
 const html=fs.readFileSync(path.join(root,'generative-rlvr.html'),'utf8'),ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);assert.equal(ids.length,new Set(ids).size);
 for(const match of html.matchAll(/(?:href|src)="([^"#]+)"/g)){if(/^(https?:|mailto:)/.test(match[1]))continue;assert.ok(fs.existsSync(path.join(root,match[1].split(/[?#]/)[0])),match[1]);}
 assert.equal(data.run.baseline_heldout.correct,0);assert.equal(data.run.final_heldout.correct,0);assert.equal(data.run.rollout_responses,12);
 assert.match(html,/<title>E\.17 /);
});
test('zero formatting avoids -0.000000 and token labels handle multi-token or truncated responses',()=>{
 const r0=core.inspect(data,0,'before');
 assert.equal(core.fmt(-1e-16),'0.000000');
 assert.equal(core.fmt(-0),'0.000000');
 assert.equal(core.fmt(r0.actor),'0.000000');
 assert.equal(core.fmt(r0.loss),'0.000000');
 assert.equal(core.tokenLabel(r0.rows[0],r0.rows[0].tokens[0],0),r0.rows[0].text);
 assert.equal(core.tokenLabel(r0.rows[0],r0.rows[0].tokens[1],1),'EOS');
 const trunc={text:'1234',stop:'length_limit',tokens:[{id:10},{id:11},{id:12}]};
 assert.notEqual(core.tokenLabel(trunc,trunc.tokens[1],1),'EOS');
 assert.notEqual(core.tokenLabel(trunc,trunc.tokens[2],2),'EOS');
 const multi={text:'12',stop:'eos',tokens:[{id:10},{id:11},{id:2}]};
 assert.notEqual(core.tokenLabel(multi,multi.tokens[1],1),'EOS');
 assert.equal(core.tokenLabel(multi,multi.tokens[2],2),'EOS');
});
