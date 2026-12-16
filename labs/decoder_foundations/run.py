"""Controlled full-Decoder substitutions around read-only E15 components."""
import argparse,copy,json,hashlib,platform
from pathlib import Path
import torch
from torch import nn
from labs.transformer.decoder_lab import Config,Decoder,Attention,dataset,batch,evaluate,causal_cache_checks
CFG=Config(width=12,heads=3,layers=2,ff=24,context=16)
class RMS(nn.Module):
 def __init__(self,d):super().__init__();self.weight=nn.Parameter(torch.ones(d))
 def forward(self,x):return x*torch.rsqrt(x.square().mean(-1,keepdim=True)+1e-5)*self.weight
class SwiGLU(nn.Module):
 def __init__(self,d,h):super().__init__();self.gate=nn.Linear(d,h,bias=False);self.up=nn.Linear(d,h,bias=False);self.down=nn.Linear(h,d,bias=False)
 def forward(self,x):return self.down(nn.functional.silu(self.gate(x))*self.up(x))
class PostBlock(nn.Module):
 def __init__(self,old):super().__init__();self.n1,self.n2,self.attn,self.ff=old.n1,old.n2,old.attn,old.ff
 def forward(self,x,cache=None,causal=True):
  a,cache=self.attn(x,cache,causal);x=self.n1(x+a);return self.n2(x+self.ff(x)),cache

def model(seed,variant):
 torch.manual_seed(seed);m=Decoder(CFG)
 # Controlled baseline removes FFN biases, so two vs three matrices can match exactly.
 for block in m.blocks:block.ff=nn.Sequential(nn.Linear(12,24,bias=False),nn.ReLU(),nn.Linear(24,12,bias=False))
 if variant=='rms_pre':
  for block in m.blocks:block.n1=RMS(12);block.n2=RMS(12)
  m.norm=RMS(12)
 elif variant=='swiglu_pre':
  for block in m.blocks:block.ff=SwiGLU(12,16)
 elif variant=='ln_post':m.blocks=nn.ModuleList([PostBlock(b) for b in m.blocks])
 elif variant!='ln_pre':raise ValueError(variant)
 return m

def run(out,steps=80):
 out.mkdir(parents=True,exist_ok=True);torch.set_num_threads(1);data=dataset();report={'protocol':'decoder-replacements-v1','environment':{'python':platform.python_version(),'torch':torch.__version__,'cpu_threads':1},'config':vars(CFG),'steps':steps,'seeds':[2,7,19],'batch':8,'optimizer':'AdamW lr.003, decay0, clip1, no warmup; all variants identical','data':'E15 mod8 18 train /6 validation; same sampled index sequence per seed','initialization':'Common matching parameter tensors have identical initial values; SwiGLU introduces differently shaped matrices. No weight conversion equivalence claimed.','variants':[]}
 for seed in report['seeds']:
  common=model(seed,'ln_pre').state_dict()
  for variant in ['ln_pre','rms_pre','swiglu_pre','ln_post']:
   m=model(seed,variant);matching={n:torch.equal(p,common[n]) for n,p in m.state_dict().items() if n in common and p.shape==common[n].shape};assert all(matching.values())
   before={n:p.detach().clone() for n,p in m.named_parameters()};opt=torch.optim.AdamW(m.parameters(),lr=.003,weight_decay=0);rng=torch.Generator().manual_seed(seed+1000);curve=[];coverage=set();nonzero=set()
   initial=evaluate(m,data['validation'])
   for step in range(steps):
    indices=torch.randperm(18,generator=rng)[:8].tolist();x,y=batch([data['train'][i] for i in indices]);opt.zero_grad(set_to_none=True);logits,_=m(x);loss=nn.functional.cross_entropy(logits.flatten(0,1),y.flatten());loss.backward()
    for n,p in m.named_parameters():
     assert p.grad is not None and torch.isfinite(p.grad).all();coverage.add(n)
     if p.grad.abs().max()>0:nonzero.add(n)
    nn.utils.clip_grad_norm_(m.parameters(),1,error_if_nonfinite=True);opt.step()
    if step in [0,19,39,79]:curve.append({'step':step+1,'batch_indices':indices,'train_batch_nll':loss.item()})
   changed=[n for n,p in m.named_parameters() if not torch.equal(before[n],p)];params=sum(p.numel() for p in m.parameters());m.eval();checks=causal_cache_checks(m)
   report['variants'].append({'seed':seed,'variant':variant,'parameters':params,'ffn_matrix_parameters_per_layer':576,'ffn_linear_mac_per_token_per_layer':576,'ffn_extra_ops':'SwiGLU adds SiLU and elementwise product; plain adds ReLU; not equal total FLOPs/latency','initial_validation':initial,'train':evaluate(m,data['train']),'validation':evaluate(m,data['validation']),'curve':curve,'trainable_tensors':len(before),'gradient_covered_tensors':len(coverage),'ever_nonzero_gradient_tensors':len(nonzero),'changed_tensors':len(changed),'unchanged_tensors':[n for n in before if n not in changed],'checks':checks,'shapes':{'input':[8,10],'hidden':[8,10,12],'qkv_each':[8,3,10,4],'scores':[8,3,10,10],'ff_intermediate':[8,10,16 if variant=='swiglu_pre' else 24],'logits':[8,10,13]}})
 report['limits']='12 fixed trials; validation only, no independent test, one task; no best-model selection or performance timing; E15 baseline biases removed deliberately; final norm retained in post variant, so not original 2017 architecture.'
 (out/'report.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps([{'variant':r['variant'],'seed':r['seed'],'params':r['parameters'],'val_nll':r['validation']['nll'],'accuracy':r['validation']['accuracy'],'grad':r['gradient_covered_tensors'],'changed':r['changed_tensors']} for r in report['variants']],indent=2))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--out',type=Path,default=Path('lab-runs/decoder-foundations'));run(p.parse_args().out)
