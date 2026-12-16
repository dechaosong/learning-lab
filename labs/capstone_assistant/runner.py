"""Persistent host: arbitrary legal tool order, durable read receipts, separate business oracle."""
import argparse
import copy
import json
import os
from pathlib import Path
import subprocess
import sys
from contracts import HERE,SOURCE,TASKS,PROFILES,REQUESTS,PROTOCOL,canonical,digest,parse,goal_key,action,validate,bindings
from oracle import check

def service(path,mode,body=None,drop=False):
    args=[sys.executable,str(HERE/'service.py'),'--db',str(path),'--mode',mode]+(['--drop-after-commit'] if drop else [])
    run=subprocess.run(args,input='' if body is None else canonical(body),capture_output=True,text=True,timeout=10)
    if run.returncode==76:raise ConnectionError('receipt_lost_after_commit')
    if run.returncode:raise ValueError('service_rejected:'+run.stderr.splitlines()[-1])
    return parse(run.stdout)
def save(path,state):
    temporary=path.with_suffix('.tmp');temporary.write_text(canonical(state)+'\n');temporary.replace(path)
def menu_for(state):
    tools={r['tool'] for r in state['observations']};catalog=next((r for r in state['observations'] if r['tool']=='catalog'),None)
    if state.get('terminal_kind') or 'policy' in tools and catalog and (not catalog['output']['items'] or 'details' in tools):return [{'action':'finish'}]
    allowed=[]
    for tool in ['policy','catalog','details']:
        if tool in tools or state['attempts'].get(tool,0)>=2 or tool=='details' and (not catalog or not catalog['output']['items']):continue
        allowed.append({'action':tool})
    return allowed
def context(state,stage):
    if stage=='intent':return {'stage':'intent','request':state['request_text']}
    return {'stage':'tool','goal':state['goal'],'accepted_tools':[r['tool'] for r in state['observations']],
            'last_errors':[e for e in state['errors'] if e!='receipt_lost_after_commit'][-2:],'remaining_calls':state['max_calls']-state['calls']}
def recommend(state):
    if state.get('terminal_kind'):return {'kind':state['terminal_kind']}
    obs={r['tool']:r for r in state['observations']};goal=state['goal'];rows=[];unknown=False
    if not obs['catalog']['output']['items']:return {'kind':'no_feasible'}
    details={r['id']:r for r in obs['details']['output']['items']}
    for c in obs['catalog']['output']['items']:
        d=details[c['id']]
        if c['publishedAt']>40 or c['knownAt']>40 or d['level']>goal['maxLevel']:continue
        if d['duration'] is None:unknown=True;continue
        if d['duration']>goal['maxMinutes']:continue
        score=c['popularity']/10 if not goal['preferences'] else 4*sum(tag in goal['preferences'] for tag in c['tags'])+2*(goal['maxLevel']-d['level'])+c['popularity']/10
        evidence=[{'field':key,'value':c[key] if tool=='catalog' else d[key],'operation_id':obs[tool]['operation_id']} for key,tool in [('tags','catalog'),('popularity','catalog'),('duration','details'),('level','details'),('creator','details')]]
        rows.append({'id':c['id'],'score':score,'creator':d['creator'],'evidence':evidence})
    if unknown:return {'kind':'insufficient'}
    result=[];used=set()
    for row in sorted(rows,key=lambda r:(-r['score'],r['id'])):
        if row['creator'] in used:continue
        used.add(row['creator']);result.append({k:v for k,v in row.items() if k!='creator'})
        if len(result)==goal['k']:break
    return {'kind':'recommend' if result else 'no_feasible','items':result}

def run(directory,task_id,controller,resume=False,crash_after_receipt=False,drop_receipt=False):
    directory=Path(directory);checkpoint=directory/'checkpoint.json';db=directory/'service.sqlite';task=TASKS[task_id]
    if not resume:directory.mkdir(parents=True,exist_ok=False)
    health=service(db,'health')
    if resume:
        state=parse(checkpoint.read_text())
        if state['bindings']!=bindings() or state['task_id']!=task_id:raise ValueError('checkpoint_identity_changed')
        if health['storage_id']!=state['storage_id']:raise ValueError('original_service_ledger_required')
        if hasattr(controller,'cursor'):controller.cursor=len(state['responses'])
    else:
        state={'schema':'p03-model-checkpoint/v1','task_id':task_id,'request_text':REQUESTS[goal_key(task)],'bindings':bindings(),
           'storage_id':health['storage_id'],'goal':None,'responses':[],'observations':[],'attempts':{},'calls':0,'points':0,
           'max_calls':task['maxCalls'],'max_points':task['maxPoints'],'pending':None,'errors':[],'done':False,'result':None,'grade':None,'repair_used':False}
        save(checkpoint,state)
    while not state['done']:
        if state['pending']:
            pending=state['pending'];a=pending['action']
            try:wire=service(db,'execute',pending,drop_receipt)
            except ConnectionError:
                state['unknown']=True;state['errors'].append('receipt_lost_after_commit');save(checkpoint,state);raise
            if crash_after_receipt:os._exit(75)
            actual=service(db,'receipt',{'key':pending['key']})
            if wire!=actual:state['errors'].append('wire_receipt_mismatch_repaired_from_ledger');wire=actual
            state['pending']=None;state['unknown']=False;state['attempts'][a['tool']]=wire['attempt'];o=wire['output']
            if not o.get('ok'):state['errors'].append(o['error'])
            elif o.get('version')!=SOURCE['identities'][a['tool']] or o.get('at')!=40:state['errors'].append('stale_observation')
            else:
                state['observations'].append(wire)
                if a['tool']=='policy' and len({d['creatorCap'] for d in o['docs']})>1:state['terminal_kind']='conflict'
            save(checkpoint,state);continue
        stage='intent' if state['goal'] is None else 'tool'
        menu=[{'goal':key} for key in PROFILES] if stage=='intent' else menu_for(state)
        if len(state['responses'])>=PROTOCOL['max_model_calls'] or not menu:state['done']=True;state['stop']='model_or_attempt_budget';break
        record=controller.choose(context(state,stage),menu);candidate=parse(record['raw'])
        if candidate not in menu:state['done']=True;state['stop']='invalid_model_action';break
        state['responses'].append(record)
        if stage=='intent':
            state['goal']=copy.deepcopy(PROFILES[candidate['goal']]);state['intent_correct']=state['goal']==task['goal']
            if not state['intent_correct']:state['done']=True;state['stop']='intent_mismatch'
            save(checkpoint,state);continue
        if candidate['action']=='finish':
            result=recommend(state)
            if task['fault']=='bad-candidate' and not state['repair_used'] and result.get('items'):
                result['items'][0]['id']='LC-H';state['repair_used']=True
            verdict=check(task_id,result,state['observations'],service(db,'ledger'))
            if not verdict['correct'] and state['repair_used'] and not state.get('candidate_repaired'):
                state['errors'].append('candidate_rejected_by_independent_oracle');state['candidate_repaired']=True;save(checkpoint,state);continue
            state['result']=result;state['grade']=verdict;state['done']=True;state['stop']='finished';save(checkpoint,state);break
        a=validate(action(candidate['action'],task,state['observations']),task);cost=PROTOCOL['tool_cost'][a['tool']]+1
        if state['calls']>=state['max_calls'] or state['points']+cost>state['max_points']:state['done']=True;state['stop']='tool_budget';break
        state['calls']+=1;state['points']+=cost;state['pending']={'key':task_id+':call-'+str(state['calls']),'task':task_id,'action':a};save(checkpoint,state)
    if state['grade'] is None:state['grade']=check(task_id,state['result'],state['observations'],service(db,'ledger'))
    save(checkpoint,state);report={k:v for k,v in state.items() if k not in ['storage_id']};report['ledger']=service(db,'ledger');report['controller']=controller.name
    (directory/'report.json').write_text(json.dumps(report,indent=2)+'\n');return report

def main():
    p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);p.add_argument('--task',default='Q01');p.add_argument('--recording',type=Path,required=True);p.add_argument('--resume',action='store_true');p.add_argument('--crash-after-receipt',action='store_true');p.add_argument('--drop-receipt',action='store_true');args=p.parse_args()
    # Replay imports no model or torch; the saved response sequence is never resampled.
    from replay import Replay
    records=json.loads(args.recording.read_text())['responses'];r=run(args.output,args.task,Replay(records),args.resume,args.crash_after_receipt,args.drop_receipt);print(canonical({'stop':r['stop'],'correct':r['grade']['correct']}))
if __name__=='__main__':main()
