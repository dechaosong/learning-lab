/* A deterministic teaching decoder. No DOM, no trained-language claims. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.DecoderCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const vocabulary = Object.freeze(['<BOS>', '我', '喜欢', '猫', '狗', '<EOS>']);
  function matrix(rows, cols, phase, scale) {
    return Array.from({length: rows}, (_, i) => Array.from({length: cols}, (_, j) => Number((Math.sin((i + 1) * (j + 2) + phase) * scale).toFixed(6))));
  }
  function createModel() {
    const norm = () => ({gamma: [1, 1, 1, 1], beta: [0, 0, 0, 0]});
    return {
      version: 'teaching-decoder-v1', dModel: 4, dFF: 8, vocabSize: 6, heads: 1, maxSequenceLength: 32, epsilon: 1e-5,
      embedding: [[0.2,-0.1,0.3,0.1],[0.7,0.1,-0.2,0.3],[0.2,0.8,0.1,-0.4],[-0.3,0.2,0.9,0.1],[0.1,-0.3,0.6,0.7],[-0.2,0.1,-0.1,0.4]],
      wQ: matrix(4,4,0,0.3), wK: matrix(4,4,1,0.3), wV: matrix(4,4,2,0.3), wO: matrix(4,4,3,0.3),
      w1: matrix(4,8,4,0.25), b1: [0.01,-0.02,0.03,0,0.02,-0.01,0,0.01],
      w2: matrix(8,4,5,0.25), b2: [0.01,0,-0.01,0.02],
      norm1: norm(), norm2: norm(), finalNorm: norm(), lmHead: matrix(4,6,6,0.3)
    };
  }
  function dot(a, b) { return a.reduce((s, x, i) => s + x * b[i], 0); }
  function matmul(a, b) { return a.map(row => b[0].map((_, j) => row.reduce((s, x, k) => s + x * b[k][j], 0))); }
  function add(a,b) { return a.map((row,i) => row.map((x,j) => x+b[i][j])); }
  function softmax(values) {
    if (!Array.isArray(values) || !values.length || values.some(x => typeof x !== 'number' || Number.isNaN(x) || x === Infinity) || values.every(x => x === -Infinity)) throw new RangeError('softmax needs at least one finite logit; +Infinity and NaN are invalid.');
    const max = Math.max(...values), exps = values.map(x => Math.exp(x - max)), sum = exps.reduce((a,b) => a+b,0);
    return exps.map(x => x/sum);
  }
  function layerNorm(rows, params, epsilon) {
    return rows.map(row => {
      const mean = row.reduce((a,b) => a+b,0)/row.length;
      const variance = row.reduce((s,x) => s+(x-mean)**2,0)/row.length;
      return row.map((x,j) => (x-mean)/Math.sqrt(variance+epsilon)*params.gamma[j]+params.beta[j]);
    });
  }
  function positionalEncoding(position, d) {
    return Array.from({length:d},(_,j) => {
      const angle = position/Math.pow(10000,2*Math.floor(j/2)/d);
      return j%2 === 0 ? Math.sin(angle) : Math.cos(angle);
    });
  }
  function validateModel(m) {
    if (!m || m.dModel!==4 || m.dFF!==8 || m.vocabSize!==6 || m.heads!==1 || !Number.isInteger(m.maxSequenceLength) || m.maxSequenceLength<1 || !Number.isFinite(m.epsilon) || m.epsilon<=0) throw new RangeError('Expected the d=4, dFF=8, vocabulary=6 single-head teaching model.');
    const check = (a, rows,cols,name) => { if(!Array.isArray(a)||a.length!==rows||a.some(row=>!Array.isArray(row)||row.length!==cols||row.some(x=>typeof x!=='number'||!Number.isFinite(x)))) throw new RangeError('Invalid parameter '+name); };
    for(const [name,r,c] of [['embedding',6,4],['wQ',4,4],['wK',4,4],['wV',4,4],['wO',4,4],['w1',4,8],['w2',8,4],['lmHead',4,6]]) check(m[name],r,c,name);
    check([m.b1],1,8,'b1'); check([m.b2],1,4,'b2');
    for(const name of ['norm1','norm2','finalNorm']) { if(!m[name])throw new RangeError('Missing '+name); check([m[name].gamma,m[name].beta],2,4,name); }
  }
  function forward(tokenIds, model, options) {
    const m=model || createModel(), opts=options || {};
    validateModel(m);
    if(!Array.isArray(tokenIds)||!tokenIds.length||tokenIds.length>m.maxSequenceLength||tokenIds.some(id=>!Number.isInteger(id)||id<0||id>=m.vocabSize)) throw new RangeError('tokenIds must be 1–'+m.maxSequenceLength+' integers in [0, 5].');
    const embedding=tokenIds.map(id=>m.embedding[id].slice());
    const position=tokenIds.map((_,i)=>opts.position===false ? Array(4).fill(0):positionalEncoding(i,4));
    const input=add(embedding,position), norm1=layerNorm(input,m.norm1,m.epsilon);
    const q=matmul(norm1,m.wQ), k=matmul(norm1,m.wK), v=matmul(norm1,m.wV);
    const scores=q.map((row,i)=>k.map((key,j)=>opts.causal!==false && j>i ? -Infinity:dot(row,key)/2));
    const weights=scores.map(softmax), context=matmul(weights,v), attention=matmul(context,m.wO), residual1=add(input,attention);
    const norm2=layerNorm(residual1,m.norm2,m.epsilon), ffnPre=matmul(norm2,m.w1).map(row=>row.map((x,j)=>x+m.b1[j]));
    const ffnActivated=ffnPre.map(row=>row.map(x=>Math.max(0,x)));
    const ffn=matmul(ffnActivated,m.w2).map(row=>row.map((x,j)=>x+m.b2[j])), residual2=add(residual1,ffn);
    const hidden=layerNorm(residual2,m.finalNorm,m.epsilon), logits=matmul(hidden,m.lmHead), probabilities=logits.map(softmax);
    return {hidden,logits,probabilities,stages:{embedding,position,input,norm1,q,k,v,scores,weights,context,attention,residual1,norm2,ffnPre,ffnActivated,ffn,residual2,finalNorm:hidden,logits,probabilities}};
  }
  function parameterCount(model) { validateModel(model); const count = value => Array.isArray(value) ? value.reduce((sum,x)=>sum+count(x),0):1; return ['embedding','wQ','wK','wV','wO','w1','b1','w2','b2','lmHead'].reduce((n,key)=>n+count(model[key]),0)+['norm1','norm2','finalNorm'].reduce((n,key)=>n+count(model[key].gamma)+count(model[key].beta),0); }
  return {vocabulary,createModel,forward,softmax,layerNorm,positionalEncoding,matmul,parameterCount};
});
