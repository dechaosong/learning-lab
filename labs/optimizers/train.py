"""CPU float64 teaching MLP: paired search and complete update-boundary resume."""
from __future__ import annotations
import argparse
import copy
import hashlib
import json
import math
from pathlib import Path
import platform
import random
import statistics
import subprocess
import sys
import tempfile
import time
import torch
from torch import nn

VERSION = 'optimizer-mlp-v1'
METHODS = ('momentum', 'adam', 'adamw')
SEEDS = (11, 22, 33)
CANDIDATES = {'momentum': (.03, .1), 'adam': (.003, .01), 'adamw': (.003, .01)}

def environment():
    return {'python': platform.python_version(), 'torch': str(torch.__version__),
            'device': 'cpu', 'dtype': 'float64', 'threads': torch.get_num_threads(),
            'platform': platform.platform()}

def setup():
    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)


def dataset():
    """Fixed synthetic nonlinear classification; splits are disjoint row IDs."""
    gen = torch.Generator().manual_seed(20261029)
    x = torch.randn(193, 2, generator=gen, dtype=torch.float64)
    y = (x[:, 0] * x[:, 1] + .35 * x[:, 0] > 0).double().unsqueeze(1)
    ids = torch.randperm(193, generator=gen)
    return {name: (x[ix], y[ix], ix) for name, ix in
            [('train', ids[:97]), ('validation', ids[97:145]), ('test', ids[145:])]}


def data_identity(data):
    digest = hashlib.sha256()
    for name in ('train', 'validation', 'test'):
        for tensor in data[name]:
            digest.update(tensor.numpy().tobytes())
    return digest.hexdigest()


def make_model():
    return nn.Sequential(nn.Linear(2, 12), nn.Tanh(), nn.Dropout(.1), nn.Linear(12, 1)).double()


def make_optimizer(model, config):
    # Same grouping for all methods; Adam's coupled L2 is disabled here.
    decay = .01 if config['method'] == 'adamw' else 0.
    groups = [{'params': [p for n, p in model.named_parameters() if n.endswith('weight')], 'weight_decay': decay},
              {'params': [p for n, p in model.named_parameters() if n.endswith('bias')], 'weight_decay': 0.}]
    if config['method'] == 'momentum':
        return torch.optim.SGD(groups, lr=config['lr'], momentum=.8, foreach=False)
    cls = torch.optim.AdamW if config['method'] == 'adamw' else torch.optim.Adam
    return cls(groups, lr=config['lr'], betas=(.9, .99), eps=1e-8, foreach=False)


def make_scheduler(opt, total):
    # Scheduler last_epoch is the count of already completed updates.
    def multiplier(completed):
        warm = max(1, total // 10)
        if completed < warm:
            return (completed + 1) / warm
        progress = min(1., (completed - warm) / max(1, total - warm))
        return .1 + .9 * .5 * (1 + math.cos(math.pi * progress))
    return torch.optim.lr_scheduler.LambdaLR(opt, multiplier)


class Run:
    def __init__(self, config):
        if config['method'] not in METHODS or not math.isfinite(config['lr']) or not 0 < config['lr'] <= 10:
            raise ValueError('invalid method or learning rate')
        if not isinstance(config['updates'], int) or config['updates'] < 1:
            raise ValueError('updates must be a positive integer')
        self.config = dict(config)
        torch.manual_seed(config['seed'])
        random.seed(config['seed'])
        self.data = dataset()
        self.model = make_model()
        self.opt = make_optimizer(self.model, config)
        self.scheduler = make_scheduler(self.opt, config['updates'])
        self.sampler = torch.Generator().manual_seed(config['seed'] + 1000)
        self.order = torch.randperm(97, generator=self.sampler)
        self.cursor = self.epoch = self.step = self.reads = 0
        self.attempts = self.attempted_reads = 0
        self.trace = []
        self.train_seconds = 0.

    def advance(self, stop=None):
        stop = self.config['updates'] if stop is None else stop
        if not self.step <= stop <= self.config['updates']:
            raise ValueError('stop must be between current step and total updates')
        self.model.train()
        while self.step < stop:
            start = time.perf_counter()
            if self.cursor == 97:
                self.order = torch.randperm(97, generator=self.sampler)
                self.cursor = 0
                self.epoch += 1
            ids = self.order[self.cursor:self.cursor + 16]
            self.attempts += 1
            self.attempted_reads += len(ids)
            x, y, _ = self.data['train']
            try:
                self.opt.zero_grad(set_to_none=True)
                logits = self.model(x[ids])
                loss = nn.functional.binary_cross_entropy_with_logits(logits, y[ids], reduction='mean')
                if not torch.isfinite(loss):
                    raise FloatingPointError(f'nonfinite loss before update {self.step + 1}')
                loss.backward()
                norm = nn.utils.clip_grad_norm_(self.model.parameters(), 5., error_if_nonfinite=True)
                used_lr = self.opt.param_groups[0]['lr']
                self.opt.step()
                if not all(torch.isfinite(p).all() for p in self.model.parameters()):
                    raise FloatingPointError(f'nonfinite parameter after update {self.step + 1}')
                self.scheduler.step()
                self.opt.zero_grad(set_to_none=True)
                self.cursor += len(ids)
                self.reads += len(ids)
                self.step += 1
                self.trace.append({'step': self.step, 'row_ids': self.data['train'][2][ids].tolist(),
                                   'samples': len(ids), 'loss': float(loss.detach()), 'lr': used_lr,
                                   'gradient_norm_before_clip': float(norm), 'reads': self.reads})
            finally:
                self.train_seconds += time.perf_counter() - start

    @torch.no_grad()
    def evaluate(self, split):
        if split not in self.data:
            raise ValueError('unknown split')
        was_training = self.model.training
        self.model.eval()
        x, y, _ = self.data[split]
        logits = self.model(x)
        loss = float(nn.functional.binary_cross_entropy_with_logits(logits, y))
        accuracy = float(((logits >= 0) == (y >= .5)).double().mean())
        self.model.train(was_training)
        return {'loss': loss, 'accuracy': accuracy, 'rows': len(x)}

    def checkpoint(self):
        return copy.deepcopy({'format': VERSION, 'config': self.config, 'environment': environment(),
                'data_sha256': data_identity(self.data), 'model': self.model.state_dict(),
                'optimizer': self.opt.state_dict(), 'scheduler': self.scheduler.state_dict(),
                'torch_rng': torch.get_rng_state(), 'python_rng': random.getstate(),
                'sampler_rng': self.sampler.get_state(), 'order': self.order,
                'cursor': self.cursor, 'epoch': self.epoch, 'step': self.step,
                'reads': self.reads, 'attempts': self.attempts, 'attempted_reads': self.attempted_reads, 'trace': self.trace, 'train_seconds': self.train_seconds,
                'scaler': None, 'boundary': 'after step, scheduler, zero_grad; no accumulated gradient'})

    def save(self, path):
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(path.suffix + '.tmp')
        torch.save(self.checkpoint(), temporary)
        temporary.replace(path)

    @classmethod
    def restore(cls, path):
        state = torch.load(path, map_location='cpu', weights_only=True)
        if state['format'] != VERSION or state['environment'] != environment():
            raise ValueError('checkpoint format/environment differs; exact resume not claimed')
        run = cls(state['config'])
        if state['data_sha256'] != data_identity(run.data):
            raise ValueError('data identity differs')
        run.model.load_state_dict(state['model'])
        run.opt.load_state_dict(state['optimizer'])
        run.scheduler.load_state_dict(state['scheduler'])
        run.sampler.set_state(state['sampler_rng'])
        for name in ('order', 'cursor', 'epoch', 'step', 'reads', 'attempts', 'attempted_reads', 'trace', 'train_seconds'):
            setattr(run, name, state[name])
        torch.set_rng_state(state['torch_rng'])
        random.setstate(state['python_rng'])
        return run


def tensor_bytes(obj):
    if isinstance(obj, torch.Tensor):
        return obj.numel() * obj.element_size()
    if isinstance(obj, dict):
        return sum(tensor_bytes(v) for v in obj.values())
    if isinstance(obj, (tuple, list)):
        return sum(tensor_bytes(v) for v in obj)
    return 0


def equal_state(a, b, path='root'):
    if isinstance(a, torch.Tensor):
        if not isinstance(b, torch.Tensor) or a.dtype != b.dtype or a.shape != b.shape or not torch.equal(a, b):
            raise AssertionError(path + ': tensor differs')
    elif isinstance(a, dict):
        if a.keys() != b.keys():
            raise AssertionError(path + ': keys differ')
        for k in a:
            if k != 'train_seconds':  # Timing is evidence, not deterministic training state.
                equal_state(a[k], b[k], path + '.' + str(k))
    elif isinstance(a, (list, tuple)):
        if len(a) != len(b):
            raise AssertionError(path + ': length differs')
        for i, (x, y) in enumerate(zip(a, b)):
            equal_state(x, y, path + f'[{i}]')
    elif a != b:
        raise AssertionError(path + f': {a!r} != {b!r}')


def verify_resume(directory):
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    reports = []
    for method in METHODS:
        config = {'method': method, 'lr': CANDIDATES[method][0], 'seed': 11, 'updates': 17}
        continuous = Run(config)
        continuous.advance()
        expected = continuous.checkpoint()
        partial = Run(config)
        partial.advance(6)  # Next update is the one-row tail, then sampler reshuffles.
        checkpoint = directory / f'{method}-partial.pt'
        resumed = directory / f'{method}-resumed.pt'
        partial.save(checkpoint)
        subprocess.run([sys.executable, str(Path(__file__).resolve()), 'resume', '--checkpoint', str(checkpoint),
                        '--output', str(resumed)], check=True, capture_output=True, text=True)
        actual = torch.load(resumed, weights_only=True)
        equal_state(expected, actual)
        reports.append({'method': method, 'split_step': 6, 'total_updates': 17,
                        'new_process': True, 'all_training_state_equal': True,
                        'includes_rng_sampler_scheduler_optimizer': True})
    return reports


def search(directory, updates=42):
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    report = {'format': VERSION, 'environment': environment(), 'data_sha256': data_identity(dataset()),
              'protocol': {'seeds': SEEDS, 'candidates': CANDIDATES, 'updates_per_run': updates,
                           'batch': 16, 'tail': 'keep and mean over actual sample count',
                           'selection': 'lowest mean final validation BCE over all three paired seeds',
                           'tie_break': 'lower candidate index', 'test': 'selected configuration only after search',
                           'timing': 'training loop wall seconds; excludes initialization, validation, IO',
                           'limitations': 'synthetic task; three paired seeds are teaching repetitions, not a universal ranking'},
              'runs': [], 'selected': {}, 'test': []}
    for method in METHODS:
        for candidate, lr in enumerate(CANDIDATES[method]):
            for seed in SEEDS:
                config = {'method': method, 'lr': lr, 'seed': seed, 'updates': updates}
                run = Run(config)
                row = {'config': config, 'candidate': candidate, 'status': 'ok'}
                try:
                    run.advance()
                    row.update({'train': run.evaluate('train'), 'validation': run.evaluate('validation'),
                                'checkpoint': str(directory / f'{method}-c{candidate}-s{seed}.pt')})
                    run.save(row['checkpoint'])
                except (FloatingPointError, RuntimeError) as exc:
                    row.update({'status': 'failed', 'error': str(exc)})
                row.update({'completed_updates': run.step, 'samples_read': run.reads, 'attempted_updates': run.attempts,
                            'sample_gradient_reads': run.attempted_reads,
                            'train_seconds': run.train_seconds,
                            'parameter_bytes': tensor_bytes(run.model.state_dict()),
                            'optimizer_tensor_bytes': tensor_bytes(run.opt.state_dict())})
                report['runs'].append(row)
        eligible = []
        for candidate in range(len(CANDIDATES[method])):
            rows = [r for r in report['runs'] if r['config']['method'] == method and r['candidate'] == candidate]
            if len(rows) == len(SEEDS) and all(r['status'] == 'ok' for r in rows):
                eligible.append((statistics.mean(r['validation']['loss'] for r in rows), candidate, rows))
        if eligible:
            mean, index, rows = min(eligible, key=lambda x: (x[0], x[1]))
            report['selected'][method] = {'candidate': index, 'lr': CANDIDATES[method][index], 'mean_validation_loss': mean}
        else:
            report['selected'][method] = None
    # No test evaluation happens in candidate generation or parameter selection above.
    for method, selected in report['selected'].items():
        if selected is None:
            continue
        rows = [r for r in report['runs'] if r['config']['method'] == method and r['candidate'] == selected['candidate']]
        for row in rows:
            run = Run.restore(row['checkpoint'])
            report['test'].append({'method': method, 'seed': row['config']['seed'], **run.evaluate('test')})
    (directory / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False) + '\n')
    return report


def main():
    setup()
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    p = commands.add_parser('train')
    p.add_argument('--method', choices=METHODS, default='adamw')
    p.add_argument('--lr', type=float, default=.01)
    p.add_argument('--seed', type=int, default=11)
    p.add_argument('--updates', type=int, default=42)
    p.add_argument('--stop', type=int)
    p.add_argument('--output', type=Path, required=True)
    p = commands.add_parser('resume')
    p.add_argument('--checkpoint', type=Path, required=True)
    p.add_argument('--output', type=Path, required=True)
    for command in ('search', 'verify-resume'):
        p = commands.add_parser(command)
        p.add_argument('--output', type=Path, required=True)
        if command == 'search':
            p.add_argument('--updates', type=int, default=42)
    args = parser.parse_args()
    if args.command == 'train':
        run = Run({k: getattr(args, k) for k in ('method', 'lr', 'seed', 'updates')})
        run.advance(args.stop)
        run.save(args.output)
        result = {'step': run.step, 'validation': run.evaluate('validation'), 'checkpoint': str(args.output)}
    elif args.command == 'resume':
        run = Run.restore(args.checkpoint)
        run.advance()
        run.save(args.output)
        result = {'step': run.step, 'checkpoint': str(args.output)}
    elif args.command == 'verify-resume':
        result = verify_resume(args.output)
        (args.output / 'verification.json').write_text(json.dumps(result, indent=2) + '\n')
    else:
        report = search(args.output, args.updates)
        result = {'runs': len(report['runs']), 'selected': report['selected'], 'report': str(args.output / 'report.json')}
    print(json.dumps(result, ensure_ascii=False, indent=2))

if __name__ == '__main__':
    main()
