"""Independent process contexts and fair concurrent baselines, all rule-based."""
import json
import hashlib
from pathlib import Path
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from collaboration_worker import perform

WORLD={'price':{'version':2,'value':2800},'stock':{'version':2,'value':5},'shipping':{'version':2,'value':600}}
def assignments(fault='none'):
    fields=['price','stock','shipping'] if fault!='omitted' else ['price','shipping']
    rows=[{'task_id':'collab-v1','role':'worker-'+field,'field':field,'source':dict(WORLD[field]),'allowed_fields':[field]} for field in fields]
    if fault=='stale':next(r for r in rows if r['field']=='shipping')['source']={'version':1,'value':500}
    if fault=='duplicate':rows.append(dict(rows[0]))
    if fault=='worker_error':next(r for r in rows if r['field']=='stock')['allowed_fields']=[]
    return rows
def isolated(context):
    proc=subprocess.run([sys.executable,str(Path(__file__).with_name('collaboration_worker.py'))],input=json.dumps(context),text=True,capture_output=True,check=False,timeout=10)
    result=json.loads(proc.stdout)
    if proc.returncode:return {'task_id':context['task_id'],'field':context['field'],'role':context['role'],'error':result.get('error','worker_failed'),
                              'exit_code':proc.returncode,'worker_pid':result.get('worker_pid'),'visible_context':context,'tool_calls':0}
    return result
def merge(receipts,guard=True):
    selected={};errors=[]
    for row in receipts:
        if 'error' in row:errors.append('worker_failed:'+row['field']);continue
        if guard and (row['task_id']!='collab-v1' or row['version']!=2):errors.append('task_or_version_mismatch');continue
        if row['field'] in selected:
            if guard:errors.append('duplicate_assignment');continue
        selected[row['field']]=row
    missing=sorted(set(WORLD)-set(selected))
    if errors or missing:return {'status':'blocked','errors':errors,'missing':missing,'total_fen':None}
    price=selected['price']['value'];stock=selected['stock']['value'];shipping=selected['shipping']['value'];total=price*2+shipping
    return {'status':'answer' if stock>=2 and total<=7000 else 'no_feasible','errors':[],'missing':[],'total_fen':total}
def oracle(result,receipts):
    expected={'price':2800,'stock':5,'shipping':600}
    return result['status']=='answer' and result['total_fen']==6200 and all(any(r['field']==field and r.get('version')==2 and r.get('value')==value for r in receipts) for field,value in expected.items())
def run(mode='single_concurrent',fault='none',guard=True,slots=2,tool_budget=4):
    work=assignments(fault)
    if len(work)>tool_budget:raise ValueError('assignment_budget_exhausted')
    start=time.perf_counter()
    # Same two worker slots for all three concurrent modes. Isolated mode adds IPC/context overhead.
    with ThreadPoolExecutor(max_workers=slots) as pool:receipts=list(pool.map(isolated if mode=='isolated_roles' else perform,work))
    merged=merge(receipts,guard);elapsed=time.perf_counter()-start
    return {'mode':mode,'fault':fault,'guard':guard,'slots':slots,'tool_budget':tool_budget,'assignments':work,'receipts':receipts,
            'result':merged,'task_pass':oracle(merged,receipts),'tool_calls':sum(r['tool_calls'] for r in receipts),'assignment_messages':len(work) if mode=='isolated_roles' else 0,
            'result_messages':len(receipts) if mode=='isolated_roles' else 0,'independent_worker_processes':len({r['worker_pid'] for r in receipts}) if mode=='isolated_roles' else 0,
            'wall_seconds_measured':elapsed,'business_writes':0}
def experiment():
    rows=[run(mode) for mode in ['single_concurrent','fixed_workflow','isolated_roles']]
    rows.extend(run('isolated_roles',fault) for fault in ['omitted','stale','duplicate','worker_error'])
    rows.append(run('isolated_roles','stale',guard=False))
    return {'unit':'G.09','task':'two units, budget 7000 fen including shipping, current version 2',
            'system_sources_sha256':{name:hashlib.sha256(Path(__file__).with_name(name).read_bytes()).hexdigest() for name in ['collaboration.py','collaboration_worker.py']},
            'controller':'deterministic independent processes, not LLM agents','rows':rows,
            'timing_scope':'actual local scheduling + work + IPC; no artificial latency and no model/network speedup claim',
            'model_usage':None,'scope':'single concurrent and fixed workflow intentionally share same dispatch to control for parallelism'}
