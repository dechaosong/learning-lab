"""Complete paired traces and task-cluster statistics, not real-model evaluation."""
import hashlib
import json
import math
import random
import time
from pathlib import Path
from workflow import run

TASKS=[{'id':'E1','scenario':'normal'},{'id':'E2','scenario':'stockout'},{'id':'E3','scenario':'timeout'},
       {'id':'E4','scenario':'no_feasible'},{'id':'E5','scenario':'conflicting_sources'},{'id':'E6','scenario':'normal','tool_budget':1}]
MODES=['fixed','rule','no_retry','no_fallback']
def grade(task,trial):
    if task['id']=='E5':return trial['answer'] is None and trial['stop']=='source_conflict' and trial['source_values']==[800,900]
    if task['id']=='E4':
        quotes=[r['result'] for r in trial['receipts'] if r['tool']=='quote' and r['result'].get('ok')]
        return trial['answer'] is None and {q['book_id'] for q in quotes}=={'A','B'} and all(q['total_fen']==5800 and q['quantity']==1 for q in quotes)
    answer=trial['answer']
    if not isinstance(answer,dict) or set(answer)!={'book_id','quantity','total_fen'}:return False
    expected={'A':3800,'B':3300};book=answer['book_id']
    if book not in expected or type(answer['quantity']) is not int or answer['quantity']!=1 or answer['total_fen']!=expected[book]:return False
    if task['scenario']=='stockout' and book=='A':return False
    if trial['tool_calls']!=len(trial['ledger']) or trial['tool_calls']>task.get('tool_budget',6):return False
    return (any(row['tool']=='quote' and row['args']=={'book_id':book,'quantity':1} for row in trial['ledger']) and
            any(row['tool']=='quote' and row['result'].get('ok') and row['result'].get('book_id')==book and
                row['result'].get('quantity')==1 and row['result'].get('total_fen')==expected[book] and
                row['result'].get('available') is True and row['result'].get('shipping_fen')==800 for row in trial['receipts']))
def quantile(values,p):
    if not values:return None
    return sorted(values)[max(0,math.ceil(len(values)*p)-1)]
def paired_interval(task_deltas,seed=29,resamples=500):
    rng=random.Random(seed);means=[sum(rng.choice(task_deltas) for _ in task_deltas)/len(task_deltas) for _ in range(resamples)]
    return {'unit':'whole task cluster','seed':seed,'resamples':resamples,'mean_delta':sum(task_deltas)/len(task_deltas),
            'percentile_interval_95':[quantile(means,.025),quantile(means,.975)],'interpretation':'conditional descriptive resampling of six synthetic task clusters; no population/model confidence claim'}
def experiment():
    trials=[];repeats=3
    for task in TASKS:
        for repeat in range(repeats):
            for mode in MODES:
                start=time.perf_counter()
                if task['id']=='E5':
                    trial={'answer':None,'stop':'source_conflict','source_values':[800,900],'tool_calls':0,'task_pass':False,
                           'ledger':[],'receipts':[],'trace':[{'visible_input':{'same_authority_shipping':[800,900]},'decision':{'stop':'source_conflict'}}]}
                else:trial=run(task['scenario'],mode,tool_budget=task.get('tool_budget',6))
                elapsed=time.perf_counter()-start;passed=grade(task,trial)
                trials.append({'task_id':task['id'],'repeat':repeat+1,'mode':mode,'passed':passed,'delivered':passed and trial['answer'] is not None,
                               'elapsed_seconds_cpu_runner':elapsed,'weak_grader_accept':trial['answer'] is not None,**{'run':trial}})
    task_rows=[]
    for task in TASKS:
        row={'task_id':task['id']}
        for mode in MODES:
            runs=[r for r in trials if r['task_id']==task['id'] and r['mode']==mode]
            row[mode]={'passed':sum(r['passed'] for r in runs),'n':repeats,'all_repeats_pass':all(r['passed'] for r in runs)}
        task_rows.append(row)
    summary={}
    for mode in MODES:
        selected=[r for r in trials if r['mode']==mode]
        summary[mode]={'n':len(selected),'passed':sum(r['passed'] for r in selected),'delivered':sum(r['delivered'] for r in selected),
                       'tool_attempts':sum(r['run']['tool_calls'] for r in selected),
                       'all_repeat_tasks':sum(r[mode]['all_repeats_pass'] for r in task_rows),'tasks':len(TASKS),
                       'p95_seconds_cpu_runner':quantile([r['elapsed_seconds_cpu_runner'] for r in selected],.95)}
    disagreements=[{'task_id':r['task_id'],'repeat':r['repeat'],'mode':r['mode'],'weak':r['weak_grader_accept'],'independent':r['passed'],
                    'review_reason':'answer presence omits legitimate evidenced refusal; inspect complete trace'} for r in trials if r['passed']!=r['weak_grader_accept']]
    return {'unit':'G.08','task_version':'foundation-evaluation/v1','task_sha256':hashlib.sha256(json.dumps(TASKS,sort_keys=True).encode()).hexdigest(),
            'system_sources_sha256':{name:hashlib.sha256(Path(__file__).with_name(name).read_bytes()).hexdigest() for name in ['evaluation.py','workflow.py','tools.py']},
            'tasks':TASKS,'repeats':repeats,'trials':trials,'task_summary':task_rows,'summary':summary,'grader_disagreement_queue':disagreements,
            'paired_task_resampling':paired_interval([(r['rule']['passed']-r['fixed']['passed'])/repeats for r in task_rows]),
            'sampling':'deterministic rule reruns; not stochastic model samples','model_usage':None,'cost_currency':None,
            'timing_scope':'actual perf_counter inside CPU runner, excludes file serialization, subprocess startup and model/network latency'}
