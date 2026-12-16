"""Visible observations drive a bounded deterministic controller; no LLM call."""
import copy
from tools import Host,ReadOnlyService

def choose(view,mode):
    if not view['observations']:return {'tool':'search_books','args':{'topic':'math'}}
    observations=view['observations'];last=observations[-1]
    if last.get('ok') and 'total_fen' in last and last['available'] and last['total_fen']<=view['budget_fen']:
        return {'finish':{'book_id':last['book_id'],'quantity':last['quantity'],'total_fen':last['total_fen']}}
    ids=observations[0].get('books',[])
    attempted=view['attempted']
    if mode=='fixed' and attempted:return {'stop':'fixed_chain_ended'}
    if mode!='no_retry' and attempted and last.get('error')=='read_timeout' and (mode=='repeat' or attempted.count(attempted[-1])<2):
        return {'tool':'quote','args':{'book_id':attempted[-1],'quantity':1}}
    if mode=='no_fallback' and attempted:return {'stop':'fallback_disabled'}
    available=[book for book in ids if book not in attempted]
    if available:return {'tool':'quote','args':{'book_id':available[0],'quantity':1}}
    return {'stop':'no_feasible_answer'}

def oracle(service,answer,budget_fen,receipts):
    if not answer:return False
    # Independent read of synthetic truth, integer arithmetic, and an actual successful quote receipt.
    book=service.books.get(answer.get('book_id'));q=answer.get('quantity')
    return bool(book and q==1 and book['topic']=='math' and book['stock']>=1 and
                answer.get('total_fen')==book['price_fen']+800<=budget_fen and
                any(r['tool']=='quote' and r['args']=={'book_id':answer['book_id'],'quantity':1} for r in service.ledger) and
                any(r['tool']=='quote' and r['result'].get('ok') and r['result'].get('book_id')==answer['book_id'] and
                    r['result'].get('total_fen')==answer['total_fen'] and r['result'].get('quantity')==1 for r in receipts))

def run(scenario='normal',mode='rule',tool_budget=6,budget_fen=4000):
    service=ReadOnlyService(scenario);host=Host(service,budget=tool_budget);observations=[];attempted=[];trace=[];answer=None;stop=None
    for turn in range(12):
        view={'goal':'one in-stock math book including shipping','budget_fen':budget_fen,'remaining_tools':tool_budget-len(host.pending),
              'observations':copy.deepcopy(observations),'attempted':attempted[:]}
        decision=choose(view,mode);event={'turn':turn+1,'visible_input':view,'decision':decision};trace.append(event)
        if 'finish' in decision:answer=decision['finish'];stop='candidate_completed';break
        if 'stop' in decision:stop=decision['stop'];break
        args=decision['args']
        if decision['tool']=='quote' and attempted[-2:]==[args['book_id']]*2 and observations[-1].get('error'):
            stop='repeated_no_progress';event['blocked_before_execution']=stop;break
        try:result=host.invoke(decision['tool'],args)
        except ValueError as exc:stop=str(exc);event['blocked_before_execution']=stop;break
        if decision['tool']=='quote':attempted.append(args['book_id'])
        observations.append(result);event['observation']=result
    if stop is None:stop='turn_budget_exhausted'
    return {'scenario':scenario,'mode':mode,'budget_fen':budget_fen,'tool_budget':tool_budget,'trace':trace,'answer':answer,
            'stop':stop,'task_pass':oracle(service,answer,budget_fen,list(host.accepted.values())),
            'tool_calls':len(service.ledger),'ledger':service.ledger,'receipts':list(host.accepted.values()),'business_writes':0}

def experiment():
    tasks=['normal','stockout','timeout','no_feasible'];rows=[run(s,m) for s in tasks for m in ['fixed','rule']]
    return {'unit':'G.04','controller':'fixed or visible-observation rules; no LLM','frozen_tasks':tasks,'rows':rows,
            'summary':{m:{'n':4,'delivered':sum(r['task_pass'] for r in rows if r['mode']==m),
                         'tools':sum(r['tool_calls'] for r in rows if r['mode']==m)} for m in ['fixed','rule']},
            'separate_transfer':[run('normal','rule',budget_fen=3500),run('normal','rule',tool_budget=1),run('repeat_timeout','repeat')],
            'model_tokens':None,'hidden_reasoning_evaluated':False}
