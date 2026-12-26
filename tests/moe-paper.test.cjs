'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {analyze,balanceCase,cvSquared}=require('../assets/moe-paper-core.js');
function close(actual,expected,tolerance=1e-10){
 assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=tolerance,`${actual} != ${expected}`);
}
function vector(actual,expected,tolerance){
 assert.equal(actual.length,expected.length);
 actual.forEach((value,index)=>close(value,expected[index],tolerance));
}
test('three independently derived scalar anchors distinguish gate normalization',()=>{
 const top1=analyze();
 assert.deepEqual(top1.selected,[0]);vector(top1.probabilities,[1/2,1/3,1/6]);
 vector(top1.weights,[1,0,0]);close(top1.output,2);close(top1.loss,2);vector(top1.gradient,[0,0,0]);
 const switchGate=analyze({gateMode:'probability'});
 vector(switchGate.weights,[1/2,0,0]);close(switchGate.output,1);close(switchGate.loss,.5);
 vector(switchGate.gradient,[.5,-1/3,-1/6]);
 const top2=analyze({k:2});
 assert.deepEqual(top2.selected,[0,1]);vector(top2.weights,[.6,.4,0]);
 close(top2.output,.8);close(top2.loss,.32);vector(top2.gradient,[.576,-.576,0]);
 const contrast=analyze({k:2,gateMode:'probability'});
 close(contrast.output,2/3);close(contrast.loss,2/9);vector(contrast.gradient,[4/9,-10/27,-2/27]);
});
test('fixed perturbation and clean-logit offset can change selected experts',()=>{
 const result=analyze({noiseScale:.5});
 vector(result.logits,[Math.log(3),Math.log(2),0]);
 vector(result.noisyLogits,[Math.log(3),Math.log(2)+.5,-.5]);
 assert.deepEqual(result.selected,[1]);close(result.output,-1);close(result.loss,.5);
 assert.deepEqual(analyze({offset:-1}).selected,[1]);
 assert.deepEqual(analyze({offset:1,noiseScale:1}).selected,[0]);
});
test('analytic gradients match finite differences within unchanged support sets',()=>{
 const epsilon=1e-6, logits=[Math.log(3),Math.log(2),0];
 for(const k of [1,2])for(const gateMode of ['normalized','probability'])
 for(const noiseScale of [0,.5,1])for(const offset of [-1,0,1]){
  const options={k,gateMode,noiseScale,offset,logits}, base=analyze(options);
  for(let index=0;index<3;index++){
   const plus=logits.slice(),minus=logits.slice();plus[index]+=epsilon;minus[index]-=epsilon;
   const hi=analyze({...options,logits:plus}),lo=analyze({...options,logits:minus});
   assert.deepEqual(hi.selected,base.selected);assert.deepEqual(lo.selected,base.selected);
   close(base.gradient[index],(hi.loss-lo.loss)/(2*epsilon),1e-8);
  }
 }
});
test('stable softmax preserves outputs and gradients under a common large shift',()=>{
 for(const k of [1,2])for(const gateMode of ['normalized','probability']){
  const options={k,gateMode,noiseScale:.5},base=analyze(options);
  for(const shift of [-1000,1000]){
   const shifted=analyze({...options,logits:[Math.log(3)+shift,Math.log(2)+shift,shift]});
   assert.deepEqual(shifted.selected,base.selected);vector(shifted.weights,base.weights);
   vector(shifted.probabilities,base.probabilities);vector(shifted.gradient,base.gradient);
   close(shifted.output,base.output);close(shifted.loss,base.loss);
  }
 }
});
test('exact ties use expert index and identify a top-k support boundary',()=>{
 const tied=analyze({logits:[0,0,0]});assert.deepEqual(tied.selected,[0]);assert.equal(tied.boundaryTie,true);
 const tied2=analyze({k:2,logits:[0,0,0]});assert.deepEqual(tied2.selected,[0,1]);assert.equal(tied2.boundaryTie,true);
 assert.equal(analyze({k:2,logits:[1,1,0]}).boundaryTie,false);
 assert.equal(analyze().boundaryTie,false);
 // Selection uses logits even where rounded softmax probabilities coincide.
 assert.deepEqual(analyze({logits:[0,1e-100,0]}).selected,[1]);
});
test('Switch load examples distinguish uniform baseline from hard balance and a lower bound',()=>{
 const balanced=balanceCase();vector(balanced.hardCounts,[2,2]);vector(balanced.f,[.5,.5]);
 vector(balanced.P,[.5,.5]);vector(balanced.importance,[2,2]);close(balanced.scaledLoss,1);close(balanced.cvSquared,0);
 const tied=balanceCase('tied');assert.deepEqual(tied.selected,[0,0,0,0]);
 vector(tied.hardCounts,[4,0]);vector(tied.f,[1,0]);vector(tied.P,[.5,.5]);close(tied.scaledLoss,1);close(tied.cvSquared,1);
 const collapsed=balanceCase('collapsed');vector(collapsed.P,[.9,.1]);close(collapsed.scaledLoss,1.8);
 const below=balanceCase('below-uniform');vector(below.hardCounts,[3,1]);vector(below.f,[.75,.25]);
 vector(below.P,[.385,.615]);vector(below.importance,[1.54,2.46]);close(below.scaledLoss,.885);close(below.cvSquared,.25);
 assert.ok(below.scaledLoss<1);
});
test('CV squared uses population variance and marks all-zero input undefined',()=>{
 close(cvSquared([1,2,3]),1/6);close(cvSquared([2,2,2]),0);assert.equal(cvSquared([0,0]),null);
});
test('Switch admits a gradient path even when matching target gives zero task gradient',()=>{
 const hit=analyze({gateMode:'probability',target:1});
 close(hit.loss,0);vector(hit.gradient,[0,0,0]);
 const miss=analyze({gateMode:'probability',target:1,offset:1});
 const epsilon=1e-6;
 const loss=offset=>analyze({gateMode:'probability',target:1,offset}).loss;
 close(miss.gradient[0],(loss(1+epsilon)-loss(1-epsilon))/(2*epsilon),1e-8);
});
