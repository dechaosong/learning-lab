"""Real frozen text encoding and bounded recommendation comparisons on CPU.

Raw MovieLens rows and per-user artifacts remain in ignored local directories.
Only aggregate derived measurements are copied into the course evidence.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import platform
import resource
import time
import numpy as np
import torch
from torch.nn import functional as F
from transformers import AutoModel, AutoTokenizer
from .download import DESTINATION, MODEL, REVISION, ROOT, sha256
from .download_data import DIRECTORY

HERE = Path(__file__).resolve().parent
PROTOCOL = {'users_max_id': 120, 'items_max_id': 400, 'positive_rating_at_least': 4,
    'train_before': '1997-11-01', 'validation_before': '1998-01-01', 'test_before': '1998-03-01',
    'catalog_released_before': '1997-11-01', 'controlled_cold_item_modulus': 17,
    'missing_text_item_modulus': 29, 'max_text_tokens': 64, 'encoding_batch': 16,
    'threads': 1, 'k': 10, 'mf_rank': 16, 'mf_seeds': [11, 22, 33], 'mf_lrs': [.01, .03],
    'mf_updates': 100, 'mf_batch': 64, 'mf_weight_decay': .001,
    'fusion_alphas': [0., .25, .5, .75, 1.]}

def dump(path, data): path.write_text(json.dumps(data, indent=2, allow_nan=False)+'\n')
def canonical(data): return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
def timestamp(day): return datetime.strptime(day, '%Y-%m-%d').replace(tzinfo=timezone.utc).timestamp()
def normalize(x): return x / np.maximum(np.linalg.norm(x, axis=-1, keepdims=True), 1e-12)

def bound_arrays(directory, filename, binding_file, expected):
    actual=json.loads((directory/binding_file).read_text())
    if actual != expected: raise ValueError('Artifact identity mismatch; rebuild derived state')
    if sha256(directory/filename) != expected['payload_sha256']: raise ValueError('Artifact payload mismatch')
    with np.load(directory/filename,allow_pickle=False) as z:
        arrays={k:z[k] for k in z.files}
    if any(not np.isfinite(v).all() for v in arrays.values()): raise ValueError('Nonfinite artifact')
    return arrays

def load_data():
    manifest = json.loads((HERE/'evidence/dataset-manifest.json').read_text())
    for name, info in manifest['files'].items():
        if sha256(DIRECTORY/name) != info['sha256']: raise ValueError('Dataset content mismatch: '+name)
    genres = {int(line.split('|')[1]): line.split('|')[0] for line in (DIRECTORY/'u.genre').read_text().splitlines() if line}
    items = []
    for line in (DIRECTORY/'u.item').read_text(encoding='latin-1').splitlines():
        fields = line.split('|'); item = int(fields[0])
        if item > PROTOCOL['items_max_id']: continue
        try: release = datetime.strptime(fields[2], '%d-%b-%Y').replace(tzinfo=timezone.utc).timestamp()
        except ValueError: continue  # Unknown release cannot satisfy the declared availability gate.
        if release >= timestamp(PROTOCOL['catalog_released_before']): continue
        text = fields[1] + '. Genres: ' + ', '.join(genres[i] for i, v in enumerate(fields[5:]) if v == '1') + '.'
        items.append({'id': item, 'text': text})
    index = {r['id']: i for i, r in enumerate(items)}; n = PROTOCOL['users_max_id']; m = len(items)
    splits = {s: np.zeros((n,m), dtype=bool) for s in ['train','validation','test']}; counts = {s:0 for s in splits}
    removed_cold = 0
    for line in (DIRECTORY/'u.data').read_text().splitlines():
        u, i, rating, when = map(int,line.split())
        if u > n or i not in index or rating < PROTOCOL['positive_rating_at_least']: continue
        split = ('train' if when < timestamp(PROTOCOL['train_before']) else
                 'validation' if when < timestamp(PROTOCOL['validation_before']) else
                 'test' if when < timestamp(PROTOCOL['test_before']) else None)
        if split is None: continue
        if split == 'train' and i % PROTOCOL['controlled_cold_item_modulus'] == 0:
            removed_cold += 1; continue
        splits[split][u-1,index[i]] = True; counts[split] += 1
    if not splits['train'].any() or not splits['validation'].any() or not splits['test'].any(): raise ValueError('Empty split')
    # Repeated known positives are outside this next-new-item evaluation.
    for split in ['validation','test']: splits[split] &= ~splits['train']
    return manifest, items, splits, {'rows_before_seen_filter': counts, 'controlled_train_positives_removed': removed_cold,
        'users':n, 'catalog_items':m, 'positive_pairs_after_seen_filter':{k:int(v.sum()) for k,v in splits.items()}}

def encode(items, out):
    manifest = json.loads((HERE/'evidence/model-manifest.json').read_text())
    for name, info in manifest['files'].items():
        if sha256(DESTINATION/name) != info['sha256']: raise ValueError('Encoder content mismatch')
    tok=AutoTokenizer.from_pretrained(DESTINATION,local_files_only=True,trust_remote_code=False)
    model=AutoModel.from_pretrained(DESTINATION,local_files_only=True,trust_remote_code=False,use_safetensors=True).eval()
    for p in model.parameters():p.requires_grad_(False)
    vectors=[]; lengths=[]; start=time.perf_counter()
    with torch.inference_mode():
        for offset in range(0,len(items),PROTOCOL['encoding_batch']):
            texts=[r['text'] for r in items[offset:offset+PROTOCOL['encoding_batch']]]
            unpadded=tok(texts,truncation=False)['input_ids'];lengths.extend(map(len,unpadded))
            if any(len(x)>PROTOCOL['max_text_tokens'] for x in unpadded):raise ValueError('Text budget exceeded; no silent truncation')
            batch=tok(texts,padding=True,truncation=False,return_tensors='pt');hidden=model(**batch).last_hidden_state
            mask=batch['attention_mask'].unsqueeze(-1);mean=(hidden*mask).sum(1)/mask.sum(1)
            vectors.append(F.normalize(mean,p=2,dim=1).cpu().numpy())
    seconds=time.perf_counter()-start;v=np.concatenate(vectors)
    binding={'model':MODEL,'revision':REVISION,'model_files':manifest['files'],'text_sha256':canonical(items),
        'pooling':'attention-mask mean including model special tokens then L2 normalize',
        'max_tokens':PROTOCOL['max_text_tokens'],'dtype':'float32','shape':list(v.shape)}
    np.savez(out/'embeddings.npz',vectors=v);binding['payload_sha256']=sha256(out/'embeddings.npz');dump(out/'embedding-binding.json',binding)
    reloaded=bound_arrays(out,'embeddings.npz','embedding-binding.json',binding)['vectors']
    if not np.array_equal(v,reloaded):raise ValueError('Embedding roundtrip mismatch')
    return v,{'binding':binding,'parameters':sum(p.numel() for p in model.parameters()),'seconds':seconds,
        'tokens':sum(lengths),'max_actual_tokens':max(lengths),'vector_payload_bytes':v.nbytes,'roundtrip_max_error':0.,
        'process_peak_rss_bytes':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss*(1 if platform.system()=='Darwin' else 1024),
        'peak_scope':'whole process through load and encoding, not incremental model memory; CPU no GPU allocated measure'}

def ranking(scores,seen):
    # Stable column order is ascending original item ID.
    if np.shape(scores)!=np.shape(seen) or np.ndim(seen)!=2 or np.asarray(seen).dtype!=np.bool_:
        raise ValueError('Expected matching score/boolean seen matrices')
    eligible=~np.asarray(seen) & np.isfinite(scores)
    if np.any(eligible.sum(1)<PROTOCOL['k']):
        raise ValueError('Fewer than K eligible items; require unseen items with finite scores')
    scores=np.where(eligible,scores,-np.inf)
    return np.argsort(-scores,axis=1,kind='stable')[:,:PROTOCOL['k']]

def evaluate(scores, targets, seen, slice_mask=None):
    ranked=ranking(scores,seen);truth=targets if slice_mask is None else targets & slice_mask[None,:]
    recalls=[];ndcgs=[];hits=0;denominator=int(truth.sum())
    for u in range(len(truth)):
        positives=int(truth[u].sum())
        if not positives:continue
        flags=truth[u,ranked[u]].astype(float);found=float(flags.sum());hits+=int(found)
        recalls.append(found/positives);idcg=sum(1/np.log2(i+2) for i in range(min(PROTOCOL['k'],positives)))
        ndcgs.append(float((flags/np.log2(np.arange(len(flags))+2)).sum()/idcg))
    return {'k':PROTOCOL['k'],'queries_total':len(truth),'queries_with_positives':len(recalls),'queries_without_positives':len(truth)-len(recalls),
        'macro_recall':None if not recalls else float(np.mean(recalls)),
        'macro_ndcg':None if not ndcgs else float(np.mean(ndcgs)),
        'hits':hits,'positive_denominator':denominator,'micro_recall':None if not denominator else hits/denominator}

def percentile(scores):
    # Rank transform with average tied ranks, so equal scores remain equal.
    result=np.empty_like(scores,dtype=np.float64)
    for u,row in enumerate(scores):
        values,inv,counts=np.unique(row,return_inverse=True,return_counts=True)
        cumulative=np.cumsum(counts);ranks=(cumulative-counts+(counts-1)/2)/max(1,len(row)-1)
        result[u]=ranks[inv]
    return result

def baselines(train,vectors):
    count=train.sum(0);pop=np.broadcast_to(np.log1p(count),train.shape).copy()
    binary=train.astype(np.float32);item_norm=normalize(binary.T);similarity=item_norm@item_norm.T;np.fill_diagonal(similarity,0.)
    cf=binary@similarity;profile=normalize(binary@vectors);semantic=profile@vectors.T
    cold_users=~train.any(1)
    cf[cold_users]=pop[cold_users];semantic[cold_users]=pop[cold_users]
    return {'popularity':pop,'item_cf':cf,'text':semantic}

def query_timings(train,vectors):
    popularity=np.log1p(train.sum(0));nanoseconds=[]
    for repeat in range(4):
        for seen in train:
            started=time.perf_counter_ns()
            scores=(normalize(vectors[seen].mean(0,keepdims=True))@vectors.T)[0] if seen.any() else popularity.copy()
            scores=scores.copy();scores[seen]=-np.inf;np.argsort(-scores,kind='stable')[:PROTOCOL['k']]
            if repeat: nanoseconds.append(time.perf_counter_ns()-started)
    return {'warmup_queries':len(train),'measured_queries':len(nanoseconds),'nanoseconds':nanoseconds,
        'p50_ns':float(np.percentile(nanoseconds,50)),'p95_ns':float(np.percentile(nanoseconds,95)),
        'scope':'single-thread sequential in-memory semantic profile + full catalog dot product + seen mask + stable topK; includes cold-user fallback, excludes model loading/encoding/IO/network/concurrency'}

def fit_mf(train,seed,lr):
    torch.manual_seed(seed);rng=np.random.default_rng(seed);u,i=np.where(train);warm=np.flatnonzero(train.any(0))
    if not len(u) or len(warm)<2:raise ValueError('Insufficient train positives')
    users=torch.nn.Embedding(train.shape[0],PROTOCOL['mf_rank']);items=torch.nn.Embedding(train.shape[1],PROTOCOL['mf_rank'])
    torch.nn.init.normal_(users.weight,std=.1);torch.nn.init.normal_(items.weight,std=.1)
    optimizer=torch.optim.AdamW([*users.parameters(),*items.parameters()],lr=lr,weight_decay=PROTOCOL['mf_weight_decay'],foreach=False)
    history=[]
    for step in range(PROTOCOL['mf_updates']):
        draw=rng.integers(len(u),size=PROTOCOL['mf_batch']);bu=u[draw];positive=i[draw];negative=[]
        for user in bu:
            candidates=warm[~train[user,warm]]
            if not len(candidates):raise ValueError('User has no unknown training candidate')
            negative.append(int(rng.choice(candidates)))
        score=(users(torch.tensor(bu))*(items(torch.tensor(positive))-items(torch.tensor(negative)))).sum(-1)
        loss=F.softplus(-score).mean();optimizer.zero_grad(set_to_none=True);loss.backward();optimizer.step();history.append(float(loss.detach()))
    with torch.no_grad():scores=(users.weight@items.weight.T).numpy();scores[:,~train.any(0)]=-np.inf
    return scores,{'seed':seed,'lr':lr,'loss':history,'updates':len(history),'positive_reads':len(history)*PROTOCOL['mf_batch'],
        'parameters':sum(p.numel() for p in [users.weight,items.weight])},users.weight.detach().numpy(),items.weight.detach().numpy()

def main():
    p=argparse.ArgumentParser();p.add_argument('--out',type=Path,required=True);a=p.parse_args()
    if a.out.exists():raise ValueError('Use a new output directory')
    a.out.mkdir(parents=True);torch.set_num_threads(PROTOCOL['threads']);dump(a.out/'protocol.json',PROTOCOL)
    dataset_manifest,items,splits,counts=load_data();train=splits['train'];vectors,encoding=encode(items,a.out)
    # Saving local inputs makes reruns auditable, but this file is not redistributed.
    dump(a.out/'local-items.json',items);np.savez(a.out/'local-splits.npz',**splits)
    start=time.perf_counter();scores=baselines(train,vectors);score_seconds=time.perf_counter()-start
    online_timing=query_timings(train,vectors)
    pcf,ptext=percentile(scores['item_cf']),percentile(scores['text'])
    fusion=[{'alpha':alpha,**evaluate((1-alpha)*pcf+alpha*ptext,splits['validation'],train)} for alpha in PROTOCOL['fusion_alphas']]
    chosen_alpha=max(fusion,key=lambda r:(r['macro_ndcg'],-r['alpha']))['alpha']
    trials=[];trained={};cold_users=~train.any(1)
    for lr in PROTOCOL['mf_lrs']:
        for seed in PROTOCOL['mf_seeds']:
            s,r,u,v=fit_mf(train,seed,lr);s[cold_users]=scores['popularity'][cold_users]
            r['validation']=evaluate(s,splits['validation'],train);trials.append(r);trained[(lr,seed)]=(s,u,v)
    chosen_lr=max(PROTOCOL['mf_lrs'],key=lambda lr:(np.mean([r['validation']['macro_ndcg'] for r in trials if r['lr']==lr]),-lr))
    selection={'fusion_alpha':chosen_alpha,'mf_lr':chosen_lr,'rule':'validation macro NDCG@10; ties smaller alpha/lr; all three MF seeds averaged',
        'protocol_sha256':canonical(PROTOCOL),'frozen_before_test':True}
    dump(a.out/'selection.json',selection)
    # Final test first used here, after both choices have been written.
    scores['fusion']=(1-chosen_alpha)*pcf+chosen_alpha*ptext
    masked=vectors.copy();masked[[r['id']%PROTOCOL['missing_text_item_modulus']==0 for r in items]]=0.
    scores['text_masked']=baselines(train,masked)['text']
    for seed in PROTOCOL['mf_seeds']:
        scores[f'mf_seed{seed}']=trained[(chosen_lr,seed)][0]
    item_counts=train.sum(0);positive_counts=item_counts[item_counts>0];threshold=float(np.quantile(positive_counts,.25))
    masks={'all':np.ones(len(items),dtype=bool),'no_train_positive':item_counts==0,
           'warm':item_counts>0,'long_tail_warm':(item_counts>0)&(item_counts<=threshold),
           'controlled_text_missing':np.array([r['id']%PROTOCOL['missing_text_item_modulus']==0 for r in items])}
    evaluations={name:{slice_name:evaluate(score,splits['test'],train,mask) for slice_name,mask in masks.items()} for name,score in scores.items()}
    user_slices={name:{label:evaluate(score[users],splits['test'][users],train[users])
        for label,users in [('has_train_history',~cold_users),('no_train_history',cold_users)]} for name,score in scores.items()}
    # Serialize selected MF seed11 plus identity, and reconstruct all candidate scores.
    original,u,v=trained[(chosen_lr,PROTOCOL['mf_seeds'][0])]
    np.savez(a.out/'selected-mf.npz',users=u,items=v);loaded=np.load(a.out/'selected-mf.npz',allow_pickle=False)
    rebuilt=loaded['users']@loaded['items'].T;rebuilt[:,item_counts==0]=-np.inf;rebuilt[cold_users]=scores['popularity'][cold_users]
    finite=np.isfinite(rebuilt)&np.isfinite(original)
    if not np.array_equal(rebuilt[~finite],original[~finite]):raise ValueError('Model reload changed nonfinite entries')
    error=float(np.max(np.abs(rebuilt[finite]-original[finite]))) if finite.any() else 0.;list_equal=np.array_equal(ranking(rebuilt,train),ranking(original,train))
    if error>1e-6 or not list_equal:raise ValueError('Model reload changed rankings')
    binding={'protocol_sha256':canonical(PROTOCOL),'dataset_archive_sha256':dataset_manifest['archive_sha256'],
        'catalog_sha256':canonical(items),'train_mask_sha256':hashlib.sha256(train.tobytes()).hexdigest(),
        'embedding_binding_sha256':canonical(encoding['binding']),'selected_lr':chosen_lr,'seed':PROTOCOL['mf_seeds'][0],
        'payload_sha256':sha256(a.out/'selected-mf.npz')};dump(a.out/'model-binding.json',binding)
    checked=bound_arrays(a.out,'selected-mf.npz','model-binding.json',binding)
    if not np.array_equal(checked['users'],u) or not np.array_equal(checked['items'],v):raise ValueError('Bound model mismatch')
    report={'protocol':PROTOCOL,'environment':{'python':platform.python_version(),'torch':str(torch.__version__),'device':'cpu','threads':1},
        'dataset_manifest':dataset_manifest,'counts':counts,'encoding':encoding,'baseline_scoring_seconds':score_seconds,'online_timing':online_timing,
        'train_cold_users':int(cold_users.sum()),'test_cold_user_queries':int((cold_users & splits['test'].any(1)).sum()),
        'slice_catalog_counts':{k:int(v.sum()) for k,v in masks.items()},'long_tail_train_threshold':threshold,
        'fusion_validation':fusion,'mf_trials':trials,'selection':selection,'test':evaluations,'test_user_slices':user_slices,
        'reload':{'scores_max_abs':error,'all_lists_equal':bool(list_equal),'binding':binding},
        'source_sha256':{str(path.relative_to(ROOT)):sha256(path) for path in [Path(__file__),HERE/'download.py',HERE/'download_data.py']},
        'scope':'Fixed ID-bounded subset, historical release gate but retrospectively curated text/catalog; no guarantee historical availability. Ratings>=4 are observed positives, unknown negatives are not dislikes. Cold items include controlled positive withholding. Text missing is controlled masking. Static train-only history through validation/test; aggregate research illustration, no causal benefit or production claim. Raw rows and per-user artifacts remain local.'}
    dump(a.out/'report.json',report);print(json.dumps({'counts':counts,'selection':selection,'slices':report['slice_catalog_counts'],
        'test':{k:v['all'] for k,v in evaluations.items()},'reload':{'error':error,'lists_equal':bool(list_equal)}},indent=2))

if __name__=='__main__':main()
