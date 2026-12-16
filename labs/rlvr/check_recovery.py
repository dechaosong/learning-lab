"""Compare two locally-created tensor-only checkpoints after fresh-process resume."""
import argparse
import json
from pathlib import Path
import torch
def equal(a,b):
    if isinstance(a,torch.Tensor):return isinstance(b,torch.Tensor) and torch.equal(a,b)
    if isinstance(a,dict):return isinstance(b,dict) and a.keys()==b.keys() and all(equal(a[k],b[k]) for k in a)
    if isinstance(a,(list,tuple)):return type(a)==type(b) and len(a)==len(b) and all(equal(x,y) for x,y in zip(a,b))
    return a==b
def main():
    parser=argparse.ArgumentParser();parser.add_argument('--full',type=Path,required=True);parser.add_argument('--resumed',type=Path,required=True);parser.add_argument('--output',type=Path,required=True);args=parser.parse_args()
    a=torch.load(args.full/'checkpoint.pt',map_location='cpu',weights_only=True);b=torch.load(args.resumed/'checkpoint.pt',map_location='cpu',weights_only=True)
    checks={key:equal(a[key],b[key]) for key in ['adapter','optimizer','torch_rng','sources','frozen_sha256']}
    checks['resume_count_is_one']=b['state']['resume_count']==1
    checks['exactly_six_updates']=a['state']['updates']==b['state']['updates']==6
    result={'schema':'rlvr-recovery-audit/v1','passed':all(checks.values()),'checks':checks,
            'comparison':'bit-exact CPU tensors after intentional os._exit(75) following update1 checkpoint and a new process resume',
            'scope':'this pinned CPU runtime and controlled process exit; not power-loss, disk-corruption or cross-hardware guarantee'}
    with args.output.open('x') as handle:json.dump(result,handle,indent=2);handle.write('\n')
    print(json.dumps(result));raise SystemExit(0 if result['passed'] else 1)
if __name__=='__main__':main()
