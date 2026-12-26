"""原创 CPU 教学核：单头二维输入，分块前向 + 重算反向；不是 GPU kernel。"""
import math
import torch
from torch.autograd.function import once_differentiable


def validate(q, k, v, block, causal):
    if not isinstance(block, int) or isinstance(block, bool) or block < 1:
        raise ValueError('block must be a positive integer')
    if any(x.ndim != 2 or x.device.type != 'cpu' or x.dtype not in (torch.float32, torch.float64) for x in (q,k,v)):
        raise ValueError('CPU float32/64 matrices required')
    if min(*q.shape,*k.shape,*v.shape) < 1 or q.shape[1] != k.shape[1] or k.shape[0] != v.shape[0]:
        raise ValueError('incompatible/nonempty shapes')
    if q.dtype != k.dtype or k.dtype != v.dtype or not all(torch.isfinite(x).all() for x in (q,k,v)):
        raise ValueError('same dtype and finite inputs required')
    if causal and q.shape[0] != k.shape[0]:
        raise ValueError('causal path requires equal lengths, top-left diagonal')


def scores(q, k, qi, kj, causal):
    s = q @ k.T / math.sqrt(q.shape[1])
    if causal:
        s = s.masked_fill(torch.arange(kj,kj+k.shape[0])[None,:] > torch.arange(qi,qi+q.shape[0])[:,None], -torch.inf)
    return s


def naive(q,k,v,causal=False):
    validate(q,k,v,1,causal)
    return torch.softmax(scores(q,k,0,0,causal),dim=-1) @ v


class RecomputeAttention(torch.autograd.Function):
    @staticmethod
    def forward(ctx,q,k,v,block,causal):
        validate(q,k,v,block,causal)
        n,dv=q.shape[0],v.shape[1]
        out=torch.empty(n,dv,dtype=q.dtype)
        # Combining m + log(l) can round away the entire correction in FP32.
        maxima=torch.empty(n,dtype=q.dtype)
        sums=torch.empty_like(maxima)
        for i in range(0,n,block):
            qb=q[i:i+block]; r=qb.shape[0]
            m=torch.full((r,),-torch.inf,dtype=q.dtype)
            l=torch.zeros(r,dtype=q.dtype); a=torch.zeros(r,dv,dtype=q.dtype)
            for j in range(0,k.shape[0],block):
                s=scores(qb,k[j:j+block],i,j,causal)
                new=torch.maximum(m,s.max(dim=1).values)
                # Equal-length causal rows see at least key0 in the first block.
                alpha=torch.exp(m-new); p=torch.exp(s-new[:,None])
                a=alpha[:,None]*a+p@v[j:j+block]
                l=alpha*l+p.sum(dim=1); m=new
            out[i:i+block]=a/l[:,None]
            maxima[i:i+block]=m
            sums[i:i+block]=l
        ctx.save_for_backward(q,k,v,out,maxima,sums)
        ctx.block,ctx.causal=block,causal
        return out

    @staticmethod
    @once_differentiable
    def backward(ctx,do):
        q,k,v,o,maxima,sums=ctx.saved_tensors; b=ctx.block
        dq=torch.zeros_like(q); dk=torch.zeros_like(k); dv=torch.zeros_like(v)
        # D_i = sum_a dO_ia O_ia is the softmax Jacobian's row correction.
        correction=(do*o).sum(dim=1)
        for i in range(0,q.shape[0],b):
            for j in range(0,k.shape[0],b):
                p=torch.exp(scores(q[i:i+b],k[j:j+b],i,j,ctx.causal)-maxima[i:i+b,None])/sums[i:i+b,None]
                ds=p*(do[i:i+b]@v[j:j+b].T-correction[i:i+b,None])
                dq[i:i+b]+=ds@k[j:j+b]/math.sqrt(q.shape[1])
                dk[j:j+b]+=ds.T@q[i:i+b]/math.sqrt(q.shape[1])
                dv[j:j+b]+=p.T@do[i:i+b]
        return dq,dk,dv,None,None


def blocked(q,k,v,block=3,causal=False):
    return RecomputeAttention.apply(q,k,v,block,causal)
