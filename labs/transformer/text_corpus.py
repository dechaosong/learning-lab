"""Document-isolated character LM path. Reads only files explicitly listed by a manifest."""
import argparse
import copy
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys
import torch
from decoder_lab import Config, Decoder, optimizer, update, evaluate, baseline, environment, save, restore, maximum_difference


def load_corpus(path):
    spec=json.loads(path.read_text())
    docs=[]
    for item in spec['documents']:
        if item['split'] not in ('train','validation') or not item.get('source') or not item.get('license'):
            raise ValueError('Every document needs train/validation split, source, and license')
        file=(path.parent/item['file']).resolve()
        if path.parent.resolve() not in file.parents or not file.is_file():
            raise ValueError('Document must be a regular file inside the corpus directory')
        raw=file.read_bytes()
        text=raw.decode('utf-8').strip()
        if not text:
            raise ValueError('Empty document')
        docs.append({**item,'sha256':hashlib.sha256(raw).hexdigest(),'text':text})
    if len({d['file'] for d in docs}) != len(docs) or len({d['sha256'] for d in docs}) != len(docs):
        raise ValueError('Repeated document/file content across the manifest')
    if not any(d['split']=='train' for d in docs) or not any(d['split']=='validation' for d in docs):
        raise ValueError('Need independent train and validation documents')
    chars=sorted(set(''.join(d['text'] for d in docs if d['split']=='train')))
    tokens=['<BOS>','<EOS>','<UNK>']+chars
    mapping={c:i for i,c in enumerate(tokens)}
    rows={'train':[],'validation':[]}
    # Nonoverlapping target chunks preserve full coverage without reclassifying document splits.
    for doc in docs:
        seq=[0]+[mapping.get(c,2) for c in doc['text']]+[1]
        for begin in range(0,len(seq)-1,32):
            chunk=seq[begin:begin+33]
            rows[doc['split']].append({'template':doc['file'], 'ids':chunk})
    manifest={'version':spec['version'], 'documents':docs, 'tokenizer':tokens, 'context':32,'split_unit':'document; declared before chunking','target_chunk':'nonoverlap; each next-token label covered once; contexts reset per chunk'}
    return rows,manifest


def evaluate_rows(model, rows):
    # Evaluate separately so variable-length rows have no padding. Weight by target count.
    metrics=[evaluate(model,[r]) for r in rows]
    n=sum(m['tokens'] for m in metrics)
    nll=sum(m['nll']*m['tokens'] for m in metrics)/n
    import math
    return {'nll':nll,'perplexity':math.exp(nll),'tokens':n,'accuracy':sum(m['accuracy']*m['tokens'] for m in metrics)/n}


def step_one(model,opt,rng,step,rows):
    # Sample one document chunk; no hidden padding or ignored denominator.
    index=int(torch.randint(len(rows),(1,),generator=rng))
    record=update(model,opt,rng,step,[rows[index]])
    record['document_chunk']=index
    return record


def snapshot(model,opt,rng,step,rows):
    return {'record':step_one(model,opt,rng,step,rows),'parameters':copy.deepcopy(model.state_dict()),'optimizer':copy.deepcopy(opt.state_dict()),'sampler_rng':rng.get_state(),'torch_rng':torch.get_rng_state()}


def main():
    p=argparse.ArgumentParser()
    p.add_argument('--manifest',type=Path,default=Path(__file__).parent/'corpus/manifest.json')
    p.add_argument('--output',type=Path,default=Path('runs/transformer-text'))
    p.add_argument('--steps',type=int,default=160)
    p.add_argument('--worker-checkpoint',type=Path)
    args=p.parse_args()
    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    rows,manifest=load_corpus(args.manifest.resolve())
    if args.worker_checkpoint:
        m,opt,rng,state=restore(args.worker_checkpoint,manifest)
        torch.save(snapshot(m,opt,rng,state['step'],rows['train']),args.output)
        return
    if not 1<=args.steps<=2000:
        raise ValueError('CPU budget: 1..2000 updates per mode')
    args.output.mkdir(parents=True,exist_ok=True)
    torch.manual_seed(23)
    c=Config(vocab=len(manifest['tokenizer']),width=32,heads=4,layers=1,ff=64,context=32)
    initial=Decoder(c)
    # Baseline accepts variable rows and computes a token-weighted mean.
    b=[baseline(rows['train'],[r],c.vocab) for r in rows['validation']]
    denom=sum(x['tokens'] for x in b)
    report={'environment':environment(),'protocol':'fixed document split; train-only char vocabulary; unknown validation chars become UNK; no quality pass threshold', 'manifest':manifest,'total_parameters':sum(p.numel() for p in initial.parameters()),'untrained':evaluate_rows(initial,rows['validation']), 'bigram':{'nll':sum(x['nll']*x['tokens'] for x in b)/denom,'perplexity':math.exp(sum(x['nll']*x['tokens'] for x in b)/denom),'tokens':denom}, 'validation_unknown_tokens':sum(r['ids'].count(2) for r in rows['validation']), 'steps_per_mode':args.steps}
    for mode in ['head-only','full']:
        model=copy.deepcopy(initial);opt=optimizer(model,mode);rng=torch.Generator().manual_seed(42)
        logs=[]
        for step in range(args.steps):
            record=step_one(model,opt,rng,step,rows['train'])
            logs.append({k:v for k,v in record.items() if k!='gradients'})
        path=args.output/f'{mode}.pt'
        save(path,model,opt,rng,args.steps,mode,manifest)
        reference=snapshot(model,opt,rng,args.steps,rows['train'])
        child=args.output/'resumed-next-step.pt'
        subprocess.run([sys.executable,str(Path(__file__).resolve()),'--manifest',str(args.manifest.resolve()),'--worker-checkpoint',str(path.resolve()),'--output',str(child.resolve())],check=True)
        error=maximum_difference(reference,torch.load(child,weights_only=True))
        if error>1e-7: raise AssertionError(error)
        model,_,_,_=restore(path,manifest)
        model.eval()
        generated=[0]
        with torch.no_grad():
            for _ in range(24):
                z,_=model(torch.tensor([generated]));n=int(z[0,-1].argmax());generated.append(n)
                if n==1:break
        report[mode]={'train':evaluate_rows(model,rows['train']),'validation':evaluate_rows(model,rows['validation']),'resume_new_process_max_abs':error,'generated':''.join(manifest['tokenizer'][i] for i in generated),'trainable_parameters':sum(p.numel() for p in model.parameters() if p.requires_grad)}
        (args.output/f'{mode}.jsonl').write_text(''.join(json.dumps(r)+'\n' for r in logs))
    (args.output/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2))
    (args.output/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
    print(json.dumps({k:v for k,v in report.items() if k!='manifest'},ensure_ascii=False,indent=2))

if __name__=='__main__':main()
