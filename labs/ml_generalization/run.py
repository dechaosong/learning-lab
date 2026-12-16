"""A07–A12, fixed synthetic CPU studies. No network or optional dependency required."""
from pathlib import Path
import argparse
import csv
import hashlib
import json
import platform
import time
import numpy as np
import torch
import torch.nn.functional as F
from trees import grow,predict,prune_path,rules,torch_split_scores,leaf_stats

HERE=Path(__file__).resolve().parent
SEEDS=[11,29,47,83,101,137]
DT=torch.float64

def encode(v):
    if isinstance(v,(np.ndarray,torch.Tensor)):return v.tolist()
    if isinstance(v,np.generic):return v.item()
    raise TypeError(type(v).__name__)

def truth(x):return 3+.8*x-1.2*x*x+.6*x*x*x

def noise(seed,n):
    values=[]
    for _ in range(n):
        seed=(1664525*seed+1013904223)%2**32
        values.append(.7*((seed+.5)/2**32-.5))
    return np.array(values)

def polyfit(x,y,vx,vy,degree,penalty,lam=.01,eta=.2,steps=200):
    a=np.column_stack([x**j for j in range(degree+1)]); va=np.column_stack([vx**j for j in range(degree+1)])
    theta=np.zeros(degree+1);hist=[];failure=None;accepted=0
    def quantities(th):
        e=a@th-y; mse=float(np.mean(e*e))
        p=lam*np.abs(th[1:]).sum() if penalty=='l1' else lam/2*np.sum(th[1:]**2) if penalty=='l2' else 0.
        return mse,float(p),float(mse/2+p)
    def next_step(th):
        g=a.T@(a@th-y)/len(y)
        if penalty=='l2':g[1:]+=lam*th[1:]
        nxt=th-eta*g
        if penalty=='l1':nxt[1:]=np.sign(nxt[1:])*np.maximum(np.abs(nxt[1:])-eta*lam,0)
        return nxt
    for step in range(steps+1):
        mse,p,obj=quantities(theta)
        if step in [0,1,10,50,100,200] or step==steps:
            hist.append(dict(step=step,train_mse=mse,penalty=p,objective=obj,validation_mse=float(np.mean((va@theta-vy)**2))))
        if step==steps:break
        nxt=next_step(theta)
        if not np.isfinite(nxt).all() or max(abs(nxt))>1e6 or quantities(nxt)[2]>1e8:
            failure=dict(rejected_step=step+1,reason='parameter or objective safety bound',candidate=nxt.tolist());break
        theta=nxt;accepted+=1
    exact_obj=None
    if penalty!='l1':
        penalty_rows=np.diag(np.r_[0.,np.repeat(np.sqrt(len(y)*lam if penalty=='l2' else 0.),degree)])
        opt=np.linalg.lstsq(np.vstack([a,penalty_rows]),np.r_[y,np.zeros(degree+1)],rcond=None)[0]
        exact_obj=quantities(opt)[2]
    mapping=float(np.linalg.norm((theta-next_step(theta))/eta))
    return dict(degree=degree,n=len(y),penalty=penalty,lam=lam,eta=eta,accepted_steps=accepted,
                requested_steps=steps,status='failed' if failure else 'budget_complete',failure=failure,theta=theta,
                train_mse=quantities(theta)[0],objective=quantities(theta)[2],validation_mse=float(np.mean((va@theta-vy)**2)),
                optimum_objective=exact_obj,optimization_gap=None if exact_obj is None else quantities(theta)[2]-exact_obj,
                proximal_mapping_norm=mapping,stationary_at_1e_5=mapping<1e-5,history=hist)

def a07():
    vx=-.96+1.92*(np.arange(24)+.5)/24;vy=truth(vx)+noise(2026,24);members=[]
    for seed in SEEDS:
        for n in [4,8,12]:
            x=np.linspace(-.9,.9,n);y=truth(x)+noise(seed,n)
            for degree in [1,3,5]:
                for penalty in ['none','l1','l2']:
                    r=polyfit(x,y,vx,vy,degree,penalty);r['seed']=seed;members.append(r)
    failures=[]
    for seed in SEEDS:
        x=np.linspace(-.9,.9,8);r=polyfit(x,truth(x)+noise(seed,8),vx,vy,5,'l2',2.,3.);r['seed']=seed;failures.append(r)
    # Nested sample-count probe shares observed points and noise within each seed.
    nested=[]
    subsets={4:[0,3,7,11],8:[0,1,3,4,6,7,9,11],12:list(range(12))}
    for seed in SEEDS:
        full_x=np.linspace(-.9,.9,12);full_y=truth(full_x)+noise(seed,12)
        for n,ix in subsets.items():
            nr=polyfit(full_x[ix],full_y[ix],vx,vy,3,'l2');nr.update(seed=seed,training_indices=ix);nested.append(nr)
    # Explicit optimization-budget probe uses the same data/model, not a hidden winner selection.
    x=np.linspace(-.9,.9,8);y=truth(x)+noise(11,8)
    probe=[polyfit(x,y,vx,vy,5,'l2',steps=s) for s in [10,200,2000]]
    x_t=torch.tensor(np.column_stack([np.ones(8),x,x*x,x*x*x]),dtype=DT)
    th=torch.zeros(4,dtype=DT,requires_grad=True);yt=torch.tensor(y,dtype=DT)
    loss=((x_t@th-yt)**2).mean()/2+.01*th[1:].square().sum()/2
    loss.backward()
    return dict(members=members,nested_sample_probe=nested,expected_member_count=162,failed_grid_count=sum(r['status']=='failed' for r in members),
                failure_members=failures,failure_aggregate_allowed=all(r['status']!='failed' for r in failures),
                optimization_probe=probe,torch_first_gradient=th.grad,
                noise_variance=.7**2/12,validation_n=24,validation_role='fixed public comparison, no unseen test')

def error_data():
    spec=[('A',0,0)]*3+[('A',1,1)]*3+[('B',0,1)]*2+[('B',1,0)]*2
    train=[dict(id=f'T{i+1}',group=g,x=x,observed=1 if i>=8 else y,reviewed=y,at=10+i,input_at=9+i,audit_at=29) for i,(g,x,y) in enumerate(spec)]
    def eval_rows(prefix,start):
        return [dict(id=f'{prefix}{i+1:02}',group='A' if i<20 else 'B',x=i%2,
                     reviewed=i%2 if i<20 else 1-i%2,observed=(1-i%2 if i in [2,3] else i%2 if i<20 else 1-i%2),
                     at=start+i,input_at=start+i-1,audit_at=start+45) for i in range(40)]
    return train,eval_rows('V',100),eval_rows('Q',200)

def count_fit(train,repair,context):
    cells={}
    for r in train:
        if r['input_at']>r['at'] or r['audit_at']>30:raise ValueError('unavailable training evidence')
        k=f"{r['group']}/{r['x']}" if context else str(r['x'])
        n,s=cells.get(k,(0,0));cells[k]=(n+1,s+(r['reviewed'] if repair else r['observed']))
    return {k:(s+1)/(n+2) for k,(n,s) in cells.items()}

def count_evaluate(model,rows,context):
    results=[]
    for r in rows:
        key=f"{r['group']}/{r['x']}" if context else str(r['x']);p=model.get(key,.5);pred=int(p>=.5)
        results.append(dict(**r,probability=p,prediction=pred,wrong=pred!=r['reviewed'],
                            nll=-np.log(p if r['reviewed'] else 1-p)))
    return dict(n=len(rows),errors=sum(r['wrong'] for r in results),error_rate=sum(r['wrong'] for r in results)/len(rows),
                nll=float(np.mean([r['nll'] for r in results])),rows=results,
                slices=[dict(group=g,n=sum(r['group']==g for r in results),errors=sum(r['wrong'] for r in results if r['group']==g)) for g in ['A','B']])

def a08():
    train,val,test=error_data();trials=[]
    for name,repair,context in [('baseline',False,False),('label_repair',True,False),('context',False,True),('both',True,True)]:
        model=count_fit(train,repair,context);trials.append(dict(name=name,repair=repair,context=context,model=model,validation=count_evaluate(model,val,context)))
    chosen=min(trials,key=lambda r:(r['validation']['errors'],r['validation']['nll'],r['name']))
    wrong=[r for r in trials[0]['validation']['rows'] if r['wrong']]
    errors=[]
    for r in wrong:
        errors.append(dict(id=r['id'],group=r['group'],input=r['x'],observed=r['observed'],reviewed=r['reviewed'],
                           evidence=f'audit-evidence.json#{r["id"]}',audit_at=r['audit_at'],
                           baseline_probability=r['probability'],
                           category='context association omitted; inspect training label evidence separately',
                           predictions={t['name']:next(z['prediction'] for z in t['validation']['rows'] if z['id']==r['id']) for t in trials},
                           outcomes={t['name']:next(z['wrong'] for z in t['validation']['rows'] if z['id']==r['id']) for t in trials}))
    return dict(train=train,validation=val,test=test,trials=trials,budget=dict(baseline_free=True,candidates_requested=3,candidates_used=3),
                changed_training_ids=['T9','T10'],error_records=errors,selected=chosen['name'],
                final_test=count_evaluate(chosen['model'],test,chosen['context']),
                rejected_intervention=dict(feature='outcome',available_at='request+5',reason='not available at prediction time',charged_budget=0),
                scope='20 model errors among all 40 validation rows, synthetic evidence, not 20 independent discovered real-world incidents')

def a09():
    x=np.column_stack([np.arange(1,13),np.tile([0.,1.,2.],4)])
    y=np.array([0,0,0,0,1,1,1,0,1,1,1,1])
    vx=np.column_stack([[1.5,2.5,3.5,4.25,5.5,7.75,8.25,9.5],[2,1,0,2,1,0,2,0]])
    vy=np.array([0,0,0,0,1,1,1,1]);tree,cost=grow(x,y,4)
    path=prune_path(tree)
    for r in path:
        r.update(train_errors=int((predict(r['tree'],x,True)!=y).sum()),validation_errors=int((predict(r['tree'],vx,True)!=vy).sum()),rules=rules(r['tree']))
    selected=min(range(len(path)),key=lambda i:(path[i]['validation_errors'],path[i]['leaves']))
    # A genuinely two-feature task; XOR has zero gain at the root and the greedy rule stops.
    multi=np.array([[0,0],[0,1],[1,0],[1,1]],dtype=float); and_y=np.array([0,0,0,1]);xor_y=np.array([0,1,1,0])
    multi_tree,_=grow(multi,and_y,2);xor_tree,_=grow(multi,xor_y,2)
    return dict(x=x,y=y,validation_x=vx,validation_y=vy,tree=tree,cost=cost,pruning_path=path,selected_path_index=selected,
                selected_rules=path[selected]['rules'],torch_root_candidates=torch_split_scores(x,y),
                and_tree=multi_tree,and_rules=rules(multi_tree),and_predictions=predict(multi_tree,multi,True),
                xor_no_gain_tree=xor_tree,xor_errors=int((predict(xor_tree,multi,True)!=xor_y).sum()),train_n=12,validation_n=8)

def ensemble_data():
    x=np.array([[i,j] for i in range(1,5) for j in range(4)],dtype=float)
    y=2*(x[:,0]>2)+(x[:,1]>1).astype(float);y=y.astype(float);y[10]+=4
    v=np.column_stack([[1.25,1.75,1.25,1.75,3.25,3.75,3.25,3.75],[.25,.75,2.25,2.75,.25,.75,2.25,2.75]])
    return x,y,v,np.array([0,0,1,1,2,2,3,3],dtype=float)

def ensemble_fit(mode,depth,max_features=None,rounds=8):
    x,y,v,vy=ensemble_data();rng=np.random.default_rng(7);feature_rng=np.random.default_rng(17);preds=[];trees=[];history=[];oob_sum=np.zeros(16);oob_n=np.zeros(16,dtype=int)
    cost=dict(fit_row_visits=0,threshold_scores=0,feature_candidates=0,root_training_reads=0)
    current=np.full(16,y.mean());vcurrent=np.full(8,y.mean());initial_mean=float(y.mean());started=time.perf_counter()
    for step in range(1,(1 if mode=='single' else rounds)+1):
        ix=rng.integers(0,16,16) if mode in ['bagging','forest'] else np.arange(16)
        targets=y-current if mode=='boosting' else y
        tree,work=grow(x[ix],targets[ix],depth,classification=False,rng=feature_rng,max_features=max_features)
        for key in work:cost[key]+=work[key]
        cost['root_training_reads']+=len(ix);trees.append(tree);p=predict(tree,x);pv=predict(tree,v)
        if mode=='boosting':
            residual_before=targets.copy();current+=.3*p;vcurrent+=.3*pv
        else:
            preds.append(p);current=np.mean(preds,axis=0);vcurrent=np.mean([predict(t,v) for t in trees],axis=0)
        if mode in ['bagging','forest']:
            oob=np.setdiff1d(np.arange(16),np.unique(ix));oob_sum[oob]+=p[oob];oob_n[oob]+=1
        covered=oob_n>0
        history.append(dict(round=step,train_mse=float(np.mean((current-y)**2)),validation_mse=float(np.mean((vcurrent-vy)**2)),
                            draw_indices=ix,oob_covered=int(covered.sum()),oob_total=16,
                            oob_mse=float(np.mean((oob_sum[covered]/oob_n[covered]-y[covered])**2)) if covered.any() else None,
                            tree_rules=rules(tree),first_residual=residual_before if mode=='boosting' and step==1 else None,
                            first_tree_prediction=p if mode=='boosting' and step==1 else None))
    elapsed=time.perf_counter()-started
    corr=None
    if len(preds)>1:
        centered=np.array(preds)-np.mean(preds,axis=1,keepdims=True); norms=np.linalg.norm(centered,axis=1)
        pairs=[float(centered[i]@centered[j]/(norms[i]*norms[j])) for i in range(len(preds)) for j in range(i) if norms[i]*norms[j]>0]
        corr=float(np.mean(pairs)) if pairs else None
    return dict(mode=mode,depth=depth,max_features=max_features,requested_rounds=rounds,trees=len(trees),initial_mean=initial_mean,
                eta=.3 if mode=='boosting' else None,cost=cost,elapsed_seconds=elapsed,timing_scope='single observed run, shared host load, not a speed benchmark',
                history=history,train_predictions=current,validation_predictions=vcurrent,
                oob_predictions=[float(oob_sum[i]/oob_n[i]) if oob_n[i] else None for i in range(16)],oob_counts=oob_n,
                mean_pair_prediction_correlation=corr)

def a10():
    members=[]
    for depth in [1,2]:
        for mode,features in [('single',None),('bagging',None),('forest',1),('forest',2),('boosting',None)]:
            members.append(ensemble_fit(mode,depth,features))
    x,y,_,_=ensemble_data();tree,_=grow(x,y,2,classification=False)
    single=predict(tree,x);identical=np.mean([predict(tree,x)]*8,axis=0)
    return dict(members=members,train_n=16,validation_n=8,tree_budget=8,
                identical_tree_averaging_max_difference=float(abs(single-identical).max()),
                no_test_claim='fixed validation comparisons only, no hidden test or automatic winner')

def kmeans_pp(x,k,seed):
    rng=np.random.default_rng(seed);chosen=[int(rng.integers(len(x)))];trace=[]
    while len(chosen)<k:
        d=np.min(np.sum((x[:,None,:]-x[chosen][None,:,:])**2,axis=2),axis=1);total=float(d.sum())
        if total==0:
            index=next((i for i in range(len(x)) if i not in chosen),chosen[0]);p=np.zeros(len(x))
        else:p=d/total;index=int(rng.choice(len(x),p=p))
        trace.append(dict(d2=d,probability=p,total=total,chosen=index,degenerate=total==0));chosen.append(index)
    return x[chosen].copy(),dict(indices=chosen,trace=trace)

def lloyd(x,centers,max_rounds=20):
    x=np.asarray(x,dtype=float);centers=np.asarray(centers,dtype=float).copy();history=[];previous=None;reason='budget'
    for step in range(max_rounds+1):
        d=np.sum((x[:,None,:]-centers[None,:,:])**2,axis=2);labels=d.argmin(1);sse=float(d[np.arange(len(x)),labels].sum())
        counts=np.bincount(labels,minlength=len(centers))
        history.append(dict(step=step,centers=centers.copy(),labels=labels.copy(),counts=counts,sse=sse,empty=np.flatnonzero(counts==0)))
        if previous is not None and np.array_equal(labels,previous):reason='assignment_stable';break
        if step==max_rounds:break
        previous=labels.copy()
        centers=np.array([x[labels==j].mean(0) if counts[j] else centers[j] for j in range(len(centers))])
    return dict(history=history,centers=centers,labels=labels,sse=sse,reason=reason)

def a11():
    books=np.array([[1,1],[1,3],[3,2],[7,6],[8,5],[9,7]],dtype=float)
    original=lloyd(books,books[[0,5]])
    d=torch.cdist(torch.tensor(books,dtype=DT),torch.tensor(books[[0,5]],dtype=DT)).square()
    rectangle=np.array([[0,0],[0,2],[6,0],[6,2]],dtype=float);runs=[]
    for seed in SEEDS:
        centers,init=kmeans_pp(rectangle,2,seed);runs.append(dict(seed=seed,init=init,result=lloyd(rectangle,centers)))
    best=min(range(len(runs)),key=lambda i:(runs[i]['result']['sse'],runs[i]['seed']))
    scaled=rectangle*np.array([1.,4.]);scaled_runs=[]
    for seed in SEEDS:
        centers,init=kmeans_pp(scaled,2,seed);scaled_runs.append(dict(seed=seed,init=init,result=lloyd(scaled,centers)))
    scaled_best=min(range(len(scaled_runs)),key=lambda i:(scaled_runs[i]['result']['sse'],scaled_runs[i]['seed']))
    empty=lloyd(np.ones((4,2))*2,np.ones((2,2))*2)
    return dict(original=original,torch_initial_distance2=d,rectangle_bad=lloyd(rectangle,rectangle[:2]),
                runs=runs,selected_by_training_sse=best,scaled=dict(scale=[1,4],runs=scaled_runs,selected_by_training_sse=scaled_best),
                empty=empty,duplicate_pp=kmeans_pp(np.ones((4,2))*2,2,11)[1],
                permutation_coassignment_equal=bool(np.array_equal(original['labels'][:,None]==original['labels'],
                    (1-original['labels'])[:,None]==(1-original['labels']))))

def fit_pca(x,k):
    mu=x.mean(0);centered=x-mu;u,s,vh=np.linalg.svd(centered,full_matrices=False)
    ratio=s*s/(s@s) if s@s>0 else None
    return dict(mean=mu,components=vh[:k],singular=s,variance=s*s/(len(x)-1),explained_ratio=ratio)

def pca_transform(x,p):return (x-p['mean'])@p['components'].T

def linear_classifier(train,y,eval_x):
    # Ridge least-squares binary score: a deterministic downstream learner, not logistic regression.
    a=np.column_stack([train,np.ones(len(train))]);p=np.diag(np.r_[np.repeat(.001,train.shape[1]),0.])
    w=np.linalg.solve(a.T@a+p,a.T@(2*y-1))
    return (np.column_stack([eval_x,np.ones(len(eval_x))])@w>=0).astype(int),w

def a12():
    # High-variance nuisance axes are exactly balanced against a low-variance label signal.
    x=np.array([[a,b,s] for a in [-10.,10.] for b in [-2.,2.] for s in [-.1,.1]])
    y=(x[:,2]>0).astype(int)
    v=np.array([[a,b,s] for a in [-8.,8.] for b in [-1.,1.] for s in [-.1,.1]])
    vy=(v[:,2]>0).astype(int)
    p=fit_pca(x,1);z=pca_transform(x,p);vz=pca_transform(v,p)
    restored=z@p['components']+p['mean'];vrestored=vz@p['components']+p['mean']
    pred_full,wfull=linear_classifier(x,y,v);pred_reduced,wreduced=linear_classifier(z,y,vz)
    # Framework comparison uses the projector to handle principal-axis sign ambiguity.
    tu,ts,tvh=torch.linalg.svd(torch.tensor(x-x.mean(0),dtype=DT),full_matrices=False)
    flipped=dict(p,components=-p['components']);flipped_z=pca_transform(x,flipped)
    pred_flipped,_=linear_classifier(flipped_z,y,pca_transform(v,flipped))
    scale=x.std(0);scaled_p=fit_pca(x/scale,1)
    return dict(train_x=x,train_y=y,validation_x=v,validation_y=vy,train_n=8,validation_n=8,pca=p,
                train_reconstruction_mse=float(np.mean((restored-x)**2)),validation_reconstruction_mse=float(np.mean((vrestored-v)**2)),
                torch_singular=ts,projector_difference=float(np.max(abs(p['components'].T@p['components']-(tvh[:1].T@tvh[:1]).numpy()))),
                full_predictions=pred_full,reduced_predictions=pred_reduced,full_correct=int((pred_full==vy).sum()),reduced_correct=int((pred_reduced==vy).sum()),
                full_weights=wfull,reduced_weights=wreduced,flipped_predictions=pred_flipped,
                full_error_ids=[f'V{i+1}' for i in range(8) if pred_full[i]!=vy[i]],
                reduced_error_ids=[f'V{i+1}' for i in range(8) if pred_reduced[i]!=vy[i]],
                flipped_reconstruction_difference=float(abs(flipped_z@flipped['components']+flipped['mean']-restored).max()),
                training_scale_population=scale,standardized_pca=scaled_p,standardized_spectrum_tied=bool(np.allclose(scaled_p['variance'],scaled_p['variance'][0])),
                constant_data_explained_ratio=fit_pca(np.ones((4,3)),1)['explained_ratio'],
                selection='k=1 and downstream learner declared beforehand; validation is a diagnostic, not a hidden test')

def write_csv(path,rows):
    with path.open('w',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)

def main():
    p=argparse.ArgumentParser();p.add_argument('--out',type=Path,default=Path('lab-runs/ml_generalization'));args=p.parse_args()
    torch.set_num_threads(1);results={key:fn() for key,fn in [('A07',a07),('A08',a08),('A09',a09),('A10',a10),('A11',a11),('A12',a12)]}
    args.out.mkdir(parents=True,exist_ok=True)
    meta=dict(python=platform.python_version(),numpy=np.__version__,torch=torch.__version__,device='cpu',threads=1,
              source_sha256={f:hashlib.sha256((HERE/f).read_bytes()).hexdigest() for f in ['run.py','trees.py']},
              sklearn_executed=False)
    (args.out/'report.json').write_text(json.dumps(dict(metadata=meta,results=results),default=encode,indent=2,allow_nan=False)+'\n')
    grid=[{k:r[k] for k in ['seed','degree','n','penalty','accepted_steps','status','train_mse','validation_mse','optimization_gap','proximal_mapping_norm','stationary_at_1e_5']} for r in results['A07']['members']]
    write_csv(args.out/'capacity-grid.csv',grid)
    write_csv(args.out/'learning-curves.csv',[dict(seed=r['seed'],n=r['n'],degree=r['degree'],regularizer=r['penalty'],**h) for r in results['A07']['members'] for h in r['history']])
    write_csv(args.out/'errors-20.csv',[{**r,'predictions':json.dumps(r['predictions']),'outcomes':json.dumps(r['outcomes'])} for r in results['A08']['error_records']])
    audits={r['id']:dict(label=r['reviewed'],observed=r['observed'],available_at=r['audit_at'],evidence='predeclared synthetic group/x rule; not model judgment') for r in results['A08']['train']+results['A08']['validation']+results['A08']['test']}
    (args.out/'audit-evidence.json').write_text(json.dumps(audits,indent=2)+'\n')
    write_csv(args.out/'ensemble-costs.csv',[dict(mode=r['mode'],depth=r['depth'],max_features=r['max_features'],trees=r['trees'],**r['cost'],elapsed_seconds=r['elapsed_seconds'],validation_mse=r['history'][-1]['validation_mse'],oob_covered=r['history'][-1]['oob_covered'],oob_mse=r['history'][-1]['oob_mse']) for r in results['A10']['members']])
    summary=dict(metadata=meta,grid_count=len(grid),grid_failures=results['A07']['failed_grid_count'],stress_failures=sum(r['status']=='failed' for r in results['A07']['failure_members']),error_records=len(results['A08']['error_records']),selected_intervention=results['A08']['selected'],tree_selected_rules=results['A09']['selected_rules'],clustering_sse=results['A11']['original']['sse'],pca=dict(explained=results['A12']['pca']['explained_ratio'],full_correct=results['A12']['full_correct'],reduced_correct=results['A12']['reduced_correct'],n=8))
    (args.out/'summary.json').write_text(json.dumps(summary,default=encode,indent=2)+'\n');print(json.dumps(summary,default=encode))

if __name__=='__main__':main()
