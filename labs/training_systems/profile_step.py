"""Actual CPU profiler and unique tensor storage accounting for the E.15 decoder."""
import argparse
import copy
import json
from pathlib import Path
import platform
import resource
import sys
import time
import torch
from torch.nn import functional as F
from torch.utils.checkpoint import checkpoint
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'transformer'))
from decoder_lab import Decoder, Config, dataset, batch, optimizer, loss, environment


def storage_bytes(tensors):
    """Count each CPU storage once, including full view backing allocation."""
    seen={}
    for tensor in tensors:
        storage=tensor.untyped_storage()
        key=(str(tensor.device),storage.data_ptr(),storage.nbytes())
        seen[key]=storage.nbytes()
    return sum(seen.values())


def memory_state(model,opt):
    params=list(model.parameters());grads=[p.grad for p in params if p.grad is not None]
    states=[v for values in opt.state.values() for v in values.values() if isinstance(v,torch.Tensor)]
    return {'parameter_bytes':storage_bytes(params),'gradient_bytes':storage_bytes(grads),'optimizer_tensor_bytes':storage_bytes(states),'optimizer_scalar_step_tensors':sum(int(k=='step') for s in opt.state.values() for k in s),'parameter_dtype':str(params[0].dtype),'tracked_persistent_total_bytes':storage_bytes(params+grads+states),'note':'Actual unique CPU tensor storage at this point; excludes saved activations, Python objects, allocator overhead and profiler overhead.'}


def forward_loss(model,x,y,recompute=False):
    if not recompute:return loss(model,x,y)
    z=model.embedding(x)+model.position(torch.arange(x.shape[1]))
    for block in model.blocks:
        z=checkpoint(lambda a,b=block:b(a)[0],z,use_reentrant=False)
    logits=model.head(model.norm(z))
    return F.cross_entropy(logits.reshape(-1,model.config.vocab),y.reshape(-1))


def run_profile(output,recompute,batch_size=4):
    torch.manual_seed(31)
    model=Decoder();opt=optimizer(model,'full')
    x,y=batch(dataset()['train'][:batch_size])
    initial=memory_state(model,opt)
    # Identical warmup for both branches, initializes lazy AdamW state before timing.
    loss(model,x,y).backward();opt.step();opt.zero_grad(set_to_none=True)
    ready=memory_state(model,opt)
    label='checkpoint' if recompute else 'baseline'
    started=time.perf_counter()
    with torch.profiler.profile(activities=[torch.profiler.ProfilerActivity.CPU],record_shapes=True,profile_memory=True,with_stack=True) as prof:
        with torch.profiler.record_function('phase.forward'):
            value=forward_loss(model,x,y,recompute)
        with torch.profiler.record_function('phase.backward'):
            value.backward()
        after_backward=memory_state(model,opt)
        with torch.profiler.record_function('phase.optimizer'):
            opt.step()
    elapsed=time.perf_counter()-started
    after_update=memory_state(model,opt)
    prof.export_chrome_trace(str(output/f'{label}-trace.json'))
    timeline=output/f'{label}-memory.json'
    prof.export_memory_timeline(str(timeline),device='cpu')
    times,sizes=json.loads(timeline.read_text())
    peak=max(map(sum,sizes),default=0)
    events=prof.key_averages()
    top=sorted([e for e in events if e.key.startswith('aten::')],key=lambda e:e.self_cpu_time_total,reverse=True)[:10]
    phases={e.key:{'cpu_time_total_us':e.cpu_time_total,'self_cpu_time_total_us':e.self_cpu_time_total,'calls':e.count} for e in events if e.key.startswith('phase.')}
    # macOS reports bytes; Linux reports KiB. This is process lifetime high-water RSS, not step delta.
    rss=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss*(1 if sys.platform=='darwin' else 1024)
    report={'checkpoint_recompute':recompute,'loss':float(value.detach()),'initial_before_first_update':initial,'ready_after_warmup_zero_grad':ready,'after_backward':after_backward,'after_update':after_update,'profiler_tracked_cpu_peak_bytes':peak,'memory_timeline_points':len(times),'process_lifetime_peak_rss_bytes':rss,'profile_context_wall_seconds':elapsed,'phases':phases,'top_self_cpu_ops':[{'op':e.key,'self_cpu_us':e.self_cpu_time_total,'cpu_total_us':e.cpu_time_total,'self_cpu_memory_bytes_net':e.self_cpu_memory_usage,'calls':e.count} for e in top], 'scope':'Profiler tracked CPU tensor peak; not CUDA allocated/reserved; RSS includes imports and earlier work; timings include profiler overhead and are not a throughput benchmark.'}
    gradients={n:p.grad.detach().clone() for n,p in model.named_parameters()}
    parameters={n:p.detach().clone() for n,p in model.named_parameters()}
    return report,gradients,parameters


def main():
    p=argparse.ArgumentParser();p.add_argument('--output',type=Path,default=Path('lab-runs/training-systems/profile'))
    p.add_argument('--batch',type=int,default=4,choices=range(1,len(dataset()['train'])+1))
    args=p.parse_args();args.output.mkdir(parents=True,exist_ok=True)
    torch.set_num_threads(1);torch.use_deterministic_algorithms(True)
    baseline,g0,p0=run_profile(args.output,False,args.batch)
    recompute,g1,p1=run_profile(args.output,True,args.batch)
    error_g=max(float((g0[n]-g1[n]).abs().max()) for n in g0)
    error_p=max(float((p0[n]-p1[n]).abs().max()) for n in p0)
    if error_g>1e-6 or error_p>1e-6:raise AssertionError('Recomputation changed the update beyond tolerance')
    report={'environment':environment(),'workload':{'model':'E15 Decoder 69248 params','batch':args.batch,'tokens_per_input':10,'dtype':'float32','threads':1,'dropout':0,'warmup_steps':1,'profiled_steps_per_mode':1},'baseline':baseline,'checkpoint':recompute,'comparison':{'gradient_max_abs':error_g,'next_parameter_max_abs':error_p,'tolerance':1e-6,'caveat':'One profiled step per branch. Operator counts and peak trace are evidence for this workload; elapsed differences are noisy, not a speedup claim.'},'cuda':{'measured':False,'allocated':None,'reserved':None,'peak_allocated':None}}
    (args.output/'report.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({'baseline_peak':baseline['profiler_tracked_cpu_peak_bytes'],'checkpoint_peak':recompute['profiler_tracked_cpu_peak_bytes'],'comparison':report['comparison'],'after_update':baseline['after_update']},indent=2))
if __name__=='__main__':main()
