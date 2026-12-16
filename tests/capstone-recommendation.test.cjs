const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const runner=require('../labs/capstone_recommendation/run.cjs'),C=require('../assets/small-recommender-project-core.js');
test('independent recall and NDCG preserve missed positives and null zero-positive rows',()=>{
 assert.equal(runner.independentMetrics(['A'],['A','B']).recall,.5);assert.equal(runner.independentMetrics([],['A']).recall,0);assert.equal(runner.independentMetrics(['A'],[]).recall,null);
 assert.equal(runner.independentMetrics(['B','A'],['A']).ndcg,1/Math.log2(3));
});
test('disk checkpoint restores parameters and refuses corruption or identity drift',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'p01-check-')),file=path.join(dir,'checkpoint.json');
 try{const state=C.trainMF(C.build(C.apply(C.makeState())),200);runner.save(file,state);assert.deepEqual(runner.restore(file),state);
  const changed=JSON.parse(fs.readFileSync(file));changed.payload.state.mf.model.P[0][0]+=.1;fs.writeFileSync(file,JSON.stringify(changed));assert.throws(()=>runner.restore(file),/checksum/);
  changed.payload.bindings.data_sha256='changed';changed.sha256=runner.hash(changed.payload);fs.writeFileSync(file,JSON.stringify(changed));assert.throws(()=>runner.restore(file),/identity/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('completed pipeline reload is inert and index/ranker invalidation is checked',()=>{
 const state=runner.finish(C.trainMF(C.build(C.apply(C.makeState())),200));assert.strictEqual(runner.finish(state),state);assert.equal(runner.audit(state).passed,true);
});
