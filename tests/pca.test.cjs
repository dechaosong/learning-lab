'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const C = require('../assets/pca-core.js');
const near = (actual, expected, tol=1e-10) => assert.ok(Math.abs(actual-expected)<=tol*Math.max(1,Math.abs(expected)), `${actual} != ${expected}`);
function nearArray(actual,expected,tol) { assert.equal(actual.length,expected.length); actual.forEach((v,i)=>Array.isArray(v)?nearArray(v,expected[i],tol):near(v,expected[i],tol)); }
function frozen(value) { if(value && typeof value==='object'){assert.ok(Object.isFrozen(value));Object.values(value).forEach(frozen);} }
const fit = (config={}) => C.run(C.create(config));
const sum = values => values.reduce((a,b)=>a+b,0);
const mean = values => sum(values)/values.length;
const variance = values => sum(values.map(v=>(v-mean(values))**2))/(values.length-1);
// Independent reference: build a 2x2 projector from outer products, not core scores.
function oracleProjection(rows,degrees,dimensions) {
  const t=degrees*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
  const projector=dimensions===0?[[0,0],[0,0]]:dimensions===2?[[1,0],[0,1]]:[[c*c,c*s],[s*c,s*s]];
  const reconstructed=rows.map(([x,y])=>projector.map(([a,b])=>a*x+b*y));
  return {reconstructed,retained:sum(reconstructed.map(([x,y])=>x*x+y*y)),sse:sum(rows.map((p,i)=>sum(p.map((v,j)=>(v-reconstructed[i][j])**2))))};
}

test('UMD exposes immutable API without DOM, storage or CommonJS',()=>{
  const sandbox={};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../assets/pca-core.js'),'utf8'),sandbox);
  assert.equal(typeof sandbox.PCACore.create,'function');
  assert.equal(typeof sandbox.PCACore.probe,'function');
  frozen(C.PRESETS);frozen(C);
});

test('default stages compute only their own data and completion is idempotent',()=>{
  const initial=C.create();
  assert.deepEqual(Object.keys(initial).sort(),['config','done','stage']);
  assert.equal(initial.stage,0);assert.equal(initial.done,false);
  let state=initial;
  const expected=['prepared','moments','eigen','projection'];
  for(let i=0;i<4;i++) {
    const previous=state;state=C.step(state);
    assert.equal(previous.stage,i);assert.equal(state.stage,i+1);assert.notEqual(previous,state);
    expected.forEach((key,j)=>assert.equal(Object.hasOwn(state,key),j<=i));
    assert.equal(state.done,i===3);frozen(state);
  }
  assert.equal(C.step(state),state);assert.equal(C.run(state),state);
  assert.deepEqual(C.run(initial),state);
  assert.deepEqual(C.create(initial.config),initial);
  assert.throws(()=>C.step({...initial}),/state/);
  assert.throws(()=>C.run({stage:4,done:true}),/state/);
  for(let i=0,s=initial;i<3;i++,s=C.step(s)){
    assert.throws(()=>C.project(s,0),/stage 3/);assert.throws(()=>C.probe(s,[1,1],0),/stage 3/);
  }
});

test('default hand arithmetic: centering, scatter, sample covariance and eigensystem',()=>{
  const state=fit();
  assert.deepEqual(state.prepared.raw,[[1,4],[3,2],[3,6],[5,4],[5,8],[7,6]]);
  nearArray(state.prepared.mean,[4,5]);nearArray(state.prepared.offset,[4,5]);
  nearArray(state.prepared.points,[[-3,-1],[-1,-3],[-1,1],[1,-1],[1,3],[3,1]]);
  nearArray(state.prepared.divisors,[1,1]);nearArray(state.prepared.std,[Math.sqrt(22/5),Math.sqrt(22/5)]);
  assert.deepEqual(state.moments.scatter,[[22,10],[10,22]]);
  nearArray(state.moments.matrix,[[22/5,2],[2,22/5]]);
  assert.equal(state.moments.kind,'covariance');near(state.moments.totalEnergy,44);
  nearArray(state.eigen.values,[32/5,12/5]);nearArray(state.eigen.vectors[0],[Math.SQRT1_2,Math.SQRT1_2]);near(state.eigen.angle,45);
  assert.equal(state.eigen.rank,2);assert.equal(state.eigen.unique,true);assert.equal(state.eigen.zeroSpread,false);
});

test('manual, optimal and orthogonal directions match independent exact fractions',()=>{
  const state=fit();
  for(const [angle,retained,sse,ratio] of [[0,22,22,1/2],[45,32,12,8/11],[135,12,32,3/11]]){
    const p=C.project(state,angle);
    near(p.retainedEnergy,retained);near(p.sse,sse);near(p.mse,sse/6);near(p.ratio,ratio);
    near(p.sampleVariance,retained/5);near(p.trueVariance,retained/5);
    const oracle=oracleProjection(state.prepared.points,angle,1);
    nearArray(p.reconstructed,oracle.reconstructed);near(p.sse,oracle.sse);near(p.retainedEnergy,oracle.retained);
  }
  nearArray(C.project(state,45).scores.map(p=>p[0]),[-4,-4,0,0,4,4].map(v=>v/Math.sqrt(2)));
  nearArray(C.project(state,45).restored,[[2,3],[2,3],[4,5],[4,5],[6,7],[6,7]]);
  assert.deepEqual(state.projection,C.project(state,0,1));
});

test('orthogonal reconstruction, Gram identities and dense angle sweep verify the optimum',()=>{
  const configs=[{}, {scale:[.1,10]}, {scale:[4,.5],standardize:true}, {center:false}, {points:C.PRESETS.outlier}, {points:[[-3,7],[2,-4],[8,3],[-1,-5]],scale:[2,.3],center:false,standardize:true}];
  for(const config of configs){
    const state=fit(config), rows=state.prepared.points, a=state.moments.matrix[0][0],b=state.moments.matrix[0][1],d=state.moments.matrix[1][1];
    const [l1,l2]=state.eigen.values;
    // Eigenvalues are roots of an independently formed characteristic polynomial.
    near(l1+l2,a+d);near(l1*l2,a*d-b*b);
    for(const l of [l1,l2])near(l*l-(a+d)*l+a*d-b*b,0,1e-7);
    const [u,v]=state.eigen.vectors;near(sum(u.map((x,j)=>x*v[j])),0);near(sum(u.map(x=>x*x)),1);
    // Trace and determinant equal Gram energy and squared oriented pair areas.
    near(state.moments.totalEnergy,sum(rows.flat().map(x=>x*x)));
    let areas=0;for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++)areas+=(rows[i][0]*rows[j][1]-rows[i][1]*rows[j][0])**2;
    near((a*d-b*b)*(rows.length-1)**2,areas,1e-8);
    const best=C.project(state,state.eigen.angle);
    near(best.retainedEnergy,l1*(rows.length-1));near(best.sse,l2*(rows.length-1));
    for(let angle=0;angle<=180;angle+=3){
      const p=C.project(state,angle),oracle=oracleProjection(rows,angle,1);
      nearArray(p.reconstructed,oracle.reconstructed);near(p.sse,oracle.sse);near(p.retainedEnergy+p.sse,state.moments.totalEnergy);
      assert.ok(p.sse+1e-8>=best.sse);
      rows.forEach((row,i)=>{
        const residual=row.map((x,j)=>x-p.reconstructed[i][j]);
        near(sum(residual.map((x,j)=>x*p.reconstructed[i][j])),0,1e-8);
        near(sum(p.scores[i].map(x=>x*x)),sum(row.map(x=>x*x)));
      });
    }
  }
});

test('axis sign reverses scores but preserves reconstruction; dimensions 0 and 2 are exact baselines',()=>{
  for(const config of [{},{center:false},{scale:[10,.1],standardize:true}]){
    const state=fit(config),zero=C.project(state,0,0),full=C.project(state,37,2),p0=C.project(state,0),p180=C.project(state,180);
    nearArray(p0.reconstructed,p180.reconstructed);nearArray(p180.scores.map(p=>p[0]),p0.scores.map(p=>-p[0]));
    near(p0.sse,p180.sse);near(p0.ratio,p180.ratio);
    assert.deepEqual(zero.reconstructed,state.prepared.points.map(()=>[0,0]));
    near(zero.retainedEnergy,0);near(zero.sse,state.moments.totalEnergy);near(zero.ratio,0);near(zero.trueVariance,0);
    nearArray(zero.restored,state.prepared.points.map(()=>state.prepared.offset.map((v,j)=>v/state.config.scale[j])));
    assert.deepEqual(full.reconstructed,state.prepared.points);nearArray(full.restored,state.config.points);near(full.sse,0);near(full.ratio,1);
    near(full.trueVariance,variance(state.prepared.points.map(p=>p[0]))+variance(state.prepared.points.map(p=>p[1])));
    near(full.retainedEnergy,state.moments.totalEnergy);
  }
});

test('scale and fitted standardization use sample std and reconstruct original units',()=>{
  const scaled=fit({scale:[2,.5]}),std=fit({scale:[2,.5],standardize:true}),stdUnscaled=fit({standardize:true});
  nearArray(scaled.prepared.mean,[8,2.5]);nearArray(scaled.moments.scatter,[[88,10],[10,5.5]]);
  nearArray(scaled.moments.matrix,[[17.6,2],[2,1.1]]);
  nearArray(std.prepared.std,[2*Math.sqrt(22/5),.5*Math.sqrt(22/5)]);
  nearArray(std.prepared.points,stdUnscaled.prepared.points);nearArray(std.prepared.divisors,std.prepared.std);
  nearArray(std.moments.matrix,[[1,5/11],[5/11,1]]);nearArray(std.eigen.values,[16/11,6/11]);
  near(std.moments.totalEnergy,10);near(std.eigen.angle,45);
  const p=C.project(scaled,45),ref=oracleProjection(scaled.prepared.points,45,1);
  near(p.sse,ref.sse);nearArray(p.restored,ref.reconstructed.map(([x,y])=>[(x+8)/2,(y+2.5)/.5]));
  near(sum(p.originalErrors),sum(p.restored.map((row,i)=>sum(row.map((v,j)=>(v-scaled.config.points[i][j])**2)))));
  assert.ok(Math.abs(sum(p.originalErrors)-p.sse)>1);
});

test('uncentered second moment retains origin energy, not sample variance',()=>{
  const state=fit({center:false}),p=C.project(state,0);
  nearArray(state.prepared.mean,[4,5]);nearArray(state.prepared.offset,[0,0]);
  nearArray(state.prepared.points,C.PRESETS.default);assert.equal(state.moments.kind,'second-moment');
  nearArray(state.moments.matrix,[[118/5,26],[26,172/5]]);
  nearArray(state.moments.empiricalMoment,[[118/6,130/6],[130/6,172/6]]);
  nearArray(fit({scale:[10,1]}).moments.matrix,[[440,20],[20,4.4]]);
  nearArray(state.moments.scatter,[[118,130],[130,172]]);near(state.moments.totalEnergy,290);
  near(p.retainedEnergy,118);near(p.sse,172);near(p.ratio,59/145);assert.equal(p.sampleVariance,null);near(p.trueVariance,22/5);
  const standardized=fit({center:false,standardize:true});
  nearArray(standardized.prepared.offset,[0,0]);nearArray(standardized.prepared.std,[Math.sqrt(22/5),Math.sqrt(22/5)]);
  nearArray(standardized.prepared.points,state.prepared.points.map(row=>row.map(v=>v/Math.sqrt(22/5))));
});

test('rank-one, isotropic, constant and one-constant-column diagnostics are explicit',()=>{
  const line=fit({points:C.PRESETS.rank1});
  nearArray(line.eigen.values,[25/3,0]);assert.equal(line.eigen.rank,1);assert.equal(line.eigen.unique,true);
  near(line.eigen.angle,Math.atan2(2,1)*180/Math.PI);near(C.project(line,line.eigen.angle).sse,0);
  const iso=fit({points:C.PRESETS.isotropic});nearArray(iso.eigen.values,[2/3,2/3]);assert.equal(iso.eigen.unique,false);assert.equal(iso.eigen.rank,2);assert.equal(iso.eigen.angle,0);
  for(const angle of [0,19,45,90,123,180])near(C.project(iso,angle).sse,2);
  for(const standardize of [false,true]){
    const constant=fit({points:C.PRESETS.constant,standardize});
    nearArray(constant.prepared.std,[0,0]);nearArray(constant.prepared.divisors,[1,1]);assert.deepEqual(constant.prepared.zeroStd,[true,true]);
    nearArray(constant.eigen.values,[0,0]);assert.equal(constant.eigen.rank,0);assert.equal(constant.eigen.unique,false);assert.equal(constant.eigen.zeroSpread,true);
    for(const dims of [0,1,2]){const p=C.project(constant,13,dims);assert.equal(p.ratio,null);near(p.sse,0);near(p.sampleVariance,0);nearArray(p.restored,C.PRESETS.constant);}
  }
  const one=fit({points:[[2,1],[2,2],[2,3]],standardize:true});assert.deepEqual(one.prepared.zeroStd,[true,false]);nearArray(one.prepared.divisors,[1,1]);near(one.eigen.angle,90);assert.equal(one.eigen.rank,1);
  // A constant cloud off the origin has origin energy when centering is disabled.
  const origin=fit({points:C.PRESETS.constant,center:false,standardize:true});assert.equal(origin.eigen.zeroSpread,false);assert.equal(origin.eigen.rank,1);near(C.project(origin,0).trueVariance,0);
});

test('added outlier changes fitted mean and rotates the leading direction',()=>{
  const state=fit({points:C.PRESETS.outlier});
  nearArray(state.prepared.mean,[40/7,25/7]);nearArray(state.moments.matrix,[[509/21,-325/21],[-325/21,377/21]]);
  // Independent polynomial roots of the integer-scaled covariance [[509,-325],[-325,377]]/21.
  const gap=Math.sqrt(132**2+4*325**2);
  nearArray(state.eigen.values,[(886+gap)/42,(886-gap)/42]);near(state.eigen.angle,140.7396729379828);
  assert.ok(C.project(state,45).sse>C.project(state,state.eigen.angle).sse);
});

test('probe uses the fitted training transform only and has no state or input effects',()=>{
  const state=fit({scale:[2,.5],standardize:true}),snapshot=JSON.stringify(state),point=[12,-5];
  const p=C.probe(state,point,45),root=Math.sqrt(22/5);
  nearArray(p.analysisPoint,[8/root,-10/root]);nearArray(p.reconstructed,[-1/root,-1/root]);nearArray(p.restored,[3,4]);near(p.error,162/(22/5));near(p.errorOriginal,162);
  assert.equal(JSON.stringify(state),snapshot);assert.deepEqual(point,[12,-5]);frozen(p);
  nearArray(C.probe(state,point,0,0).restored,[4,5]);nearArray(C.probe(state,point,73,2).restored,point);near(C.probe(state,point,73,2).error,0);
  state.config.points.forEach((point,i)=>{
    const projection=C.project(state,27),probe=C.probe(state,point,27);
    nearArray(probe.scores,projection.scores[i]);nearArray(probe.restored,projection.restored[i]);near(probe.error,projection.errors[i]);near(probe.errorOriginal,projection.originalErrors[i]);
  });
});

test('configuration is copied and frozen without freezing or sharing caller arrays',()=>{
  const raw={points:[[1,2],[2,4],[3,6]],scale:[1,2],center:true,standardize:false};
  const validated=C.validate(raw),state=C.create(raw);frozen(validated);frozen(state);
  assert.ok(!Object.isFrozen(raw));assert.ok(!Object.isFrozen(raw.points));assert.ok(!Object.isFrozen(raw.scale));
  raw.points[0][0]=19;raw.scale[1]=10;
  assert.equal(state.config.points[0][0],1);assert.equal(state.config.scale[1],2);assert.equal(validated.points[0][0],1);
  const a=C.create(),b=C.create();assert.notEqual(a.config.points,b.config.points);assert.notEqual(a.config.points[0],C.PRESETS.default[0]);
  assert.throws(()=>{state.config.points[0][0]=8;},TypeError);
});

test('text parsing accepts explicit pairs and rejects missing, malformed or excess coordinates',()=>{
  for(const text of ['1, 2\n3,4','1 2; 3 4','[[1,2],[3,4]]','+1e0, .2\n-3,4.'])nearArray(C.parsePoints(text),text.includes('.2')?[[1,.2],[-3,4]]:[[1,2],[3,4]]);
  frozen(C.parsePoints('1,2;3,4'));
  for(const text of ['',null,'1,2','1,2,3\n3,4','1,\n3,4','1 2 nope\n3 4','NaN 2\n3 4','0x10 2\n3 4','1e-300 2\n3 4','[[1,2],[3,4],]','1,2\n21,3'])assert.throws(()=>C.parsePoints(text));
});

test('decimal source tokens distinguish nonzero underflow from genuine zero in text and JSON',()=>{
  for(const token of ['1e-999','-1e-999','1.234e-999','-0.001e-999']){
    assert.throws(()=>C.parsePoints(`${token},1\n2,3`),/underflows/);
    assert.throws(()=>C.parsePoints(`[[${token},1],[2,3]]`),/underflows/);
  }
  assert.throws(()=>C.parsePoints('+1e-999,1\n2,3'),/underflows/);
  assert.throws(()=>C.parsePoints('.1e-999,1\n2,3'),/underflows/);
  for(const token of ['0e-999','-0e-999','0.000e-999','0e+999']){
    nearArray(C.parsePoints(`${token},1\n2,3`),[[0,1],[2,3]]);
    nearArray(C.parsePoints(`[[${token},1],[2,3]]`),[[0,1],[2,3]]);
  }
});

test('input domain and forged states are rejected strictly',()=>{
  const invalid=[null,[],{unknown:true},{points:[]},{points:[[1,2]]},{points:Array(13).fill([1,2])},{points:[[1,2,3],[2,3]]},{points:[[NaN,1],[2,3]]},{points:[[Infinity,1],[2,3]]},{points:[['1',2],[2,3]]},{points:[[1e-7,1],[2,3]]},{points:[[-21,1],[2,3]]},{points:Array(2)},{scale:[1]},{scale:[1,NaN]},{scale:[0,1]},{scale:[1,11]},{scale:['1',2]},{scale:Array(2)},{center:1},{standardize:'false'},{angle:45},{dimensions:2}];
  invalid.forEach(config=>assert.throws(()=>C.create(config)));
  const state=fit();
  for(const angle of [NaN,Infinity,-1,181,'45',undefined])assert.throws(()=>C.project(state,angle));
  for(const dims of [-1,3,.5,'1',null])assert.throws(()=>C.project(state,45,dims));
  for(const p of [[1],[1,2,3],[1e-7,0],[21,1],[NaN,2],['1',2]])assert.throws(()=>C.probe(state,p,45));
  assert.throws(()=>C.project({...state},0),/state/);assert.throws(()=>C.probe({},[1,2],0),/state/);
  for(const factor of [.1,10])assert.equal(fit({points:[[-20,1e-6],[20,-1e-6]],scale:[factor,factor]}).done,true);
});

test('stable PSD eigen solver preserves tiny positive eigenvalues and diagnoses degeneracy',()=>{
  const tiny=C.symmetricEigen2([[1,0],[0,1e-20]]);near(tiny.values[0],1);assert.ok(Math.abs(tiny.values[1]/1e-20-1)<1e-14);
  const huge=C.symmetricEigen2([[1e200,0],[0,2e200]]);nearArray(huge.values,[2e200,1e200]);near(huge.angle,90);
  const small=C.symmetricEigen2([[1e-200,0],[0,2e-200]]);assert.ok(Math.abs(small.values[0]/2e-200-1)<1e-14);assert.equal(small.rank,2);
  const roundoff=C.symmetricEigen2([[1,0],[0,-Number.EPSILON]]);nearArray(roundoff.values,[1,0]);
  for(const matrix of [[[1,2],[0,1]],[[1,2],[2,1]],[[-1,0],[0,-1]],[[NaN,0],[0,1]],[[1,0,0],[0,1]],null])assert.throws(()=>C.symmetricEigen2(matrix));
  const tinyFit=fit({points:[[1e-6,1e-6],[1.000000000000001e-6,1e-6]]});assert.ok(tinyFit.moments.totalEnergy>0);assert.equal(tinyFit.eigen.rank,1);assert.equal(tinyFit.eigen.zeroSpread,false);
});

test('real UI isolates four fitted stages, angular views and independent probe with invalid recovery',()=>{
 const root=path.resolve(__dirname,'..')+path.sep;
 const html=fs.readFileSync(root+'pca.html','utf8');
class E{constructor(id){this.id=id;this.value='';this.hidden=false;this.disabled=false;this.textContent='';this.innerHTML='';this.events={};}addEventListener(k,f){(this.events[k]??=[]).push(f);}fire(k){(this.events[k]||[]).forEach(f=>f({preventDefault(){}}));}}
const els=Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new E(m[1])]));
let current,creates=0,steps=0,runs=0;const M={...C,create(...x){creates++;return current=C.create(...x);},step(...x){steps++;return current=C.step(...x);},run(...x){runs++;return current=C.run(...x);}};
vm.runInNewContext(fs.readFileSync(root+'assets/pca.js','utf8'),{PCACore:M,document:{getElementById:id=>els[id]}});const click=id=>els[id].fire('click');
assert.equal(creates,0);assert.equal(els.pcResults.hidden,true);
for(let stage=1;stage<=4;stage++){click('pcNext');assert.equal(current.stage,stage);for(let j=1;j<=4;j++)assert.equal(els['pcStage'+j].hidden,j>stage);if(stage<4)assert.equal(els.pcProjection.hidden,true);}
assert.equal(creates,1);assert.equal(steps,4);assert.equal(els.pcNext.disabled,true);assert.match(els.pcMetrics.textContent,/SSE=22/);
click('pcBest');assert.match(els.pcMetrics.textContent,/SSE=12/);const fitSnapshot=JSON.stringify(current),counts=[creates,steps,runs];
click('pcPredict');assert.equal(els.pcProbeResult.hidden,false);assert.match(els.pcProbeResult.textContent,/未更新任何训练统计/);
const metrics=els.pcMetrics.textContent;els.pcProbeX.value='8';els.pcProbeX.fire('input');assert.equal(els.pcProbeResult.hidden,true);assert.equal(els.pcMetrics.textContent,metrics);
els.pcAngle.value='135';els.pcAngle.fire('input');assert.match(els.pcMetrics.textContent,/SSE=32/);assert.equal(els.pcResults.hidden,false);assert.equal(JSON.stringify(current),fitSnapshot);assert.deepEqual([creates,steps,runs],counts);
els.pcDims.value='0';els.pcDims.fire('change');assert.match(els.pcMetrics.textContent,/SSE=44/);['pcAngle','pcSlider','pcBest','pcPerpendicular'].forEach(id=>assert.equal(els[id].disabled,true));
els.pcDims.value='2';els.pcDims.fire('change');assert.match(els.pcMetrics.textContent,/SSE=0/);assert.equal(els.pcCurveArea.hidden,true);
els.pcDims.value='1';els.pcDims.fire('change');assert.equal(els.pcAngle.disabled,false);els.pcAngle.value='NaN';els.pcAngle.fire('input');assert.equal(els.pcProjection.hidden,true);assert.ok(els.pcAngleError.textContent);assert.equal(els.pcResults.hidden,false);
els.pcScaleX.value='2';els.pcScaleX.fire('input');assert.equal(els.pcResults.hidden,true);assert.equal(els.pcProjection.hidden,true);for(let i=1;i<=4;i++)assert.equal(els['pcStage'+i].hidden,true);
click('pcReset');click('pcUncentered');assert.equal(current.config.center,false);assert.match(els.pcMatrixNote.textContent,/不是样本方差/);
assert.match(els.pcMatrixNote.textContent,/6\/5 倍。以左上角为例，M₁₁ = 23\.6，经验二阶矩为 19\.666667。/);assert.match(els.pcMetrics.textContent,/原点能量比例/);
click('pcUnits');assert.equal(current.config.scale[0],10);els.pcStandardize.value='yes';els.pcStandardize.fire('change');assert.equal(els.pcResults.hidden,true);click('pcAll');click('pcBest');near(current.eigen.angle,45);
for(const preset of ['rank1','isotropic','constant','outlier']){els.pcPreset.value=preset;els.pcPreset.fire('change');assert.equal(els.pcResults.hidden,true);click('pcAll');if(preset==='constant'){assert.match(els.pcMetrics.textContent,/未定义/);assert.match(els.pcEigenNote.textContent,/方向不唯一/);}}
click('pcReset');els.pcPoints.value='1,2\n3,1e-999';els.pcPoints.fire('input');click('pcAll');assert.equal(els.pcResults.hidden,true);assert.ok(els.pcError.textContent);
const numeric=[...html.matchAll(/<form class="quiz numeric-exercise"[^>]*data-answer="([^"]+)"/g)].map(x=>Number(x[1]));assert.equal(numeric.length,7);[4,2,6.4,-2*Math.sqrt(2),2,8/11,2].forEach((x,i)=>near(numeric[i],x));assert.equal([...html.matchAll(/<form class="quiz (?:numeric|choice)-exercise"/g)].length,10);

});
test('chapter ten answers, structural landmarks and resource hashes match delivered files',()=>{
 const html=fs.readFileSync(require.resolve('../pca.html'),'utf8');
 assert.match(html,/<body data-chapter="A\.12">/);
 for(const id of ['lessonNav','chapterPagination','representation','centering','directions','scales','implementation','lab','practice','recap','sources'])assert.ok(html.includes('id="'+id+'"'));
 const answers=[...html.matchAll(/<form class="quiz choice-exercise"[^>]*data-answer="([^"]+)"/g)].map(m=>m[1]);assert.deepEqual(answers,['energy','train','undefined']);
 for(const f of ['assets/pca-core.js','assets/pca.js','assets/pca.css']){const h=require('node:crypto').createHash('sha256').update(fs.readFileSync(require.resolve('../'+f))).digest('hex').slice(0,12);assert.ok(html.includes(f+'?v='+h));}
 assert.match(html,/原始点减去还原点的误差/);assert.match(html,/未中心化二阶矩/);
 const status=JSON.parse(fs.readFileSync(require.resolve('../chapter-status.json'),'utf8'));
 for(const [code,file] of [['M.10','low-rank-svd.html'],['F.06','semantic-id-quantization.html']]){
  if(status[code]?.status==='ready')assert.ok(html.includes('href="'+file+'"'));
  else assert.ok(!html.includes('href="'+file+'"'));
 }
});
