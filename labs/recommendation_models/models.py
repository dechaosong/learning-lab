"""C07–C09 原创小模型。CPU/float64；保留完整候选 softmax。"""
import hashlib
import json
from pathlib import Path
import numpy as np
import torch
from torch import nn
from torch.nn import functional as F


def fingerprint(model):
    h = hashlib.sha256()
    for key, value in model.state_dict().items():
        h.update(key.encode()); h.update(value.detach().numpy().tobytes())
    return h.hexdigest()


class Towers(nn.Module):
    def __init__(self):
        super().__init__()
        self.user = nn.Linear(3, 4, bias=False)
        self.item = nn.Linear(3, 4, bias=False)

    def forward(self, users, items):
        return self.user(users) @ self.item(items).T


class FM(nn.Module):
    def __init__(self, interactions=True):
        super().__init__()
        self.linear = nn.Linear(4, 1)
        self.v = nn.Parameter(torch.randn(4, 2) * .1) if interactions else None

    def forward(self, x):
        z = self.linear(x).squeeze(-1)
        if self.v is not None:
            z = z + .5 * ((x @ self.v).square() - x.square() @ self.v.square()).sum(-1)
        return z


class SequenceModel(nn.Module):
    """SASRec 思路教学变体：1层、1头、d8、全物品CE、无dropout。非原论文复现。"""
    def __init__(self, attention=True):
        super().__init__()
        self.attention = attention
        self.embedding = nn.Embedding(7, 8, padding_idx=0)
        if attention:
            self.position = nn.Embedding(12, 8)
            self.qkv = nn.Linear(8, 24)
            self.projection = nn.Linear(8, 8)
            self.norm1 = nn.LayerNorm(8)
            self.norm2 = nn.LayerNorm(8)
            self.ff = nn.Sequential(nn.Linear(8, 16), nn.ReLU(), nn.Linear(16, 8))
        self.head = nn.Linear(8, 6)

    def forward(self, ids, causal=True):
        valid = ids.ne(0)
        x = self.embedding(ids)
        if not self.attention:
            state = x.cumsum(1) / valid.cumsum(1).clamp_min(1).unsqueeze(-1)
        else:
            pos = (valid.cumsum(1) - 1).clamp_min(0)
            x = (x + self.position(pos)) * valid.unsqueeze(-1)
            q, k, v = self.qkv(self.norm1(x)).chunk(3, -1)
            visible = valid[:, None, :].expand(-1, ids.shape[1], -1)
            if causal:
                visible = visible & torch.ones(ids.shape[1], ids.shape[1], dtype=torch.bool).tril()
            score = (q @ k.transpose(-1, -2)) / (8 ** .5)
            # 全PAD查询行也保持有限值；该行不入损失、不作推荐。
            weights = torch.softmax(score.masked_fill(~visible, -1e9), -1) * visible
            x = x + self.projection(weights @ v)
            state = (x + self.ff(self.norm2(x))) * valid.unsqueeze(-1)
        return self.head(state)


def sequence_loss(model, ids, target):
    valid = target.ne(0) & ids.ne(0)
    if not valid.any():
        raise ValueError('没有有效监督位置')
    return F.cross_entropy(model(ids)[valid], target[valid] - 1)


def build_index(model, items, path):
    path = Path(path)
    vectors = model.item(items).detach().numpy()
    catalog_sha = hashlib.sha256(items.numpy().tobytes()).hexdigest()
    manifest = {'model_sha': fingerprint(model), 'catalog_sha': catalog_sha,
                'metric': 'inner_product', 'normalized': False, 'dimension': 4,
                'dtype': str(vectors.dtype), 'items': len(vectors)}
    np.savez(path, vectors=vectors, ids=np.arange(len(items)))
    manifest['payload_sha'] = hashlib.sha256(path.read_bytes()).hexdigest()
    path.with_suffix('.json').write_text(json.dumps(manifest, indent=2))
    return manifest


def load_index(model, items, path):
    path = Path(path); m = json.loads(path.with_suffix('.json').read_text())
    expected = {'model_sha': fingerprint(model),
                'catalog_sha': hashlib.sha256(items.numpy().tobytes()).hexdigest(),
                'payload_sha': hashlib.sha256(path.read_bytes()).hexdigest(),
                'metric': 'inner_product', 'normalized': False, 'dimension': 4,
                'dtype': 'float64', 'items': len(items)}
    if m != expected:
        raise ValueError('模型/目录/向量载荷/度量身份失配，必须重建')
    with np.load(path, allow_pickle=False) as z:
        vectors, ids = z['vectors'], z['ids']
    if vectors.shape != (len(items), 4) or not np.isfinite(vectors).all() or not np.array_equal(ids, np.arange(len(items))):
        raise ValueError('索引形状或ID不合法')
    return vectors


def rank(scores, k):
    return np.lexsort((np.arange(len(scores)), -np.asarray(scores)))[:k].tolist()


def clusters(vectors, count=4):
    centers = [vectors[0].copy()]
    while len(centers) < count:
        d = ((vectors[:, None] - np.array(centers)) ** 2).sum(-1).min(1)
        centers.append(vectors[int(d.argmax())].copy())
    centers = np.array(centers)
    for _ in range(12):
        labels = ((vectors[:, None] - centers) ** 2).sum(-1).argmin(1)
        for c in range(count):
            if (labels == c).any(): centers[c] = vectors[labels == c].mean(0)
    # 最后更新中心后再分配，存储路由与中心一致。
    return centers, ((vectors[:, None] - centers) ** 2).sum(-1).argmin(1)


def approximate(query, vectors, centers, labels, k, nprobe):
    cells = rank(-((centers - query) ** 2).sum(-1), nprobe)
    ids = np.flatnonzero(np.isin(labels, cells))
    order = np.lexsort((ids, -(vectors[ids] @ query)))[:k]
    return ids[order].tolist(), len(ids)
