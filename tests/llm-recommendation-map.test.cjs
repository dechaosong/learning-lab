'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const core=require('../assets/llm-recommendation-core.js');
let tests=0;
function test(name,fn){fn();tests++;console.log('✓ '+name);}
function near(a,b,tolerance=1e-12){assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tolerance,`${a} != ${b}`);}
const clone=x=>JSON.parse(JSON.stringify(x));
// 独立标量参考：不读取导出的目录、softmax、树或排名作为期望答案。
const fixture=[
  {id:'A',title:'星空旅行',x:[.9,.1],b:.7,code:['0','0']},
  {id:'B',title:'科普漫画',x:[.6,.4],b:.8,code:['0','1']},
  {id:'C',title:'深空观察',x:[1,0],b:.8,code:['1','0']},
  {id:'D',title:'山城故事',x:[.1,.9],b:.1,code:['1','1']},
  {id:'E',title:'花园随笔',x:[.05,.95],b:.15,code:['1','2']}
];
const textOrder=(a,b)=>a<b?-1:a>b?1:0;
function reference(c){
  const rows=fixture.filter(r=>c.pool==='all'||c.pool==='withoutC'&&r.id!=='C').map(r=>{
    const semantic=r.x[c.query==='science'?0:1];
    return {...clone(r),semantic,score:(1-c.alpha)*r.b+c.alpha*semantic};
  });
  // 本例分数有界，直接指数归一化提供与生产端减最大值不同的实现。
  const total=rows.reduce((sum,r)=>sum+Math.exp(r.score/c.temperature),0);
  rows.forEach(r=>{r.p=Math.exp(r.score/c.temperature)/total;});
  return rows;
}
function referenceOrder(rows,field){return rows.slice().sort((a,b)=>Math.round(b[field]*1e12)-Math.round(a[field]*1e12)||textOrder(a.id,b.id)).map(r=>r.id);}
const get=(rows,id)=>rows.find(r=>r.id===id);
test('固定数据、默认参数和浏览器/CommonJS 导出一致',()=>{
  assert.deepEqual(core.ITEMS,fixture);
  assert.deepEqual(core.DEFAULTS,{query:'science',alpha:.5,temperature:.35,pool:'all',beamWidth:1});
  const context={};vm.runInNewContext(fs.readFileSync(require.resolve('../assets/llm-recommendation-core.js'),'utf8'),context);
  assert.equal(typeof context.LLMRecCore.analyze,'function');
  assert.equal(context.LLMRecCore.analyze().globalWinner.itemId,'C');
  assert.ok(Object.isFrozen(core.ITEMS)&&Object.isFrozen(core.ITEMS[0].x)&&Object.isFrozen(core.ITEMS[0].code));
});
test('五项手算融合分数及独立 softmax 概率',()=>{
  const r=core.analyze(),scores={A:.8,B:.7,C:.9,D:.1,E:.1};
  const probabilities={A:.298252829823143,B:.224130229207539,C:.396888678568845,D:.0403641312002363,E:.0403641312002363};
  const ref=reference(core.DEFAULTS);
  for(const row of r.rows){near(row.score,scores[row.id]);near(row.p,probabilities[row.id]);near(row.p,get(ref,row.id).p);}
  near(r.rows.reduce((s,x)=>s+x.p,0),1);
  assert.deepEqual(r.rankings,{behavior:['B','C','A','E','D'],semantic:['C','A','B','D','E'],fused:['C','A','B','D','E']});
});
test('前缀节点质量等于所属叶之和，条件概率和为一',()=>{
  const r=core.analyze();
  near(r.treeNodes.find(n=>n.prefix.join('/')==='0').mass,.5223830590306824);
  near(r.treeNodes.find(n=>n.prefix.join('/')==='1').mass,.4776169409693177);
  for(const node of r.treeNodes){
    near(node.mass,r.rows.filter(row=>node.prefix.every((t,i)=>t===row.code[i])).reduce((sum,row)=>sum+row.p,0));
    if(node.children.length){near(node.children.reduce((sum,c)=>sum+c.conditional,0),1);for(const child of node.children)near(child.conditional,child.mass/node.mass);}
    else assert.equal(node.prefix.length,2);
  }
});
test('每个叶路径条件概率乘积等于整项概率',()=>{
  const r=core.analyze();
  for(const row of r.rows){
    const root=r.treeNodes[0],branch=root.children.find(c=>c.token===row.code[0]);
    const node=r.treeNodes.find(n=>n.prefix.length===1&&n.prefix[0]===row.code[0]);
    const leaf=node.children.find(c=>c.token===row.code[1]);
    near(branch.conditional*leaf.conditional,row.p);
    assert.equal(leaf.itemId,row.id);
  }
});
test('默认贪心真实逐位选择，局部最大分支不保证全局最大物品',()=>{
  const r=core.analyze();
  assert.equal(r.globalWinner.itemId,'C');assert.equal(r.greedy.itemId,'A');assert.deepEqual(r.greedy.code,['0','0']);
  assert.deepEqual(r.greedy.steps.map(s=>s.selected.token),['0','0']);
  near(r.greedy.steps[0].selected.conditional,.5223830590306824);
  near(r.greedy.steps[1].selected.conditional,.5709465968834663);
  near(r.greedy.steps.reduce((product,s)=>product*s.selected.conditional,1),r.greedy.prob);
  assert.equal(r.greedy.expandedEdges,4);assert.ok(r.greedy.prob<r.globalWinner.prob);
});
test('beam1 与贪心一致；beam2 保留两条根路径并恢复全局最优',()=>{
  const one=core.analyze(),two=core.analyze({beamWidth:2});
  assert.equal(one.beam.winner.itemId,one.greedy.itemId);assert.equal(one.beam.expandedEdges,4);
  assert.deepEqual(two.beam.steps[0].retained.map(c=>c.prefix),[['0'],['1']]);
  assert.equal(two.beam.steps[1].candidates.length,5);assert.equal(two.beam.expandedEdges,7);
  assert.equal(two.beam.winner.itemId,'C');near(two.beam.winner.prob,two.globalWinner.prob);
  for(const step of two.beam.steps)for(const candidate of step.candidates){
    const parentMass=two.rows.filter(r=>candidate.prefix.slice(0,-1).every((t,i)=>t===r.code[i])).reduce((s,r)=>s+r.p,0);
    const mass=two.rows.filter(r=>candidate.prefix.every((t,i)=>t===r.code[i])).reduce((s,r)=>s+r.p,0);
    near(candidate.conditional,mass/parentMass);near(Math.exp(candidate.logprob),mass);
  }
});
test('600 组查询、融合、温度、候选池与 beam 宽度符合独立标量参考',()=>{
  let checked=0;
  for(const query of ['science','story'])for(const alpha of [0,.2,.5,.8,1])for(const temperature of [.05,.35,1,2])for(const pool of ['all','withoutC','empty'])for(const beamWidth of [1,2,3,4,5]){
    const c={query,alpha,temperature,pool,beamWidth},r=core.analyze(c),ref=reference(c);checked++;
    assert.deepEqual(r.rows.map(x=>x.id),ref.map(x=>x.id));
    for(const row of r.rows){const expected=get(ref,row.id);near(row.semantic,expected.semantic);near(row.score,expected.score);near(row.p,expected.p);assert.ok(row.p>0&&row.p<=1);}
    for(const [mode,field] of [['behavior','b'],['semantic','semantic'],['fused','score']])assert.deepEqual(r.rankings[mode],referenceOrder(ref,field));
    if(!ref.length){assert.equal(r.globalWinner,null);continue;}
    near(r.rows.reduce((s,row)=>s+row.p,0),1);
    const expectedGlobal=referenceOrder(ref,'p')[0];assert.equal(r.globalWinner.itemId,expectedGlobal);
    const branches=['0','1'].map(token=>({token,mass:ref.filter(row=>row.code[0]===token).reduce((s,row)=>s+row.p,0)})).filter(b=>b.mass>0).sort((a,b)=>Math.round(b.mass*1e12)-Math.round(a.mass*1e12)||textOrder(a.token,b.token));
    const expectedGreedy=referenceOrder(ref.filter(row=>row.code[0]===branches[0].token),'p')[0];
    assert.equal(r.greedy.itemId,expectedGreedy);
    assert.equal(r.beam.winner.itemId,beamWidth===1?expectedGreedy:expectedGlobal);
    near(Math.exp(r.beam.winner.logprob),r.beam.winner.prob);
    assert.ok(r.rows.some(row=>row.id===r.greedy.itemId));
  }
  assert.equal(checked,600);
});
test('近并列前缀统一比较联合概率，beam1 不因 log 变换选出另一分支',()=>{
  const temperature=.22746899195525114,r=core.analyze({temperature,beamWidth:1});
  const branches=r.treeNodes[0].children;
  assert.ok(branches[1].mass>branches[0].mass);
  assert.equal(Math.round(branches[0].mass*1e12),Math.round(branches[1].mass*1e12));
  assert.equal(r.greedy.itemId,'A');assert.equal(r.beam.winner.itemId,'A');assert.equal(r.globalWinner.itemId,'C');
  near(Math.exp(r.beam.winner.logprob),r.beam.winner.prob);
  const ref=reference({...core.DEFAULTS,temperature});
  for(const row of r.rows)near(row.p,get(ref,row.id).p);
});
test('990 组细网格及近并列温度下 beam1 始终等于贪心，宽度2等于全局枚举',()=>{
  let checked=0;
  const critical=.22746899195525114;
  for(const query of ['science','story'])for(const alpha of [0,.1,.2,.3,.4,.5,.6,.7,.8,.9,1])for(const temperature of [.05,.075,.1,.15,.2,critical-2e-12,critical,critical+2e-12,.25,.35,.5,.75,1,1.5,2])for(const pool of ['all','withoutC','empty']){
    const r=core.analyze({query,alpha,temperature,pool}),wide=core.analyze({query,alpha,temperature,pool,beamWidth:2});checked++;
    assert.equal(r.beam.winner?.itemId??null,r.greedy.itemId);
    assert.equal(wide.beam.winner?.itemId??null,wide.globalWinner?.itemId??null);
  }
  assert.equal(checked,990);
});
test('温度仅改变概率集中程度；alpha 两端恢复固定行为/人工语义排序',()=>{
  for(const query of ['science','story']){
    const cold=core.analyze({query,temperature:.05}),hot=core.analyze({query,temperature:2});
    assert.deepEqual(cold.rankings.fused,hot.rankings.fused);assert.ok(cold.globalWinner.prob>hot.globalWinner.prob);
    assert.deepEqual(core.analyze({query,alpha:0}).rankings.fused,cold.rankings.behavior);
    assert.deepEqual(core.analyze({query,alpha:1}).rankings.fused,cold.rankings.semantic);
  }
});
test('移除 C 后重新归一化，保留项分数及相对赔率不变',()=>{
  const before=core.analyze(),after=core.analyze({pool:'withoutC'});
  assert.ok(!after.rows.some(r=>r.id==='C'));
  for(const row of after.rows){near(row.score,get(before.rows,row.id).score);near(row.p,get(before.rows,row.id).p/(1-get(before.rows,'C').p));}
  near(get(after.rows,'A').p/get(after.rows,'D').p,get(before.rows,'A').p/get(before.rows,'D').p);
  assert.equal(core.checkCode(after.rows,'1/0').reason,'not-in-pool');
});
test('空池和空目录没有假造结果或归零的概率',()=>{
  for(const r of [core.analyze({pool:'empty'}),core.analyze({},[])]){
    assert.deepEqual(r.rows,[]);assert.deepEqual(r.rankings,{behavior:[],semantic:[],fused:[]});assert.equal(r.globalWinner,null);
    assert.deepEqual(r.greedy,{steps:[],itemId:null,code:null,prob:null,logprob:null,expandedEdges:0});
    assert.deepEqual(r.beam,{width:1,steps:[],winner:null,expandedEdges:0});
    assert.deepEqual(r.treeNodes,[{prefix:[],mass:null,itemId:null,children:[]}]);
    assert.equal(core.checkCode(r.rows,'1/0').reason,'empty-pool');
  }
});
test('完整合法编码唯一映射；前缀、缺 Token、多 Token、不存在映射被拒绝',()=>{
  const rows=core.analyze().rows;
  for(const row of fixture){const checked=core.checkCode(rows,row.code.join('/'));assert.equal(checked.valid,true);assert.equal(checked.itemId,row.id);near(checked.prob,get(rows,row.id).p);}
  assert.equal(core.checkCode(rows,' 1 / 0 ').itemId,'C');
  for(const raw of ['', ' ', '1','1/','/0','1/0/1','01/0','-1/0','1.0/0','x/0',null,10,['1','0']]){const r=core.checkCode(rows,raw);assert.equal(r.valid,false);assert.equal(r.reason,'format');assert.equal(r.itemId,null);assert.equal(r.prob,null);}
  for(const raw of ['0/2','2/0','999/999']){const r=core.checkCode(rows,raw);assert.equal(r.reason,'unmapped');assert.equal(r.itemId,null);assert.equal(r.prob,null);}
});
test('编码检查可选完整目录，明确区分自定义物品未入池与未映射',()=>{
  const extra={id:'Z',title:'自定义教学项',x:[.5,.5],b:.5,code:['9','9']},catalog=fixture.concat(extra),rows=core.analyze().rows;
  assert.equal(core.checkCode(rows,'9/9').reason,'unmapped');
  assert.equal(core.checkCode(rows,'9/9',catalog).reason,'not-in-pool');
  assert.equal(core.checkCode(rows,'9/8',catalog).reason,'unmapped');
  const present=core.analyze({},catalog).rows;
  assert.equal(core.checkCode(present,'9/9',catalog).itemId,'Z');
});
test('相同分数按 ID 升序解并列，输入目录置换不改变结果',()=>{
  const items=clone(fixture).map(r=>({...r,b:.5,x:[.5,.5]}));
  for(const catalog of [items,items.slice().reverse(),[items[2],items[4],items[0],items[3],items[1]]]){
    const r=core.analyze({beamWidth:2},catalog);
    assert.deepEqual(r.rankings.fused,['A','B','C','D','E']);
    assert.equal(r.globalWinner.itemId,'A');assert.equal(r.greedy.itemId,'C');assert.equal(r.beam.winner.itemId,'A');
  }
});
test('重复 ID、重复编码及非法向量/行为分数/编码拒绝，筛池不隐藏坏目录',()=>{
  const bad=[];
  const duplicateId=clone(fixture);duplicateId[4].id='C';bad.push(duplicateId);
  const duplicateCode=clone(fixture);duplicateCode[4].code=['1','0'];bad.push(duplicateCode);
  for(const x of [null,[],[1],[1,0,0],[,0],[NaN,0],[Infinity,0],[-.1,0],[1.1,0],['1',0]]){const c=clone(fixture);c[0].x=x;bad.push(c);}
  for(const b of [-.1,1.1,NaN,Infinity,'0.5',null]){const c=clone(fixture);c[0].b=b;bad.push(c);}
  for(const code of [null,[],['1'],['1','0','0'],[,'0'],[1,0],['01','0'],['x','0'],['-1','0']]){const c=clone(fixture);c[0].code=code;bad.push(c);}
  for(const c of bad){assert.throws(()=>core.validateCatalog(c));assert.throws(()=>core.analyze({pool:'empty'},c));}
  assert.throws(()=>core.analyze({},{}));assert.throws(()=>core.checkCode([{...clone(fixture[0]),p:NaN}],'0/0'));
});
test('非法配置明确拒绝，合法十进制字符串可供控件使用',()=>{
  for(const c of [null,[],42,{query:'unknown'},{pool:'unknown'},{unknown:1}])assert.throws(()=>core.config(c));
  for(const alpha of [-.01,1.01,NaN,Infinity,null,true,'',' ','0x1','1x','1e999'])assert.throws(()=>core.analyze({alpha}));
  for(const temperature of [0,.049,2.01,NaN,-Infinity,null,false,''])assert.throws(()=>core.analyze({temperature}));
  for(const beamWidth of [0,6,1.5,NaN,Infinity,null,true,''])assert.throws(()=>core.analyze({beamWidth}));
  assert.deepEqual(core.config({alpha:' .5 ',temperature:'3.5e-1',beamWidth:'2'}),{...core.DEFAULTS,beamWidth:2});
});
test('分析与拒绝不突变输入；结果向量、编码和配置与输入独立',()=>{
  const items=clone(fixture),configuration={...core.DEFAULTS},before=clone(items),configBefore=clone(configuration);
  const result=core.analyze(configuration,items);
  assert.deepEqual(items,before);assert.deepEqual(configuration,configBefore);
  result.rows[0].x[0]=0;result.rows[0].code[0]='9';result.config.alpha=1;
  assert.deepEqual(items,before);assert.deepEqual(configuration,configBefore);
  const bad=clone(fixture);bad[4].code=['1','0'];const badBefore=clone(bad);
  assert.throws(()=>core.analyze({},bad));assert.deepEqual(bad,badBefore);
  const prior=clone(core.ITEMS);core.analyze({query:'story',alpha:1,beamWidth:5});assert.deepEqual(core.ITEMS,prior);
});
const pageHtml=fs.readFileSync(require.resolve('../llm-recommendation-map.html'),'utf8');
const pageScript=fs.readFileSync(require.resolve('../assets/llm-recommendation-map.js'),'utf8');
const map=require('../assets/llm-recommendation-map.js');
const scenarioAnswers={baseline:['no','no'],feature:['yes','no'],representation:['yes','no'],rerank:['yes','no'],dialogue:['yes','no'],scratch:['no','yes'],adapted:['yes','yes']};
test('七张方法卡按独立架构答案分类，空答案和四种组合均正确处理',()=>{
  assert.deepEqual(map.CASES.map(c=>c.id),Object.keys(scenarioAnswers));
  for(const [id,answers] of Object.entries(scenarioAnswers)){
    for(const uses of ['','yes','no'])for(const generates of ['','yes','no']){
      const r=map.classifyScenario(id,uses,generates);
      assert.equal(r.complete,uses!==''&&generates!=='');
      assert.equal(r.correct,uses===answers[0]&&generates===answers[1]);
      assert.deepEqual(r.checks,[uses===answers[0],generates===answers[1]]);
    }
    const c=map.CASES.find(c=>c.id===id);
    assert.equal(c.flow.length,4);assert.equal(c.evidence.length,2);assert.ok(c.scenario.length>30&&c.updates.length>15);
  }
  assert.throws(()=>map.classifyScenario('missing','yes','yes'));
  assert.throws(()=>map.classifyScenario('baseline','maybe','no'));
});
const attribute=(source,name)=>{const match=source.match(new RegExp('(?:^|\\s)'+name+'="([^"]*)"'));return match?match[1]:null;};
const exerciseForms=[...pageHtml.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)].map(m=>({attrs:m[1],body:m[2],id:attribute(m[1],'id'),answer:attribute(m[1],'data-answer')}));
const numericAnswers={
  'lm-fusion-a-ex':.5*.9+.5*.7,
  'lm-fusion-c-ex':.5*1+.5*.8,
  'lm-prefix-ex':.30+.25,
  'lm-conditional-ex':.30/(.30+.25),
  'lm-joint-ex':.55*(6/11),
  'lm-edges-ex':2+2
};
test('F.01 的11道练习元数据与独立数学/概念答案一致，题目和输入ID唯一',()=>{
  assert.match(pageHtml,/data-chapter="F\.01"/);
  assert.equal(exerciseForms.length,11);assert.equal(new Set(exerciseForms.map(f=>f.id)).size,11);near(Number(exerciseForms.find(f=>f.id==='lrf-F01-transfer').answer),2*2);
  const ids=[...pageHtml.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
  for(const [id,answer] of Object.entries(numericAnswers)){
    const f=exerciseForms.find(f=>f.id===id);assert.ok(f);assert.match(attribute(f.attrs,'class'),/numeric-exercise/);near(Number(f.answer),answer);
    assert.ok(Number(attribute(f.attrs,'data-tolerance'))>=0);assert.ok(attribute(f.attrs,'data-explanation'));
    assert.match(f.body,/<details>/);assert.match(f.body,/class="feedback"/);
    const inputId=f.body.match(/<input[^>]*\bid="([^"]+)"/)[1];assert.ok(f.body.includes('for="'+inputId+'"'));
  }
  const choices={'lm-axes-ex':'separate','lm-pool-ex':'pool','lm-valid-ex':'catalog','lm-evaluation-ex':'protocol'};
  for(const [id,expected] of Object.entries(choices)){
    const f=exerciseForms.find(f=>f.id===id);assert.equal(f.answer,expected);assert.match(attribute(f.attrs,'class'),/choice-exercise/);
    const values=[...f.body.matchAll(/<input[^>]*type="radio"[^>]*value="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(values.length,2);assert.equal(new Set(values).size,2);assert.ok(values.includes(expected));assert.ok(values.some(v=>v!==expected));
    assert.ok(attribute(f.attrs,'data-explanation'));assert.match(f.body,/class="feedback"/);
  }
});
test('六道公共数值判题用独立手算答案，拒绝空白、非数值和错误值',()=>{
  const lesson=require('../assets/lesson.js');
  for(const [id,answer] of Object.entries(numericAnswers)){
    const f=exerciseForms.find(f=>f.id===id),tolerance=Number(attribute(f.attrs,'data-tolerance'));
    assert.equal(lesson.checkNumber(String(answer),Number(f.answer),tolerance,0).correct,true);
    for(const raw of ['','  ','NaN','Infinity','wrong',String(answer+1)])assert.equal(lesson.checkNumber(raw,Number(f.answer),tolerance,0).correct,false);
  }
});
// 仅模拟本章实际调用的 DOM 接口；布局和浏览器可访问性由主 Agent 实查。
function mountMap(){
  class Element {
    constructor(tag='div'){
      this.tagName=tag;this.children=[];this.attributes={};this.listeners={};this.style={};this.hidden=false;this.disabled=false;this.value='';this._text='';
      const classes=new Set();this.classList={toggle:(name,on)=>{if(on)classes.add(name);else classes.delete(name);},contains:name=>classes.has(name)};
    }
    get textContent(){return this._text+this.children.map(c=>c.textContent).join('');}
    set textContent(value){this._text=String(value);this.children=[];}
    append(...nodes){this.children.push(...nodes);}
    replaceChildren(...nodes){this._text='';this.children=nodes;}
    setAttribute(name,value){this.attributes[name]=String(value);}
    addEventListener(event,listener){this.listeners[event]=listener;}
    fire(event){if(event==='click'&&this.disabled)return;this.listeners[event]?.({target:this,preventDefault(){}});}
  }
  const nodes={};
  for(const [,tag,attrs] of pageHtml.matchAll(/<([a-z][\w-]*)\b([^>]*\bid="[^"]+"[^>]*)>/g)){
    const element=new Element(tag);element.hidden=/(?:^|\s)hidden(?:\s|$)/.test(attrs);element.value=attribute(attrs,'value')||'';nodes[attribute(attrs,'id')]=element;
  }
  for(const [,attrs,body] of pageHtml.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/g)){
    const id=attribute(attrs,'id'),options=[...body.matchAll(/<option\b([^>]*)>/g)];
    const chosen=options.find(m=>/(?:^|\s)selected(?:\s|$)/.test(m[1]))||options[0];
    if(nodes[id]&&chosen)nodes[id].value=attribute(chosen[1],'value');
  }
  const document={getElementById:id=>nodes[id]||null,createElement:tag=>new Element(tag),createElementNS:(_,tag)=>new Element(tag)};
  const context={document,LLMRecCore:core};context.globalThis=context;vm.runInNewContext(pageScript,context);
  return {nodes,$:id=>nodes[id]};
}
const assertAllPanelsHidden=$=>{for(let i=1;i<=5;i++)assert.equal($('lmPanel'+i).hidden,true);};
test('方法卡DOM：空答不揭示，错答保留逐轴证据，修改清除旧判断并可重置',()=>{
  const {$}=mountMap();assert.equal($('lmCase').value,'baseline');assert.equal($('lmCaseFlow').hidden,true);
  $('lmCaseCheck').fire('click');assert.match($('lmCaseFeedback').textContent,/先完成/);assert.equal($('lmCaseFlow').hidden,true);
  $('lmUsesModel').value='yes';$('lmGeneratesId').value='yes';$('lmCaseCheck').fire('click');
  assert.equal($('lmCaseFeedback').classList.contains('incorrect'),true);assert.equal($('lmCaseFlow').hidden,false);assert.match($('lmCaseFeedback').textContent,/✕/);
  $('lmUsesModel').value='no';$('lmUsesModel').fire('change');assert.equal($('lmCaseFeedback').textContent,'');assert.equal($('lmCaseFlow').hidden,true);
  $('lmGeneratesId').value='no';$('lmCaseCheck').fire('click');assert.equal($('lmCaseFeedback').classList.contains('correct'),true);
  $('lmCase').value='scratch';$('lmCase').fire('change');assert.equal($('lmUsesModel').value,'');assert.equal($('lmGeneratesId').value,'');
  $('lmCaseReveal').fire('click');assert.match($('lmCaseFlow').textContent,/从零训练/);assert.match($('lmCaseFlow').textContent,/使用预训练语言模型：否/);assert.match($('lmCaseFlow').textContent,/编码序列检索：是/);
  $('lmCaseReset').fire('click');assert.equal($('lmCase').value,'baseline');assert.equal($('lmCaseFlow').hidden,true);
});
test('计算DOM：按步仅展示当前阶段，五步与完整运行显示一致且到终点停止',()=>{
  const a=mountMap().$,b=mountMap().$;assertAllPanelsHidden(a);assert.match(a('lmStage').textContent,/0\/5/);
  for(let stage=1;stage<=5;stage++){
    a('lmNext').fire('click');assert.equal(a('lmError').textContent,'');assert.match(a('lmStage').textContent,new RegExp('^'+stage+'/5'));
    for(let panel=1;panel<=5;panel++)assert.equal(a('lmPanel'+panel).hidden,panel>stage);
  }
  assert.equal(a('lmNext').disabled,true);a('lmNext').fire('click');assert.match(a('lmStage').textContent,/^5\/5/);
  b('lmRun').fire('click');for(const id of ['lmInputNote','lmInputs','lmScores','lmRanking','lmRootTable','lmGreedySteps','lmGreedyResult','lmBeamSteps','lmCompare','lmCost'])assert.equal(a(id).textContent,b(id).textContent);
  assert.match(a('lmCompare').textContent,/贪心：A/);assert.match(a('lmCompare').textContent,/完整叶子对照：C/);assert.match(a('lmCost').textContent,/不是实测延迟/);
});
test('计算DOM：五类参数变化立即隐藏全部旧面板，清空旧编码结论并重算当前输入',()=>{
  for(const [id,value,event] of [['lmQuery','story','change'],['lmAlpha','1','input'],['lmTemperature','.05','input'],['lmPool','withoutC','change'],['lmBeam','2','change']]){
    const {$}=mountMap();$('lmRun').fire('click');$('lmCodeCheck').fire('click');assert.ok($('lmCodeFeedback').textContent);
    $(id).value=value;$(id).fire(event);assertAllPanelsHidden($);assert.equal($('lmCodeFeedback').textContent,'');assert.equal($('lmNext').disabled,false);assert.match($('lmStage').textContent,/旧结果已隐藏/);
    $('lmRun').fire('click');assert.equal($('lmError').textContent,'');assert.equal($('lmPanel5').hidden,false);
    if(id==='lmQuery')assert.match($('lmInputNote').textContent,/q=\[0,1\]/);
    if(id==='lmAlpha')assert.match($('lmInputNote').textContent,/α=1/);
    if(id==='lmTemperature')assert.match($('lmInputNote').textContent,/T=0\.05/);
    if(id==='lmPool')assert.match($('lmInputNote').textContent,/当前 4 个/);
    if(id==='lmBeam')assert.match($('lmCompare').textContent,/beam width=2：C/);
  }
});
test('计算DOM：移除 C 后核验拒绝，空池显示未定义且不输出物品',()=>{
  const {$}=mountMap();$('lmPool').value='withoutC';$('lmPool').fire('change');$('lmRun').fire('click');$('lmCodeCheck').fire('click');
  assert.match($('lmCodeFeedback').textContent,/未进入当前候选池/);assert.equal($('lmCodeFeedback').classList.contains('incorrect'),true);assert.doesNotMatch($('lmCompare').textContent,/：C/);
  $('lmPool').value='empty';$('lmPool').fire('change');$('lmRun').fire('click');
  assert.equal($('lmError').textContent,'');assert.match($('lmTree').textContent,/概率与物品均未定义/);assert.match($('lmGreedyResult').textContent,/没有可解码/);assert.match($('lmCompare').textContent,/无物品输出/);assert.equal($('lmScoreBars').children.length,0);
  $('lmCodeCheck').fire('click');assert.match($('lmCodeFeedback').textContent,/候选池为空/);
});
test('计算DOM：编码冲突使分析拒绝且旧结果隐藏，恢复默认和反例按钮可恢复合法目录',()=>{
  const {$}=mountMap();$('lmRun').fire('click');$('lmCollision').fire('click');assertAllPanelsHidden($);
  $('lmRun').fire('click');assertAllPanelsHidden($);assert.match($('lmError').textContent,/重复物品编码/);assert.equal($('lmNext').disabled,false);
  $('lmReset').fire('click');assertAllPanelsHidden($);assert.equal($('lmError').textContent,'');assert.equal($('lmAlpha').value,'0.5');assert.equal($('lmPool').value,'all');
  $('lmRun').fire('click');assert.equal($('lmError').textContent,'');assert.match($('lmCompare').textContent,/贪心：A/);
  $('lmCollision').fire('click');$('lmFailure').fire('click');assert.equal($('lmPanel5').hidden,false);assert.equal($('lmError').textContent,'');assert.match($('lmCompare').textContent,/完整叶子对照：C/);
});
test('计算DOM：编码核验拒绝未运行、前缀及不存在编码，合法ID只声明目录有效性',()=>{
  const {$}=mountMap();$('lmCodeCheck').fire('click');assert.match($('lmCodeFeedback').textContent,/先完整运行/);
  $('lmRun').fire('click');$('lmInvalidCode').fire('click');assert.equal($('lmCode').value,'0/9');assert.match($('lmCodeFeedback').textContent,/不存在物品映射/);
  $('lmCode').value='1';$('lmCode').fire('input');assert.equal($('lmCodeFeedback').textContent,'');$('lmCodeCheck').fire('click');assert.match($('lmCodeFeedback').textContent,/完整的两个 Token/);
  $('lmCode').value='1/0';$('lmCodeCheck').fire('click');assert.equal($('lmCodeFeedback').classList.contains('correct'),true);assert.match($('lmCodeFeedback').textContent,/C 深空观察/);assert.match($('lmCodeFeedback').textContent,/未证明推荐质量/);
});
test('计算DOM：非法数值使结果保持隐藏，修复设置后可以重新完整运行',()=>{
  for(const [id,value,event] of [['lmAlpha','','input'],['lmTemperature','0','input'],['lmBeam','1.5','change']]){
    const {$}=mountMap();$('lmRun').fire('click');$(id).value=value;$(id).fire(event);$('lmRun').fire('click');
    assertAllPanelsHidden($);assert.ok($('lmError').textContent);assert.equal($('lmNext').disabled,false);
    $('lmReset').fire('click');$('lmRun').fire('click');assert.equal($('lmError').textContent,'');assert.equal($('lmPanel5').hidden,false);
  }
});
console.log(`\n${tests} llm recommendation core and UI checks passed.`);
