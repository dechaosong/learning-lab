"""Real CPU MLP fault injection; synthetic data only, complete and incomplete resume."""
from __future__ import annotations
import argparse
import copy
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import torch
from torch import nn
SPEC=importlib.util.spec_from_file_location('optimizer_training',Path(__file__).resolve().parents[1]/'optimizers'/'train.py')
base=importlib.util.module_from_spec(SPEC);SPEC.loader.exec_module(base)
CONFIG={'method':'adamw','lr':.01,'seed':11,'updates':17}
RESUME_MODES=('full','weights_only','optimizer_reset','step_reset','moments_reset')

def vector(tensors):return torch.cat([t.detach().flatten() for t in tensors])

def run_fault(fault,steps=5):
    if fault not in ('clean','labels','accumulate','nonfinite'):raise ValueError('unknown fault')
    run=base.Run(CONFIG);canonical=base.dataset()['train'];x,y,ids=run.data['train']
    if fault=='labels':run.data['train']=(x,y.roll(1,0),ids)
    if fault=='nonfinite':
        x=x.clone();x[run.order[0],0]=float('nan');run.data['train']=(x,y,ids)
    if fault=='accumulate':run.opt.zero_grad=lambda **kwargs:None
    observations=[];failure=None;captured={}
    def capture_step(optimizer,args,kwargs):
        captured['used_after_clip']=vector([p.grad for p in run.model.parameters()]).clone()
    run.opt.register_step_pre_hook(capture_step)
    for _ in range(steps):
        before=copy.deepcopy(run.model);rng=torch.get_rng_state();buffer=[torch.zeros_like(p) if p.grad is None else p.grad.clone() for p in run.model.parameters()]
        try:run.advance(run.step+1)
        except (FloatingPointError,RuntimeError) as exc:
            # advance leaves the cursor on the rejected batch if the loss is nonfinite.
            failure={'error':str(exc),'first_nonfinite':'loss_or_gradient','attempts':run.attempts,'completed':run.step,'reads':run.attempted_reads}
            if isinstance(exc,FloatingPointError) and str(exc).startswith('nonfinite loss before update'):
                rejected_reads=run.attempted_reads-run.reads
                batch=run.order[run.cursor:run.cursor+rejected_reads]
                invalid=[{'id':int(ids[batch[row]]),'feature':col}
                         for row,col in torch.nonzero(~torch.isfinite(x[batch])).tolist()]
                failure.update(detected_at='loss_before_backward',batch_ids=ids[batch].tolist(),nonfinite_inputs=invalid)
                if invalid:failure['first_nonfinite']='input'
            break
        trace=run.trace[-1];positions=torch.tensor([int(torch.nonzero(ids==sample_id)[0]) for sample_id in trace['row_ids']]);bx,by,_=run.data['train'];after_rng=torch.get_rng_state()
        torch.set_rng_state(rng);before.zero_grad(set_to_none=True)
        logits=before(bx[positions]);loss=nn.functional.binary_cross_entropy_with_logits(logits,by[positions]);loss.backward();fresh=vector([p.grad for p in before.parameters()]);torch.set_rng_state(after_rng)
        residual=vector(buffer);expected=fresh+(residual if fault=='accumulate' else 0)
        expected_after_clip=expected*min(1.,5./(float(expected.norm())+1e-6))
        mismatch=[{'id':int(ids[i]),'x':canonical[0][i].tolist(),'observed_y':float(by[i,0]),'expected_y':float(canonical[1][i,0]),'logit_before':float(logits[j,0].detach())} for j,i in enumerate(positions.tolist()) if by[i,0]!=canonical[1][i,0]]
        observations.append({'step':run.step,'ids':trace['row_ids'],'loss':trace['loss'],'fresh_gradient':fresh.tolist(),'buffer_before':residual.tolist(),'expected_used_before_clip':expected.tolist(),'actual_used_after_clip':captured['used_after_clip'].tolist(),'clip_vector_max_abs_error':float((expected_after_clip-captured['used_after_clip']).abs().max()),'fresh_gradient_norm':float(fresh.norm()),'buffer_before_norm':float(residual.norm()),'expected_used_gradient_norm':float(expected.norm()),'actual_used_gradient_norm':trace['gradient_norm_before_clip'],'label_mismatches':mismatch,'parameters':vector(run.model.parameters()).tolist()})
    return {'fault':fault,'config':CONFIG,'observations':observations,'failure':failure,'validation':None if failure else run.evaluate('validation'),'attempts':run.attempts,'completed_updates':run.step,'sample_gradient_reads':run.attempted_reads}

def single_batch_probe():
    run=base.Run(CONFIG);run.model.eval()  # Fixed function: disable Dropout, keep autograd enabled.
    x,y,ids=run.data['train'];x=x[:16];y=y[:16];ids=ids[:16]
    optimizer=torch.optim.Adam(run.model.parameters(),lr=.03,betas=(.9,.99),eps=1e-8,foreach=False)
    trajectory=[]
    for step in range(201):
        logits=run.model(x);loss=nn.functional.binary_cross_entropy_with_logits(logits,y)
        if not torch.isfinite(loss):raise FloatingPointError('single batch nonfinite loss')
        if step in (0,1,10,50,100,200):trajectory.append({'step':step,'loss':float(loss.detach()),'accuracy':float(((logits>0)==y.bool()).double().mean())})
        if step==200:break
        optimizer.zero_grad(set_to_none=True);loss.backward();optimizer.step()
    return {'ids':ids.tolist(),'updates':200,'sample_gradient_reads':3200,'lr':.03,'dropout':'disabled via eval; autograd remains enabled','trajectory':trajectory,'scope':'A capacity/training-path probe on one fixed training batch; no validation/test selection and no generalization claim.'}

def mode_probe():
    run=base.Run(CONFIG);run.advance(5);x=run.data['validation'][0];saved=torch.get_rng_state()
    with torch.no_grad():
        run.model.train();a=run.model(x);b=run.model(x)
        run.model.eval();c=run.model(x);d=run.model(x)
    torch.set_rng_state(saved)
    return {'train_mode_repeat_max_abs':float((a-b).abs().max()),'eval_mode_repeat_max_abs':float((c-d).abs().max()),'dropout':.1,'meaning':'eval changes Dropout behavior; no_grad alone does not change train/eval mode'}

def child_resume(checkpoint,output,mode):
    source=torch.load(checkpoint,weights_only=True)
    if mode=='full':run=base.Run.restore(checkpoint)
    elif mode=='weights_only':
        run=base.Run(source['config']);run.model.load_state_dict(source['model'])
        # Deliberately wrong: optimizer, step, RNG and sampler restart. Same number of further updates.
    elif mode in ('step_reset','moments_reset'):
        run=base.Run.restore(checkpoint)
        # Keep sampling, schedule and outer progress fixed. Change one part of AdamW only.
        for state in run.opt.state.values():
            if mode=='step_reset':
                state['step'].zero_()
            else:
                state['exp_avg'].zero_()
                state['exp_avg_sq'].zero_()
    elif mode=='optimizer_reset':
        run=base.Run.restore(checkpoint)
        opt=base.make_optimizer(run.model,run.config)
        for target,old in zip(opt.param_groups,run.opt.param_groups):
            for key,value in old.items():
                if key!='params':target[key]=value
        scheduler=base.make_scheduler(opt,run.config['updates']);scheduler.load_state_dict(source['scheduler'])
        for group,old in zip(opt.param_groups,source['optimizer']['param_groups']):group['lr']=old['lr']
        run.opt=opt;run.scheduler=scheduler
    else:raise ValueError('unknown resume mode')
    extra=source['config']['updates']-source['step'];run.advance(run.step+extra);run.save(output)

def compare_resume(directory):
    directory=Path(directory);directory.mkdir(parents=True,exist_ok=True)
    complete=base.Run(CONFIG);complete.advance();expected=complete.checkpoint()
    split=base.Run(CONFIG);split.advance(6);checkpoint=directory/'partial.pt';split.save(checkpoint)
    results=[]
    for mode in RESUME_MODES:
        output=directory/(mode+'.pt')
        subprocess.run([sys.executable,str(Path(__file__).resolve()),'resume-worker','--checkpoint',str(checkpoint),'--output',str(output),'--mode',mode],check=True,capture_output=True,text=True)
        actual=torch.load(output,weights_only=True);first_difference=None
        try:base.equal_state(expected,actual)
        except AssertionError as exc:first_difference=str(exc)
        delta=max(float((expected['model'][k]-actual['model'][k]).abs().max()) for k in expected['model'])
        results.append({'mode':mode,'new_process':True,'equal_complete_state':first_difference is None,'first_difference':first_difference,'max_parameter_abs_difference':delta,'updates_after_save':11,'final_model_step':actual['step'],'final_adam_steps':[int(s['step']) for s in actual['optimizer']['state'].values()],'first_resumed_ids':actual['trace'][6 if mode!='weights_only' else 0]['row_ids'],'first_resumed_lr':actual['trace'][6 if mode!='weights_only' else 0]['lr']})
    return results

def accumulated_gradient_check():
    run=base.Run(CONFIG);run.model.eval();x,y,_=run.data['train'];x=x[:5];y=y[:5]
    def grad(a,b):
        loss=nn.functional.binary_cross_entropy_with_logits(run.model(a),b)
        return vector(torch.autograd.grad(loss,tuple(run.model.parameters())))
    whole=grad(x,y);one=grad(x[:1],y[:1]);four=grad(x[1:],y[1:]);correct=(one+4*four)/5;wrong=(one+four)/2
    return {'microbatch_sizes':[1,4],'weighted_max_abs_error':float((whole-correct).abs().max()),'unweighted_max_abs_error':float((whole-wrong).abs().max()),'dropout':'eval mode for fixed-function identity; training masks must also be aligned for exact comparison'}

def suite(output):
    output=Path(output);output.mkdir(parents=True,exist_ok=True)
    report={'environment':base.environment(),'data_sha256':base.data_identity(base.dataset()),'faults':[run_fault(f) for f in ('clean','labels','accumulate','nonfinite')],'single_batch_probe':single_batch_probe(),'mode_probe':mode_probe(),'microbatch_check':accumulated_gradient_check(),'resume':compare_resume(output/'resume'),'limitations':'Synthetic local MLP. Faults are explicit interventions, not a universal automatic root-cause detector.'}
    (output/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
    summary={'faults':{r['fault']:{'attempts':r['attempts'],'completed':r['completed_updates'],'failure':r['failure'],'mismatched_labels':sum(len(o['label_mismatches']) for o in r['observations'])} for r in report['faults']},'single_batch_probe':report['single_batch_probe'],'mode_probe':report['mode_probe'],'microbatch_check':report['microbatch_check'],'resume':report['resume']}
    (output/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
    return summary

if __name__=='__main__':
    base.setup();parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('command',choices=('suite','resume-worker'));parser.add_argument('--output',type=Path,required=True);parser.add_argument('--checkpoint',type=Path);parser.add_argument('--mode',choices=RESUME_MODES);args=parser.parse_args()
    if args.command=='suite':print(json.dumps(suite(args.output),ensure_ascii=False,indent=2))
    else:child_resume(args.checkpoint,args.output,args.mode)
