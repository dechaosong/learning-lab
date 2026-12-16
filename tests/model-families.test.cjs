const assert=require('node:assert/strict');const {build,visibility}=require('../assets/model-families.js');
const x=['我','喜欢','学习','语言','模型'];const d=build(x,[2,3]);
assert.deepEqual(d.bert.input,['我','喜欢','[MASK]','[MASK]','模型']);assert.deepEqual(d.bert.labels,[null,null,'学习','语言',null]);
assert.deepEqual(d.t5.source,['我','喜欢','<extra_id_0>','模型','</s>']);assert.deepEqual(d.t5.labels,['<extra_id_0>','学习','语言','<extra_id_1>','</s>']);assert.deepEqual(d.t5.input,['<start>','<extra_id_0>','学习','语言','<extra_id_1>']);
assert.equal(d.bert.mask.flat().filter(Boolean).length,25);assert.equal(d.gpt.mask.flat().filter(Boolean).length,21);assert.equal(d.t5.crossMask.flat().filter(Boolean).length,25);
assert.deepEqual(d.gpt.labels,['我','喜欢','学习','语言','模型','<EOS>']);
const split=build(x,[1,3]);assert.equal(split.t5.spans,2);assert.deepEqual(split.t5.labels,['<extra_id_0>','喜欢','<extra_id_1>','语言','<extra_id_2>','</s>']);
assert.deepEqual(build(x,[]).bert.labels,[null,null,null,null,null]);assert.equal(build(x,[]).t5.spans,0);assert.deepEqual(build(x,[]).t5.labels,['</s>']);
assert.equal(build(x,[0,1,2,3,4]).t5.source.length,2);assert.deepEqual(visibility(2,3,true),[[true,false,false],[true,true,false]]);assert.throws(()=>build(x,[5]));assert.deepEqual(x,['我','喜欢','学习','语言','模型']);console.log('model-families: structure, spans, causal/cross visibility, boundary checks passed');
