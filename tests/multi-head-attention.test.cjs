'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {multiply,attention,multiHead,batchedMultiHead,fixture}=require('../assets/multi-head-attention.js');
function near(actual,expected,tol=1e-12){assert.ok(Math.abs(actual-expected)<=tol,`${actual} != ${expected}`);}
function nearMatrix(a,b){assert.equal(a.length,b.length);a.forEach((r,i)=>{assert.equal(r.length,b[i].length);r.forEach((x,j)=>near(x,b[i][j]));});}
const f=fixture();const r=multiHead(f.queryInput,f.memoryInput,f.heads,f.wo);
// Independent scalar derivation: heads choose x/y, their first queries are 1.
const a=4*Math.E/(2*Math.E+1),u=4/3;
nearMatrix(r.heads[0].q,[[1],[1],[0]]);
nearMatrix(r.heads[1].k,[[1],[0],[1]]);
nearMatrix(r.heads[0].v,[[2],[2],[0]]);
nearMatrix(r.output,[[2*a,0],[a+u,a-u],[u+a,u-a]]);
nearMatrix(r.concat,[[a,a],[a,u],[u,a]]);
for(const head of r.heads) for(const row of head.weights) near(row.reduce((s,x)=>s+x,0),1);
near(r.heads[0].weights[0][2],1/(2*Math.E+1));
near(r.heads[1].weights[0][1],1/(2*Math.E+1));
// Unequal sequence lengths catch incorrect Q/K transpose and output-axis swaps.
const cf=fixture('cross'),cross=multiHead(cf.queryInput,cf.memoryInput,cf.heads,cf.wo);
nearMatrix(cross.output,[[a+u,a-u],[u+a,u-a]]);
assert.equal(cross.heads[0].weights.length,2);assert.equal(cross.heads[0].weights[0].length,3);
const rf=fixture('reverse'),reverse=multiHead(rf.queryInput,rf.memoryInput,rf.heads,rf.wo),p=2/(1+Math.exp(-1));
nearMatrix(reverse.output,[[2*p,0],[p+1,p-1],[1+p,1-p]]);
assert.equal(reverse.heads[1].weights.length,3);assert.equal(reverse.heads[1].weights[0].length,2);
// Output projection is a genuine matrix multiply, not concatenation or a fixed sum.
nearMatrix(multiply([[2,3]],[[-1,2],[4,0]]),[[10,4]]);
const projected=multiHead([[1,0]],[[1,0]],f.heads,[[1,2,3],[4,5,6]]);
nearMatrix(projected.output,[[2,4,6]]);
// Generic head_dim=2 scaling and value width=3; scalar logistic reference.
const g=attention([[1,0]],[[1,0],[0,1]],[[2,0,4],[0,2,-2]]),t=1/(1+Math.exp(-1/Math.sqrt(2)));
nearMatrix(g.output,[[2*t,2*(1-t),6*t-2]]);
nearMatrix(attention([[0,0]],[[9,8],[-5,4]],[[2,4],[6,8]]).output,[[4,6]]);
nearMatrix(attention([[1000]],[[1000],[-1000]],[[7],[9]]).output,[[7]]);
// Replicating a head is redundant in this WO: difference coordinate vanishes.
const dup=fixture('self',1,true),d=multiHead(dup.queryInput,dup.memoryInput,dup.heads,dup.wo);
d.output.forEach(row=>near(row[1],0));
// Batch samples must be paired, never merged into the sequence dimension.
const batched=batchedMultiHead([[[1,0]],[[0,1]]],[[[1,0]],[[0,2]]],f.heads,f.wo);
nearMatrix(batched[0].output,[[2,2]]);nearMatrix(batched[1].output,[[4,-4]]);
const before=JSON.stringify(f);multiHead(f.queryInput,f.memoryInput,f.heads,f.wo);assert.equal(JSON.stringify(f),before);
assert.throws(()=>attention([[1,2]],[[1]],[[2]]),/不匹配/);
assert.throws(()=>attention([[1]],[[1],[2]],[[2]]),/不匹配/);
assert.throws(()=>attention([[NaN]],[[1]],[[2]]),/有限/);
assert.throws(()=>multiply([[1,2]],[[1]]),/维数/);
assert.throws(()=>batchedMultiHead([[[1]]],[],f.heads,f.wo),/配对/);
const lesson=require('../assets/lesson.js');assert.equal(lesson.checkNumber('',a).correct,false);assert.equal(lesson.checkNumber('NaN',a).correct,false);assert.equal(lesson.checkNumber('1.689275',a).correct,true);assert.equal(lesson.checkNumber('0',a).correct,false);
const html=fs.readFileSync(path.join(__dirname,'../multi-head-attention.html'),'utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
assert.ok((html.match(/class="(?:numeric|choice)-exercise"/g)||[]).length>=3);
console.log('multi-head-attention: independent numeric, shape, normalization, batch, validation and structure checks passed');
