"""Independent PyTorch float64 forward for the existing 212-parameter contract."""
import json
import math
from pathlib import Path
import torch
from torch.nn import functional as F


def forward(fixture, parameters=None):
    m = fixture['model']
    p = parameters
    if p is None:
        p = {k: torch.tensor(m[k], dtype=torch.float64, requires_grad=True) for k in ['embedding', 'wQ', 'wK', 'wV', 'wO', 'w1', 'b1', 'w2', 'b2', 'lmHead']}
        for name in ['norm1', 'norm2', 'finalNorm']:
            for key in ['gamma', 'beta']:
                p[name + '.' + key] = torch.tensor(m[name][key], dtype=torch.float64, requires_grad=True)
    def norm(x, name):
        return F.layer_norm(x, (4,), p[name + '.gamma'], p[name + '.beta'], m['epsilon'])
    ids = fixture['ids']
    pe = torch.tensor([[math.sin(i / 10000 ** (2*(j//2)/4)) if j % 2 == 0 else math.cos(i / 10000 ** (2*(j//2)/4)) for j in range(4)] for i in range(len(ids))], dtype=torch.float64)
    x = p['embedding'][ids] + pe
    z = norm(x, 'norm1')
    q,k,v = (z @ p[name] for name in ['wQ','wK','wV'])
    scores = q @ k.T / 2
    scores = scores.masked_fill(torch.triu(torch.ones(len(ids),len(ids),dtype=torch.bool),1), -torch.inf)
    a = scores.softmax(-1)
    u = x + a @ v @ p['wO']
    z2 = norm(u, 'norm2')
    h = norm(u + F.relu(z2 @ p['w1'] + p['b1']) @ p['w2'] + p['b2'], 'finalNorm')
    logits = h @ p['lmHead']
    return {'input': x, 'norm1': z, 'q': q, 'k': k, 'v': v, 'weights': a, 'residual1': u, 'finalNorm': h, 'logits': logits, 'probabilities': logits.softmax(-1)}, p


def check(path):
    fixture = json.loads(Path(path).read_text())
    result, params = forward(fixture)
    errors = {}
    for name, value in result.items():
        expected = torch.tensor(fixture['forward']['stages'][name], dtype=torch.float64)
        torch.testing.assert_close(value, expected, atol=1e-9, rtol=1e-7)
        errors[name] = float((value - expected).abs().max().detach())
    target = torch.tensor(fixture['targets'])
    loss = F.cross_entropy(result['logits'], target)
    loss.backward()
    browser_gradients = []
    for path in fixture['gradientPaths']:
        key = path[0]
        offset = 1
        if isinstance(path[1], str):
            key += '.' + path[1]
            offset = 2
        browser_gradients.append(float(params[key].grad[tuple(path[offset:])]))
    actual_gradient = torch.tensor(browser_gradients, dtype=torch.float64)
    expected_gradient = torch.tensor(fixture['gradient'], dtype=torch.float64)
    torch.testing.assert_close(actual_gradient, expected_gradient, atol=1e-9, rtol=1e-7)
    if abs(float(loss.detach()) - fixture['loss']) > 1e-9:
        raise AssertionError('Browser/framework CE mismatch')
    browser_gradient_error = float((actual_gradient - expected_gradient).abs().max())
    # A central difference through a fresh forward provides an independent gradient oracle.
    gradient_errors = {}
    for key, index in [('lmHead',(0,0)),('embedding',(1,2)),('wQ',(0,1)),('w1',(0,0)),('norm1.gamma',(0,))]:
        p = params[key]
        original = float(p[index].detach())
        eps = 1e-5
        with torch.no_grad():
            p[index] = original + eps
            hi = float(F.cross_entropy(forward(fixture, params)[0]['logits'], target))
            p[index] = original - eps
            lo = float(F.cross_entropy(forward(fixture, params)[0]['logits'], target))
            p[index] = original
        fd = (hi-lo)/(2*eps)
        actual = float(p.grad[index])
        if abs(actual-fd) > 2e-7 + 2e-5*abs(fd):
            raise AssertionError((key, actual, fd))
        gradient_errors[key] = abs(actual-fd)
    return {'browser_gradient_entries': len(browser_gradients), 'browser_gradient_max_abs': browser_gradient_error, 'parameters': sum(p.numel() for p in params.values()), 'forward_max_abs': errors, 'gradient_abs_errors': gradient_errors, 'loss': float(loss.detach()), 'dtype':'float64', 'gradient_reference':'central differences eps=1e-5; atol=2e-7 rtol=2e-5'}

if __name__ == '__main__':
    import sys
    print(json.dumps(check(sys.argv[1]), indent=2))
