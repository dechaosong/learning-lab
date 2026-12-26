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
def quote_from_materials(task,materials):
    book,count=task
    if book!=materials['book_id']:raise ValueError('feedback_book_mismatch')
    price=materials['unit_fen']
    fee=0 if price*count>=materials['free_at_fen'] else materials['fee_fen']
    return (book,count,price,fee,price*count+fee)

def checker(d,task,kind='full',version='current'):
    feedback={'checker_version':kind+'-'+version,'task':task,'pass':False,'reason':'schema'}
    if not schema(d):return feedback
    if kind=='schema':return {**feedback,'pass':True,'reason':'fields_only'}
    if kind=='arithmetic':
        book,quantity,unit,fee,total=d
        feedback['operands']=(book,quantity,unit,fee)
        passed=unit*quantity+fee==total
    else:
        book,_=task
        feedback['materials']={'book_id':book,'unit_fen':CATALOG[book],'fee_fen':800 if version=='current' else 500,
                               'free_at_fen':10000}
        passed=tuple(d)==quote_from_materials(task,feedback['materials'])
    return {**feedback,'pass':passed,'reason':'matched' if passed else 'mismatch'}

def revise_with_feedback(d,task,feedback):
    if feedback['task']!=task:raise ValueError('feedback_task_mismatch')
    if feedback['pass']:return d
    if 'materials' in feedback:return quote_from_materials(task,feedback['materials'])
    if 'operands' in feedback:
        book,quantity,unit,fee=feedback['operands']
        return (book,quantity,unit,fee,unit*quantity+fee)
    return d

def self_revise(d):
    book,q,unit,fee,_=d
    # Deliberately imperfect disclosed rule: self-arithmetic plus mistaken single-book free-shipping heuristic.
    fee=0 if q==1 else fee
    return (book,q,unit,fee,unit*q+fee)
def transitions(rows):
    result={'wrong_to_wrong':0,'wrong_to_correct':0,'correct_to_wrong':0,'correct_to_correct':0}
    for row in rows:result[('correct' if row['before'] else 'wrong')+'_to_'+('correct' if row['after'] else 'wrong')]+=1
    return result
def calibrate(observations):
    counts={'true_accept':0,'false_accept':0,'true_reject':0,'false_reject':0}
    disagreements=[]
    for case_id,accepted,truth in observations:
        counts[('true_' if accepted==truth else 'false_')+('accept' if accepted else 'reject')]+=1
        if accepted!=truth:disagreements.append({'id':case_id,'checker_accept':accepted,'oracle_correct':truth})
    return {'n':sum(counts.values()),**counts,'manual_review_queue':disagreements}

def experiment():
    routes={};calibration={}
    for mode in ['direct','self','external_current','external_stale']:
        rows=[]
        for case in CASES:
            draft=copy.deepcopy(case['draft']);feedback=None;recheck=None
            if mode=='direct':result=draft
            elif mode=='self':result=self_revise(draft)
            else:
                version=mode.removeprefix('external_')
                feedback=checker(draft,case['task'],version=version)
                result=revise_with_feedback(draft,case['task'],feedback)
                recheck=checker(result,case['task'],version=version)
            rows.append({'id':case['id'],'draft':draft,'visible_feedback':feedback,'recheck':recheck,'result':result,
                         'before':tuple(draft)==case['gold'],'after':tuple(result)==case['gold'],
                         'extra_rule_revisions':int(mode=='self' or feedback is not None and not feedback['pass']),
                         'checker_calls':int(feedback is not None)+int(recheck is not None)})
        routes[mode]={'n':len(rows),'rows':rows,'matrix':transitions(rows),'success':sum(r['after'] for r in rows),
                      'extra_rule_revisions':sum(r['extra_rule_revisions'] for r in rows),'checker_calls':sum(r['checker_calls'] for r in rows)}
    for kind in ['schema','arithmetic']:
        calibration[kind+'-current']=calibrate((c['id'],checker(c['draft'],c['task'],kind)['pass'],
                                               c['draft']==c['gold']) for c in CASES)
    after_calibration={}
    for version in ['current','stale']:
        rows=routes['external_'+version]['rows']
        calibration['full-'+version]=calibrate((r['id'],r['visible_feedback']['pass'],r['before']) for r in rows)
        after_calibration['full-'+version]=calibrate((r['id'],r['recheck']['pass'],r['after']) for r in rows)
    return {'unit':'G.06','draft_version':'six-drafts/v1','oracle_version':'current-gold/v1','controller':'deterministic revision rules, no LLM',
            'routes':routes,'checker_calibration':calibration,'after_revision_calibration':after_calibration,'model_calls':0,'model_usage':None,'cost_currency':None}
