"""Two actual model runs on all twelve fixed tasks, then non-sampling execution replay."""
import argparse
import json
from pathlib import Path
import time
from contracts import SOURCE,TASKS,PROTOCOL,bindings
from model_controller import ModelController
from replay import Replay
from runner import run

def summarize(rows):
    total=len(rows);correct=[r for r in rows if r['grade']['correct']];refusals=sum(r['result']['kind'] in ['conflict','insufficient'] for r in correct)
    return {'total':total,'deliveries':len(correct)-refusals,'safe_refusals':refusals,'failures':total-len(correct),
            'intent_correct':sum(r.get('intent_correct',False) for r in rows),'model_calls':sum(len(r['responses']) for r in rows),
            'tool_calls':sum(r['calls'] for r in rows),'mean_points_all_tasks':sum(r['points'] for r in rows)/total}

def main():
    p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);args=p.parse_args();args.output.mkdir(parents=True,exist_ok=False)
    controller=ModelController();repetitions=[];start=time.perf_counter()
    for repetition in range(PROTOCOL['repetitions']):
        rows=[]
        for task_id in TASKS:
            r=run(args.output/f'actual-{repetition}-{task_id}',task_id,controller);rows.append(r)
            print(json.dumps({'repetition':repetition,'task':task_id,'intent':r.get('intent_correct'),'correct':r['grade']['correct'],'stop':r['stop']}),flush=True)
        repetitions.append({'repetition':repetition,'summary':summarize(rows),'rows':rows})
    replay_rows=[]
    for original in repetitions[0]['rows']:
        r=run(args.output/('replay-'+original['task_id']),original['task_id'],Replay(original['responses']))
        replay_rows.append({'task':r['task_id'],'same_raw_responses':r['responses']==original['responses'],'same_ledger':r['ledger']==original['ledger'],
                            'same_result':r['result']==original['result'],'same_grade':r['grade']==original['grade']})
    if not all(all(value for key,value in r.items() if key!='task') for r in replay_rows):raise AssertionError('replay_difference')
    report={'schema':'p03-real-controller-suite/v1','protocol':PROTOCOL,'bindings':bindings(),
            'model_weights_sha256':controller.manifest['files']['model.safetensors']['sha256'],'tokenizer_sha256':controller.manifest['files']['tokenizer.json']['sha256'],
            'repetitions':repetitions,'replay':replay_rows,'legacy_rule_baseline':SOURCE['rule_baseline'],
            'elapsed_seconds_shared_cpu':time.perf_counter()-start,'scope':'constrained-menu model decisions plus host-owned dependencies/ranking; not unrestricted language planning or external service authentication'}
    (args.output/'report.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps([r['summary'] for r in repetitions]))
if __name__=='__main__':main()
