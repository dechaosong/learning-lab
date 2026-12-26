"""Actual educational byte BPE; counts are NOT provider tokens or billed usage."""
import copy
import hashlib
import json
from collections import Counter

MESSAGES=[
 {'id':'m1','role':'user','content':'budget_fen=4000; quantity=1; topic=math.'},
 {'id':'m2','role':'tool','content':'shipping_fen=800; policy=v2.','expires_at':3},
 {'id':'m3','role':'tool','content':'A price_fen=3000; stock=3.'},
 {'id':'m4','role':'user','content':'Please explain every chapter title with a long friendly introduction. '*4},
 {'id':'m5','role':'user','content':'budget_fen=3500; replaces=m1.budget_fen.'},
 {'id':'m6','role':'tool','content':'B price_fen=2500; stock=2.'},
 {'id':'m7','role':'user','content':'Thank you. Describe the cover and typography, then discuss the bookstore history. '*3},
 {'id':'m8','role':'user','content':'Select one book now.'}
]
def sha(value):return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def merge(sequence,pair,new_id):
    result=[];i=0
    while i<len(sequence):
        if i+1<len(sequence) and tuple(sequence[i:i+2])==tuple(pair):result.append(new_id);i+=2
        else:result.append(sequence[i]);i+=1
    return result

class ByteBPE:
    def __init__(self,texts,steps=64):
        sequences=[list(t.encode('utf-8')) for t in texts];self.merges=[];self.pieces={i:bytes([i]) for i in range(256)}
        for _ in range(steps):
            counts=Counter(pair for seq in sequences for pair in zip(seq,seq[1:]))
            if not counts:break
            pair=min(counts,key=lambda p:(-counts[p],p));new_id=256+len(self.merges)
            self.merges.append(pair);self.pieces[new_id]=self.pieces[pair[0]]+self.pieces[pair[1]]
            sequences=[merge(seq,pair,new_id) for seq in sequences]
        self.version='education-byte-bpe/v1';self.sha256=sha(self.merges)
    def encode(self,text):
        seq=list(text.encode('utf-8'))
        for i,pair in enumerate(self.merges):seq=merge(seq,pair,256+i)
        return seq
    def decode(self,ids):return b''.join(self.pieces[i] for i in ids).decode('utf-8')

def wire(records):return json.dumps([{'role':r['role'],'content':r['content']} for r in records],ensure_ascii=False,separators=(',',':'))

def source_summary(messages,omit_shipping=False,stale_budget=False):
    by={m['id']:m for m in messages}
    claims=[('budget_fen=4000' if stale_budget else 'budget_fen=3500','m1' if stale_budget else 'm5'),
            ('quantity=1','m1'),('topic=math','m1'),('B price_fen=2500; stock=2.','m6')]
    if not omit_shipping:claims.append(('shipping_fen=800','m2'))
    return {'id':'summary','role':'system','content':'; '.join(text for text,_ in claims),
            'provenance':[{'claim':text,'source_id':source,'source_sha256':sha(by[source])} for text,source in claims]}

def validate_summary(summary,messages,now=2):
    by={m['id']:m for m in messages};errors=[]
    if summary['content']!='; '.join(item['claim'] for item in summary['provenance']):errors.append('unattributed_summary_text')
    for item in summary['provenance']:
        source=by.get(item['source_id'])
        if not source or sha(source)!=item['source_sha256'] or item['claim'] not in source['content']:errors.append('source_mismatch')
        elif source.get('expires_at',float('inf'))<=now:errors.append('expired_source')
        if item['claim'].startswith('budget_fen=') and item['source_id']!='m5':errors.append('superseded_budget')
    return errors

def pack(messages,tokenizer,strategy,budget=260,summary=None):
    if type(budget) is not int or not 1<=budget<=600:raise ValueError('input_budget_must_be_integer_1_to_600')
    if len(tokenizer.encode(wire([])))>budget:raise ValueError('budget_below_empty_message_cost')
    if strategy=='recent':order=list(reversed(messages))
    elif strategy=='retrieval':
        # Transparent importance rule, not semantic search: newest budget, shipping, qty, prices, request.
        priority=['m8','m5','m2','m1','m6','m3'];by={m['id']:m for m in messages};order=[by[key] for key in priority]
    elif strategy=='summary':order=[summary or source_summary(messages),messages[-1]]
    else:raise ValueError('unknown_strategy')
    selected=[];omitted=[]
    for record in order:
        if len(tokenizer.encode(wire(selected+[record])))<=budget:selected.append(record)
        else:
            omitted.append(record['id'])
            if strategy=='recent':
                omitted.extend(r['id'] for r in order[len(selected)+1:]);break
    if strategy!='summary':selected.sort(key=lambda r:next(i for i,m in enumerate(messages) if m['id']==r['id']))
    final_wire=wire(selected);final_ids=tokenizer.encode(final_wire)
    if len(final_ids)>budget:raise ValueError('assembled_input_exceeds_budget')
    return {'selected':selected,'omitted':omitted,'wire':final_wire,'token_ids':final_ids}

def inspect_context(records):
    import re
    text=' '.join(r['content'] for r in records)
    values={key:re.findall(key+r'=(\d+)',text) for key in ['budget_fen','quantity','shipping_fen']}
    fields={key:int(items[-1]) if items else None for key,items in values.items()}
    topics=re.findall(r'topic=([a-z]+)',text);fields['topic']=topics[-1] if topics else None
    return fields

def answer_from_visible(records):
    import re
    if not any(r['role']=='user' and r['content']=='Select one book now.' for r in records):
        return {'status':'need_info','missing':['current_request']}
    fields=inspect_context(records)
    if any(v is None for v in fields.values()):return {'status':'need_info','missing':[k for k,v in fields.items() if v is None]}
    text=' '.join(r['content'] for r in records)
    if fields['topic']!='math':return {'status':'need_info','missing':['matching_catalog']}
    missing={'A','B'}
    for book,price,stock in re.findall(r'([AB]) price_fen=(\d+); stock=(\d+)',text):
        missing.discard(book)
        total=int(price)*fields['quantity']+fields['shipping_fen']
        if int(stock)>=fields['quantity'] and total<=fields['budget_fen']:return {'status':'answer','book_id':book,'quantity':fields['quantity'],'total_fen':total}
    if missing:return {'status':'need_info','missing':['quote_'+book for book in sorted(missing)]}
    return {'status':'no_feasible'}

def oracle(records,answer):
    fields=inspect_context(records)
    # Frozen current user budget 3500, shipping 800, one math book, B 2500. Not generated from summary.
    required={'budget_fen':3500,'quantity':1,'shipping_fen':800,'topic':'math'}
    return {'constraints_retained':fields==required,'observed_constraints':fields,'expected_constraints':required,
            'answer_correct':answer=={'status':'answer','book_id':'B','quantity':1,'total_fen':3300}}

def experiment():
    tokenizer=ByteBPE([m['content'] for m in MESSAGES]);budget=260;rows=[]
    for strategy in ['recent','retrieval','summary']:
        result=pack(MESSAGES,tokenizer,strategy,budget);answer=answer_from_visible(result['selected'])
        rows.append({'strategy':strategy,**result,'input_tokens_education':len(result['token_ids']),'answer':answer,
                     'oracle':oracle(result['selected'],answer)})
    failures=[]
    for name,summary,source,now in [
        ('omit_shipping',source_summary(MESSAGES,omit_shipping=True),MESSAGES,2),
        ('stale_budget',source_summary(MESSAGES,stale_budget=True),MESSAGES,2),
        ('expired_policy',source_summary(MESSAGES),MESSAGES,3),
        ('source_changed',source_summary(MESSAGES),[{**m,'content':m['content'].replace('800','900')} if m['id']=='m2' else m for m in MESSAGES],2)]:
        errors=validate_summary(summary,source,now)
        records=pack(source,tokenizer,'summary',budget,summary)['selected']
        candidate=answer_from_visible(records)
        audit=oracle(records,candidate)
        failures.append({'case':name,'provenance_errors':errors,'candidate_before_gate':candidate,'oracle':audit,
                         'release_allowed':not errors and audit['constraints_retained'] and audit['answer_correct']})
    return {'unit':'G.05','messages':MESSAGES,'tokenizer':{'version':tokenizer.version,'merges':tokenizer.merges,'sha256':tokenizer.sha256,
           'special_tokens':[],'kind':'locally trained byte BPE, not provider tokenization'},'input_budget':budget,'reserved_output_tokens':64,
           'full_input_tokens_education':len(tokenizer.encode(wire(MESSAGES))),'rows':rows,'failure_matrix':failures,
           'provenance_sidecar_in_model_input':False,'provider_usage':None,'controller':'regex extraction; not LLM',
           'storage_scope':'report artifact only, not durable-agent recovery'}
