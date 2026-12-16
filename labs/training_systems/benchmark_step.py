"""Repeated paired CPU timings without profiler; no assumed winner."""
import argparse
import copy
import json
from pathlib import Path
import statistics
import time
import torch
from profile_step import Decoder,dataset,batch,optimizer,loss,forward_loss,environment


def benchmark(repeats=9):
    if not 3<=repeats<=100:raise ValueError('Use 3..100 paired repeats')
    torch.manual_seed(31);base=Decoder();opt=optimizer(base,'full');x,y=batch(dataset()['train'][:4])
    loss(base,x,y).backward();opt.step();opt.zero_grad(set_to_none=True)
    state=copy.deepcopy(opt.state_dict());records=[]
    for repeat in range(repeats):
        for recompute in ([False,True] if repeat%2==0 else [True,False]):
            model=copy.deepcopy(base);op=optimizer(model,'full');op.load_state_dict(copy.deepcopy(state))
            # Initialization and state copies are outside the timed interval.
            started=time.perf_counter_ns();v=forward_loss(model,x,y,recompute);v.backward();op.step();elapsed=time.perf_counter_ns()-started
            records.append({'repeat':repeat,'checkpoint':recompute,'elapsed_ns':elapsed,'loss':float(v.detach())})
    summaries={}
    for mode in [False,True]:
        values=[r['elapsed_ns'] for r in records if r['checkpoint']==mode]
        summaries['checkpoint' if mode else 'baseline']={'median_ns':statistics.median(values),'min_ns':min(values),'max_ns':max(values),'repeats':len(values)}
    return {'environment':environment(),'workload':'Same E15 initial state after 1 warmup step; B4 T10; forward+backward+AdamW; CPU one thread; alternating paired order','records':records,'summary':summaries,'interpretation':'Local repeated wall-clock observations, not GPU evidence or a universal speed claim. Profiler measurements belong to the separate profile report.'}
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--output',type=Path,default=Path('lab-runs/training-systems/benchmark.json'));p.add_argument('--repeats',type=int,default=9);args=p.parse_args();torch.set_num_threads(1);torch.use_deterministic_algorithms(True);r=benchmark(args.repeats);args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(r,indent=2)+'\n');print(json.dumps(r['summary'],indent=2))
