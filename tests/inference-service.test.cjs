const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const e=require('../assets/inference-service-evidence.js'),s=require('../assets/inference-service-architecture.js'),p=require('../assets/inference-performance.js'),c=require('../assets/architecture-capstone.js'),v=require('../assets/architecture-results.js');
test('the plotted default and the offline replay use the same cached CPU trial',()=>{
  const archived=require('../labs/inference_service/evidence/report.json').trials;
  const trial=archived.find(t=>t.slots===2&&t.repeat===0&&t.incremental_kv);
  assert.deepEqual(e.normal,trial);
  const html=fs.readFileSync('inference-service-architecture.html','utf8');
  const dots=[...html.matchAll(/<circle cx="([\d.]+)" cy="[\d.]+" r="4" fill="#(?:2353b2|23364b)"\/>/g)];
  const tokens=trial.requests.flatMap(r=>r.token_times_ns);
  assert.equal(dots.length,tokens.length);
  // The chart is linear in time. Infer its offset and scale from two points
  // so resizing the drawing does not change the measured contract.
  const x=dots.map(dot=>Number(dot[1]));
  const scale=(x.at(-1)-x[0])/(tokens.at(-1)-tokens[0]);
  assert.ok(scale>0);
  tokens.forEach((time,i)=>assert.ok(Math.abs(x[0]+(time-tokens[0])*scale-x[i])<.02));
});
test('block owners follow admissions and releases including queued requests at cutoff',()=>{
  for(const trace of [e.normal,e.lifecycle,e.cutoff]){
    trace.events.forEach((event,i)=>{
      const {owners}=v.serviceBlocks(trace.events,i);
      const free=owners.filter(owner=>owner===null).length;
      if(event.free_blocks!==undefined)assert.equal(free,event.free_blocks);
      if(event.event==='token')assert.equal(16-free,event.reserved_blocks);
    });
  }
  const waiting=e.cutoff.events.findIndex(ev=>ev.event==='release'&&ev.request==='R2');
  assert.deepEqual(v.serviceBlocks(e.cutoff.events,waiting).released,[]);
  assert.match(v.serviceSummary(e.cutoff,waiting),/一直在排队/);
  const hit=e.lifecycle.events.findIndex(ev=>ev.prefix_hit);
  assert.match(v.serviceSummary(e.lifecycle,hit),/取出保存的 logits 和 KV/);
});
test('trace endings preserve complete accounting, cutoff is not success',()=>{for(const t of [e.normal,e.lifecycle,e.cutoff]){assert.equal(Object.values(t.counts).reduce((a,b)=>a+b),t.offered);assert.equal(s.view(t,1e9).event.event,'shutdown');assert.equal(t.final_free_blocks,16);}assert.deepEqual(e.lifecycle.counts,{completed:5,cancelled:1,rejected:1,unfinished:0});assert.equal(e.cutoff.completed_request_tokens,0);assert.equal(e.cutoff.all_emitted_tokens,2);});
test('independent timestamp arithmetic and undefined TPOT',()=>{assert.deepEqual(p.metrics(0,[4,7,12],13),{ttft:4,tpot:4,e2e:13});assert.equal(p.metrics(0,[4],5).tpot,null);assert.equal(p.metrics(0,[],5).ttft,null);});
test('stored performance points are actual seven-repeat workloads',()=>{for(const row of e.summaries){assert.equal(row.repeats,7);assert.equal(row.duration_ns_all.length,7);const rates=row.duration_ns_all.map(n=>36e9/n).sort((a,b)=>a-b);assert.ok(Math.abs(rates[3]-row.median_completed_tokens_per_s)<1e-8);}assert.equal(p.select(e.summaries,2,true).max_observed_live_kv_bytes,4096);});
test('independent capstone bound: 23 blocks fit, 24 do not',()=>{assert.equal(c.budget(16).total,57728);assert.equal(c.budget(23).total,64896);assert.equal(c.budget(23).within64KiB,true);assert.equal(c.budget(24).total,65920);assert.equal(c.budget(24).within64KiB,false);assert.throws(()=>c.budget(0));});
test('readable result renderers expose quantities, not raw JSON',()=>{const m=require('../assets/multimodal-architecture.js').inspect();const h=v.multi(m);assert.match(h,/596 LLM位置/);assert.match(h,/冻结/);assert.match(h,/20.*979.*712|20979712/);const data=require('../assets/sharded-training-evidence.js');const r=data.rank_reports[0].rows[0];const sh=v.shard({...r,阶段:1,总阶段:6,整步CPU追踪峰值:516});for(const word of ['参数','梯度','优化器','合计','峰值'])assert.match(sh,new RegExp(word));});
test('raw outputs are retained in closed details on eight pages',()=>{for(const slug of ['architecture-evolution','moe-systems','multimodal-architecture','sharded-training','hybrid-parallelism','inference-service-architecture','inference-performance','architecture-capstone']){const html=fs.readFileSync(slug+'.html','utf8');assert.match(html,/<details><summary>查看原始记录<\/summary><pre/);assert.match(html,/architecture-results.js/);assert.doesNotMatch(html,/<details[^>]*open[^>]*><summary>查看原始记录/);}});

test('单请求准入下界和存档延迟截止点', () => {
  for (let blocks = 1; blocks <= 64; blocks++) {
    const b = c.budget(blocks);
    assert.equal(b.admitsLongest && b.within64KiB, blocks >= 4 && blocks <= 23);
  }
  const report = require('../labs/inference_service/evidence/report.json');
  const proposal = require('../labs/inference_service/evidence/proposal.json');
  function durations(runs) {
    return runs.flatMap(run => run.requests.map(request => {
      const release = run.events.find(event => event.event === 'release' && event.request === request.id);
      assert.equal(request.e2e_ns, request.end_ns - request.arrival_ns);
      assert.ok(request.end_ns < release.time_ns);
      return { e2e: request.e2e_ns, release: release.time_ns - request.arrival_ns };
    }));
  }
  assert.equal(durations(report.trials).length, 252);
  const rows = durations(proposal.service_runs);
  assert.equal(rows.length, 42);
  assert.equal(rows.sort((a,b) => a.e2e - b.e2e)[39].e2e, 1375250);
  assert.equal(rows.sort((a,b) => a.release - b.release)[39].release, 1375875);
});

test('六请求固定输出，输入位置数和时钟分别核对', () => {
  let incremental = 0, recomputed = 0;
  for (const q of e.normal.requests) {
    q.outputs.forEach((_, i) => {
      incremental += i ? 1 : q.prompt_ids.length;
      recomputed += q.prompt_ids.length + i;
    });
  }
  assert.deepEqual([incremental,recomputed], [53,238]);
  const q = e.normal.requests[0];
  const release = e.normal.events.find(x => x.request === q.id && x.event === 'release');
  assert.deepEqual([q.arrival_ns,q.token_times_ns.at(-1),q.end_ns,release.time_ns], [209,282167,283625,284209]);
  assert.deepEqual(e.cutoff.events.filter(x => x.event === 'execute_start').map(x => x.request), ['R0','R1']);
});

test('只改变到达时刻，按双槽轮次补位并保留空闲时间', () => {
  const original = JSON.stringify(e.normal);
  const burst = p.arrivals(e.normal, 0);
  assert.deepEqual(burst.requests[0].times, [38375,116124,116124 + 38667 + 36458,263582]);
  assert.equal(burst.requests[1].longest, 77750);
  assert.equal(burst.requests[1].tpot, 66391.4);
  assert.equal(burst.requests[5].queue, 890206);
  assert.equal(burst.requests[5].ttft, 965748);
  const spaced = p.arrivals(e.normal, 150);
  assert.equal(spaced.requests[5].queue, 140332);
  assert.equal(spaced.requests[5].ttft, 215874);
  assert.equal(spaced.duration - burst.duration, 150000 - 149874);
  for (const [gap, passed] of [[0,2],[50,3],[100,4],[150,6]]) {
    const r = p.arrivals(e.normal, gap);
    assert.equal(r.passed, passed);
    assert.equal(r.duration, gap === 150 ? 1325874 : 1325748);
    assert.equal(r.goodput, passed * 1e9 / r.duration);
    assert.deepEqual(r.requests.map(q => q.costs), burst.requests.map(q => q.costs));
    for (const q of r.requests) {
      assert.equal(q.times.length, e.normal.requests.find(t => t.id === q.id).max_new);
      assert.ok(q.arrival <= q.admit && q.admit < q.times[0]);
    }
  }
  assert.equal(JSON.stringify(e.normal), original);
  assert.throws(() => p.arrivals(e.normal,-1), RangeError);
});

test('排队拒绝、取消和截止保留分母，未交付的词不进入间隔', () => {
  for (const gap of [0,50,100,150]) {
    const r = p.arrivals(e.normal, gap, true);
    assert.deepEqual(r.counts, {completed:3,rejected:gap ? 0 : 1,cancelled:1,unfinished:gap ? 2 : 1});
    assert.equal(r.duration, 800000);
    assert.equal(r.requests[2].times.length, 2);
    assert.equal(r.requests[2].status, 'cancelled');
    assert.equal(r.requests[5].ttft, ({0:null,50:497456,100:247456,150:null})[gap]);
    assert.equal(r.requests[5].longest, null);
    assert.equal(r.requests[5].queue, ({0:null,50:421914,100:171914,150:33083})[gap]);
    for (const q of r.requests) {
      assert.ok(q.times.every(t => t <= r.duration));
      if (q.status !== 'completed') {
        assert.equal(q.toLast, null);
        assert.equal(q.passed, false);
      }
    }
  }
});
