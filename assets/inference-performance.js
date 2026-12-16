(function(g){'use strict';
function select(rows,slots,cache){return rows.find(r=>r.slots===Number(slots)&&r.incremental_kv===cache);}
function metrics(arrival,times,end){return {ttft:times.length?times[0]-arrival:null,tpot:times.length>1?(times.at(-1)-times[0])/(times.length-1):null,e2e:end-arrival};}
if(typeof module!=='undefined')module.exports={select,metrics};if(typeof document==='undefined')return;
function render(){const r=select(g.InferenceEvidence.summaries,document.getElementById('perfSlots').value,document.getElementById('perfCache').value==='true');document.getElementById('perfOutput').textContent=`保存的实测摘要；每次6请求、36完成token，重复${r.repeats}次\nslots=${r.slots}；增量KV=${r.incremental_kv}\n完成token/s 中位数=${r.median_completed_tokens_per_s.toFixed(2)}\n各次请求均值再取中位数：\nTTFT=${(r.median_run_mean_ttft_ns/1e6).toFixed(4)} ms\nE2E（至清理开始）=${(r.median_run_mean_e2e_ns/1e6).toFixed(4)} ms\nTPOT=${(r.median_run_mean_tpot_ns/1e6).toFixed(4)} ms\n运行总时长(ns)：${r.duration_ns_all.join(', ')}\n调用后保留的活跃请求KV峰值=${r.max_observed_live_kv_bytes} B（非allocator峰值）`;}
for(const id of ['perfSlots','perfCache'])document.getElementById(id).addEventListener('change',render);document.getElementById('perfReset').addEventListener('click',()=>{document.getElementById('perfSlots').value='2';document.getElementById('perfCache').value='true';render();});render();
})(typeof globalThis!=='undefined'?globalThis:this);
