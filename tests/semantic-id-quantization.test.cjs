'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const C=require('../assets/semantic-id-quantization.js');
const Lesson=require('../assets/lesson.js');
let passed=0;
function test(name,fn){fn();passed++;console.log('ok '+passed+' - '+name);}
function close(a,b,tol=1e-10){assert.ok(Math.abs(a-b)<=tol,`${a} != ${b}`);}
function independentPartitionCost(points,labels,k){let total=0;for(let j=0;j<k;j++){const group=points.filter((_,i)=>labels[i]===j);if(!group.length)return Infinity;const x=group.reduce((a,p)=>a+p[0],0)/group.length,y=group.reduce((a,p)=>a+p[1],0)/group.length;for(const p of group)total+=(p[0]-x)*(p[0]-x)+(p[1]-y)*(p[1]-y);}return total;}
function optimum2(points){let best=Infinity;for(let mask=1;mask<(1<<(points.length-1));mask++){const labels=[0,...points.slice(1).map((_,i)=>(mask>>i)&1)];best=Math.min(best,independentPartitionCost(points,labels,2));}return best;}
const done=C.run(C.create());
test('default fits actual means, deterministic stage freeze, hand-computed errors and work',()=>{
 assert.deepEqual(done.books,[[[1,2.5],[9,2.5]],[[0,-1],[0,1]]]);assert.deepEqual(done.stageErrors,[10,2]);assert.equal(done.steps,8);assert.equal(done.work,80);
 assert.deepEqual(done.history.map(h=>h.action),['init','assign','update','assign-freeze','init','assign','update','assign-freeze']);
 assert.equal(done.history[1].sse,28);assert.equal(done.history[5].sse,4);assert.equal(C.step(done),done);assert.equal(C.run(done),done);
});
test('exhaustive all 127 binary partitions independently certify both fitted default optima',()=>{
 const pts=C.TRAIN.map(r=>r.x);close(optimum2(pts),10);const residual=pts.map(p=>[0,p[1]-2.5]);close(optimum2(residual),2);
});
test('A hand computation matches each distance, selected vector, residual and reconstructed sum',()=>{
 const a=C.encode(done,[1,1]);assert.deepEqual(a.codes,[0,0]);assert.deepEqual(a.trace[0].distances,[2.25,66.25]);assert.deepEqual(a.trace[0].residual,[0,-1.5]);assert.deepEqual(a.trace[1].distances,[.25,6.25]);assert.deepEqual(a.reconstruction,[1,1.5]);close(a.error,.25);
 close(C.distance2([1,1],[9,4]),73);
});
test('grid of independent greedy references checks all RVQ reconstructions and residual identities',()=>{
 for(let x=-3;x<=13;x+=.5)for(let y=-2;y<=7;y+=.5){let residual=[x,y],sum=[0,0],ids=[];for(const book of done.books){let winner=0,small=Infinity;book.forEach((word,j)=>{const d=(residual[0]-word[0])**2+(residual[1]-word[1])**2;if(d<small){small=d;winner=j;}});ids.push(winner);sum=sum.map((v,d)=>v+book[winner][d]);residual=[x-sum[0],y-sum[1]];}const a=C.encode(done,[x,y]);assert.deepEqual(a.codes,ids);assert.deepEqual(a.reconstruction,sum);assert.deepEqual(a.residual,residual);close(a.error,residual[0]**2+residual[1]**2);}
});
test('encoding step performs exactly one level, freezes model, and rejects changed version',()=>{
 const before=JSON.stringify(done);const p=C.encodingCreate(done,C.HOLDOUT.x);assert.equal(p.trace.length,0);assert.equal(p.work,0);const a=C.encodingStep(done,p);assert.equal(a.trace.length,1);assert.equal(a.work,2);assert.equal(a.done,false);close(a.error,.09);const b=C.encodingStep(done,a);assert.equal(b.done,true);assert.equal(b.work,4);close(b.error,.49);assert.equal(C.encodingStep(done,b),b);assert.equal(JSON.stringify(done),before);
 assert.throws(()=>C.encodingStep(C.run(C.create({k:3})),a),/版本/);
});
test('holdout and new items never enter fit or mapping; actual leave-out error can increase across levels',()=>{
 const map=C.buildMapping(done);assert.deepEqual(map.rows.map(r=>r.id),['A','B','C','D','E','F','G','H']);const v=C.encode(done,C.HOLDOUT.x);assert.ok(v.trace[1].error>v.trace[0].error);close(v.error,.49);const n=C.encode(done,C.NEW.x);assert.deepEqual(n.trace[0].distances,[16,16]);assert.deepEqual(n.trace[1].distances,[17,17]);assert.deepEqual(n.codes,[0,0]);close(n.error,17);
 assert.throws(()=>C.create({train:[...C.TRAIN,C.HOLDOUT]}),/八项/);assert.throws(()=>C.create({train:C.TRAIN.map((r,i)=>i===0?C.HOLDOUT:r)}),/身份/);assert.throws(()=>C.create({train:C.TRAIN.map((r,i)=>i===0?{...r,visible:41}:r)}),/时点/);
 const withUnrelated=C.run(C.create({holdout:{x:[20,20]},newItem:{x:[-20,-20]}}));assert.deepEqual(withUnrelated.books,done.books);
});
test('same-stage assignment/update objective is non-increasing on fixed residuals, including variants',()=>{
 for(const k of [2,3])for(const levels of [1,2])for(const init of ['farthest','same']){const s=C.run(C.create({k,levels,init}));for(let l=0;l<levels;l++){const h=s.history.filter(h=>h.level===l&&h.sse!==null);h.slice(1).forEach((row,i)=>assert.ok(row.sse<=h[i].sse+1e-10));}assert.ok(s.steps<=MAX());}
 function MAX(){return C.MAX_STEPS;}
});
test('first stage centers and trajectory do not change when adding residual stage',()=>{
 const one=C.run(C.create({levels:1}));assert.deepEqual(one.books[0],done.books[0]);assert.deepEqual(one.history,done.history.slice(0,4));assert.equal(one.stageErrors[0],10);assert.equal(C.buildMapping(one).capacity,2);
});
test('mapping exposes real four collisions, deterministic version-bound suffixes and no-match separately',()=>{
 const m=C.buildMapping(done);assert.equal(m.occupied,4);assert.equal(m.capacity,4);assert.equal(m.collisions.length,4);close(m.meanError,.25);
 assert.deepEqual(C.resolve(done,m,'0:0'),{status:'collision',items:['A','B']});assert.deepEqual(C.resolve(done,m,'0:0',0),{status:'unique',items:['A']});assert.equal(C.resolve(done,m,'0:0',9).status,'no-mapping');assert.equal(C.resolve(done,m,'0:2').status,'invalid-code');assert.equal(C.resolve(done,m,'0').status,'invalid-code');assert.equal(C.resolve(done,m,'0:0',0,'old').status,'version-mismatch');assert.equal(C.resolve(done,m,'0:0',-1).status,'invalid-suffix');
 const three=C.run(C.create({k:3})),m3=C.buildMapping(three);assert.equal(m3.capacity,9);assert.equal(m3.occupied,7);assert.equal(C.resolve(three,m3,'0:1').status,'no-mapping');assert.equal(C.resolve(three,m3,'2:1').status,'no-mapping');assert.equal(C.resolve(three,m,'0:0').status,'version-mismatch');
});
test('all-identical actual training has zero reconstruction, empty clusters retaining previous centers, eight-way collision',()=>{
 const s=C.run(C.create({k:3,init:'same',train:C.TRAIN.map(r=>({...r,x:[2,2]}))}));assert.deepEqual(s.stageErrors,[0,0]);assert.deepEqual(s.books[0],[[2,2],[2,2],[2,2]]);assert.deepEqual(s.books[1],[[0,0],[0,0],[0,0]]);assert.deepEqual(s.history.filter(h=>h.action==='update').map(h=>h.empty),[[1,2],[1,2]]);const m=C.buildMapping(s);assert.equal(m.occupied,1);assert.equal(m.collisions[0][1].length,8);close(m.meanError,0);
});
test('point error can rise with extra nonzero codeword; no false monotonic guarantee',()=>{const a=C.encodeBooks([[[0,0]],[[2,0]]],[0,0]);assert.deepEqual(a.trace.map(t=>t.error),[0,4]);});
test('a nonzero residual codeword can preserve the held-out error',()=>{
 const train=C.TRAIN.map((r,i)=>({...r,x:[r.x[0],[1.8,2,3,3.2][i%4]]}));
 const model=C.run(C.create({train})),v=C.encode(model,[1,2.2]);
 model.books[1].forEach(x=>close(Math.abs(x[1]),.6));
 close(v.trace[0].residual[1]**2,.09);close(v.error,.09);close(v.reconstruction[1],1.9);
});
test('updates are synchronous means; empty centers are preserved and distance ties choose low index',()=>{
 const m=C.means([[1,1],[3,3]],[0,0],[[9,9],[20,20]]);assert.deepEqual(m.centers,[[2,2],[20,20]]);assert.deepEqual(m.empty,[1]);assert.deepEqual(C.assign([[0,0]],[[1,0],[-1,0]]).labels,[0]);
});
test('round budget freezes after a fresh assignment and no mutation leaks through immutable snapshots',()=>{
 const s=C.run(C.create({maxRounds:1,k:3,init:'same'}));assert.ok(s.history.some(h=>h.reason==='round-cap'));s.history.filter(h=>h.action==='assign-freeze').forEach(h=>assert.ok(h.reason==='stable'||h.reason==='round-cap'));assert.throws(()=>C.step({...C.create(),steps:160}),/预算/);
 const raw=C.TRAIN.map(r=>({...r,x:r.x.slice()})),start=C.create({train:raw});raw[0].x[0]=19;assert.equal(start.config.train[0].x[0],1);assert.ok(Object.isFrozen(start.config.train[0].x));const next=C.step(start);assert.equal(start.history.length,0);assert.equal(next.history.length,1);
});
test('configuration edits invalidate old model and every downstream consumer rejects it',()=>{const stale=C.invalidate(done);assert.throws(()=>C.step(stale),/编辑/);assert.throws(()=>C.run(stale),/编辑/);assert.throws(()=>C.encode(stale,[1,1]),/完整码本/);assert.throws(()=>C.buildMapping(stale),/完整码本/);assert.throws(()=>C.encode(C.create(),[1,1]),/完整码本/);});
test('parsing, source identity, bounded numeric and finite-dimensional guards reject malformed settings',()=>{
 const text=C.TRAIN.map(r=>r.x.join(',')).join('\n');assert.equal(C.parsePoints(text).length,8);for(const bad of ['',text+'\n1,2',text.replace('1,1','Infinity,1'),text.replace('1,1','1e-9999,1'),text.replace('1,1','21,1')])assert.throws(()=>C.parsePoints(bad));
 for(const config of [{k:1},{k:4},{levels:0},{levels:3},{maxRounds:0},{maxRounds:13},{init:'random'}])assert.throws(()=>C.create(config));for(const x of [[NaN,0],[Infinity,0],[1],[21,0],['',0]])assert.throws(()=>C.encode(done,x));assert.throws(()=>C.assign([[1,Infinity]],[[0,0]]));
});
test('external coordinates reject nonzero raw tiny values while preserving zero, boundaries and smaller internal residuals',()=>{
 for(const tiny of [1e-200,-1e-200,'1e-200','-1e-200',9.999e-7,'0.0000009999']){
  const rows=C.TRAIN.map((r,i)=>({...r,x:[i===0?tiny:r.x[0],r.x[1]]}));assert.throws(()=>C.create({train:rows}),/1e−6/);
  const text=C.TRAIN.map((r,i)=>(i===0?String(tiny):String(r.x[0]))+','+r.x[1]).join('\n');assert.throws(()=>C.parsePoints(text),/1e−6/);
  assert.throws(()=>C.encode(done,[tiny,0]),/1e−6/);assert.throws(()=>C.encodingCreate(done,[0,tiny]),/1e−6/);
 }
 assert.throws(()=>C.encode(done,['1e-9999',0]),/下溢/);
 for(const value of [0,-0,'0',1e-6,-1e-6,'0.000001',20,-20])assert.doesNotThrow(()=>C.encode(done,[value,0]));
 const zeroTrain=C.TRAIN.map(r=>({...r,x:[0,0]}));const zero=C.run(C.create({train:zeroTrain}));assert.deepEqual(zero.stageErrors,[0,0]);assert.deepEqual(C.parsePoints(zeroTrain.map(()=> '0,0').join('\n')),zeroTrain.map(()=>[0,0]));
 const internal=C.assign([[1e-8,0]],[[0,0],[1,0]]);assert.equal(internal.labels[0],0);close(internal.sse,1e-16,1e-25);
 const near=C.encodeBooks([[[1,0]],[[0,0]]],[1+1e-8,0]);assert.ok(near.trace[0].residual[0]>0&&near.trace[0].residual[0]<1e-6);assert.equal(near.trace.length,2);
});
test('10 public exercises use valid answer contracts, hints, unique IDs and shared numeric validation',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../semantic-id-quantization.html'),'utf8');const forms=[...html.matchAll(/<form class="(numeric|choice)-exercise quiz" id="(sid-q\d+)" data-answer="([^"]+)"[^>]*>([\s\S]*?)<\/form>/g)];assert.equal(forms.length,10);assert.equal(new Set(forms.map(m=>m[2])).size,10);assert.deepEqual(forms.map(m=>m[3]),['73','2.5','-1.5','0.25','0.49','4','17','b','c','a']);forms.forEach(f=>{assert.match(f[4],/<details>/);assert.match(f[4],/class="feedback"/);if(f[1]==='numeric'){assert.equal(Lesson.checkNumber(f[3],Number(f[3])).correct,true);for(const raw of ['', 'Infinity','NaN','abc'])assert.equal(Lesson.checkNumber(raw,Number(f[3])).correct,false);assert.equal(Lesson.checkNumber('9999',Number(f[3])).correct,false);}});
});
function mount(){
 class Element{constructor(tag='div'){this.tag=tag;this.children=[];this.listeners={};this.value='';this.hidden=false;this.disabled=false;this.textContent='';}append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n);}}replaceChildren(...nodes){this.children=[];this.append(...nodes);}addEventListener(event,fn){this.listeners[event]=fn;}setAttribute(k,v){(this.attributes??={})[k]=String(v);}get lastElementChild(){return this.children.at(-1)||null;}querySelector(selector){return this.children.find(n=>n.tag===selector)||this.children.map(n=>n.querySelector(selector)).find(Boolean)||null;}replaceWith(node){const a=this.parent.children,i=a.indexOf(this);a[i]=node;node.parent=this.parent;}fire(event){if(this.disabled&&event==='click')return;return this.listeners[event]&&this.listeners[event]({target:this});}}
 const ids=['sidLab','sidPoints','sidLevels','sidK','sidInit','sidApply','sidStep','sidRun','sidFailure','sidReset','sidStatus','sidError','sidResults','sidProbe','sidPX','sidPY','sidProbeStep','sidProbeReset','sidProbeResults','sidCode','sidLookup','sidLookupResult'];const nodes=Object.fromEntries(ids.map(id=>[id,new Element()]));const ctx={document:{getElementById:id=>nodes[id],createElement:t=>new Element(t),createElementNS:(_,t)=>new Element(t)}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../assets/semantic-id-quantization.js'),'utf8'),ctx);return nodes;
}
test('UI state machine fits then enables actual level-by-level encoding, invalidates edited training and resets',()=>{
 const n=mount();assert.equal(n.sidRun.disabled,false);assert.equal(n.sidProbeStep.disabled,true);n.sidRun.fire('click');assert.equal(n.sidRun.disabled,true);assert.equal(n.sidProbeStep.disabled,false);n.sidProbeStep.fire('click');assert.equal(n.sidProbeStep.disabled,false);n.sidProbeStep.fire('click');assert.equal(n.sidProbeStep.disabled,true);n.sidLookup.fire('click');assert.match(n.sidLookupResult.textContent,/A \/ B/);n.sidCode.value='0:0~9';n.sidLookup.fire('click');assert.match(n.sidLookupResult.textContent,/无映射/);n.sidK.value='3';n.sidK.fire('input');assert.equal(n.sidResults.hidden,true);assert.equal(n.sidRun.disabled,true);assert.equal(n.sidLookup.disabled,true);n.sidReset.fire('click');assert.equal(n.sidRun.disabled,false);n.sidPoints.value='';n.sidApply.fire('click');assert.equal(n.sidRun.disabled,true);assert.equal(n.sidResults.hidden,true);assert.match(n.sidError.textContent,/8行/);n.sidReset.fire('click');assert.equal(n.sidError.textContent,'');
});
test('UI failure preset executes real fit with empty clusters and local scroll styling avoids global clipping',()=>{
 const n=mount();n.sidFailure.fire('click');assert.equal(n.sidK.value,'3');n.sidRun.fire('click');function texts(e){return e.textContent+' '+e.children.map(texts).join(' ');}assert.match(texts(n.sidResults),/保留旧中心 1,2/);assert.match(texts(n.sidResults),/八项|A\/B\/C\/D\/E\/F\/G\/H/);const css=fs.readFileSync(path.join(__dirname,'../assets/semantic-id-quantization.css'),'utf8');assert.match(css,/overflow-x:auto/);assert.doesNotMatch(css,/overflow-x:hidden|width:100vw/);
});
test('geometry uses equal pixel lengths per coordinate unit and explicitly labels both axes',()=>{
 const n=mount();n.sidRun.fire('click');
 const svg=n.sidResults.querySelector('svg');
 const markers=svg.children.filter(e=>e.tag==='circle');
 const circles=markers.filter(e=>e.attributes.fill!=='none');
 assert.equal(circles.length,8);
 assert.equal(markers.length,9);
 const x=i=>Number(circles[i].attributes.cx),y=i=>Number(circles[i].attributes.cy);
 const held=markers.find(e=>e.attributes.fill==='none').attributes;
 const projection=svg.children.find(e=>e.tag==='line'&&e.attributes.stroke===held.stroke).attributes;
 const unit=y(0)-y(1);
 close(Number(held.cx),x(0));
 close(Number(held.cy),y(0)-1.2*unit);
 assert.equal(projection.x1,held.cx);
 assert.equal(projection.y1,held.cy);
 assert.ok(projection['stroke-dasharray']);
 close(Number(projection.x2),x(0));
 close(Number(projection.y2),y(0)-0.5*unit);
 assert.ok(Math.abs((x(4)-x(0))/8-Math.abs(y(1)-y(0)))<1e-10);
 assert.ok(svg.children.some(e=>/横轴 x₁ · 纵轴 x₂；两轴每单位等长/.test(e.textContent)));
});
test('UI renders explicit 无 for 0-collision run and page orders gr-cpu-practice/next-real-practice cleanly with RQ-VAE definitions',()=>{
 const n=mount();
 n.sidPoints.value='1,1\n1,5\n1,9\n9,1\n9,5\n9,9\n17,1\n17,9';
 n.sidK.value='3';n.sidLevels.value='2';n.sidInit.value='farthest';
 n.sidApply.fire('click');n.sidRun.fire('click');
 function texts(e){return e.textContent+' '+e.children.map(texts).join(' ');}
 const out=texts(n.sidResults);
 assert.match(out,/碰撞组 0/);
 assert.match(out,/碰撞组：无。/);
 assert.doesNotMatch(out,/碰撞组：。/);
 const html=fs.readFileSync(path.join(__dirname,'../semantic-id-quantization.html'),'utf8');
 assert.ok(html.indexOf('id="gr-cpu-practice"')<html.indexOf('id="review"'));
 assert.ok(html.indexOf('id="review"')<html.indexOf('id="sources"'));
 assert.ok(html.indexOf('id="sources"')<html.indexOf('id="next-real-practice"'));
 assert.ok(html.indexOf('id="next-real-practice"')<html.indexOf('id="chapterPagination"'));
 assert.ok(html.indexOf('id="chapterPagination"')<html.indexOf('<footer>'));
 assert.match(html,/z = Enc\(x\)/);
 assert.match(html,/r₀ = z/);
 assert.match(html,/Straight-Through Estimator/);
 assert.doesNotMatch(html,/独立迁移 · 核对完整监督/);
});
test('RVQ mechanism animation wires Lesson.attachPlayer without raw timers, animates residual decay and pauses on edit',()=>{
 const src=fs.readFileSync(path.join(__dirname,'../assets/semantic-id-quantization.js'),'utf8');
 assert.doesNotMatch(src,/\bset(?:Timeout|Interval)\b/);
 class El{constructor(tag='div'){this.tag=tag;this.children=[];this.listeners={};this.value='';this.hidden=false;this.disabled=false;this.textContent='';this.className='';this.style={};}append(...nodes){for(const n of nodes){if(typeof n==='object'&&n){n.parent=this;this.children.push(n);}}}replaceChildren(...nodes){this.children=[];this.append(...nodes);}addEventListener(event,fn){(this.listeners[event]??=[]).push(fn);}setAttribute(k,v){(this.attributes??={})[k]=String(v);}get lastElementChild(){return this.children.at(-1)||null;}querySelector(selector){return this.children.find(n=>n.tag===selector)||this.children.map(n=>n.querySelector(selector)).find(Boolean)||null;}replaceWith(node){const a=this.parent.children,i=a.indexOf(this);a[i]=node;node.parent=this.parent;}fire(event){if(this.disabled&&event==='click')return;(this.listeners[event]||[]).forEach(fn=>fn({target:this}));}}
 const ids=['sidLab','sidPoints','sidLevels','sidK','sidInit','sidApply','sidStep','sidRun','sidFailure','sidReset','sidStatus','sidError','sidResults','sidProbe','sidPX','sidPY','sidProbeStep','sidProbeReset','sidProbeResults','sidCode','sidLookup','sidLookupResult','sidAnimBox','sidAnimTarget','sidAnimStages','sidPlayerMount','sidAnimVisual'];
 const nodes=Object.fromEntries(ids.map(id=>[id,new El()]));
 let playerOpts=null,stopped=0,synced=0;
 const ctx={document:{getElementById:id=>nodes[id],createElement:t=>new El(t),createElementNS:(_,t)=>new El(t)},Lesson:{attachPlayer(opts){playerOpts=opts;return {play(){},stop(){stopped++;},sync(){synced++;},isPlaying:()=>false};}}};
 ctx.globalThis=ctx;
 vm.runInNewContext(src,ctx);
 assert.ok(playerOpts,'attachPlayer should be called');
 assert.equal(playerOpts.stopOnContainer,nodes.sidLab);
 assert.equal(playerOpts.current(),0);assert.equal(playerOpts.total(),6);
 assert.equal(nodes.sidRun.disabled,false);assert.equal(nodes.sidAnimStages.children.length,6);
 function texts(e){return e.textContent+' '+e.children.map(texts).join(' ');}
 assert.equal(playerOpts.step(),true);assert.equal(playerOpts.current(),1);assert.equal(nodes.sidRun.disabled,true);
 assert.match(texts(nodes.sidAnimVisual),/原始表示 r₀/);
 while(playerOpts.current()<playerOpts.total())playerOpts.step();
 assert.equal(playerOpts.current(),6);
 assert.match(texts(nodes.sidAnimVisual),/语义基础码：0:0/);
 assert.match(texts(nodes.sidAnimVisual),/A \/ B/);
 nodes.sidAnimTarget.value='holdout';nodes.sidAnimTarget.fire('change');
 assert.equal(playerOpts.current(),0);
 for(let i=0;i<5;i++)playerOpts.step();
 assert.match(texts(nodes.sidAnimVisual),/跨级非单调.*0\.09.*0\.49/);
 const stopsBefore=stopped;nodes.sidK.value='3';nodes.sidK.fire('input');
 assert.ok(stopped>stopsBefore);assert.equal(nodes.sidResults.hidden,true);assert.equal(playerOpts.step(),false);
});

console.log(`${passed} semantic ID checks passed`);
