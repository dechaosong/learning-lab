"""Verify the local teaching environment with a real CPU autograd calculation.

Run from the repository root: .venv/bin/python labs/environment/check.py
No downloads, network calls, model files or credentials are used.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import platform
import sys
import tempfile


def check_environment(seed=17, initial_weight=0):
    import numpy as np
    import torch

    torch.set_num_threads(1)
    torch.manual_seed(seed)
    np.random.seed(seed)
    # y = 2*x is deliberately tiny and synthetic. This checks a gradient, not
    # generalization or model quality. Float64 keeps the reference transparent.
    x = torch.tensor([1.0, 2.0, 3.0], dtype=torch.float64)
    target = 2 * x
    weight = torch.tensor(initial_weight, dtype=torch.float64, requires_grad=True)
    initial_weight = weight.item()
    loss = ((weight * x - target) ** 2).mean() / 2
    loss.backward()
    expected_gradient = (initial_weight - 2) * 14 / 3
    actual_gradient = weight.grad.item()
    if abs(actual_gradient - expected_gradient) > 1e-12:
        raise RuntimeError('Autograd gradient disagrees with the analytic reference')
    with torch.no_grad():
        weight -= 0.1 * weight.grad
    updated_loss = (((weight * x - target) ** 2).mean() / 2).item()
    if not updated_loss < loss.item():
        raise RuntimeError('The declared step failed to reduce this quadratic loss')
    return {
        'schema': 'learning-lab-environment-v1',
        'python': platform.python_version(), 'platform': platform.system(),
        'architecture': platform.machine(), 'numpy': np.__version__,
        'torch': torch.__version__, 'device_used': 'cpu', 'dtype': 'float64',
        'seed': seed,
        'capabilities': {
            'cuda_available': torch.cuda.is_available(),
            'mps_available': bool(hasattr(torch.backends, 'mps') and torch.backends.mps.is_available()),
        },
        'calculation': {
            'input_shape': list(x.shape), 'initial_weight': initial_weight,
            'loss_before': loss.item(), 'gradient': actual_gradient,
            'analytic_gradient': expected_gradient, 'learning_rate': 0.1,
            'weight_after': weight.item(), 'loss_after': updated_loss,
        },
        'scope': 'One CPU float64 gradient and update; no GPU training or task-quality claim.',
    }


def save_report(report, target):
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile('w', encoding='utf-8', dir=target.parent,
                                     prefix='environment-', suffix='.tmp', delete=False) as stream:
        temp = Path(stream.name)
        json.dump(report, stream, ensure_ascii=False, indent=2, allow_nan=False)
        stream.write('\n')
    temp.replace(target)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--seed', type=int, default=17)
    parser.add_argument('--initial-weight', type=int, choices=(0, 1), default=0,
                        help='Use 0 for the worked example or 1 for the independent exercise')
    parser.add_argument('--output', type=Path, help='Optional JSON report; no file is written by default')
    args = parser.parse_args()
    if not 0 <= args.seed < 2**32:
        parser.error('--seed must be in [0, 2**32)')
    try:
        report = check_environment(args.seed, args.initial_weight)
    except ImportError as error:
        print('Missing teaching dependency: ' + str(error), file=sys.stderr)
        print('Install requirements-labs.txt inside the project .venv first.', file=sys.stderr)
        return 2
    if args.output:
        save_report(report, args.output)
    print(json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
