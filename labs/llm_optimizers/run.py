"""Bounded CPU recipe comparison using the actual PyTorch 2.9 optimizers."""
import argparse
import copy
from dataclasses import asdict
import hashlib
import inspect
import json
import math
from pathlib import Path
import statistics
import time
import torch
from torch.nn import functional as F
from labs.transformer.decoder_lab import Config, Decoder, batch, environment, evaluate

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
PROTOCOL = json.loads((HERE / 'protocol.json').read_text())
CONFIG = Config(width=32, heads=4, layers=1, ff=64, context=16)


def validate_protocol():
    for key in ('updates', 'batch_size', 'microbatches', 'warmup_updates', 'threads'):
        if type(PROTOCOL[key]) is not int or PROTOCOL[key] < 1:
            raise ValueError(f'{key} must be a positive integer')
    if PROTOCOL['warmup_updates'] >= PROTOCOL['updates']:
        raise ValueError('warmup_updates must be below updates')
    if PROTOCOL['microbatches'] > PROTOCOL['batch_size']:
        raise ValueError('microbatches cannot exceed batch_size')
    if not 0 < PROTOCOL['final_lr_fraction'] <= 1 or PROTOCOL['clip_norm'] <= 0:
        raise ValueError('Invalid final learning-rate ratio or clip norm')
    if PROTOCOL['matrix_weight_decay'] < 0 or PROTOCOL['muon_aux_adamw_lr_ratio'] <= 0:
        raise ValueError('Invalid weight decay or auxiliary learning-rate ratio')
    candidates = PROTOCOL['candidates']
    if set(candidates) != {'adamw', 'adafactor', 'muon'} or len({len(x) for x in candidates.values()}) != 1:
        raise ValueError('All three methods require the same nonzero number of candidates')
    if any(not x or len(set(x)) != len(x) or any(not math.isfinite(v) or v <= 0 for v in x) for x in candidates.values()):
        raise ValueError('Candidates must be unique positive finite numbers')
    if not PROTOCOL['seeds'] or len(set(PROTOCOL['seeds'])) != len(PROTOCOL['seeds']):
        raise ValueError('Seeds must be nonempty and unique')
    splits = PROTOCOL['splits_by_start']
    if set(splits) != {'train', 'validation', 'test'} or any(not x for x in splits.values()):
        raise ValueError('Three nonempty splits are required')
    starts = [s for values in splits.values() for s in values]
    if len(starts) != len(set(starts)) or any(type(s) is not int or not 0 <= s <= 7 for s in starts):
        raise ValueError('Split starts must be unique integers in 0..7')
    if PROTOCOL['device'] != 'cpu':
        raise ValueError('This lab validates CPU only')


def digest(model):
    h = hashlib.sha256()
    for name, p in model.named_parameters():
        h.update(name.encode())
        h.update(p.detach().contiguous().numpy().tobytes())
    return h.hexdigest()


def data():
    return {split: [{'id': f'start{s}-step{d}', 'ids': [0, 9+d] +
                    [2+(s+i*d) % 8 for i in range(8)] + [1]}
                   for s in starts for d in (1, 2, 3)]
            for split, starts in PROTOCOL['splits_by_start'].items()}


def schedule(update):
    """One-based update; all boundaries and the final ratio come from protocol."""
    if not 1 <= update <= PROTOCOL['updates']:
        raise ValueError('update outside protocol')
    warm = PROTOCOL['warmup_updates']
    if update <= warm:
        return update / warm
    floor = PROTOCOL['final_lr_fraction']
    return floor + (1-floor) * (1 + math.cos(math.pi*(update-warm)/(PROTOCOL['updates']-warm))) / 2


def plan(model, method):
    aliases = [id(p) for _, p in model.named_parameters(remove_duplicate=False)]
    if len(aliases) != len(set(aliases)):
        raise ValueError('Shared parameters require an explicit ownership policy')
    rows = []
    for n, p in model.named_parameters():
        hidden = p.ndim == 2 and n.startswith('blocks.')
        owner = 'muon' if method == 'muon' and hidden else ('adamw' if method == 'muon' else method)
        rows.append({'name': n, 'shape': list(p.shape), 'numel': p.numel(),
                     'owner': owner, 'decay': PROTOCOL['matrix_weight_decay'] if p.ndim >= 2 else 0.})
    return rows


def optimizers(model, method, lr):
    names = dict(model.named_parameters())
    ledger = plan(model, method)
    result = []
    for owner in sorted({r['owner'] for r in ledger}):
        groups = [{'params': [names[r['name']] for r in ledger if r['owner'] == owner and r['decay'] == wd],
                   'weight_decay': wd} for wd in sorted({r['decay'] for r in ledger if r['owner'] == owner})]
        groups = [g for g in groups if g['params']]
        rate = lr * (PROTOCOL['muon_aux_adamw_lr_ratio'] if method == 'muon' and owner == 'adamw' else 1.)
        if owner == 'adamw':
            opt = torch.optim.AdamW(groups, lr=rate, betas=(.9, .999), eps=1e-8, foreach=False)
        elif owner == 'adafactor':
            opt = torch.optim.Adafactor(groups, lr=rate, beta2_decay=-.8, eps=(1e-8, 1e-3), d=1., foreach=False)
        else:
            opt = torch.optim.Muon(groups, lr=rate, momentum=.95, nesterov=True,
                                   ns_steps=5, eps=1e-7, adjust_lr_fn='original')
        for group in opt.param_groups:
            group['base_lr'] = rate
        result.append(opt)
    return result, ledger


def state_ledger(model, opts):
    names = {id(p): n for n, p in model.named_parameters()}
    result = []
    for opt in opts:
        for p, state in opt.state.items():
            for key, value in state.items():
                if isinstance(value, torch.Tensor):
                    result.append({'parameter': names[id(p)], 'state': key, 'shape': list(value.shape),
                                   'dtype': str(value.dtype), 'bytes': value.numel()*value.element_size()})
    return result


def gradients(model, x, y, microbatches):
    """Sum each microbatch loss / TOTAL valid target count, then backward."""
    model.zero_grad(set_to_none=True)
    total = y.numel()
    value = 0.
    for xb, yb in zip(x.chunk(microbatches), y.chunk(microbatches)):
        z, _ = model(xb)
        term = F.cross_entropy(z.reshape(-1, CONFIG.vocab), yb.reshape(-1), reduction='sum') / total
        term.backward()
        value += float(term.detach())
    return value


def diagnostics():
    # Hand-sized factor estimate, checked against the official first update.
    w = torch.tensor([[1., 2., 3.], [4., 5., 6.]], dtype=torch.float64, requires_grad=True)
    g = torch.tensor([[1., 2., 0.], [0., 1., 3.]], dtype=torch.float64)
    r, c = g.square().mean(-1, keepdim=True), g.square().mean(-2, keepdim=True)
    v = r @ c / r.mean()
    u = g / v.sqrt()
    alpha = .01 * float(w.detach().square().mean().sqrt())
    denominator = max(1., float(u.square().mean().sqrt()))
    expected = w.detach() - alpha*u/denominator
    opt = torch.optim.Adafactor([w], lr=.01, eps=(1e-8, .001), weight_decay=0., foreach=False)
    w.grad = g.clone()
    opt.step()
    error = float((w.detach()-expected).abs().max())
    if error > 1e-12:
        raise AssertionError('Adafactor hand update mismatch')
    # Official Muon performs the NS matrix calculation in BF16. Its output
    # is only approximately orthogonal; the exact SVD polar factor is a diagnostic.
    p = torch.ones(2, 3, requires_grad=True)
    mu = torch.optim.Muon([p], lr=.02, momentum=.95, weight_decay=0., adjust_lr_fn='original')
    p.grad = g.float()
    mu.step()
    update = (1-p.detach())/.02
    u_svd, _, vh = torch.linalg.svd(g.float(), full_matrices=False)
    polar = u_svd @ vh
    # Accumulation on an uneven 5=3+2 split checks the denominator, not just equal batches.
    torch.manual_seed(5)
    model = Decoder(CONFIG)
    x, y = batch(data()['train'][:5])
    gradients(model, x, y, 1)
    full = {n: p.grad.clone() for n, p in model.named_parameters()}
    gradients(model, x, y, 2)
    accumulation_error = max(float((p.grad-full[n]).abs().max()) for n, p in model.named_parameters())
    if accumulation_error > 1e-6:
        raise AssertionError('Accumulation mismatch')
    return {'adafactor': {'gradient': g.tolist(), 'row': r.flatten().tolist(), 'col': c.flatten().tolist(),
                         'estimate': v.tolist(), 'raw_second_moment': g.square().tolist(),
                         'alpha': alpha, 'update_rms': float(u.square().mean().sqrt()),
                         'after': w.detach().tolist(), 'official_max_error': error},
            'muon': {'official_update': update.tolist(), 'singular_values': torch.linalg.svdvals(update).tolist(),
                     'exact_polar': polar.tolist(), 'max_difference_from_polar': float((update-polar).abs().max()),
                     'first_momentum': mu.state[p]['momentum_buffer'].tolist()},
            'uneven_accumulation_max_error': accumulation_error}


def trial(method, lr, seed, out):
    torch.manual_seed(seed)
    model = Decoder(CONFIG)
    before = {n: p.detach().clone() for n, p in model.named_parameters()}
    initial_digest = digest(model)
    opts, groups = optimizers(model, method, lr)
    rows = data()
    rng = torch.Generator().manual_seed(seed+1000)
    batches = [torch.randint(len(rows['train']), (PROTOCOL['batch_size'],), generator=rng).tolist()
               for _ in range(PROTOCOL['updates'])]
    x_all, y_all = batch(rows['train'])
    history = []
    target_reads = sample_reads = 0
    began = time.perf_counter()
    for step, ids in enumerate(batches, 1):
        rates = []
        for opt in opts:
            for group in opt.param_groups:
                group['lr'] = group['base_lr']*schedule(step)
                rates.append(group['lr'])
        value = gradients(model, x_all[ids], y_all[ids], PROTOCOL['microbatches'])
        if not math.isfinite(value) or any(p.grad is None or not torch.isfinite(p.grad).all() for p in model.parameters()):
            raise RuntimeError(f'Nonfinite/missing gradient at {method}/{lr}/{seed}/{step}')
        norm = torch.nn.utils.clip_grad_norm_(model.parameters(), PROTOCOL['clip_norm'], error_if_nonfinite=True)
        for opt in opts:
            opt.step()
        target_reads += y_all[ids].numel()
        sample_reads += len(ids)
        history.append({'update': step, 'loss_before_update': value, 'targets_read': target_reads,
                        'lr_groups': rates, 'norm_before_clip': float(norm)})
    elapsed = time.perf_counter()-began
    state = state_ledger(model, opts)
    checkpoint = out / f'{method}-{lr}-{seed}.pt'
    torch.save({'config': asdict(CONFIG), 'model': model.state_dict(), 'optimizer': [o.state_dict() for o in opts],
                'method': method, 'lr': lr, 'seed': seed, 'completed_updates': len(history),
                'protocol': PROTOCOL, 'next_step_note': 'fixed run completed; continuation not validated'}, checkpoint)
    return {'method': method, 'lr': lr, 'seed': seed, 'initial_sha256': initial_digest,
            'final_sha256': digest(model), 'batch_ids': batches,
            'batch_sha256': hashlib.sha256(json.dumps(batches).encode()).hexdigest(),
            'attempted_updates': len(history), 'effective_updates': len(history), 'target_reads': target_reads,
            'sample_reads': sample_reads, 'history': history, 'train_seconds': elapsed,
            'validation': evaluate(model, rows['validation']), 'train': evaluate(model, rows['train']),
            'parameter_groups': groups, 'state_tensors': state,
            'optimizer_state_bytes': sum(r['bytes'] for r in state),
            'parameters': sum(p.numel() for p in model.parameters()),
            'weight_bytes': sum(p.numel()*p.element_size() for p in model.parameters()),
            'changed': [n for n, p in model.named_parameters() if not torch.equal(before[n], p)],
            'checkpoint': checkpoint.name}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', type=Path, default=Path('lab-runs/llm-optimizers'))
    args = parser.parse_args()
    if args.out.exists():
        raise ValueError('Choose a new output directory to preserve earlier runs')
    validate_protocol()
    args.out.mkdir(parents=True)
    torch.set_num_threads(PROTOCOL['threads'])
    report = {'schema': 'llm-optimizers-v1', 'complete': False, 'environment': environment(),
              'config': asdict(CONFIG), 'protocol': PROTOCOL, 'data': data(),
              'diagnostics': diagnostics(), 'trials': [], 'failures': []}
    paths = [HERE/'run.py', HERE/'protocol.json', ROOT/'labs/transformer/decoder_lab.py']
    report['source_sha256'] = {str(p.relative_to(ROOT)): hashlib.sha256(p.read_bytes()).hexdigest() for p in paths}
    report['optimizer_sources'] = {name: {'path': inspect.getfile(cls),
        'sha256': hashlib.sha256(Path(inspect.getfile(cls)).read_bytes()).hexdigest()}
        for name, cls in [('adamw', torch.optim.AdamW), ('adafactor', torch.optim.Adafactor), ('muon', torch.optim.Muon)]}
    def save():
        (args.out/'report.json').write_text(json.dumps(report, indent=2, allow_nan=False)+'\n')
    # A method owns two candidates x three seeds. Candidate/seed order is
    # interleaved; wall time is still a single shared-host observation.
    for candidate_index in range(len(next(iter(PROTOCOL['candidates'].values())))):
        for seed in PROTOCOL['seeds']:
            for method, rates in PROTOCOL['candidates'].items():
                try:
                    row = trial(method, rates[candidate_index], seed, args.out)
                    report['trials'].append(row)
                    print(json.dumps({k: row[k] for k in ('method', 'lr', 'seed', 'validation', 'optimizer_state_bytes', 'train_seconds')}), flush=True)
                except Exception as exc:
                    report['failures'].append({'method': method, 'lr': rates[candidate_index], 'seed': seed,
                                               'error': f'{type(exc).__name__}: {exc}'})
                    save()
                    raise
                save()
    selected = {}
    for method, rates in PROTOCOL['candidates'].items():
        candidates = [(statistics.mean(t['validation']['nll'] for t in report['trials'] if t['method']==method and t['lr']==lr), lr) for lr in rates]
        selected[method] = min(candidates)[1]
    report['selection'] = selected
    save()  # Freeze ALL three selections before the first final test.
    report['final_tests'] = []
    for t in report['trials']:
        if t['lr'] != selected[t['method']]:
            continue
        model = Decoder(CONFIG)
        state = torch.load(args.out/t['checkpoint'], weights_only=True, map_location='cpu')
        if state['protocol'] != PROTOCOL:
            raise ValueError('Checkpoint protocol mismatch')
        model.load_state_dict(state['model'])
        if digest(model) != t['final_sha256']:
            raise ValueError('Reload identity mismatch')
        report['final_tests'].append({'method': t['method'], 'lr': t['lr'], 'seed': t['seed'],
                                     'test': evaluate(model, data()['test'])})
    report['complete'] = True
    save()


if __name__ == '__main__':
    main()
