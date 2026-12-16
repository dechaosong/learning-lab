"""Independent fixed business outcome and citation checker; never calls controller or ranker."""
from contracts import SOURCE,TASKS
EXPECTED={f'Q{i:02}':['LC-A','LC-C'] for i in [1,3,4,5,6,9,12]}
EXPECTED.update({'Q02':['LC-B','LC-D'],'Q10':['LC-B','LC-D'],'Q07':'conflict','Q08':'insufficient','Q11':'no_feasible'})
def check(task_id,result,observations,ledger):
    if result is None:return {'correct':False,'reason':'no_result'}
    task=TASKS[task_id];source=SOURCE['fixtures'][task_id];expected=EXPECTED[task_id]
    actual={r['operation_id']:r for r in ledger};bytool={}
    for r in observations:
        if r!=actual.get(r['operation_id']) or r['task_id']!=task_id or r['source']!=SOURCE['version']:return {'correct':False,'reason':'receipt_not_in_service_ledger'}
        o=r['output']
        if not o.get('ok') or o.get('at')!=40 or o.get('version')!=SOURCE['identities'][r['tool']]:return {'correct':False,'reason':'stale_or_failed_observation'}
        bytool[r['tool']]=r
    if 'policy' not in bytool:return {'correct':False,'reason':'missing_policy_evidence'}
    if isinstance(expected,str):
        if result.get('kind')!=expected:return {'correct':False,'reason':'wrong_business_outcome'}
        required={'policy'} if expected=='conflict' else {'policy','catalog','details'} if expected=='insufficient' else {'policy','catalog'}
        return {'correct':required<=set(bytool),'reason':'fixed_business_condition' if required<=set(bytool) else 'missing_evidence'}
    if result.get('kind')!='recommend' or [x.get('id') for x in result.get('items',[])]!=expected:return {'correct':False,'reason':'wrong_result_list'}
    if not {'policy','catalog','details'}<=set(bytool):return {'correct':False,'reason':'missing_evidence'}
    creators=[]
    for entry in result['items']:
        row=next(r for r in source['rows'] if r['id']==entry['id']);goal=task['goal'];creators.append(row['creator'])
        if row['publishedAt']>40 or row['knownAt']>40 or row['duration'] is None or row['duration']>goal['maxMinutes'] or row['level']>goal['maxLevel']:return {'correct':False,'reason':'constraint_violation'}
        score=row['popularity']/10 if not goal['preferences'] else 4*len(set(row['tags'])&set(goal['preferences']))+2*(goal['maxLevel']-row['level'])+row['popularity']/10
        if abs(entry.get('score',-999)-score)>1e-9:return {'correct':False,'reason':'wrong_score'}
        citations=entry.get('evidence',[])
        if len(citations)!=5:return {'correct':False,'reason':'citation_count'}
        for field,tool in [('tags','catalog'),('popularity','catalog'),('duration','details'),('level','details'),('creator','details')]:
            found=[c for c in citations if c.get('field')==field]
            if len(found)!=1 or found[0].get('value')!=row[field] or found[0].get('operation_id')!=bytool[tool]['operation_id']:return {'correct':False,'reason':'bad_citation'}
    return {'correct':len(creators)==len(set(creators)),'reason':'independent_list_constraints_and_citations'}
