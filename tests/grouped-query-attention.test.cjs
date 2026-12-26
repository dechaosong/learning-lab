'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const base=path.resolve(__dirname,'..'),fixture=process.env.LEARNING_LAB_FIXTURE_ROOT?path.resolve(process.env.LEARNING_LAB_FIXTURE_ROOT):base;
const C=require(path.join(base,'assets/grouped-query-attention-core.js')),html=fs.readFileSync(path.join(base,'grouped-query-attention.html'),'utf8'),script=fs.readFileSync(path.join(base,'assets/grouped-query-attention.js'),'utf8');
const copy=x=>JSON.parse(JSON.stringify(x));
function near(a,b,t=1e-11){assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=t*Math.max(1,Math.abs(a),Math.abs(b)),`${a} != ${b}`);}
function nested(a,b){assert.equal(a.length,b.length);a.forEach((x,i)=>Array.isArray(x)?nested(x,b[i]):near(x,b[i]));}
// Independent scalar reference: no core projections, mapping, matrix multiply, softmax or forward.
const X=[[1,0,0,0],[0,1,0,0],[1,1,1,0],[0,1,0,1]];
function reference(x,n){
 const q=[],k=[],v=[],heads=[],output=x.map(()=>[0,0,0,0]);
 for(let h=0;h<8;h++)q.push(x.map(r=>[r[0]+h*r[2]/8,h*r[0]/8+r[1]-r[3]/2]));
 for(let g=0;g<n;g++){const b=8*g/n;k.push(x.map(r=>[r[0]+b*r[1]/8+b*r[2]/4,b*r[0]/4+r[1]-b*r[3]/8]));v.push(x.map(r=>[2*r[0]-b*r[1]/4+r[2]+(-1+b/8)*r[3],b*r[0]/4+2*r[1]+(-1+b/8)*r[2]+r[3]]));}
 for(let h=0;h<8;h++){
  const g=Math.trunc(h*n/8),rows=[]; // Independently evaluated continuous grouping.
  for(let t=0;t<x.length;t++){
   const logits=[];for(let j=0;j<=t;j++)logits.push((q[h][t][0]*k[g][j][0]+q[h][t][1]*k[g][j][1])/Math.SQRT2);
   // Ratios use a separately selected origin and scalar loops rather than production softmax.
   const origin=logits.reduce((a,b)=>a>b?a:b,-Infinity),exp=[];let sum=0;
   for(const l of logits){const e=Math.exp(l-origin);exp.push(e);sum+=e;}
   const p=exp.map(e=>e/sum),z=[0,0];for(let j=0;j<=t;j++)for(let d=0;d<2;d++)z[d]+=p[j]*v[g][j][d];
   rows.push({scores:logits,p,z});for(let d=0;d<2;d++){output[t][d]+=z[d]/8;output[t][d+2]+=(h%2?-1:1)*z[d]/8;}
  }heads.push(rows);
 }return {q,k,v,heads,output};
}
assert.equal(C.VERSION,'d15-original-v1');assert.deepEqual(C.INPUT,X);assert.ok(Object.isFrozen(C.INPUT)&&Object.isFrozen(C.INPUT[0]));assert.throws(()=>{C.INPUT[0][0]=7;},TypeError);
const fixedSignature=JSON.stringify(C.INPUT),modes={};let comparisons=0;
for(const n of [8,2,1]){
 for(const input of [X,[[0,0,0,0]],[[2,-1,0,.5],[-1,2,.5,1],[0,1,-1,0]],[[1,1,1,1],[1,1,1,1]],Array.from({length:5},(_,t)=>[t-2,2-t,t%2,-.5*t])]){
  const r=C.forward(input,n),ref=reference(input,n);nested(r.q,ref.q);nested(r.k,ref.k);nested(r.v,ref.v);nested(r.output,ref.output);
  assert.equal(r.heads.length,8);assert.equal(r.concat[0].length,16);assert.equal(r.output[0].length,4);
  r.heads.forEach((a,h)=>a.output.forEach((z,t)=>{nested(z,ref.heads[h][t].z);nested(a.scores[t],ref.heads[h][t].scores);nested(a.probabilities[t],ref.heads[h][t].p);near(a.probabilities[t].reduce((u,v)=>u+v,0),1);assert.equal(a.probabilities[t].length,t+1);comparisons++;}));
  assert.equal(r.scoreElements,8*input.length*(input.length+1)/2);assert.equal(r.work.qkMultiplies,16*input.length*(input.length+1)/2);assert.equal(r.work.avMultiplies,r.work.qkMultiplies);
  // Real teaching duplication has distinct array identities and independently counted storage.
  assert.equal(r.projectedElements,4*input.length*n);assert.equal(r.expandedElements,32*input.length);assert.notEqual(r.expandedK[0],r.k[0]);assert.notEqual(r.expandedK[0][0],r.k[0][0]);nested(r.expandedK[0],r.k[0]);
  const before=r.k[0][0][0];r.expandedK[0][0][0]+=123;assert.equal(r.k[0][0][0],before);
 }
 modes[n]=C.forward(X,n);
}
assert.equal(JSON.stringify(C.INPUT),fixedSignature);
// Literal mappings, hand-derived tensor rows and ledger integers do not come from the implementation.
assert.deepEqual(C.headMap(8),[0,1,2,3,4,5,6,7]);assert.deepEqual(C.headMap(2),[0,0,0,0,1,1,1,1]);assert.deepEqual(C.headMap(1),[0,0,0,0,0,0,0,0]);assert.deepEqual(C.headMap(2,'repeat'),[0,1,0,1,0,1,0,1]);
assert.deepEqual(modes[2].weights.sourceHeads,[0,4]);assert.deepEqual(modes[1].weights.sourceHeads,[0]);
assert.deepEqual(modes[2].q[0],[[1,0],[0,1],[1,1],[0,.5]]);assert.deepEqual(modes[2].k[0],[[1,0],[0,1],[1,1],[0,1]]);assert.deepEqual(modes[2].k[1],[[1,1],[.5,1],[2.5,2],[.5,.5]]);assert.deepEqual(modes[2].v[1],[[2,1],[-1,2],[2,2.5],[-1.5,3]]);
const p=1/(1+Math.exp(1/Math.SQRT2));nested(modes[2].heads[0].scores[1],[0,1/Math.SQRT2]);nested(modes[2].heads[0].output[1],[2*p,2*(1-p)]);nested(modes[2].heads[4].output[1],[.5,1.5]);nested(modes[2].output[1],[p+.25,1.75-p,0,0]);nested(modes[2].output[2],[1.996297935502586,1.7072613276775057,-.01589581060852896,-.004459081790013808]);assert.notDeepEqual(modes[2].heads[0].probabilities[2],modes[2].heads[1].probabilities[2]);
for(const [n,total,kv]of [[8,256,64],[2,160,16],[1,144,8]]){const l=C.projectionLedger(n);assert.deepEqual(l,{q:64,k:kv,v:kv,o:64,total,bias:0,shapes:{q:[4,16],k:[4,2*n],v:[4,2*n],o:[16,4]}});assert.equal(modes[n].work.projectionMultiplies,4*total);}
const small={batch:1,layers:1,length:4,headDim:2,bytes:2};
for(const [n,bytes]of [[8,256n],[2,64n],[1,32n]])assert.equal(C.ledger({...small,kvHeads:n}).payload,bytes);
const engineering={batch:1,layers:32,length:4096,headDim:128,bytes:2};
for(const [n,bytes]of [[8,536870912n],[2,134217728n],[1,67108864n]]){assert.equal(C.ledger({...engineering,kvHeads:n}).payload,bytes);assert.equal(C.ledger({...engineering,kvHeads:n,bytes:4}).payload,bytes*2n);}
assert.deepEqual(C.ledger({...small,kvHeads:2,length:0}),{payload:0n,elements:0n,perToken:16n});assert.equal(C.ledger({...small,kvHeads:2,length:Number.MAX_SAFE_INTEGER}).payload,BigInt(Number.MAX_SAFE_INTEGER)*16n);
for(const invalid of [{batch:0},{layers:1.5},{length:-1},{kvHeads:NaN},{headDim:Infinity},{bytes:0},{length:Number.MAX_SAFE_INTEGER+1}])assert.throws(()=>C.ledger({...small,kvHeads:2,...invalid}),RangeError);
// Different ordering produces real numerical differences; the endpoints are intentional blind spots.
const alternating=C.forward(X,2,'repeat'),wrongAxes=C.forward(X,2,'reshape');
nested(alternating.heads[1].output[0],[2,1]);nested(modes[2].heads[1].output[0],[2,0]);near(C.maxError(alternating.output,modes[2].output),.6834357707161658);near(C.maxError(wrongAxes.output,modes[2].output),1.5446310695073389);
for(const n of [1,8])assert.deepEqual(C.forward(X,n,'repeat').output,modes[n].output);
assert.deepEqual(C.forward([X[0]],2,'reshape').output,C.forward([X[0]],2).output);
assert.deepEqual(C.wrongReshape([[[10,11],[12,13],[14,15]],[[20,21],[22,23],[24,25]]]),[[[10,11],[20,21],[12,13]],[[22,23],[14,15],[24,25]]]);
// Causal invariance is guaranteed only on the correct path: perturb the future, preserve earlier outputs.
const future=copy(X);future[3]=[90,-100,55,13];nested(C.forward(future,2).output.slice(0,3),modes[2].output.slice(0,3));
const futureEarly=C.maxError(C.forward(future,2,'reshape').output.slice(0,3),wrongAxes.output.slice(0,3));assert.ok(futureEarly>1,'axis corruption can relabel future data before causal masking');
// Zero/constant/large logits: independent softmax reference and finite stable results.
nested(C.softmax([0,0,0]),[1/3,1/3,1/3]);nested(C.softmax([12345,12345]),[.5,.5]);nested(C.softmax([10000,10001]),[1/(1+Math.E),Math.E/(1+Math.E)]);nested(C.softmax([-10000,-10001]),[Math.E/(1+Math.E),1/(1+Math.E)]);
const stable=C.attention([[100,0],[100,0]],[[100,0],[-100,0]],[[2,-1],[4,3]]);nested(stable.output,[[2,-1],[2,-1]]);assert.ok(stable.probabilities.flat().every(Number.isFinite));
nested(C.attention([[0,0],[0,0]],[[8,-3],[4,9]],[[2,4],[6,8]]).output,[[2,4],[4,6]]);
const constants=C.forward([[2,1,-1,.5],[2,1,-1,.5],[2,1,-1,.5]],2);constants.heads.forEach(a=>nested(a.probabilities[2],[1/3,1/3,1/3]));assert.ok(C.forward(Array.from({length:5},()=>[100,-100,100,-100]),2).output.flat().every(Number.isFinite));
for(const invalid of [[],[NaN],[Infinity],[-Infinity]])assert.throws(()=>C.softmax(invalid),RangeError);
for(const invalid of ['', 'bad', 'null','[]','[[1,2]]','[["1",0,0,0]]','[[101,0,0,0]]',JSON.stringify(Array(6).fill([1,0,0,0]))])assert.throws(()=>C.parseInput(invalid));
assert.deepEqual(C.parseInput('[[0,0,0,0]]'),[[0,0,0,0]]);for(const invalid of [0,3,4,NaN,'2'])assert.throws(()=>C.headMap(invalid),RangeError);assert.throws(()=>C.headMap(2,'other'),RangeError);assert.throws(()=>C.multiply([[1,2]],[[1]]),RangeError);nested(C.multiply([[2,3]],[[-1,2],[4,0]]),[[10,4]]);
// State identity/edit invalidation/phase cap: invalid edits cannot retain a usable result.
const s=C.createState(),config={input:copy(X),kvHeads:2,fault:'none'};assert.equal(s.phase,0);assert.equal(s.result,null);C.advance(s,config);assert.equal(s.phase,1);const old=s.result,revision=s.revision;C.advance(s,config);assert.equal(s.phase,2);assert.equal(s.result,old);assert.equal(s.revision,revision);for(let i=0;i<10;i++)C.advance(s,config);assert.equal(s.phase,4);C.invalidate(s);assert.equal(s.phase,0);assert.equal(s.result,null);assert.equal(s.signature,null);C.advance(s,{...config,kvHeads:1},true);assert.equal(s.phase,4);assert.equal(s.result.kvHeads,1);assert.throws(()=>C.advance(s,{...config,input:[[101,0,0,0]]}));assert.equal(s.result,null);assert.equal(s.phase,0);
// Native EventTarget dispatch executes the actual UI and shared Lesson handlers.
// This is a small Node DOM harness; it does not claim layout or real-browser validation.
class E extends EventTarget{
 constructor(tag='div'){super();this.tagName=tag.toUpperCase();this.id='';this.dataset={};this.value='';this.hidden=false;this.disabled=false;this.style={};this.children=[];this.classList={toggle(){}};this._html='';this.textContent='';this.errors=[];}
 addEventListener(type,callback,opts){super.addEventListener(type,event=>{try{callback(event);}catch(e){this.errors.push(e);}},opts);}
 fire(type){this.dispatchEvent(new Event(type,{bubbles:true,cancelable:true}));if(this.errors.length)throw this.errors.shift();}
 setAttribute(k,v){this[k]=String(v);}getAttribute(k){return this[k]??null;}
 set innerHTML(v){this._html=String(v);if(this.tagName==='SELECT'){const opts=[...this._html.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/g)];const selected=opts.find(m=>/\bselected\b/.test(m[1]))||opts[0];this.value=selected?(/value="([^"]*)"/.exec(selected[1])||[])[1]||'':'';}}
 get innerHTML(){return this._html;}
}
function dom(){
 const nodes={};for(const m of html.matchAll(/<([a-z][\w-]*)\b([^>]*\bid="([^"]+)"[^>]*)>/g)){const e=new E(m[1]);e.id=m[3];e.hidden=/\bhidden(?:\s|$)/.test(m[2]);const v=/\bvalue="([^"]*)"/.exec(m[2]);if(v)e.value=v[1];nodes[e.id]=e;}
 for(const m of html.matchAll(/<(select|textarea)\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/(?:select|textarea)>/g)){if(m[1]==='select')nodes[m[2]].innerHTML=m[3];else nodes[m[2]].value=m[3];}
 const forms=[...html.matchAll(/<form class="(numeric-exercise|choice-exercise)" id="([^"]+)" data-answer="([^"]+)"([^>]*)>([\s\S]*?)<\/form>/g)].map(m=>{
  const f=nodes[m[2]];f.kind=m[1];f.dataset.answer=m[3];const tol=/data-tolerance="([^"]+)"/.exec(m[4]),explanation=/data-explanation="([^"]+)"/.exec(m[4]);if(tol)f.dataset.tolerance=tol[1];if(explanation)f.dataset.explanation=explanation[1];f.feedback=new E('p');f.input=new E('input');f.selected=null;f.options=[...m[5].matchAll(/<input type="radio"[^>]*value="([^"]+)"([^>]*)>/g)].map(r=>({value:r[1],dataset:{feedback:(/data-feedback="([^"]+)"/.exec(r[2])||[])[1]||''}}));f.help=m[5].includes('<details>')?new E('details'):null;f.querySelector=q=>q==='details'?f.help:q==='.feedback'?f.feedback:q==='input'?f.input:q==='input[type=radio]:checked'?f.selected:null;return f;
 });
 let reads=0,writes=0;const storage={getItem(){reads++;throw Error('preview storage read');},setItem(){writes++;throw Error('preview storage write');}};
 const document={body:{dataset:{chapter:'D.15'}},getElementById:id=>['lessonNav','chapterPagination'].includes(id)?null:nodes[id]||null,querySelectorAll:q=>q==='.numeric-exercise'?forms.filter(f=>f.kind==='numeric-exercise'):q==='.choice-exercise'?forms.filter(f=>f.kind==='choice-exercise'):[]};
 const context={document,location:{search:'?preview=1'},localStorage:storage,URLSearchParams,Event,EventTarget,console,addEventListener(){},GroupedAttentionCore:C};context.globalThis=context;
 const lesson=path.join(fixture,'assets/lesson.js');assert.ok(fs.existsSync(lesson),'staged test requires LEARNING_LAB_FIXTURE_ROOT=course-root');vm.runInNewContext(fs.readFileSync(lesson,'utf8'),context);vm.runInNewContext(script,context);
 return {nodes,forms,context,get reads(){return reads;},get writes(){return writes;}};
}
const ui=dom(),$=id=>ui.nodes[id];assert.equal(ui.forms.length,10);assert.equal($('gqaStage1').hidden,true);assert.match($('gqaStatus').textContent,/尚未展开/);assert.match($('gqaLedger').innerHTML,/536870912/);assert.match($('gqaLedger').innerHTML,/MHA \(Hkv=Hq=8\)/);assert.equal($('gqaToken').value,'1');
$('gqaNext').fire('click');assert.equal($('gqaStage1').hidden,false);assert.equal($('gqaStage2').hidden,true);assert.equal($('gqaToken').value,'1');assert.equal(($('gqaExpanded').innerHTML.match(/<tr>/g)||[]).length,9);assert.match($('gqaExpanded').innerHTML,/实际复制的K行/);assert.match($('gqaStatus').textContent,/位置 1 \/ Q头 0 → KV头 0/);$('gqaNext').fire('click');assert.equal($('gqaStage2').hidden,false);assert.match($('gqaWeights').innerHTML,/0.330238/);assert.match($('gqaMask').textContent,/0.660477/);$('gqaRun').fire('click');assert.equal($('gqaStage4').hidden,false);assert.equal($('gqaNext').disabled,true);assert.match($('gqaStorage').textContent,/64\+? B|= 64 B/);assert.match($('gqaStorage').textContent,/320 B/);assert.match($('gqaWork').textContent,/80 个可见QK分数/);assert.match($('gqaWork').textContent,/160/);assert.match($('gqaWork').textContent,/640/);
const outputBefore=$('gqaOutput').innerHTML;$('gqaHead').value='1';$('gqaHead').fire('change');$('gqaToken').value='2';$('gqaToken').fire('change');assert.equal($('gqaOutput').innerHTML,outputBefore);assert.match($('gqaMask').textContent,/2.051129/);
for(const event of ['input','change']){
 for(const [id,value]of [['gqaMode','1'],['gqaFault','repeat'],['gqaInput','[[1,0,0,0]]']]){
  $('gqaReset').fire('click');$('gqaRun').fire('click');$(id).value=value;$(id).fire(event);for(let i=1;i<=4;i++)assert.equal($('gqaStage'+i).hidden,true);assert.match($('gqaStatus').textContent,/失效/);assert.equal($('gqaCompare').textContent,'');$('gqaRun').fire('click');assert.equal($('gqaStage4').hidden,false);assert.equal($('gqaError').textContent,'');
 }
}
$('gqaReset').fire('click');$('gqaFault').value='repeat';$('gqaFault').fire('change');$('gqaRun').fire('click');assert.match($('gqaCompare').textContent,/0.683436/);$('gqaHead').value='1';$('gqaToken').value='0';$('gqaToken').fire('change');assert.match($('gqaStatus').textContent,/Q头 1 → KV头 1/);assert.match($('gqaMask').textContent,/\[2, 1\]/);$('gqaFault').value='reshape';$('gqaFault').fire('change');$('gqaRun').fire('click');assert.match($('gqaCompare').textContent,/1.544631/);
for(const bad of ['', 'oops', '[]','[[1,2]]',JSON.stringify(Array(6).fill([1,0,0,0])),'[[101,0,0,0]]']){$('gqaInput').value=bad;$('gqaInput').fire('input');$('gqaRun').fire('click');assert.ok($('gqaError').textContent);for(let i=1;i<=4;i++)assert.equal($('gqaStage'+i).hidden,true);}
$('gqaInput').value='[[0,0,0,0]]';$('gqaInput').fire('input');$('gqaFault').value='none';$('gqaFault').fire('change');$('gqaRun').fire('click');assert.equal($('gqaError').textContent,'');assert.match($('gqaStatus').textContent,/位置 0/);assert.equal(($('gqaToken').innerHTML.match(/<option/g)||[]).length,1);
// Ledger-only edits preserve the numerical model and hide only invalid accounting output.
$('gqaReset').fire('click');$('gqaRun').fire('click');const status=$('gqaStatus').textContent,mainOutput=$('gqaOutput').innerHTML;
for(const [id,bad]of [['gqaBatch',''],['gqaLayers','129'],['gqaLength','1.5'],['gqaLength','1e-999'],['gqaDim','1025'],['gqaBytes','3']]){$(id).value=bad;$(id).fire(id==='gqaBytes'?'change':'input');assert.equal($('gqaLedger').innerHTML,'');assert.ok($('gqaLedgerError').textContent);assert.equal($('gqaStatus').textContent,status);assert.equal($('gqaOutput').innerHTML,mainOutput);assert.equal($('gqaStage4').hidden,false);$('gqaLedgerReset').fire('click');assert.equal($('gqaLedgerError').textContent,'');}
$('gqaLength').value='0';$('gqaLength').fire('input');assert.match($('gqaLedger').innerHTML,/>0<\/td>/);$('gqaLength').value='0e-999';$('gqaLength').fire('input');assert.equal($('gqaLedgerError').textContent,'');assert.match($('gqaLedger').innerHTML,/>0<\/td>/);$('gqaBytes').value='4';$('gqaBytes').fire('change');$('gqaLedgerReset').fire('click');assert.equal($('gqaBytes').value,'2');assert.equal($('gqaLength').value,'4096');assert.match($('gqaLedger').innerHTML,/134217728/);
$('gqaReset').fire('click');assert.equal($('gqaMode').value,'2');assert.equal($('gqaFault').value,'none');assert.equal($('gqaHead').value,'0');assert.equal($('gqaToken').value,'1');assert.equal($('gqaInput').value,JSON.stringify(X));assert.equal($('gqaStage4').hidden,true);assert.equal($('gqaNext').disabled,false);assert.equal($('gqaCompare').textContent,'');
// All exercise expected values are independently pinned, not read from data-answer for correctness.
const answers={'gqa-ex-map':1,'gqa-ex-head-value':2/(1+Math.exp(1/Math.SQRT2)),'gqa-ex-output':.25+1/(1+Math.exp(1/Math.SQRT2)),'gqa-ex-parameters':160,'gqa-ex-bytes':64,'gqa-ex-work':80,'gqa-ex-repeat':'contiguous','gqa-ex-reshape':'transpose','gqa-ex-sharing':'different','gqa-ex-speed':'payload'};
for(const form of ui.forms){const expected=answers[form.id];assert.notEqual(expected,undefined);if(form.kind==='numeric-exercise')near(Number(form.dataset.answer),expected,1e-14);else{assert.equal(form.dataset.answer,expected);assert.ok(form.options.some(o=>o.value===expected));}
 form.fire('submit');assert.equal(form.feedback.dataset.state,'incorrect');
 if(form.kind==='numeric-exercise'){for(const bad of ['','NaN','Infinity','bad','0x40','123456']){form.input.value=bad;form.fire('submit');assert.equal(form.feedback.dataset.state,'incorrect');}form.input.value=String(expected);}
 else{for(const option of form.options.filter(o=>o.value!==expected)){form.selected=option;form.fire('submit');assert.equal(form.feedback.dataset.state,'incorrect');assert.equal(form.feedback.textContent,option.dataset.feedback);}form.selected=form.options.find(o=>o.value===expected);}
 form.fire('submit');assert.equal(form.feedback.dataset.state,'correct');assert.equal(form.feedback.role,'status');
}
assert.equal(ui.reads,0);assert.equal(ui.writes,0);assert.equal(ui.context.Lesson.checkNumber('1.125',1,.125,0).correct,true);assert.equal(ui.context.Lesson.checkNumber('1.125001',1,.125,0).correct,false);
// Execute exactly the published standalone snippet, then check its mapping and output independently.
const code=/<pre[^>]*id="gqa-minimal-code"[^>]*><code>([\s\S]*?)<\/code><\/pre>/.exec(html);assert.ok(code);const logs=[];vm.runInNewContext(code[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').replace(/&quot;/g,'"'),{console:{log:x=>logs.push(copy(x))}});assert.deepEqual(logs[0],[0,0,0,0,1,1,1,1]);nested(logs[1],reference(X,2).output);
// Portable local links and relative SHA12 resource references; source date and ready status stay external.
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
for(const id of [...script.matchAll(/\$\('([^']+)'\)/g)].map(m=>m[1]))assert.ok(ids.includes(id),'UI target missing: '+id);
for(const m of html.matchAll(/(?:src|href)="([^"#]+)"/g)){const target=m[1].split('?')[0].split('#')[0];if(/^(https?:|mailto:)/.test(target))continue;assert.ok(fs.existsSync(path.join(base,target))||fs.existsSync(path.join(fixture,target)),'missing portable link '+target);}
for(const m of html.matchAll(/(?:src|href)="(assets\/[^"?]+)\?v=([a-f\d]{12})"/g)){const file=fs.existsSync(path.join(base,m[1]))?path.join(base,m[1]):path.join(fixture,m[1]);assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0,12),m[2]);}
assert.equal((html.match(/assets\/grouped-query-attention[^"?]*\?v=[a-f\d]{12}/g)||[]).length,3);
assert.ok(html.includes('data-chapter="D.15"'));assert.ok(html.includes('id="lessonNav"')&&html.includes('id="chapterPagination"'));assert.ok(!/setInterval|setTimeout|localStorage|fetch\(/.test(script));assert.ok(!/\/Users\/|file:\/\//.test(html));assert.ok(html.includes('8:2:1')&&html.includes('600 TPUv3')&&/未模拟\s*FP16\s*舍入/.test(html));
const css=fs.readFileSync(path.join(base,'assets/grouped-query-attention.css'),'utf8');assert.match(css,/max-width:1776px/);assert.match(css,/overflow-wrap:anywhere/);assert.match(script,/tabindex="0" role="region"/);
console.log(JSON.stringify({test:'D.15 grouped-query-attention',scalarHeadTokenComparisons:comparisons,defaultGQA:modes[2].output,repeatFaultMaxError:C.maxError(alternating.output,modes[2].output),reshapeFaultMaxError:C.maxError(wrongAxes.output,modes[2].output),futureAxisFaultMaxError:futureEarly,projectionParameters:{MHA:256,GQA2:160,MQA:144},smallPayloadBytes:[256,64,32],engineeringPayloadBytes:[536870912,134217728,67108864],nativeEventTargetHarness:true,exerciseForms:ui.forms.length,previewReads:ui.reads,previewWrites:ui.writes,minimalCodeExecuted:true,browserValidated:false},null,2));
