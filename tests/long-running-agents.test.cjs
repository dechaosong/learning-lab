'use strict';const test=require('node:test'),assert=require('node:assert/strict'),{Work}=require('../assets/long-running-agents.js');
test('new context reconstructs committed missing file without duplicate publication',()=>{const w=new Work('after-ledger');w.pause();assert.equal(w.context,null);assert.equal(w.files.extract,undefined);assert.equal(Object.keys(w.ledger).length,1);w.resume();w.finish();assert.equal(w.check().passed,true);w.resume();w.finish();assert.equal(Object.keys(w.ledger).length,3);});
test('input and artifact drift block rather than overwrite evidence',()=>{for(const mode of ['source-drift','artifact-drift']){const w=new Work(mode);w.pause();w.resume();assert.equal(w.status,'blocked');assert.equal(w.check().passed,false);assert.equal(Object.keys(w.ledger).length,1);}});
test('completion claims cannot substitute final acceptance',()=>{const w=new Work('fake-checklist');w.pause();assert.equal(w.handoff.completed.length,3);assert.equal(w.check().passed,false);w.resume();assert.equal(w.status,'blocked');});
test('Chinese milestones distinguish committed intent, actual artifact, drift and final acceptance',()=>{const {summarize}=require('../assets/long-running-agents.js');const w=new Work('after-ledger');w.pause();assert.equal(summarize(w).completed.length,0);assert.equal(summarize(w).steps[0].state,'已登记，待重建文件');w.resume();w.finish();assert.equal(summarize(w).completed.length,3);assert.match(summarize(w).verdict,/尚未运行/);w.check();assert.match(summarize(w).verdict,/验收通过/);const bad=new Work('fake-checklist');bad.pause();assert.equal(summarize(bad).completed.length,1);bad.resume();assert.match(summarize(bad).failure,/持久记录中没有/);});
test('UI guards prevent bypassing interrupt initially and disable resume once ready_for_review',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 class E{constructor(){this.value='normal';this.disabled=false;this.textContent='';this.dataset={};this.children=[];this.events={};}replaceChildren(...xs){this.children=xs;}addEventListener(t,f){(this.events[t]??=[]).push(f);}fire(t){if(t==='click'&&this.disabled)return;for(const f of this.events[t]||[])f({});}}
 const ids=['longCase','longPause','longResume','longContinue','longCheck','longReset','longStatus','longMilestones','longCompleted','longPending','longBaseline','longFailure','longVerdictSummary','longContext','longHandoff','longFiles','longTrace','longVerdict'];
 const els=Object.fromEntries(ids.map(id=>[id,new E()]));
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../assets/long-running-agents.js'),'utf8'),{document:{getElementById:id=>els[id],createElement:()=>new E()}});
 assert.equal(els.longPause.disabled,false);
 assert.equal(els.longResume.disabled,true);
 assert.equal(els.longContinue.disabled,true);
 els.longPause.fire('click');
 assert.equal(els.longPause.disabled,true);
 assert.equal(els.longResume.disabled,false);
 assert.equal(els.longContinue.disabled,true);
 els.longResume.fire('click');
 assert.equal(els.longResume.disabled,true);
 assert.equal(els.longContinue.disabled,false);
 els.longContinue.fire('click');
 assert.equal(els.longContinue.disabled,true);
 assert.equal(els.longResume.disabled,true);
 const doneWork=new Work('normal');doneWork.pause();doneWork.resume();doneWork.finish();assert.equal(doneWork.status,'ready_for_review');
 doneWork.resume();assert.equal(doneWork.status,'ready_for_review');
});

test('only the current handoff version can pass acceptance',()=>{
 const w=new Work();
 w.pause();
 const first=w.check();
 assert.equal(first.passed,false);
 w.resume();
 w.finish();
 assert.equal(w.verdict,null);
 assert.equal(w.previousVerdict,first);
 assert.deepEqual(w.context.visible.pending,[]);
 assert.deepEqual(w.context.visible,w.handoff);
 assert.match(require('../assets/long-running-agents.js').summarize(w).verdict,/待重新验收/);
 assert.ok(w.check().passed);
 assert.ok(w.verdict.revision>first.revision);
 w.ledger.summary.total=999;
 assert.equal(w.check().passed,false);
});
