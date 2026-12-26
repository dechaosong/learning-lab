(function(g){'use strict';
function select(rows,slots,cache){return rows.find(r=>r.slots===Number(slots)&&r.incremental_kv===cache);}
function metrics(arrival,times,end){return {ttft:times.length?times[0]-arrival:null,tpot:times.length>1?(times.at(-1)-times[0])/(times.length-1):null,e2e:end-arrival};}
// Replay only the per-dispatch cost. All arrival, admission and token clocks below are simulated.
function arrivals(trace, gapUs, stress = false) {
  if (![0, 50, 100, 150].includes(gapUs)) throw new RangeError('Unsupported arrival interval');
  const deadline = stress ? 800000 : Infinity;
  const limit = stress ? 5 : 8;
  const requests = trace.requests.map((request, i) => {
    const starts = trace.events.filter(e => e.event === 'execute_start' && e.request === request.id);
    const costs = request.token_times_ns.map((t, j) => t - starts[j].time_ns);
    return { id: request.id, costs, arrival: i * gapUs * 1000, times: [], status: 'unfinished' };
  });
  let now = 0, next = 0;
  const queue = [], active = [];
  while (next < requests.length || queue.length || active.length) {
    if (!active.length && !queue.length) now = Math.max(now, requests[next].arrival);
    while (next < requests.length && requests[next].arrival <= now) {
      const r = requests[next++];
      if (queue.length === limit) r.status = 'rejected';
      else queue.push(r);
    }
    if (now >= deadline) break;
    while (queue.length && active.length < trace.slots) {
      const r = queue.shift();
      r.admit = now;
      active.push(r);
    }
    for (const r of active.slice()) {
      now += r.costs[r.times.length];
      if (now > deadline) {
        now = deadline;
        break;
      }
      r.times.push(now);
      if (stress && r.id === 'R2' && r.times.length === 2) r.status = 'cancelled';
      else if (r.times.length === r.costs.length) r.status = 'completed';
      if (r.status !== 'unfinished') active.splice(active.indexOf(r), 1);
    }
  }
  const counts = { completed: 0, rejected: 0, cancelled: 0, unfinished: 0 };
  for (const r of requests) {
    counts[r.status]++;
    r.queue = r.status === 'rejected' ? null : (r.admit ?? now) - r.arrival;
    const {ttft, tpot} = metrics(r.arrival, r.times, now);
    r.ttft = ttft;
    r.tpot = tpot;
    const gaps = r.times.slice(1).map((t, i) => t - r.times[i]);
    r.longest = gaps.length ? Math.max(...gaps) : null;
    r.toLast = r.status === 'completed' ? r.times.at(-1) - r.arrival : null;
    r.passed = r.status === 'completed' && r.ttft <= 300000 && r.longest <= 80000 && r.toLast <= 700000;
  }
  const passed = requests.filter(r => r.passed).length;
  return { requests, counts, passed, duration: now, goodput: passed * 1e9 / now };
}

if(typeof module!=='undefined')module.exports={select,metrics,arrivals};if(typeof document==='undefined')return;
const get = id => document.getElementById(id);
const gap = get('arrivalGap'), policy = get('arrivalPolicy'), trace = get('arrivalTrace');
function renderArrivals() {
  const run = us => arrivals(g.InferenceEvidence.normal, us, policy.value === 'stress');
  const results = { burst: run(0), spaced: run(Number(gap.value)) };
  const us = n => n === null ? '—' : (n / 1000).toFixed(3);
  const names = { burst: '同时到达', spaced: `间隔 ${gap.value} μs` };
  const states = { completed: '完成', rejected: '拒绝', cancelled: '取消', unfinished: '截止' };
  get('arrivalTotals').innerHTML = Object.entries(results).map(([key, r]) =>
    `<tr><th>${names[key]}</th><td>${Object.values(r.counts).join(' / ')}</td><td>${us(r.duration)}</td>` +
    `<td>${r.passed} / ${r.requests.length}</td><td>${r.goodput.toFixed(2)}</td></tr>`).join('');
  get('arrivalNote').textContent = `模拟 · ${names[trace.value]}。两组达标数依次为 ${results.burst.passed}、${results.spaced.passed}。`;
  get('arrivalRows').innerHTML = results[trace.value].requests.map(r =>
    `<tr><th>${r.id}</th>` + [r.arrival,r.queue,r.ttft,r.tpot,r.longest,r.toLast].map(n => `<td>${us(n)}</td>`).join('') +
    `<td>${states[r.status]}${r.passed ? ' · 达标' : ' · 未达标'}</td></tr>`).join('');
}
for (const el of [gap,policy,trace]) el.addEventListener('change', renderArrivals);
get('arrivalReset').addEventListener('click', () => {
  gap.value = '150';
  policy.value = 'normal';
  trace.value = 'burst';
  renderArrivals();
});
renderArrivals();

function render(){const r=select(g.InferenceEvidence.summaries,document.getElementById('perfSlots').value,document.getElementById('perfCache').value==='true');const rate = r.duration_ns_all.map(ns => 6e9 / ns).sort((a, b) => a - b)[3];
get('perfRates').textContent = `7 次运行中位数 · 已完成请求的输出 ${r.median_completed_tokens_per_s.toFixed(2)} token/s，完成请求数 ${rate.toFixed(2)} 条/s。每轮均为 6 条、36 个输出，分母包含清理时间。`;
document.getElementById('perfOutput').textContent=`已存档的本地实测摘要（每次 6 请求、36 完成 token，重复${r.repeats}次）\n活跃槽数 slots = ${r.slots}；增量 KV = ${r.incremental_kv}\n已完成请求的输出 token/s 中位数 = ${r.median_completed_tokens_per_s.toFixed(2)}\n各次请求均值再取中位数：\nTTFT = ${(r.median_run_mean_ttft_ns/1e6).toFixed(4)} ms\nE2E（至清理开始）=${(r.median_run_mean_e2e_ns/1e6).toFixed(4)} ms\nTPOT = ${(r.median_run_mean_tpot_ns/1e6).toFixed(4)} ms\n每次运行总时长（ns）：${r.duration_ns_all.join(', ')}\n调用后保留的活跃请求 KV 峰值 = ${r.max_observed_live_kv_bytes} B（不含分配器预留池）`;}
for(const id of ['perfSlots','perfCache'])document.getElementById(id).addEventListener('change',render);document.getElementById('perfReset').addEventListener('click',()=>{document.getElementById('perfSlots').value='2';document.getElementById('perfCache').value='true';render();});render();
})(typeof globalThis!=='undefined'?globalThis:this);
