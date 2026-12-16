'use strict';
const assert=require('node:assert/strict');
const t=require('../assets/feedback-exploration.js');
let n=0;const test=(name,f)=>{f();n++;console.log('✓ '+name);};const near=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<=tol,`${a} != ${b}`);
test('position example factors examination and attraction without changing attraction',()=>{const a=t.positionRows(.25),b=t.positionRows(.25,true);near(a[0].ctr,.4);near(a[1].ctr,.15);near(b[0].ctr,.1);near(b[1].ctr,.6);assert.deepEqual(a.map(r=>r.attraction),b.map(r=>r.attraction));});
test('position boundary values are real probabilities',()=>{near(t.positionRows(0)[1].ctr,0);near(t.positionRows(1)[1].ctr,.6);for(const q of [-1,NaN,Infinity,1.1])assert.throws(()=>t.positionRows(q));});
test('epsilon-greedy includes greedy action in uniform exploration and uses A tie rule',()=>{near(t.policy([1,0],.2).probabilities[0],.9,1/4294967296);near(t.policy([1,0],.2).probabilities[1],.1,1/4294967296);assert.equal(t.policy([0,1],.2).greedy,1);assert.deepEqual(t.policy([.5,.5],1).probabilities,[.5,.5]);assert.equal(t.policy([.5,.5],0).greedy,0);});
test('zero exploration locks B out with published positive A pseudo-count',()=>{const s=t.run({epsilon:0,budget:2000,seed:7}),r=t.summary(s);assert.deepEqual(r.exposures,[2000,0]);assert.ok(r.means[0]>0);assert.equal(r.means[1],0);assert.equal(t.ips(s.logs).supported,false);assert.equal(t.ips(s.logs).value,null);});
test('pseudo-counts never enter actual exposures, click rate or IPS denominator',()=>{const s=t.makeState();assert.deepEqual(t.summary(s).exposures,[0,0]);assert.equal(t.summary(s).rate,null);assert.equal(t.ips(s.logs).value,null);t.step(s);const r=t.summary(s);assert.equal(r.n,1);assert.equal(r.exposures.reduce((a,b)=>a+b),1);assert.equal(s.counts.reduce((a,b)=>a+b),3);assert.equal(r.totalClicks,s.logs[0].reward);});
test('single step matches independent probability, inverse CDF and observation update',()=>{const s=t.makeState({epsilon:.2,seed:123,budget:1}),r=t.step(s),action=r.choiceUniform<.9?0:1,reward=Number(r.rewardUniform<[.35,.6][action]);assert.equal(r.action,action);assert.equal(r.reward,reward);near(r.propensity,[.9,.1][action]);const counts=[1,1],clicks=[1,0];counts[action]++;clicks[action]+=reward;assert.deepEqual(s.counts,counts);assert.deepEqual(s.clicks,clicks);assert.deepEqual(r.after,clicks.map((c,i)=>c/counts[i]));assert.equal(t.step(s),null);});
test('batch execution equals repeated steps and does not share state across runs',()=>{const c={epsilon:.35,seed:42,budget:180},a=t.makeState(c);for(let i=0;i<180;i++)t.step(a);assert.deepEqual(a,t.run(c));const fresh=t.makeState(c);assert.deepEqual(fresh.counts,[1,1]);assert.equal(fresh.logs.length,0);});
test('logged propensity always equals the decision distribution before observing reward',()=>{const s=t.run({epsilon:.2,budget:500,seed:7});for(const r of s.logs){const greedy=r.before[0]>=r.before[1]?0:1;assert.equal(r.greedy,greedy);near(r.probabilities[greedy],.9);near(r.probabilities[1-greedy],.1);near(r.propensity,r.probabilities[r.action]);}});
test('uniform streams are deterministic in [0,1) including uint32 seed edges',()=>{for(const seed of [0,7,4294967295])for(let i=0;i<100;i++){const u=t.uniform(seed,i,0);assert.ok(u>=0&&u<1);assert.equal(u,t.uniform(seed,i,0));}assert.notEqual(t.uniform(7,0,0),t.uniform(7,0,1));});
const example=p=>[{action:1,reward:1,probabilities:[1-p,p]},...Array.from({length:3},()=>({action:0,reward:0,probabilities:[1-p,p]}))];
test('IPS hand example uses all four rows and permits estimates above one',()=>{near(t.ips(example(.25)).value,1);near(t.ips(example(.1)).value,2.5);assert.equal(t.ips(example(.25)).matched,1);});
test('IPS conditional expectation recovers B reward with varied full-support logging policies',()=>{const ps=[.1,.3,.8],rewards=[0,1];for(const p of ps){let expectation=0;for(const action of [0,1])for(const reward of rewards){const pa=action===1?p:1-p,mu=action===1?.6:.35,py=reward?mu:1-mu,estimate=t.ips([{action,reward,probabilities:[1-p,p]}]).value;expectation+=pa*py*estimate;}near(expectation,.6);}});
test('full support but no B realization produces a noisy zero rather than an unsupported claim',()=>{const r=t.ips([{action:0,reward:1,probabilities:[.9,.1]}]);assert.equal(r.supported,true);assert.equal(r.matched,0);assert.equal(r.value,0);});
test('IPS refuses invalid probabilities, impossible logged actions and malformed rewards',()=>{for(const row of [{action:1,reward:1,probabilities:[1,0]},{action:0,reward:1,probabilities:[.7,.7]},{action:0,reward:NaN,probabilities:[.5,.5]},{action:2,reward:1,probabilities:[.5,.5]}])assert.throws(()=>t.ips([row]));});
test('independent A/B scalar reference gives 6 pp difference and includes zero',()=>{const r=t.difference({n:200,successes:40},{n:200,successes:52}),se=Math.sqrt(.2*.8/200+.26*.74/200);near(r.delta,.06);near(r.se,se);near(r.interval[0],.06-1.96*se);near(r.interval[1],.06+1.96*se);assert.ok(r.interval[0]<0);});
test('small or degenerate samples do not get spuriously exact normal intervals',()=>{assert.equal(t.difference({n:4,successes:1},{n:4,successes:2}).interval,null);assert.equal(t.difference({n:100,successes:0},{n:100,successes:100}).interval,null);assert.throws(()=>t.difference({n:0,successes:0},{n:100,successes:1}));assert.throws(()=>t.difference({n:10,successes:11},{n:100,successes:1}));});
test('repeated user rows leave rate difference fixed while naive SE falls by sqrt(repeats)',()=>{for(const repeat of [1,4,9]){const r=t.experiment(400,2026,repeat);near(r.naiveClick.delta,r.click.delta);near(r.naiveClick.se,r.click.se/Math.sqrt(repeat));assert.equal(r.users.length,400);assert.equal(r.groups[0].n+r.groups[1].n,400);assert.equal(new Set(r.users.map(u=>u.id)).size,400);}});
test('A/B randomization is stable per user and independent counts can be recomputed',()=>{const a=t.experiment(400,2026),b=t.experiment(4000,2026);assert.deepEqual(a.users,b.users.slice(0,400));for(let arm=0;arm<2;arm++){const users=a.users.filter(u=>u.arm===arm);assert.equal(users.length,a.groups[arm].n);assert.equal(users.reduce((s,u)=>s+u.click,0),a.groups[arm].clicks);assert.equal(users.reduce((s,u)=>s+u.returned,0),a.groups[arm].returns);}});
test('bad configs fail before simulation with no partial mutation',()=>{for(const c of [{epsilon:NaN},{epsilon:1.1},{seed:-1},{seed:1.1},{budget:0},{budget:1.5},{budget:2001}])assert.throws(()=>t.makeState(c));const s=t.makeState();s.config.epsilon=NaN;assert.throws(()=>t.step(s));assert.equal(s.logs.length,0);for(const args of [[0,2026,4],[400,NaN,4],[400,2026,0]])assert.throws(()=>t.experiment(...args));});


test('logged distribution matches the 32-bit sampling grid including vanishing epsilon',()=>{for(const epsilon of [0,1e-20,1e-10,.2,1]){const p=t.policy([1,0],epsilon).probabilities;assert.equal(p[0]+p[1],1);assert.equal(p[0]*4294967296,Math.round(p[0]*4294967296));assert.equal(p[1]*4294967296,Math.round(p[1]*4294967296));}const s=t.run({epsilon:1e-20,budget:100});assert.deepEqual(t.summary(s).exposures,[100,0]);assert.equal(t.ips(s.logs).supported,false);});
test('UI disables feCompare when config is dirty and re-enables after apply',()=>{
  const fs=require('node:fs'),vm=require('node:vm');
  const html=fs.readFileSync(require.resolve('../feedback-exploration.html'),'utf8');
  const src=fs.readFileSync(require.resolve('../assets/feedback-exploration.js'),'utf8');
  class E{constructor(){this.value='';this.checked=false;this.disabled=false;this.textContent='';this.dataset={};this.style={};this.children=[];this.listeners={};}append(...xs){this.children.push(...xs);}replaceChildren(...xs){this.children=xs;}addEventListener(k,f){this.listeners[k]=f;}fire(k){if(!this.disabled||k!=='click')this.listeners[k]?.();}}
  const nodes={};for(const [,attrs,id]of html.matchAll(/<[\w-]+\b([^>]*\bid="([^"]+)"[^>]*)>/g)){const e=new E();e.value=(attrs.match(/\bvalue="([^"]*)"/)||[])[1]||'';e.dataset.label=(attrs.match(/data-label="([^"]*)"/)||[])[1]||id;nodes[id]=e;}
  const ctx={document:{getElementById:id=>nodes[id],createElement:()=>new E()}};ctx.globalThis=ctx;
  vm.runInNewContext(src,ctx);
  assert.equal(nodes.feCompare.disabled,false);
  nodes.feEpsilon.value='.5';nodes.feEpsilon.fire('input');
  assert.equal(nodes.feCompare.disabled,true);
  assert.equal(nodes.feNext.disabled,true);
  nodes.feApply.fire('click');
  assert.equal(nodes.feCompare.disabled,false);
  assert.equal(nodes.feNext.disabled,false);
});
console.log(`${n} tests passed`);
