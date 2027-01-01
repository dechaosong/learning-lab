'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {resolve}=require('node:path');
const records=require('../assets/learning-records.js');
const study=require('../assets/study.js');
require('../assets/curriculum.js');
require('../assets/study-routes.js');
require('../assets/pretrained-adaptation-evidence.js');
const {review,eligible,questions}=require('../assets/model-review.js');
const reference=globalThis.PretrainedAdaptationEvidence;
const source=require('../labs/pretrained_adaptation/evidence/report.json');
const {sample,titles,run,judgeDraft,recordedDraft}=require('../assets/mentor-extension.js');

test('one workshop and elective per topic, old searches still find the three courses',()=>{
  for(const q of ['项目实战','编程实战'])
    assert.deepEqual(study.findActivities(q).map(item=>item.id),['station','model','mentor']);
  for(const [i,query] of ['LLM4Rec','推理优化','RAG'].entries()) {
    const id=study.workshops[i].id;
    assert.ok(study.findActivities(query).some(t=>t.href===id+'-extension.html'));
  }
  assert.deepEqual(study.findActivities('P.03'),[]);
});

test('older Agent bookmark preserves unfinished P.01 without requiring it for a new student',()=>{
  const plans=globalThis.StudyRoutes.routes;
  const steps=plans.find(p=>p.key==='agent').steps.map(s=>s.code);
  assert.deepEqual(steps.slice(-2),['G.21','P.03']);
  assert.ok(!steps.includes('P.01'));
  const restore=read=>study.returnPoint({route:'agent',code:'P.01',section:'evaluation'},
    plans,globalThis.COURSE.projects,{'P.01':{read}});
  assert.equal(restore(false).step.code,'P.01');
  assert.equal(restore(false).step.anchor,'evaluation');
  assert.equal(restore(true).step.code,'P.03');
  assert.equal(restore(true).plan.key,'agent');
});

test('drafts travel by consent and conflicts preserve the entire local exercise',()=>{
  const storage=init=>{
    const map=new Map(Object.entries(init));
    return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
  };
  for (const {prefix} of records.extensions) {
    const src=storage({[prefix+'code0']:'origin',[prefix+'last']:'task2',[prefix+'code0-ok']:'1',
      'll-product-v1-mentor-preference':'故事','personal-note':'do not copy'});
    assert.deepEqual(records.snapshot(src).records,{});
    const file=records.snapshot(src,true);
    assert.equal(Object.keys(file.records).length,3);
    const blank=storage({});
    assert.deepEqual(records.plan(blank,file,false).changes,{});
    records.commit(blank,records.plan(blank,file,true));
    assert.equal(blank.getItem(prefix+'code0-ok'),'1');
    const here=storage({[prefix+'code1']:'local'});
    assert.deepEqual(records.plan(here,file,true).changes,{});
    assert.equal(here.getItem(prefix+'code1'),'local');
    assert.throws(()=>records.plan(here,{...file,records:{...file.records,[prefix+'last']:'task3'}},true));
  }
});

test('model comparison matches 14 audited questions and regrades 42 raw replies for each report',()=>{
  const audit=require('../labs/pretrained_adaptation/evidence/supervision-audit.json');
  const checked=audit.rows.filter(row=>['test','retention'].includes(row.split));
  assert.deepEqual(questions,Object.fromEntries(checked.map(r=>[r.id,r.question])));
  for (const data of [source,reference]) {
    const rows=review(data,reference);
    assert.deepEqual(rows.map(r=>[r.mode,r.test.correct,r.retention.correct]),[['frozen',0,0],['full',8,2],['lora',8,4]]);
    assert.deepEqual(rows.filter(r=>eligible(r,300000,4)).map(r=>r.mode),['lora']);
    assert.equal(rows.filter(r=>eligible(r,135000000,5)).length,0);
    assert.deepEqual(rows.filter(r=>eligible(r,135000000,2)).map(r=>r.mode),['full','lora']);
    for (const row of checked) assert.equal(rows[0][row.split].rows.find(x=>x.id===row.id).answer,row.answer);
  }
  const changed=structuredClone(source);
  const raw=changed.evaluations.lora.evaluation.test.generation[0];
  raw.response=raw.answer+'.';
  assert.equal(raw.exact,true);
  assert.equal(review(changed,reference)[2].test.correct,7);
});

test('reject incomplete, misselected or incomparable runs',()=>{
  for(const edit of [
    a=>a.processes[0]=a.processes[1], a=>a.processes[1].exit_code=1,
    a=>a.protocol.generation.do_sample=true,a=>a.protocol.revision='different',
    a=>a.evaluations.full.evaluation.retention.generation.pop(),
    a=>a.selected.lora.directory='lora-0',a=>a.trials[0].steps=10,
    a=>a.evaluations.lora.evaluation.validation.nll_per_target_token=0,
    a=>a.evaluations.frozen.evaluation.test.generation[0].answer='wrong'
  ]) {
    const data=structuredClone(source);
    edit(data);
    assert.throws(()=>review(data,reference));
  }
});

test('a real bad draft never displaces a verified excerpt or carries over to a different retrieval',()=>{
  const result=run(sample,titles);
  const cite=result.results[0].citations[0];
  assert.deepEqual(judgeDraft(result,recordedDraft),{accepted:false,ref:cite.ref,value:cite.value});
  assert.ok(judgeDraft(result,{...recordedDraft,response:' '+cite.value+'\n'}).accepted);
  for(const patch of [{quote:'其他内容'},{ref:'D1@0-64'},{start:15},{revision:'other'},{key:titles[1]}])
    assert.throws(()=>judgeDraft(result,{...recordedDraft,...patch}));
  for(const options of [{budget:0},{wrong:true},{mode:'search'}])
    assert.throws(()=>judgeDraft(run(sample,titles,options),recordedDraft));
  result.results[0].read=[];
  assert.throws(()=>judgeDraft(result,recordedDraft));
});

test('offline model adapter accepts exactly one evidence row and refuses invalid rows before loading weights',()=>{
  const evidence={schema:'mentor-evidence/v1',mode:'answer',results:run(sample,titles).results};
  const check=String.raw`
import json,sys
from labs.from_zero.mentor_generate import select
data=json.load(sys.stdin)
row=select(data,1)
for k,v in [('status','missing'),('key','wrong'),('start',9),('ref','D6@0-64'),('quote','changed')]:
    r=data['results'][0]
    target=r if k in ('status','key') else r['citations'][0]
    old=target[k]
    target[k]=v
    try:
        select(data,1)
        raise AssertionError(k)
    except ValueError:
        target[k]=old
print(json.dumps(row))
`;
  const selected=JSON.parse(execFileSync('python3',['-B','-c',check],
    {input:JSON.stringify(evidence),cwd:resolve(__dirname,'..')}));
  for(const [key,value] of Object.entries(selected)) assert.equal(value,recordedDraft[key]);
});
