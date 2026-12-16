"""No model needed: independently recompute the saved real rollout objectives."""
import argparse
import hashlib
import json
import math
from pathlib import Path
from oracle import group_advantages,objective,correct

def audit_report(report):
    checks=[];max_loss_error=0;max_advantage_error=0;clip_count=0
    if report['schema']!='rlvr-real-run/v1':raise ValueError('schema_mismatch')
    batches={b['round']:b for b in report['batches']}
    if len(batches)!=report['protocol']['rollout_rounds']:raise ValueError('round_count_mismatch')
    if len(report['update_records'])!=report['protocol']['rollout_rounds']*report['protocol']['epochs_per_rollout']:raise ValueError('update_count_mismatch')
    for batch in batches.values():
        if len(batch['rows'])!=report['protocol']['group_size']:raise ValueError('group_size_mismatch')
        stats=group_advantages([row['reward'] for row in batch['rows']])
        for row,a in zip(batch['rows'],stats['advantages']):
            if not all(math.isfinite(x) for x in row['old_logps']+row['reference_logps']+[row['advantage']]):raise ValueError('nonfinite_log')
            max_advantage_error=max(max_advantage_error,abs(a-row['advantage']))
            if len(row['completion_ids'])!=len(row['old_logps']) or row['response_mask']!=[1]*len(row['completion_ids']):raise ValueError('response_mask_mismatch')
            if row['independent_correct']!=correct(batch['task_id'],row['text']):raise ValueError('oracle_flag_mismatch')
        if stats['zero_variance']!=batch['zero_variance']:raise ValueError('zero_variance_mismatch')
    for update in report['update_records']:
        batch=batches[update['round']]
        for key in ['current_logps_before','current_logps_after']:
            if len(update[key])!=len(batch['rows']):raise ValueError('response_count_mismatch')
            if not all(math.isfinite(x) for logs in update[key] for x in logs):raise ValueError('nonfinite_log')
        if not math.isfinite(update['loss_before']):raise ValueError('nonfinite_loss')
        value=objective(batch['rows'],update['current_logps_before'],report['protocol']['ratio_clip_epsilon'],report['protocol']['reference_beta'])
        error=abs(value['loss']-update['loss_before']);max_loss_error=max(max_loss_error,error)
        after=objective(batch['rows'],update['current_logps_after'],report['protocol']['ratio_clip_epsilon'],report['protocol']['reference_beta'])
        clip_count+=after['clipped_tokens']
        if update['old_adapter_sha256']!=batch['old_adapter_sha256']:raise ValueError('old_changed_between_epochs')
        checks.append({'update':update['update'],'recomputed_loss':value['loss'],'recorded_loss':update['loss_before'],
                       'absolute_error':error,'after_sampled_k3':after['sampled_k3'],'after_ratio_range':[after['ratio_min'],after['ratio_max']],
                       'after_clipped_tokens':after['clipped_tokens'],'parameter_delta_l2':update['parameter_delta_l2']})
    for split in ['baseline_heldout','final_heldout']:
        actual=sum(correct(row['task_id'],row['text']) for row in report[split]['records'])
        if actual!=report[split]['correct']:raise ValueError('evaluation_count_mismatch')
    passed=max_loss_error<1e-5 and max_advantage_error<1e-6 and report['frozen_reference_unchanged'] and report['parameters_changed']
    return {'schema':'rlvr-independent-audit/v1','passed':passed,'updates':checks,'max_loss_error':max_loss_error,
            'max_advantage_error':max_advantage_error,'after_clipped_token_observations':clip_count,
            'scope':'recomputation of recorded real model logs; no new model training or generalization proof'}
def main():
    parser=argparse.ArgumentParser();source=parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--run',type=Path);source.add_argument('--report',type=Path)
    parser.add_argument('--compare',type=Path);parser.add_argument('--output',type=Path,required=True);args=parser.parse_args()
    report=json.loads((args.report or args.run/'report.json').read_text());result=audit_report(report)
    if args.compare:
        other=json.loads((args.compare/'report.json').read_text())
        keys=['final_adapter_sha256','batches','update_records','final_heldout','rollout_tokens','zero_variance_groups']
        result['fresh_process_comparison']={key:report[key]==other[key] for key in keys}
        result['passed']&=all(result['fresh_process_comparison'].values())
    args.output.parent.mkdir(parents=True,exist_ok=True)
    with args.output.open('x') as handle:json.dump(result,handle,ensure_ascii=False,indent=2);handle.write('\n')
    print(json.dumps({'passed':result['passed'],'max_loss_error':result['max_loss_error']}))
    if not result['passed']:raise SystemExit(1)
if __name__=='__main__':main()
