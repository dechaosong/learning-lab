"""I03: explicit visibility, conditional cache budget, latent factorization check."""
import json,math,argparse
from pathlib import Path
import torch

def visibility(n,kind,w=3):
    if n<1 or w<1 or kind not in ('full','window','sparse'):raise ValueError('invalid visibility')
    return torch.tensor([[j<=i and (kind=='full' or j>=i-w+1 or (kind=='sparse' and j==0)) for j in range(n)] for i in range(n)])

def budget(t=8,layers=2,bytes_per=4):
    # Teaching B1,Hq4,d2,Hkv2,c3,rotary2. No weights/activations/workspace.
    return {'mha':layers*t*2*4*2*bytes_per,'gqa':layers*t*2*2*2*bytes_per,'mqa':layers*t*2*1*2*bytes_per,'latent_plus_rotary':layers*t*(3+2)*bytes_per,'window_gqa':layers*min(t,3)*2*2*2*bytes_per,'recurrent_toy':layers*3*bytes_per}

def run():
    torch.set_num_threads(1);torch.manual_seed(17);dtype=torch.float64
    q=torch.randn(8,2,dtype=dtype);k=torch.randn(8,2,dtype=dtype);v=torch.zeros(8,1,dtype=dtype);v[0]=8
    results={}
    for kind in ('full','window','sparse'):
        mask=visibility(8,kind);p=torch.softmax((q@k.T/math.sqrt(2)).masked_fill(~mask,-torch.inf),-1);out=p@v
        results[kind]={'mask':mask.int().tolist(),'allowed_pairs':int(mask.sum()),'last_output':float(out[-1,0])}
    # K=C Uk, V=C Uv; q K^T = (q Uk^T) C^T; (P C) Uv = P V.
    c=torch.randn(8,3,dtype=dtype);uk=torch.randn(3,4,dtype=dtype);uv=torch.randn(3,2,dtype=dtype);q2=torch.randn(1,4,dtype=dtype)
    expanded=torch.softmax(q2@(c@uk).T/2,-1)@(c@uv)
    absorbed=(torch.softmax((q2@uk.T)@c.T/2,-1)@c)@uv
    err=float((expanded-absorbed).abs().max());assert err<1e-12
    # A fixed recurrence compresses history and can collide; not Mamba.
    recurrence=lambda x:sum((.5**(len(x)-1-i))*v for i,v in enumerate(x))
    assert recurrence([2.,0.])==recurrence([0.,1.])
    return {'protocol':'architecture-evolution-v1','torch':torch.__version__,'dtype':'float64','seed':17,'visibility':results,'budget_bytes':budget(),'budget_scope':'B1 L2 FP32 state only; Hq4 Hkv2 d2 c3 rotary2; recurrence3 values/layer','latent_factorization_error':err,'latent_scope':'exact equality only inside deliberately factorized K/V; no RoPE, no GQA conversion, not DeepSeek checkpoint','recurrence_collision':{'histories':[[2,0],[0,1]],'state':1},'quality_measured':False}
if __name__=='__main__':
    a=argparse.ArgumentParser();a.add_argument('--out',default='lab-runs/architecture-variants/evolution.json');p=a.parse_args();r=run();Path(p.out).parent.mkdir(parents=True,exist_ok=True);Path(p.out).write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n');print(json.dumps(r,ensure_ascii=False,indent=2))
