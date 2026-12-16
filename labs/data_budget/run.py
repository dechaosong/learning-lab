"""E01 provenance/token ledger and E03 bounded real training curves (CPU)."""
import argparse
from dataclasses import asdict
import hashlib
import json
import math
from pathlib import Path
import re
import time
import unicodedata
import numpy as np
import torch
from transformers import AutoTokenizer
from labs.pretrained_adaptation.download import DESTINATION
from labs.transformer.decoder_lab import Config, Decoder, batch, dataset, environment, evaluate

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
PROTOCOL = {'widths': [16, 32, 64], 'seeds': [11, 22, 33], 'updates': 80,
            'checkpoints': [20, 40, 80], 'batch_size': 8, 'lr': .003,
            'heads': 4, 'layers': 1, 'ff_ratio': 2, 'threads': 1,
            'token_budget': 512, 'mix_weights': {'introduction.rst': 3, 'controlflow.rst': 1}}

def sha(value): return hashlib.sha256(value).hexdigest()
def dump(path, data): path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
def clean(text):
    # Preserve code indentation and line structure. Never use the dedup key as payload.
    return '\n'.join(line.rstrip() for line in text.replace('\r\n', '\n').split('\n')).strip('\n')
def key(text): return ' '.join(unicodedata.normalize('NFKC', text).split())
def shingles(text):
    words = key(text).split()
    return set(zip(words, words[1:])) if len(words) > 1 else set(words)
def similar(a, b):
    x, y = shingles(a), shingles(b)
    return len(x & y) / len(x | y) if x | y else 0.

def quota(weights, total):
    if type(total) is not int or total < 0 or not weights or any(v < 0 for v in weights.values()) or sum(weights.values()) <= 0:
        raise ValueError('Nonnegative integer token budget and positive total source weight required')
    target = {k: total * v / sum(weights.values()) for k, v in weights.items()}
    q = {k: math.floor(v) for k, v in target.items()}
    for k in sorted(weights, key=lambda k: (-(target[k] - q[k]), k))[:total - sum(q.values())]: q[k] += 1
    return q

def corpus():
    manifest = json.loads((HERE / 'sources/manifest.json').read_text())
    rows = []
    for source in manifest['files']:
        raw = (HERE / 'sources' / source['file']).read_bytes()
        if sha(raw) != source['sha256']: raise ValueError('Source changed: ' + source['file'])
        if source['file'] == 'LICENSE': continue
        # Public fixed extraction rule; this is an educational sample, not random sampling.
        paragraphs = [p for p in re.split(r'\n\s*\n', raw.decode()) if len(p.strip()) >= 120][:12]
        for i, p in enumerate(paragraphs):
            rows.append({'id': source['file'] + ':' + str(i), 'source': source['file'],
                         'origin': source['file'], 'split': 'validation' if source['file'] == 'datastructures.rst' else 'train',
                         'text': p, 'derived': False})
    # Explicit injected fault copies, never described as natural corpus contamination.
    for suffix, original, transform in [('exact', rows[0], lambda s: s),
        ('near', rows[1], lambda s: s + ' Educational duplicate marker.'),
        ('validation-copy', next(r for r in rows if r['split'] == 'validation'), lambda s: s)]:
        rows.append({**original, 'id': 'injected:' + suffix, 'split': 'train',
                     'text': transform(original['text']), 'derived': True})
    return manifest, rows

def prepare(tok):
    manifest, rows = corpus(); ledger = []; kept = []
    validation = [r for r in rows if r['split'] == 'validation']
    for row in rows:
        payload = clean(row['text']); reason = None; matched = None
        if row['split'] == 'validation': reason = 'held-out-source'
        else:
            matched = next((r['id'] for r in validation if r['origin'] == row['origin'] or similar(payload, r['text']) >= .75), None)
            if matched: reason = 'known-validation-origin-or-near-match'
            else:
                matched = next((r['id'] for r in kept if key(payload) == key(r['payload'])), None)
                if matched: reason = 'exact-duplicate'
                else:
                    matched = next((r['id'] for r in kept if similar(payload, r['payload']) >= .75), None)
                    if matched: reason = 'near-duplicate'
        item = {**row, 'payload': payload, 'reason': reason or 'kept', 'matched': matched,
                'token_ids': tok.encode(payload, add_special_tokens=False)}
        ledger.append(item)
        if reason is None: kept.append(item)
    pools = {name: [r for r in kept if r['source'] == name] for name in PROTOCOL['mix_weights']}
    if any(not pool or sum(len(r['token_ids']) for r in pool) == 0 for pool in pools.values()):
        raise ValueError('A declared source pool is empty; refuse silent reweighting')
    quotas = quota(PROTOCOL['mix_weights'], PROTOCOL['token_budget']); exposures = []
    for source, count in quotas.items():
        stream = [(r['id'], i, token) for r in pools[source] for i, token in enumerate(r['token_ids'])]
        for n in range(count):
            record, offset, token = stream[n % len(stream)]
            exposures.append({'source': source, 'record': record, 'offset': offset, 'id': token, 'cycle': n // len(stream)})
    # Same nominal 3:1 ratio applied to document selections, not to tokens.
    doc_draws = [pools[s][i % len(pools[s])] for s, w in PROTOCOL['mix_weights'].items() for i in range(w)]
    doc_tokens = {s: sum(len(r['token_ids']) for r in doc_draws if r['source'] == s) for s in pools}
    code = next(r for r in rows if '>>> ' in r['text'] and '\n   ' in r['text'])
    return {'source_manifest': manifest, 'ledger': ledger, 'quotas': quotas, 'exposures': exposures,
            'unique_positions': len({(r['record'], r['offset']) for r in exposures}),
            'document_ratio_token_counts': doc_tokens,
            'cleaning_audit': {'record': code['id'], 'original': code['text'], 'preserved': clean(code['text']),
                               'wrong_whitespace_collapse': key(code['text']),
                               'candidate_min_chars_200_would_remove': [r['id'] for r in kept if len(r['payload']) < 200]},
            'scope': 'Fixed first12 long paragraphs/source; whole-file validation holdout; injected copies labeled. RST markup retained, no packing, no model training, no PII scan, no claim that no near match proves no contamination.'}

def log_fit(rows):
    x = np.array([[1., math.log(r['parameters']), math.log(r['target_reads'])] for r in rows])
    y = np.log([r['nll'] for r in rows]); coefficient, _, rank, singular = np.linalg.lstsq(x, y, rcond=None)
    if rank != 3: raise ValueError('Cannot identify three descriptive coefficients')
    predicted = np.exp(x @ coefficient)
    return {'intercept': float(coefficient[0]), 'parameter_exponent': float(coefficient[1]),
            'token_exponent': float(coefficient[2]), 'rank': int(rank),
            'singular_values': singular.tolist(), 'residuals': [float(r['nll'] - p) for r, p in zip(rows, predicted)],
            'predictions': predicted.tolist(), 'max_abs_residual': float(max(abs(r['nll'] - p) for r, p in zip(rows, predicted)))}

def curves():
    results = []; splits = dataset()
    for width in PROTOCOL['widths']:
        for seed in PROTOCOL['seeds']:
            torch.manual_seed(seed); config = Config(width=width, heads=PROTOCOL['heads'], layers=PROTOCOL['layers'], ff=PROTOCOL['ff_ratio'] * width)
            model = Decoder(config); opt = torch.optim.AdamW(model.parameters(), lr=PROTOCOL['lr'], weight_decay=0., foreach=False)
            rng = torch.Generator().manual_seed(seed + 1000); reads = 0; curve = []; updates = []
            n = sum(p.numel() for p in model.parameters()); start = time.perf_counter()
            for step in range(1, PROTOCOL['updates'] + 1):
                indices = torch.randperm(len(splits['train']), generator=rng)[:PROTOCOL['batch_size']].tolist()
                x, y = batch([splits['train'][i] for i in indices]); opt.zero_grad(set_to_none=True)
                logits, _ = model(x); loss = torch.nn.functional.cross_entropy(logits.flatten(0, 1), y.flatten()); loss.backward()
                norm = torch.nn.utils.clip_grad_norm_(model.parameters(), 1.); opt.step(); reads += y.numel()
                updates.append({'step': step, 'indices': indices, 'loss': float(loss.detach()), 'unclipped_norm': float(norm), 'target_reads': reads})
                if step in PROTOCOL['checkpoints']:
                    metric = evaluate(model, splits['validation']); curve.append({'parameters': n, 'step': step, 'target_reads': reads,
                        'surrogate_6ND': 6 * n * reads, **metric})
            results.append({'width': width, 'seed': seed, 'config': asdict(config), 'parameters': n,
                            'seconds_including_validation': time.perf_counter() - start, 'updates': updates, 'curve': curve})
    means = []
    for width in PROTOCOL['widths']:
        for step in PROTOCOL['checkpoints']:
            points = [p for r in results if r['width'] == width for p in r['curve'] if p['step'] == step]
            means.append({'width': width, 'step': step, 'parameters': points[0]['parameters'],
                          'target_reads': points[0]['target_reads'], 'nll': float(np.mean([p['nll'] for p in points])),
                          'seed_nlls': [p['nll'] for p in points]})
    return {'trials': results, 'means': means, 'fit': log_fit(means), 'splits': splits,
            'scope': '9 training runs, 3 nested checkpoints each, same 18 unique training templates and 6 validation templates. D counts repeated target reads. No test/selection, no independent data-scaling sweep, no FLOPs profiler, no scaling-law or compute-optimal extrapolation.'}

def main():
    p = argparse.ArgumentParser(); p.add_argument('--out', required=True, type=Path); args = p.parse_args()
    if args.out.exists(): raise ValueError('Use a new output directory')
    args.out.mkdir(parents=True); torch.set_num_threads(PROTOCOL['threads'])
    tokenizer_files = {n: sha((DESTINATION / n).read_bytes()) for n in ['tokenizer.json', 'tokenizer_config.json', 'special_tokens_map.json']}
    expected = json.loads((ROOT/'labs/pretrained_adaptation/evidence/model-manifest.json').read_text())['files']
    if any(digest != expected[name]['sha256'] for name, digest in tokenizer_files.items()):
        raise ValueError('Pinned tokenizer content mismatch')
    tok = AutoTokenizer.from_pretrained(DESTINATION, local_files_only=True, trust_remote_code=False)
    report = {'protocol': PROTOCOL, 'environment': environment(), 'tokenizer_file_sha256': tokenizer_files,
              'data': prepare(tok), 'scaling': curves(),
              'source_sha256': {str(p.relative_to(ROOT)): sha(p.read_bytes()) for p in [Path(__file__), ROOT/'labs/transformer/decoder_lab.py']}}
    dump(args.out / 'report.json', report)
    print(json.dumps({'quotas': report['data']['quotas'], 'document_tokens': report['data']['document_ratio_token_counts'],
                      'fit': report['scaling']['fit'], 'means': report['scaling']['means']}, indent=2))

if __name__ == '__main__': main()
