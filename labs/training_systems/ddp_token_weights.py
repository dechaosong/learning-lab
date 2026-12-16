"""Actual two-rank unequal-token counterexample and sampler audit; CPU Gloo only."""
import argparse
from datetime import timedelta
import json
import os
from pathlib import Path
import sys
import tempfile
import torch
import torch.distributed as dist
import torch.multiprocessing as mp
from torch.nn import functional as F
from torch.nn.parallel import DistributedDataParallel as DDP
from torch.utils.data.distributed import DistributedSampler
from ddp_step import setup_model,gradients,params,max_error,CFG,dataset,environment


def row(rank):
    ids=dataset()['train'][rank]['ids'][:(4 if rank==0 else 8)]
    return torch.tensor([ids[:-1]]),torch.tensor([ids[1:]])


def sum_loss(model,rank):
    x,y=row(rank);logits,_=model(x)
    return F.cross_entropy(logits.reshape(-1,CFG.vocab),y.reshape(-1),reduction='sum'),y.numel()


def global_reference():
    m=setup_model();opt=torch.optim.SGD(m.parameters(),lr=.05)
    losses=[sum_loss(m,r)[0] for r in range(2)]
    (sum(losses)/10).backward();g=gradients(m);opt.step()
    return g,params(m)


def worker(rank,rendezvous,output):
    torch.set_num_threads(1);torch.use_deterministic_algorithms(True)
    os.environ['GLOO_SOCKET_IFNAME']='lo0' if sys.platform=='darwin' else 'lo'
    dist.init_process_group('gloo',init_method='file://'+rendezvous,rank=rank,world_size=2,timeout=timedelta(seconds=30))
    try:
        results={}
        for mode in ['local-mean-fault','global-token-weighted']:
            m=setup_model();ddp=DDP(m);opt=torch.optim.SGD(m.parameters(),lr=.05)
            total,n=sum_loss(ddp,rank)
            counts=torch.tensor(float(n));dist.all_reduce(counts,op=dist.ReduceOp.SUM)
            objective=total/n if mode=='local-mean-fault' else total*(dist.get_world_size()/float(counts))
            objective.backward();g=gradients(m);opt.step()
            results[mode]={'local_tokens':n,'global_tokens':int(counts),'gradients':g,'parameters':params(m),'loss_used':float(objective.detach())}
        torch.save(results,Path(output)/f'unequal-rank{rank}.pt')
    finally:dist.destroy_process_group()


def sampler_audit():
    data=list(range(5));out={}
    for drop in [False,True]:
        epochs=[]
        for epoch in [0,1]:
            ranks=[]
            for rank in range(2):
                s=DistributedSampler(data,num_replicas=2,rank=rank,shuffle=True,seed=31,drop_last=drop);s.set_epoch(epoch);ranks.append(list(s))
            flat=sum(ranks,[])
            epochs.append({'epoch':epoch,'rank_ids':ranks,'observed_count':len(flat),'unique_count':len(set(flat)),'duplicates':sorted({i for i in flat if flat.count(i)>1}),'omitted':sorted(set(data)-set(flat))})
        out['drop_last_true' if drop else 'drop_last_false']=epochs
    return out


def run(output):
    output.mkdir(parents=True,exist_ok=True);torch.set_num_threads(1);torch.use_deterministic_algorithms(True)
    expected_g,expected_p=global_reference()
    with tempfile.TemporaryDirectory(prefix='learning-lab-ddp-tokens-') as temp:
        mp.spawn(worker,args=(str(Path(temp)/'rendezvous'),str(output.resolve())),nprocs=2,join=True)
    ranks=[torch.load(output/f'unequal-rank{r}.pt',weights_only=True) for r in range(2)]
    report={'environment':environment(),'local_tokens':[3,7],'global_tokens':10,'world_size':2,'correct_rule':'local summed loss * world_size / global_effective_tokens before default DDP rank averaging','modes':{},'sampler':sampler_audit(),'scope':'Real CPU Gloo processes; toy variable lengths, all labels valid; no GPU or multi-node timing.'}
    for mode in ['local-mean-fault','global-token-weighted']:
        g=max(max_error(r[mode]['gradients'],expected_g) for r in ranks);p=max(max_error(r[mode]['parameters'],expected_p) for r in ranks)
        report['modes'][mode]={'gradient_max_abs_vs_global':g,'updated_parameter_max_abs_vs_global':p,'rank_sync_difference':max_error(ranks[0][mode]['gradients'],ranks[1][mode]['gradients']),'rank_losses':[r[mode]['loss_used'] for r in ranks]}
    if report['modes']['global-token-weighted']['gradient_max_abs_vs_global']>2e-6:raise AssertionError(report)
    if report['modes']['local-mean-fault']['gradient_max_abs_vs_global']<1e-4:raise AssertionError('No failure exposed')
    (output/'report.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report,indent=2));return report

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--output',type=Path,default=Path('lab-runs/training-systems/ddp-tokens'));args=p.parse_args();run(args.output)
