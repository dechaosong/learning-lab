"""Actual pretrained-policy DPO with frozen, identity-bound reference token logs."""
import argparse
import copy
import importlib.util
from importlib.metadata import version
import json
from pathlib import Path
import time
import torch
from peft import LoraConfig,get_peft_model
from common import HERE,PROTOCOL,digest,file_hash,output,sources,tensor_hash
from data import DPO_ROWS,RETENTION,split_check
from oracle import strict_correct,retention_correct

# Read-only reuse of the already audited fixed local model loader. No RLVR file is modified.
MODEL_SOURCE=HERE.parent/'rlvr/model.py'
spec=importlib.util.spec_from_file_location('preference_pinned_model',MODEL_SOURCE);pinned=importlib.util.module_from_spec(spec);spec.loader.exec_module(pinned)

def encode_pair(tokenizer,row):
    messages=[{'role':'user','content':row['prompt']}]
    prompt=tokenizer.apply_chat_template(messages,tokenize=True,add_generation_prompt=True)
    result={'id':row['id'],'split':row['split'],'prompt':row['prompt'],'prompt_ids':prompt}
    for side in ['chosen','rejected']:
        full=tokenizer.apply_chat_template(messages+[{'role':'assistant','content':row[side]}],tokenize=True,add_generation_prompt=False)
        if full[:len(prompt)]!=prompt:raise ValueError('template_prefix_mismatch')
        tail=full[len(prompt):]
        if tokenizer.eos_token_id not in tail:raise ValueError('missing_response_eos')
        response=tail[:tail.index(tokenizer.eos_token_id)+1] # Event ends at generated EOS; template separator newline is not part of y.
        if len(prompt)+len(response)>PROTOCOL['dpo']['max_total_tokens']:raise ValueError('sequence_budget_exceeded')
        result[side]={'text':row[side],'completion_ids':response,'full_ids':prompt+response,
                      'response_mask':[0]*len(prompt)+[1]*len(response)}
    return result

def batch_logps(model,encoded,pad_id):
    flat=[(row,side) for row in encoded for side in ['chosen','rejected']];width=max(len(row[side]['full_ids']) for row,side in flat)
    ids=torch.full((len(flat),width),pad_id,dtype=torch.long);attention=torch.zeros_like(ids);mask=torch.zeros_like(ids)
    for i,(row,side) in enumerate(flat):
        seq=row[side];n=len(seq['full_ids']);ids[i,:n]=torch.tensor(seq['full_ids']);attention[i,:n]=1;mask[i,:n]=torch.tensor(seq['response_mask'])
    logits=model(input_ids=ids,attention_mask=attention,use_cache=False).logits[:,:-1]
    gathered=torch.log_softmax(logits,dim=-1).gather(-1,ids[:,1:].unsqueeze(-1)).squeeze(-1)
    valid=mask[:,1:].bool();sums=(gathered*valid).sum(-1);logs=[gathered[i][valid[i]] for i in range(len(flat))]
    return sums.reshape(len(encoded),2),logs,{'shape':list(ids.shape),'attention_mask':attention.tolist(),'response_mask':mask.tolist(),
               'effective_response_tokens':int(valid.sum()),'padding_tokens':int((attention==0).sum())}

def cache_binding(tokenizer,manifest,encoded):
    return {'schema':'dpo-reference-binding/v1','model_revision':pinned.REVISION,'weights_sha256':manifest['files']['model.safetensors']['sha256'],
            'tokenizer_sha256':manifest['files']['tokenizer.json']['sha256'],'chat_template_sha256':digest(tokenizer.chat_template),
            'encoded_rows_sha256':digest(encoded),'reference':'pinned base; adapters disabled','padding':'right, attention0 and response_mask0',
            'event':'completion through first EOS; excludes prompt,padding,and post-EOS template separator',
            'dtype':'float32','attention':'eager','transformers':version('transformers'),'torch':version('torch'),'peft':version('peft'),
            'shared_loader_sha256':file_hash(MODEL_SOURCE),'max_total_tokens':PROTOCOL['dpo']['max_total_tokens']}

def validate_cache(cache,expected):
    if cache['binding']!=expected or cache['binding_sha256']!=digest(expected):raise ValueError('reference_cache_binding_mismatch')
    if cache['values_sha256']!=digest(cache['token_logps']):raise ValueError('reference_cache_values_mismatch')
    return cache

def objective(sums,reference,beta):return torch.nn.functional.softplus(-beta*((sums[:,0]-reference[:,0])-(sums[:,1]-reference[:,1]))).mean()

def evaluate(model,rows,encoded,cache,pad):
    records=[]
    with torch.no_grad():
        for row,e in zip(rows,encoded):
            sums,logs,_=batch_logps(model,[e],pad);ref=cache['token_logps'][row['id']];refsum=torch.tensor([[sum(ref['chosen']),sum(ref['rejected'])]])
            delta=float((sums[0,0]-refsum[0,0])-(sums[0,1]-refsum[0,1]))
            records.append({'id':row['id'],'split':row['split'],'chosen_logps':logs[0].tolist(),'rejected_logps':logs[1].tolist(),
              'reference_chosen_logps':ref['chosen'],'reference_rejected_logps':ref['rejected'],'delta':delta,
              'loss':float(objective(sums,refsum,PROTOCOL['dpo']['beta'])),'chosen_higher_absolute_probability':bool(sums[0,0]>sums[0,1])})
    return {s:{'pairs':len([r for r in records if r['split']==s]),'mean_loss':sum(r['loss'] for r in records if r['split']==s)/len([r for r in records if r['split']==s]),
               'records':[r for r in records if r['split']==s]} for s in ['train','validation','test']}

def generate(model,tokenizer):
    rows=[r for r in DPO_ROWS if r['split']=='test']+RETENTION;records=[]
    with torch.no_grad():
        for row in rows:
            prompt=tokenizer.apply_chat_template([{'role':'user','content':row['prompt']}],tokenize=True,add_generation_prompt=True);x=torch.tensor([prompt])
            ids=model.generate(input_ids=x,attention_mask=torch.ones_like(x),max_new_tokens=8,do_sample=False,
                pad_token_id=tokenizer.eos_token_id,eos_token_id=tokenizer.eos_token_id,use_cache=True)[0,len(prompt):].tolist()
            text=tokenizer.decode(ids,skip_special_tokens=True);is_retention=row['id'].startswith('K')
            records.append({'id':row['id'],'prompt':row['prompt'],'completion_ids':ids,'text':text,'kind':'retention' if is_retention else 'test',
                'correct':retention_correct(row['id'],text) if is_retention else strict_correct(row['id'],text),'stop':'eos' if ids[-1]==tokenizer.eos_token_id else 'length_limit'})
    return {'test_correct':sum(r['correct'] for r in records if r['kind']=='test'),'test_total':4,
            'retention_correct':sum(r['correct'] for r in records if r['kind']=='retention'),'retention_total':2,'records':records}

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--output',type=Path,required=True);args=parser.parse_args();out=output(args.output)
    split_check(DPO_ROWS);torch.manual_seed(PROTOCOL['dpo']['seed']);model,tokenizer,manifest=pinned.load();encoded=[encode_pair(tokenizer,r) for r in DPO_ROWS]
    binding=cache_binding(tokenizer,manifest,encoded);logs={}
    with torch.no_grad():
        for row,e in zip(DPO_ROWS,encoded):
            _,values,_=batch_logps(model,[e],tokenizer.eos_token_id);logs[row['id']]={'chosen':values[0].tolist(),'rejected':values[1].tolist()}
    cache={'schema':'dpo-reference-cache/v1','binding':binding,'binding_sha256':digest(binding),'token_logps':logs,'values_sha256':digest(logs)}
    (out/'reference-cache.json').write_text(json.dumps(cache,indent=2)+'\n');validate_cache(json.loads((out/'reference-cache.json').read_text()),binding)
    cfg=PROTOCOL['dpo'];model=get_peft_model(model,LoraConfig(task_type='CAUSAL_LM',r=cfg['lora_rank'],lora_alpha=cfg['lora_alpha'],lora_dropout=0,target_modules=cfg['lora_targets'],bias='none'));model.eval()
    params=[p for p in model.parameters() if p.requires_grad];initial={n:p.detach().clone() for n,p in model.named_parameters() if p.requires_grad};base_before=pinned.frozen_hash(model)
    def restore():
        with torch.no_grad():
            for n,p in model.named_parameters():
                if n in initial:p.copy_(initial[n])
    baseline=evaluate(model,DPO_ROWS,encoded,cache,tokenizer.eos_token_id);baseline_generation=generate(model,tokenizer)
    train_encoded=[e for e in encoded if e['split']=='train'];reference=torch.tensor([[sum(logs[e['id']]['chosen']),sum(logs[e['id']]['rejected'])] for e in train_encoded]);trials=[]
    for index,lr in enumerate(cfg['learning_rates']):
        restore();opt=torch.optim.AdamW(params,lr=lr,weight_decay=0,foreach=False);history=[];start=time.perf_counter()
        for step in range(cfg['steps']):
            validate_cache(cache,binding);opt.zero_grad(set_to_none=True);sums,values,masks=batch_logps(model,train_encoded,tokenizer.eos_token_id)
            loss=objective(sums,reference,cfg['beta']);loss.backward();norm=float(torch.nn.utils.clip_grad_norm_(params,1));before={n:p.detach().clone() for n,p in model.named_parameters() if p.requires_grad};opt.step()
            delta=float(torch.sqrt(sum((p.detach()-before[n]).double().pow(2).sum() for n,p in model.named_parameters() if p.requires_grad)))
            history.append({'step':step+1,'loss_before':float(loss.detach()),'policy_token_logps':[v.detach().tolist() for v in values],
                            'gradient_norm_before_clip':norm,'parameter_delta_l2':delta,'batch_masks':masks})
        result=evaluate(model,DPO_ROWS,encoded,cache,tokenizer.eos_token_id);generation=generate(model,tokenizer);base_after=pinned.frozen_hash(model)
        if base_before!=base_after:raise AssertionError('frozen_reference_changed')
        with model.disable_adapter(),torch.no_grad():
            _,check_logs,_=batch_logps(model,[encoded[0]],tokenizer.eos_token_id)
        reference_error=max(abs(a-b) for side,values in zip(['chosen','rejected'],check_logs) for a,b in zip(values.tolist(),logs[encoded[0]['id']][side]))
        if reference_error>1e-6:raise AssertionError('reference_cache_recompute_mismatch')
        adapter={n:p.detach().clone() for n,p in model.named_parameters() if p.requires_grad}
        result.update({'candidate':index,'lr':lr,'steps':cfg['steps'],'history':history,'generation':generation,'elapsed_shared_cpu_seconds':time.perf_counter()-start,
                       'initial_adapter_sha256':tensor_hash(initial),'final_adapter_sha256':tensor_hash(adapter),'frozen_reference_unchanged':True,'reference_recompute_max_abs':reference_error})
        torch.save({'schema':'dpo-adapter/v1','adapter':adapter,'optimizer':opt.state_dict(),'protocol':PROTOCOL,'reference_binding':binding},out/f'candidate-{index}.pt');trials.append(result)
    selected=min(range(len(trials)),key=lambda i:trials[i]['validation']['mean_loss']);faults={}
    for name in ['tokenizer_sha256','chat_template_sha256','weights_sha256','encoded_rows_sha256','event','padding']:
        bad=copy.deepcopy(binding);bad[name]='changed'
        try:validate_cache(cache,bad);faults[name]=False
        except ValueError:faults[name]=True
    report={'schema':'pretrained-dpo-run/v1','protocol':cfg,'sources_sha256':sources(['protocol.json','dpo.py','data.py','oracle.py','common.py']),
            'shared_loader_sha256':file_hash(MODEL_SOURCE),'reference_binding':binding,'reference_cache_values_sha256':cache['values_sha256'],
            'reference_base_sha256':base_before,'parameters_trainable':sum(p.numel() for p in params),'data':DPO_ROWS,'encoded':encoded,
            'baseline':baseline,'baseline_generation':baseline_generation,'trials':trials,'selected_candidate':selected,'cache_fault_rejections':faults,
            'scope':'actual offline DPO on fixed authored pairs; generated outputs only evaluate, no online RL, no explicit RM, no external API'}
    (out/'report.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'selected':selected,'results':[{'lr':r['lr'],'train_loss':r['train']['mean_loss'],'test_correct':r['generation']['test_correct']} for r in trials]}))

if __name__=='__main__':main()
