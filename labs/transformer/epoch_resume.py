"""Multi-step checkpoint check across tail batches, epoch shuffle and LR schedule changes.
The original E15 benchmark is retained; this is an explicit epoch-sampler extension.
"""
import argparse
import copy
import json
from pathlib import Path
import subprocess
import sys
import torch
from decoder_lab import Config, Decoder, dataset, batch, optimizer, loss, manifest, environment, maximum_difference

class EpochSampler:
    def __init__(self,size=18,batch_size=8,seed=42):
        self.size=size;self.batch_size=batch_size;self.rng=torch.Generator().manual_seed(seed)
        self.epoch=0;self.cursor=0;self.order=torch.randperm(size,generator=self.rng).tolist()
    def next(self):
        if self.cursor==self.size:
            self.epoch+=1;self.cursor=0;self.order=torch.randperm(self.size,generator=self.rng).tolist()
        ids=self.order[self.cursor:min(self.size,self.cursor+self.batch_size)]
        self.cursor+=len(ids)
        return ids,self.epoch
    def state_dict(self):return {'size':self.size,'batch_size':self.batch_size,'rng':self.rng.get_state(),'epoch':self.epoch,'cursor':self.cursor,'order':self.order[:]}
    def load_state_dict(self,state):
        self.size=state['size'];self.batch_size=state['batch_size'];self.epoch=state['epoch'];self.cursor=state['cursor'];self.order=state['order'][:];self.rng.set_state(state['rng'])
        if sorted(self.order)!=list(range(self.size)) or not 0<=self.cursor<=self.size:raise ValueError('Invalid sampler state')


def new_state():
    torch.manual_seed(23)
    model=Decoder(Config(width=16,heads=2,layers=1,ff=32))
    opt=optimizer(model,'full')
    # Each scheduler step is AFTER a completed optimizer update.
    scheduler=torch.optim.lr_scheduler.StepLR(opt,step_size=3,gamma=.5)
    return model,opt,scheduler,EpochSampler(),0


def step(model,opt,scheduler,sampler,completed):
    ids,epoch=sampler.next();x,y=batch([dataset()['train'][i] for i in ids]);rate=opt.param_groups[0]['lr']
    opt.zero_grad(set_to_none=True);value=loss(model,x,y);value.backward()
    grad={n:p.grad.detach().clone() for n,p in model.named_parameters()}
    torch.nn.utils.clip_grad_norm_(model.parameters(),1.);opt.step();scheduler.step()
    return {'completed_updates':completed+1,'sample_ids':ids,'epoch':epoch,'effective_targets':int(y.numel()),'lr_used':rate,'lr_next':opt.param_groups[0]['lr'],'loss':float(value.detach()),'gradients':grad,'parameters':copy.deepcopy(model.state_dict()),'optimizer':copy.deepcopy(opt.state_dict()),'scheduler':copy.deepcopy(scheduler.state_dict()),'sampler':copy.deepcopy(sampler.state_dict()),'torch_rng':torch.get_rng_state()}


def save(path,model,opt,scheduler,sampler,completed):
    torch.save({'schema':'epoch-resume-v1','manifest':manifest(),'model':model.state_dict(),'optimizer':opt.state_dict(),'scheduler':scheduler.state_dict(),'sampler':sampler.state_dict(),'completed':completed,'torch_rng':torch.get_rng_state()},path)


def restore(path):
    state=torch.load(path,map_location='cpu',weights_only=True)
    if state['schema']!='epoch-resume-v1' or state['manifest']!=manifest():raise ValueError('Checkpoint identity mismatch')
    model,opt,scheduler,sampler,_=new_state()
    model.load_state_dict(state['model']);opt.load_state_dict(state['optimizer']);scheduler.load_state_dict(state['scheduler']);sampler.load_state_dict(state['sampler']);torch.set_rng_state(state['torch_rng'])
    return model,opt,scheduler,sampler,state['completed']


def continue_steps(state,count=5):
    model,opt,scheduler,sampler,completed=state
    return [step(model,opt,scheduler,sampler,completed+i) for i in range(count)]


def check(output):
    output.mkdir(parents=True,exist_ok=True)
    model,opt,scheduler,sampler,completed=new_state()
    for i in range(2):step(model,opt,scheduler,sampler,i)
    # 18 samples, batch8: next is 2-sample tail; following step reshuffles epoch1.
    checkpoint=output/'epoch-checkpoint.pt';save(checkpoint,model,opt,scheduler,sampler,2)
    reference=continue_steps((model,opt,scheduler,sampler,2))
    subprocess.run([sys.executable,str(Path(__file__).resolve()),'--worker',str(checkpoint),'--output',str(output/'restored.pt')],check=True)
    recovered=torch.load(output/'restored.pt',weights_only=True)
    error=maximum_difference(reference,recovered)
    if error>1e-7:raise AssertionError(error)
    if [r['effective_targets'] for r in reference][:2]!=[20,80]:raise AssertionError('Tail boundary not covered')
    if reference[0]['epoch']==reference[1]['epoch']:raise AssertionError('Shuffle boundary not covered')
    if len({r['lr_used'] for r in reference})<2:raise AssertionError('LR transition not covered')
    report={'environment':environment(),'checkpoint_boundary':'after optimizer+scheduler update2; 16/18 examples consumed','continued_steps':5,'max_abs_difference':error,'tolerance':1e-7,'compared':['batch IDs','epoch/order/cursor/sampler RNG','loss','unclipped gradients','parameters','AdamW moments/steps','StepLR state','torch RNG'],'steps':[{k:v for k,v in r.items() if k in ['completed_updates','sample_ids','epoch','effective_targets','lr_used','lr_next','loss']} for r in reference], 'protocol':'Separate epoch-sampler extension; does not overwrite the original random-minibatch 160-step benchmark.'}
    (output/'report.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report,indent=2));return report

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--output',type=Path,default=Path('lab-runs/transformer/epoch-resume'));parser.add_argument('--worker',type=Path);args=parser.parse_args()
    torch.set_num_threads(1);torch.use_deterministic_algorithms(True)
    if args.worker:torch.save(continue_steps(restore(args.worker)),args.output)
    else:check(args.output)
