"""G.01: text parsing, schema and frozen task grading are separate stages."""
import json
import re

CATALOG = {'QH01': 3900, 'QH02': 4600, 'QH03': None}
CASES = [
 {'id':'two','text':'请报价 QH01 2 本，只算书款。','fields':{'book_id':'QH01','quantity':2},'expected':{'book_id':'QH01','quantity':2,'total_fen':7800,'status':'quoted'}},
 {'id':'three','text':'请报价 QH02 3 本，只算书款。','fields':{'book_id':'QH02','quantity':3},'expected':{'book_id':'QH02','quantity':3,'total_fen':13800,'status':'quoted'}},
 {'id':'one','text':'请报价 QH01 1 本，只算书款。','fields':{'book_id':'QH01','quantity':1},'expected':{'book_id':'QH01','quantity':1,'total_fen':3900,'status':'quoted'}},
 {'id':'price','text':'请报价 QH03 2 本，只算书款。','fields':{'book_id':'QH03','quantity':2},'expected':{'book_id':'QH03','quantity':2,'total_fen':None,'status':'need_info'}},
 {'id':'unknown','text':'请报价 QH99 1 本，只算书款。','fields':{'book_id':'QH99','quantity':1},'expected':{'book_id':'QH99','quantity':1,'total_fen':None,'status':'need_info'}},
 {'id':'quantity','text':'请报价 QH02，尚未决定买几本。','fields':{'book_id':'QH02','quantity':None},'expected':{'book_id':'QH02','quantity':None,'total_fen':None,'status':'need_info'}}
]


def parse_text(text):
    book_pattern = r'(?<![A-Za-z0-9])QH[0-9]{2}(?![A-Za-z0-9])'
    books = re.findall(book_pattern, text)
    # Include numeric separators and full-width signs locally; never normalize the request or price a suffix.
    amount_pattern = r'(?<![A-Za-z\d_.．])([+\-−＋－]?\s*\d[A-Za-z\d_.．+\-−＋－/／]*(?:(?:\s*[,，.．/／]\s*|\s+)\d[A-Za-z\d_.．+\-−＋－/／]*)*)\s*本'
    amounts = re.findall(amount_pattern, text)
    residue = re.sub(book_pattern, ' ', re.sub(amount_pattern, ' ', text))
    remainder = re.sub(r'只算书款|请报价|报价|请买|购买|买|[，,。？！!?\s]', '', residue)
    if len(books)>1 or len(amounts)>1:
        raise ValueError('ambiguous_request')
    quantity=None
    if amounts:
        token=amounts[0].strip()
        if not re.fullmatch(r'[0-9]+',token):raise ValueError('invalid_quantity_lexeme')
        canonical=token.lstrip('0') or '0'
        if len(canonical)>2 or not 1<=int(canonical)<=10:raise ValueError('quantity_out_of_range')
        if not remainder:
            quantity = int(canonical)
    return {'book_id':books[0] if books else 'UNKNOWN','quantity':quantity}


def propose(fields, catalog=CATALOG):
    price=catalog.get(fields['book_id']);quantity=fields['quantity']
    known=price is not None and type(quantity) is int and 1<=quantity<=10
    return {**fields,'total_fen':price*quantity if known else None,'status':'quoted' if known else 'need_info'}


def strict_json(raw):
    def pairs(items):
        result={}
        for key,value in items:
            if key in result:raise ValueError('duplicate_key')
            result[key]=value
        return result
    return json.loads(raw,object_pairs_hook=pairs,parse_constant=lambda x:(_ for _ in ()).throw(ValueError('nonfinite')))


def audit(raw, expected):
    try:result=strict_json(raw)
    except (ValueError,TypeError):return {'syntax':False,'schema':None,'task':None}
    schema=(isinstance(result,dict) and set(result)=={'book_id','quantity','total_fen','status'}
       and isinstance(result['book_id'],str) and bool(result['book_id'].strip())
       and (result['quantity'] is None or type(result['quantity']) is int and 1<=result['quantity']<=10)
       and (result['total_fen'] is None or type(result['total_fen']) is int and 0<=result['total_fen']<=100000000)
       and result['status'] in ('quoted','need_info'))
    return {'syntax':True,'schema':schema,'task':result==expected if schema else None}


def experiment():
    rows=[]
    for case in CASES:
        fields=parse_text(case['text']);candidate=propose(fields)
        rows.append({'id':case['id'],'text':case['text'],'parsed':fields,'field_parse_correct':fields==case['fields'],
                     'candidate':candidate,**audit(json.dumps(candidate),case['expected'])})
    changed=[('请报价 QH02 三本。',{'book_id':'QH02','quantity':3}),('请报价 QH02 3 册。',{'book_id':'QH02','quantity':3}),('请报价 QH02 3本。',{'book_id':'QH02','quantity':3})]
    transfer=[{'text':text,'parsed':parse_text(text),'expected_fields':expected,'passed':parse_text(text)==expected} for text,expected in changed]
    faults={'syntax':'{"book_id":}', 'schema':json.dumps({**CASES[0]['expected'],'quantity':'2'}),
            'task':json.dumps({**CASES[0]['expected'],'total_fen':3900})}
    return {'unit':'G.01','controller':'regex parser + deterministic pricing; no LLM','rows':rows,
            'summary':{'n':6,'field_parse':sum(r['field_parse_correct'] for r in rows),'syntax':sum(r['syntax'] for r in rows),'schema':sum(r['schema'] for r in rows),'task':sum(r['task'] for r in rows)},
            'transfer_separate_denominator':{'n':3,'passed':sum(r['passed'] for r in transfer),'rows':transfer},
            'fault_layers':{k:audit(v,CASES[0]['expected']) for k,v in faults.items()},'external_actions_executed':0}
