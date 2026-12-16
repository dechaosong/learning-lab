"""New legality contract: independent of the browser rule controller's proposal order."""
import hashlib
import json
from pathlib import Path
HERE=Path(__file__).resolve().parent
SOURCE=json.loads((HERE/'source-data.json').read_text());PROTOCOL=json.loads((HERE/'protocol.json').read_text())
TASKS={r['id']:r for r in SOURCE['tasks']}
PROFILES={name:TASKS[key]['goal'] for name,key in [('personalized','Q01'),('cold','Q02'),('nature','Q08'),('music','Q11')]}
REQUESTS={
 'personalized':'Recommend two data lessons. I like visual examples and hands-on work. Each lesson must be at most 25 minutes and level 2.',
 'cold':'Recommend two data lessons at most 25 minutes and level 2. I have no preference tags; use popularity.',
 'nature':'Recommend two nature lessons. I like hands-on work. Each lesson must be at most 18 minutes and level 2.',
 'music':'Recommend two music lessons. I like visual examples and hands-on work. Each lesson must be at most 25 minutes and level 2.'}
def canonical(x):return json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False)
def digest(x):return hashlib.sha256(canonical(x).encode()).hexdigest()
def parse(raw):
    def pairs(items):
        result={}
        for k,v in items:
            if k in result:raise ValueError('duplicate_json_key')
            result[k]=v
        return result
    return json.loads(raw,object_pairs_hook=pairs,parse_constant=lambda _:(_ for _ in ()).throw(ValueError('nonfinite_json')))
def goal_key(task):return next(k for k,v in PROFILES.items() if v==task['goal'])
def action(tool,task,observations):
    if tool=='policy':args={'scope':'recommendation','at':40}
    elif tool=='catalog':args={'topic':task['goal']['topic'],'at':40}
    elif tool=='details':
        catalog=next((o for o in observations if o['tool']=='catalog'),None)
        if not catalog:raise ValueError('missing_catalog_observation')
        args={'ids':[r['id'] for r in catalog['output']['items']],'at':40}
    else:raise ValueError('tool_not_allowed')
    return {'tool':tool,'args':args}
def validate(a,task):
    if not isinstance(a,dict) or set(a)!={'tool','args'}:raise ValueError('action_schema')
    tool=a['tool'];args=a['args']
    if not isinstance(args,dict) or type(args.get('at')) is not int or args['at']!=40:raise ValueError('time_scope')
    if tool=='policy':
        if set(args)!={'scope','at'} or args['scope']!='recommendation':raise ValueError('policy_scope')
    elif tool=='catalog':
        if set(args)!={'topic','at'} or args['topic']!=task['goal']['topic']:raise ValueError('catalog_scope')
    elif tool=='details':
        allowed={r['id'] for r in SOURCE['fixtures'][task['id']]['rows'] if r['topic']==task['goal']['topic']}
        if set(args)!={'ids','at'} or not isinstance(args['ids'],list) or not args['ids'] or any(not isinstance(x,str) for x in args['ids']) or len(set(args['ids']))!=len(args['ids']) or not set(args['ids'])<=allowed:raise ValueError('object_scope')
    else:raise ValueError('tool_not_allowed')
    return a
def bindings():
    result={name:hashlib.sha256((HERE/name).read_bytes()).hexdigest() for name in ['source-data.json','protocol.json','contracts.py','service.py','runner.py','oracle.py','model_controller.py','replay.py']}
    result['../rlvr/model.py']=hashlib.sha256((HERE.parent/'rlvr/model.py').read_bytes()).hexdigest()
    return result
