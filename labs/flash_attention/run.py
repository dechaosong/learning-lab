"""从仓库根：python -m labs.flash_attention.run --out lab-runs/flash-attention"""
import argparse,json,platform,time,statistics
from pathlib import Path
import torch
from .attention import naive,blocked

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--out',default='lab-runs/flash-attention');args=ap.parse_args()
    torch.set_num_threads(1);g=torch.Generator().manual_seed(20261029)
    cases=[]
    for dtype in [torch.float64,torch.float32]:
        for causal,n,m in [(True,17,17),(False,13,19)]:
            xs=[torch.randn(*s,generator=g,dtype=dtype,requires_grad=True) for s in [(n,8),(m,8),(m,5)]]
            upstream=torch.randn(n,5,generator=g,dtype=dtype)
            ref=naive(*xs,causal);rg=torch.autograd.grad((ref*upstream).sum(),xs)
            for b in [1,4,32]:
                saved=[]
                with torch.autograd.graph.saved_tensors_hooks(lambda x:(saved.append({'shape':list(x.shape),'bytes':x.numel()*x.element_size()}) or x),lambda x:x):
                    actual=blocked(*xs,b,causal)
                assert [t['shape'] for t in saved] == [[n,8],[m,8],[m,5],[n,5],[n],[n]]
                assert sum(t['bytes'] for t in saved) == ((n+m)*(8+5)+2*n)*actual.element_size()
                ag=torch.autograd.grad((actual*upstream).sum(),xs)
                error=float((actual-ref).detach().abs().max());ge=[float((a-r).abs().max()) for a,r in zip(ag,rg)]
                tol=1e-10 if dtype==torch.float64 else 5e-6
                assert error<tol and max(ge)<tol
                cases.append({'dtype':str(dtype),'causal':causal,'shape':[n,m,8,5],'block':b,'max_output_abs_error':error,'max_gradient_abs_error_QKV':ge,'absolute_tolerance':tol,'saved_tensors':saved,'saved_tensor_logical_bytes':sum(s['bytes'] for s in saved)})
    # Same fixed input, alternating execution order; CPU Python timing is not GPU evidence.
    xs=[torch.randn(*s,generator=g) for s in [(64,16),(64,16),(64,16)]]
    calls={'naive':lambda:naive(*xs,True),'blocked':lambda:blocked(*xs,16,True)}
    for f in calls.values():f()
    times={name:[] for name in calls}
    for trial in range(9):
        for name in (list(calls) if trial%2==0 else list(reversed(calls))):
            start=time.perf_counter_ns();calls[name]();times[name].append(time.perf_counter_ns()-start)
    report={'protocol':'flash-cpu-v2','saved_order':['Q','K','V','O','m','l'],'environment':{'python':platform.python_version(),'torch':torch.__version__,'platform':platform.platform(),'threads':torch.get_num_threads(),'device':'cpu'},'seed':20261029,'cases':cases,'timing':{'scope':'forward only, no autograd tracking, warmup1, paired9, CPU Python; not GPU kernel','shape':[64,64,16,16],'block':16,'nanoseconds':times,'median_ns':{k:statistics.median(v) for k,v in times.items()}},'gpu_measured':False,'memory_scope':'saved tensor logical bytes includes input references, not allocated/reserved/RSS/peak; no allocator or HBM measurement'}
    out=Path(args.out);out.mkdir(parents=True,exist_ok=True);(out/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'cases':len(cases),'max_forward':max(c['max_output_abs_error'] for c in cases),'max_gradient':max(max(c['max_gradient_abs_error_QKV']) for c in cases),'median_ns':report['timing']['median_ns']},indent=2))
if __name__=='__main__':main()
