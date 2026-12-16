"""Original CPU LoRA layer for E.P1; no pretrained model or PEFT dependency."""
import hashlib
import math
import torch
from torch import nn


def identity(weight):
    w = weight.detach().cpu().contiguous()
    header = f"{tuple(w.shape)}:{w.dtype}:".encode()
    return hashlib.sha256(header + w.numpy().tobytes()).hexdigest()


class LoRALinear(nn.Module):
    def __init__(self, weight, rank, seed=11, scale=1.0):
        super().__init__()
        if weight.ndim != 2 or not torch.isfinite(weight).all():
            raise ValueError("finite matrix required")
        if not isinstance(rank, int) or rank < 1 or rank > min(weight.shape):
            raise ValueError("rank outside teaching range")
        if not math.isfinite(scale) or scale <= 0:
            raise ValueError("positive finite scale required")
        self.weight = nn.Parameter(weight.clone(), requires_grad=False)
        # Same seed generates one common matrix. Ranks take prefixes, so their
        # first rows have the same initial values; B=0 preserves the same function.
        g = torch.Generator().manual_seed(seed)
        full_a = torch.randn(min(weight.shape), weight.shape[1], generator=g,
                             dtype=weight.dtype) / math.sqrt(weight.shape[1])
        self.a = nn.Parameter(full_a[:rank].clone())
        self.b = nn.Parameter(torch.zeros(weight.shape[0], rank, dtype=weight.dtype))
        self.rank, self.scale = rank, scale

    def forward(self, x):
        return x @ self.weight.T + self.scale * (x @ self.a.T) @ self.b.T

    def merged_weight(self):
        return self.weight.detach() + self.scale * self.b.detach() @ self.a.detach()

    def adapter(self):
        return {"format": "linear-lora-v1", "base_sha256": identity(self.weight),
                "rank": self.rank, "scale": self.scale,
                "a": self.a.detach().clone(), "b": self.b.detach().clone()}

    def load_adapter(self, data):
        if (data.get("format") != "linear-lora-v1" or
                data.get("base_sha256") != identity(self.weight) or
                data.get("rank") != self.rank or data.get("scale") != self.scale):
            raise ValueError("adapter/base/rank/scale identity mismatch")
        for key, parameter in (("a", self.a), ("b", self.b)):
            value = data.get(key)
            if (not isinstance(value, torch.Tensor) or value.shape != parameter.shape
                    or value.dtype != parameter.dtype or not torch.isfinite(value).all()):
                raise ValueError("invalid adapter tensor")
        with torch.no_grad():
            self.a.copy_(data["a"])
            self.b.copy_(data["b"])


def task(kind="rank2"):
    """Frozen synthetic linear tasks, not language-model fine-tuning."""
    if kind not in ("rank2", "rank6"):
        raise ValueError("unknown task")
    g = torch.Generator().manual_seed(20261029)
    base = torch.randn(6, 8, generator=g, dtype=torch.float64) / math.sqrt(8)
    u = torch.linalg.qr(torch.randn(6, 6, generator=g, dtype=torch.float64))[0]
    v = torch.linalg.qr(torch.randn(8, 6, generator=g, dtype=torch.float64))[0]
    singular = [1, .5, 0, 0, 0, 0] if kind == "rank2" else [1, .8, .6, .4, .2, .1]
    delta = u @ torch.diag(torch.tensor(singular, dtype=torch.float64)) @ v.T
    x = torch.randn(128, 8, generator=g, dtype=torch.float64)
    y = x @ (base + delta).T
    split = {"train": (x[:64], y[:64]), "validation": (x[64:96], y[64:96]),
             "test": (x[96:], y[96:])}
    return base, delta, split


def loss(model, pair):
    x, y = pair
    return (model(x) - y).square().mean() / 2
