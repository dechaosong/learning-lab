import argparse,json,statistics,platform,hashlib
from pathlib import Path
import torch
from .service import make_model,serve,workload,CFG
from labs.transformer.decoder_lab import causal_cache_checks

def main():
 p=argparse.ArgumentParser();p.add_argument('--out',type=Path,default=Path('lab-runs/inference-service'));a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
 m=make_model();checks=causal_cache_checks(m);warmups=[]
 for cache in [False,True]:warmups.append(serve(m,slots=2,use_cache=cache))
 trials=[]
 for repeat in range(7):
  for slots in [1,2,4]:
   for cache in ([False,True] if repeat%2==0 else [True,False]):
    r=serve(m,slots=slots,use_cache=cache);r['repeat']=repeat;trials.append(r)
 reference={r['id']:r['outputs'] for r in trials[0]['requests']}
 for t in trials:
  assert t['counts']=={'completed':6,'cancelled':0,'rejected':0,'unfinished':0}
  assert {r['id']:r['outputs'] for r in t['requests']}==reference
 summaries=[]
 for slots in [1,2,4]:
  for cache in [False,True]:
   ts=[t for t in trials if t['slots']==slots and t['incremental_kv']==cache]
   summaries.append({'slots':slots,'incremental_kv':cache,'repeats':len(ts),'duration_ns_all':[t['duration_ns'] for t in ts],'median_completed_tokens_per_s':statistics.median(t['completed_token_throughput_per_s'] for t in ts),'median_run_mean_ttft_ns':statistics.median(statistics.mean(r['ttft_ns'] for r in t['requests']) for t in ts),'median_run_mean_e2e_ns':statistics.median(statistics.mean(r['e2e_ns'] for r in t['requests']) for t in ts),'median_run_mean_tpot_ns':statistics.median(statistics.mean(r['tpot_ns'] for r in t['requests']) for t in ts),'max_observed_live_kv_bytes':max(t['peak_live_kv_logical_bytes'] for t in ts)})
 special=workload();special[1]['prompt']=special[0]['prompt'];special[2]['cancel_after']=2;special.append({'id':'bad','prompt':'not-in-vocab','max_new':4})
 lifecycle=serve(m,special,slots=2,prefix_cache=True);cutoff=serve(m,max_dispatches=2)
 report={'protocol':'tiny-cpu-request-loop-v1','environment':{'python':platform.python_version(),'torch':torch.__version__,'platform':platform.platform(),'device':'cpu','threads':1},'model':'E15 Decoder class read-only; random untrained seed73 width32 FF64 L1 H4 vocab13 context32','parameters':sum(p.numel() for p in m.parameters()),'weights_sha256':hashlib.sha256(b''.join(p.detach().numpy().tobytes() for p in m.parameters())).hexdigest(),'workload':workload(),'arrival':'one6-request burst, all enqueued before execution; slots is max active requests, no tensor batching','decode':'greedy argmax; max_new exact stop, EOS ignored for fixed-length benchmark','warmup_runs':2,'repeat_order':'7 paired repeats; fixed slots1,2,4, alternating cache order per repeat','summaries':summaries,'trials':trials,'lifecycle':lifecycle,'cutoff':cutoff,'causal_cache_checks':checks,'output_parity_all_trials':True,'vllm_run':False,'gpu_measured':False}
 (a.out/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'parameters':report['parameters'],'summaries':summaries,'lifecycle':lifecycle['counts'],'cutoff':cutoff['counts']},indent=2))
if __name__=='__main__':main()
