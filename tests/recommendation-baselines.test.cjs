'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const api=require('../assets/recommendation-baselines.js');
const html=fs.readFileSync(path.join(__dirname,'../recommendation-baselines.html'),'utf8');
const source=fs.readFileSync(path.join(__dirname,'../assets/recommendation-baselines.js'),'utf8');
let count=0;
function test(name,fn){fn();count++;console.log('ok '+count+' - '+name);}
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-12,`${actual} != ${expected}`);
const ids=rows=>rows.map(r=>r.id);
const result=api.run();
const row=id=>result.rows.find(r=>r.id===id);
const clone=x=>JSON.parse(JSON.stringify(x));
test('snapshot cutoff excludes boundary, future, delayed and unavailable records',()=>{
 assert.equal(result.past.audit.length,29);assert.equal(result.past.events.length,25);
 assert.deepEqual(ids(result.past.audit.filter(x=>!x.included).map(x=>x.event)),['e26','e27','e28','e29']);
 assert.deepEqual(ids(result.past.items),['A','B','C','D','E','F','Z']);
 assert.match(result.past.audit[27].reasons.join(''),/尚未到达/);
});
test('independent all-time click totals include repeat clicks',()=>{
 assert.deepEqual(Object.fromEntries(result.rows.map(r=>[r.id,r.allCount])),{A:6,B:5,C:4,D:7,E:2,F:0,Z:1});
 assert.equal(result.rows.reduce((sum,r)=>sum+r.allCount,0),25);
});
test('recent window [7,10) has independently enumerated counts',()=>{
 assert.deepEqual(Object.fromEntries(result.rows.map(r=>[r.id,r.recentCount])),{A:0,B:5,C:1,D:1,E:1,F:0,Z:0});
 assert.deepEqual(row('B').recentEvents,['e07','e08','e09','e10','e11']);
});
test('profile de-duplicates items before averaging raw vectors',()=>{
 assert.equal(result.profile.events.length,3);assert.deepEqual(result.profile.seen,['A','C']);
 assert.deepEqual(result.profile.sum,[2,1,0]);assert.deepEqual(result.profile.vector,[1,.5,0]);
});
test('cosine scores agree with independent scalar calculation',()=>{
 near(row('E').contentScore,1/Math.sqrt(2.5));near(row('B').contentScore,.5/Math.sqrt(1.25));
 near(row('F').contentScore,1);near(row('C').contentScore,1.5/Math.sqrt(2.5));
 assert.equal(row('D').contentScore,0);assert.equal(row('Z').contentScore,null);
 assert.deepEqual(row('E').math.products,[1,0,0]);assert.equal(row('E').math.dot,1);
});
test('same candidate pool and three distinct default rankings',()=>{
 assert.deepEqual(ids(result.rows.filter(r=>r.eligible)),['B','D','E','F','Z']);
 assert.equal(result.candidateCount,5);assert.equal(result.scorableCount,4);
 assert.deepEqual(ids(result.lists.all),['D','B','E']);assert.deepEqual(ids(result.lists.recent),['B','D','E']);assert.deepEqual(ids(result.lists.content),['F','E','B']);
});
test('new item has no behavior but receives content score; future item absent',()=>{
 assert.equal(row('F').allCount,0);assert.equal(row('F').recentCount,0);near(row('F').contentScore,1);assert.equal(result.rows.some(r=>r.id==='X'),false);
});
test('one-day window changes recent scoring only',()=>{
 const r=api.run({window:1});assert.equal(r.lower,9);assert.deepEqual(ids(r.lists.recent),['B','E','D']);
 assert.deepEqual(r.profile,result.profile);assert.deepEqual(r.lists.all.map(x=>[x.id,x.allCount]),result.lists.all.map(x=>[x.id,x.allCount]));assert.deepEqual(r.lists.content.map(x=>[x.id,x.contentScore]),result.lists.content.map(x=>[x.id,x.contentScore]));
 assert.deepEqual(r.rows.map(x=>x.recentCount),[0,2,0,0,1,0,0]);
});
test('full snapshot window makes two popularity scores equal',()=>{
 const r=api.run({window:10});assert.deepEqual(r.rows.map(x=>x.recentCount),r.rows.map(x=>x.allCount));assert.deepEqual(ids(r.lists.recent),ids(r.lists.all));
});
test('new user explicitly falls back to recent counts',()=>{
 const r=api.run({user:'new'});assert.equal(r.fallback,true);assert.equal(r.profile.reason,'没有已知交互历史');assert.deepEqual(r.profile.vector,[0,0,0]);
 assert.deepEqual(ids(r.lists.all),['D','A','B']);assert.deepEqual(ids(r.lists.content),['B','C','D']);assert.deepEqual(r.lists.content,r.lists.recent);assert.equal(r.scorableCount,0);
});
test('nonempty history may still be a zero vector',()=>{
 const r=api.run({user:'u0'});assert.equal(r.fallback,true);assert.deepEqual(r.profile.seen,['Z']);assert.match(r.fallbackReason,/零向量/);assert.equal(r.candidateCount,6);
});
test('explicit preferences override profile but preserve seen filter',()=>{
 const r=api.run({profileMode:'explicit',preferences:[0,0,1]});assert.deepEqual(r.profile.vector,[0,0,1]);assert.deepEqual(r.profile.seen,['A','C']);assert.deepEqual(ids(r.lists.content),['D','E','B']);
 const fresh=api.run({user:'new',profileMode:'explicit',preferences:[0,0,1]});assert.equal(fresh.fallback,false);assert.deepEqual(ids(fresh.lists.content),['D','E','A']);
});
test('explicit zero vector has a labeled route-level fallback',()=>{
 const r=api.run({profileMode:'explicit',preferences:[0,0,0]});assert.equal(r.fallback,true);assert.deepEqual(ids(r.lists.content),['B','D','E']);
});
test('seen toggle changes shared eligibility rather than scores',()=>{
 const r=api.run({filterSeen:false});assert.equal(r.candidateCount,7);assert.deepEqual(r.rows.map(x=>x.contentScore),result.rows.map(x=>x.contentScore));
 assert.deepEqual(ids(r.lists.all),['D','A','B']);assert.deepEqual(ids(r.lists.content),['F','C','A']);
});
test('undefined item cosine is excluded; orthogonal zero remains valid',()=>{
 const r=api.run({topK:7});assert.deepEqual(ids(r.lists.content),['F','E','B','D']);assert.equal(r.lists.all.length,5);
 assert.equal(api.cosine([0,0,0],[1,0,0]).score,null);assert.equal(api.cosine([1,0,0],[0,1,0]).score,0);
});
test('empty availability and empty data return honest empty lists',()=>{
 for(const r of [api.run({availability:'none'}),api.run({}, {items:[],events:[]})]){
  assert.equal(r.candidateCount,0);for(const list of Object.values(r.lists))assert.deepEqual(list,[]);
 }
 const empty=api.run({}, {items:[],events:[]});assert.equal(empty.fallback,true);assert.equal(empty.profile.norm,0);
});
test('no observed history with available items does not invent dislike',()=>{
 const r=api.run({}, {items:api.ITEMS,events:[]});assert.deepEqual(ids(r.lists.all),['A','B','C']);assert.deepEqual(ids(r.lists.content),['A','B','C']);assert.equal(r.fallback,true);assert.ok(r.rows.every(x=>x.allCount===0&&x.contentScore===null));
});
test('ties are deterministic even when input records and catalogue are reversed',()=>{
 const r=api.run({}, {items:[...api.ITEMS].reverse(),events:[...api.EVENTS].reverse()});
 for(const key of ['all','recent','content'])assert.deepEqual(ids(r.lists[key]),ids(result.lists[key]));
});
test('known-at boundary allows time 9 arriving at 10 but not 11',()=>{
 const items=[{id:'A',title:'A',availableAt:0,vector:[1,0,0]}];
 const events=[{id:'on-time',user:'u1',item:'A',time:9,knownAt:10,type:'click'},{id:'late',user:'u1',item:'A',time:9,knownAt:11,type:'click'}];
 const past=api.observed(items,events);assert.deepEqual(ids(past.events),['on-time']);
});
test('future logs cannot alter current counts profile or ranking',()=>{
 const events=[...api.EVENTS,{id:'future-extra',user:'u1',item:'E',time:40,knownAt:40,type:'click'}];const r=api.run({}, {items:api.ITEMS,events});
 assert.deepEqual(r.rows,result.rows);assert.deepEqual(r.profile,result.profile);assert.deepEqual(r.lists,result.lists);
});
test('cosine invariant under positive scaling in supported range',()=>{
 near(api.cosine([1,.5,0],[1,0,1]).score,api.cosine([2,1,0],[3,0,3]).score);
 near(api.cosine([.000001,0,0],[.000001,0,0]).score,1);
});
test('invalid input never silently coerces empty or nonfinite values',()=>{
 for(const bad of ['', ' ', '1.5', '1e0','0x1',NaN,Infinity,null,{},0,11])assert.throws(()=>api.run({window:bad}));
 for(const bad of ['',0,8,NaN,'2.5'])assert.throws(()=>api.run({topK:bad}));
 for(const preferences of [[1,2],[1,-1,0],[1,6,0],['1',0,0],[Infinity,0,0],[.5,0,0]])assert.throws(()=>api.run({preferences}));
 for(const c of [{user:'other'},{filterSeen:1},{profileMode:'unknown'},{availability:'unknown'}])assert.throws(()=>api.run(c));
});
test('cosine rejects malformed, underflow-scale and nonfinite inputs',()=>{
 for(const value of [[1,2],[1,2,NaN],[1,-1,0],[6,0,0],[1e-300,0,0],['1',0,0]])assert.throws(()=>api.cosine(value,[1,0,0]));
});
test('data rejects duplicate identities, unknown items and impossible times',()=>{
 const base=clone(api.EVENTS[0]);
 for(const events of [[base,base],[null],[{...base,item:'?'}],[{...base,knownAt:0}],[{...base,time:-1}],[{...base,type:'view'}],[{...base,item:'F',time:1,knownAt:1}]])assert.throws(()=>api.observed(api.ITEMS,events));
 assert.throws(()=>api.observed([api.ITEMS[0],api.ITEMS[0]],[]));
});
test('functions do not mutate inputs and published fixtures are frozen',()=>{
 const data={items:clone(api.ITEMS),events:clone(api.EVENTS)},before=JSON.stringify(data);api.run({},data);assert.equal(JSON.stringify(data),before);assert.equal(Object.isFrozen(api.ITEMS[0].vector),true);assert.deepEqual(api.run(),result);
});
test('chapter contains eight exercises, unique IDs, dated sources and available next chapter link',()=>{
 assert.equal((html.match(/<form class="(?:numeric|choice)-exercise quiz"/g)||[]).length,8);
 const allIds=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);assert.equal(new Set(allIds).size,allIds.length);
 assert.match(html,/data-chapter="C\.03"/);assert.match(html,/来源实际阅读日期：2026-10-24/);assert.match(html,/index\.html#module-rec/);
 assert.match(html,/href="collaborative-filtering\.html"/);assert.doesNotMatch(html,/type="module"|<script[^>]+src="https:/);assert.doesNotMatch(source,/innerHTML|localStorage|fetch\(/);
});
function ui(){
 class Element{constructor(){this.value='';this.textContent='';this.hidden=false;this.disabled=false;this.checked=false;this.style={};this.children=[];this.listeners={};}append(...nodes){this.children.push(...nodes);}replaceChildren(...nodes){this.children=[...nodes];}addEventListener(event,fn){this.listeners[event]=fn;}fire(event){this.listeners[event]?.();}}
 const nodes=Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Element()]));
 const document={getElementById:id=>nodes[id]||null,createElement:()=>new Element()};vm.runInNewContext(source,{document});return nodes;
}
test('UI advances one stage at a time then disables next; reset hides prior results',()=>{
 const n=ui();assert.match(n.rbStage.textContent,/0\/4/);for(let i=1;i<=4;i++){n.rbNext.fire('click');assert.match(n.rbStage.textContent,new RegExp(i+'/4'));}
 assert.equal(n.rbScoresPanel.hidden,false);assert.equal(n.rbNext.disabled,true);assert.equal(n.rbItem.value,'F');assert.match(n.rbMath.textContent,/余弦 1/);
 n.rbReset.fire('click');assert.equal(n.rbScoresPanel.hidden,true);assert.equal(n.rbItem.disabled,true);assert.equal(n.rbWindow.value,'3');
});
test('all editable inputs invalidate displayed results',()=>{
 const n=ui();for(const [id,event] of [['rbUser','change'],['rbMode','change'],['rbAvailability','change'],['rbSeen','change'],['rbWindow','input'],['rbTopK','input'],['rbScience','input'],['rbStory','input'],['rbOutdoor','input']]){
  n.rbCompare.fire('click');assert.equal(n.rbScoresPanel.hidden,false);n[id].fire(event);assert.equal(n.rbScoresPanel.hidden,true,id);assert.equal(n.rbHistoryPanel.hidden,true,id);assert.equal(n.rbItem.disabled,true);
 }
});
test('invalid UI input clears previous result and corrected input can recover',()=>{
 const n=ui();n.rbCompare.fire('click');n.rbWindow.value='';n.rbWindow.fire('input');n.rbCompare.fire('click');assert.equal(n.rbScoresPanel.hidden,true);assert.match(n.rbError.textContent,/整数/);
 n.rbWindow.value='1';n.rbWindow.fire('input');n.rbCompare.fire('click');assert.equal(n.rbScoresPanel.hidden,false);assert.equal(n.rbError.textContent,'');assert.match(n.rbCutoff.textContent,/近期 \[9,10\)/);
});
test('invalid explicit preference does not block return to history mode',()=>{
 const n=ui();n.rbMode.value='explicit';n.rbMode.fire('change');assert.equal(n.rbScience.disabled,false);n.rbScience.value='';n.rbCompare.fire('click');assert.match(n.rbError.textContent,/整数/);
 n.rbMode.value='history';n.rbMode.fire('change');n.rbCompare.fire('click');assert.equal(n.rbError.textContent,'');assert.equal(n.rbScience.disabled,true);assert.equal(n.rbScoresPanel.hidden,false);
});
test('UI renders fallback units and genuine empty results without inventing scores',()=>{
 const n=ui();n.rbUser.value='new';n.rbUser.fire('change');n.rbCompare.fire('click');assert.match(n.rbProfileText.textContent,/没有已知交互历史/);assert.match(n.rbProfileText.textContent,/历史为空，没有可求均值的向量/);assert.match(n.rbProfileText.textContent,/零向量仅作回退占位，不是空集均值/);assert.match(n.rbProfileText.textContent,/回退占位向量 = \[0, 0, 0\]/);assert.doesNotMatch(n.rbProfileText.textContent,/按去重物品数 0 求平均/);assert.match(n.rbBoundary.textContent,/不把点击数标成余弦/);
 n.rbAvailability.value='none';n.rbAvailability.fire('change');n.rbCompare.fire('click');assert.match(n.rbBoundary.textContent,/共同候选 0/);assert.equal(n.rbRankings.children.length,3);assert.ok(n.rbRankings.children.every(card=>card.children.some(x=>x.textContent.includes('没有可推荐项'))));
});
console.log(`\n${count} tests passed.`);
