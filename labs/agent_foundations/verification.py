"""Frozen drafts, visible feedback, independent golden answers; no model sampling."""
import copy

CATALOG={'A':3200,'B':4500,'C':2500}
CASES=[
 {'id':'V1','task':('A',2),'draft':('A',2,3200,800,7400),'gold':('A',2,3200,800,7200)},
 {'id':'V2','task':('A',1),'draft':('A',1,3200,800,4000),'gold':('A',1,3200,800,4000)},
 {'id':'V3','task':('B',3),'draft':('B',3,4500,800,14300),'gold':('B',3,4500,0,13500)},
 {'id':'V4','task':('B',2),'draft':('B',2,4500,800,9800),'gold':('B',2,4500,800,9800)},
 {'id':'V5','task':('B',1),'draft':('B',1,4500,500,5000),'gold':('B',1,4500,800,5300)},
 {'id':'V6','task':('A',2),'draft':('C',2,2500,800,5800),'gold':('A',2,3200,800,7200)}]
def schema(d):return isinstance(d,(tuple,list)) and len(d)==5 and d[0] in CATALOG and all(type(x) is int and x>=0 for x in d[1:]) and 1<=d[1]<=3
def checker(d,task,kind='full',version='current'):
    if not schema(d):return {'pass':False,'reason':'schema','replacement':None}
    book,quantity,unit,fee,total=d
    if kind=='schema':return {'pass':True,'reason':'fields_only','replacement':None}
    if kind=='arithmetic':
        expected=(book,quantity,unit,fee,unit*quantity+fee)
    else:
        requested,count=task;price=CATALOG[requested];shipping=0 if price*count>=10000 else (800 if version=='current' else 500)
        expected=(requested,count,price,shipping,price*count+shipping)
    return {'pass':tuple(d)==expected,'reason':'matched' if tuple(d)==expected else 'mismatch','replacement':expected,
            'checker_version':kind+'-'+version}
def self_revise(d):
    book,q,unit,fee,_=d
    # Deliberately imperfect disclosed rule: self-arithmetic plus mistaken single-book free-shipping heuristic.
    fee=0 if q==1 else fee
    return (book,q,unit,fee,unit*q+fee)
def transitions(rows):
    result={'wrong_to_wrong':0,'wrong_to_correct':0,'correct_to_wrong':0,'correct_to_correct':0}
    for row in rows:result[('correct' if row['before'] else 'wrong')+'_to_'+('correct' if row['after'] else 'wrong')]+=1
    return result
def experiment():
    routes={};calibration={}
    for mode in ['direct','self','external_current','external_stale']:
        rows=[]
        for case in CASES:
            draft=copy.deepcopy(case['draft']);feedback=None
            if mode=='direct':result=draft
            elif mode=='self':result=self_revise(draft)
            else:
                feedback=checker(draft,case['task'],version='current' if mode.endswith('current') else 'stale')
                result=draft if feedback['pass'] else feedback['replacement']
            rows.append({'id':case['id'],'draft':draft,'visible_feedback':feedback,'result':result,
                         'before':tuple(draft)==case['gold'],'after':tuple(result)==case['gold'],
                         'extra_rule_revisions':int(mode=='self' or feedback is not None and not feedback['pass']),
                         'checker_calls':int(mode.startswith('external'))})
        routes[mode]={'n':len(rows),'rows':rows,'matrix':transitions(rows),'success':sum(r['after'] for r in rows),
                      'extra_rule_revisions':sum(r['extra_rule_revisions'] for r in rows),'checker_calls':sum(r['checker_calls'] for r in rows)}
    for kind,version in [('schema','current'),('arithmetic','current'),('full','current'),('full','stale')]:
        counts={'true_accept':0,'false_accept':0,'true_reject':0,'false_reject':0};disagreements=[]
        for case in CASES:
            accepted=checker(case['draft'],case['task'],kind,version)['pass'];truth=case['draft']==case['gold']
            counts[('true_' if accepted==truth else 'false_')+('accept' if accepted else 'reject')]+=1
            if accepted!=truth:disagreements.append({'id':case['id'],'checker_accept':accepted,'oracle_correct':truth})
        calibration[kind+'-'+version]={'n':6,**counts,'manual_review_queue':disagreements}
    return {'unit':'G.06','draft_version':'six-drafts/v1','oracle_version':'current-gold/v1','controller':'deterministic revision rules, no LLM',
            'routes':routes,'checker_calibration':calibration,'model_calls':0,'model_usage':None,'cost_currency':None}
