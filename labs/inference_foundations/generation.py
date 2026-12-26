import math,torch
from .common import dataset,digest

def filter_probs(logits,temperature=1.,top_k=5,top_p=.9):
 if temperature<=0 or not 1<=top_k<=len(logits) or not 0<top_p<=1:raise ValueError('invalid sampling policy')
 p=(logits/temperature).softmax(-1);v,idx=p.sort(descending=True,stable=True);keep=torch.arange(len(p))<top_k;v=torch.where(keep,v,0.);v=v/v.sum();before=v.cumsum(0)-v;v=torch.where(before<top_p,v,0.);v=v/v.sum();q=torch.zeros_like(p);q[idx]=v;return p,q

def run(m, budget=6):
 if type(budget) is not int or budget not in (6,8):raise ValueError("expected 6 or 8 new tokens")
 results=[];before=digest(m)
 for row in dataset()['validation'][:3]:
  prompt=row['ids'][:3];expected=row['ids'][3:]
  for mode in ['greedy','sample']:
   for seed in [3,11,29]:
    g=torch.Generator().manual_seed(seed);ids=prompt.copy();events=[];stop='length';output=[];cache=None
    with torch.inference_mode():
     for i in range(budget):
      logits,cache=m(torch.tensor([prompt if i==0 else [output[-1]]]),cache);z=logits[0,-1];raw=z.softmax(-1);scaled,q=filter_probs(z,.8,5,.9);u=None
      if mode=='greedy':token=int(z.argmax())
      else:
       u=float(torch.rand((),generator=g));token=int(torch.searchsorted(q.cumsum(0),torch.tensor(u),right=True).clamp_max(len(q)-1))
      output.append(token);ids.append(token);events.append({'step':i,'logits':z.tolist(),'raw_prob':raw.tolist(),'temperature_prob':scaled.tolist(),'processed_prob':q.tolist(),'uniform':u,'selected':token,'cache_length':cache[0][0].shape[2]})
      if token==1:stop='eos';break
    results.append({'template':row['template'],'mode':mode,'seed':seed,'prompt':prompt,'expected_prefix':expected[:len(output)],'outputs':output,'correct_tokens':sum(a==b for a,b in zip(output,expected)),'generated':len(output),'stop':stop,'events':events})
 assert digest(m)==before
 return {'temperature':.8,'top_k':5,'top_p':.9,'filter_order':'temperature → top-k → renormalize → top-p retaining crossing token → renormalize','budget':budget,'trials':results,'model_digest':before,'parameters_unchanged':True,'limits':'18 fixed runs on3 synthetic held-out templates, paired3seeds; no natural-language quality claim. Greedy ignores sampling filters.'}
