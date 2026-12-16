'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const core=require('../assets/data-budget.js');require('../assets/data-budget-evidence.js');
test('curve selection retains parameter count and three seeds, including larger-model reversal',()=>{
 const d=globalThis.DataBudgetEvidence,r=core.selectedMeans(d,32);assert.equal(r.length,3);assert.equal(r[2].parameters,9824);assert.equal(r[2].target_reads,6400);assert.equal(r[2].seed_nlls.length,3);
 assert(r[2].nll<core.selectedMeans(d,64)[2].nll);
});
test('diagnostic denominators retain every invalid generation and oracle intervention',()=>{
 const r=globalThis.DataBudgetEvidence.selection.rows;assert.deepEqual(core.counts(r,'oracle'),{total:4,correct:0,hits:4});assert.deepEqual(core.counts(r,'retrieval'),{total:4,correct:0,hits:0});assert.equal(r.length,12);
});
test('scaling dbPlot keeps 2.257 point label well below the chart title without overlap',()=>{
 const svgChildren=[];
 const mkEl=tag=>({tag,attrs:{},textContent:'',setAttribute(k,v){this.attrs[k]=String(v);}});
 const nodes={dbBridge:{dataset:{kind:'scaling'}},dbSelect:{value:'16',selectedIndex:0,addEventListener(){}},dbReset:{addEventListener(){}},dbSummary:{textContent:''},dbRows:{innerHTML:''},dbRaw:{textContent:''},dbPlot:{replaceChildren(){svgChildren.length=0;},append(e){svgChildren.push(e);}}};
 const ctx={DataBudgetEvidence:globalThis.DataBudgetEvidence,document:{getElementById:id=>nodes[id],createElementNS:(ns,tag)=>mkEl(tag)}};ctx.globalThis=ctx;
 vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,'../assets/data-budget.js'),'utf8'),ctx);
 const title=svgChildren.find(e=>e.tag==='text'&&String(e.textContent).includes('验证NLL'));
 const pointLabel=svgChildren.find(e=>e.tag==='text'&&String(e.textContent)==='2.257');
 assert.ok(title&&pointLabel);
 assert.ok(Number(pointLabel.attrs.y)-Number(title.attrs.y)>=30,`label y=${pointLabel.attrs.y} too close to title y=${title.attrs.y}`);
});
