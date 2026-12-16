"""从仓库根运行；不下载，不联网，不用GPU。"""
import argparse
import copy
import csv
import hashlib
import itertools
import json
import math
import platform
import time
from pathlib import Path
import numpy as np
import torch
from torch.nn import functional as F
from models import Towers, FM, SequenceModel, sequence_loss, build_index, load_index, rank, clusters, approximate, fingerprint
ROOT = Path(__file__).resolve().parent


def dataset(seed):
    rng = np.random.default_rng(seed)
    items = rng.normal(size=(32, 3))
    users = rng.normal(size=(96, 3))
    # 只用于生成合成监督；不作为模型特征或初始化。
    teacher = np.array([[1, -.4, .2], [.3, .7, -.1], [-.2, .5, 1.2]])
    positives = (users @ teacher @ items.T).argmax(1)
    exposures = []
    for request in range(72):
        u = float(rng.choice([-1, 1]))
        for item in range(4):
            s, d, p = [(-1, 0., .2), (-1, 1., .8), (1, 0., .8), (1, 1., .2)][item]
            x = [u, s, d, p]
            probability = 1 / (1 + math.exp(-(2.5*u*s + .3*d - .2)))
            exposures.append({'request': request, 'item': item, 'time': request,
                              'mature_at': request+1, 'x': x, 'y': int(rng.random() < probability)})
    sequences = []
    for user in range(24):
        start = user % 6; direction = 1 if user < 12 else -1
        seq = [(start+direction*t) % 6+1 for t in range(8)]
        sequences.append({'user': user, 'time': list(range(8)), 'items': seq})
    return {'synthetic': True, 'seed': seed, 'tower_items': items.tolist(), 'tower_users': users.tolist(),
            'tower_labels': positives.tolist(), 'exposures': exposures, 'sequences': sequences}


def tensor(x, integer=False):
    return torch.tensor(x, dtype=torch.long if integer else torch.float64)


def mean_ndcg(logits, labels, k):
    vals = []
    for row, target in zip(logits.detach().numpy(), labels.tolist()):
        ids = rank(row, k)
        vals.append(1/math.log2(ids.index(target)+2) if target in ids else 0.)
    return float(np.mean(vals))


def fit_candidates(kind, data, protocol):
    if kind == 'tower':
        x, items, y = tensor(data['tower_users']), tensor(data['tower_items']), tensor(data['tower_labels'], True)
        train = slice(0, 64); val = slice(64, 80); test = slice(80, 96)
        make = Towers
        loss = lambda m, sl: F.cross_entropy(m(x[sl], items), y[sl])
        quality = lambda m, sl: {'ndcg': mean_ndcg(m(x[sl], items), y[sl], protocol['top_k']), 'requests': len(y[sl]), 'catalog': len(items)}
    elif kind in ['lr', 'fm']:
        x = tensor([r['x'] for r in data['exposures']]); y = tensor([r['y'] for r in data['exposures']])
        train = slice(0, 48*4); val = slice(48*4, 60*4); test = slice(60*4, 72*4)
        make = lambda: FM(kind == 'fm')
        loss = lambda m, sl: F.binary_cross_entropy_with_logits(m(x[sl]), y[sl])
        def quality(m, sl):
            z = m(x[sl]); prob = z.sigmoid(); yy = y[sl]
            bins = []
            for lo, hi in [(0, .25), (.25, .5), (.5, .75), (.75, 1.000001)]:
                mask = (prob >= lo) & (prob < hi)
                bins.append({'n': int(mask.sum()), 'predicted': float(prob[mask].mean()) if mask.any() else None,
                             'observed': float(yy[mask].mean()) if mask.any() else None})
            requests = []; zero = 0
            for row, truth in zip(z.reshape(-1, 4).detach().numpy(), yy.reshape(-1, 4).numpy()):
                positives = set(np.flatnonzero(truth)); ids = rank(row, protocol['top_k'])
                if not positives: zero += 1; requests.append(None); continue
                dcg = sum(1/math.log2(j+2) for j, i in enumerate(ids) if i in positives)
                idcg = sum(1/math.log2(j+2) for j in range(min(len(positives), protocol['top_k'])))
                requests.append(dcg/idcg)
            return {'brier': float(((prob-yy)**2).mean()), 'calibration_bins': bins,
                    'query_ndcg': requests, 'ndcg': float(np.mean([v for v in requests if v is not None])) if zero < len(requests) else None,
                    'queries_total': len(requests), 'queries_zero_positive': zero, 'candidate_count_per_query': 4}
    else:
        seq = tensor([r['items'] for r in data['sequences']], True)
        make = lambda: SequenceModel(kind == 'causal')
        train, val, test = 5, 6, 7
        def loss(m, n):
            if n == train: return sequence_loss(m, seq[:, :n], seq[:, 1:n+1])
            return F.cross_entropy(m(seq[:, :n])[:, -1], seq[:, n]-1)
        quality = lambda m, n: {'ndcg': mean_ndcg(m(seq[:, :n])[:, -1], seq[:, n]-1, protocol['top_k']), 'reversed_history_ndcg': mean_ndcg(m(seq[:, :n].flip(1))[:, -1], seq[:, n]-1, protocol['top_k']), 'requests': len(seq), 'catalog': 6}
    rows, trained = [], {}
    for lr in protocol['learning_rates']:
        for seed in protocol['parameter_seeds']:
            torch.manual_seed(seed); model = make(); optimizer = torch.optim.SGD(model.parameters(), lr=lr)
            row = {'kind': kind, 'lr': lr, 'seed': seed, 'initial_sha': fingerprint(model), 'parameters': sum(p.numel() for p in model.parameters()), 'losses': []}
            try:
                for _ in range(protocol['steps']):
                    optimizer.zero_grad(set_to_none=True); ell = loss(model, train)
                    if not torch.isfinite(ell): raise ValueError('nonfinite_loss')
                    row['losses'].append(float(ell.detach())); ell.backward(); optimizer.step()
                with torch.no_grad(): row['validation_loss'] = float(loss(model, val))
                row['status'] = 'complete'; row['final_sha'] = fingerprint(model); trained[(lr, seed)] = model
            except (ValueError, RuntimeError) as exc:
                row.update(status='failed', reason=str(exc), validation_loss=None)
            rows.append(row)
    # 按所有种子聚合；失败成员使该学习率失去资格，不从分母删除。
    grid = []
    for lr in protocol['learning_rates']:
        group = [r for r in rows if r['lr'] == lr]
        v = float(np.mean([r['validation_loss'] for r in group])) if all(r['status'] == 'complete' for r in group) else None
        grid.append({'lr': lr, 'validation_loss': v, 'members': len(group)})
    eligible = [r for r in grid if r['validation_loss'] is not None]
    if not eligible: return {'trials': rows, 'grid': grid, 'selected_lr': None, 'test': []}, None
    chosen = min(eligible, key=lambda r: (r['validation_loss'], r['lr']))['lr']
    test_rows = []
    for seed in protocol['parameter_seeds']:
        m = trained[(chosen, seed)]
        with torch.no_grad():
            test_rows.append({'seed': seed, 'loss': float(loss(m, test)), **quality(m, test)})
    return {'trials': rows, 'grid': grid, 'selected_lr': chosen, 'selection_frozen_before_test': True, 'test': test_rows}, trained[(chosen, protocol['parameter_seeds'][0])]


def tower_index(model, data, out, k):
    items = tensor(data['tower_items']); users = tensor(data['tower_users'][80:])
    start = time.perf_counter(); manifest = build_index(model, items, out/'index.npz'); build_seconds = time.perf_counter()-start
    vectors = load_index(model, items, out/'index.npz')
    qs = model.user(users).detach().numpy(); centers, labels = clusters(vectors)
    results = []
    for q, positive in zip(qs, data['tower_labels'][80:]):
        exact = rank(vectors@q, k); approx = []
        for n in [1, 2, 4]:
            ids, scanned = approximate(q, vectors, centers, labels, k, n)
            approx.append({'nprobe': n, 'ids': ids, 'scanned': scanned, 'ann_agreement': len(set(ids)&set(exact))/len(exact), 'positive_hit': int(positive in ids)})
        results.append({'exact': exact, 'positive': positive, 'positive_hit': int(positive in exact), 'approximate': approx})
    # 预热10批，随后100批；不包括建库和已执行的质量对照，包含单查询排序。
    timings = {}
    for mode in ['exact', 'ivf1', 'ivf4']:
        samples = []
        for iteration in range(110):
            t = time.perf_counter_ns()
            for q in qs:
                if mode == 'exact': rank(vectors@q, k)
                else: approximate(q, vectors, centers, labels, k, int(mode[-1]))
            if iteration >= 10: samples.append((time.perf_counter_ns()-t)/len(qs)/1e6)
        timings[mode] = {'batch_average_query_ms_p50': float(np.median(samples)), 'batch_average_query_ms_p95': float(np.quantile(samples, .95)), 'measured_batches': 100, 'queries_per_batch': len(qs)}
    bad = copy.deepcopy(model)
    with torch.no_grad(): bad.item.weight[0, 0] += .01
    rejected = []
    for name, m, catalog in [('parameter_update', bad, items), ('new_item', model, torch.cat([items, tensor([[.1, .2, .3]])]))]:
        try: load_index(m, catalog, out/'index.npz')
        except ValueError as exc: rejected.append({'case': name, 'reason': str(exc)})
    return {'manifest': manifest, 'build_seconds': build_seconds, 'vector_payload_bytes': vectors.nbytes, 'queries': results, 'timing': timings, 'stale_rejections': rejected}


def fm_gradient_probe():
    torch.manual_seed(7); m = FM(); x = tensor([[1., 2., 0., -1.]])
    m.v.data.copy_(tensor([[.2,.1],[.3,-.2],[.1,.4],[-.1,.3]]))
    z = m(x); loss = F.binary_cross_entropy_with_logits(z, tensor([1.])); loss.backward()
    sig = float(z.detach().sigmoid()); v = m.v.detach().numpy(); xx = x.numpy()[0]
    analytic = np.array([(sig-1)*xx[i]*sum((v[j]*xx[j] for j in range(4) if j != i), start=np.zeros(2)) for i in range(4)])
    before = m.v.detach().clone(); grad = m.v.grad.detach().clone()
    torch.optim.SGD(m.parameters(), lr=.1).step()
    zero = FM(); zero.v.data.zero_(); F.binary_cross_entropy_with_logits(zero(x), tensor([1.])).backward()
    return {'x': xx.tolist(), 'v_before': before.tolist(), 'logit': float(z.detach()), 'loss': float(loss.detach()), 'autograd': grad.tolist(), 'independent_gradient': analytic.tolist(), 'max_gradient_error': float(np.max(np.abs(grad.numpy()-analytic))), 'v_after': m.v.tolist(), 'zero_factor_gradient_norm': float(zero.v.grad.norm())}


def sequence_probes(model):
    a = tensor([[1,2,3,4]], True); b = tensor([[1,2,6,5]], True)
    padded = tensor([[1,0,2,3,4,0]], True)
    with torch.no_grad():
        original = model(a)
        future = float((original[:,:2]-model(b)[:,:2]).abs().max())
        unmasked = float((model(a,False)[:,:2]-model(b,False)[:,:2]).abs().max())
        pad = float((original-model(padded)[:,[0,2,3,4]]).abs().max())
        reversed_delta = float((original[:,-1]-model(a.flip(1))[:,-1]).abs().max())
    return {'causal_future_max_difference': future, 'unmasked_future_max_difference': unmasked, 'inserted_padding_max_difference': pad, 'reversal_last_logit_max_difference': reversed_delta, 'valid_labels_original': 4, 'valid_labels_with_padding': 4}


def rerank(items, k, alpha=.8, cap=2, min_rel=0.):
    eligible = [i for i in items if i['relevance'] >= min_rel]
    utility = lambda i: .7*i['relevance']+.2*(i['stars']-1)/4+.1*i['margin']/20
    sim = lambda a,b: .8*(a['topic']==b['topic'])+.2*(a['publisher']==b['publisher'])
    def allowed(prefix, item): return sum(j['publisher']==item['publisher'] for j in prefix) < cap
    def increment(prefix, item): return alpha*utility(item)-(1-alpha)*max([sim(item,j) for j in prefix] or [0])
    def score(order): return sum(increment(order[:t], i) for t,i in enumerate(order))
    selected, trace = [], []
    for _ in range(k):
        rows = [{'id':i['id'], 'allowed':allowed(selected,i), 'increment':increment(selected,i)} for i in eligible if i not in selected]
        choices = [r for r in rows if r['allowed']]
        chosen = min(choices, key=lambda r:(-r['increment'],r['id']))['id'] if choices else None
        trace.append({'rows': rows, 'chosen':chosen})
        if chosen is None: break
        selected.append(next(i for i in eligible if i['id']==chosen))
    capacity = min(k, sum(min(cap, sum(i['publisher']==p for i in eligible)) for p in set(i['publisher'] for i in eligible)))
    feasible = [order for order in itertools.permutations(eligible, capacity) if all(allowed(order[:t],i) for t,i in enumerate(order))]
    best = min(feasible, key=lambda order:(-round(score(order),12),tuple(i['id'] for i in order)))
    return {'k':k, 'alpha':alpha, 'publisher_cap':cap, 'min_relevance':min_rel, 'capacity':capacity, 'greedy':[i['id'] for i in selected], 'trace':trace, 'greedy_objective':score(selected), 'optimal':[i['id'] for i in best], 'optimal_objective':score(best), 'feasible_lists':len(feasible), 'gap':score(best)-score(selected), 'certificate':{'publishers':{p:sum(i['publisher']==p for i in selected) for p in set(i['publisher'] for i in items)},'all_meet_relevance':all(i['relevance']>=min_rel for i in selected)}}


def ips_estimate(logs, clip=None):
    if not logs: return {'supported':None, 'estimate':None}
    if any(row['prob_b'] <= 0 for row in logs): return {'supported':False, 'estimate':None}
    weights = np.array([1/r['prob_b'] if r['action']==1 else 0 for r in logs])
    used = weights if clip is None else np.minimum(weights, clip)
    rewards = np.array([r['reward'] for r in logs])
    return {'supported':True, 'estimate':float(np.mean(used*rewards)), 'n':len(logs), 'matched':int((weights>0).sum()), 'max_weight':float(used.max()), 'ess':float(used.sum()**2/(used@used)) if (used@used)>0 else 0., 'contribution_sd':float(np.std(used*rewards,ddof=1))}


def bandits(protocol, out):
    rows, all_logs = [], []
    for condition in ['confounded', 'rare_support', 'zero_support']:
        for seed in range(protocol['ips_repeats']):
            rng = np.random.default_rng(seed+9000); logs = []
            for t in range(protocol['ips_events']):
                context = int(rng.random()<.5)
                p = [.1,.9][context] if condition=='confounded' else .01 if condition=='rare_support' else 0.
                action = int(rng.random()<p); reward_probability = [[.2,.8],[.6,.4]][context][action]
                logs.append({'condition':condition,'seed':seed,'t':t,'context':context,'prob_b':p,'action':action,'reward':int(rng.random()<reward_probability)})
            naive = [r['reward'] for r in logs if r['action']==1]
            rows.append({'condition':condition, 'seed':seed, 'truth':.6, 'naive_matched_mean':float(np.mean(naive)) if naive else None, 'ips':ips_estimate(logs), 'clipped10':ips_estimate(logs,10)})
            all_logs.extend(logs)
    write_csv(out/'bandit-logs.csv', all_logs)
    summary = []
    for condition in ['confounded','rare_support','zero_support']:
        group = [r for r in rows if r['condition']==condition]
        s = {'condition':condition,'repeats':len(group),'events_per_repeat':protocol['ips_events'],'truth':.6}
        for key in ['naive_matched_mean','ips','clipped10']:
            values = [r[key] if key=='naive_matched_mean' else r[key]['estimate'] for r in group]
            valid = [v for v in values if v is not None]
            s[key] = {'valid':len(valid),'undefined':len(values)-len(valid),'mean':float(np.mean(valid)) if valid else None,'between_repeat_sd':float(np.std(valid,ddof=1)) if len(valid)>1 else None}
        summary.append(s)
    return {'repeats':rows, 'summary':summary, 'known_expected_naive_confounded':.44, 'known_expected_clipped_rare':.06, 'position_example':{'attraction':[.4,.6],'examination':[1,.25],'observed_ctr':[.4,.15]}, 'ab_protocol':{'unit':'user','allocation':'independent 1:1 random assignment once per user', 'sample_size':400, 'window':'7 days, all mature before analysis','primary':'fraction of users returning in 7 days','guardrail':'fraction of users reporting dissatisfaction','stopping':'fixed 400 eligible users and complete windows; no repeated peeking or early efficacy stop','decision':'report group counts, effect and interval; an inconclusive result is retained; synthetic example is not a powered online deployment plan','real_traffic_run':False}}


def write_csv(path, rows):
    with path.open('w', newline='') as f:
        w=csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--out',type=Path,default=Path('lab-runs/recommendation_models'));args=parser.parse_args();args.out.mkdir(parents=True,exist_ok=True)
    protocol=json.loads((ROOT/'protocol.json').read_text())
    if protocol['device']!='cpu' or protocol['dtype']!='float64' or protocol['threads']!=1: raise ValueError('本实验固定CPU float64 单线程')
    torch.set_default_dtype(torch.float64);torch.set_num_threads(1);start=time.perf_counter()
    data=dataset(protocol['seed']);(args.out/'data.json').write_text(json.dumps(data,ensure_ascii=False,indent=2))
    report={'protocol':protocol,'environment':{'python':platform.python_version(),'torch':torch.__version__,'numpy':np.__version__,'device':'cpu','threads':1},'training':{}}
    saved={}
    for kind in ['tower','lr','fm','pool','causal']:
        report['training'][kind],saved[kind]=fit_candidates(kind,data,protocol)
    report['index']=tower_index(saved['tower'],data,args.out,protocol['top_k'])
    report['fm_gradient']=fm_gradient_probe();report['sequence_probes']=sequence_probes(saved['causal'])
    items=json.loads((ROOT/'reranking.json').read_text())['items']
    report['reranking']=[rerank(items,5),rerank(items,6,cap=1),rerank(items,3,min_rel=1)]
    report['bandits']=bandits(protocol,args.out)
    report['elapsed_seconds']=time.perf_counter()-start
    report['sources']={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in [ROOT/'run.py',ROOT/'models.py',ROOT/'protocol.json',ROOT/'reranking.json']}
    (args.out/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2,allow_nan=False))
    summary={'trial_count':sum(len(r['trials']) for r in report['training'].values()),'failures':[r for g in report['training'].values() for r in g['trials'] if r['status']!='complete'],'selection':{k:r['selected_lr'] for k,r in report['training'].items()},'sequence_probes':report['sequence_probes'],'reranking_gaps':[r['gap'] for r in report['reranking']],'ips':report['bandits']['summary'],'elapsed_seconds':report['elapsed_seconds']}
    (args.out/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2,allow_nan=False));print(json.dumps(summary,ensure_ascii=False,indent=2))

if __name__=='__main__':main()
