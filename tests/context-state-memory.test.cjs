'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const M=require('../assets/context-state-memory.js'),L=require('../assets/lesson.js');
let count=0;function test(name,fn){fn();count++;console.log('PASS '+name);}
const altered=(state,kind)=>({...state,summary:M.makeSummary(state.records,kind)});
test('independent record ledger has six known facts and 23 history slots',()=>{
  const s=M.initial();assert.equal(s.records.length,5);assert.equal(s.records.reduce((n,r)=>n+r.units,0),6+5+4+4+4);
  assert.deepEqual(M.ledger(s.records).values,{bookId:'M1',quantity:2,budgetCents:7500,priceCents:3500,shippingCents:800,stock:3});
  assert(Object.isFrozen(M.RECORDS[0].facts));assert.equal(M.ledger(s.records).origins.budgetCents,'E1');
});
test('default window excludes early facts without deleting system records',()=>{
  const s=M.initial(),before=JSON.stringify(s),a=M.analyze(s);
  assert.equal(a.context.available,24-4-4-4);assert.equal(a.context.used,12);assert.deepEqual(a.context.blocks.map(x=>x.id),['E3','E4','E5']);
  assert.deepEqual(a.context.skipped,['E1','E2']);assert.equal(a.answer.complete,false);assert.equal(a.answer.missing.length,6);
  assert.equal(s.records.length,5);assert.equal(M.ledger(s.records).values.budgetCents,7500);assert.equal(JSON.stringify(s),before);
});
test('recent selection keeps whole contiguous suffix rather than skipping an oversized record',()=>{
  const s=M.initial(),c=M.selectContext(s,{window:23});assert.equal(c.available,11);assert.deepEqual(c.blocks.map(x=>x.id),['E4','E5']);assert.equal(c.used,8);
  const no=M.selectContext(s,{window:12});assert.equal(no.available,0);assert.equal(no.blocks.length,0);assert.equal(no.used,0);
});
test('window 35 fits all records and matches independent price and budget arithmetic',()=>{
  const a=M.analyze(M.initial(),{window:35});assert.equal(a.context.used,23);assert.equal(a.context.remaining,0);assert.equal(a.context.blocks.length,5);
  assert.equal(a.answer.totalCents,3500*2+800);assert.equal(a.answer.totalCents-7500,300);assert.equal(a.answer.withinBudget,false);assert.equal(a.answer.inStock,true);assert(a.confirmed);
});
test('retrieval selects original evidence with exact provenance and no hidden fact access',()=>{
  const a=M.analyze(M.initial(),{strategy:'retrieve'});assert.deepEqual(a.context.blocks.map(x=>x.id),['E1','E2']);assert.equal(a.context.used,11);assert.equal(a.context.remaining,1);assert(a.confirmed);
  assert.equal(a.answer.totalCents,7800);assert.deepEqual(a.checks.map(x=>x.sourceId),['E1','E1','E1','E2','E2','E2']);assert(a.checks.every(x=>x.status==='verified'));
});
test('retrieval top-k, field selection and capacity independently cause missing evidence',()=>{
  const s=M.initial();for(const opts of [{topK:1},{query:'request'},{window:22}]){const a=M.analyze(s,{strategy:'retrieve',...opts});assert.deepEqual(a.context.blocks.map(x=>x.id),['E1']);assert(a.answer.missing.includes('shippingCents'));assert.equal(a.confirmed,false);}
  const quote=M.analyze(s,{strategy:'retrieve',query:'quote'});assert.deepEqual(quote.context.blocks.map(x=>x.id),['E2']);assert(quote.answer.missing.includes('budgetCents'));
});
test('faithful summary reduces occupied slots but preserves this task facts',()=>{
  const a=M.analyze(M.initial(),{strategy:'summary'});assert.equal(a.context.used,8);assert.equal(a.answer.totalCents,7800);assert.equal(a.answer.facts.budgetCents,7500);assert(a.confirmed);
  const no=M.analyze(M.initial(),{strategy:'summary',window:19});assert.equal(no.context.available,7);assert.equal(no.context.blocks.length,0);assert.deepEqual(no.context.skipped,['S']);
});
test('lossy summary does not silently treat missing shipping and stock as zero',()=>{
  const a=M.analyze(altered(M.initial(),'lossy'),{strategy:'summary'});assert.equal(a.context.used,5);assert.deepEqual(a.answer.missing,['shippingCents','stock']);assert.equal(a.answer.totalCents,null);assert.equal(a.answer.complete,false);assert.equal(a.confirmed,false);
});
test('distorted budget produces a wrong candidate conclusion that source checking rejects',()=>{
  const a=M.analyze(altered(M.initial(),'distorted'),{strategy:'summary'});assert.equal(a.answer.totalCents,7800);assert.equal(a.answer.facts.budgetCents,9000);assert.equal(a.answer.withinBudget,true);assert.equal(a.confirmed,false);
  const bad=a.checks.filter(x=>x.status!=='verified');assert.equal(bad.length,1);assert.deepEqual(bad[0],{key:'budgetCents',value:9000,sourceId:'E1',status:'conflict',original:7500});
});
test('candidate calculation receives selected blocks only and pauses on conflicts',()=>{
  assert.deepEqual(M.infer([]).missing,M.KEYS);const blocks=M.selectContext(M.initial(),{strategy:'retrieve'}).blocks;
  blocks.push({facts:{budgetCents:9000}});const a=M.infer(blocks);assert.equal(a.complete,false);assert.deepEqual(a.conflicts,['budgetCents']);assert.equal(a.totalCents,null);
});
test('serialization followed by reset and restoration actually rebuilds independent objects',()=>{
  const original=M.initial(),saved=M.serialize(original);let process=M.restart();assert.equal(process.records.length,0);assert.equal(process.summary,null);
  process=M.restore(saved);assert.deepEqual(process,original);process.records[0].facts.budgetCents=10;assert.equal(original.records[0].facts.budgetCents,7500);assert.equal(M.RECORDS[0].facts.budgetCents,7500);
});
test('summary-only restoration cannot resurrect missing sources or query original records',()=>{
  const restored=M.restore(M.serialize(M.initial(),'summary'));assert.equal(restored.records.length,0);const a=M.analyze(restored,{strategy:'summary'});
  assert.equal(a.answer.totalCents,7800);assert.equal(a.answer.complete,true);assert.equal(a.confirmed,false);assert(a.checks.every(x=>x.status==='missing'));
  assert.equal(M.analyze(restored,{strategy:'retrieve'}).context.blocks.length,0);assert.throws(()=>M.makeSummary(restored.records,'faithful'),/原始 E1\/E2 不齐/);
});
test('valid snapshot schema is not a guarantee of summary truth',()=>{
  const raw=JSON.parse(M.serialize(M.initial()));raw.summary.claims.budgetCents=9000;
  const s=M.restore(JSON.stringify(raw));assert.equal(s.summary.kind,'faithful');const a=M.analyze(s,{strategy:'summary'});assert.equal(a.answer.withinBudget,true);assert.equal(a.confirmed,false);assert(a.checks.some(x=>x.status==='conflict'));
});
test('wrong source binding is distinguishable from fact mismatch',()=>{
  const raw=JSON.parse(M.serialize(M.initial()));raw.summary.sources.budgetCents='E3';const a=M.analyze(M.restore(JSON.stringify(raw)),{strategy:'summary'});const check=a.checks.find(x=>x.key==='budgetCents');assert.equal(check.status,'missing');assert.equal(check.sourceId,'E3');assert.equal(a.confirmed,false);
});
test('unknown null survives snapshot roundtrip and remains missing to the candidate',()=>{
  const s=M.initial();s.summary.claims.shippingCents=null;const restored=M.restore(M.serialize(s));assert.equal(restored.summary.claims.shippingCents,null);
  const a=M.analyze(restored,{strategy:'summary'});assert(a.answer.missing.includes('shippingCents'));assert.equal(a.answer.totalCents,null);
});
test('invalid snapshot parsing, versions and fields fail without modifying original state',()=>{
  const s=M.initial(),before=JSON.stringify(s);for(const raw of ['', ' ',null,undefined,'{','[]','null','x'.repeat(50001)])assert.throws(()=>M.restore(raw));
  for(const [key,v] of [['schemaVersion',2],['datasetVersion','old'],['taskId','other']]){const changed=JSON.parse(before);changed[key]=v;assert.throws(()=>M.restore(JSON.stringify(changed)),/版本或任务 ID/);}
  const extra=JSON.parse(before);extra.cursor=5;assert.throws(()=>M.restore(JSON.stringify(extra)),/字段/);assert.equal(JSON.stringify(s),before);
});
test('original record tampering, duplication and reordering are rejected',()=>{
  for(const change of [s=>s.records[0].facts.budgetCents=9000,s=>s.records[0].text='新预算',s=>s.records[0].units=0,s=>s.records.push(s.records[0]),s=>s.records.reverse(),s=>s.records[0].id='unknown']){const s=M.initial();change(s);assert.throws(()=>M.restore(JSON.stringify(s)));}
});
test('summary fields reject non-finite numbers, strings, unsupported values and missing source mappings',()=>{
  for(const v of ['7500',-1,1.1,1000001]){const s=M.initial();s.summary.claims.budgetCents=v;assert.throws(()=>M.restore(JSON.stringify(s)));}
  const over=M.serialize(M.initial()).replace('"budgetCents": 7500','"budgetCents": 1e400');assert.throws(()=>M.restore(over));
  for(const mutate of [s=>s.summary.claims.quantity=0,s=>s.summary.claims.stock=21,s=>s.summary.claims.bookId='wrong',s=>s.summary.units=0,s=>delete s.summary.sources.budgetCents,s=>s.summary.sources.budgetCents='missing',s=>s.summary.claims.unknown=1]){const s=M.initial();mutate(s);assert.throws(()=>M.restore(JSON.stringify(s)));}
});
test('configuration rejects blank nonfinite coercion and bounds with no mutation',()=>{
  for(const raw of ['', ' ',null,true,NaN,Infinity,11,81,'24.5','1e2','0x18',{}])assert.throws(()=>M.config({window:raw}));
  for(const p of [{strategy:'other'},{query:'other'},{topK:0},{topK:3},{topK:false}])assert.throws(()=>M.config(p));
  assert.equal(M.config({window:' 24 '}).window,24);assert.throws(()=>M.serialize(M.initial(),'unknown'));assert.throws(()=>M.serialize(M.restart(),'summary'));
});
test('fresh processes and selection outputs cannot mutate shared records',()=>{
  const a=M.initial(),b=M.initial();a.records[0].facts.quantity=5;assert.equal(b.records[0].facts.quantity,2);const ctx=M.selectContext(b,{strategy:'retrieve'});ctx.blocks[0].facts.quantity=4;assert.equal(b.records[0].facts.quantity,2);
  assert.equal(M.nextStage(0),1);assert.equal(M.nextStage(3),4);assert.equal(M.nextStage(4),4);assert.equal(M.nextStage(undefined),1);
});
test('three numerical exercises use independent calculations and reject empty/wrong entries',()=>{
  for(const expected of [24-4-4-4,6+5,3500*2+800-7500]){assert(L.checkNumber(String(expected),expected,0,0).correct);for(const raw of ['', 'NaN','Infinity',String(expected+1)])assert.equal(L.checkNumber(raw,expected,0,0).correct,false);}
  assert.equal(L.checkNumber('3',300,0,0).correct,false);
});
test('HTML declares unique controls, eight exercises, local runtime and explicit simulation boundaries',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../context-state-memory.html'),'utf8'),js=fs.readFileSync(path.join(__dirname,'../assets/context-state-memory.js'),'utf8'),ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
  for(const [,id] of js.matchAll(/\$\('([^']+)'\)/g))assert(ids.includes(id),'missing '+id);
  for(const id of ['amStatePanel','amContextPanel','amAnswerPanel','amSourcePanel'])assert(ids.includes(id));
  assert.equal((html.match(/class="numeric-exercise"/g)||[]).length,3);assert.equal((html.match(/class="choice-exercise"/g)||[]).length,5);
  assert(html.includes('data-chapter="G.05"'));assert(html.includes('没有真正重启进程'));assert(html.includes('不是实际 Token'));assert(html.includes('2026-10-24'));
  assert(html.includes('platform.claude.com/docs/en/build-with-claude/context-windows'));assert(html.includes('docs.python.org/3/library/json.html'));
  assert(!js.includes('innerHTML'));assert(!js.includes('fetch('));assert(!js.includes('localStorage'));assert(!js.includes('eval('));
  for(const [,asset] of html.matchAll(/(?:href|src)="(assets\/[^"?]+)(?:\?[^"]*)?"/g))assert(fs.existsSync(path.join(__dirname,'..',asset)),asset);
});
// This event-contract double does not render layout or implement native browser focus.
function page(){
  const html=fs.readFileSync(path.join(__dirname,'../context-state-memory.html'),'utf8'),js=fs.readFileSync(path.join(__dirname,'../assets/context-state-memory.js'),'utf8'),elements=new Map();
  function element(){return {textContent:'',hidden:false,disabled:false,value:'',children:[],listeners:{},append(...items){this.children.push(...items);},replaceChildren(...items){this.children=items;},addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);},fire(type){if(type==='click'&&this.disabled)return;for(const fn of this.listeners[type]||[])fn({target:this});}};}
  for(const m of html.matchAll(/<([a-z]+)\b[^>]*\bid="([^"]+)"[^>]*>/g)){const e=element();e.hidden=/\shidden(?:\s|>)/.test(m[0]);e.value=(m[0].match(/\bvalue="([^"]+)"/)||[])[1]||'';if(m[1]==='select'){const body=html.match(new RegExp('<select[^>]*id="'+m[2]+'"[^>]*>([\\s\\S]*?)</select>'))[1];e.value=(body.match(/<option value="([^"]+)"/)||[])[1]||'';}elements.set(m[2],e);}
  const context={document:{getElementById:id=>elements.get(id),createElement:element}};vm.createContext(context);vm.runInContext(js,context);return id=>elements.get(id);
}
test('current request does not reintroduce book and quantity facts absent from selected history',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../context-state-memory.html'),'utf8');assert(html.includes('请按此前约束继续核对报价是否满足预算，仍只报价'));
  assert(!html.includes('当前问题固定：按原约束判断 M1 两本'));assert(!html.includes('当前任务是：“按原约束判断 M1 两本'));
  assert.deepEqual(M.analyze(M.initial()).answer.missing,M.KEYS);
});
test('invalid window immediately invalidates old verified results and restores controls after repair',()=>{
  const $=page();$('amStrategy').value='retrieve';$('amStrategy').fire('change');$('amAll').fire('click');$('amCompare').fire('click');
  assert.match($('amConclusion').textContent,/原始来源复核通过/);assert.equal($('amComparison').hidden,false);$('amSaveFull').fire('click');const saved=$('amSnapshot').value;
  $('amWindow').value='';$('amWindow').fire('input');assert.match($('amStage').textContent,/^0\/4/);assert.match($('amError').textContent,/总窗口/);assert.match($('amCounts').textContent,/旧窗口配额与结果已失效/);
  for(const id of ['amStatePanel','amContextPanel','amAnswerPanel','amSourcePanel','amComparison'])assert.equal($(id).hidden,true,id);
  for(const id of ['amNext','amBack','amAll','amCompare'])assert.equal($(id).disabled,true,id);
  assert.equal($('amAnswer').textContent,'');assert.equal($('amConclusion').textContent,'');assert.equal($('amSources').children.length,0);assert.equal($('amSnapshot').value,saved);
  $('amWindow').value='Infinity';$('amWindow').fire('change');assert.match($('amStage').textContent,/^0\/4/);assert.equal($('amAnswerPanel').hidden,true);
  $('amWindow').value='24';$('amWindow').fire('input');assert.equal($('amError').textContent,'');assert.equal($('amNext').disabled,false);assert.equal($('amAll').disabled,false);assert.equal($('amCompare').disabled,false);assert.equal($('amBack').disabled,true);assert.equal($('amAnswerPanel').hidden,true);assert.equal($('amComparison').hidden,true);
  $('amAll').fire('click');assert.match($('amConclusion').textContent,/原始来源复核通过/);assert.match($('amAnswer').textContent,/7800/);$('amSaveFull').fire('click');assert.equal($('amSnapshot').value,saved);
});
console.log(`context-state-memory: ${count} checks passed`);
