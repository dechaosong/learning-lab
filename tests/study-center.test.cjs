'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const records=require('../assets/learning-records.js');
const {topics}=require('../assets/review-practice.js');
const {checkNumber}=require('../assets/lesson.js');
const {findActivities,withPreview,labs,workshops,extensions}=require('../assets/study.js');
const history=require('../assets/llm-history-data.js');
const geometry=require('../assets/vectors-geometry.js');
const catalog=require('../chapter-status.json');
const read=name=>fs.readFileSync(path.resolve(__dirname,'..',name),'utf8');

function storage(entries={}) {
  const values=new Map(Object.entries(entries));
  return {
    getItem:key=>values.get(key)??null, setItem:(key,value)=>values.set(key,String(value)),
    removeItem:key=>values.delete(key), raw:()=>Object.fromEntries(values)
  };
}
const {snapshot,plan,commit,progress,position,review,size,saved}=records;
const pack=values=>snapshot(storage(values),true);
const model=records.projects.find(p=>p.id==='model').prefix, station=records.projects[0].prefix;
const retry=(at=7)=>JSON.stringify({'H.06/eval-gap':{at,title:'正确率差多少个百分点？',part:'basic',hint:'再核对分母。',misses:1}});

test('backup is an allowlist, drafts and project grades travel together only on request',()=>{
  const code='globalThis.shouldNotRun=true';
  const original=storage({[station+'code0']:code,[station+'extraBase']:'reference',
    [model+'last']:'p10',[model+'extraCode0']:'// draft',
    [model+'passed']:'9',[model+'extraPassed']:'1',[saved]:'["llm"]',
    'learning-lab-build-v1-radio-feedback-ok':'1','learning-lab-build-v1-agent-loop':'// loop',
    unrelated:'other tab',[model+'unlisted']:'no'});
  assert.deepEqual(snapshot(original).records,{[saved]:'["llm"]'});
  const opt=snapshot(original,true);
  assert.equal(Object.keys(opt.records).length,9);
  const target=storage();
  const skip=plan(target,opt);
  assert.deepEqual(skip.changes,{[saved]:'["llm"]'});
  assert.equal(skip.skipped.length,4);
  const incoming=plan(target,opt,true);
  assert.deepEqual(target.raw(),{});
  commit(target,incoming);
  assert.deepEqual(target.raw(),opt.records);
  assert.equal(globalThis.shouldNotRun,undefined);
  assert.deepEqual(plan(target,opt,true).changes,{});
});

test('merge takes the union of reads and passes, keeps local position and does not mix project files',()=>{
  const local=storage({
    [progress]:JSON.stringify({'H.06':{read:false,readParts:{basic:true,extended:false},exercises:{a:true}},'D.13':{read:true}}),
    [saved]:'["llm","rag"]',[review]:retry(10),[position]:'{"route":"agent"}',[size]:'19',
    [station+'code0']:'// here',[model+'last']:'p1',unrelated:'unchanged'
  });
  const other=pack({
    [progress]:JSON.stringify({'H.06':{read:false,readParts:{basic:false,extended:true},exercises:{a:false,b:true}},'D.13':{read:false}}),
    [saved]:'["rag","agent"]',[review]:retry(5),[position]:'{"route":"llm"}',[size]:'15',
    [model+'code1']:'// imported',[model+'last']:'p3',[station+'passed']:'1',[station+'code1']:'// omit this too'
  });
  const p=plan(local,other,true);
  assert.deepEqual(p.skipped,['个人电台']);
  assert.deepEqual(p.copied,['小语言模型']);
  commit(local,p);
  const merged=local.raw();
  assert.deepEqual(JSON.parse(merged[progress]),{'H.06':{read:true,readParts:{basic:true,extended:true},exercises:{a:true,b:true}},'D.13':{read:true}});
  assert.deepEqual(JSON.parse(merged[saved]),['llm','rag','agent']);
  assert.equal(merged[review],retry(10));
  assert.equal(merged[position],'{"route":"agent"}');
  assert.equal(merged[size],'19');
  assert.equal(merged[station+'code1'],undefined);
  assert.equal(merged[station+'passed'],undefined);
  assert.equal(merged[station+'code0'],'// here');
  assert.equal(merged[model+'last'],'p3');
  assert.equal(merged.unrelated,'unchanged');
  const older=storage({[progress]:'{"H.06":{"read":true}}'});
  commit(older,plan(older,other));
  assert.equal(JSON.parse(older.getItem(progress))['H.06'].read,true);
});

test('reject foreign fields, ill-typed statuses, stale previews and partial writes',()=>{
  const local=storage({[saved]:'["llm"]',untouched:'yes'});
  const initial=local.raw();
  for(const [k,v] of [['private','value'],[size,'88'],[model+'last','p99'],[model+'passed','100'],
    [position,'{"visit":{"code":"E.04","section":"other.html#some"}}'],[progress,'{"D.01":{"read":1}}'],
    [review,'{"H.06/test":{"at":"1"}}'],[progress,'{"__proto__":{"read":true}}'],[saved,'["x#other"]']]) {
    assert.throws(()=>plan(local,{...snapshot(local),records:{[k]:v}},true));
  }
  assert.throws(()=>plan(local,{format:'future',records:{}}));
  assert.deepEqual(local.raw(),initial);
  const req=plan(local,pack({[saved]:'["agent"]',[progress]:'{"M.01":{"read":true}}',[size]:'19'}));
  local.setItem(size,'21');
  assert.throws(()=>commit(local,req),/有变化/);
  local.removeItem(size);
  const setter=local.setItem;
  local.setItem=(k,v)=>{ if (k===size) throw Error('quota'); setter(k,v); };
  assert.throws(()=>commit(local,req),/quota/);
  assert.deepEqual(local.raw(),initial);
});

test('backup accepts every published quiz identifier and maps it back to its chapter',()=>{
  const grades={},errors={};
  for(const name of fs.readdirSync(path.resolve(__dirname,'..')).filter(f=>f.endsWith('.html'))){
    const html=read(name);
    const code=html.match(/<body[^>]+data-chapter="([^"]+)"/)?.[1];
    if(!code) continue;
    const exercises={};
    for(const [tag] of html.matchAll(/<form [^>]*(?:numeric|choice)-exercise[^>]*>/g)) {
      const id=tag.match(/ id="([^"]+)"/)?.[1];
      assert(id && !(id in exercises),name+' '+id);
      exercises[id]=true;
      errors[code+'/'+id]={title:id,part:'',hint:'参考上一步',at:1,misses:1};
    }
    grades[code]={exercises};
  }
  assert(Object.keys(errors).length>1130);
  const complete=pack({[progress]:JSON.stringify(grades),[review]:JSON.stringify(errors)});
  assert.equal(Object.keys(JSON.parse(complete.records[review])).length,Object.keys(errors).length);
});

test('75 changed inputs have independently computed answers and non-overlapping feedback',()=>{
  const answers=[
    i=>100*(2+i)/(20+5*i), i=>(3+i)/(20+5*i), i=>20+11*i, i=>4.4+1.2*i,
    i=>7+2*i, i=>(2+i)/(5+i), i=>(1+i)/(8+2*i), i=>3+i/2, i=>3+i,
    i=>3-2/(3+i), i=>40+i*8, i=>80+20*i, i=>1-2/(6+i), i=>15+5*i, i=>27+12*i+i*i
  ];
  assert.equal(topics.length,answers.length);
  for (const [j,t] of topics.entries()) {
    assert(catalog[t.codes[0]],t.name);
    const seen=new Set();
    for(let i=0;i<5;i++) {
      const q=t.make(i),expected=answers[j](i);
      assert.ok(Math.abs(q.answer-expected)<1e-10,t.name+' '+i);
      assert.ok(checkNumber(expected.toFixed(3),q.answer,.001,0).correct);
      assert(q.steps.length>=2 && q.errors.length && q.unit);
      for(const [bad,hint] of q.errors) {
        assert(!checkNumber(String(bad),q.answer,.001,0).correct && hint.length>=10,q.text);
        assert.equal(q.errors.filter(([n])=>Math.abs(n-bad)<=.002).length,1,t.name);
      }
      seen.add(q.text);
    }
    assert.equal(seen.size,5);
  }
});

test('activity lookup links real pages and does not shadow exact chapter searches',()=>{
  assert.equal(findActivities('从零',history).length,3);
  assert.deepEqual(findActivities('D.13',history),[]);
  assert(findActivities('DeepSeek R1',history).some(a=>a.href.endsWith('#model-r1')));
  assert(findActivities('模型史',history).some(a=>a.href.endsWith('#timeline')));
  assert.equal(withPreview('x.html?q=1#test',true),'x.html?q=1&preview=1#test');
  for(const entry of [...labs,...workshops,...extensions]) {
    const [name,hash]=entry.href.split('#');
    const page=read(name);
    if(hash) assert(page.includes('id="'+hash+'"'),entry.href);
    for(const code of entry.codes.split(' ')) {
      const parent=read(code==='0.llm-history'?'llm-history.html':catalog[code].href);
      assert.match(parent,/assets\/study\.js/,code);
      assert.match(parent,/class="(?:lesson|chapter)-hero/,code);
    }
  }
});

test('M.02 vector counterexample compares an unmasked zero key against normalized scores',()=>{
  for(const k of [-1,0,1,3,1e100]) {
    const {score,raw,normalized}=geometry.weights(geometry.analyze([1,1],[k,0]));
    assert.equal(score,k/Math.sqrt(2));
    assert(Math.abs(raw-1/(1+Math.exp(-score)))<1e-12);
    if(!k) assert.equal(normalized,null);
    else assert(Math.abs(normalized-1/(1+Math.exp(-Math.sign(k)/2)))<1e-12);
  }
});
