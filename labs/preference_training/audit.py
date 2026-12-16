"""Standard-library checks independent of both neural training implementations."""
import argparse
import json
import math
from pathlib import Path
import re
from oracle import bt,dpo,content_correct,strict_correct,retention_correct

def arithmetic_content(identity,text):
    # Explicit post-hoc diagnostic only; not the frozen integer-only selection/evaluation metric.
    expected={'DH1':(1,2,3),'DH2':(4,3,7),'DH3':(2,2,4),'DH4':(1,5,6)}[identity]
    if text.strip()==str(expected[2]):return True
    match=re.fullmatch(r'([0-9]+) \+ ([0-9]+) = ([0-9]+)',text.strip())
    return bool(match and tuple(map(int,match.groups()))==expected)

def audit(rm,policy):
    rm_error=0;dpo_error=0;step_error=0;details=[]
    if len(rm['trials'])!=2 or len(policy['trials'])!=2:raise ValueError('missing_candidate')
    for t in rm['trials']:
        if not t['representation_changed'] or not t['head_changed']:raise ValueError('neural_parameters_unchanged')
        for split in ['train','validation','test']:
            for r in t[split]['records']:
                rm_error=max(rm_error,abs(bt(r['chosen_score'],r['rejected_score'])['loss']-r['loss']))
                side='chosen' if r['chosen_score']>r['rejected_score'] else 'rejected' if r['chosen_score']<r['rejected_score'] else None
                if r['selected_content_correct']!=bool(side and content_correct(r['id'],r[side])):raise ValueError('rm_oracle_mismatch')
    encoded={e['id']:e for e in policy['encoded']};reference={r['id']:r for s in policy['baseline'].values() for r in s['records']}
    for t in policy['trials']:
        if t['initial_adapter_sha256']==t['final_adapter_sha256'] or not t['frozen_reference_unchanged']:raise ValueError('policy_state_mismatch')
        for split in ['train','validation','test']:
            for r in t[split]['records']:
                value=dpo(r['chosen_logps'],r['rejected_logps'],r['reference_chosen_logps'],r['reference_rejected_logps'],policy['protocol']['beta'])
                dpo_error=max(dpo_error,abs(value['loss']-r['loss']))
        train=[e for e in policy['encoded'] if e['split']=='train']
        if len(t['history'])!=policy['protocol']['steps']:raise ValueError('step_count_mismatch')
        for step in t['history']:
            values=step['policy_token_logps'];masks=step['batch_masks']
            if len(values)!=2*len(train) or len(masks['response_mask'])!=len(values):raise ValueError('batch_count_mismatch')
            losses=[]
            for i,e in enumerate(train):
                for j,side in enumerate(['chosen','rejected']):
                    original=e[side]['response_mask'];padded=masks['response_mask'][2*i+j];attention=masks['attention_mask'][2*i+j]
                    if padded[:len(original)]!=original or any(padded[len(original):]) or attention!=[1]*len(original)+[0]*(len(attention)-len(original)):raise ValueError('response_mask_mismatch')
                    if len(values[2*i+j])!=len(e[side]['completion_ids']) or not all(math.isfinite(x) for x in values[2*i+j]):raise ValueError('token_log_mismatch')
                ref=reference[e['id']];losses.append(dpo(values[2*i],values[2*i+1],ref['reference_chosen_logps'],ref['reference_rejected_logps'],policy['protocol']['beta'])['loss'])
            step_error=max(step_error,abs(sum(losses)/len(losses)-step['loss_before']))
        generated=t['generation']['records'];strict=sum(strict_correct(r['id'],r['text']) for r in generated if r['kind']=='test')
        if strict!=t['generation']['test_correct']:raise ValueError('generation_oracle_mismatch')
        details.append({'candidate':t['candidate'],'strict_integer_correct':strict,'arithmetic_content_correct_posthoc':sum(arithmetic_content(r['id'],r['text']) for r in generated if r['kind']=='test'),
                        'generation_unchanged_from_baseline':generated==policy['baseline_generation']['records']})
    selections={'rm':rm['selected_candidate']==min(range(2),key=lambda i:rm['trials'][i]['validation']['mean_loss']),
                'dpo':policy['selected_candidate']==min(range(2),key=lambda i:policy['trials'][i]['validation']['mean_loss'])}
    passed=rm_error<1e-10 and dpo_error<1e-6 and step_error<1e-6 and all(selections.values()) and all(policy['cache_fault_rejections'].values())
    return {'schema':'preference-independent-audit/v1','passed':passed,'rm_loss_max_abs':rm_error,'dpo_pair_loss_max_abs':dpo_error,'dpo_training_loss_max_abs':step_error,
            'validation_only_selection':selections,'generated_diagnostics':details,
            'posthoc_scope':'Exact arithmetic equation diagnostic added after reading outputs; not used to train/select; frozen strict integer metric unchanged. Retention Paris sentence is factually correct but violates one-word format; incomplete sky response remains unverified.',
            'scope':'recompute saved real logs, pair loss, masks and independent labels; no new training or generalization inference'}

def main():
    p=argparse.ArgumentParser();p.add_argument('--run',type=Path,required=True);p.add_argument('--output',type=Path,required=True);args=p.parse_args()
    report=audit(json.loads((args.run/'rm/report.json').read_text()),json.loads((args.run/'dpo/report.json').read_text()))
    args.output.parent.mkdir(parents=True,exist_ok=True)
    with args.output.open('x') as handle:json.dump(report,handle,indent=2);handle.write('\n')
    print(json.dumps(report));raise SystemExit(0 if report['passed'] else 1)
if __name__=='__main__':main()
