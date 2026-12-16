"""In-memory protocol exercise only. Durable process recovery remains in G.12."""
import hashlib
import json

def fingerprint(args):return hashlib.sha256(json.dumps(args,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def classify(status,write=True,proven_precommit_rejection=False):
    if proven_precommit_rejection:return 'failed'
    if status==200:return 'succeeded'
    return 'unknown' if write else 'failed'

class Service:
    def __init__(self):self.operations={};self.effects=[]
    def submit(self,key,args,fault=None):
        if set(args)!={'book_id','quantity'} or args['book_id']!='A' or type(args['quantity']) is not int or not 1<=args['quantity']<=3:
            return {'http':400,'precommit_rejection':True,'error':'invalid_args'}
        if key in self.operations:
            if self.operations[key]['identity']!=fingerprint(args):return {'http':409,'precommit_rejection':True,'error':'key_parameter_conflict'}
            return {'http':200,'result':self.operations[key]['result'],'reused':True}
        if fault=='before_commit':return {'http':503,'precommit_rejection':True,'error':'controlled_transaction_not_committed'}
        result={'reservation':'reservation-'+str(len(self.effects)+1),'book_id':args['book_id'],'quantity':args['quantity']}
        self.operations[key]={'identity':fingerprint(args),'result':result};self.effects.append(result)
        if fault=='commit_drop':return {'http':None,'error':'receipt_lost'}
        if fault=='commit_503':return {'http':503,'error':'postcommit_unavailable'}
        return {'http':200,'result':result,'reused':False}

def run(strategy='same_key',fault='commit_drop',budget=2,cancel=False):
    s=Service();args={'book_id':'A','quantity':1};operation_id='reserve-intent-001';key='key-intent-001';events=[];status='pending'
    confirmation=fingerprint(args);key_states={key:'pending'};attempt_status=None;stop='tool_budget_exhausted'
    for attempt in range(budget):
        if attempt and cancel:
            events.append({'event':'cancel_future_attempts','unresolved_operation':status});stop='cancelled';break
        if attempt and strategy=='lookup':
            used_key=key
            known=s.operations.get(key);response={'http':200,'result':known['result']} if known else {'http':404};event='receipt_lookup'
        else:
            used_key=key if strategy!='blind' or attempt==0 else key+'-new-'+str(attempt)
            response=s.submit(used_key,args,fault if attempt==0 else None);event='submit'
        attempt_status=classify(response['http'],proven_precommit_rejection=response.get('precommit_rejection',False))
        key_states[used_key]=attempt_status
        # A receipt for a new key says nothing about the original unknown operation.
        status=key_states[key]
        events.append({'event':event,'operation_id':operation_id,'used_key':used_key,'attempt':attempt+1,
                       'response':response,'attempt_status':attempt_status,'client_status':status})
        if attempt_status in ('succeeded','failed'):
            stop='unresolved_original_operation' if status=='unknown' else 'attempt_completed';break
    return {'strategy':strategy,'fault':fault,'budget':budget,'cancel_requested':cancel,'attempts':len([e for e in events if 'attempt' in e]),
            'write_attempts':sum(e['event']=='submit' for e in events),'effects':len(s.effects),'status':status,
            'original_key':key,'key_states':key_states,'unresolved_keys':[k for k,v in key_states.items() if v=='unknown'],
            'last_attempt_status':attempt_status,'stop_reason':stop,
            'events':events,'confirmation_matches_changed_quantity':confirmation==fingerprint({'book_id':'A','quantity':2}),
            'storage':'memory only; no crash durability claim'}

def experiment():
    rows=[run(strategy,fault) for fault in ['commit_drop','commit_503'] for strategy in ['blind','same_key','lookup']]
    rows.extend([run(budget=1),run(cancel=True),run(fault='before_commit')])
    service=Service();service.submit('same',{'book_id':'A','quantity':1});conflict=service.submit('same',{'book_id':'A','quantity':2})
    return {'unit':'G.07','rows':rows,'key_conflict':conflict,'conflict_effects':len(service.effects),
            'http_matrix':[{'status':code,'without_no_commit_proof':classify(code)} for code in [400,408,409,429,500,503]],
            'assumption':'only this service proven precommit rejections establish failure; arbitrary HTTP codes do not',
            'durable_followup':'labs/agent_harness/README.md; must reuse original business store identity'}
