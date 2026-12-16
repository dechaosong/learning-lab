"""Minimal official FSDP2 on CPU/Gloo support probe; record failure as failure."""
import json,os,sys,tempfile,argparse
from pathlib import Path
from datetime import timedelta
import torch
import torch.distributed as dist
import torch.multiprocessing as mp
from torch.distributed.device_mesh import init_device_mesh
from torch.distributed.fsdp import fully_shard

def worker(rank,path,out):
 torch.set_num_threads(1);os.environ['GLOO_SOCKET_IFNAME']='lo0' if sys.platform=='darwin' else 'lo'
 stage='init_process_group';report={'rank':rank,'torch':torch.__version__,'device':'cpu','backend':'gloo','official_api':'torch.distributed.fsdp.fully_shard','success':False}
 try:
  dist.init_process_group('gloo',init_method='file://'+path,rank=rank,world_size=2,timeout=timedelta(seconds=30))
  stage='construct';torch.manual_seed(3);model=torch.nn.Linear(4,4);fully_shard(model,mesh=init_device_mesh('cpu',(2,)),reshard_after_forward=True)
  stage='forward';loss=model(torch.ones(2,4)).square().mean()
  stage='backward';loss.backward()
  stage='optimizer';torch.optim.SGD(model.parameters(),lr=.01).step();report['success']=True;report['local_parameter_shapes']={n:list(p.to_local().shape) for n,p in model.named_parameters()}
 except Exception as e:report.update(failed_stage=stage,error_type=type(e).__name__,error=str(e))
 finally:
  if dist.is_initialized():dist.destroy_process_group()
  Path(out,f'rank{rank}.json').write_text(json.dumps(report,indent=2)+'\n')
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--out',default='lab-runs/parallel-systems/probe');a=p.parse_args();Path(a.out).mkdir(parents=True,exist_ok=True)
 with tempfile.TemporaryDirectory(prefix='fsdp-probe-') as t:mp.spawn(worker,args=(str(Path(t)/'rdzv'),a.out),nprocs=2,join=True)
 print(Path(a.out,'rank0.json').read_text())
