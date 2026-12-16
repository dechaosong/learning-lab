"""C01–C06 transparent event, metric, sparse and MF bridges; public synthetic data."""
from pathlib import Path
import argparse
import copy
import csv
import hashlib
import json
import math
import platform
import numpy as np
import torch
import torch.nn.functional as F
HERE=Path(__file__).resolve().parent
FIX=json.loads((HERE/'fixtures.json').read_text())
PROTOCOL=json.loads((HERE/'protocol.json').read_text())
DT=torch.float64


def validate_protocol(p):
    # These are declared fixed mathematical contracts, not silently ignored switches.
    if p['device']!='cpu' or p['dtype']!='float64':
        raise ValueError('this lab supports CPU float64 only')
    if p['ranking']['gain']!='2**relevance-1' or p['ranking']['zero_positive']!='null; report full query count and scored count':
        raise ValueError('unsupported metric convention; implement and revalidate before changing it')
    for config,key in [(p['mf'],'steps'),(p['objectives'],'steps'),(p['objectives'],'negative_count'),(p['ranking'],'k'),(p['baselines'],'k')]:
        if not isinstance(config[key],int) or config[key]<1:raise ValueError('positive integer budget required')
    if p['mf']['lr']<=0 or p['objectives']['lr']<=0 or p['mf']['lambda']<0:raise ValueError('invalid step or regularizer')
    if any(o not in ['pointwise','bpr','listwise'] for o in p['objectives']['objectives']):raise ValueError('unknown objective')
    if any(s not in ['uniform','popular'] for s in p['objectives']['samplers']):raise ValueError('unknown sampler')

def encode(x):
    if isinstance(x,(np.ndarray,torch.Tensor)):return x.tolist()
    if isinstance(x,np.generic):return x.item()
    raise TypeError(type(x).__name__)

def snapshot(events,asof,watermark):
    if watermark>asof:raise ValueError('watermark cannot exceed processing time')
    groups={};issues=[];duplicate_count=0
    for event in events:
        if event['knownAt']<=asof and event['time']<=asof:groups.setdefault(event['id'],[]).append(event)
    unique=[]
    for key,group in groups.items():
        if len({json.dumps(e,sort_keys=True) for e in group})>1:issues.append(dict(id=key,reason='conflicting event identity; entire group quarantined'))
        else:unique.append(group[0]);duplicate_count+=len(group)-1
    requests={r['id']:r for r in FIX['C01']['REQUESTS']};exposures={};pairs=set()
    for e in sorted(unique,key=lambda e:(e['time'],e['id'])):
        if e['type']!='exposure':continue
        r=requests.get(e['request']);pair=(e['request'],e['item'])
        # The original reranker emits at most one item per category, up to two.
        selected=[];cats=set()
        if r:
            for item in sorted(r['scores'],key=lambda i:(-r['scores'][i],i)):
                cat=FIX['C01']['ITEMS'][item]['category']
                if cat not in cats and len(selected)<2:selected.append(item);cats.add(cat)
        if not r or r['user']!=e['user'] or e['time']<r['time'] or e['item'] not in selected or pair in pairs:
            issues.append(dict(id=e['id'],reason='invalid exposure/request/user/rerank binding'));continue
        exposures[e['id']]=e;pairs.add(pair)
    feedback=[]
    for e in unique:
        if e['type']=='exposure':continue
        x=exposures.get(e['exposure'])
        if not x or any(x[k]!=e[k] for k in ['request','user','item']) or e['time']<x['time']:
            issues.append(dict(id=e['id'],reason='feedback has no matching exposure'));continue
        feedback.append(e)
    samples=[]
    for eid,e in exposures.items():
        end=e['time']+15
        support=[f['id'] for f in feedback if f['exposure']==eid and f['type']=='consume' and f['seconds']>=60 and e['time']<=f['time']<=end]
        mature=end<=watermark
        samples.append(dict(exposure=eid,request=e['request'],user=e['user'],item=e['item'],window_end=end,
                            status='mature_positive' if mature and support else 'mature_negative' if mature else 'waiting',
                            label=int(bool(support)) if mature else None,support_event_ids=support))
    unknown=[dict(request=r['id'],item=i,status='no_valid_exposure_unknown') for r in requests.values() if r['time']<=asof for i in r['scores'] if (r['id'],i) not in pairs]
    mature=[s for s in samples if s['label'] is not None]
    return dict(asof=asof,watermark=watermark,samples=samples,unknown=unknown,issues=issues,duplicates=duplicate_count,
                exposure_n=len(samples),mature_n=len(mature),positive_n=sum(s['label'] for s in mature),waiting_n=len(samples)-len(mature),
                positive_rate=sum(s['label'] for s in mature)/len(mature) if mature else None)

def c01():
    events=[json.loads(line) for line in (HERE/'events.jsonl').read_text().splitlines()]
    corrupt=copy.deepcopy(events)+[copy.deepcopy(events[0]),dict(events[0],item='C'),dict(events[7],id='BAD',exposure='E1')]
    # Duplicate E2 remains identical; E1 has a separate whole-ID conflict.
    corrupt += [copy.deepcopy(events[1])]
    return dict(delayed=snapshot(events,26,21),unsafe_assumed_complete=snapshot(events,26,26),
                settled=snapshot(events,40,40),corrupt=snapshot(corrupt,40,40),
                clean_original=snapshot([e for e in events if e['id']!='LATE'],26,26),
                contract='trusted source watermark is a separate completeness claim; not inferred from wall-clock age')

def ranking_metrics(order,labels,k,task_catalog):
    if len(set(order))!=len(order) or not set(order)<=set(task_catalog):raise ValueError('ranking identity invalid')
    if any(i not in task_catalog for i in labels):raise ValueError('label outside task universe')
    positives={i for i,r in labels.items() if r>0};hits=len(set(order[:k])&positives)
    dcg=sum((2**labels.get(i,0)-1)/math.log2(rank+2) for rank,i in enumerate(order[:k]))
    ideal=sum((2**r-1)/math.log2(rank+2) for rank,r in enumerate(sorted(labels.values(),reverse=True)[:k]))
    return dict(task_catalog_n=len(task_catalog),returned_n=min(k,len(order)),positive_n=len(positives),hits=hits,
                recall=hits/len(positives) if positives else None,dcg=dcg,idcg=ideal,ndcg=dcg/ideal if ideal else None)

def aggregate(rows):
    defined=[r for r in rows if r['recall'] is not None]
    return dict(total_queries=len(rows),scored_queries=len(defined),zero_positive_queries=len(rows)-len(defined),
                macro_recall=float(np.mean([r['recall'] for r in defined])) if defined else None,
                macro_ndcg=float(np.mean([r['ndcg'] for r in defined])) if defined else None)

def c02():
    f=FIX['C02'];p=PROTOCOL['ranking'];cut=p['training_cutoff'];k=p['k']
    events=[dict(e,knownAt=e['time']) for e in f['EVENTS']]+[dict(id='late-before-cut',user='U1',item='E',time=29,knownAt=35)]
    training=[e for e in events if e['time']<=cut and e['knownAt']<=cut]
    counts={i['id']:sum(e['item']==i['id'] for e in training) for i in f['ITEMS']};rows=[]
    for q in f['QUERIES']:
        universe=[i['id'] for i in f['ITEMS'] if i['available']<=q['at']]
        positive=[i for i in universe if q['labels'].get(i,0)>0];negative=[i for i in universe if i not in positive]
        rng=np.random.default_rng(p['seed']);sample=list(rng.choice(negative,min(p['sampled_negatives'],len(negative)),replace=False))
        selected=positive+sample
        rank=lambda ids:sorted(ids,key=lambda i:(-counts[i],i))
        full=ranking_metrics(rank(universe),q['labels'],k,universe)
        sampled=ranking_metrics(rank(selected),q['labels'],k,universe)
        rows.append(dict(id=q['id'],fold='validation' if q['at']==40 else 'test',user=q['user'],universe=universe,
                         selected=selected,full_order=rank(universe),sampled_order=rank(selected),full=full,sampled=sampled))
    labels={'D':2,'E':1};retained=['E']
    return dict(training_ids=[e['id'] for e in training],excluded_ids=[e['id'] for e in events if e not in training],counts=counts,queries=rows,
                full_test_summary=aggregate([r['full'] for r in rows if r['fold']=='test']),
                sampled_test_summary=aggregate([r['sampled'] for r in rows if r['fold']=='test']),
                lost_positive=dict(retained=retained,task_labels=labels,candidate_coverage=.5,
                    within_candidate=ranking_metrics(retained,{'E':1},k,retained),end_to_end=ranking_metrics(retained,labels,k,['A','B','C','D','E'])),
                future_leak_counts={i['id']:sum(e['item']==i['id'] for e in events) for i in f['ITEMS']})

def c03():
    f=FIX['C03'];p=PROTOCOL['baselines'];cut=p['cutoff'];items={i['id']:i for i in f['ITEMS'] if i['availableAt']<=cut}
    events=[e for e in f['EVENTS'] if e['time']<cut and e['knownAt']<=cut and e['item'] in items]
    counts={i:sum(e['item']==i for e in events) for i in items}
    recent={i:sum(e['item']==i and e['time']>=cut-p['recent_window'] for e in events) for i in items}
    outputs=[]
    for user in f['USERS']:
        history=sorted({e['item'] for e in events if e['user']==user});profile=np.mean([items[i]['vector'] for i in history],axis=0) if history else np.zeros(3)
        norm=np.linalg.norm(profile);eligible=[i for i in items if not p['seen_filter'] or i not in history]
        for method in ['popular','recent','content']:
            fallback='new_user' if not history else 'zero_profile' if norm==0 else None
            scores={};undefined=[]
            for i in eligible:
                v=np.array(items[i]['vector']);vn=np.linalg.norm(v)
                if method!='content' or fallback:scores[i]=(counts if method=='popular' else recent)[i]
                elif vn==0:undefined.append(i)
                else:scores[i]=float(profile@v/(norm*vn))
            ranked=sorted(scores,key=lambda i:(-round(scores[i],12),i))[:p['k']]
            outputs.append(dict(user=user,method=method,history=history,profile=profile,scores=scores,ranking=ranked,
                                fallback=fallback if method=='content' else None,undefined_items=undefined,candidate_n=len(eligible),
                                new_item_F_in_topk='F' in ranked))
    return dict(training_ids=[e['id'] for e in events],counts=counts,recent_counts=recent,rows=outputs,
                scope='same frozen candidate/seen protocol; no hidden relevance labels added to claim ranking quality')

def sparse_neighbors(matrix,mode,user=0,neighbors=2,wrong=False):
    sets=[set(np.flatnonzero(row)) for row in (matrix if mode=='user' else matrix.T)]
    sim=lambda a,b:len(a&b)/math.sqrt(len(a)*len(b)) if a and b else None
    def neighborhood(index,history=None):
        candidates=[(j,sim(sets[index],s)) for j,s in enumerate(sets) if j!=index and (history is None or j in history)]
        return sorted([(j,v) for j,v in candidates if v is not None and v>0],key=lambda q:(-round(q[1],12),q[0]))[:neighbors]
    history=set(np.flatnonzero(matrix[user]));rows=[]
    for item in range(matrix.shape[1]):
        ns=neighborhood(user) if mode=='user' else neighborhood(item,history if wrong else None)
        terms=[dict(neighbor=j,similarity=s,observed=int(matrix[j,item] if mode=='user' else matrix[user,j])) for j,s in ns]
        num=sum(t['similarity']*t['observed'] for t in terms);den=sum(t['similarity'] for t in terms)
        rows.append(dict(item=item,terms=terms,numerator=num,denominator=den,score=num/den if den else None,
                         status='no_neighbors' if den==0 else 'no_support' if num==0 else 'supported',seen=item in history))
    return rows

def c04():
    x=np.array(FIX['C04']['DEFAULT']);coo=torch.tensor(x,dtype=DT).to_sparse_coo()
    overlaps=torch.sparse.mm(coo,coo.transpose(0,1)).to_dense()
    return dict(matrix=x,nnz=int(x.sum()),cells=int(x.size),torch_user_overlap=overlaps,
                user=sparse_neighbors(x,'user'),item=sparse_neighbors(x,'item'),wrong_history_first=sparse_neighbors(x,'item',wrong=True),
                cold_user=sparse_neighbors(x,'user',user=4),scope='sparse input and set intersections; displayed 5x5 overlap is dense, not a large-scale graph implementation')

def mf_loss(p,q,rows,lam,missing_zero=False):
    scores=p@q.T
    if missing_zero:
        target=torch.zeros_like(scores)
        for r in rows:target[r['u'],r['i']]=r['r']
        data=(scores-target).square().mean()/2
    else:
        if not rows:raise ValueError('no observed ratings; refuse undefined supervised update')
        data=torch.stack([(scores[r['u'],r['i']]-r['r'])**2 for r in rows]).mean()/2
    return data+lam*(p.square().sum()+q.square().sum())/2

def explicit_mf(zero=False,missing_zero=False):
    f=FIX['C05'];cfg=PROTOCOL['mf'];p=torch.tensor(f['INITIAL']['P'],dtype=DT,requires_grad=True);q=torch.tensor(f['INITIAL']['Q'],dtype=DT,requires_grad=True)
    if zero:
        with torch.no_grad():p.zero_();q.zero_()
    history=[];first=None
    for step in range(cfg['steps']+1):
        loss=mf_loss(p,q,f['TRAIN'],cfg['lambda'],missing_zero)
        gp,gq=torch.autograd.grad(loss,(p,q))
        if first is None:first=dict(p=p.detach().clone(),q=q.detach().clone(),gp=gp.detach().clone(),gq=gq.detach().clone(),loss=loss.item())
        def rmse(rows):return float(torch.stack([(p[r['u']]@q[r['i']]-r['r'])**2 for r in rows]).mean().sqrt().detach())
        history.append(dict(step=step,objective=loss.item(),train_rmse=rmse(f['TRAIN']),holdout_rmse=rmse(f['HOLDOUT'])))
        if step<cfg['steps']:
            with torch.no_grad():p-=cfg['lr']*gp;q-=cfg['lr']*gq
    return dict(first=first,p=p.detach(),q=q.detach(),predictions=(p@q.T).detach(),history=history,train_n=len(f['TRAIN']),holdout_n=len(f['HOLDOUT']))

def c05():
    f=FIX['C05'];p=np.array(f['INITIAL']['P']);q=np.array(f['INITIAL']['Q']);lam=PROTOCOL['mf']['lambda'];gp=lam*p;gq=lam*q
    for r in f['TRAIN']:
        e=p[r['u']]@q[r['i']]-r['r'];gp[r['u']]+=e*q[r['i']]/len(f['TRAIN']);gq[r['i']]+=e*p[r['u']]/len(f['TRAIN'])
    good=explicit_mf();zero=explicit_mf(zero=True);bad=explicit_mf(missing_zero=True)
    counts=torch.tensor([[3.,0.,0.],[0.,2.,0.]],dtype=DT);score=torch.tensor(p@q.T,dtype=DT);target=(counts>0).to(DT);confidence=1+2*counts
    return dict(analytic_gp=gp,analytic_gq=gq,correct=good,zero=zero,missing_mask=bad,
                implicit=dict(counts=counts,targets=target,confidence=confidence,half_weighted_sum=float((confidence*(score-target).square()).sum()/2),
                              contract='declared low-confidence unknown target, not imputed zero-star ratings; no ALS claim'))

def sampling_sequence(matrix,distribution,cfg):
    rng=np.random.default_rng(cfg['sampling_seed']);pairs=np.argwhere(matrix>0);counts=matrix.sum(0);sequence=[]
    for step in range(cfg['steps']):
        u,pos=map(int,pairs[step%len(pairs)]);remaining=list(np.flatnonzero(matrix[u]==0));draws=[];neg=[]
        if len(remaining)<cfg['negative_count']:raise ValueError('not enough unknown items; never recycle positives')
        for _ in range(cfg['negative_count']):
            weights=np.ones(len(remaining)) if distribution=='uniform' else counts[remaining]+1
            probs=weights/weights.sum();j=int(rng.choice(len(remaining),p=probs));chosen=int(remaining[j])
            draws.append(dict(remaining=list(map(int,remaining)),probabilities=probs,chosen=chosen,conditional_probability=float(probs[j])))
            neg.append(chosen);remaining.pop(j)
        sequence.append(dict(user=u,positive=pos,negative=neg,draws=draws))
    return sequence

def shared_objective(p,q,row,kind):
    u=row['user'];pos=p[u]@q[row['positive']];neg=q[row['negative']]@p[u]
    if kind=='pointwise':return (F.softplus(-pos)+F.softplus(neg).sum())/(1+len(row['negative']))
    if kind=='bpr':return F.softplus(neg-pos).mean()
    if kind=='listwise':return torch.logsumexp(torch.cat([pos.reshape(1),neg]),dim=0)-pos
    raise ValueError(kind)

def shared_rank(p,q,matrix):
    targets=[2,3,1,0];rows=[]
    with torch.no_grad():scores=(p@q.T).numpy()
    for u,target in enumerate(targets):
        candidates=list(map(int,np.flatnonzero(matrix[u]==0)));order=sorted(candidates,key=lambda i:(-scores[u,i],i))
        rows.append(dict(user=u,positive=target,order=order,**ranking_metrics(order,{target:1},PROTOCOL['objectives']['k'],candidates)))
    return dict(rows=rows,summary=aggregate(rows))

def c06():
    matrix=np.array(FIX['C04']['DEFAULT'])[:4];cfg=PROTOCOL['objectives'];runs=[];sequences={}
    targets=[2,3,1,0]
    for sampler in cfg['samplers']:
        seq=sampling_sequence(matrix,sampler,cfg);sequences[sampler]=seq
        sequence_sha=hashlib.sha256(json.dumps(seq,default=encode,sort_keys=True).encode()).hexdigest()
        for seed in cfg['parameter_seeds']:
            rng=np.random.default_rng(seed);initial_p=.2*rng.normal(size=(4,cfg['dimension']));initial_q=.2*rng.normal(size=(5,cfg['dimension']))
            initial_sha=hashlib.sha256(initial_p.tobytes()+initial_q.tobytes()).hexdigest()
            for objective in cfg['objectives']:
                p=torch.tensor(initial_p,dtype=DT,requires_grad=True);q=torch.tensor(initial_q,dtype=DT,requires_grad=True);history=[];failure=None
                first=None
                for step,row in enumerate(seq,1):
                    loss=shared_objective(p,q,row,objective);gp,gq=torch.autograd.grad(loss,(p,q))
                    if first is None:first=dict(row=row,loss=loss.item(),gp=gp,gq=gq)
                    if not torch.isfinite(loss) or not torch.isfinite(gp).all() or not torch.isfinite(gq).all():failure=dict(step=step,reason='nonfinite loss or gradient');break
                    with torch.no_grad():p-=cfg['lr']*gp;q-=cfg['lr']*gq
                    history.append(dict(step=step,loss_before_update=loss.item(),gradient_norm=float(torch.sqrt(gp.square().sum()+gq.square().sum()))))
                runs.append(dict(sampler=sampler,seed=seed,objective=objective,initial_sha256=initial_sha,sampling_sha256=sequence_sha,
                                 requested_updates=cfg['steps'],effective_updates=len(history),positive_reads=len(history),negative_reads=len(history)*cfg['negative_count'],
                                 first=first,history=history,p=p.detach(),q=q.detach(),evaluation=shared_rank(p,q,matrix),failure=failure))
    diagnostics={name:[dict(step=i+1,user=r['user'],heldout_positive=targets[r['user']],sampled_as_negative=targets[r['user']] in r['negative']) for i,r in enumerate(seq)] for name,seq in sequences.items()}
    return dict(matrix=matrix,sequences=sequences,runs=runs,false_negative_diagnostics=diagnostics,
                correction='popular uses count+1 to preserve support; no importance or sampled-softmax correction is applied',
                evaluation_role='four fixed public held-out positives; never used to choose sampler, loss, seeds or stopping; diagnostic only')

def write_csv(path,rows):
    with path.open('w',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)

def main():
    global PROTOCOL
    parser=argparse.ArgumentParser();parser.add_argument('--out',type=Path,default=Path('lab-runs/recommendation_foundations'));parser.add_argument('--protocol',type=Path,default=HERE/'protocol.json');args=parser.parse_args()
    PROTOCOL=json.loads(args.protocol.read_text());validate_protocol(PROTOCOL);torch.set_num_threads(PROTOCOL['threads'])
    results={name:fn() for name,fn in [('C01',c01),('C02',c02),('C03',c03),('C04',c04),('C05',c05),('C06',c06)]}
    args.out.mkdir(parents=True,exist_ok=True)
    meta=dict(python=platform.python_version(),numpy=np.__version__,torch=torch.__version__,device='cpu',dtype='float64',
              source_sha256={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in [HERE/'run.py',HERE/'fixtures.json',HERE/'events.jsonl',args.protocol]})
    (args.out/'report.json').write_text(json.dumps(dict(metadata=meta,protocol=PROTOCOL,results=results),default=encode,indent=2,allow_nan=False)+'\n')
    write_csv(args.out/'exposure-samples.csv',[{**r,'snapshot':name,'support_event_ids':';'.join(r['support_event_ids'])} for name,s in results['C01'].items() if isinstance(s,dict) for r in s['samples']])
    write_csv(args.out/'query-metrics.csv',[dict(id=r['id'],fold=r['fold'],mode=mode,**r[mode]) for r in results['C02']['queries'] for mode in ['full','sampled']])
    write_csv(args.out/'mf-curves.csv',[dict(mode=mode,**h) for mode in ['correct','zero','missing_mask'] for h in results['C05'][mode]['history']])
    write_csv(args.out/'objective-results.csv',[dict(sampler=r['sampler'],seed=r['seed'],objective=r['objective'],effective_updates=r['effective_updates'],**r['evaluation']['summary']) for r in results['C06']['runs']])
    summary=dict(metadata=meta,C01={k:{j:v[j] for j in ['exposure_n','mature_n','positive_n','waiting_n','positive_rate']} for k,v in results['C01'].items() if isinstance(v,dict)},
                 C02=results['C02']['lost_positive'],C04=dict(user_C=results['C04']['user'][2],item_C=results['C04']['item'][2]),
                 C05={k:v['history'][-1] for k,v in results['C05'].items() if k in ['correct','zero','missing_mask']},
                 C06=dict(runs=len(results['C06']['runs']),failures=sum(r['failure'] is not None for r in results['C06']['runs'])))
    (args.out/'summary.json').write_text(json.dumps(summary,default=encode,indent=2,allow_nan=False)+'\n');print(json.dumps({'output':str(args.out),'runs':summary['C06']}))
if __name__=='__main__':main()
