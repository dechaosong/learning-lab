"""Synthetic CPU CNN/MLP and variable-length RNN/LSTM comparisons; no downloads."""
from __future__ import annotations
import argparse
import hashlib
import json
import math
from pathlib import Path
import platform
import statistics
import time
import torch
from torch import nn
from torch.nn.utils.rnn import pack_padded_sequence

SEEDS=(11,22,33)
RATES=(.003,.01)

def setup():
    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)


def data(task):
    gen=torch.Generator().manual_seed(20261030)
    if task=='vision':
        x=torch.randn(160,1,8,8,generator=gen,dtype=torch.float64)*.15
        y=torch.arange(160)%2
        positions=torch.randint(2,6,(160,),generator=gen)
        for i in range(160):
            if y[i]==0:x[i,0,:,positions[i]]+=1
            else:x[i,0,positions[i],:]+=1
        order=torch.randperm(160,generator=gen)
        ids={'train':order[:96],'validation':order[96:128],'test':order[128:]}
        lengths=torch.ones(160,dtype=torch.long)
    elif task=='memory':
        lengths=torch.tensor([4,8,16]).repeat_interleave(60)
        y=torch.randint(0,2,(180,),generator=gen)
        x=torch.zeros(180,16,2,dtype=torch.float64)
        for i,length in enumerate(lengths.tolist()):
            x[i,:length,0]=torch.randint(0,2,(length,),generator=gen).double()*2-1
            x[i,0,0]=2*int(y[i])-1
            x[i,0,1]=1  # A marker makes the intended memory location explicit.
        ids={k:[] for k in ('train','validation','test')}
        for block in range(3):
            order=torch.randperm(60,generator=gen)+60*block
            for key,part in [('train',order[:36]),('validation',order[36:48]),('test',order[48:])]:ids[key].append(part)
        ids={k:torch.cat(v) for k,v in ids.items()}
    else:raise ValueError('unknown task')
    return {k:{'x':x[ix], 'y':y[ix], 'lengths':lengths[ix], 'ids':ix} for k,ix in ids.items()}


def identity(dataset):
    digest=hashlib.sha256()
    for split in ('train','validation','test'):
        for k in ('x','y','lengths','ids'):digest.update(dataset[split][k].numpy().tobytes())
    return digest.hexdigest()


class Vision(nn.Module):
    def __init__(self,kind):
        super().__init__()
        if kind=='cnn':self.net=nn.Sequential(nn.Conv2d(1,4,3,padding=1),nn.ReLU(),nn.Conv2d(4,4,3,padding=1),nn.ReLU(),nn.AdaptiveAvgPool2d(1),nn.Flatten(),nn.Linear(4,2))
        elif kind=='mlp':self.net=nn.Sequential(nn.Flatten(),nn.Linear(64,16),nn.Tanh(),nn.Linear(16,2))
        else:raise ValueError('unknown vision model')
    def forward(self,x,lengths=None):return self.net(x)


class Memory(nn.Module):
    def __init__(self,kind):
        super().__init__()
        if kind not in ('rnn','lstm'):raise ValueError('unknown recurrent model')
        self.cell=(nn.RNN if kind=='rnn' else nn.LSTM)(2,8,batch_first=True)
        self.head=nn.Linear(8,2)
    def forward(self,x,lengths):
        packed=pack_padded_sequence(x,lengths.cpu(),batch_first=True,enforce_sorted=False)
        _,state=self.cell(packed)  # No hx supplied: every independent sample starts from zeros.
        h=state[0] if isinstance(state,tuple) else state
        return self.head(h[-1])


def model(task,kind):return (Vision(kind) if task=='vision' else Memory(kind)).double()

def shift_right(x):
    result=torch.zeros_like(x)
    result[:,:,:,1:]=x[:,:,:,:-1]
    return result


@torch.no_grad()
def evaluate(net,split,task,shift=False):
    net.eval()
    x=shift_right(split['x']) if shift else split['x']
    logits=net(x,split['lengths'])
    predicted=logits.argmax(-1)
    good=predicted==split['y']
    result={'loss':float(nn.functional.cross_entropy(logits,split['y'])), 'accuracy':float(good.double().mean()), 'count':len(good), 'errors_total':int((~good).sum()), 'errors':[]}
    if task=='memory':
        result['by_length']={str(length):{'accuracy':float(good[split['lengths']==length].double().mean()),'count':int((split['lengths']==length).sum())} for length in (4,8,16)}
    for i in torch.nonzero(~good).flatten().tolist()[:8]:
        result['errors'].append({'id':int(split['ids'][i]),'true':int(split['y'][i]),'predicted':int(predicted[i]),'length':int(split['lengths'][i]),'input':x[i].tolist()})
    return result


def first_input_sensitivity(net,split):
    net.eval()
    x=split['x'].detach().clone().requires_grad_(True)
    logits=net(x,split['lengths'])
    gradient=torch.autograd.grad((logits[:,1]-logits[:,0]).sum(),x)[0]
    return {str(length):float(gradient[split['lengths']==length,0,0].abs().mean()) for length in (4,8,16)}


def train_one(task,kind,seed,lr,updates,dataset):
    torch.manual_seed(seed)
    net=model(task,kind)
    optimizer=torch.optim.Adam(net.parameters(),lr=lr,betas=(.9,.99),foreach=False)
    generator=torch.Generator().manual_seed(seed+1000)
    split=dataset['train'];size=len(split['y']);order=torch.randperm(size,generator=generator);cursor=0
    row={'task':task,'kind':kind,'seed':seed,'lr':lr,'updates':updates,'parameters':sum(p.numel() for p in net.parameters()),'shapes':{k:list(v.shape) for k,v in net.state_dict().items()},'trace':[],'status':'ok','reads':0,'valid_sequence_tokens':0,'attempts':0}
    start=time.perf_counter()
    try:
        net.train()
        for step in range(updates):
            if cursor==size:order=torch.randperm(size,generator=generator);cursor=0
            ids=order[cursor:cursor+16];cursor+=len(ids)
            row['attempts']+=1;row['reads']+=len(ids)
            if task=='memory':row['valid_sequence_tokens']+=int(split['lengths'][ids].sum())
            optimizer.zero_grad(set_to_none=True)
            logits=net(split['x'][ids],split['lengths'][ids]);loss=nn.functional.cross_entropy(logits,split['y'][ids])
            if not torch.isfinite(loss):raise FloatingPointError('nonfinite loss')
            loss.backward()
            norm=nn.utils.clip_grad_norm_(net.parameters(),5.,error_if_nonfinite=True)
            optimizer.step()
            if not all(torch.isfinite(p).all() for p in net.parameters()):raise FloatingPointError('nonfinite parameters')
            row['trace'].append({'step':step+1,'loss':float(loss.detach()),'gradient_norm_before_clip':float(norm),'ids':split['ids'][ids].tolist()})
    except (FloatingPointError,RuntimeError) as exc:row.update(status='failed',error=str(exc))
    row['training_seconds']=time.perf_counter()-start
    row['completed_updates']=len(row['trace'])
    if row['status']=='ok':row['validation']=evaluate(net,dataset['validation'],task)
    return net,row


def run(task,output,updates=60):
    if updates<1:raise ValueError('updates must be positive')
    output=Path(output);output.mkdir(parents=True,exist_ok=True)
    dataset=data(task);kinds=('cnn','mlp') if task=='vision' else ('rnn','lstm')
    report={'task':task,'data_sha256':identity(dataset),'environment':{'python':platform.python_version(),'torch':str(torch.__version__),'dtype':'float64','device':'cpu','threads':torch.get_num_threads()},'protocol':{'seeds':SEEDS,'rates':RATES,'updates':updates,'batch':16,'selection':'mean final validation CE across three seeds; lower candidate index breaks ties','scope':'synthetic task and these architectures; parameter counts differ; no broad winner claim','timing':'training wall time excludes initialization and validation; includes failed attempt'},'runs':[],'selected':{},'test':[]}
    for kind in kinds:
        for candidate,lr in enumerate(RATES):
            for seed in SEEDS:
                net,row=train_one(task,kind,seed,lr,updates,dataset);row['candidate']=candidate
                if row['status']=='ok':
                    path=output/f'{kind}-c{candidate}-s{seed}.pt'
                    torch.save({'weights':net.state_dict(),'task':task,'kind':kind,'data_sha256':report['data_sha256']},path)
                    row['weights_file']=str(path)
                report['runs'].append(row)
        eligible=[]
        for candidate in range(len(RATES)):
            rows=[r for r in report['runs'] if r['kind']==kind and r['candidate']==candidate]
            if len(rows)==3 and all(r['status']=='ok' for r in rows):eligible.append((statistics.mean(r['validation']['loss'] for r in rows),candidate))
        report['selected'][kind]=min(eligible)[1] if eligible else None
    # Final test is only evaluated after candidate search has finished.
    for kind,candidate in report['selected'].items():
        if candidate is None:continue
        for row in [r for r in report['runs'] if r['kind']==kind and r['candidate']==candidate]:
            state=torch.load(row['weights_file'],weights_only=True);net=model(task,kind);net.load_state_dict(state['weights'])
            item={'kind':kind,'seed':row['seed'],'original':evaluate(net,dataset['test'],task)}
            if task=='vision':item['shifted_right_one']=evaluate(net,dataset['test'],task,shift=True)
            else:item['mean_abs_first_input_margin_gradient']=first_input_sensitivity(net,dataset['test'])
            report['test'].append(item)
    (output/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
    return report

if __name__=='__main__':
    setup();parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('task',choices=('vision','memory'));parser.add_argument('--output',required=True,type=Path);parser.add_argument('--updates',type=int,default=60);args=parser.parse_args();result=run(args.task,args.output,args.updates);print(json.dumps({'task':args.task,'runs':len(result['runs']),'selected':result['selected'],'report':str(args.output/'report.json')},indent=2))
