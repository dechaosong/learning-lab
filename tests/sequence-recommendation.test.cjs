'use strict';
const catalogRevision=require('node:crypto').createHash('sha256').update(require('node:fs').readFileSync(require.resolve('../assets/curriculum.js'))).digest('hex').slice(0,12);
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const s=require('../assets/sequence-recommendation.js');
let tests=0;
function test(name,fn){fn();tests++;console.log('✓ '+name);}
function near(a,b,tol=1e-10){assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tol,`${a} != ${b}`);}
function vec(a,b,tol=1e-10){assert.equal(a.length,b.length);a.forEach((x,i)=>Array.isArray(x)?vec(x,b[i],tol):near(x,b[i],tol));}
const config=(over={})=>({...s.DEFAULTS,...over});
// Independent scalar reference: no exported dot, softmax, pooling or attention helpers.
function reference(history,candidate,rho,tau){
  const usable=history.filter(x=>x!==null),n=usable.length;
  const avg=[0,0],recent=[0,0],conditioned=[0,0];
  let recentSum=0,attentionSum=0;
  usable.forEach((v,j)=>{const rw=rho**(n-j-1),aw=Math.exp((v[0]*candidate[0]+v[1]*candidate[1])/tau);recentSum+=rw;attentionSum+=aw;for(let k=0;k<2;k++){avg[k]+=v[k]/n;recent[k]+=v[k]*rw;conditioned[k]+=v[k]*aw;}});
  return {avg,recent:recent.map(v=>recentSum?v/recentSum:0),conditioned:conditioned.map(v=>attentionSum?v/attentionSum:0)};
}
function referenceSelf(history,causal,positions){
  let ordinal=0;const x=history.map(v=>{if(v===null)return [0,0];const rank=ordinal++;return [v[0]+(positions?.2*rank:0),v[1]-(positions?.1*rank:0)];});
  const out=history.map((v,i)=>{if(v===null)return [0,0];const allowed=[];let total=0;for(let j=0;j<history.length;j++){if(history[j]===null||causal&&j>i)continue;const score=(x[i][0]*x[j][0]+x[i][1]*x[j][1])/Math.sqrt(2),w=Math.exp(score);allowed.push([j,w]);total+=w;}const result=[0,0];for(const [j,w] of allowed){result[0]+=w*x[j][0]/total;result[1]+=w*x[j][1]/total;}return result;});
  return out;
}
test('公开默认均值、近期、候选聚合符合独立标量参考',()=>{
  const r=s.compute(config()),ref=reference(r.history,[.8,.2],.5,1);
  vec(r.pooled.mean,[2/3,2/3]);vec(r.pooled.recent,[5/7,6/7]);vec(r.pooled.mean,ref.avg);vec(r.pooled.recent,ref.recent);vec(r.pooled.attention,ref.conditioned);
  vec(r.pooled.attentionWeights,[0,.36098289073731504,.19811161086749704,.4409054983951878]);near(s.dot(r.pooled.recent,[.8,.2]),26/35);
});
test('稳定 softmax、常量平移、全屏蔽与空行',()=>{
  const expected=1/(1+Math.exp(-1));near(s.softmax([1001,1000])[0],expected);vec(s.softmax([1001,1000]),s.softmax([1,0]));
  vec(s.softmax([1e308,-1e308]),[1,0]);vec(s.softmax([10000,3],[false,true]),[0,1]);vec(s.softmax([1,2],[false,false]),[0,0]);assert.deepEqual(s.softmax([]),[]);
});
test('六种顺序的均值和内容候选摘要不变，相同书籍权重随行移动',()=>{
  const base=s.compute(config());const perms=['A B C','A C B','B A C','B C A','C A B','C B A'];
  for(const history of perms){const r=s.compute(config({history,padding:0}));vec(r.pooled.mean,base.pooled.mean);vec(r.pooled.attention,base.pooled.attention);r.ids.forEach((id,i)=>near(r.pooled.attentionWeights[i],base.pooled.attentionWeights[1+base.ids.indexOf(id)]));}
});
test('近期权重随位置移动，rho=1退化均值，较低rho更偏末项',()=>{
  const a=s.compute(config()),b=s.compute(config({history:'C B A'}));vec(b.pooled.recent,[5/7,3/7]);assert.notDeepEqual(a.pooled.recent,b.pooled.recent);
  const c=s.compute(config({decay:1}));vec(c.pooled.recent,c.pooled.mean);
  assert.ok(s.compute(config({decay:.2})).pooled.recentWeights[3]>a.pooled.recentWeights[3]);
});
test('换候选只改变候选条件分支，温度不伪造顺序',()=>{
  const a=s.compute(config()),b=s.compute(config({candidate:'E'}));vec(a.pooled.mean,b.pooled.mean);vec(a.pooled.recent,b.pooled.recent);vec(a.causal.output,b.causal.output);
  near(a.pooled.attentionWeights[1],b.pooled.attentionWeights[2]);assert.notDeepEqual(a.pooled.attention,b.pooled.attention);
  const cold=s.compute(config({temperature:.05})),reversed=s.compute(config({temperature:.05,history:'C B A'}));vec(cold.pooled.attention,reversed.pooled.attention);assert.ok(cold.pooled.attentionWeights[3]>a.pooled.attentionWeights[3]);
});
test('候选条件全目录排名为每个候选独立重算，不复用目标摘要',()=>{
  const a=s.compute(config()),b=s.compute(config({candidate:'E'}));
  assert.deepEqual(a.rankings[2].scores,b.rankings[2].scores);
  for(const item of s.ITEMS){const expected=reference(a.history,item.vector,.5,1).conditioned;near(a.rankings[2].scores.find(x=>x.id===item.id).score,expected[0]*item.vector[0]+expected[1]*item.vector[1]);}
});
test('单层因果和双向输出均符合独立注意力参考',()=>{
  for(const history of [[null,[1,0],[0,1],[1,1]],[[.3,-.6],null,[1,.4]],[null,null]])for(const positions of [false,true])for(const causal of [false,true])vec(s.selfAttention(history,causal,positions).output,referenceSelf(history,causal,positions));
  const r=s.compute(config());vec(r.causal.output[3],[1.0810719529363877,.6228205874759856]);
  assert.deepEqual(r.causal.visible[1],[false,true,false,false]);near(r.causal.weights[2].reduce((a,b)=>a+b,0),1);
});
test('只改未来不改变任何过去因果状态，双向对照确有变化',()=>{
  for(let n=2;n<=6;n++)for(const positions of [false,true]){
    const history=Array.from({length:n},(_,j)=>[j/5,1-j/8]),changed=history.map(v=>v.slice());changed[n-1]=[3,-2];
    const before=s.selfAttention(history,true,positions),after=s.selfAttention(changed,true,positions);
    vec(before.output.slice(0,-1),after.output.slice(0,-1),0);
  }
  const r=s.compute(config());assert.ok(r.diagnostics.length===2&&r.diagnostics.every(d=>d.causalDelta===0&&d.bidirectionalDelta>0));
  assert.deepEqual(s.compute(config({history:'A'})).diagnostics,[]);
});
test('固定末项无位置的单层最终状态对早期置换不变，有位置时可区分',()=>{
  const a=s.compute(config({history:'A B C',positions:false})),b=s.compute(config({history:'B A C',positions:false}));vec(a.causal.output.at(-1),b.causal.output.at(-1));
  const c=s.compute(config({history:'A B C'})),d=s.compute(config({history:'B A C'}));assert.ok(Math.abs(c.causal.output.at(-1)[0]-d.causal.output.at(-1)[0])>1e-3);
});
test('padding Key/Query 均被屏蔽，增加左PAD不移动有效位置定义',()=>{
  const a=s.compute(config({padding:0})),b=s.compute(config({padding:3}));
  vec(a.causal.output,b.causal.output.slice(3));vec(a.causal.input,b.causal.input.slice(3));vec(a.pooled.attention,b.pooled.attention);vec(a.pooled.recent,b.pooled.recent);
  for(let i=0;i<3;i++){vec(b.causal.output[i],[0,0]);assert.ok(b.causal.weights[i].every(x=>x===0));assert.ok(b.causal.weights.every(row=>row[i]===0));}
});
test('空历史、全PAD、重复历史有明确契约而无NaN',()=>{
  for(const padding of [0,3]){const r=s.compute(config({history:'',padding}));assert.equal(r.pooled.count,0);vec(r.pooled.mean,[0,0]);vec(r.pooled.attention,[0,0]);assert.equal(r.last,-1);assert.deepEqual(r.diagnostics,[]);assert.ok(r.rankings.every(x=>x.scores.every(v=>v.score===0)));assert.ok(r.pooled.attentionWeights.every(Number.isFinite));assert.ok(r.causal.output.flat().every(Number.isFinite));}
  vec(s.compute(config({history:'A A B'})).pooled.mean,[2/3,1/3]);
  assert.deepEqual(s.parseConfig(config({history:' A，B, C '})).ids,['A','B','C']);
});
test('非法参数在空输入时也拒绝；维度/类型/数值范围均检查',()=>{
  for(const patch of [{decay:0},{decay:-1},{decay:1.1},{decay:NaN},{temperature:0},{temperature:11},{temperature:Infinity},{padding:-1},{padding:1.2},{padding:4},{positions:1},{candidate:'Z'},{history:'A Z'},{history:'A A A A A A A'},{history:null}])assert.throws(()=>s.compute(config(patch)));
  assert.throws(()=>s.compute(config({history:'',decay:0})));
  for(const bad of [[NaN],[Infinity],['1']])assert.throws(()=>s.softmax(bad));
  assert.throws(()=>s.softmax([1],[1]));assert.throws(()=>s.softmax([1],[]));assert.throws(()=>s.dot([1],[1,2]));assert.throws(()=>s.dot([Infinity,0],[1,0]));assert.throws(()=>s.dot([1e308,0],[1e308,0]));assert.throws(()=>s.selfAttention([[10001,0]]));assert.throws(()=>s.selfAttention([[1,0]],'causal'));assert.throws(()=>s.aggregate([[1,2,3]],[1,0]));
});
test('纯状态会单步、完整运行、配置失效、错误清理与恢复默认',()=>{
  const session=s.createSession();assert.equal(session.stage,0);assert.equal(session.result,null);
  for(let i=1;i<=4;i++){session.next();assert.equal(session.stage,i);}session.next();assert.equal(session.stage,4);
  session.update({candidate:'E'});assert.equal(session.result,null);assert.equal(session.stage,0);session.run();assert.equal(session.stage,4);
  session.update({decay:0});assert.throws(()=>session.run());assert.equal(session.result,null);assert.equal(session.stage,0);
  session.reset();assert.deepEqual(session.config,s.DEFAULTS);assert.equal(session.result,null);assert.equal(session.stage,0);
});
function mount(){
  const html=fs.readFileSync(path.join(__dirname,'../sequence-recommendation.html'),'utf8'),elements=new Map();
  for(const match of html.matchAll(/\bid="([^"]+)"/g))elements.set(match[1],{value:'',checked:false,hidden:false,innerHTML:'',textContent:'',listeners:{},addEventListener(event,fn){this.listeners[event]=fn;},fire(event){if(this.listeners[event])this.listeners[event]({target:this});}});
  const sandbox={document:{getElementById:id=>elements.get(id)||null},console};sandbox.globalThis=sandbox;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../assets/sequence-recommendation.js'),'utf8'),sandbox);
  return {elements,$:id=>elements.get(id)};
}
test('真实DOM绑定：单步仅揭示当前阶段，设置改变清除所有旧输出',()=>{
  const {$}=mount();assert.equal($('sqHistory').value,'A B C');assert.equal($('sqPanel1').hidden,true);
  $('sqNext').fire('click');assert.equal($('sqPanel1').hidden,false);assert.equal($('sqPanel2').hidden,true);
  $('sqNext').fire('click');assert.equal($('sqPanel2').hidden,false);assert.equal($('sqPanel3').hidden,true);
  $('sqRun').fire('click');assert.equal($('sqPanel4').hidden,false);assert.ok($('sqOutput4').innerHTML.includes('逐候选重算'));
  const original=$('sqOutput3').innerHTML;
  assert.match($('sqFlowNote').textContent,/C\)→E/);
  $('sqCandidate').value='E';$('sqCandidate').fire('change');
  for(let i=1;i<=4;i++)assert.equal($('sqPanel'+i).hidden,false);
  assert.notEqual($('sqOutput3').innerHTML,original);
  assert.match($('sqFlowNote').textContent,/C\)→E/);
  assert.match($('sqFlowSvg').innerHTML,/待评候选 E/);
  $('sqHistory').value='C';$('sqHistory').fire('input');
  for(let i=1;i<=4;i++){assert.equal($('sqPanel'+i).hidden,true);assert.equal($('sqOutput'+i).innerHTML,'');}
  $('sqRun').fire('click');
  assert.match($('sqFlowNote').textContent,/下一本未知/);
  assert.match($('sqFlowSvg').innerHTML,/无可比较位置/);
  $('sqRun').fire('click');assert.ok($('sqOutput1').innerHTML.includes('候选 E'));
});
test('真实DOM绑定：反转、清空、非法输入与恢复默认无陈旧结果',()=>{
  const {$}=mount();$('sqRun').fire('click');$('sqReverse').fire('click');assert.equal($('sqHistory').value,'C B A');assert.equal($('sqOutput4').innerHTML,'');
  $('sqEmpty').fire('click');$('sqRun').fire('click');assert.ok($('sqOutput2').innerHTML.includes('没有个人证据'));assert.ok($('sqOutput4').innerHTML.includes('当前无可验证'));
  $('sqDecay').value='';$('sqDecay').fire('input');$('sqRun').fire('click');assert.ok($('sqError').textContent.includes('近期保留率'));assert.equal($('sqPanel4').hidden,true);
  $('sqReset').fire('click');assert.equal($('sqHistory').value,'A B C');assert.equal($('sqDecay').value,'0.5');assert.equal($('sqCandidate').value,'D');assert.equal($('sqPositions').checked,true);assert.equal($('sqError').textContent,'');assert.equal($('sqOutput4').innerHTML,'');
  $('sqNext').fire('click');assert.equal($('sqPanel1').hidden,false);assert.equal($('sqPanel2').hidden,true);
});
test('章身份、8题公共判题契约与独立来源链接存在',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../sequence-recommendation.html'),'utf8');
  assert.ok(html.includes('data-chapter="C.09"'));assert.ok(html.includes('assets/curriculum.js?v='+catalogRevision));assert.ok(html.includes('assets/lesson.js'));
  const forms=[...html.matchAll(/<form class="(numeric-exercise|choice-exercise)" id="([^"]+)" data-answer="([^"]+)"/g)];assert.equal(forms.length,8);assert.equal(new Set(forms.map(m=>m[2])).size,8);
  assert.deepEqual(forms.map(m=>m[3]),['0.6666666667','0.5714285714','0.7428571429','0.7310585786','b','a','c','b']);
  for(const id of ['1706.06978v4','1808.09781v1','1706.03762v7'])assert.ok(html.includes('https://arxiv.org/html/'+id));
});
test('公共数值判题接受四道答案，拒绝空值、非数值和错误答案',()=>{
  const lesson=require('../assets/lesson.js');
  for(const answer of [2/3,4/7,26/35,1/(1+Math.exp(-1))]){assert.equal(lesson.checkNumber(String(answer),answer).correct,true);for(const raw of ['', '  ', 'NaN', 'Infinity', 'abc', String(answer+1)])assert.equal(lesson.checkNumber(raw,answer).correct,false);}
});
test('最大有效历史坐标加位置后依然有限',()=>{
  const r=s.selfAttention([[10000,10000],[10000,10000]],true,true);assert.ok(r.output.flat().every(Number.isFinite));near(r.output[1][0],10000.2,1e-9);
});
test('Player 演示与实时因果右移/未来泄漏 SVG 视图同步',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../sequence-recommendation.html'),'utf8');
  const source=fs.readFileSync(path.join(__dirname,'../assets/sequence-recommendation.js'),'utf8');
  assert.doesNotMatch(source,/setTimeout|setInterval/);
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  const makeClassList=()=>{const st=new Set();return {add:c=>st.add(c),remove:c=>st.delete(c),toggle:(c,f)=>f?st.add(c):st.delete(c),contains:c=>st.has(c)};};
  const elements=new Map();
  const labContainer={addEventListener(){}};
  const toolbarContainer={parentNode:labContainer};
  for(const id of ids)elements.set(id,{id,value:'',checked:false,hidden:false,innerHTML:'',textContent:'',classList:makeClassList(),parentNode:id==='sqNext'?toolbarContainer:labContainer,listeners:{},addEventListener(ev,fn){this.listeners[ev]=fn;},fire(ev){if(this.listeners[ev])this.listeners[ev]({target:this});}});
  const pills=[1,2,3,4].map(n=>({dataset:{sqPill:String(n)},classList:makeClassList()}));
  elements.get('sqStageStrip').querySelectorAll=()=>pills;
  let attached=null;
  const sandbox={document:{getElementById:id=>elements.get(id)||null},Lesson:{attachPlayer(opts){attached=opts;return {play(){},stop(){},sync(){},isPlaying:()=>false};}},console};
  sandbox.globalThis=sandbox;
  vm.runInNewContext(source,sandbox);
  const $=id=>elements.get(id);
  assert.ok(attached,'Lesson.attachPlayer should be attached');
  assert.equal(attached.total,4);
  assert.equal(attached.current(),0);
  assert.equal($('sqFlowBox').hidden,true);
  for(let st=1;st<=4;st++){
    assert.equal(attached.step(),st<4);
    assert.equal(attached.current(),st);
    assert.equal($('sqPanel'+st).hidden,false);
    assert.equal(pills[st-1].classList.contains('active'),true);
  }
  assert.equal($('sqFlowBox').hidden,false);
  assert.ok($('sqFlowSvg').innerHTML.includes('<svg'));
  assert.ok($('sqFlowSvg').innerHTML.includes('t=1')&&$('sqFlowSvg').innerHTML.includes('t=3'));
  assert.doesNotMatch($('sqFlowSvg').innerHTML,/未来泄漏模式/);
  $('sqLeakToggle').checked=true;$('sqLeakToggle').fire('change');
  assert.ok($('sqFlowSvg').innerHTML.includes('未来泄漏模式'));
  assert.ok($('sqFlowSvg').innerHTML.includes('#c93b32'));
  assert.ok($('sqFlowNote').textContent.includes('未来泄漏已激活'));
  attached.reset();
  assert.equal(attached.current(),0);
  assert.equal($('sqFlowBox').hidden,true);
  assert.equal($('sqPanel1').hidden,true);
});
console.log(`\n${tests} sequence recommendation checks passed.`);
