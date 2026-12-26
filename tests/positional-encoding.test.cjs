'use strict';
const assert=require('node:assert/strict');
const P=require('../assets/positional-encoding.js');
const L=require('../assets/lesson.js');
const near=(a,b,t=1e-12)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
P.rotate([1,2],Math.PI/2).forEach((x,i)=>near(x,[-2,1][i]));
P.rotate([3,4],0).forEach((x,i)=>near(x,[3,4][i]));
for(const v of [[3,4],[-1,2],[0,0]])for(const a of [-3,0,0.21,Math.PI,100])near(P.norm(P.rotate(v,a)),P.norm(v));
for(const w of [Math.PI/2,1,.01])for(const [m,n] of [[0,1],[2,5],[-4,7],[20,20]]){
 const q=[.7,-1.3],k=[2,1],a=P.ropePair(q,k,m,n,w),b=P.ropePair(q,k,m+7,n+7,w);
 near(a.score,a.relative);near(a.score,b.score);near(a.qNorm,Math.hypot(...q));near(a.kNorm,Math.hypot(...k));
}
near(P.ropePair([1,0],[1,1],0,1,Math.PI/2).score,-1);
near(P.ropePair([1,0],[1,1],1,2,Math.PI/2).score,-1);
near(P.ropePair([1,0],[1,1],1,1,Math.PI/2).score,1);
near(P.ropePair([1,0],[1,2],1,1,Math.PI/2).score,1);
assert.deepEqual(P.sinusoidal(0,4),[0,1,0,1]);
P.sinusoidal(1,4).forEach((x,i)=>near(x,[Math.sin(1),Math.cos(1),Math.sin(.01),Math.cos(.01)][i]));
assert.throws(()=>P.rotate([1],0),RangeError);assert.throws(()=>P.rotate([1,2],NaN),RangeError);assert.throws(()=>P.sinusoidal(1,3),RangeError);
assert.equal(L.checkNumber('',-2).correct,false);assert.equal(L.checkNumber('NaN',-2).correct,false);assert.equal(L.checkNumber('2',-2).correct,false);assert.equal(L.checkNumber('-2',-2).correct,true);
console.log('positional-encoding: rotation, norms, relative identity, common shifts, sinusoidal and exercises passed');
