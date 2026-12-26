'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), vm=require('node:vm'), crypto=require('node:crypto');
const g=require('../assets/generative-recommendation.js'), lesson=require('../assets/lesson.js');
const base=path.join(__dirname,'..'), html=fs.readFileSync(path.join(base,'generative-recommendation.html'),'utf8');
let total=0;
function test(name,fn){fn();total++;console.log('✓ '+name);}
function near(a,b,tol=1e-12){assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tol,`${a} != ${b}`);}
function config(over={}){return {...g.DEFAULT,...over,pool:(over.pool||g.DEFAULT.pool).slice()};}
function fitted(over={}){return g.runState(g.initialState(over)).model;}
// Independent reference starts from the manually audited item frequency table.
// It marginalizes matching item strings each time; it never uses fitOne/targets/conditional.
const frequencies={S:{A:3,B:3,C:5,D:1,E:0},N:{A:0,B:1,C:1,D:4,E:6}};
const referenceCodes={variable:{A:'00',B:'01',C:'10',D:'11',E:'110'},fixed:{A:'000',B:'001',C:'100',D:'110',E:'111'}};
function reference(alpha,encoding,context,prefix,token){
  let next=0,den=0;
  for(const [id,code] of Object.entries(referenceCodes[encoding])){
    const sequence=code.split('').concat('EOS');
    if(prefix.length<sequence.length&&prefix.every((x,j)=>x===sequence[j])){
      den+=frequencies[context][id];
      if(sequence[prefix.length]===token)next+=frequencies[context][id];
    }
  }
  return (next+alpha)/(den+3*alpha);
}
function refPath(alpha,encoding,context,id){
  const seq=referenceCodes[encoding][id].split('').concat('EOS');
  return seq.reduce((p,t,j)=>p*reference(alpha,encoding,context,seq.slice(0,j),t),1);
}
test('公开训练与时点、类别频率、留出正例逐行核对',()=>{
  const model=g.runState(g.initialState()).model;
  const original=g.historyAudit(model),extra=g.historyAudit(model,true);
  assert.deepEqual(original[0].rows.map(r=>r.repeats),[3,2,6,4]);
  assert.equal(original[2].ndcg,null);
  assert.deepEqual(extra.map(r=>[r.rows.length,r.hits]),[[4,4],[1,0],[4,3]]);
  near(extra[2].ndcg,(1+2/Math.log2(3))/4);
  assert.deepEqual(g.historyAudit(model),original);
  assert.equal(g.TRAIN.length,24);assert.equal(g.HOLDOUT.length,4);
  assert.equal(new Set(g.TRAIN.concat(g.HOLDOUT).map(x=>x.id)).size,28);
  for(const c of ['S','N']){
    const actual=Object.fromEntries(g.ITEMS.map(x=>[x.id,0]));
    for(const row of g.TRAIN){assert.ok(row.time<=40&&row.visible<=40);if(g.contextOf(row.history,g.ITEMS)===c)actual[row.target]++;}
    assert.deepEqual(actual,frequencies[c]);
  }
  assert.deepEqual(g.HOLDOUT.map(x=>x.target),['C','C','E','D']);assert.ok(g.HOLDOUT.every(x=>x.time===50&&x.visible===50));
});
test('shift只做一次、BOS不入目标、EOS必含，目标前缀不偷看当前位置',()=>{
  const ts=g.targets({...g.TRAIN[0],target:'E'},g.catalog('variable',false));
  assert.deepEqual(ts.map(x=>x.input),['BOS','1','1','0']);assert.deepEqual(ts.map(x=>x.target),['1','1','0','EOS']);
  assert.deepEqual(ts.map(x=>x.prefix),[[],['1'],['1','1'],['1','1','0']]);
  assert.ok(ts.every(x=>x.context==='S'));assert.equal(g.targets({...g.TRAIN[0],target:'D'},g.ITEMS).length,3);
});
test('逐样本真实累计，不改旧状态，拒绝重复和未来数据',()=>{
  const zero=g.createModel(.5,g.ITEMS), one=g.fitOne(zero,g.TRAIN[0]);
  assert.deepEqual(zero.counts,{});assert.deepEqual(zero.seen,[]);assert.deepEqual(one.counts,{'S:':[1,0,0],'S:0':[1,0,0],'S:00':[0,0,1]});
  assert.throws(()=>g.fitOne(one,g.TRAIN[0]),/重复/);
  for(const over of [{time:41},{visible:41},{time:NaN},{visible:Infinity}])assert.throws(()=>g.fitOne(one,{...g.TRAIN[1],...over}),/40/);
  assert.throws(()=>g.fitOne(zero,g.HOLDOUT[0]),/40/);assert.equal(one.seen.length,1);
});
test('所有拟合前缀的计数与条件概率符合按物品频率独立边缘化的参考',()=>{
  for(const encoding of ['variable','fixed'])for(const alpha of [.05,.5,5]){
    const m=fitted({encoding,alpha});
    for(const c of ['S','N'])for(const prefix of [[],['0'],['1'],['0','0'],['0','1'],['1','0'],['1','1'],['1','1','0'],['1','1','1'],['0','0','1']]){
      const actual=g.conditional(m,c,prefix);near(actual.reduce((s,x)=>s+x.probability,0),1);
      actual.forEach(x=>near(x.probability,reference(alpha,encoding,c,prefix,x.token)));
    }
  }
});
test('训练NLL独立从手工计数矩阵计算；固定token分母78/13且没有拟合留出',()=>{
  const m=fitted(), manual=[[6,6,0],[3,3,0],[0,0,3],[0,0,3],[5,1,0],[0,0,5],[0,0,1], [1,11,0],[0,1,0],[0,0,1],[1,10,0],[0,0,1],[6,0,4],[0,0,6]];
  let numerator=0,n=0;
  for(const counts of manual){const den=counts.reduce((a,b)=>a+b,0)+1.5;for(const count of counts){if(count)numerator-=count*Math.log((count+.5)/den);n+=count;}}
  assert.equal(n,78);near(g.nll(m,g.TRAIN).loss,numerator/78);assert.equal(g.nll(m,g.TRAIN).tokens,78);assert.equal(g.nll(m,g.HOLDOUT).tokens,13);
  const held=-(2*Math.log(refPath(.5,'variable','S','C'))+Math.log(refPath(.5,'variable','N','E'))+Math.log(refPath(.5,'variable','N','D')))/13;
  near(g.nll(m,g.HOLDOUT).loss,held);near(held,.3644231121662098);near(g.nll(m,g.TRAIN).loss,.4711526456364861);
  assert.deepEqual(m.seen,g.TRAIN.map(x=>x.id));assert.equal(g.nll(m,[]).loss,null);
});
test('初始均匀预测与真实曲线，第7条训练NLL可回升，计数拟合不伪称单调',()=>{
  const s=g.runState(g.initialState());assert.equal(s.trace.length,25);near(s.trace[0].train,Math.log(3));near(s.trace[0].held,Math.log(3));
  assert.ok(s.trace[7].train>s.trace[6].train);assert.ok(s.trace[24].train<s.trace[0].train);assert.equal(s.fitted,24);
});
test('每条完整叶子含EOS，与独立参考一致；未见上下文平滑而不造训练计数',()=>{
  for(const encoding of ['variable','fixed'])for(const alpha of [.05,.5,5]){
    const m=fitted({encoding,alpha});
    for(const c of ['S','N'])for(const item of g.leaves(m,c)){
      near(item.probability,refPath(alpha,encoding,c,item.id));near(Math.log(item.probability),item.logProbability);
      assert.equal(item.steps.at(-1).token,'EOS');
    }
  }
  const m=fitted();near(g.path(m,'S',['1','0']).probability,121/405);
  near(g.conditional(m,'S',['1','1','0'])[0].probability,1/3);
});
test('完整未约束空间枚举15条停止串+16条未停止分支；质量守恒且合法质量小于1',()=>{
  for(const encoding of ['variable','fixed'])for(const alpha of [.05,.5,5])for(const c of ['S','N']){
    const m=fitted({encoding,alpha}), e=g.enumerate(m,c);
    assert.equal(e.stops.length,15);assert.equal(e.truncated.length,16);near(e.validMass+e.invalidMass+e.truncatedMass,1);
    near(e.validMass,g.leaves(m,c).reduce((sum,x)=>sum+x.probability,0));assert.ok(e.validMass<1&&e.invalidMass>0&&e.truncatedMass>0);
    for(const x of e.stops){let p=1;for(let j=0;j<x.tokens.length;j++)p*=reference(alpha,encoding,c,x.tokens.slice(0,j),x.tokens[j]);near(x.probability,p);}
  }
  const e=g.enumerate(fitted(),'S');near(e.validMass,.7124828532235938);near(e.invalidMass,.15904892546867855);near(e.truncatedMass,.12846822130772748);
});
test('约束只mask不重归一；贪心确实漏C，beam2恢复，足够宽度符合完整搜索',()=>{
  const m=fitted(), greedy=g.decode(m,'S',1,true), beam=g.decode(m,'S',2,true);
  assert.deepEqual(greedy.results.map(x=>x.id),['A']);assert.deepEqual(beam.results.map(x=>x.id),['C','A']);
  near(greedy.trace[0].expanded.reduce((a,x)=>a+x.probability,0),26/27);assert.notEqual(greedy.trace[0].expanded.reduce((a,x)=>a+x.probability,0),1);
  assert.equal(greedy.expansions,5);assert.equal(beam.expansions,8);
  for(const encoding of ['variable','fixed'])for(const alpha of [.05,.5,5])for(const c of ['S','N']){
    const model=fitted({encoding,alpha}), exact=g.leaves(model,c), search=g.decode(model,c,5,true).results;
    assert.deepEqual(search.map(x=>x.id),exact.map(x=>x.id));search.forEach((x,j)=>near(x.probability,exact[j].probability));
  }
});
test('提前EOS是真实未约束失败，格式、未映射、池外与碰撞分别拒绝',()=>{
  const m=fitted({alpha:5}), free=g.decode(m,'S',3,false), constrained=g.decode(m,'S',3,true);
  assert.deepEqual(free.results[0].tokens,['EOS']);assert.equal(free.results[0].id,null);near(free.results[0].probability,5/27);
  assert.ok(constrained.results.every(x=>x.done&&x.id));
  const cat=g.catalog('variable',false), pool=['A','B','D','E'];
  assert.match(g.verifyCode('1/1',cat,pool).message,/EOS/);assert.match(g.verifyCode('0/1/1/EOS',cat,pool).message,/无效ID/);
  assert.match(g.verifyCode('1/0/EOS',cat,pool).message,/不在当前候选池/);assert.equal(g.verifyCode('1/1/EOS',cat,pool).id,'D');
  assert.equal(g.verifyCode('1/1/0/EOS',cat,pool).id,'E');assert.throws(()=>g.validateCatalog(g.catalog('variable',true)),/碰撞/);
  assert.throws(()=>g.runState(g.initialState({collision:true})),/碰撞/);
});
test('候选检索用同一AR分数，仅改变集合；完整正例分母4与空池正确',()=>{
  const m=fitted(), full=g.leaves(m,'S'), subset=g.leaves(m,'S',g.DEFAULT.pool);
  subset.forEach(x=>near(x.probability,full.find(y=>y.id===x.id).probability));
  const e=g.evaluate(m,g.DEFAULT.pool);near(e[0].recall,1);near(e[1].recall,.5);near(e[0].ndcg,(3+1/Math.log2(3))/4);near(e[1].ndcg,(1+1/Math.log2(3))/4);
  assert.ok(e.every(x=>x.positives===4&&x.rows.length===4));
  const empty=g.evaluate(m,[]);assert.equal(empty[1].hits,0);assert.equal(empty[1].recall,0);assert.equal(empty[1].positives,4);assert.deepEqual(g.decode(m,'S',2,true,[]).results,[]);
  const all=g.ITEMS.map(x=>x.id);assert.deepEqual(g.evaluate(m,all)[0].rows,g.evaluate(m,all)[1].rows);
  assert.ok(g.decode(m,'S',5,true,g.DEFAULT.pool).results.every(x=>x.id!=='C'));
});
test('一步分类是独立五类分布，和AR不混分布；等长编码重新拟合',()=>{
  const m=fitted(), classification=g.classify(m,'S');near(classification.reduce((s,x)=>s+x.probability,0),1);near(classification[0].probability,5.5/14.5);
  assert.notEqual(classification[0].probability,g.leaves(m,'S')[0].probability);
  const fixed=fitted({encoding:'fixed'});assert.equal(g.nll(fixed,g.TRAIN).tokens,96);assert.equal(g.nll(fixed,g.HOLDOUT).tokens,16);
  assert.notEqual(g.leaves(fixed,'S')[0].probability,g.leaves(m,'S')[0].probability);
});
test('严格输入拒绝空、非有限、越界、重复候选和非整数beam',()=>{
  for(const bad of ['', ' ', 'NaN','Infinity','0x10','2foo','1e999'])assert.throws(()=>g.number(bad));
  for(const bad of [{alpha:NaN},{alpha:Infinity},{alpha:.049},{alpha:5.1},{beam:0},{beam:2.5},{beam:6},{context:'Z'},{encoding:'semantic'},{pool:['C','C']},{pool:['Z']},{collision:1}])assert.throws(()=>g.validateConfig(config(bad)));
  near(g.number(' .5 '),.5);assert.throws(()=>g.contextOf([],g.ITEMS));assert.throws(()=>g.targets({...g.TRAIN[0],target:'Z'},g.ITEMS));
  assert.throws(()=>g.conditional(fitted(),'S',['EOS']));
});
test('纯状态从未运行到5阶段；单步真实增加计数，编辑使模型和曲线失效',()=>{
  let s=g.initialState();assert.equal(s.stage,0);assert.equal(s.model,null);s=g.stepState(s);assert.equal(s.stage,1);s=g.stepState(s);assert.equal(s.stage,2);assert.equal(s.fitted,0);
  s=g.stepState(s);assert.equal(s.fitted,1);assert.equal(s.model.seen.length,1);assert.equal(s.trace.length,2);
  const done=g.runState(s);assert.equal(done.stage,5);assert.equal(done.fitted,24);assert.equal(g.stepState(done).stage,5);
  const dirty=g.editState(done,{alpha:1});assert.equal(dirty.stage,0);assert.equal(dirty.model,null);assert.deepEqual(dirty.trace,[]);assert.equal(dirty.config.alpha,1);
  const invalid=g.editState(done,{beam:2.5});assert.throws(()=>g.stepState(invalid));assert.equal(done.fitted,24);
});
function domHarness(){
  const elements=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(x=>[x[1],{id:x[1],value:'',checked:false,hidden:false,textContent:'',innerHTML:'',listeners:{},addEventListener(event,fn){this.listeners[event]=fn;},click(){if(this.listeners.click)this.listeners.click();}}]));
  for(const element of elements.values()){let value='';Object.defineProperty(element,'value',{get(){return value;},set(next){value=String(next);}});}
  const context={document:{getElementById:id=>elements.get(id)||null},console};vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(base,'assets/generative-recommendation.js'),'utf8'),context);
  return id=>elements.get(id);
}
test('DOM状态实际绑定：run、输入失效、错误、碰撞、EOS故障、恢复与逐条拟合',()=>{
  const $=domHarness();assert.equal($('grPanel1').hidden,true);$('grRun').click();assert.equal($('grPanel5').hidden,false);assert.match($('grFitNote').textContent,/78/);assert.match($('grMetrics').innerHTML,/0.500000/);
  assert.match($('grCells').innerHTML,/78 个有效位置/);
  assert.match($('grCells').innerHTML,/PAD 跳过/);
  $('grHeldCells').click();
  assert.match($('grCells').innerHTML,/13 个有效位置/);
  $('grAlpha').value='';$('grAlpha').listeners.input();for(let i=1;i<=5;i++)assert.equal($('grPanel'+i).hidden,true);
  $('grRun').click();assert.match($('grError').textContent,/留空/);assert.equal($('grPanel5').hidden,true);
  $('grReset').click();$('grStep').click();assert.equal($('grPanel1').hidden,false);assert.equal($('grPanel2').hidden,true);$('grStep').click();assert.match($('grFitNote').textContent,/0\/24/);assert.equal(($('grChart').innerHTML.match(/<circle /g)||[]).length,2);$('grStep').click();assert.match($('grFitNote').textContent,/1\/24/);
  // Regression: tied decode probabilities break ties strictly by token lexicographic order (0/0/EOS before 1/1/0).
  const m0=g.createModel(.5,g.catalog('variable',false)),tied=g.decode(m0,'S',5,true);
  assert.deepEqual(tied.trace[2].kept.map(x=>x.tokens.join('/')),['0/0/EOS','0/1/EOS','1/0/EOS','1/1/0','1/1/EOS']);
  assert.equal(g.decode(m0,'S',1,true).results[0].id,'A');
  $('grFitAll').click();assert.match($('grFitNote').textContent,/24\/24/);assert.equal($('grPanel3').hidden,true);
  $('grRun').click();$('grMissingEOS').click();assert.match($('grCodeFeedback').textContent,/EOS/);$('grInvalidCode').click();assert.match($('grCodeFeedback').textContent,/无效ID/);
  $('grEarlyEOS').click();assert.equal($('grAlpha').value,'5');assert.equal($('grBeam').value,'3');assert.match($('grDecodeNote').textContent,/已停止但ID无效 \[EOS\]/);assert.ok(!$('grDecodeNote').textContent.includes('未停止 [EOS]'));
  $('grCollisionFailure').click();assert.match($('grError').textContent,/碰撞/);assert.equal($('grPanel1').hidden,true);$('grReset').click();assert.equal($('grCollision').checked,false);assert.equal($('grPanel1').hidden,true);
});
test('10题答案与公共自动判题：正确、错误、空值、非数值与容差',()=>{
  const forms=[...html.matchAll(/<form class="(numeric|choice)-exercise quiz" id="gr-q(\d+)" data-answer="([^"]+)"[^>]*>([\s\S]*?)<\/form>/g)];assert.equal(forms.length,10);
  const expected={1:4,2:'b',3:13/27,4:11/13,5:121/405,6:78,7:.5,8:1/Math.log2(3),9:'c',10:'b'};
  for(const [,kind,id,answer,body] of forms){
    if(kind==='numeric'){
      near(Number(answer),expected[id]);assert.equal(lesson.checkNumber(String(expected[id]),Number(answer),1e-6,0).correct,true);
      for(const bad of ['', 'NaN','Infinity','0x10','wrong',String(expected[id]+1)])assert.equal(lesson.checkNumber(bad,Number(answer),1e-6,0).correct,false);
      assert.equal(lesson.checkNumber(String(expected[id]+.5e-6),Number(answer),1e-6,0).correct,true);assert.equal(lesson.checkNumber(String(expected[id]+2e-6),Number(answer),1e-6,0).correct,false);
    } else {assert.equal(answer,expected[id]);assert.match(body,new RegExp('value="'+answer+'"'));assert.equal([...body.matchAll(/type="radio"/g)].length,3);}
    assert.match(body,/class="feedback"/);assert.match(body,/<details>/);
  }
});
test('章节骨架、链接、无依赖DOM guard与独立资源内容哈希',()=>{
  assert.match(html,/<body data-chapter="F\.05">/);assert.equal([...html.matchAll(/class="article-section"/g)].length,8);
  assert.match(html,/id="lessonNav"/);assert.match(html,/id="chapterPagination"/);assert.match(html,/id="main-content"/);
  for(const file of ['assets/generative-recommendation.js','assets/generative-recommendation.css']){
    const hash=crypto.createHash('sha256').update(fs.readFileSync(path.join(base,file))).digest('hex').slice(0,12);assert.ok(html.includes(file+'?v='+hash),'missing hash '+file);
  }
  for(const [,href,anchor] of html.matchAll(/href="([^"#?]+\.html)(?:#([^"?]+))?"/g)){
    if(/^https?:\/\//.test(href))continue;
    const target=path.join(base,href);assert.ok(fs.existsSync(target),href);
    // B.13 remedial links target static sections; the index renders module anchors dynamically.
    if(anchor&&href==='recurrent-networks.html')assert.ok(fs.readFileSync(target,'utf8').includes('id="'+anchor+'"'),href+'#'+anchor);
  }
  const source=fs.readFileSync(path.join(base,'assets/generative-recommendation.js'),'utf8');assert.ok(!/localStorage|setInterval|setTimeout|fetch\(/.test(source));
  assert.match(source,/typeof document === 'undefined'/);
});
console.log(`\n${total} generative recommendation checks passed.`);
