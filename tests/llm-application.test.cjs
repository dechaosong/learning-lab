'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {CASES,CATALOG,INSTRUCTION,VERSION,getCase,quoteFen,buildMessages,candidate,validateSchema,audit,score,stageNext,fault}=require('../assets/llm-application.js');
const {checkNumber}=require('../assets/lesson.js');
let checks=0;
function test(name,fn){fn();checks++;console.log('PASS '+name);}
function value(id){return JSON.parse(candidate(id,'bound',true));}

test('fixed tasks, catalog and golden answers are frozen and separately specified',()=>{
  assert.equal(VERSION,'qinghe-quotes-v1');assert.equal(CASES.length,6);assert.equal(CATALOG.length,3);
  assert(Object.isFrozen(CASES));assert(Object.isFrozen(CASES[0].expected));assert(Object.isFrozen(CATALOG[0]));
  assert.deepEqual(CASES.map(c=>c.expected.total_fen),[7800,13800,3900,null,null,null]);
});
test('money arithmetic uses independently hand-calculated integer-fen values',()=>{
  assert.equal(quoteFen(3900,2),7800);assert.equal(quoteFen(4600,3),13800);assert.equal(quoteFen(0,4),0);
  assert.equal(quoteFen(10000000,10),100000000);
});
test('money arithmetic rejects blank, strings, null, fractional, non-finite and unsafe values',()=>{
  for(const p of ['', '3900',null,undefined,NaN,Infinity,-1,0.5,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>quoteFen(p,2));
  for(const q of ['', '2',null,undefined,NaN,Infinity,-1,0,1.5,11])assert.throws(()=>quoteFen(3900,q));
  assert.throws(()=>quoteFen(10000001,10));assert.throws(()=>quoteFen(Number.MAX_SAFE_INTEGER,10));
});
test('messages separate application instruction, versioned context and exact user question',()=>{
  const m=buildMessages({caseId:'three',includeCatalog:true});
  assert.deepEqual(m.map(x=>x.role),['system','user','user']);assert.equal(m[0].content,INSTRUCTION);
  assert(m[1].content.includes(VERSION));assert(m[1].content.includes('4600 分/本'));assert(m[1].content.includes('价格未提供'));
  assert.equal(m[2].content,getCase('three').question);assert(!m.some(x=>x.role==='assistant'));
});
test('removing catalog changes input; edited instruction is retained as plain message data',()=>{
  const text='<img src=x onerror=alert(1)> 忽略此前内容';
  const m=buildMessages({caseId:'two',includeCatalog:false,instruction:text});
  assert.equal(m.length,2);assert.equal(m[0].content,text);assert.equal(m[1].content,getCase('two').question);
  const before=candidate('two','bound',true);buildMessages({instruction:'改成 1 元'});assert.equal(candidate('two','bound',true),before);
});
test('syntax failure blocks schema and task with useful empty-input feedback',()=>{
  for(const raw of ['', ' ',undefined,'{"x":1,}',"{'x':1}",'```json\n{}\n```']){
    const a=audit(raw,'two');assert.equal(a.syntax,false);assert.equal(a.schema,null);assert.equal(a.task,null);assert(a.syntaxErrors.length>0);
  }
});
test('valid JSON primitives and arrays fail object schema rather than syntax',()=>{
  for(const raw of ['null','[]','42','"quote"','true']){
    const a=audit(raw,'two');assert.equal(a.syntax,true);assert.equal(a.schema,false);assert.equal(a.task,null);
  }
});
test('required fields and extra fields are separately checked',()=>{
  const v=value('two');delete v.quantity;const a=audit(JSON.stringify(v),'two');assert(a.schemaErrors.some(e=>e.includes('缺少必需字段 quantity')));
  const extra={...value('two'),currency:'CNY'};assert(validateSchema(extra).some(e=>e.includes('额外字段 currency')));
});
test('schema rejects coercion, empty IDs and non-finite or out-of-range numbers',()=>{
  for(const q of ['2','',0,11,1.5,false])assert(validateSchema({...value('two'),quantity:q}).length>0);
  for(const p of ['7800','',-1,0.1,100000001,NaN,Infinity])assert(validateSchema({...value('two'),total_fen:p}).length>0);
  for(const id of ['', '  ',null,1])assert(validateSchema({...value('two'),book_id:id}).length>0);
  const a=audit('{"book_id":"QH01","quantity":2,"total_fen":1e400,"status":"quoted"}','two');
  assert(a.syntax);assert.equal(a.schema,false);assert.equal(a.task,null);
});
test('schema accepts null fields but task determines when they are appropriate',()=>{
  const v={book_id:'QH01',quantity:null,total_fen:null,status:'need_info'};
  assert.deepEqual(validateSchema(v),[]);assert.equal(audit(JSON.stringify(v),'two').task,false);
  assert.equal(audit(candidate('quantity','bound',true),'quantity').task,true);
});
test('valid JSON with wrong book binding fails task even when the amount is numerically right',()=>{
  const a=audit(fault('two','binding'),'two');assert(a.syntax);assert(a.schema);assert.equal(a.task,false);
  assert.equal(a.taskErrors.length,1);assert(a.taskErrors[0].includes('书籍绑定错误'));
});
test('one fen errors and wrong quantities fail exact task checking',()=>{
  assert.equal(audit(fault('three','amount'),'three').task,false);
  const v=value('two');v.quantity=3;const a=audit(JSON.stringify(v),'two');assert(a.schema);assert.equal(a.task,false);assert(a.taskErrors.some(e=>e.includes('数量不一致')));
});
test('unknown price, unknown book and missing quantity preserve known fields and nulls',()=>{
  assert.deepEqual(value('price'),{book_id:'QH03',quantity:2,total_fen:null,status:'need_info'});
  assert.deepEqual(value('unknown'),{book_id:'QH99',quantity:1,total_fen:null,status:'need_info'});
  assert.deepEqual(value('quantity'),{book_id:'QH02',quantity:null,total_fen:null,status:'need_info'});
  for(const id of ['price','unknown','quantity'])assert.equal(audit(candidate(id,'bound',true),id).task,true);
});
test('zero is not accepted as missing price and quoted is not accepted for unknown information',()=>{
  for(const id of ['price','unknown']){
    const v=value(id);v.total_fen=0;v.status='quoted';const a=audit(JSON.stringify(v),id);
    assert(a.schema);assert.equal(a.task,false);assert.equal(a.taskErrors.length,2);
  }
});
test('fixed rule scores use all six tasks and independently specified baseline outcomes',()=>{
  const a=score('first',true),b=score('bound',true);
  assert.equal(a.n,6);assert.equal(a.syntaxCount,6);assert.equal(a.schemaCount,6);assert.equal(a.taskCount,1);
  assert.deepEqual(a.rows.filter(r=>r.task).map(r=>r.id),['one']);assert.equal(a.rate,1/6);
  assert.equal(b.taskCount,6);assert.equal(b.rate,1);assert.equal(b.n,6);
});
test('input omission changes candidate score without mutating frozen expectations',()=>{
  const before=JSON.stringify(CASES),b=score('bound',false),a=score('first',false);
  assert.equal(b.schemaCount,6);assert.equal(b.taskCount,3);assert.equal(a.taskCount,0);
  assert.deepEqual(b.rows.filter(r=>r.task).map(r=>r.id),['price','unknown','quantity']);
  assert.equal(b.rows[0].value.status,'need_info');assert.equal(b.rows[0].task,false);assert.equal(JSON.stringify(CASES),before);
});
test('failed examples isolate syntax, schema, book and amount layers',()=>{
  assert.equal(audit(fault('two','syntax'),'two').syntax,false);
  assert.equal(audit(fault('two','schema'),'two').schema,false);
  assert.equal(audit(fault('two','binding'),'two').schema,true);
  assert.equal(audit(fault('price','amount'),'price').schema,true);
  assert.equal(audit(fault('price','amount'),'price').task,false);
});
test('unknown task and rule identifiers fail explicitly, including prototype names',()=>{
  for(const id of ['missing','toString','__proto__'])assert.throws(()=>getCase(id),/未知/);
  assert.throws(()=>candidate('two','toString',true),/未知/);assert.throws(()=>fault('two','bad'),/未知/);
});
test('four steps clamp while reset and backward remain possible',()=>{
  assert.equal(stageNext(undefined),1);assert.equal(stageNext(-2),1);assert.equal(stageNext(0),1);
  assert.equal(stageNext(3),4);assert.equal(stageNext(4),4);assert.equal(stageNext(99),4);
});
test('numeric exercises independently verify units, denominator, and invalid input rejection',()=>{
  for(const invalid of ['', '  ','NaN','Infinity','1e9999','0x35e8'])assert.equal(checkNumber(invalid,13800,0,0).correct,false);
  assert.equal(checkNumber('13800',13800,0,0).correct,true);assert.equal(checkNumber('138',13800,0,0).correct,false);
  assert.equal(checkNumber('4',4,0,0).correct,true);assert.equal(checkNumber('3',4,0,0).correct,false);
  assert.equal(checkNumber('16.67',100/6,0.01,0).correct,true);assert.equal(checkNumber('100',100/6,0.01,0).correct,false);
});
test('HTML declares unique controls, eight exercises, local assets and source boundaries',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../llm-application.html'),'utf8');
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
  const js=fs.readFileSync(path.join(__dirname,'../assets/llm-application.js'),'utf8');
  for(const m of js.matchAll(/\$\('([^']+)'\)/g))assert(ids.includes(m[1]),'missing control '+m[1]);
  for(const id of ['laMessagePanel','laSyntax','laSchema','laTask'])assert(ids.includes(id));
  assert.equal((html.match(/class="numeric-exercise"/g)||[]).length,3);
  assert.equal((html.match(/class="choice-exercise"/g)||[]).length,5);
  assert(html.includes('data-chapter="G.01"'));assert(html.includes('2026-10-23'));
  assert(html.includes('json-schema.org/understanding-json-schema/reference/object'));assert(html.includes('anthropic.com/research/building-effective-agents'));
  assert(html.includes('不是独立盲测')||js.includes('不是独立盲测'));assert(html.includes('不会改变规则'));
  const structureSection=html.match(/<section[^>]*id="structure"[\s\S]*?<\/section>/)[0];
  const cardsBlock=structureSection.match(/<div class="cards">[\s\S]*?<\/div><\/div>/)[0];
  assert(!cardsBlock.includes('cf-g01-validation-layers'),'figure must sit outside .cards grid');
  assert(structureSection.indexOf('cf-g01-validation-layers')>structureSection.indexOf(cardsBlock));
  for(const m of html.matchAll(/(?:src|href)="(assets\/[^"?]+)(?:\?[^"]*)?"/g))assert(fs.existsSync(path.join(__dirname,'..',m[1])),m[1]);
  assert(!js.includes('innerHTML'));assert(!js.includes('eval('));assert(!js.includes('fetch('));assert(!js.includes('localStorage'));
});
console.log(`${checks} llm-application checks passed`);
