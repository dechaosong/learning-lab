"""A.01–A.06: fixed public teaching data; CPU float64; no external data."""
from pathlib import Path
import argparse
import csv
import hashlib
import json
import platform
import numpy as np
import torch
import torch.nn.functional as F

HERE = Path(__file__).resolve().parent
DT = torch.float64

def tensor(x):
    return torch.tensor(x, dtype=DT)

def serialize(v):
    if isinstance(v, (np.ndarray, torch.Tensor)):
        return v.tolist()
    if isinstance(v, np.generic):
        return v.item()
    raise TypeError(type(v).__name__)

def regression(x, y, initial, eta, steps):
    """Mean squared error, not half MSE; columns x then intercept."""
    a = np.column_stack([x, np.ones(len(x))])
    theta = np.array(initial, dtype=float)
    history = []
    for step in range(steps + 1):
        e = a @ theta - y
        g = 2 * a.T @ e / len(y)
        history.append(dict(step=step, theta=theta.copy(), mse=float(e @ e / len(y)), gradient=g))
        if step < steps:
            theta -= eta * g
    exact, residuals, rank, singular = np.linalg.lstsq(a, y, rcond=None)
    return dict(history=history, analytic=exact, rank=int(rank), singular=singular,
                analytic_mse=float(np.mean((a @ exact - y) ** 2)),
                unique=bool(rank == a.shape[1]))

def a01():
    old = regression(np.arange(-2, 3), np.array([-1.8, -.6, .7, 1.9, 3.3]), [-.6, 2.8], .1, 40)
    # Noncollinear new points; this is a second fit, not a held-out evaluation.
    new = regression(np.array([-1., 0., 1., 2.]), np.array([0., 1., 1., 4.]), [0, 0], .1, 300)
    singular = regression(np.ones(3), np.array([1., 2., 3.]), [0, 0], .1, 40)
    return dict(original=old, transfer=new, rank_deficient=singular)

class TablePipeline:
    """Training-fitted mean imputation, population scale, ridge with unpenalized intercept.

    Objective: sum squared error + lam*w^2 (not mean squared error).
    Deliberate leakage requires an explicit alternative preprocessing fit argument.
    """
    def fit(self, x, y, lam, ids, *, invalid_preprocess_x=None):
        x = np.asarray(x, dtype=float)
        source = x if invalid_preprocess_x is None else np.asarray(invalid_preprocess_x, dtype=float)
        if not np.isfinite(source[~np.isnan(source)]).all() or np.isnan(source).all():
            raise ValueError('preprocessor needs at least one finite observed training feature')
        self.mean = float(np.nanmean(source))
        self.scale = float(np.sqrt(np.mean((np.nan_to_num(source, nan=self.mean) - self.mean) ** 2))) or 1.
        self.fit_ids = list(ids)
        self.invalid = invalid_preprocess_x is not None
        z = self.transform(x)
        a = np.column_stack([z, np.ones(len(z))])
        # Augment the design, not the intercept penalty. lstsq handles constant columns.
        augmented = np.vstack([a, [np.sqrt(lam), 0.]])
        self.theta = np.linalg.lstsq(augmented, np.r_[y, 0.], rcond=None)[0]
        return self

    def transform(self, x):
        return (np.nan_to_num(np.asarray(x, dtype=float), nan=self.mean) - self.mean) / self.scale

    def predict(self, x):
        return self.transform(x) * self.theta[0] + self.theta[1]

def load_rows():
    with (HERE / 'data.csv').open() as f:
        return [dict(id=r['id'], entity=r['entity'], time=int(r['time']),
                     x=float(r['x']) if r['x'] else np.nan, y=float(r['y'])) for r in csv.DictReader(f)]

def split_manifest(rows):
    # Each policy is a declared use case, not a search for the best score.
    rng = np.random.default_rng(17)
    ids = rng.permutation(len(rows)).tolist()
    partitions = {'time': [list(range(4)), [4, 5], [6, 7]],
                  'iid': [ids[:4], ids[4:6], ids[6:]],
                  'group': [[i for i,r in enumerate(rows) if r['entity'] in ['u1','u2','u3']],
                            [i for i,r in enumerate(rows) if r['entity'] == 'u4'],
                            [i for i,r in enumerate(rows) if r['entity'] in ['u5','u6']]]}
    results = {}
    for policy, indices in partitions.items():
        sets = dict(zip(['train','validation','test'], indices))
        entity_sets = [{rows[i]['entity'] for i in ix} for ix in indices]
        overlap = sorted(set.union(*(entity_sets[i] & entity_sets[j] for i,j in [(0,1),(0,2),(1,2)])))
        ordered = max(rows[i]['time'] for i in indices[0]) < min(rows[i]['time'] for i in indices[1]) and max(rows[i]['time'] for i in indices[1]) < min(rows[i]['time'] for i in indices[2])
        results[policy] = dict(indices=sets, ids={s:[rows[i]['id'] for i in ix] for s,ix in sets.items()},
                               entity_overlap=overlap, time_ordered=ordered)
    return results

def select_table(rows, indices, invalid=False):
    x = np.array([r['x'] for r in rows]); y = np.array([r['y'] for r in rows])
    tr, va, te = [indices[k] for k in ['train','validation','test']]
    candidates = []
    models = []
    for lam in [0., 1., 10.]:
        p = TablePipeline().fit(x[tr], y[tr], lam, [rows[i]['id'] for i in tr],
                               invalid_preprocess_x=x if invalid else None)
        models.append(p)
        candidates.append(dict(lam=lam, validation_mse=float(np.mean((p.predict(x[va])-y[va])**2))))
    chosen = min(range(len(models)), key=lambda i:(round(candidates[i]['validation_mse'],12), candidates[i]['lam']))
    p = models[chosen]  # Test labels enter only after selection has completed.
    predictions = [dict(id=rows[i]['id'], y=float(y[i]), prediction=float(p.predict([x[i]])[0]),
                        squared_error=float((p.predict([x[i]])[0]-y[i])**2)) for i in te]
    return dict(valid=not invalid, preprocess_fit_ids=([r['id'] for r in rows] if invalid else p.fit_ids),
                mean=p.mean, scale=p.scale, candidates=candidates, selected_lambda=candidates[chosen]['lam'],
                theta=p.theta, test_rows=predictions, test_n=len(te),
                test_mse=float(np.mean([r['squared_error'] for r in predictions])),
                baseline_train_mean=float(y[tr].mean()), baseline_test_mse=float(np.mean((y[tr].mean()-y[te])**2)))

def a02():
    rows = load_rows(); manifests = split_manifest(rows)
    return dict(data_sha256=hashlib.sha256((HERE/'data.csv').read_bytes()).hexdigest(), manifests=manifests,
                protocols={k:select_table(rows,v['indices']) for k,v in manifests.items()},
                invalid_all_data=select_table(rows, manifests['time']['indices'], True))

def a03():
    x = np.array([[1.,1.],[1.,3.],[3.,1.],[3.,3.]])
    y = np.array([6.,12.,10.,16.]); v = np.array([[2.,2.],[4.,1.]])
    mu=x.mean(0); scale=x.std(0); z=(x-mu)/scale
    w=np.array([.5,.25]); b=1.
    lanes={}
    for name,xx,theta in [('raw',x,np.r_[w,b]),('scaled',z,np.r_[w*scale,b+w@mu])]:
        a=np.column_stack([xx,np.ones(4)]); hist=[]
        for step in range(101):
            e=a@theta-y; g=a.T@e/4
            raw_w=theta[:2]/scale if name=='scaled' else theta[:2]
            raw_b=theta[2]-raw_w@mu if name=='scaled' else theta[2]
            hist.append(dict(step=step,theta=theta.copy(),gradient=g,half_mse=float(e@e/8),
                             raw_theta=np.r_[raw_w,raw_b],validation_prediction=v@raw_w+raw_b))
            if step<100: theta=theta-.1*g
        lanes[name]=hist
    # Unit conversion changes optimization geometry but leaves the initial function fixed.
    unit_x=x*np.array([1.,100.]); initial=np.r_[.5,.0025,1.]
    a=np.column_stack([unit_x,np.ones(4)]); e=a@initial-y
    g=a.T@e/4; next_theta=initial-.1*g
    const=x.copy(); const[:,1]=2.; const_scale=const.std(0); const_scale[const_scale==0]=1
    return dict(train_mean=mu,train_scale=scale,lanes=lanes,
                unit100_first_gradient=g,unit100_initial_half_mse=float(e@e/8),
                unit100_after_half_mse=float(np.mean((a@next_theta-y)**2)/2),
                constant_standardized=(const-const.mean(0))/const_scale)

def logistic_train(x,y,lam,steps):
    w=torch.zeros((),dtype=DT,requires_grad=True); b=torch.zeros((),dtype=DT,requires_grad=True)
    hist=[]
    for step in range(steps+1):
        loss=F.binary_cross_entropy_with_logits(x*w+b,y)+lam*w.square()/2
        gw,gb=torch.autograd.grad(loss,(w,b))
        hist.append(dict(step=step,w=w.item(),b=b.item(),objective=loss.item(),gradient=[gw.item(),gb.item()]))
        if step<steps:
            with torch.no_grad(): w-=.5*gw; b-=.5*gb
    return hist

def a04():
    x=tensor([-2,-1,-.5,.5,1,2]); y=tensor([0,0,1,0,1,1])
    z=tensor([-1000,-1000,1000,1000]); targets=tensor([0,1,0,1])
    manual=torch.clamp(z,min=0)-z*targets+torch.log1p(torch.exp(-z.abs()))
    yy=(x>0).to(DT)
    return dict(overlap=logistic_train(x,y,.1,100),
                extreme=dict(logits=z,labels=targets,manual=manual,api=F.binary_cross_entropy_with_logits(z,targets,reduction='none')),
                separable_no_l2=logistic_train(x,yy,0,200),separable_l2=logistic_train(x,yy,.1,200))

def masked_ce(logits,targets):
    valid=targets!=-100
    if not valid.any():
        return dict(valid_count=0,loss=None,update_allowed=False)
    return dict(valid_count=int(valid.sum()),loss=float(F.cross_entropy(logits,targets,ignore_index=-100)),update_allowed=True)

def a05():
    x=tensor([[1,0],[1,.5],[-1,1],[-.5,1],[-.5,-1],[0,-1]])
    y=torch.tensor([0,0,1,1,2,2]); w=torch.zeros((3,2),dtype=DT,requires_grad=True); b=torch.zeros(3,dtype=DT,requires_grad=True)
    logits=x@w.T+b; loss=F.cross_entropy(logits,y); gw,gb=torch.autograd.grad(loss,(w,b))
    first=dict(loss=loss.item(),gradient_w=gw,gradient_b=gb,w=-.3*gw,b=-.3*gb)
    z=tensor([[2,0,-1],[-1,3,0]])
    hard=torch.tensor([0,1]); q=F.one_hot(hard,3).to(DT)*.8+.2/3
    logp=z-torch.logsumexp(z,dim=1,keepdim=True)
    broadcast_wrong=-(q[0]*logp).sum(1).mean()
    hard_mean=F.cross_entropy(z,hard)
    soft_mean=F.cross_entropy(z,q)
    zz=tensor([[1000,0,-1000],[0,0,0],[1,-1,0]]); tt=torch.tensor([2,-100,0])
    return dict(first=first,hard_mean=hard_mean.item(),hard_sum=F.cross_entropy(z,hard,reduction='sum').item(),
                onehot_mean=F.cross_entropy(z,F.one_hot(hard,3).to(DT)).item(),
                soft_mean=soft_mean.item(),soft_manual=float(-(q*logp).sum(1).mean()),
                wrong_broadcast_mean=broadcast_wrong.item(),soft_targets=q,
                masked=masked_ce(zz,tt),all_ignored=masked_ce(zz,torch.full((3,),-100)),
                valid_individual_ce=F.cross_entropy(zz[tt!=-100],tt[tt!=-100],reduction='none'))

def fit_temperature(logits,labels):
    """Only calibration labels. 120 fixed Adam steps, bounded T, no test-based stopping."""
    logt=torch.zeros((),dtype=DT,requires_grad=True)
    opt=torch.optim.Adam([logt],lr=.05)
    hist=[]
    for step in range(121):
        loss=F.binary_cross_entropy_with_logits(logits.detach()/logt.exp(),labels)
        hist.append(dict(step=step,temperature=logt.exp().item(),calibration_nll=loss.item()))
        if step<120:
            opt.zero_grad(); loss.backward(); opt.step()
            with torch.no_grad(): logt.clamp_(np.log(.1),np.log(10.))
    return logt.detach().exp().item(),hist

def decision(p,y,t):
    pred=np.asarray(p)>=t; y=np.asarray(y,dtype=bool)
    tp=int((pred&y).sum()); fp=int((pred&~y).sum()); fn=int((~pred&y).sum()); tn=int((~pred&~y).sum())
    return dict(threshold=float(t),n=len(y),tp=tp,fp=fp,fn=fn,tn=tn,
                precision=tp/(tp+fp) if tp+fp else None,recall=tp/(tp+fn) if tp+fn else None,
                cost=fp+2*fn,cost_per_example=(fp+2*fn)/len(y))

def probability_metrics(z,y,bins=5):
    p=z.sigmoid().numpy(); yy=y.numpy(); records=[]
    bin_id=np.minimum((p*bins).astype(int),bins-1)
    for i in range(bins):
        mask=bin_id==i; n=int(mask.sum())
        records.append(dict(bin=i,left=i/bins,right=(i+1)/bins,n=n,
                            mean_p=float(p[mask].mean()) if n else None,
                            frequency=float(yy[mask].mean()) if n else None))
    ece=sum(r['n']*abs(r['mean_p']-r['frequency']) for r in records if r['n'])/len(p)
    pos=p[yy==1]; neg=p[yy==0]
    auc=float(((pos[:,None]>neg).astype(float)+.5*(pos[:,None]==neg)).mean()) if len(pos) and len(neg) else None
    return dict(n=len(p),positive_count=int(yy.sum()),nll=float(F.binary_cross_entropy_with_logits(z,y)),
                brier=float(np.mean((p-yy)**2)),ece=ece,bins=records,auc=auc)

def a06():
    rng=np.random.default_rng(619)
    data={}
    # Independent draws from the same declared synthetic distribution, unique IDs.
    for name,n in [('train',64),('calibration',48),('threshold',48),('test',64)]:
        x=rng.normal(size=n); prob=1/(1+np.exp(-(1.4*x-.2)))
        y=(rng.random(n)<prob).astype(float)
        data[name]=dict(x=tensor(x),y=tensor(y),ids=[f'{name}-{i:03}' for i in range(n)])
    train=data['train']; hist=logistic_train(train['x'],train['y'],.01,100)
    # Fixed multiplier is a declared confidence-distortion fixture; it never sees evaluation labels.
    w,b=hist[-1]['w'],hist[-1]['b']
    logits={k:3*(v['x']*w+b) for k,v in data.items()}
    temperature,cal_history=fit_temperature(logits['calibration'],data['calibration']['y'])
    p=(logits['threshold']/temperature).sigmoid().numpy()
    candidates=[decision(p,data['threshold']['y'].numpy(),t) for t in [.2,.35,.5,.65,.8]]
    selected=min(candidates,key=lambda d:(d['cost'],d['threshold']))['threshold']
    # Final test evaluation starts here, after both calibrator and threshold are fixed.
    te=data['test']; raw=probability_metrics(logits['test'],te['y']); calibrated=probability_metrics(logits['test']/temperature,te['y'])
    decision_final=decision((logits['test']/temperature).sigmoid().numpy(),te['y'].numpy(),selected)
    errors=[dict(id=te['ids'][i],label=int(te['y'][i]),raw_logit=float(logits['test'][i]),
                 probability=float((logits['test'][i]/temperature).sigmoid())) for i in range(len(te['ids']))
            if bool((logits['test'][i]/temperature).sigmoid()>=selected)!=bool(te['y'][i])]
    # Failure fixture: calibration is perfectly sign-correct, shifted evaluation flips every label.
    fz=tensor([-3,-2,2,3]); fy=tensor([0,0,1,1]); ft,fh=fit_temperature(fz,fy)
    return dict(seed=619,split_ids={k:v['ids'] for k,v in data.items()},model=dict(w=w,b=b,confidence_multiplier=3,steps=100),
                temperature=temperature,calibration_history=cal_history,threshold_candidates=candidates,selected_threshold=selected,
                test_raw=raw,test_calibrated=calibrated,test_decision=decision_final,test_errors=errors,
                test_ece_10_bins=probability_metrics(logits['test']/temperature,te['y'],10)['ece'],
                shifted_failure=dict(logits=fz,calibration_labels=fy,test_labels=1-fy,temperature=ft,calibration_nll_before=fh[0]['calibration_nll'],calibration_nll_after=fh[-1]['calibration_nll'],
                                     test_raw=probability_metrics(fz,1-fy),test_calibrated=probability_metrics(fz/ft,1-fy)))

def write_csv(path,rows):
    with path.open('w',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=list(rows[0])); writer.writeheader(); writer.writerows(rows)

def reliability_svg(report,path):
    parts=['<svg xmlns="http://www.w3.org/2000/svg" width="620" height="380" viewBox="0 0 620 380" role="img" aria-label="Synthetic held-out reliability, five bins">',
           '<rect width="620" height="380" fill="white"/><path d="M60 30V320H560 M60 320L560 30" fill="none" stroke="#999"/>',
           '<text x="250" y="365">Mean predicted probability</text><text x="65" y="20">Observed positive frequency; test n=64</text>']
    for k,color,offset in [('test_raw','#3866d9',0),('test_calibrated','#188778',24)]:
        parts.append(f'<text x="340" y="{45+offset}" fill="{color}">{k}</text>')
        for r in report[k]['bins']:
            if r['n']:
                cx=60+500*r['mean_p']; cy=320-290*r['frequency']
                parts.append(f'<circle cx="{cx}" cy="{cy}" r="5" fill="{color}"/><text x="{cx+7}" y="{cy}" font-size="11">n={r["n"]}</text>')
    for v in [0,.2,.4,.6,.8,1]:
        parts.append(f'<text x="{60+500*v}" y="340">{v}</text><text x="25" y="{324-290*v}">{v}</text>')
    path.write_text(''.join(parts)+'</svg>')

def main():
    parser=argparse.ArgumentParser(); parser.add_argument('--out',type=Path,default=Path('lab-runs/ml_foundations')); args=parser.parse_args()
    torch.set_num_threads(1)
    results={name:fn() for name,fn in [('A01',a01),('A02',a02),('A03',a03),('A04',a04),('A05',a05),('A06',a06)]}
    args.out.mkdir(parents=True,exist_ok=True)
    metadata=dict(python=platform.python_version(),numpy=np.__version__,torch=torch.__version__,device='cpu',dtype='float64',
                  source_sha256=hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),data_sha256=results['A02']['data_sha256'])
    (args.out/'report.json').write_text(json.dumps(dict(metadata=metadata,results=results),default=serialize,indent=2,allow_nan=False)+'\n')
    (args.out/'summary.json').write_text(json.dumps(dict(metadata=metadata,
       A01=dict(first=results['A01']['original']['history'][1],analytic=results['A01']['original']['analytic'],transfer=results['A01']['transfer']['analytic']),
       A02=results['A02']['protocols']['time'], A03=dict(raw_end=results['A03']['lanes']['raw'][-1],scaled_end=results['A03']['lanes']['scaled'][-1]),
       A04=dict(first=results['A04']['overlap'][1],no_l2_end=results['A04']['separable_no_l2'][-1],l2_end=results['A04']['separable_l2'][-1]),
       A05=results['A05'], A06={k:v for k,v in results['A06'].items() if k not in ['split_ids','calibration_history','test_errors']}),default=serialize,indent=2,allow_nan=False)+'\n')
    write_csv(args.out/'regression-curves.csv',[dict(lane=lane,step=r['step'],half_mse=r['half_mse']) for lane,rs in results['A03']['lanes'].items() for r in rs])
    write_csv(args.out/'separable-curves.csv',[dict(dict(lane=lane,**r),gradient=str(r['gradient'])) for lane in ['separable_no_l2','separable_l2'] for r in results['A04'][lane]])
    write_csv(args.out/'reliability.csv',[dict(model=k,**r) for k in ['test_raw','test_calibrated'] for r in results['A06'][k]['bins']])
    reliability_svg(results['A06'],args.out/'reliability.svg')
    print(json.dumps(dict(output=str(args.out),temperature=results['A06']['temperature'],test=results['A06']['test_decision']),ensure_ascii=False))

if __name__=='__main__': main()
