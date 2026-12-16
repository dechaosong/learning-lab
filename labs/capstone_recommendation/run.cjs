'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..'),corePath=path.join(root,'assets/small-recommender-project-core.js'),C=require(corePath);
const PROTOCOL={schema:'p01-cpu-protocol/v1',source:C.VERSION,mfSteps:400,rankSteps:200,checkpointAt:200,recipe:'normal',config:C.DEFAULT,
 content:'authored three-dimensional item features, not an LLM or learned semantic embedding',evaluation:'all six fixed requests; mature observation50; complete positive denominator; all ten component contrasts retained'};
const hash=x=>crypto.createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex');
function bindings(){return {core_sha256:hash(fs.readFileSync(corePath,'utf8')),protocol_sha256:hash(PROTOCOL),data_sha256:hash({items:C.ITEMS,history:C.HISTORY,late:C.LATE,exposures:C.EXPOSURES,requests:C.REQUESTS}),runner_sha256:hash(fs.readFileSync(__filename,'utf8'))};}
function write(file,data){const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify(data,null,2)+'\n',{flag:'w'});fs.renameSync(temp,file);}
function save(file,state){const payload={schema:'p01-checkpoint/v1',bindings:bindings(),state};write(file,{payload,sha256:hash(payload)});}
function restore(file){const envelope=JSON.parse(fs.readFileSync(file));if(envelope.sha256!==hash(envelope.payload))throw Error('checkpoint_checksum_mismatch');if(envelope.payload.schema!=='p01-checkpoint/v1'||JSON.stringify(envelope.payload.bindings)!==JSON.stringify(bindings()))throw Error('checkpoint_identity_mismatch');return C.freeze(envelope.payload.state);}
function finish(s){if(s.report&&s.comparison)return s;if(s.mf.steps<400)s=C.trainMF(s,400-s.mf.steps);s=C.buildIndex(s);s=C.initRanker(s);s=C.trainRanker(s,200);s=C.recall(s);s=C.serve(s);s=C.stepMMR(s,true);s=C.report(s);return C.compare(s);}
function independentMetrics(order,positives){const top=order.slice(0,3),hit=top.filter(x=>positives.includes(x)).length;let actual=0,ideal=0;top.forEach((x,i)=>{if(positives.includes(x))actual+=1/Math.log2(i+2);});for(let i=0;i<Math.min(3,positives.length);i++)ideal+=1/Math.log2(i+2);return {recall:positives.length?hit/positives.length:null,ndcg:ideal?actual/ideal:null};}
function audit(state){let maxError=0;for(const method of state.comparison.methods){for(const row of method.rows){const q=C.REQUESTS.find(q=>q.id===row.request),m=independentMetrics(row.order,q.positive);for(const key of ['recall','ndcg']){if(m[key]===null){if(row.metric[key]!==null)throw Error('zero_positive_denominator');}else maxError=Math.max(maxError,Math.abs(m[key]-row.metric[key]));}}}
 const changed=C.trainMF(C.build(state),1);const invalidated=changed.index===null&&changed.ranker===null;
 let staleRefused=false;try{C.serve(C.staleIndex(state));}catch(_){staleRefused=true;}
 const omitted=C.evaluateMethod(C.configure(state,{pool:'omitE'}),'final'),q1=omitted.rows.find(r=>r.request==='Q1');
 if(q1.metric.positives!==2)throw Error('omission_changed_denominator');
 return {schema:'p01-independent-audit/v1',passed:maxError<1e-12&&invalidated&&staleRefused,max_metric_error:maxError,upstream_update_invalidates_index_and_ranker:invalidated,stale_index_refused:staleRefused,
  omitted_candidate_Q1:{pool:q1.pool,order:q1.order,complete_positives:C.REQUESTS[0].positive,denominator:q1.metric.positives,recall:q1.metric.recall},
  cold_slice:state.comparison.methods.find(m=>m.method==='final').rows.find(r=>r.cold),scope:'independent metric formulas and identity/failure checks; not evidence of user satisfaction'};}
function run(output,resume=false,crash=false){
 if(!resume)fs.mkdirSync(output,{recursive:false});const checkpoint=path.join(output,'checkpoint.json');let state;
 if(resume)state=restore(checkpoint);else{state=C.trainMF(C.build(C.apply(C.makeState())),200);save(checkpoint,state);if(crash)process.exit(75);}
 state=finish(state);save(checkpoint,state);const checks=audit(state);if(!checks.passed)throw Error('independent_audit_failed');
 const report={schema:'p01-cpu-run/v1',protocol:PROTOCOL,bindings:bindings(),artifact:C.artifact(state),index:state.index,
  data:{items:C.ITEMS,requests:C.REQUESTS,history:C.HISTORY,exposures:C.EXPOSURES},mf_loss:{initial:state.mf.history[0].loss,final:state.mf.history.at(-1).loss},
  rank_loss:{initial:state.ranker.history[0].loss,final:state.ranker.history.at(-1).loss},checks};
 write(path.join(output,'report.json'),report);return report;
}
function main(){const args=process.argv.slice(2),at=args.indexOf('--output');if(at<0||!args[at+1]||args.some((x,i)=>!['--output','--resume','--crash-after-mf200'].includes(x)&&i!==at+1))throw Error('usage: node run.cjs --output NEW_DIRECTORY [--resume|--crash-after-mf200]');const report=run(path.resolve(args[at+1]),args.includes('--resume'),args.includes('--crash-after-mf200'));console.log(JSON.stringify({passed:report.checks.passed,mf:report.mf_loss,rank:report.rank_loss}));}
module.exports={PROTOCOL,bindings,hash,save,restore,finish,independentMetrics,audit,run};if(require.main===module)main();
