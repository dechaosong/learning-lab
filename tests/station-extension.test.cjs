'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const manifest = require('../labs/pretrained_adaptation/evidence/model-manifest.json');
const {archive,cases,experiment,normalizeIds,pickThree,parseRecord,exercises} = require('../assets/station-extension.js');

const near = (a,b) => assert.ok(Math.abs(a-b)<1e-10, a+' vs '+b);
const list = rows => rows.map(row => row.id).join('');

test('station archive matches the F.10 model identity, and both orders keep A…L output alignment', () => {
  assert.equal(archive.model,manifest.model);
  assert.equal(archive.revision,manifest.revision);
  assert.equal(archive.weights,manifest.files['model.safetensors'].sha256);
  assert.deepEqual(cases.map(task=>task.truth),['FL','BH','AG']);
  assert.deepEqual(cases.map(task=>task.pair.map(row=>row.tokens)),[[201,201],[200,200],[197,197]]);
  for (const task of cases) {
    assert.deepEqual(task.pair.map(row=>row.order),['ABCDEFGHIJKL','LKJIHGFEDCBA']);
    task.pair.forEach((row,i)=>{
      assert.deepEqual(row.labelTokens,Array.from({length:12},(_,k)=>49+k));
      const p = row.logps.map(Math.exp);
      const mass = p.reduce((s,x)=>s+x,0);
      assert.ok(mass>0 && mass<1);
      const result = experiment(task,{reverse:Boolean(i)});
      near(result.mass,mass);
      result.byLanguage.forEach(({id,score})=>near(score,p[id.charCodeAt(0)-65]/mass));
      assert.equal(result.byLanguage[0].id,i?'L':'A');
    });
  }
});

test('width and language recall change admission, weighting alone cannot rescue missing positives', () => {
  for (const reverse of [false,true]) for (const alpha of [0,0.5,1]) {
    const r=experiment(cases[0],{alpha,reverse});
    assert.deepEqual(r.missing,['F','L']);
    assert.equal(r.coverage,0);
    assert.equal(r.final.recall,0);
    assert.equal(list(r.pool).split('').sort().join(''),'ACDEGJ');
  }
  const r=experiment(cases[0],{reverse:true,language:true});
  assert.equal(r.pool.length,9);
  assert.equal(list(r.final.list),'LAI');
  assert.equal(r.coverage,0.5);
  assert.equal(r.final.recall,0.5);
  near(r.final.ndcg,1/(1+Math.log(2)/Math.log(3)));
  assert.deepEqual(r.pool[0].sources,['语言']);
  const full=experiment(cases[0],{width:12});
  assert.equal(full.coverage,1);
  near(full.pool[0].score,0.15*0.5152239368892155+0.85*0.2886557111102236);
  assert.equal(experiment(cases[0]).pool[0].q,full.pool[0].q);
});

test('same-pool comparison distinguishes ranking losses from recall losses and cold start', () => {
  const r=experiment(cases[0],{user:'U3',alpha:1});
  assert.equal(list(r.original.list),'CFL');
  assert.equal(list(r.fused.list),'ACF');
  assert.equal(r.coverage,1);
  assert.equal(r.original.recall,1);
  near(r.original.ndcg,0.6934264036172708);
  near(r.fused.ndcg,0.3065735963827292);
  const cold=experiment(cases[2],{user:'new',width:2});
  assert.ok(cold.cold);
  assert.equal(list(cold.final.list),'AC');
  assert.ok(cold.pool.every(row=>row.sources.join()==='热门'));
  assert.equal(cold.final.recall,0.5);
  const penalized=experiment(cases[0],{reverse:true,language:true,penalty:0.12});
  assert.equal(list(penalized.fused.list),'LAI');
  assert.equal(list(penalized.final.list),'LAB');
});

test('import requires a single matching pair, excludes invalid labels and preserves undefined denominators', () => {
  const record = {...archive,runs:[archive.runs[0]]};
  const parse = (mutate,truth='') => {
    const copy=structuredClone(record);
    mutate(copy);
    return parseRecord(JSON.stringify(copy),truth);
  };
  const unlabeled=experiment(parse(()=>{}));
  assert.equal(unlabeled.coverage,null);
  assert.equal(unlabeled.final.recall,undefined);
  assert.equal(unlabeled.final.ndcg,undefined);
  assert.equal(parse(()=>{},' fl ').truth,'FL');
  for(const truth of ['FF','X','F,L']) assert.throws(()=>parse(()=>{},truth));
  for(const change of [
    x=>x.revision='unknown', x=>x.captions.reverse(), x=>x.runs.push(x.runs[0]),
    x=>x.runs[0].pair.reverse(), x=>x.runs[0].pair[0].labelTokens.reverse(),
    x=>x.runs[0].pair[1].logps.pop(), x=>x.runs[0].pair[0].logps.fill(0),
    x=>x.runs[0].pair[0].logps[0]=null, x=>x.runs[0].pair[0].tokens=513
  ]) assert.throws(()=>parse(change));
  assert.throws(()=>parseRecord('invalid',''));
});

test('guided exercises reject starter code and plausible broken solutions, and pass both references', () => {
  assert.deepEqual(normalizeIds([-1000,-1000]),[0.5,0.5]);
  assert.deepEqual(pickThree([],1),[]);
  const broken = [
    'function normalizeIds(xs){const w=xs.map(Math.exp); return w.map(x=>x/w.reduce((s,v)=>s+v,0));}',
    'function pickThree(rows){return rows.slice().sort((a,b)=>b.score-a.score).slice(0,3).map(r=>r.id);}'
  ];
  exercises.forEach(({starter,reference,check},i)=>{
    const run = code => new Function('assert',"'use strict';\n"+code+'\n'+check)(assert);
    assert.throws(()=>run(starter));
    assert.throws(()=>run(broken[i]));
    assert.ok(run(reference).length);
  });
});
