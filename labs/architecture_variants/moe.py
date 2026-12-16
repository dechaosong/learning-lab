"""CPU logical devices: real packing/experts/combine, no distributed/network runtime."""
import torch,json,argparse
from pathlib import Path

def parameter_ledger(router,experts,placement):
 """Count this fixture's distinct weight tensors; device replication is hypothetical."""
 devices=2;names=('up_weight','up_bias','down_weight','down_bias')
 shapes={'router':{'weight':list(router.shape),'bias':None},
         'experts':[{name:list(tensor.shape) for name,tensor in zip(names,expert)} for expert in experts]}
 router_count=router.numel();expert_counts=[sum(t.numel() for t in expert) for expert in experts]
 total=router_count+sum(expert_counts)
 per_device=[router_count+sum(n for n,d in zip(expert_counts,placement) if d==device) for device in range(devices)]
 return {'parameter_accounting_version':'tensor-ledger-v2','parameter_shapes':shapes,
         'logical_parameters':{'experts':sum(expert_counts),'router':router_count,'total':total},
         'physical_parameter_slots':{'EP_two_devices_router_replicated':sum(per_device),'full_bank_two_devices':devices*total},
         'hypothetical_device_parameters':{'expert_parallel':per_device,'full_replication':[total]*devices},
         'parameter_scope':'One CPU copy of distinct weight tensors. Device slots assume replication; no distributed allocation or memory measurement.'}

def run(layout='clustered',capacity=3,policy='queue'):
 if layout not in ('clustered','balanced') or capacity not in (1,2,3) or policy not in ('queue','drop'):raise ValueError('invalid config')
 torch.set_num_threads(1);torch.manual_seed(41);dtype=torch.float64
 x=torch.tensor([[1.,0.],[0.,1.],[-1.,0.],[0.,-1.]],dtype=dtype);owners=[0,0,1,1];place=[1,1,0,0] if layout=='clustered' else [0,1,0,1]
 router=torch.tensor([[1.,0.,-1.,0.],[0.,1.,0.,-1.]],dtype=dtype);logits=x@router
 experts=[(torch.randn(2,3,dtype=dtype),torch.randn(3,dtype=dtype),torch.randn(3,2,dtype=dtype),torch.randn(2,dtype=dtype)) for _ in range(4)]
 def expert(e,z):w1,b1,w2,b2=experts[e];return torch.relu(z@w1+b1)@w2+b2
 branches=[];counts=[0]*4
 for t in range(4):
  top=sorted(range(4),key=lambda e:(-float(logits[t,e]),e))[:2];g=torch.softmax(logits[t,top],0)
  for j,e in enumerate(top):
   slot=counts[e];counts[e]+=1;keep=policy=='queue' or slot<capacity
   branches.append({'token':t,'expert':e,'gate':float(g[j]),'source':owners[t],'dest':place[e],'round':slot//capacity if policy=='queue' else 0,'accepted':keep})
 out=torch.zeros_like(x);reference=torch.zeros_like(x);packets=[]
 for device in range(2):
  for e in range(4):
   accepted=[b for b in branches if b['accepted'] and b['expert']==e and b['dest']==device]
   # Compute only admitted rows, grouped by expert and service round.
   for roundid in sorted(set(b['round'] for b in accepted)):
    batch=[b for b in accepted if b['round']==roundid];packed=torch.stack([x[b['token']] for b in batch]);values=expert(e,packed)
    for b,value in zip(batch,values):
     out[b['token']]+=b['gate']*value
     packets.append({**b,'input':x[b['token']].tolist(),'expert_output':value.tolist(),'weighted_output':(b['gate']*value).tolist()})
 for b in branches:
  if b['accepted']:reference[b['token']]+=b['gate']*expert(b['expert'],x[b['token']])
 err=float((out-reference).abs().max());assert err<1e-12
 remote=[b for b in branches if b['accepted'] and b['source']!=b['dest']];unique=set((b['token'],b['dest']) for b in remote)
 # Logical FP32 transport despite float64 reference compute; no actual serialization/network.
 traffic={'remote_branches':len(remote),'unique_token_destination':len(unique),'dispatch_payload_bytes':len(remote)*2*4,'dispatch_metadata_bytes':len(remote)*12,'combine_payload_bytes':len(remote)*2*4,'combine_metadata_bytes':len(remote)*8,'deduplicated_input_payload_bytes':len(unique)*2*4}
 traffic['total_bytes']=sum(traffic[k] for k in ('dispatch_payload_bytes','dispatch_metadata_bytes','combine_payload_bytes','combine_metadata_bytes'))
 load=[sum(b['accepted'] and b['dest']==d for b in branches) for d in range(2)]
 params=parameter_ledger(router,experts,place)
 expert_counts=[sum(p.numel() for p in e) for e in experts]
 active={kind:[router.numel()+sum(expert_counts[b['expert']] for b in branches if b['token']==t and (kind=='selected_per_token' or b['accepted'])) for t in range(len(x))] for kind in ('selected_per_token','executed_per_token')}
 return {'protocol':'moe-placement-v1','seed':41,'compute_dtype':'float64','torch':torch.__version__,'layout':layout,'capacity':capacity,'policy':policy,'placement':place,'token_owners':owners,'requested_load':counts,'device_accepted_branches':load,'rounds':max((b['round']+1 for b in branches if b['accepted']),default=0),'dropped':sum(not b['accepted'] for b in branches),'routes':branches,'packets':packets,'output':out.tolist(),'reference_max_error':err,'traffic':traffic,**params,'active_parameters':active,'network_measured':False}
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--out',default='lab-runs/architecture-variants/moe-ledger-v2.json');a=p.parse_args();target=Path(a.out)
 if target.exists():p.error('output already exists; choose a new --out path to preserve prior experiments')
 r={'cases':[run(l,c,p) for l in ('clustered','balanced') for c,p in [(3,'queue'),(2,'queue'),(2,'drop')]]};x,y=r['cases'][0],r['cases'][3];assert torch.allclose(torch.tensor(x['output']),torch.tensor(y['output']),atol=1e-12,rtol=0);target.parent.mkdir(parents=True,exist_ok=True)
 with target.open('x') as f:f.write(json.dumps(r,ensure_ascii=False,indent=2)+'\n')
 print([(c['layout'],c['policy'],c['capacity'],c['logical_parameters'],c['traffic']['total_bytes']) for c in r['cases']])
