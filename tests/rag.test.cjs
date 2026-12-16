'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const R=require('../assets/rag.js'),L=require('../assets/lesson.js');
const near=(a,b,t=1e-12)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
let passed=0;function test(name,fn){fn();passed++;console.log('PASS '+name);}
const actual=cfg=>R.run(cfg).modes.find(m=>m.id==='actual');
test('independent vector dot, cosine, scaling, negative and zero cases',()=>{
  const x=R.vectorMath([1,2],[2,1]);assert.deepEqual(x.products,[2,2]);near(x.dot,4);near(x.normA,Math.sqrt(5));near(x.normB,Math.sqrt(5));near(x.cosine,4/5);
  const scaled=R.vectorMath([1,2],[4,2]);near(scaled.dot,8);near(scaled.cosine,.8);
  near(R.vectorMath([1,0],[-1,0]).cosine,-1);near(R.vectorMath([1,0],[0,1]).cosine,0);
  assert.equal(R.vectorMath([0,0],[1,2]).cosine,null);
  for(const pair of [[[],[]],[[1],[1,2]],[[NaN],[1]],[[Infinity],[1]],[[1001],[1]],[[1],['2']]])assert.throws(()=>R.vectorMath(...pair));
});
test('nonzero magnitude floor rejects underflow while zero and inclusive bounds remain valid',()=>{
  for(const tiny of [1e-200,-1e-200,1e-7,-1e-7,Number.MIN_VALUE])assert.throws(()=>R.vectorMath([tiny,0],[tiny,0]),/0\.000001–1000/);
  for(const tiny of ['1e-999','-1e-999','1e-200','1e-7','1e999'])assert.throws(()=>R.parseComponent(tiny),/0\.000001–1000/);
  for(const zero of ['0','0e-999','0.000e999'])assert.equal(R.parseComponent(zero),0);
  assert.equal(R.parseComponent('1e-6'),1e-6);assert.equal(R.parseComponent('-1000'),-1000);
  const small=R.vectorMath([1e-6,0],[1e-6,0]);near(small.cosine,1);assert.equal(small.dot,1e-12);assert.notEqual(small.dot,0);
  near(R.vectorMath([-1e-6,0],[1e-6,0]).cosine,-1);
  near(R.vectorMath([1000,0],[1000,0]).cosine,1);assert.equal(R.vectorMath([1000,0],[1000,0]).dot,1e6);
  assert.equal(R.vectorMath([0,0],[1e-6,0]).cosine,null);
  const verySmallCos=R.vectorMath([1e-6,1000],[1000,0]);assert.ok(verySmallCos.cosine>0);near(verySmallCos.cosine,1e-9,1e-18);
});
test('real tokenizer and independent sparse term counts, including unmatched words',()=>{
  assert.deepEqual(R.tokenize('同城订单，未满99元！ABC'),['同城','订单','未满','99','元','abc']);
  assert.deepEqual(R.tokenize('纸质书未拆封'),['纸质书','未拆封']);
  assert.deepEqual(R.tokenize('邮资'),['邮','资']);
  const x=R.similarity('运费 运费 订单','运费 订单 订单');near(x.dot,4);near(x.normA,Math.sqrt(5));near(x.normB,Math.sqrt(5));near(x.cosine,.8);
  const y=R.similarity('运费 订单','运费 包装 包装');near(y.dot,1);near(y.normA,Math.sqrt(2));near(y.normB,Math.sqrt(5));near(y.cosine,1/Math.sqrt(10));
  assert.equal(R.similarity('!!!','运费').cosine,null);assert.equal(R.similarity('','').cosine,null);
  near(R.similarity('邮资','运费').cosine,0);
});
test('Unicode character chunks preserve source identity and exact overlapping spans',()=>{
  const text='甲乙😀丁戊己庚辛壬癸子丑寅卯',doc={id:'U',text};
  const chunks=R.chunks([doc],8,2);assert.deepEqual(chunks.map(c=>[c.start,c.end]),[[0,8],[6,14]]);
  assert.equal(chunks[0].text,'甲乙😀丁戊己庚辛');assert.equal(chunks[1].text,'庚辛壬癸子丑寅卯');assert.equal(chunks[0].docId,'U');assert.equal(chunks[1].id,'U@6-14');assert.equal(doc.text,text);
  assert.equal(R.chunks([{id:'empty',text:''}],8).length,0);
  assert.equal(R.chunks([{id:'exact',text:'12345678'}],8,7).length,1);
  assert.deepEqual(R.chunks([{id:'A',text:'12345678'},{id:'B',text:'abcdefgh'}],8).map(c=>c.docId),['A','B']);
  for(const args of [[[doc],7,0],[[doc],161,0],[[doc],8,8],[[doc],8,-1]])assert.throws(()=>R.chunks(...args));
});
test('empty, non-finite, fractional and mistyped configuration fails before mutation',()=>{
  for(const bad of ['', ' ', 'NaN', 'Infinity', '0x10', '1.5', '1e2', false, null, {}, NaN, Infinity, 7, 161])assert.throws(()=>R.config({size:bad}),String(bad));
  for(const bad of ['',null,false,-1,100])assert.throws(()=>R.config({overlap:bad}));
  for(const bad of ['',0,5,1.5,NaN])assert.throws(()=>R.config({topK:bad}));
  for(const bad of ['', ' ',null,'x'.repeat(161)])assert.throws(()=>R.config({query:bad}));
  assert.throws(()=>R.config({caseId:'bad'}));assert.throws(()=>R.config({rerank:1}));assert.throws(()=>R.config({loose:'yes'}));assert.throws(()=>R.retrieve('a',[],'shipping',1,'true'));
  assert.equal(R.config({size:' 20 ',overlap:'3',topK:'2'}).size,20);
});
test('ranking uses observable scores and metadata, with stable ties and bounded candidates',()=>{
  const x=R.run(),top=x.retrieval.selected[0];assert.equal(top.chunk.docId,'SH2');
  near(top.finalScore,top.score+.2+.1);assert.equal(x.retrieval.initial[0].chunk.docId,'SH1');
  const no=R.run({rerank:false});assert.equal(no.retrieval.selected[0].chunk.docId,'SH1');near(no.retrieval.selected[0].finalScore,no.retrieval.selected[0].score);
  const rows=Array.from({length:5},(_,i)=>({id:'T'+i,docId:'T'+i,from:'2020-01-01',until:null,topic:'shipping',text:'运费'}));
  const result=R.retrieve('运费',rows,'shipping',4,true);assert.equal(result.candidates.length,4);assert.ok(!result.ranked.some(r=>r.chunk.id==='T4'));
  const unrelated=R.retrieve('xxxxx',rows,'shipping',4,true);assert.equal(unrelated.selected.length,0);
  assert.deepEqual(R.retrieve('运费',rows,'shipping',4,true),result);
});
test('default and all benchmark tasks produce full support without sharing hidden state',()=>{
  const before=JSON.stringify(R.DOCS);
  for(const caseId of Object.keys(R.CASES)){const c=R.CASES[caseId],x=R.run({caseId,query:c.query}),a=x.modes[1];assert.equal(a.result.value,c.value);assert.deepEqual([a.metrics.recall,a.metrics.supported,a.metrics.cited],[1,1,1]);assert.equal(x.modes[0].result.value,null);assert.equal(x.modes[0].metrics.supported,null);assert.equal(x.modes[0].metrics.cited,null);assert.equal(x.modes[3].result.reason,'conflict');assert.equal(x.modes[3].metrics.recall,1);assert.equal(x.modes[3].metrics.supported,null);}
  assert.equal(JSON.stringify(R.DOCS),before);assert.deepEqual(R.run(),R.run());
});
test('stale source has citation support but no current answer support or gold evidence',()=>{
  const a=actual({hideCurrent:true});assert.equal(a.result.value,12);assert.equal(a.evidence[0].docId,'SH1');assert.deepEqual([a.metrics.recall,a.metrics.supported,a.metrics.cited],[0,0,1]);
  const oracle=R.run({hideCurrent:true}).modes[2];assert.equal(oracle.result.value,8);assert.equal(oracle.metrics.recall,1);
  assert.equal(R.active(R.DOCS[0]),false);assert.equal(R.active(R.DOCS[1]),true);
});
test('answer support and citation support are separate, including nonexistent and wrong references',()=>{
  const a=actual({wrongCite:true});assert.equal(a.result.value,8);assert.deepEqual([a.metrics.recall,a.metrics.supported,a.metrics.cited],[1,1,0]);
  const normal=actual({});const missing={...normal.result,cites:[]},bad={...normal.result,cites:['does-not-exist']};
  assert.equal(R.evaluate(R.CASES.fee,normal.evidence,missing).cited,0);assert.equal(R.evaluate(R.CASES.fee,normal.evidence,bad).cited,0);
  const partial={...normal.result,cites:[normal.result.cites[0],'does-not-exist']};near(R.evaluate(R.CASES.fee,normal.evidence,partial).cited,.5);
});
test('chunk boundary loss, wrong retrieval and partial-phrase answer are different failure modes',()=>{
  const broken=actual({size:16,topK:4});assert.equal(broken.result.value,null);assert.equal(broken.metrics.recall,0);assert.equal(broken.result.reason,'missing');
  const loose=actual({size:15,topK:4,loose:true});assert.equal(loose.result.value,8);assert.deepEqual([loose.metrics.recall,loose.metrics.supported,loose.metrics.cited],[0,0,0]);
  const miss=actual({query:'礼盒 包装 服务费'});assert.equal(miss.evidence[0].docId,'PK1');assert.equal(miss.metrics.recall,0);assert.equal(miss.result.value,null);
  const empty=actual({query:'xyzxyz'});assert.equal(empty.evidence.length,0);assert.equal(empty.result.value,null);
  // A complete condition and amount do not require trailing punctuation.
  const c=R.CASES.fee,evidence=[{...R.chunks([R.DOCS[1]],100)[0],text:c.statement.slice(0,-1)}],a=R.answer(c,evidence);
  assert.equal(a.value,8);assert.deepEqual([R.evaluate(c,evidence,a).recall,R.evaluate(c,evidence,a).supported],[1,1]);
});
test('same-date conflicts abstain and cannot be hidden by reversing evidence order',()=>{
  const mode=R.run().modes[3],a=R.answer(R.CASES.fee,mode.evidence.slice().reverse());assert.equal(a.value,null);assert.equal(a.reason,'conflict');
  const invented={value:9,cites:[mode.evidence[0].id]};assert.equal(R.evaluate(R.CASES.fee,mode.evidence,invented).supported,0);assert.equal(R.evaluate(R.CASES.fee,mode.evidence,invented).cited,0);
});
test('exercise answers are independently derived; HTML IDs and script references stay local',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../rag.html'),'utf8'),ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
  const answers=[...html.matchAll(/<form class="numeric-exercise quiz"[^>]*data-answer="([^"]+)"/g)].map(m=>Number(m[1]));assert.deepEqual(answers,[1*2+2*1,4/(Math.sqrt(5)*Math.sqrt(5)),16-4].map(x=>Number(x.toFixed(12))));
  for(const answer of answers){assert.equal(L.checkNumber(String(answer),answer).correct,true);for(const raw of ['', 'NaN', 'Infinity',String(answer+1)])assert.equal(L.checkNumber(raw,answer).correct,false);}
  assert.equal((html.match(/class="choice-exercise quiz"/g)||[]).length,4);assert.equal((html.match(/class="numeric-exercise quiz"/g)||[]).length,3);
  for(const m of html.matchAll(/(?:src|href)="(assets\/[^"]+)"/g))assert.ok(fs.existsSync(path.join(__dirname,'..',m[1].split(/[?#]/)[0])),m[1]);
  assert.ok(!/<script[^>]+type="module"/.test(html));assert.ok(!/<script[^>]+src="https?:/.test(html));
  const source=fs.readFileSync(path.join(__dirname,'../assets/rag.js'),'utf8');assert.ok(!/\bfetch\s*\(/.test(source));
});
console.log(JSON.stringify({test:'rag',passed,exercises:7,default:actual({}).metrics,stale:actual({hideCurrent:true}).metrics,wrongCitation:actual({wrongCite:true}).metrics,partialCondition:actual({size:15,topK:4,loose:true}).metrics}));
