'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {hand}=require('../assets/lora-paper.js');
test('one-step LoRA uses independently calculated scalar gradients and merged values',()=>{
 const r=hand();assert.equal(r.mergedOutput,3*r.merged[0]+4*r.merged[1]);
 assert.equal(r.actual,r.mergedOutput);
 assert.ok(r.error<1e-14);
 assert.equal(r.z,11);assert.equal(r.base,-1);assert.equal(r.loss,4.5);
 assert(r.gradA.every(x=>x===0));assert.equal(r.gradB,-33);assert.equal(r.nextB,.033);
 assert(r.merged.every((x,i)=>Math.abs(x-[1.033,-.934][i])<1e-14));assert(Math.abs(r.expected+.637)<1e-14);
});
test('both zero factors stall; applying adapter twice changes the function; wrong base is rejected',()=>{
 const r=hand('zero');assert(Math.abs(r.gradB)===0);assert.equal(r.actual,-1);
 assert(Math.abs(hand('double').error-.363)<1e-14);assert.throws(()=>hand('wrong-base'));
});
test('inline SVGs split arrow paths into single subpaths and page includes topbar and aria-label',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../lora-paper.html'),'utf8');
 assert.match(html,/<aside id="lessonNav" class="lesson-nav" aria-label="章节导航">/);
 assert.match(html,/<div class="topbar">/);
 assert.doesNotMatch(html,/？。/);
 const marked=[...html.matchAll(/<path\b[^>]*marker-end="[^"]+"[^>]*>/g)];
 assert.equal(marked.length,7);
 for(const [tag] of marked){
  const d=tag.match(/\bd="([^"]+)"/)[1];
  assert.equal((d.match(/M/g)||[]).length,1,'multi-subpath marker-end: '+d);
 }
});
