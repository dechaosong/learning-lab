"""Official torch2.9 FSDP2 CPU/Gloo; profile step and DCP fresh-process reshard restore."""
import argparse,json,os,sys,tempfile
from datetime import timedelta
from pathlib import Path
import torch
from torch import nn
import torch.distributed as dist
import torch.distributed.checkpoint as dcp
import torch.multiprocessing as mp
from torch.distributed.device_mesh import init_device_mesh
from torch.distributed.fsdp import fully_shard
from torch.distributed.tensor import DTensor
from torch.distributed.checkpoint.state_dict import get_state_dict,set_state_dict


def local(t):return t.to_local() if isinstance(t,DTensor) else t

def describe(model,opt):
 tensors=[];items={}
 for n,p in model.named_parameters():
  t=local(p);tensors.append(t);items[n]={'global_shape':list(p.shape),'local_shape':list(t.shape),'sharded':isinstance(p,DTensor),'local_logical_bytes':t.numel()*t.element_size()}
 grads=[local(p.grad) for p in model.parameters() if p.grad is not None]
 state=[local(v) for values in opt.state.values() for v in values.values() if isinstance(v,torch.Tensor)]
 def size(ts):return sum({(t.untyped_storage().data_ptr(),t.untyped_storage().nbytes()):t.untyped_storage().nbytes() for t in ts}.values())
 return {'parameters':items,'parameter_storage_bytes':size(tensors),'gradient_storage_bytes':size(grads),'optimizer_storage_bytes':size(state),'tracked_persistent_storage_bytes':size(tensors+grads+state)}

class Layer(nn.Linear):
 def forward(self,x):
  if getattr(self,'observer',None):self.observer()
  return super().forward(x)

def model():
 torch.manual_seed(123);return nn.Sequential(Layer(4,4),nn.Tanh(),Layer(4,2))

def data():
 x=torch.arange(16,dtype=torch.float32).reshape(4,4)/16;y=torch.tensor([[.2,-.1],[.1,.3],[-.2,.4],[.5,-.3]])
 return x,y

def update(m,o,x,y):
 o.zero_grad(set_to_none=True);loss=(m(x)-y).square().mean();loss.backward();o.step();return loss

def worker(rank,world,rdzv,out,mode,checkpoint):
 torch.set_num_threads(1);os.environ['GLOO_SOCKET_IFNAME']='lo0' if sys.platform=='darwin' else 'lo'
 dist.init_process_group('gloo',init_method='file://'+rdzv,rank=rank,world_size=world,timeout=timedelta(seconds=45))
 try:
  m=model();mesh=init_device_mesh('cpu',(world,));fully_shard(m[0],mesh=mesh,reshard_after_forward=True);fully_shard(m[2],mesh=mesh,reshard_after_forward=True);fully_shard(m,mesh=mesh,reshard_after_forward=True)
  o=torch.optim.AdamW(m.parameters(),lr=.01,weight_decay=.01,foreach=False);x,y=data();x=x.chunk(world)[rank];y=y.chunk(world)[rank]
  if mode=='original':
   update(m,o,x,y);o.zero_grad(set_to_none=True);ms,osd=get_state_dict(m,o);dcp.save({'model':ms,'optimizer':osd,'completed_steps':1},checkpoint_id=checkpoint)
  else:
   ms,osd=get_state_dict(m,o);payload={'model':ms,'optimizer':osd,'completed_steps':0};dcp.load(payload,checkpoint_id=checkpoint);assert payload['completed_steps']==1;set_state_dict(m,o,model_state_dict=payload['model'],optim_state_dict=payload['optimizer'])
  rows=[]
  def observe(name):rows.append({'phase':name,**describe(m,o)})
  observe('ready_before_forward');m[0].observer=lambda:observe('inside_layer0_forward');m[2].observer=lambda:observe('inside_layer2_forward')
  with torch.profiler.profile(activities=[torch.profiler.ProfilerActivity.CPU],record_shapes=True,profile_memory=True,with_stack=True) as prof:
   o.zero_grad(set_to_none=True)
   with torch.profiler.record_function('phase.forward'):loss=(m(x)-y).square().mean()
   observe('after_forward_reshard')
   with torch.profiler.record_function('phase.backward'):loss.backward()
   observe('after_backward_reduce_scatter')
   with torch.profiler.record_function('phase.optimizer'):o.step()
   observe('after_optimizer')
  del m[0].observer,m[2].observer
  prof.export_chrome_trace(str(Path(out)/f'{mode}-w{world}-rank{rank}-trace.json'))
  memory=Path(out)/f'{mode}-w{world}-rank{rank}-memory.json';prof.export_memory_timeline(str(memory),device='cpu');times,sizes=json.loads(memory.read_text())
  events=[{'name':e.key,'calls':e.count,'cpu_total_us':e.cpu_time_total} for e in prof.key_averages() if any(w in e.key.lower() for w in ('all_gather','allgather','reduce_scatter','reducescatter','phase.'))]
  full={n:p.full_tensor().detach().clone() for n,p in m.named_parameters()};grads={n:p.grad.full_tensor().detach().clone() for n,p in m.named_parameters()}
  states={}
  for n,p in m.named_parameters():
   for key,v in o.state[p].items():states[n+'/'+key]=(v.full_tensor() if isinstance(v,DTensor) else v).detach().clone()
  torch.save({'parameters':full,'gradients':grads,'optimizer':states},Path(out)/f'{mode}-w{world}-rank{rank}.pt')
  report={'rank':rank,'world_size':world,'mode':mode,'rows':rows,'collectives':events,'profiler_tracked_cpu_peak_bytes':max(map(sum,sizes)),'memory_timeline_points':len(times),'loss':float(loss.detach())}
  (Path(out)/f'{mode}-w{world}-rank{rank}.json').write_text(json.dumps(report,indent=2)+'\n')
 finally:dist.destroy_process_group()

def run(out):
 out.mkdir(parents=True,exist_ok=True);checkpoint=str(out/'checkpoint')
 for mode,world in [('original',2),('restore',2),('restore',1)]:
  with tempfile.TemporaryDirectory(prefix='learning-fsdp-') as t:mp.spawn(worker,args=(world,str(Path(t)/'rdzv'),str(out),mode,checkpoint),nprocs=world,join=True)
 torch.set_num_threads(1);m=model();o=torch.optim.AdamW(m.parameters(),lr=.01,weight_decay=.01,foreach=False);x,y=data();update(m,o,x,y);update(m,o,x,y)
 reference={'parameters':{n:p.detach() for n,p in m.named_parameters()},'gradients':{n:p.grad for n,p in m.named_parameters()},'optimizer':{n+'/'+key:v for n,p in m.named_parameters() for key,v in o.state[p].items()}}
 def compare(a,b):return {group:max(float((a[group][n]-b[group][n]).abs().max()) for n in a[group]) for group in a}
 baseline=torch.load(out/'original-w2-rank0.pt',weights_only=True)
 errors={'global_batch_reference':compare(baseline,reference)}
 for mode,world,rank in [('original',2,1),('restore',2,0),('restore',2,1),('restore',1,0)]:errors[f'{mode}-w{world}-rank{rank}']=compare(torch.load(out/f'{mode}-w{world}-rank{rank}.pt',weights_only=True),baseline)
 assert max(v for x in errors.values() for v in x.values())<2e-6
 report={'protocol':'official-fsdp2-cpu-v1','torch':torch.__version__,'device':'cpu','threads_per_rank':1,'model':'4→4→2 Tanh, 30 FP32 parameters','optimizer':'AdamW lr.01 decay.01 foreachFalse','batch':'4 samples global; world2 each2, world1 all4; MSE mean over equal output counts','reshard_after_forward':True,'warmup_steps':1,'profiled_steps':1,'checkpoint':'official DCP after completed step1; new processes restore model+AdamW+step, perform step2; no dropout, scheduler or shuffled sampler in this fixed-batch protocol','errors':errors,'tolerance':2e-6,'rank_reports':[json.loads((out/f'{m}-w{w}-rank{r}.json').read_text()) for m,w,r in [('original',2,0),('original',2,1),('restore',2,0),('restore',2,1),('restore',1,0)]],'gpu_measured':False,'peak_scope':'profiler tracked CPU tensor allocations within step; not CUDA allocated/reserved/RSS or network throughput'}
 (out/'report.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'errors':errors,'peaks':[r['profiler_tracked_cpu_peak_bytes'] for r in report['rank_reports']]},indent=2))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--out',type=Path,default=Path('lab-runs/parallel-systems/fsdp'));a=p.parse_args();run(a.out)
