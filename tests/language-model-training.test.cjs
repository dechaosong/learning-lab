const assert=require('node:assert/strict');const Core=require('../assets/decoder-core.js');const T=require('../assets/language-model-training.js');
const close=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<e,`${a} ≠ ${b}`);const seqs=[[0,1,2,3,5],[0,4,5]],model=Core.createModel(),original=JSON.stringify(model);
assert.deepEqual(T.targets([0,1,2,3]).alignedLabels,[1,2,3]);assert.deepEqual(T.targets([0,1,2,3],'internal').alignedLabels,[1,2,3]);assert.deepEqual(T.targets([0,1,2,3],'double').alignedLabels,[2,3]);
const a=T.evaluate(seqs,model),b=T.evaluate(seqs,model,{mode:'internal'});assert.equal(a.count,6);assert.equal(a.rows.length,8);assert.equal(a.rows.filter(x=>x.padding).length,2);close(a.loss,b.loss);assert.deepEqual(a.gradient,b.gradient);assert.deepEqual(a.rows.map(x=>x.target),b.rows.map(x=>x.target));
const direct=[];for(const seq of seqs){const out=Core.forward(seq.slice(0,-1),model);for(let i=0;i<seq.length-1;i++)direct.push(-Math.log(out.probabilities[i][seq[i+1]]));}close(a.loss,direct.reduce((s,v)=>s+v,0)/6);close(a.sum,direct.reduce((s,v)=>s+v,0));assert.ok(Math.abs(a.loss-a.sampleMean)>1e-5);
for(let d=0;d<4;d++)for(let v=0;v<6;v++){const plus=Core.createModel(),minus=Core.createModel(),epsilon=1e-5;plus.lmHead[d][v]+=epsilon;minus.lmHead[d][v]-=epsilon;const numeric=(T.evaluate(seqs,plus).loss-T.evaluate(seqs,minus).loss)/(2*epsilon);close(numeric,a.gradient[d][v],1e-7);}
const next=T.update(model,a,0.2),after=T.evaluate(seqs,next);assert.ok(after.loss<a.loss);assert.equal(JSON.stringify(model),original);for(const key of Object.keys(model))if(key!=='lmHead')assert.deepEqual(model[key],next[key]);assert.notDeepEqual(model.lmHead,next.lmHead);
// Preserve the scoring model through the update frame, then advance all views together.
{
 const fields=new Map();
 function getElementById(id){
  if(!fields.has(id))fields.set(id,{value:'0.2',addEventListener(type,fn){this[type]=fn;}});
  return fields.get(id);
 }
 const source=require('node:fs').readFileSync(require.resolve('../assets/language-model-training.js'),'utf8');
 require('node:vm').runInNewContext(source,{
  DecoderCore:Core,Lesson:{escape:String},document:{getElementById,querySelectorAll:()=>[]}
 });
 const click=()=>getElementById('trainingNext').click();
 for(let i=0;i<4;i++)click();
 assert.match(getElementById('trainingUpdate').textContent,/W0.*2\.116132.*W1.*2\.005541/);
 assert.equal(getElementById('shiftCompare').innerHTML.split('2.116132').length,3);
 assert.match(getElementById('trainingUpdate').textContent,/实际数值改变 24 项，底座 188 项冻结/);
 const grid=getElementById('trainingGradient'),view=getElementById('trainingView');
 assert.equal((grid.innerHTML.match(/<button/g)||[]).length,24);
 grid.querySelector=()=>({focus(){}});
 grid.click({target:{closest:()=>({dataset:{d:'0',v:'1'}})}});
 assert.match(getElementById('trainingCell').textContent,/W\[0,1\].*0\.123636.*0\.111245/);
 for(const [mode,matrix] of [['old',model.lmHead],['new',next.lmHead],['gradient',a.gradient]]){
  view.value=mode;view.change();
  assert.deepEqual([...grid.innerHTML.matchAll(/>(-?\d+\.\d+)<\/button>/g)].map(m=>m[1]),matrix.flat().map(x=>x.toFixed(6)));
 }
 click();
 assert.equal(getElementById('shiftCompare').innerHTML.split('2.005541').length,3);
 getElementById('trainingIgnoreAll').change({target:{checked:true}});
 assert.match(getElementById('trainingContract').textContent,/屏蔽前 labels = \[1, 2, 3, 5\].*最终配对标签 = \[-100, -100, -100, -100\]/);
 for(let i=0;i<3;i++)click();
 assert.equal(getElementById('trainingNext').disabled,true);
}
const noEOS=T.evaluate(seqs,model,{ignoreEOS:true});assert.equal(noEOS.count,4);close(noEOS.loss,noEOS.rows.filter(r=>!r.ignored).reduce((s,r)=>s+r.loss,0)/4);
const empty=T.evaluate(seqs,model,{allIgnored:true});assert.equal(empty.loss,null);assert.equal(empty.sum,0);assert.equal(empty.count,0);assert.ok(empty.gradient.flat().every(x=>x===0));assert.throws(()=>T.update(model,empty,.2),/零个/);assert.equal(T.evaluate([[0]],model).loss,null);assert.equal(T.evaluate([[]],model).loss,null);
assert.throws(()=>T.update(model,a,NaN));assert.throws(()=>T.update(model,a,0));assert.throws(()=>T.targets([7]));assert.throws(()=>T.evaluate([],model));
close(T.meanNLL([.8,.5]),0.4581453659370775);close(Math.exp(T.meanNLL([.8,.5])),1.5811388300841895);assert.equal(T.meanNLL([]),null);assert.throws(()=>T.meanNLL([0]));close(T.logSumExp([1000,1000]),1000+Math.log(2));
for(const rate of [0,.05,.1,.15,.2]){
 const step=T.twoWordStep(rate);
 // h·(−η ∂L/∂W) gives the two logits ±2.5η.
 close(step.logits[0],2.5*rate);close(step.logits[1],-2.5*rate);
 close(step.probability,1/(1+Math.exp(-5*rate)));
 close(step.loss,Math.log1p(Math.exp(-5*rate)));
}
assert.deepEqual(T.twoWordStep(.1).weights,[[.1,-.1],[-.05,.05]]);
const bad=T.evaluate(seqs,model,{mode:'double'});assert.equal(bad.count,4);assert.equal(bad.rows[0].target,2);
console.log(JSON.stringify({test:'language-model-training',gradientEntriesChecked:24,validTokens:a.count,defaultLoss:a.loss,sampleMean:a.sampleMean,afterOneStep:after.loss,weight00:model.lmHead[0][0],gradient00:a.gradient[0][0],updatedWeight00:next.lmHead[0][0]},null,2));
