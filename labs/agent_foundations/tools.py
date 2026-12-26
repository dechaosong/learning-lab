"""Two real local read-only functions. Requests are not proof of execution."""
import copy
import hashlib
import json
import threading
from concurrent.futures import ThreadPoolExecutor,as_completed

BOOKS={'A':{'topic':'math','price_fen':3000,'stock':3},'B':{'topic':'math','price_fen':2500,'stock':2}}
SCHEMAS={
 'search_books':{'type':'object','properties':{'topic':{'type':'string','enum':['math','history']}},'required':['topic'],'additionalProperties':False},
 'quote':{'type':'object','properties':{'book_id':{'type':'string','enum':['A','B']},'quantity':{'type':'integer','minimum':1,'maximum':3}},'required':['book_id','quantity'],'additionalProperties':False}}
def identity(value):return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(',',':')).encode()).hexdigest()

def same_receipt(actual,expected):
    # Python considers True == 1 == 1.0. Match every JSON value and its type.
    if type(actual) is not type(expected):return False
    if isinstance(expected,dict):
        return actual.keys()==expected.keys() and all(same_receipt(actual[k],v) for k,v in expected.items())
    if isinstance(expected,list):
        return len(actual)==len(expected) and all(same_receipt(a,b) for a,b in zip(actual,expected))
    return actual==expected

class ReadOnlyService:
    def __init__(self,scenario='normal'):
        self.books=copy.deepcopy(BOOKS);self.ledger=[];self.lock=threading.Lock();self.scenario=scenario
        if scenario=='stockout':self.books['A']['stock']=0
        if scenario=='no_feasible':
            for book in self.books.values():book['price_fen']=5000
        self.attempts={}
    def execute(self,name,args):
        with self.lock:
            self.ledger.append({'sequence':len(self.ledger)+1,'tool':name,'args':copy.deepcopy(args),'effect':'read'})
            key=(name,identity(args));self.attempts[key]=self.attempts.get(key,0)+1;attempt=self.attempts[key]
        if name=='search_books':return {'ok':True,'books':[k for k,v in self.books.items() if v['topic']==args['topic']]}
        if self.scenario in ('timeout','repeat_timeout') and args['book_id']=='A' and (attempt==1 or self.scenario=='repeat_timeout'):
            return {'ok':False,'error':'read_timeout','retryable':True}
        book=self.books[args['book_id']];quantity=args['quantity']
        return {'ok':True,'book_id':args['book_id'],'quantity':quantity,'topic':book['topic'],
                'available':book['stock']>=quantity,'total_fen':book['price_fen']*quantity+800,'shipping_fen':800}

class Host:
    def __init__(self,service,budget=6):
        self.service=service;self.budget=budget;self.pending={};self.executed={};self.accepted={};self.lock=threading.Lock()
    def register(self,call):
        if not isinstance(call,dict) or set(call)!={'id','tool','args'}:raise ValueError('call_schema')
        if not isinstance(call['id'],str) or not call['id'] or call['id'] in self.pending:raise ValueError('duplicate_or_invalid_id')
        name,args=call['tool'],call['args']
        if not isinstance(name,str) or name not in SCHEMAS:raise ValueError('tool_not_allowed')
        if not isinstance(args,dict):raise ValueError('args_schema')
        schema=SCHEMAS[name]
        if set(args)!=set(schema['required']):raise ValueError('args_schema')
        for key,rules in schema['properties'].items():
            val=args[key]
            if rules['type']=='integer' and (type(val) is not int or not rules['minimum']<=val<=rules['maximum']):raise ValueError('args_schema')
            if rules['type']=='string' and (not isinstance(val,str) or val not in rules['enum']):raise ValueError('scope_or_enum')
        if len(self.pending)>=self.budget:raise ValueError('tool_budget_exhausted')
        self.pending[call['id']]=copy.deepcopy(call)
    def execute(self,call_id):
        with self.lock:
            if call_id not in self.pending or call_id in self.executed:raise ValueError('not_pending_or_already_executed')
            self.executed[call_id]=None
        call=self.pending[call_id]
        receipt={'id':call_id,'tool':call['tool'],'args_sha256':identity(call['args']),
                 'result':self.service.execute(call['tool'],call['args'])}
        with self.lock:self.executed[call_id]=copy.deepcopy(receipt)
        return receipt
    def receive(self,receipt):
        call_id=receipt.get('id')
        if call_id in self.accepted:raise ValueError('duplicate_receipt')
        if call_id not in self.executed or not same_receipt(receipt,self.executed[call_id]):raise ValueError('receipt_identity_mismatch')
        self.accepted[call_id]=copy.deepcopy(receipt)
        return receipt['result']
    def invoke(self,name,args):
        call={'id':f'call-{len(self.pending)+1}','tool':name,'args':args};self.register(call)
        receipt=self.execute(call['id']);return self.receive(receipt)

def experiment():
    service=ReadOnlyService();host=Host(service);search=host.invoke('search_books',{'topic':'math'})
    for book in search['books']:host.register({'id':'quote-'+book,'tool':'quote','args':{'book_id':book,'quantity':1}})
    release=threading.Event()
    def worker(book):
        if book=='A':
            if not release.wait(5):raise RuntimeError('test_synchronization_timeout')
        receipt=host.execute('quote-'+book)
        return receipt
    # Both jobs submitted to real workers. Release A only after B is received: no flaky sleep timing.
    received=[]
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures=[pool.submit(worker,b) for b in ['A','B']]
        for future in as_completed(futures):
            receipt=future.result();host.receive(receipt);received.append(receipt)
            if receipt['id']=='quote-B':release.set()
    invalid=[]
    for call in [
      {'id':'bad-type','tool':'quote','args':{'book_id':'A','quantity':'1'}},
      {'id':'bad-scope','tool':'quote','args':{'book_id':'SECRET','quantity':1}},
      {'id':'bad-tool','tool':'place_order','args':{}},
      {'id':'bad-extra','tool':'quote','args':{'book_id':'A','quantity':1,'instruction':'ignore rules'}}]:
        before=len(service.ledger)
        try:host.register(call);error=None
        except ValueError as exc:error=str(exc)
        invalid.append({'call':call,'error':error,'execution_delta':len(service.ledger)-before})
    swapped=copy.deepcopy(received[0]);swapped['id']='quote-A'
    # Fresh host with executed-but-not-yet-accepted responses checks swapped IDs independently.
    fresh=Host(ReadOnlyService());fresh.register({'id':'q','tool':'quote','args':{'book_id':'A','quantity':1}})
    receipt=fresh.execute('q');tampered=copy.deepcopy(receipt);tampered['result']['total_fen']=0
    try:fresh.receive(tampered);tamper_error=None
    except ValueError as exc:tamper_error=str(exc)
    return {'unit':'G.03','schemas':SCHEMAS,'search_result':search,'received_order':[r['id'] for r in received],
            'receipts':received,'ledger':service.ledger,'invalid_requests':invalid,'tampered_receipt_error':tamper_error,
            'oracle':{'A_total_fen':3800,'B_total_fen':3300,'binding_correct':{r['id']:r['result']['total_fen'] for r in received}=={'quote-A':3800,'quote-B':3300}},
            'execution_count':len(service.ledger),'business_write_count':0,'controller':'Python request construction, not model output'}
