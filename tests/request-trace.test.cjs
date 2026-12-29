'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {trace,settings}=require('../assets/request-trace.js');
const {checkNumber}=require('../assets/lesson.js');
const catalog=require('../chapter-status.json');

test('R07 · 36 组开关独立对照候选、计划、实际曝光、全量与筛选后的分母',()=>{
  for (const depth of [2,3,4]) for(const penalty of [0,5,10,15,20,25]) for(const late of [true,false]){
    const r=trace({depth,penalty,late});
    assert.deepEqual(r.retrieved.map(b=>[b.id,b.dot]),[['A',51],['B',45],['C',42],['D',35]]);
    assert.deepEqual(r.pool,['A','B','C','D'].slice(0,depth));
    assert.equal(r.recall,({2:0,3:0.5,4:1})[depth]);
    // The gap is 83 - 72 = 11. D's score of 66 cannot win the second position.
    const wins=depth>=3 && penalty>11;
    assert.equal(r.first.id,'A');
    assert.deepEqual(r.ranked,wins?['A','C']:['A','B']);
    assert.deepEqual(r.shown,wins&&!late?['A','C']:['A','B']);
    assert.equal(r.next.find(x=>x.id==='B').net,83-penalty);
    assert.equal(r.clicks/r.assigned,wins&&!late?0.75:0.5);
    if (late) assert.equal(r.clicks/r.served,2/3);
    else assert.equal(r.served,4);
  }
});

test('R07 · 章节可单独打开，携带的参数只接受已列出的档位',()=>{
  for (let stage=0;stage<3;stage++){
    const start={depth:[2,3,3][stage],penalty:[0,0,15][stage],late:false};
    assert.deepEqual(settings('',stage),start);
    assert.deepEqual(settings('?pool=30&cost=-1&late=yes',stage),start);
    assert.deepEqual(settings('?pool=4&cost=20&late=1&preview=1',stage),{depth:4,penalty:20,late:true});
  }
  assert.throws(()=>trace({depth:0,penalty:0,late:false}));
  assert.throws(()=>trace({depth:3,penalty:11,late:true}));
});

test('R08 · 用另一套数据重算三题，与 R07 的选项无关',()=>{
  const vectors=[[8,1],[2,5],[5,2],[4,2]];
  const top=vectors.map(([x,y],i)=>[i,x+2*y]).sort((a,b)=>b[1]-a[1]).slice(0,3);
  assert.deepEqual(top,[[1,12],[0,10],[2,9]]);
  const expected=[100*top.filter(([i])=>[2,3].includes(i)).length/2,63-(76-15),100*(3/5-3/6)];
  for (const [i,code] of ['C.07','C.10','C.15'].entries()){
    const html=fs.readFileSync(path.resolve(__dirname,'..',catalog[code].href),'utf8');
    assert.match(html,/id="request-walk"/);
    const form=html.match(new RegExp('<form [^>]*id="transfer-r08-'+(i+1)+'"[^>]*>'))[0];
    const value=Number(form.match(/data-answer="([^"]+)"/)[1]);
    assert(Math.abs(value-expected[i])<1e-8);
    const hints=JSON.parse(form.match(/data-mistakes="([^"]+)"/)[1].replaceAll('&quot;','"'));
    for (const bad of ['', 'NaN', ...Object.keys(hints)]) assert(!checkNumber(bad,value,0.0001,0).correct);
  }
});
