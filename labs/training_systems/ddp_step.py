"""Real two-process CPU Gloo DDP; compare one update with a global-batch reference."""
import argparse
import copy
from datetime import timedelta
import json
import os
from pathlib import Path
import platform
import sys
import tempfile
import torch
import torch.distributed as dist
import torch.multiprocessing as mp
from torch import nn
from torch.nn import functional as F
from torch.nn.parallel import DistributedDataParallel as DDP
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'transformer'))
from decoder_lab import Decoder,Config,dataset,batch,environment

SEED=31
CFG=Config(width=16,heads=2,layers=1,ff=32)

def setup_model():
    torch.manual_seed(SEED)
    return Decoder(CFG)


def objective(model,indices,divide=1.):
    x,y=batch([dataset()['train'][i] for i in indices])
    logits,_=model(x)
    return F.cross_entropy(logits.reshape(-1,CFG.vocab),y.reshape(-1))/divide


def gradients(model):return {n:p.grad.detach().clone() for n,p in model.named_parameters()}

def params(model):return {n:p.detach().clone() for n,p in model.named_parameters()}

def max_error(a,b):return max(float((a[n]-b[n]).abs().max()) for n in a)


def reference(mode='global'):
    model=setup_model();opt=torch.optim.SGD(model.parameters(),lr=.05)
    if mode=='global':value=objective(model,[0,1,2,3]);value.backward()
    else:
        for indices in [[0,1],[2,3]]:
            value=objective(model,indices,2. if mode=='accumulate' else 1.);value.backward()
    before=gradients(model);opt.step()
    return {'gradients':before,'parameters':params(model)}


def worker(rank,world,rendezvous,output):
    torch.set_num_threads(1);torch.use_deterministic_algorithms(True)
    # Bind Gloo only to local loopback; no external rendezvous or remote training.
    os.environ['GLOO_SOCKET_IFNAME']='lo0' if sys.platform=='darwin' else 'lo'
    dist.init_process_group('gloo',init_method='file://'+rendezvous,rank=rank,world_size=world,timeout=timedelta(seconds=30))
    try:
        local_indices=[rank*2,rank*2+1]
        local=setup_model();objective(local,local_indices).backward();before=gradients(local)
        model=setup_model();wrapped=DDP(model);opt=torch.optim.SGD(model.parameters(),lr=.05)
        events=[]
        # Observe real backward/collective events; default DDP reducer remains unmodified.
        with torch.profiler.profile(activities=[torch.profiler.ProfilerActivity.CPU]) as prof:
            with torch.profiler.record_function('rank.forward'):
                value=objective(wrapped,local_indices)
            with torch.profiler.record_function('rank.backward_and_collectives'):
                value.backward()
            synced=gradients(model)
            with torch.profiler.record_function('rank.optimizer'):
                opt.step()
        for e in prof.key_averages():
            if any(word in e.key.lower() for word in ['allreduce','all_reduce','gloo','rank.']):events.append({'event':e.key,'calls':e.count,'cpu_total_us':e.cpu_time_total,'self_cpu_us':e.self_cpu_time_total})
        result={'rank':rank,'sample_indices':local_indices,'template_ids':[dataset()['train'][i]['template'] for i in local_indices],'local_target_count':20,'local_loss':float(value.detach()),'local_gradients_before_sync':before,'synchronized_gradients':synced,'parameters':params(model),'collective_events':events}
        torch.save(result,Path(output)/f'rank{rank}.pt')
        prof.export_chrome_trace(str(Path(output)/f'rank{rank}-trace.json'))
    finally:dist.destroy_process_group()


def run(output):
    output.mkdir(parents=True,exist_ok=True)
    torch.set_num_threads(1);torch.use_deterministic_algorithms(True)
    expected=reference();acc=reference('accumulate');broken=reference('missing_divisor')
    with tempfile.TemporaryDirectory(prefix='learning-lab-ddp-') as temp:
        mp.spawn(worker,args=(2,str(Path(temp)/'rendezvous'),str(output.resolve())),nprocs=2,join=True)
    ranks=[torch.load(output/f'rank{i}.pt',weights_only=True) for i in range(2)]
    averaged={n:(ranks[0]['local_gradients_before_sync'][n]+ranks[1]['local_gradients_before_sync'][n])/2 for n in expected['gradients']}
    errors={'rank_gradient_difference':max_error(ranks[0]['synchronized_gradients'],ranks[1]['synchronized_gradients']),'ddp_vs_global_gradient':max(max_error(r['synchronized_gradients'],expected['gradients']) for r in ranks),'ddp_vs_local_average':max(max_error(r['synchronized_gradients'],averaged) for r in ranks),'ddp_vs_global_updated_parameters':max(max_error(r['parameters'],expected['parameters']) for r in ranks),'accumulation_vs_global_gradient':max_error(acc['gradients'],expected['gradients']),'accumulation_vs_global_updated_parameters':max_error(acc['parameters'],expected['parameters'])}
    if max(errors.values())>2e-6:raise AssertionError(errors)
    missing_divisor_error=max_error(broken['gradients'],expected['gradients'])
    if missing_divisor_error<=1e-5:raise AssertionError('Fault control did not expose missing accumulation scaling')
    probe='head.weight'
    report={'environment':environment(),'backend':'gloo','world_size':2,'global_batch':4,'local_batch':2,'global_targets':40,'seed':SEED,'dropout':0,'optimizer':'SGD lr=0.05, no momentum/decay/clipping','reduction':'Each rank mean over equal 20 targets; default DDP averages rank gradients. Reference mean over 40 global targets.','tolerance':2e-6,'errors':errors,'missing_accumulation_divisor_max_gradient_error':missing_divisor_error,'fault_note':'Two equally sized microbatch means summed without dividing by two give 2x global gradient.','ranks':[{k:v for k,v in r.items() if k not in ['local_gradients_before_sync','synchronized_gradients','parameters']}|{'probe_parameter':probe,'local_gradient_first_row':r['local_gradients_before_sync'][probe][0].tolist(),'synchronized_gradient_first_row':r['synchronized_gradients'][probe][0].tolist()} for r in ranks],'scope':'Two real local CPU processes and Gloo collectives. No GPU, network fabric throughput, multi-node speedup or optimizer-state sharding measured.'}
    (output/'report.json').write_text(json.dumps(report,indent=2)+'\n')
    # Full gradients are human-inspectable JSON too, not only a summary or opaque tensor file.
    for r in ranks:
        (output/f"rank{r['rank']}-gradients.json").write_text(json.dumps({'sample_indices':r['sample_indices'],'local':{n:t.tolist() for n,t in r['local_gradients_before_sync'].items()},'synchronized':{n:t.tolist() for n,t in r['synchronized_gradients'].items()}},indent=2)+'\n')
    print(json.dumps({'errors':errors,'missing_divisor_error':missing_divisor_error,'ranks':[r['sample_indices'] for r in ranks]},indent=2))
    return report

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--output',type=Path,default=Path('lab-runs/training-systems/ddp'));args=p.parse_args();run(args.output)
