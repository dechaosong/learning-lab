'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const lab=require('../assets/trace-lab-core.js');
const dpo=require('../assets/dpo.js');
const {estimateKV}=require('../assets/kv-cache.js');
function near(a,b,tolerance=1e-10) {
  assert.ok(Math.abs(a-b)<=tolerance,`${a} != ${b}`);
}

test('四词句 · 相对角度给出与逐行旋转相同的打分，整句与缓存按前缀一致',()=>{
  for(const position of [0,1,2,3]) for(const angle of [0,Math.PI/4,Math.PI/2]) for(const alternate of [false,true]) {
    const r=lab.trace({position,angle,alternate});
    const [x,y]=r.x[position];
    let sum=0;
    for(let j=0;j<4;j++) {
      const [u,v]=r.x[j],delta=(j-position)*angle;
      const scaled=((x*u+y*v)*Math.cos(delta)+(y*u-x*v)*Math.sin(delta))/Math.sqrt(2);
      near(r.batch.scores[position][j],scaled);
      if(j>position) assert.equal(r.batch.weights[position][j],0);
      sum+=r.batch.weights[position][j];
    }
    near(sum,1);
    near(r.error,0);
    assert.equal(r.cacheK.length,position+1);
    assert.deepEqual(r.cacheV,r.x.slice(0,position+1));
  }
  const hand=Math.exp(-.5)/(Math.exp(-.5)+Math.exp(Math.SQRT1_2));
  near(lab.trace().output[0],hand);
  near(lab.trace().output[1],1-hand);
});

test('四词句 · 未来泄漏、续写偏移和零角度的失效反例',()=>{
  const normal=lab.trace(), leak=lab.trace({fault:'future'}), restart=lab.trace({fault:'restart'});
  assert.deepEqual(normal.output,lab.trace({alternate:true}).output);
  assert.notDeepEqual(leak.output,lab.trace({fault:'future',alternate:true}).output);
  assert.deepEqual(leak.cached.output,[normal.output]);
  assert.ok(leak.error>.25);
  assert.deepEqual(restart.output,normal.output);
  assert.ok(restart.error>.1);
  near(lab.trace({fault:'restart',angle:0}).error,0);
  near(lab.trace({fault:'future',position:3}).error,0);
  assert.throws(()=>lab.trace({position:-1}),RangeError);
});

test('三种目标 · 调换偏好不改变预训练目标，监督和偏好逐项匹配',()=>{
  const {head,objective}=lab;
  const full=objective(head,'text'),sft=objective(head,'sft'),pair=objective(head,'dpo');
  assert.deepEqual(full,objective(head,'text',1));
  near(full.loss,full.rows.flat().reduce((v,row)=>v-Math.log(row.prob[row.target]),0)/6);
  near(sft.loss,-sft.logp[0]/2);
  assert.deepEqual(sft.rows.flat().map(row=>row.coefficient),[0,.5,.5,0,0,0]);
  assert.deepEqual(pair.rows.flat().map(row=>row.coefficient),[0,.25,.25,0,-.25,-.25]);
  near(pair.loss,Math.LN2);
  for(const winner of [0,1]) {
    const {last}=lab.train({mode:'dpo',winner,steps:8});
    const ref=dpo.objective(last.logp[winner],last.logp[1-winner],lab.reference[winner],lab.reference[1-winner],.5);
    near(last.loss,ref.loss);
    near(last.margin,ref.margin);
    assert.ok(last.margin>0);
  }
});

test('输出头 · 中心差分独立检查三种目标在非初值处的所有梯度和低秩更新',()=>{
  const w=lab.train({mode:'text',steps:3}).weights,eps=1e-5;
  for (const mode of ['text','sft','dpo']) for (const winner of [0,1]) {
    const {grad}=lab.objective(w,mode,winner);
    for(const [k,row] of w.entries()) for(const j of [0,1]){
      const evaluate=delta=>{
        const values=w.map(r=>r.slice()); values[k][j]=row[j]+delta;
        return lab.objective(values,mode,winner).loss;
      };
      near(grad[k][j],(evaluate(eps)-evaluate(-eps))/(2*eps),1e-8);
    }
    const first=lab.train({mode,winner,adapter:true,steps:1});
    assert.deepEqual(first.a,[.5,1]);
    const next=lab.train({mode,winner,adapter:true,steps:2});
    assert.notDeepEqual(next.a,first.a);
    const loss=(a,b)=>lab.objective(lab.head.map((row,k)=>row.map((v,j)=>v+a[j]*b[k])),mode,winner).loss;
    const delta=(u,k,d)=>u.map((v,i)=>v+(k===i?d:0));
    for(const [k,v] of first.b.entries()) {
      const f=d=>loss(first.a,delta(first.b,k,d));
      near(next.b[k],v-.3*(f(eps)-f(-eps))/(2*eps),1e-8);
    }
    for(const [k,v] of first.a.entries()) {
      const f=d=>loss(delta(first.a,k,d),first.b);
      near(next.a[k],v-.3*(f(eps)-f(-eps))/(2*eps),1e-8);
    }
    assert.deepEqual(lab.train({mode,winner,adapter:true,steps:0}).weights,lab.head);
    assert.ok(next.last.loss<first.first.loss);
  }
  assert.throws(()=>lab.train({steps:-1}));
});

test('服务 · 默认手算、队首阻塞、超时分母与拒收',()=>{
  const r=lab.schedule();
  assert.deepEqual(r.jobs.map(j=>[j.start,j.first,j.end]),[[0,19,24],[2,16,41],[24,32,42],[41,45,60]]);
  assert.deepEqual([r.peak,r.capacity,r.ok,r.p95,r.onTime95],[1802,2048,3,50,39]);
  const tight=lab.schedule({memory:24});
  assert.deepEqual(tight.jobs.map(j=>j.start),[0,24,24,42]);
  assert.equal(lab.schedule({memory:24,archive:2048}).jobs[0].status,'rejected');
  assert.equal(lab.schedule({timeout:15}).onTime95,null);
  assert.equal(lab.schedule({timeout:50}).ok,4);
  assert.equal(lab.p95(Array.from({length:20},(_,i)=>20-i)),19);
  assert.equal(lab.bytesPerToken,16384);
  const config={layers:16,batch:1,tokens:1,kvHeads:4,headDim:64,bytesPerElement:2};
  assert.equal(estimateKV(config).bytes,BigInt(lab.bytesPerToken));
  assert.throws(()=>lab.schedule({memory:0}));
});

// Unlike the event-driven implementation, this verifier visits every millisecond.
test('服务 · 800 组页面配置逐毫秒复核并发、显存、最终状态与时限边界',()=>{
  for(let memory=8;memory<=64;memory+=8) for(let parallel=1;parallel<=4;parallel++)
    for(const archive of [0,512,1024,2048,4096]) for(const timeout of [15,25,40,50,80]) {
      const e=lab.schedule({memory,parallel,archive,timeout});
      const waiting=[],answers=[];
      let active=[],high=0;
      for (let t=0;t<=200;t++) {
        active=active.filter(j=>j.end>t);
        for(const [k,r] of e.jobs.entries()) if (r.arrival===t) {
          const size=r.prompt+r.generate;
          if(size>64*memory) answers[k]='rejected';
          else waiting.push({r,k,size});
        }
        let use=active.reduce((s,j)=>s+j.size,0);
        while(waiting.length && active.length<parallel && use+waiting[0].size<=64*memory) {
          const {r,k,size}=waiting.shift();
          assert.equal(r.start,t);
          const end=t+Math.floor((r.prompt+63)/64)+2+5*(r.generate-1);
          assert.equal(r.end,end);
          active.push({end,size});
          use+=size;
          answers[k]=end-r.arrival<=timeout?'ok':'late';
        }
        high=Math.max(high,use);
      }
      assert.deepEqual(e.jobs.map(r=>r.status),answers);
      assert.equal(e.peak,high);
      assert.equal(e.ok+e.late+e.rejected,4);
    }
});

test('题面 · 按独立常数检查换数据练习',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../trace-lab.html'),'utf8');
  const forms=[...html.matchAll(/<form class="quiz (?:numeric|choice)-exercise" id="trace-([^"]+)" data-answer="([^"]+)"/g)];
  assert.deepEqual(Object.fromEntries(forms.map(m=>[m[1],m[2]])),{
    keys:String(4+2),causal:'future',rank:String(6*2+2*4),objective:'keep',
    kv:String(2*8*4*64*2*2048*3/1024**2),requests:'all',release:'weight',report:'hold'
  });
});
