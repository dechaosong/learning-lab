'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const C=require('../assets/decoder-core.js'),L=require('../assets/lesson.js');
const html=fs.readFileSync(require('node:path').join(__dirname,'../transformer-decoder.html'),'utf8');
for(const id of ['decoderLab','decoderInput','decoderRow','decoderNodes','decoderMatrices','decoderMask','decoderFailureTable','decoder-shape-exercise','decoder-param-exercise','decoder-concept-exercise'])assert.ok(html.includes(`id="${id}"`));
const r=C.forward([0,1,2]);assert.ok(Math.abs(r.probabilities[2][0]-.283355)<1e-6);assert.ok(Math.abs(r.probabilities[2][3]-.074671)<1e-6);
assert.equal(L.checkNumber('',6).correct,false);assert.equal(L.checkNumber('Infinity',6).correct,false);assert.equal(L.checkNumber('4',6).correct,false);assert.equal(L.checkNumber('6',6).correct,true);assert.equal(L.checkNumber('76',76).correct,true);
console.log('transformer-decoder: page controls, published numeric example and exercises passed');
