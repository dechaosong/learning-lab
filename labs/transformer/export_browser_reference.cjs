// Run from any directory; stdout is the portable, explicit model fixture.
const core=require('../../assets/decoder-core.js');
const pre=require('../../assets/pretraining-core.js');
const model=core.createModel(), ids=[0,1,2,3], targets=[1,2,3,5];
const backward=pre.gradients(model,[ids.concat([targets.at(-1)])]);
console.log(JSON.stringify({gradientPaths:pre.paths,gradient:backward.gradient,loss:backward.loss,source:'teaching-decoder-v1; exported from current local source',model,ids,targets,forward:core.forward(ids,model),note:'Python autograd is checked against independent central differences, not a copied backward implementation.'}));
