'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const A=require('../assets/recommendation-feedback.js'),copy=x=>JSON.parse(JSON.stringify(x));let passed=0;
function test(name,fn){fn();passed++;console.log('PASS '+name);}
test('independent default: six exposures, four mature rows, two positive, two unknown',()=>{
  const r=A.analyze(),s=r.summary;
  assert.deepEqual([s.requests,s.users,s.recalled,s.reranked,s.exposures,s.mature,s.positive,s.negative,s.pending,s.noExposure],[3,2,9,6,6,4,2,2,2,3]);
  assert.deepEqual(r.samples.map(x=>[x.exposure,x.label]),[['E1',1],['E2',0],['E3',1],['E4',0],['E5',null],['E6',null]]);
  assert.equal(s.rate,2/4);assert.equal(s.prematureRate,2/6);assert.equal(s.allCandidateRate,2/9);
});
test('real local pipeline obeys distinct-category rule instead of calling scores probabilities',()=>{
  const p=A.pipeline(A.REQUESTS[0]);assert.deepEqual(p.recalled,['A','B','C']);assert.deepEqual(p.ranked,['A','B','C']);assert.deepEqual(p.reranked,['A','C']);
  assert.deepEqual(A.analyze().chains.map(x=>x.reranked),[['A','C'],['B','C'],['A','D']]);
});
test('same user/item in different requests remains different exposures',()=>{const rows=A.analyze({cutoff:40}).samples.filter(x=>x.item==='A');assert.deepEqual(rows.map(x=>[x.request,x.label]),[['R1',1],['R3',0]]);});
test('independent time reference; observed positives wait for full cohort maturity',()=>{
  for(const [cutoff,exposures,mature,positive,pending] of [[0,0,0,0,0],[6,2,0,0,2],[16,4,2,1,2],[25,6,2,1,4],[26,6,4,2,2],[28,6,4,2,2],[36,6,6,3,0],[40,6,6,3,0]]){
    const s=A.analyze({cutoff}).summary;assert.deepEqual([s.exposures,s.mature,s.positive,s.pending],[exposures,mature,positive,pending],'T='+cutoff);
  }
  const r=A.analyze({cutoff:25}),e3=r.samples.find(x=>x.exposure==='E3');assert.equal(e3.observedPositive,true);assert.equal(e3.label,null);
  assert.equal(A.analyze({cutoff:28}).summary.observedPositive,3);
});
test('click window excludes late click and consumption uses its own threshold',()=>{
  const c=A.analyze({task:'click'});assert.equal(c.summary.positive,4);assert.equal(c.summary.mature,6);assert.equal(c.summary.rate,4/6);
  const x=c.samples.find(x=>x.exposure==='E4');assert.equal(x.label,0);assert.deepEqual(x.outside,['K3']);
  assert.equal(A.analyze().samples.find(x=>x.exposure==='E4').label,0);
});
test('window endpoint and 60-second threshold are inclusive',()=>{
  const events=A.fixture().filter(x=>!['V1'].includes(x.id));events.push({id:'BOUND',type:'consume',request:'R1',user:'U1',item:'A',time:16,exposure:'E1',seconds:60});
  assert.equal(A.analyze({cutoff:16},events).samples[0].label,1);events.at(-1).time=17;assert.equal(A.analyze({cutoff:40},events).samples[0].label,0);
  events.at(-1).time=16;events.at(-1).seconds=59;assert.equal(A.analyze({cutoff:40},events).samples[0].label,0);
});
test('explicit one-star rating can coexist with mature consumption positive',()=>{const e=A.analyze({cutoff:40}).samples.find(x=>x.exposure==='E6');assert.equal(e.label,1);assert.deepEqual(e.ratings,[{id:'S2',stars:1}]);assert.deepEqual(A.analyze().samples[1].ratings,[]);});
test('same event retries do not inflate exposure or feedback counts',()=>{
  const a=A.analyze(),b=A.analyze({scenario:'duplicate'});assert.deepEqual(b.samples,a.samples);assert.equal(b.summary.duplicates,2);assert.equal(b.summary.raw,18);assert.equal(b.summary.unique,16);assert.equal(b.summary.rate,a.summary.rate);
});
test('missing exposure isolates orphan click and consumption; no backfilled sample',()=>{
  const r=A.analyze({scenario:'missing'});assert.deepEqual(r.issues.map(x=>x.id),['K2','V3']);assert(!r.samples.some(x=>x.exposure==='E3'));
  assert.deepEqual([r.summary.exposures,r.summary.mature,r.summary.positive,r.summary.pending,r.summary.noExposure],[5,3,1,2,4]);assert.equal(r.summary.rate,1/3);
});
test('binding checks request, user, item, time and exposure independently',()=>{
  for(const patch of [{request:'R3'},{user:'U2'},{item:'C'},{time:0},{exposure:'missing'}]){
    const events=A.fixture();events.push({...copy(events[2]),id:'BAD',...patch});const r=A.analyze({},events);assert(r.issues.some(x=>x.id==='BAD'));assert.equal(r.feedback.length,10);assert.equal(r.summary.positive,2);
  }
  assert(A.analyze({scenario:'binding'}).issues.some(x=>x.id==='BAD'));
});
test('conflicting ID is quarantined in either arrival order, including dependent feedback',()=>{
  const events=A.fixture('conflict'),a=A.analyze({},events),b=A.analyze({},events.slice().reverse());assert.deepEqual(a.samples,b.samples);assert.deepEqual(a.issues,b.issues);
  assert.deepEqual(a.issues.map(x=>x.id),['E3','K2','V3']);assert.equal(a.summary.exposures,5);assert.equal(a.summary.positive,1);
});
test('future events are filtered before duplicate conflict checks',()=>{
  const events=A.fixture();events.push({...copy(events[0]),time:50,item:'C'});assert.equal(A.analyze({},events).summary.exposures,6);assert.equal(A.analyze({cutoff:60},events).summary.exposures,5);
});
test('exposure must belong to displayed plan; extra exposure row cannot double denominator',()=>{
  const events=A.fixture();events.push({...copy(events[0]),id:'HIDDEN',item:'B'}, {...copy(events[0]),id:'SECOND'});const r=A.analyze({},events);assert.equal(r.summary.exposures,6);assert.deepEqual(r.issues.map(x=>x.id),['HIDDEN','SECOND']);
});
test('empty exposure denominator yields unknown rather than zero rate',()=>{const r=A.analyze({cutoff:0});assert.equal(r.summary.rate,null);assert.equal(r.summary.prematureRate,null);assert.equal(r.summary.noExposure,3);});
test('malformed values and enumerations are rejected without implicit coercion',()=>{
  for(const cutoff of ['', ' ',null,false,NaN,Infinity,-1,61,2.5,'1e1','0x10','26minutes'])assert.throws(()=>A.analyze({cutoff}));
  for(const raw of [null,[],{task:'other'},{task:'__proto__'},{scenario:'other'}])assert.throws(()=>A.analyze(raw));
  for(const patch of [{time:NaN},{time:-1},{seconds:Infinity},{seconds:-1}]){const e=copy(A.EVENTS[3]);Object.assign(e,patch);assert.throws(()=>A.analyze({},[e]));}
  for(const stars of [0,6,1.5,NaN]){const e=copy(A.EVENTS[4]);e.stars=stars;assert.throws(()=>A.analyze({},[e]));}
  assert.throws(()=>A.analyze({},{}));assert.throws(()=>A.analyze({},[{id:'bad'}]));assert.equal(A.config({cutoff:'0'}).cutoff,0);
});
test('returned values and custom logs do not mutate snapshot or future runs',()=>{const events=A.fixture(),before=JSON.stringify(events),r=A.analyze({},events);r.samples[0].feedback.length=0;r.chains[0].scores.A=999;assert.equal(JSON.stringify(events),before);assert.equal(A.analyze().chains[0].scores.A,9);assert.equal(A.analyze().summary.positive,2);assert(Object.isFrozen(A.EVENTS[0]));});
const html=fs.readFileSync(path.join(__dirname,'../recommendation-feedback.html'),'utf8'),source=fs.readFileSync(path.join(__dirname,'../assets/recommendation-feedback.js'),'utf8');
test('eight exercises, unique controls, static contracts and local assets',()=>{
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);assert.equal((html.match(/class="(?:numeric|choice)-exercise"/g)||[]).length,8);
  assert(html.includes('data-chapter="C.01"'));assert(html.includes('2026-10-24'));for(const m of source.matchAll(/\$\('([^']+)'\)/g))assert(ids.includes(m[1]),m[1]);
  for(const m of html.matchAll(/(?:src|href)="(assets\/[^"?]+)(?:\?[^"]*)?"/g))assert(fs.existsSync(path.join(__dirname,'..',m[1])));
  for(const forbidden of ['innerHTML','fetch(','localStorage','eval(','setTimeout('])assert(!source.includes(forbidden));
});
test('numeric exercise answers have independent references and reject invalid submissions',()=>{
  const L=require('../assets/lesson.js'),expected=[new Set(['U1','U2','U1']).size,2+2,2/4*100,1+1+1+1],answers=[...html.matchAll(/class="numeric-exercise"[^>]*data-answer="([^"]+)"/g)].map(m=>Number(m[1]));assert.deepEqual(answers,expected);
  for(const answer of answers){assert(L.checkNumber(String(answer),answer).correct);for(const bad of ['', 'NaN','Infinity',String(answer+1)])assert(!L.checkNumber(bad,answer).correct);}
});
test('UI progresses, changed configs hide stale output, invalid input resets stage, reset restores contract',()=>{
  const els={};class Element{constructor(){this.value='';this.hidden=false;this.disabled=false;this.textContent='';this.children=[];this.handlers={};}addEventListener(name,fn){this.handlers[name]=fn;}appendChild(child){this.children.push(child);}replaceChildren(){this.children=[];}}
  for(const m of html.matchAll(/\bid="([^"]+)"/g))els[m[1]]=new Element();Object.assign(els.rfCutoff,{value:'26'});els.rfTask.value='consume';els.rfScenario.value='clean';
  vm.runInNewContext(source,{document:{getElementById:id=>els[id],createElement:()=>new Element()}});
  const fire=(id,name='click')=>els[id].handlers[name]();assert(els.rfSamplesPanel.hidden);fire('rfNext');assert(!els.rfChainPanel.hidden);assert(els.rfEventsPanel.hidden);fire('rfNext');assert(!els.rfEventsPanel.hidden);fire('rfNext');assert(!els.rfSamplesPanel.hidden);assert(els.rfComparePanel.hidden);fire('rfNext');assert(!els.rfComparePanel.hidden);assert(els.rfNext.disabled);assert(els.rfSampleSummary.textContent.includes('2/4'));
  els.rfCutoff.value='';fire('rfCutoff','input');assert(els.rfSamplesPanel.hidden);assert(els.rfComparePanel.hidden);fire('rfRun');assert(els.rfError.textContent.includes('整数'));assert(els.rfStage.textContent.includes('准备'));
  els.rfCutoff.value='40';fire('rfCutoff','input');fire('rfRun');assert(els.rfSampleSummary.textContent.includes('3/6'));els.rfScenario.value='missing';fire('rfScenario','change');assert(els.rfSamplesPanel.hidden);fire('rfRun');assert(els.rfDiagnostics.textContent.includes('K2'));
  fire('rfReset');assert.equal(els.rfCutoff.value,'26');assert.equal(els.rfScenario.value,'clean');assert.equal(els.rfTask.value,'consume');assert(els.rfComparePanel.hidden);fire('rfCompare');assert(els.rfSampleSummary.textContent.includes('2/4'));fire('rfMature');assert(els.rfSampleSummary.textContent.includes('3/6'));
});
test('streaming attribution lab: origin, window length, ignore masks and cross-session bug match exact 5-event timeline',()=>{
  assert.deepEqual(A.STREAM_EVENTS.map(e=>e.id),['e1','c1','v1','e2','v2']);
  // 1. exposure + short (W=5): e1=[0,5] misses v1@6 & v2@15 (correct short-window label 0); e2=[12,17] negative 0
  const es=A.analyzeStream({origin:'exposure',windowMode:'short',crossSessionBug:false});
  assert.deepEqual(es.samples.map(s=>[s.exposure,s.entersTraining,s.label]),[['e1',true,0],['e2',true,0]]);
  assert.equal(es.summary.outsideWindow,1);assert.equal(es.summary.masked,0);assert.equal(es.summary.misattributedCount,0);
  // 2. exposure + long (W=16): e1=[0,16] hits v1 & v2 => 1; e2=[12,28] immature at T=18 => ignore
  const el=A.analyzeStream({origin:'exposure',windowMode:'long',crossSessionBug:false});
  assert.deepEqual(el.samples.map(s=>[s.exposure,s.entersTraining,s.label]),[['e1',true,1],['e2',false,'ignore']]);
  assert.deepEqual(el.samples[0].hits,['v1','v2']);assert.equal(el.summary.masked,1);
  // 3. click + short (W=5): e1 clicks at 2 => [2,7] captures v1@6 => 1; e2 unclicked => ignore mask
  const cs=A.analyzeStream({origin:'click',windowMode:'short',crossSessionBug:false});
  assert.deepEqual(cs.samples.map(s=>[s.exposure,s.entersTraining,s.label]),[['e1',true,1],['e2',false,'ignore']]);
  assert.deepEqual(cs.samples[0].hits,['v1']);assert.deepEqual(cs.samples[0].lateMissed,['v2']);
  // 4. click + long (W=16): e1 [2,18] captures v1 & v2 => 1; e2 unclicked => ignore mask
  const cl=A.analyzeStream({origin:'click',windowMode:'long',crossSessionBug:false});
  assert.deepEqual(cl.samples.map(s=>[s.exposure,s.entersTraining,s.label]),[['e1',true,1],['e2',false,'ignore']]);
  assert.deepEqual(cl.samples[0].hits,['v1','v2']);
  // 5. combined attribution and missing mask bugs across all 4 (origin x window): unclicked e2 gets misattributed v2 and flips to positive 1
  for(const origin of ['exposure','click']){
    for(const windowMode of ['short','long']){
      const masked=A.analyzeStream({origin,windowMode,crossSessionBug:true}).samples[1];
      assert.equal(masked.hasMisattributed,true);
      assert.equal(masked.label,origin==='exposure'&&windowMode==='short'?1:'ignore');
      const skipped=A.analyzeStream({origin,windowMode,skipMask:true}).samples[1];
      assert.equal(skipped.label,0);
      assert.equal(skipped.hasMisattributed,false);
      const b=A.analyzeStream({origin,windowMode,crossSessionBug:true,skipMask:true});
      const e2=b.samples.find(s=>s.exposure==='e2');
      assert.equal(e2.clicked,false);assert.equal(e2.entersTraining,true);assert.equal(e2.label,1);assert.equal(e2.anomalous,true);
      assert.equal(b.summary.misattributedCount,1);
    }
  }
  for(const bad of [null,[],{origin:'bad'},{windowMode:'medium'},{crossSessionBug:'yes'}])assert.throws(()=>A.analyzeStream(bad));
});
test('streaming attribution UI updates live table, detective reveal toggles cleanly, and label-for ids exist',()=>{
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  for(const m of html.matchAll(/<label\b[^>]*\bfor="([^"]+)"/g))assert(ids.includes(m[1]),'missing label-for '+m[1]);
  const els={};class Element{constructor(){this.value='';this.checked=false;this.hidden=false;this.disabled=false;this.textContent='';this.children=[];this.handlers={};}addEventListener(name,fn){this.handlers[name]=fn;}appendChild(child){this.children.push(child);}replaceChildren(){this.children=[];}}
  for(const id of ids)els[id]=new Element();Object.assign(els.rfCutoff,{value:'26'});els.rfTask.value='consume';els.rfScenario.value='clean';
  els.rfAttrOrigin.value='exposure';els.rfStreamWindow.value='short';els.rfDetectiveReveal.hidden=true;
  vm.runInNewContext(source,{document:{getElementById:id=>els[id],createElement:()=>new Element()}});
  assert(els.rfStreamSummary.textContent.includes('5 分钟内无转化，16 分钟内有转化'));
  els.rfAttrOrigin.value='click';els.rfAttrOrigin.handlers.change();assert(els.rfStreamSummary.textContent.includes('ignore 掩码 1'));
  els.rfCrossBug.checked=true;els.rfCrossBug.handlers.change();assert.match(els.rfStreamSummary.textContent,/掩码拦截/);
  els.rfSkipMask.checked=true;els.rfSkipMask.handlers.change();assert(els.rfStreamSummary.textContent.includes('跨会话错连污染'));
  assert.equal(els.rfDetectiveReveal.hidden,true);els.rfDetectiveBtn.handlers.click();assert.equal(els.rfDetectiveReveal.hidden,false);
  els.rfStreamReset.handlers.click();assert.equal(els.rfCrossBug.checked,false);assert.equal(els.rfAttrOrigin.value,'exposure');
});
console.log(JSON.stringify({test:'recommendation-feedback',passed,exercises:8,default:A.analyze().summary}));
