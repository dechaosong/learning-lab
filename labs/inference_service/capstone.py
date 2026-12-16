"""Fixed-budget synthetic training + held-out quality gate + bounded real service report."""
import argparse,json,math,statistics,hashlib
from pathlib import Path
import torch
from .service import make_model,serve,CFG
from labs.transformer.decoder_lab import dataset,evaluate,baseline,optimizer,update,causal_cache_checks

def run(out):
 out.mkdir(parents=True,exist_ok=True);model=make_model();data=dataset();initial=evaluate(model,data['validation']);bigram=baseline(data['train'],data['validation']);opt=optimizer(model,'full');rng=torch.Generator().manual_seed(2026);curve=[]
 before={n:p.detach().clone() for n,p in model.named_parameters()}
 for step in range(200):
  result=update(model,opt,rng,step,data['train'])
  if step in (0,49,99,199):curve.append({'step':step+1,'training_batch_loss':result['loss'],'lr':result['lr']})
 changed=[n for n,p in model.named_parameters() if not torch.equal(before[n],p.detach())];assert len(changed)==len(before)
 train=evaluate(model,data['train']);heldout=evaluate(model,data['validation']);checks=causal_cache_checks(model)
 state_tensors=[v for s in opt.state.values() for v in s.values() if isinstance(v,torch.Tensor)]
 budget={'parameters':sum(p.numel() for p in model.parameters()),'parameter_tensor_count':len(before),'weight_logical_bytes':sum(p.numel()*p.element_size() for p in model.parameters()),'gradient_logical_bytes_after_training':sum(p.grad.numel()*p.grad.element_size() for p in model.parameters()),'optimizer_logical_bytes_after_training':sum(t.numel()*t.element_size() for t in state_tensors),'per_cached_token_bytes':2*CFG.layers*CFG.width*4,'reserved_token_capacity':16*4}
 budget['reserved_kv_logical_bytes']=budget['per_cached_token_bytes']*budget['reserved_token_capacity'];budget['weights_plus_reserved_kv']=budget['weight_logical_bytes']+budget['reserved_kv_logical_bytes']
 torch.save({'model':model.state_dict(),'config':vars(CFG),'steps':200,'optimizer':opt.state_dict(),'sampler_rng':rng.get_state(),'torch_rng':torch.get_rng_state(),'data':data},out/'trained-checkpoint.pt')
 # Service does not retain training gradient/state; the Python process still holds opt for this experiment.
 for p in model.parameters():p.grad=None;p.requires_grad_(False)
 model.eval();serve(model,slots=2);runs=[serve(model,slots=2) for _ in range(7)]
 latencies=sorted(q['e2e_ns'] for r in runs for q in r['requests']);p95=latencies[math.ceil(.95*len(latencies))-1]
 gates={'validation_accuracy_at_least_half':heldout['accuracy']>=.5,'validation_nll_below_bigram':heldout['nll']<bigram['nll'],'pooled42_request_p95_under_5ms':p95<5_000_000,'weights_plus_reserved_kv_at_most_64KiB':budget['weights_plus_reserved_kv']<=65536,'all_requests_complete':all(r['counts']=={'completed':6,'cancelled':0,'rejected':0,'unfinished':0} for r in runs)}
 report={'protocol':'architecture-capstone-v1','training_budget':{'steps':200,'examples_read':1600,'batch':8,'seed':73,'sampling_seed':2026,'optimizer':'E15 AdamW .003 warmup10; matrix decay.01,1D no decay,clip1','selection':'single predeclared config and200updates; no validation tuning or final independent test'},'data':'E15 mod8 templates:18 train /6 validation held out by start;180/60 next-token targets','initial_validation':initial,'bigram_validation':bigram,'trained_train':train,'trained_validation':heldout,'training_curve':curve,'changed_parameter_tensors':changed,'checks':checks,'budget':budget,'service_runs':runs,'service_pooled42_p95_e2e_ns':p95,'service_median_tokens_per_s':statistics.median(r['completed_token_throughput_per_s'] for r in runs),'gates':gates,'accepted_for_declared_toy_contract':all(gates.values()),'limits':'synthetic tokens only; service fixed length ignoresEOS; no tokenizer language quality, HTTP, vLLM, GPU, allocator/RSS peak or independent final test; training optimizer remains in this benchmark process so payload ledger is not process RSS','weights_sha256':hashlib.sha256(b''.join(p.detach().numpy().tobytes() for p in model.parameters())).hexdigest()}
 (out/'proposal.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps({k:report[k] for k in ('trained_validation','bigram_validation','budget','service_pooled42_p95_e2e_ns','gates','accepted_for_declared_toy_contract')},indent=2))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--out',type=Path,default=Path('lab-runs/inference-service/capstone'));a=p.parse_args();run(a.out)
