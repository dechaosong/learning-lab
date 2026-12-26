"""Original CPU teaching lab. No downloads, remote APIs, or hidden data."""
import argparse
import copy
from dataclasses import asdict, dataclass
import hashlib
import json
import math
import platform
from pathlib import Path
import subprocess
import sys
import torch
from torch import nn
from torch.nn import functional as F

TOKENS = ['<BOS>', '<EOS>'] + [str(i) for i in range(8)] + ['step1', 'step2', 'step3']

@dataclass
class Config:
    vocab: int = 13
    width: int = 64
    heads: int = 4
    layers: int = 2
    ff: int = 128
    context: int = 16


def dataset():
    """A template is (start, step). All windows of a template stay together."""
    groups = {'train': [], 'validation': []}
    for start in range(8):
        for step in (1, 2, 3):
            row = {'template': f'start{start}-step{step}', 'ids': [0, 9 + step] + [2 + (start + i * step) % 8 for i in range(8)] + [1]}
            groups['validation' if start in (2, 6) else 'train'].append(row)
    return groups


def manifest():
    data = dataset()
    return {'version': 'mod8-template-v1', 'license': 'CC0-1.0 (original synthetic sequences)',
            'tokenizer': TOKENS, 'splits': data,
            'sha256': hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()}


def batch(rows):
    s = torch.tensor([r['ids'] for r in rows], dtype=torch.long)
    return s[:, :-1], s[:, 1:]  # The ONLY shift. forward and CE do not shift.


class Attention(nn.Module):
    def __init__(self, c):
        super().__init__()
        if c.width % c.heads:
            raise ValueError('width must be divisible by heads')
        self.heads, self.d = c.heads, c.width // c.heads
        self.qkv = nn.Linear(c.width, 3 * c.width, bias=False)
        self.out = nn.Linear(c.width, c.width, bias=False)

    def forward(self, x, cache=None, causal=True):
        b, t, d = x.shape
        q, k, v = [z.reshape(b, t, self.heads, self.d).transpose(1, 2) for z in self.qkv(x).chunk(3, -1)]
        offset = 0 if cache is None else cache[0].shape[2]
        if cache is not None:
            k, v = torch.cat([cache[0], k], 2), torch.cat([cache[1], v], 2)
        scores = q @ k.transpose(-2, -1) / math.sqrt(self.d)
        if causal:
            allowed = torch.arange(k.shape[2], device=x.device)[None, :] <= (offset + torch.arange(t, device=x.device))[:, None]
            scores = scores.masked_fill(~allowed, -torch.inf)
        # Every query includes itself. No all-masked row can occur here.
        weights = scores.softmax(-1)
        y = (weights @ v).transpose(1, 2).contiguous().reshape(b, t, d)
        return self.out(y), (k, v)


class Block(nn.Module):
    def __init__(self, c):
        super().__init__()
        self.n1, self.n2 = nn.LayerNorm(c.width), nn.LayerNorm(c.width)
        self.attn = Attention(c)
        self.ff = nn.Sequential(nn.Linear(c.width, c.ff), nn.ReLU(), nn.Linear(c.ff, c.width))

    def forward(self, x, cache=None, causal=True):
        a, cache = self.attn(self.n1(x), cache, causal)
        x = x + a
        return x + self.ff(self.n2(x)), cache


class Decoder(nn.Module):
    def __init__(self, c=Config()):
        super().__init__()
        self.config = c
        self.embedding = nn.Embedding(c.vocab, c.width)
        self.position = nn.Embedding(c.context, c.width)
        self.blocks = nn.ModuleList([Block(c) for _ in range(c.layers)])
        self.norm = nn.LayerNorm(c.width)
        self.head = nn.Linear(c.width, c.vocab, bias=False)

    def forward(self, ids, caches=None, causal=True):
        if caches is not None and len(caches) != len(self.blocks):
            raise ValueError('One cache per layer is required')
        offset = 0 if caches is None else caches[0][0].shape[2]
        if ids.ndim != 2 or ids.shape[0] < 1 or ids.shape[1] < 1 or ids.shape[1] + offset > self.config.context:
            raise ValueError('Expected nonempty [B,T] within context including cache')
        x = self.embedding(ids) + self.position(torch.arange(offset, offset + ids.shape[1], device=ids.device))
        new = []
        for i, block in enumerate(self.blocks):
            x, cache = block(x, None if caches is None else caches[i], causal)
            new.append(cache)
        return self.head(self.norm(x)), new


def loss(model, x, y):
    logits, _ = model(x)
    return F.cross_entropy(logits.reshape(-1, model.config.vocab), y.reshape(-1))


def optimizer(model, mode):
    if mode not in ('full', 'head-only'):
        raise ValueError('Unknown trainable parameter mode')
    for name, p in model.named_parameters():
        p.requires_grad_(mode == 'full' or name == 'head.weight')
    decay, no_decay = [], []
    for p in model.parameters():
        if p.requires_grad:
            (decay if p.ndim >= 2 else no_decay).append(p)
    return torch.optim.AdamW([{'params': decay, 'weight_decay': .01}, {'params': no_decay, 'weight_decay': 0.}], lr=.003)


def update(model, opt, generator, step, rows=None):
    model.train()
    rows = dataset()['train'] if rows is None else rows
    order = torch.randperm(len(rows), generator=generator)[:min(8, len(rows))].tolist()
    x, y = batch([rows[i] for i in order])
    lr = .003 * min(1., (step + 1) / 10)  # warmup then constant; step is checkpointed
    for group in opt.param_groups:
        group['lr'] = lr
    opt.zero_grad(set_to_none=True)
    value = loss(model, x, y)
    value.backward()
    grads = {n: p.grad.detach().clone() for n, p in model.named_parameters() if p.requires_grad and p.grad is not None}
    expected = {n for n, p in model.named_parameters() if p.requires_grad}
    if set(grads) != expected or any(not torch.isfinite(g).all() for g in grads.values()):
        raise RuntimeError('Missing or nonfinite gradients')
    norm = nn.utils.clip_grad_norm_(model.parameters(), 1.)
    opt.step()
    return {'loss': float(value.detach()), 'grad_norm_before_clip': float(norm), 'lr': lr, 'batch': order, 'gradients': grads}


def evaluate(model, rows):
    model.eval()
    with torch.no_grad():
        x, y = batch(rows)
        logits, _ = model(x)
        nll = float(F.cross_entropy(logits.reshape(-1, model.config.vocab), y.reshape(-1)))
        return {'nll': nll, 'perplexity': math.exp(nll), 'accuracy': float((logits.argmax(-1) == y).float().mean()), 'tokens': y.numel()}


def baseline(train, validation, vocab=len(TOKENS)):
    counts = torch.ones(vocab, vocab, dtype=torch.float64)  # fixed add-one smoothing
    for row in train:
        for a, b in zip(row['ids'][:-1], row['ids'][1:]):
            counts[a, b] += 1
    probs = counts / counts.sum(1, keepdim=True)
    x, y = batch(validation)
    nll = float(-probs[x, y].log().mean())
    return {'nll': nll, 'perplexity': math.exp(nll), 'tokens': y.numel(), 'smoothing': 1.0}


def save(path, model, opt, generator, step, mode, data_manifest=None):
    torch.save({'schema': 1, 'config': asdict(model.config), 'model': model.state_dict(), 'optimizer': opt.state_dict(),
                'sampler_rng': generator.get_state(), 'torch_rng': torch.get_rng_state(), 'step': step, 'mode': mode,
                'manifest': manifest() if data_manifest is None else data_manifest, 'environment': environment()}, path)


def restore(path, expected_manifest=None):
    state = torch.load(path, map_location='cpu', weights_only=True)
    if state['schema'] != 1 or state['manifest'] != (manifest() if expected_manifest is None else expected_manifest):
        raise ValueError('Checkpoint schema/data/tokenizer mismatch')
    model = Decoder(Config(**state['config']))
    opt = optimizer(model, state['mode'])
    model.load_state_dict(state['model'])
    opt.load_state_dict(state['optimizer'])
    rng = torch.Generator().set_state(state['sampler_rng'])
    torch.set_rng_state(state['torch_rng'])
    return model, opt, rng, state


def environment():
    return {'python': platform.python_version(), 'torch': str(torch.__version__), 'platform': platform.platform(), 'device': 'cpu', 'dtype': 'float32', 'threads': torch.get_num_threads()}


def maximum_difference(a, b):
    if isinstance(a, torch.Tensor):
        return float((a - b).abs().max()) if a.numel() else 0.
    if isinstance(a, dict):
        if a.keys() != b.keys():
            raise AssertionError('Different state keys')
        return max((maximum_difference(a[k], b[k]) for k in a), default=0.)
    if isinstance(a, (tuple, list)):
        if len(a) != len(b):
            raise AssertionError('Different state lengths')
        return max((maximum_difference(x, y) for x, y in zip(a, b)), default=0.)
    if a != b:
        raise AssertionError(f'Different metadata: {a!r} != {b!r}')
    return 0.


def snapshot_after_step(model, opt, rng, step):
    record = update(model, opt, rng, step)
    return {'record': record, 'parameters': copy.deepcopy(model.state_dict()), 'optimizer': copy.deepcopy(opt.state_dict()), 'rng': rng.get_state(), 'torch_rng': torch.get_rng_state()}


def resume_check(path, output, reference):
    """Only the worker restores. The reference is a live, uninterrupted step."""
    worker_file = output / f'{path.stem}-resumed-next-step.pt'
    subprocess.run([sys.executable, str(Path(__file__).resolve()), 'resume-worker', '--checkpoint', str(path), '--output', str(worker_file)], check=True)
    resumed = torch.load(worker_file, weights_only=True)
    error = maximum_difference(reference, resumed)
    if not math.isfinite(error) or error > 1e-7:
        raise AssertionError(f'Continuation mismatch {error}')
    return {'new_process': True, 'max_abs_difference': error, 'compared': ['next batch', 'loss', 'unclipped gradients', 'parameters', 'AdamW moments/step', 'sampler RNG', 'torch RNG']}


def causal_cache_checks(model):
    model.eval()
    x, _ = batch(dataset()['validation'][:1])
    changed = x.clone()
    changed[0, -1] = 2 + ((int(x[0, -1]) - 2 + 1) % 8)
    with torch.no_grad():
        full, _ = model(x)
        altered, _ = model(changed)
        causal = float((full[:, :-1] - altered[:, :-1]).abs().max())
        broken, _ = model(x, causal=False)
        broken_alt, _ = model(changed, causal=False)
        leak = float((broken[:, :-1] - broken_alt[:, :-1]).abs().max())
        cached, caches = [], None
        for t in range(x.shape[1]):
            z, caches = model(x[:, t:t+1], caches)
            cached.append(z)
        error = float((torch.cat(cached, 1) - full).abs().max())
    if causal > 1e-7 or error > 2e-5 or leak <= 1e-8:
        raise AssertionError({'causal': causal, 'cache': error, 'missing_mask_leak': leak})
    return {'past_logits_change': causal, 'cache_max_abs': error, 'missing_mask_leak': leak, 'cache_tolerance': 2e-5}


def generate(model, prompt=(0, 10, 2), limit=8):
    model.eval()
    ids = list(prompt)
    with torch.no_grad():
        for _ in range(limit):
            z, _ = model(torch.tensor([ids]))
            token = int(z[0, -1].argmax())
            ids.append(token)
            if token == 1:
                break
    return [TOKENS[i] for i in ids]


def paper_forward():
    """Small ORIGINAL-style Post-Norm structure; no translation-quality claim."""
    torch.manual_seed(17)
    embedding = nn.Embedding(13, 16)
    # Extra stack-final norms in nn.Transformer are identities here: original Post-Norm blocks already normalize.
    encoder = nn.TransformerEncoder(nn.TransformerEncoderLayer(16, 2, 32, dropout=0., batch_first=True, norm_first=False), 1, norm=None, enable_nested_tensor=False)
    decoder = nn.TransformerDecoder(nn.TransformerDecoderLayer(16, 2, 32, dropout=0., batch_first=True, norm_first=False), 1, norm=None)
    src, target = torch.tensor([[2, 3, 4, 0]]), torch.tensor([[0, 5, 6]])
    source_padding = torch.tensor([[False, False, False, True]])
    def encode(ids):
        positions = torch.arange(ids.shape[1])[:, None]
        rates = torch.exp(torch.arange(0, 16, 2) * (-math.log(10000.) / 16))
        pe = torch.zeros(ids.shape[1], 16)
        pe[:, 0::2], pe[:, 1::2] = torch.sin(positions * rates), torch.cos(positions * rates)
        return embedding(ids) * 4 + pe
    memory = encoder(encode(src), src_key_padding_mask=source_padding)
    mask = torch.triu(torch.ones(3, 3, dtype=torch.bool), diagonal=1)
    hidden = decoder(encode(target), memory, tgt_mask=mask, memory_key_padding_mask=source_padding)
    logits = F.linear(hidden, embedding.weight)  # shared input/output table, counted once
    nll = F.cross_entropy(logits.reshape(-1, 13), torch.tensor([5, 6, 1]))
    with torch.no_grad():
        changed_src = src.clone()
        changed_src[0, -1] = 7
        changed_memory = encoder(encode(changed_src), src_key_padding_mask=source_padding)
        changed_hidden = decoder(encode(target), changed_memory, tgt_mask=mask, memory_key_padding_mask=source_padding)
        padding_error = float((F.linear(changed_hidden, embedding.weight) - logits).abs().max())
        changed_target = target.clone()
        changed_target[0, -1] = 8
        future_hidden = decoder(encode(changed_target), memory, tgt_mask=mask, memory_key_padding_mask=source_padding)
        causal_error = float((F.linear(future_hidden, embedding.weight)[:, :-1] - logits[:, :-1]).abs().max())
    if padding_error > 1e-6 or causal_error > 1e-6:
        raise AssertionError('Original-structure mask invariance failed')
    return {'source_padding_invariance': padding_error, 'target_causal_invariance': causal_error, 'norm': 'Post-Norm', 'source': list(src.shape), 'memory': list(memory.shape), 'target_input': target.tolist(), 'labels': [[5, 6, 1]], 'logits': list(logits.shape), 'loss': float(nll.detach()), 'cross_Q': '[1,3,16] target', 'cross_KV': '[1,4,16] encoder', 'mask_true': 'blocked (nn.Transformer convention)', 'claim': 'structure only; untrained, no WMT reproduction'}


def train_run(output, steps):
    if steps < 1 or steps > 2000:
        raise ValueError('CPU teaching budget: 1..2000 steps per mode')
    output.mkdir(parents=True, exist_ok=True)
    data = dataset()
    torch.manual_seed(23)
    initial = Decoder()
    report = {'protocol': 'v1: fixed splits/seed/budget; report all outcomes, no heldout-selected threshold', 'environment': environment(), 'manifest': manifest(), 'steps_per_mode': steps,
              'ledger': {n: p.numel() for n, p in initial.named_parameters()}, 'total_parameters': sum(p.numel() for p in initial.parameters()),
              'untrained': evaluate(initial, data['validation']), 'bigram': baseline(data['train'], data['validation']), 'paper_structure': paper_forward()}
    for mode in ('head-only', 'full'):
        model = copy.deepcopy(initial)
        opt = optimizer(model, mode)
        rng = torch.Generator().manual_seed(42)
        before = copy.deepcopy(model.state_dict())
        logs = []
        for step in range(steps):
            record = update(model, opt, rng, step)
            logs.append({k: v for k, v in record.items() if k != 'gradients'})
        changed = [n for n, p in model.state_dict().items() if not torch.equal(before[n], p)]
        path = output / f'{mode}.pt'
        save(path, model, opt, rng, steps, mode)
        report[mode] = {'train': evaluate(model, data['train']), 'validation': evaluate(model, data['validation']), 'trainable_parameters': sum(p.numel() for p in model.parameters() if p.requires_grad), 'changed_parameter_tensors': changed,
                        'checks': causal_cache_checks(model), 'generated': generate(model)}
        # The extra step is a resume probe only. All metrics above are for n updates.
        reference = snapshot_after_step(model, opt, rng, steps)
        report[mode]['resume'] = resume_check(path, output, reference)
        (output / f'{mode}.jsonl').write_text(''.join(json.dumps(row) + '\n' for row in logs))
    (output / 'manifest.json').write_text(json.dumps(manifest(), indent=2))
    (output / 'report.json').write_text(json.dumps(report, indent=2))
    print(json.dumps({k: report[k] for k in ('total_parameters', 'untrained', 'bigram', 'head-only', 'full')}, indent=2))


def main():
    p = argparse.ArgumentParser()
    p.add_argument('command', choices=['run', 'resume-worker', 'paper'])
    p.add_argument('--output', type=Path, default=Path('runs/transformer'))
    p.add_argument('--checkpoint', type=Path)
    p.add_argument('--steps', type=int, default=160)
    args = p.parse_args()
    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    if args.command == 'run':
        train_run(args.output, args.steps)
    elif args.command == 'paper':
        print(json.dumps(paper_forward(), indent=2))
    else:
        model, opt, rng, state = restore(args.checkpoint)
        torch.save(snapshot_after_step(model, opt, rng, state['step']), args.output)

if __name__ == '__main__':
    main()
