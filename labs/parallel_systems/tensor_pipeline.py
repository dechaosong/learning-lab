"""Official CPU TP forward/backward/update; independent ideal GPipe event schedule."""
import argparse,json,os,sys,tempfile
from datetime import timedelta
from pathlib import Path
import torch
from torch import nn
import torch.distributed as dist
import torch.multiprocessing as mp
from torch.distributed.device_mesh import init_device_mesh
from torch.distributed.tensor import DTensor
from torch.distributed.tensor.parallel import parallelize_module,ColwiseParallel,RowwiseParallel

def setup():
 torch.manual_seed(51);return nn.Sequential(nn.Linear(4,4),nn.Tanh(),nn.Linear(4,2)).double()
def inputs():return torch.arange(12,dtype=torch.float64).reshape(3,4)/12,torch.tensor([[.1,.2],[-.3,.4],[.2,-.1]],dtype=torch.float64)
def full(p):return p.full_tensor() if isinstance(p,DTensor) else p
def plain(p):
 # Materialize completed CPU collectives as ordinary tensors for weights_only serialization.
 t=full(p);return torch.tensor(t.detach().tolist(),dtype=t.dtype)

def worker(rank,rdzv,out):
 torch.set_num_threads(1);os.environ['GLOO_SOCKET_IFNAME']='lo0' if sys.platform=='darwin' else 'lo'
 dist.init_process_group('gloo',init_method='file://'+rdzv,rank=rank,world_size=2,timeout=timedelta(seconds=30))
 try:
  model=setup();parallelize_module(model,init_device_mesh('cpu',(2,)),{'0':ColwiseParallel(),'2':RowwiseParallel()});x,y=inputs();x.requires_grad_();opt=torch.optim.SGD(model.parameters(),lr=.03)
  with torch.profiler.profile(activities=[torch.profiler.ProfilerActivity.CPU]) as prof:
   output=model(x);loss=(output-y).square().mean();loss.backward();opt.step()
  # Full-gradient gathers below are diagnostics, deliberately outside the profiled TP step.
  gradients={n:plain(p.grad) for n,p in model.named_parameters()}
  result={'output':plain(output),'input_gradient':plain(x.grad),'gradients':gradients,'parameters':{n:plain(p) for n,p in model.named_parameters()},'local_shapes':{n:list(p.to_local().shape) for n,p in model.named_parameters()},'collectives':[{'name':e.key,'calls':e.count} for e in prof.key_averages() if any(s in e.key.lower() for s in ('all_reduce','allreduce','all_gather','allgather'))]}
  torch.save(result,Path(out)/f'rank{rank}.pt');prof.export_chrome_trace(str(Path(out)/f'rank{rank}-trace.json'))
 finally:dist.destroy_process_group()

def schedule(microbatches=4,stages=2):
 if microbatches<1 or stages<1:raise ValueError('positive counts required')
 # GPipe flush: all forwards, then all backwards; unit duration per F/B, zero communication.
 events=[];forward_end=microbatches+stages-1
 for m in range(microbatches):
  for s in range(stages):events.append({'stage':s,'microbatch':m,'kind':'F','start':m+s,'end':m+s+1})
 for order,m in enumerate(reversed(range(microbatches))):
  for s in reversed(range(stages)):
   start=forward_end+order+(stages-1-s);events.append({'stage':s,'microbatch':m,'kind':'B','start':start,'end':start+1})
 slots=2*(microbatches+stages-1);busy=2*microbatches*stages;capacity=stages*slots
 return {'microbatches':microbatches,'stages':stages,'events':events,'makespan_units':slots,'busy_device_units':busy,'idle_device_units':capacity-busy,'ideal_utilization':busy/capacity,'assumptions':'GPipe flush; F/B each1u, equal stages, communication0, no recompute; synthetic schedule not hardware timing'}

def groups():
 # rank = dp*4 + pp*2 + tp, DP2/PP2/TP2=8; EP partitions existing DP axis.
 return {'rank_formula':'rank=4*dp+2*pp+tp','TP':[[0,1],[2,3],[4,5],[6,7]],'PP':[[0,2],[1,3],[4,6],[5,7]],'DP':[[0,4],[1,5],[2,6],[3,7]],'EP_overlay':[[0,4],[1,5],[2,6],[3,7]],'world_size':8,'EP_note':'illustrative MoE-only redistribution across existing DP axis; not an extra independent axis; requires matching token dispatch and expert ownership, not implemented in this TP run'}

def run(out):
 out.mkdir(parents=True,exist_ok=True)
 with tempfile.TemporaryDirectory(prefix='learning-tp-') as t:mp.spawn(worker,args=(str(Path(t)/'rdzv'),str(out)),nprocs=2,join=True)
 torch.set_num_threads(1);model=setup();x,y=inputs();x.requires_grad_();opt=torch.optim.SGD(model.parameters(),lr=.03);output=model(x);(output-y).square().mean().backward();gradients={n:p.grad.detach().clone() for n,p in model.named_parameters()};opt.step()
 report={'protocol':'official-cpu-tp-v1','torch':torch.__version__,'dtype':'float64','seed':51,'device':'cpu','threads_per_rank':1,'same_batch_replicated_on_TP_ranks':True,'model':'Linear4→4,Tanh,Linear4→2; bias both; SGD.03','ranks':[],'schedule':schedule(),'groups':groups(),'gpu_measured':False}
 for rank in range(2):
  r=torch.load(out/f'rank{rank}.pt',weights_only=True);err={'output':float((r['output']-output.detach()).abs().max()),'input_gradient':float((r['input_gradient']-x.grad).abs().max()),'parameter_gradient':max(float((r['gradients'][n]-gradients[n]).abs().max()) for n in gradients),'updated_parameter':max(float((r['parameters'][n]-p.detach()).abs().max()) for n,p in model.named_parameters())};assert max(err.values())<1e-12
  report['ranks'].append({'rank':rank,'errors':err,'local_shapes':r['local_shapes'],'collectives':r['collectives'],'output':r['output'].tolist()})
 (out/'report.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report['ranks'],indent=2))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--out',type=Path,default=Path('lab-runs/parallel-systems/tp'));a=p.parse_args();run(a.out)
