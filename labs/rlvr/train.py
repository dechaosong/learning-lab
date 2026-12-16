"""Bounded real token RLVR, frozen rollout logs and restartable LoRA optimizer."""
import argparse
import copy
import json
import os
from pathlib import Path
import platform
import resource
import time
from model import load,sample,token_logps,state_hash,frozen_hash,file_hash,REVISION
import torch
from peft import LoraConfig,get_peft_model
from data import ROWS
from rewards import strict_reward
from oracle import correct

HERE=Path(__file__).parent
PROTOCOL=json.loads((HERE/'protocol.json').read_text())
def bindings():return {name:file_hash(HERE/name) for name in ['protocol.json','model.py','train.py','rewards.py','data.py','oracle.py']}
def adapter_state(model):return {n:p.detach().cpu().clone() for n,p in model.named_parameters() if p.requires_grad}
def restore_adapter(model,state):
    params=dict(model.named_parameters());expected={n for n,p in params.items() if p.requires_grad}
    if set(state)!=expected:raise ValueError('adapter_parameter_identity_mismatch')
    with torch.no_grad():
        for name,value in state.items():params[name].copy_(value)
def atomic_save(path,value):
    temporary=path.with_suffix('.tmp');torch.save(value,temporary);os.replace(temporary,path)
def evaluate(model,tokenizer):
    records=[]
    for i,task in enumerate(row for row in ROWS if row['split']=='heldout'):
        row=sample(model,tokenizer,task['prompt'],PROTOCOL['evaluation_seed']+i,
                   max_tokens=PROTOCOL['max_new_tokens'],format=PROTOCOL['prompt_format'])
        row.update({'task_id':task['id'],'independent_correct':correct(task['id'],row['text'])});records.append(row)
    return {'n':len(records),'correct':sum(r['independent_correct'] for r in records),
            'generated_tokens':sum(len(r['completion_ids']) for r in records),'records':records}
def collect(model,tokenizer,round_index):
    identity=PROTOCOL['round_order'][round_index];task=next(t for t in ROWS if t['id']==identity)
    old=adapter_state(model);rows=[]
    for draw in range(PROTOCOL['group_size']):
        row=sample(model,tokenizer,task['prompt'],PROTOCOL['sampling_seed']+round_index*PROTOCOL['group_size']+draw,
                   max_tokens=PROTOCOL['max_new_tokens'],format=PROTOCOL['prompt_format'])
        with model.disable_adapter(),torch.no_grad():
            row['reference_logps']=token_logps(model,row['prompt_ids'],row['completion_ids']).tolist()
        row['reward']=strict_reward(task,row['text']);row['independent_correct']=correct(identity,row['text']);rows.append(row)
    rewards=torch.tensor([r['reward'] for r in rows],dtype=torch.float32);mean=rewards.mean();std=rewards.std(unbiased=False)
    advantages=torch.zeros_like(rewards) if std<=1e-8 else (rewards-mean)/std
    for row,a in zip(rows,advantages):row['advantage']=float(a)
    return {'round':round_index+1,'task_id':identity,'old_adapter':old,'old_adapter_sha256':state_hash(old),
            'reward_mean':float(mean),'reward_std_population':float(std),'zero_variance':bool(std<=1e-8),'rows':rows}

def optimize(model,optimizer,batch):
    old_digest=state_hash(batch['old_adapter']);params=[p for p in model.parameters() if p.requires_grad]
    before=adapter_state(model);optimizer.zero_grad(set_to_none=True);logs=[];loss_value=0.0
    for row in batch['rows']:
        logp=token_logps(model,row['prompt_ids'],row['completion_ids']);old=torch.tensor(row['old_logps']);ref=torch.tensor(row['reference_logps'])
        ratio=torch.exp(logp-old);clip=ratio.clamp(1-PROTOCOL['ratio_clip_epsilon'],1+PROTOCOL['ratio_clip_epsilon'])
        advantage=row['advantage'];surrogate=torch.minimum(ratio*advantage,clip*advantage)
        delta=ref-logp;k3=torch.exp(delta)-delta-1
        mask=torch.tensor(row['response_mask'],dtype=torch.float32)
        if mask.sum()<=0:raise ValueError('empty_response_mask')
        loss=((-surrogate+PROTOCOL['reference_beta']*k3)*mask).sum()/mask.sum()/len(batch['rows'])
        if not torch.isfinite(loss):raise FloatingPointError('nonfinite_loss')
        logs.append(logp.detach().tolist());loss_value+=float(loss.detach());loss.backward()
    gradient_norm=float(torch.nn.utils.clip_grad_norm_(params,PROTOCOL['gradient_clip_norm'],error_if_nonfinite=True))
    optimizer.step()
    after=adapter_state(model)
    if any(not torch.isfinite(p).all() for p in params):raise FloatingPointError('nonfinite_parameter')
    if state_hash(batch['old_adapter'])!=old_digest:raise AssertionError('old_adapter_mutated')
    with torch.no_grad():post=[token_logps(model,r['prompt_ids'],r['completion_ids']).tolist() for r in batch['rows']]
    return {'loss_before':loss_value,'current_logps_before':logs,'current_logps_after':post,'gradient_norm_before_clip':gradient_norm,
            'adapter_before_sha256':state_hash(before),'adapter_after_sha256':state_hash(after),
            'parameter_delta_l2':float(torch.sqrt(sum((after[n]-before[n]).double().pow(2).sum() for n in before))),
            'old_adapter_sha256':old_digest}

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--output',type=Path,required=True);parser.add_argument('--resume',action='store_true')
    parser.add_argument('--crash-after-updates',type=int,default=0);args=parser.parse_args()
    if args.resume:
        if not (args.output/'checkpoint.pt').is_file():raise ValueError('missing_checkpoint')
    else:args.output.mkdir(parents=True,exist_ok=False)
    torch.manual_seed(PROTOCOL['initialization_seed']);model,tokenizer,manifest=load()
    cfg=PROTOCOL['lora'];model=get_peft_model(model,LoraConfig(task_type='CAUSAL_LM',r=cfg['rank'],lora_alpha=cfg['alpha'],lora_dropout=0,
                                                           target_modules=cfg['targets'],bias='none'))
    model.eval()  # gradients enabled in optimize; dropout remains disabled to match sampled policy.
    params=[p for p in model.parameters() if p.requires_grad];cfg=PROTOCOL['optimizer']
    optimizer=torch.optim.AdamW(params,lr=cfg['lr'],betas=tuple(cfg['betas']),eps=cfg['epsilon'],weight_decay=cfg['weight_decay'],foreach=False)
    frozen_before=frozen_hash(model);source=bindings();checkpoint=args.output/'checkpoint.pt'
    if args.resume:
        saved=torch.load(checkpoint,weights_only=True,map_location='cpu')
        if saved['sources']!=source or saved['frozen_sha256']!=frozen_before:raise ValueError('checkpoint_binding_mismatch')
        restore_adapter(model,saved['adapter']);optimizer.load_state_dict(saved['optimizer']);torch.set_rng_state(saved['torch_rng'])
        state=saved['state'];state['resume_count']+=1
    else:
        state={'round_index':0,'epoch':0,'updates':0,'active_batch':None,'batches':[],'update_records':[],
               'initial_adapter_sha256':state_hash(adapter_state(model)),'baseline_heldout':evaluate(model,tokenizer),
               'resume_count':0,'training_seconds_shared_cpu':0.0}
    def save():
        atomic_save(checkpoint,{'schema':'rlvr-checkpoint/v1','sources':source,'frozen_sha256':frozen_before,
             'adapter':adapter_state(model),'optimizer':optimizer.state_dict(),'torch_rng':torch.get_rng_state(),'state':state})
    while state['round_index']<PROTOCOL['rollout_rounds']:
        start=time.perf_counter()
        if state['active_batch'] is None:
            state['active_batch']=collect(model,tokenizer,state['round_index']);state['epoch']=0
            batch=state['active_batch'];state['batches'].append({k:copy.deepcopy(v) for k,v in batch.items() if k!='old_adapter'})
            print(json.dumps({'round':batch['round'],'rewards':[r['reward'] for r in batch['rows']],'zero_variance':batch['zero_variance']}),flush=True)
        batch=state['active_batch'];record=optimize(model,optimizer,batch);state['epoch']+=1;state['updates']+=1
        record.update({'round':batch['round'],'epoch':state['epoch'],'update':state['updates']});state['update_records'].append(record)
        if state['epoch']==PROTOCOL['epochs_per_rollout']:state['round_index']+=1;state['active_batch']=None;state['epoch']=0
        state['training_seconds_shared_cpu']+=time.perf_counter()-start;save()
        print(json.dumps({'update':state['updates'],'loss':record['loss_before'],'grad_norm':record['gradient_norm_before_clip'],'delta':record['parameter_delta_l2']}),flush=True)
        if args.crash_after_updates==state['updates']:os._exit(75)
    final=evaluate(model,tokenizer);frozen_after=frozen_hash(model)
    if frozen_before!=frozen_after:raise AssertionError('reference_base_changed')
    trainable_state=adapter_state(model);changed=state_hash(trainable_state)!=state['initial_adapter_sha256'];rss=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    if platform.system()!='Darwin':rss*=1024
    public={k:v for k,v in state.items() if k!='active_batch'}
    report={'schema':'rlvr-real-run/v1','protocol':PROTOCOL,'sources_sha256':source,'model_revision':REVISION,
            'model_weights_sha256':manifest['files']['model.safetensors']['sha256'],'tokenizer_sha256':manifest['files']['tokenizer.json']['sha256'],
            **public,'final_heldout':final,'trainable_parameters':sum(p.numel() for p in params),'base_frozen_sha256':frozen_before,
            'frozen_reference_unchanged':True,'parameters_changed':changed,'final_adapter_sha256':state_hash(trainable_state),
            'zero_variance_groups':sum(b['zero_variance'] for b in state['batches']),'rollout_responses':sum(len(b['rows']) for b in state['batches']),
            'rollout_tokens':sum(len(r['completion_ids']) for b in state['batches'] for r in b['rows']),
            'peak_process_rss_bytes':rss,'rss_scope':'process high-water incl loading, CPU tensors, optimizer, eval; not GPU allocation'}
    (args.output/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');save()

if __name__=='__main__':main()
