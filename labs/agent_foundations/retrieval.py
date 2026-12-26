"""Tiny trained dense retrieval is real arithmetic, not a pretrained semantic model."""
import hashlib
import json
import math
import random
import re
from collections import Counter

DOCS=[
 {'id':'shipping','version':1,'current':False,'text':'shipping fee is 5 yuan for domestic orders under 99 yuan.'},
 {'id':'shipping','version':2,'current':True,'text':'shipping fee is 8 yuan for domestic orders under 99 yuan. domestic orders at least 99 yuan ship free.'},
 {'id':'returns','version':1,'current':True,'text':'unopened books may be returned within 7 days. damaged books require a support review.'},
 {'id':'pickup','version':1,'current':True,'text':'local pickup is free. pickup hours are 10 to 18.'},
 {'id':'catalog','version':1,'current':True,'text':'math book costs 30 yuan. history book costs 25 yuan.'}
]
QUERY='domestic shipping fee under 99'
EXPECTED_QUOTE='shipping fee is 8 yuan for domestic orders under 99 yuan.'
def digest(value):return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def tokens(text):return re.findall(r'[a-z]+|[0-9]+',text.lower())
def chunks(docs=DOCS,width=140,overlap=20):
    if type(width) is not int or width<=0 or not 0<=overlap<width:raise ValueError('invalid_chunking')
    rows=[]
    for doc in docs:
        for start in range(0,len(doc['text']),width-overlap):
            end=min(start+width,len(doc['text']))
            rows.append({**doc,'chunk_id':f"{doc['id']}@{doc['version']}:{start}:{end}",'source_sha256':digest(doc),
                         'start':start,'end':end,'text':doc['text'][start:end]})
            if end==len(doc['text']):break
    return rows

def cosine(a,b):
    den=math.sqrt(sum(x*x for x in a)*sum(y*y for y in b))
    return sum(x*y for x,y in zip(a,b))/den if den else 0.0

def train_embedding(docs=DOCS,epochs=70,dim=8):
    sequences=[tokens(d['text']) for d in docs];vocab=sorted({t for seq in sequences for t in seq});ids={t:i for i,t in enumerate(vocab)}
    pairs=[(ids[t],ids[seq[j]]) for seq in sequences for i,t in enumerate(seq) for j in range(max(0,i-2),min(len(seq),i+3)) if i!=j]
    rng=random.Random(17);n=len(vocab)
    inp=[[rng.uniform(-.1,.1) for _ in range(dim)] for _ in vocab]
    out=[[rng.uniform(-.1,.1) for _ in range(dim)] for _ in vocab]
    losses=[]
    # Full softmax skip-gram: cross entropy for neighboring words. SGD, no negatives/SDK.
    for epoch in range(epochs):
        total=0.0
        for center,target in pairs:
            x=inp[center][:];logits=[sum(a*b for a,b in zip(x,row)) for row in out];high=max(logits)
            exp=[math.exp(v-high) for v in logits];den=sum(exp);prob=[v/den for v in exp]
            total-=math.log(max(prob[target],1e-300));dx=[0.0]*dim
            for j in range(n):
                grad=prob[j]-(j==target)
                for k in range(dim):
                    dx[k]+=grad*out[j][k];out[j][k]-=.04*grad*x[k]
            for k in range(dim):inp[center][k]-=.04*dx[k]
        losses.append(total/len(pairs))
    return {'vocab':vocab,'vectors':inp,'dimension':dim,'epochs':epochs,'seed':17,'pairs_per_epoch':len(pairs),
            'loss_first_epoch':losses[0],'loss_last_epoch':losses[-1],
            'weights_sha256':digest(inp),'training_corpus_sha256':digest(docs),
            'kind':'local full-softmax skip-gram; not pretrained; no semantic-generalization claim'}

def embed(text,model):
    table=dict(zip(model['vocab'],model['vectors']));vs=[table[t] for t in tokens(text) if t in table]
    return [sum(v[k] for v in vs)/len(vs) for k in range(model['dimension'])] if vs else [0.0]*model['dimension']

def rank(rows,query,mode,model=None):
    counts=[Counter(tokens(r['text'])) for r in rows];q=Counter(tokens(query));n=len(rows)
    vocabulary=sorted(set(q)|{t for c in counts for t in c});avg=sum(sum(c.values()) for c in counts)/n
    scores=[]
    for row,count in zip(rows,counts):
        if mode=='tf':score=cosine([q[t] for t in vocabulary],[count[t] for t in vocabulary])
        elif mode=='bm25':
            score=0.0
            for term in q:
                df=sum(term in c for c in counts);freq=count[term]
                score+=math.log(1+(n-df+.5)/(df+.5))*freq*2.2/(freq+1.2*(.25+.75*sum(count.values())/avg))
        elif mode=='dense':score=cosine(embed(query,model),embed(row['text'],model))
        else:raise ValueError('unknown_retriever')
        scores.append({**row,'score':score})
    return sorted(scores,key=lambda r:(-r['score'],r['chunk_id']))

def hybrid(a,b,k=60):
    scores={};rows={}
    for ranking in [a,b]:
        for position,row in enumerate(ranking,1):
            key=row['chunk_id'];rows[key]=row;scores[key]=scores.get(key,0)+1/(k+position)
    return sorted([{**rows[key],'score':score} for key,score in scores.items()],key=lambda r:(-r['score'],r['chunk_id']))

def query_index(index,docs,query,mode='bm25'):
    if index['schema']!='foundation-index/v1' or index['corpus_sha256']!=digest(docs):raise ValueError('stale_index')
    if index['tokenizer']!='ascii-words-and-digits/v1':raise ValueError('tokenizer_mismatch')
    expected=chunks(docs,index['chunk_chars'],index['overlap_chars'])
    if index['chunks']!=expected:raise ValueError('chunk_manifest_mismatch')
    if digest(index['embedding']['vectors'])!=index['embedding']['weights_sha256']:raise ValueError('weights_mismatch')
    return rank(index['chunks'],query,mode,index['embedding'])

def generate(context):
    # Transparent extraction, no LLM. Current metadata filters, but missing/conflicting evidence refuses.
    candidates=[]
    for row in context:
        match=re.search(r'shipping fee is (\d+) yuan for domestic orders under 99 yuan\.',row['text'])
        if row['current'] and match:candidates.append((int(match[1]),row,match))
    if not candidates or len({x[0] for x in candidates})>1:return {'status':'refuse','amount_yuan':None,'citation':None}
    amount,row,match=candidates[0]
    return {'status':'answer','amount_yuan':amount,'citation':{'chunk_id':row['chunk_id'],'quote':match[0],
                'source_sha256':row['source_sha256'],'start':row['start']+match.start(),'end':row['start']+match.end()}}

def oracle(context,answer,docs=DOCS):
    # Separate contract constants and authoritative full-source slice; never call generator here.
    source=next((d for d in docs if d['id']=='shipping' and d['version']==2 and d['current']),None)
    def matches_source(row):
        if not source:return False
        lo,hi=row['start'],row['end']
        return (type(lo) is int and type(hi) is int and 0<=lo<hi<=len(source['text'])
                and row['id']==source['id'] and row['version']==source['version'] and row['current'] is True
                and row['chunk_id']==f"{source['id']}@{source['version']}:{lo}:{hi}"
                and row['source_sha256']==digest(source) and row['text']==source['text'][lo:hi])
    evidence=[r for r in context if matches_source(r) and EXPECTED_QUOTE in r['text']]
    citation=answer.get('citation');valid=False
    if isinstance(citation,dict):
        start,end=citation.get('start'),citation.get('end')
        valid=any(type(start) is int and type(end) is int and row['start']<=start<end<=row['end']
                  and citation.get('chunk_id')==row['chunk_id']
                  and citation.get('source_sha256')==row['source_sha256']
                  and source['text'][start:end]==citation.get('quote')==EXPECTED_QUOTE for row in evidence)
    amount_correct=answer.get('status')=='answer' and answer.get('amount_yuan')==8
    return {'evidence_recalled':bool(evidence),'citation_verified':valid,'amount_correct':amount_correct,
            'answer_correct':amount_correct and valid,'refusal':answer.get('status')=='refuse',
            'context_chars':sum(len(r['text']) for r in context)}

def read_context(context):
    answer=generate(context)
    return {'read_chunks':[r['chunk_id'] for r in context],'answer':answer,'oracle':oracle(context,answer)}

def experiment():
    rows=chunks();model=train_embedding();rankings={mode:rank(rows,QUERY,mode,model) for mode in ['tf','bm25','dense']}
    rankings['hybrid']=hybrid(rankings['bm25'],rankings['dense'])
    comparison=[]
    for mode,ranking in rankings.items():
        initial=ranking[:2];reranked=sorted(initial,key=lambda r:(not r['current'],-r['score']))
        comparison.append({'mode':mode,'initial_candidates':[r['chunk_id'] for r in initial],
            'reranked':[r['chunk_id'] for r in reranked],**read_context(reranked),'scored_chunks':len(rows),
            'reading_comparison':{'top1':read_context(initial[:1]),'top2_all':read_context(initial),
                                  'top2_rerank_read1':read_context(reranked[:1])}})
    current=[r for r in rows if r['id']=='shipping' and r['version']==2]
    contexts={'full':current,'old_only':[r for r in rows if not r['current']],
              'too_short':[r for r in chunks(width=25,overlap=0) if r['id']=='shipping' and r['version']==2],
              'unrelated':[r for r in rows if r['id']=='returns']}
    failures=[]
    for name,context in contexts.items():
        answer=generate(context);failures.append({'case':name,'answer':answer,'oracle':oracle(context,answer)})
    wrong=generate(current);wrong['citation']['quote']='shipping is always free'
    failures.append({'case':'wrong_citation','answer':wrong,'oracle':oracle(current,wrong)})
    pair=rankings['bm25'][:2]
    swapped=generate(pair);swapped['citation']['chunk_id']=pair[0]['chunk_id']
    failures.append({'case':'wrong_version','answer':swapped,'oracle':oracle(pair,swapped)})
    old_docs=[d for d in DOCS if not (d['id']=='shipping' and d['version']==2)]
    conflict={**DOCS[1],'text':DOCS[1]['text'].replace('8 yuan','9 yuan')}
    conflict_answer=generate(current+chunks([conflict]));failures.append({'case':'same_authority_conflict','answer':conflict_answer,'expected_refusal':True})
    return {'unit':'G.02','corpus':DOCS,'query':QUERY,'index':{'schema':'foundation-index/v1','corpus_sha256':digest(DOCS),
          'tokenizer':'ascii-words-and-digits/v1','chunk_chars':140,'overlap_chars':20,'chunks':rows,'embedding':model},
          'comparison':comparison,'failure_matrix':failures,'update':{'old_corpus_sha256':digest(old_docs),'new_corpus_sha256':digest(DOCS),
          'old_index_valid_for_new_corpus':digest(old_docs)==digest(DOCS),'required_action':'rebuild index and bind new manifest before querying'},
          'generator':'regex extraction, not LLM','usage':{'model_tokens':None,'cost_currency':None}}

if __name__=='__main__':
    import argparse
    from pathlib import Path
    parser=argparse.ArgumentParser();parser.add_argument('--report',type=Path,required=True)
    parser.add_argument('--query',default=QUERY);parser.add_argument('--mode',choices=['tf','bm25','dense'],default='bm25')
    args=parser.parse_args();index=json.loads(args.report.read_text())['index']
    context=query_index(index,DOCS,args.query,args.mode)[:2]
    # This extractor only supports the fixed domestic-under-99 task.
    if args.query!=QUERY:print(json.dumps({'ranking':[r['chunk_id'] for r in context],'generation':'unsupported_query; ranking only'}))
    else:print(json.dumps({'ranking':[r['chunk_id'] for r in context],'answer':generate(context),'oracle':oracle(context,generate(context))}))
