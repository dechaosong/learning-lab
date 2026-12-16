'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const api=require('../assets/evaluation-probes.js'),root=path.resolve(__dirname,'..'),report=JSON.parse(fs.readFileSync(path.join(root,'labs/evaluation_probes/evidence/report.json'),'utf8'));
test('独立分母：阈值不把空集写成100%正确',()=>{const rows=[{confidence_proxy:.9,audit:{strict_correct:true}},{confidence_proxy:.8,audit:{strict_correct:false}}];const a=api.selective(rows,.85);assert.equal(a.accepted,1);assert.equal(a.coverage,.5);assert.equal(a.risk,0);assert.ok(Math.abs(a.brier-.325)<1e-12);assert.equal(api.selective(rows,1.1).risk,null);});
test('完整实际条件与事后诊断分开',()=>{for(const mode of ['full','retrieved']){const a=api.grouped(report.matrix,mode);assert.equal(a.n,24);assert.equal(a.correct,0);assert.equal(a.prompt,report.summary[mode].prompt_tokens);assert.equal(a.generated,report.summary[mode].generated_tokens);}const d=JSON.parse(fs.readFileSync(path.join(root,'labs/evaluation_probes/evidence/diagnostic.json')));assert.deepEqual(d.matrix_totals,{full:7,retrieved:12});});
test('冻结阈值复算与逐题完整性',()=>{for(const s of ['validation','test']){const rows=report.reliability.rows.filter(r=>r.split===s),a=api.selective(rows,report.reliability.chosen_threshold);assert.equal(rows.length,8);assert.equal(a.accepted,0);assert.equal(a.risk,null);assert.ok(Math.abs(a.brier-report.reliability.splits[s].brier_all)<1e-12);}});
test('真实视觉不变量：被裁掉边框不影响结果，中心遮挡影响logits',()=>{const v=JSON.parse(fs.readFileSync(path.join(root,'labs/evaluation_probes/evidence/vision-report.json')));assert.equal(v.logit_max_differences.cropped_border_changed,0);assert.ok(v.logit_max_differences.center_occluded>1e-5);assert.deepEqual(v.results.original.shapes.language_input,[1,19,12]);assert.equal(v.position_budget.requested_total,23);assert.equal(Object.values(v.parameters).reduce((s,x)=>s+x.trainable,0),0);});
test('四页真实记录UI能切换、重置，raw只保留在独立输出',()=>{
 const vm=require('node:vm'),code=fs.readFileSync(path.join(root,'assets/evaluation-probes.js'),'utf8'),data={report,diagnostic:JSON.parse(fs.readFileSync(path.join(root,'labs/evaluation_probes/evidence/diagnostic.json'))),vision:JSON.parse(fs.readFileSync(path.join(root,'labs/evaluation_probes/evidence/vision-report.json')))};
 for(const chapter of ['H.05','H.06','H.07','H.08']){
  const el=()=>({events:{},value:'',textContent:'',_html:'',set innerHTML(s){this._html=s;if(s.includes('<option'))this.value=s.match(/value="([^"]*)"/)[1];},get innerHTML(){return this._html;},set selectedIndex(i){this.value=[...this._html.matchAll(/value="([^"]*)"/g)][i][1];},addEventListener(t,fn){this.events[t]=fn;}}),elements=Object.fromEntries(['ep-lab','epSelect','epMode','epSummary','epTable','epRaw','epReset'].map(id=>[id,el()]));
  vm.runInNewContext(code,{window:{EvaluationEvidence:data},document:{body:{dataset:{chapter}},getElementById:id=>elements[id]}});
  assert.ok(elements.epSummary.innerHTML.length>100);assert.doesNotThrow(()=>JSON.parse(elements.epRaw.textContent));
  if(chapter==='H.05'){elements.epSelect.value='2';elements.epSelect.events.change();assert.match(elements.epSummary.innerHTML,/YELLOW/);elements.epMode.value='retrieved';elements.epMode.events.change();assert.match(elements.epSummary.innerHTML,/所需事实齐全/);}
  if(chapter==='H.06'){elements.epMode.value='diagnostic';elements.epMode.events.change();assert.match(elements.epSummary.innerHTML,/12\/24/);}
  if(chapter==='H.07'){elements.epSelect.value='test';elements.epMode.value='0';elements.epMode.events.change();assert.match(elements.epSummary.innerHTML,/8\/8/);assert.match(elements.epSummary.innerHTML,/100.0%/);}
  if(chapter==='H.08'){elements.epSelect.value='cropped_border_changed';elements.epSelect.events.change();assert.match(elements.epSummary.innerHTML,/精确相同/);elements.epMode.value='weights';elements.epMode.events.change();assert.match(elements.epTable.innerHTML,/3344/);}
  elements.epReset.events.click();assert.ok(elements.epSummary.innerHTML.length>100);
 }
});
test('四个新增迁移题：独立手算预期经真实lesson提交',()=>{
 const vm=require('node:vm');
 for(const [file,id,expected] of [['long-context.html','epLongCount',3*3*2*2],['llm-evaluation.html','epEvalDelta',(12-7)/24*100],['reliability.html','epReliabilityCoverage',2/8*100],['multimodal.html','epVisionBudget',(24/4)**2+1+2]]){
  const html=fs.readFileSync(path.join(root,file),'utf8'),tag=html.match(new RegExp('<form[^>]*id="'+id+'"[\\s\\S]*?</form>'))[0];
  class E extends EventTarget{constructor(){super();this.dataset={};this.value='';this.classList={toggle(){}};}setAttribute(k,v){this[k]=v;}}
  const form=new E(),input=new E(),feedback=new E();form.dataset.answer=tag.match(/data-answer="([^"]+)"/)[1];form.dataset.tolerance='.001';form.id=id;form.querySelector=s=>s==='input'?input:s==='.feedback'?feedback:null;
  assert.ok(Math.abs(Number(form.dataset.answer)-expected)<1e-9);
  const context={URLSearchParams,location:{search:'?preview=1'},document:{body:{dataset:{chapter:'test'}},getElementById:()=>null,querySelectorAll:s=>s==='.numeric-exercise'?[form]:[]},addEventListener(){}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'assets/lesson.js'),'utf8'),context);
  for(const value of ['',String(expected+2),String(expected)]){input.value=value;form.dispatchEvent(new Event('submit',{cancelable:true}));assert.equal(feedback.dataset.state,value===String(expected)?'correct':'incorrect');}
 }
});
