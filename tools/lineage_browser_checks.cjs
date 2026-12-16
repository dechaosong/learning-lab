'use strict';
const assert=require('node:assert/strict');
module.exports=async function lineageChecks(page,file){
 const checks=[];
 const text=async id=>(await page.locator('#'+id).textContent()).trim();
 const svg=id=>page.locator('#'+id).innerHTML();
 async function range(id,value){await page.locator('#'+id).fill(String(value));await page.locator('#'+id).dispatchEvent('input');}
 if(file==='llm-introduction.html'){
  const initial=await svg('nlPath');
  await page.click('#nlSwap');assert.equal(await text('nlSentence'),'狗 追 猫');
  assert.match(await text('nlConclusion'),/相同表示/);assert.notEqual(await svg('nlPath'),initial);
  await page.selectOption('#nlMode','bigram');assert.match(await text('nlConclusion'),/不同表示/);
  assert.match(await text('nlPath'),/狗 → 追/);
  await page.click('#nlReset');assert.equal(await svg('nlPath'),initial);
  checks.push('Word-order swap redraws token flow; bag invariance versus adjacent-pair distinction; reset');
 }
 if(file==='attention.html'){
  const initial=await svg('nh-path');
  assert.equal(await page.locator('[data-nh-weight]').count(),3);
  await page.selectOption('#nh-step','1');assert.notEqual(await svg('nh-path'),initial);
  await page.selectOption('#nh-mask','0');assert.equal(await page.locator('[data-nh-weight]').count(),2);
  assert.equal(await page.locator('[data-nh-source="0"] [data-nh-weight]').count(),0);
  await page.selectOption('#nh-mode','fixed');assert(await page.locator('#nh-mask').isDisabled());
  assert.equal(await page.locator('[data-nh-weight]').count(),1);
  assert.match(await text('nh-status'),/c = \[−1, −1\]/);
  await page.selectOption('#nh-step','2');assert.match(await text('nh-status'),/c = \[−1, −1\]/);
  await page.click('#nh-reset');assert.equal(await svg('nh-path'),initial);
  checks.push('Additive attention changes visible source edges; masked slot removed; fixed summary and reset');
 }
 if(file==='language-model-training.html'){
  assert.equal(await page.locator('#trainingPath .training-path-ignored').count(),2);
  for(let i=0;i<3;i++)await page.click('#trainingNext');
  assert.equal(await page.locator('#trainingPath .training-prob-target').count(),1);
  assert.equal(await page.locator('#trainingPath .training-path-backward').count(),1);
  await page.click('#trainingNext');assert.match(await text('trainingUpdate'),/W0 求梯度时 loss 2\.116132 → W1 更新后复测 2\.005541/);
  assert.equal(await page.locator('#trainingPath .training-path-updated').count(),1);
  await page.selectOption('#trainingMode','double');assert.match(await text('trainingContract'),/错误/);
  assert.equal(await page.locator('#trainingPath .training-path-valid').count(),4);
  await page.check('#trainingIgnoreAll');for(let i=0;i<3;i++)await page.click('#trainingNext');
  assert(await page.locator('#trainingNext').isDisabled());
  assert.equal(await page.locator('#trainingPath .training-path-backward').count(),0);
  await page.click('#trainingReset');assert.equal(await page.locator('#trainingPath .training-path-valid').count(),6);
  checks.push('Training diagram follows real alignment/forward/gradient/update; zero-target update disabled; reset');
 }
 if(file==='context-instructions.html'){
  const initial=await svg('rp-induction-graph');
  await page.selectOption('#rp-query','C');assert.match(await text('rp-induction-result'),/读出 D/);
  assert.notEqual(await svg('rp-induction-graph'),initial);
  await page.check('#rp-break');assert.match(await text('rp-induction-result'),/无匹配/);
  await page.uncheck('#rp-break');await page.selectOption('#rp-query','A');
  assert.match(await text('rp-progress'),/当前剩余预算 12/);
  await page.click('#rp-next');assert.match(await text('rp-progress'),/已花费 2 \/ 12/);
  assert.match(await text('rp-progress'),/当前剩余预算 10/);
  await page.click('#rp-all');assert.match(await text('rp-result'),/系统选择 15[\s\S]*正确/);
  await page.selectOption('#rp-fixture','correlated');await page.click('#rp-all');
  assert.match(await text('rp-result'),/系统选择 16[\s\S]*错误[\s\S]*oracle 命中 = 1/);
  await page.selectOption('#rp-fixture','diverse');await page.selectOption('#rp-plan','scored');
  await page.click('#rp-all');assert.match(await text('rp-result'),/系统选择 16/);
  await page.selectOption('#rp-scorer','useful');await page.click('#rp-all');
  assert.equal(await page.locator('#rp-tree .rp-selected').count(),1);
  assert.equal(await page.locator('#rp-tree .rp-selected').getAttribute('data-path'),'c');
  await page.selectOption('#rp-plan','revisedScored');await page.click('#rp-all');
  assert.match(await text('rp-progress'),/已花费 10 \/ 12/);
  assert.match(await text('rp-progress'),/当前剩余预算 2/);
  await page.click('#rp-reset');assert.match(await text('rp-result'),/当前未提交/);
  checks.push('Induction match/break; staged cost; wrong majority versus oracle; one best-scored path; residual budget');
 }
 if(file==='reliability.html'){
  await page.click('#fs-collision');assert.match(await text('fs-result'),/B \+ C 与只开 A/);
  const before=await svg('fs-graph');
  await page.selectOption('#fs-intervention','remove-b');assert.match(await text('fs-result'),/\[0\.50, -0\.50, 1\.00\]/);
  assert.notEqual(await svg('fs-graph'),before);
  await page.selectOption('#fs-intervention','zero-x');assert.match(await text('fs-result'),/h′ = \(0\.00, 0\.00\)/);
  await page.click('#fs-dense');assert.match(await text('fs-result'),/h = \(2\.00, 0\.00\)/);
  await page.click('#fs-sparse');assert.equal(await page.locator('#fs-intervention').inputValue(),'none');
  checks.push('Feature collision; remove known component versus zero coordinate; vector/readout redraw; presets');
 }
 if(file==='architecture-evolution.html'){
  const initial=await svg('ssDiagram');
  await page.click('#ssNext');assert.match(await text('ssResult'),/\[0\.5, 0\.5\]/);
  assert.notEqual(await svg('ssDiagram'),initial);
  await page.selectOption('#ssPreset','collision');for(let i=0;i<3;i++)await page.click('#ssNext');
  for(const value of [0,2]){await range('ssQuery',value);assert.match(await text('ssResult'),/\[0\.25, 0\.75\]/);}
  assert(await page.locator('#ssNext').isDisabled());await page.click('#ssPrev');
  assert.match(await text('ssStepValue'),/3 \/ 4/);await page.click('#ssReset');assert.equal(await svg('ssDiagram'),initial);
  checks.push('Recursive state and explicit same-kernel read agree; key collision persists across queries; step/reset');
 }
 if(file==='rag.html'){
  const initial=await svg('roDiagram');assert.equal(await page.locator('#roPaths tr').count(),2);
  await page.selectOption('#roMode','token');assert.equal(await page.locator('#roPaths tr').count(),4);
  assert.match(await text('roResult'),/= 0\.25/);assert.notEqual(await svg('roDiagram'),initial);
  await range('roPrior',.8);assert.match(await text('roResult'),/= 0\.1924/);
  await page.click('#roReset');assert.equal(await svg('roDiagram'),initial);
  checks.push('RAG sequence versus token latent paths; prior changes weighted likelihood; reset');
 }
 if(file==='training-data.html'){
  const initial=await svg('dmDiagram');await page.click('#dmApply');
  assert.match(await text('dmDiagram'),/域 A：30 次[\s\S]*域 B：60 次[\s\S]*域 C：30 次/);
  assert.notEqual(await svg('dmDiagram'),initial);assert(await page.locator('#dmApply').isDisabled());
  await page.click('#dmReset');assert.equal(await svg('dmDiagram'),initial);
  checks.push('One-step mixture changes domain bar widths at fixed budget; reset');
 }
 if(file==='moe-paper.html'){
  assert.equal(await page.locator('#mpRouteDiagram .mp-expert-selected').count(),1);
  await page.selectOption('#mpK','2');assert.equal(await page.locator('#mpRouteDiagram .mp-expert-selected').count(),2);
  await page.selectOption('#mpBalanceCase','tied');
  assert.equal(await page.locator('#mpBalanceDiagram .mp-hard-bar[data-expert="0"]').getAttribute('width'),'250');
  assert.equal(await page.locator('#mpBalanceDiagram .mp-soft-bar[data-expert="0"]').getAttribute('width'),'125');
  await page.click('#mpReset');checks.push('MoE active expert edges and hard/soft load bars track actual core values');
 }
 return checks;
};
