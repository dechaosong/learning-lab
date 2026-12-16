"""D.05–D.08: real CPU attention, axis, mask and rotary-position checks."""
from __future__ import annotations
import argparse
import hashlib
import json
import math
from pathlib import Path
import platform

import torch
from torch.nn import functional as F

DTYPE = torch.float64


def tensor(x):
    return torch.tensor(x, dtype=DTYPE)


def error(a, b):
    return (a-b).abs().max().item()


def explicit(q, k, v, allow=None):
    scores = q @ k.transpose(-2, -1) / math.sqrt(q.shape[-1])
    if allow is not None:
        if not allow.any(-1).all():
            raise ValueError('Explicit reference requires at least one allowed key per query')
        scores = scores.masked_fill(~allow, -torch.inf)
    probabilities = scores.softmax(-1)
    return probabilities @ v, probabilities


def gradients():
    q = tensor([[.2,-.4,.8],[1.,.3,-.2]]).requires_grad_()
    k = tensor([[.6,-.2,.3],[-.1,.7,.4],[.9,.2,-.5],[.3,-.8,.1]]).requires_grad_()
    v = tensor([[1.,-2.],[.5,3.],[-1.,.2],[2.,.7]]).requires_grad_()
    upstream = tensor([[.5,-1.],[1.5,.7]])
    y, p = explicit(q, k, v)
    manual_dp = upstream @ v.detach().T
    ds = p.detach() * (manual_dp-(manual_dp*p.detach()).sum(-1,keepdim=True)) / math.sqrt(3)
    analytic = (ds @ k.detach(), ds.T @ q.detach(), p.detach().T @ upstream)
    automatic = torch.autograd.grad((y*upstream).sum(), (q,k,v))
    qs, ks, vs = [x.detach().clone().requires_grad_() for x in (q,k,v)]
    framework = F.scaled_dot_product_attention(qs,ks,vs,dropout_p=0.0)
    framework_grads = torch.autograd.grad((framework*upstream).sum(), (qs,ks,vs))
    h = 1e-6
    plus, minus = q.detach().clone(), q.detach().clone()
    plus[1,2] += h; minus[1,2] -= h
    finite = (((explicit(plus,k.detach(),v.detach())[0]-explicit(minus,k.detach(),v.detach())[0])*upstream).sum()/(2*h)).item()
    wrong = (q.detach() @ k.detach().T / math.sqrt(3)).softmax(0) @ v.detach()
    e = max(error(a,b) for a,b in zip(analytic,automatic))
    ef = max(error(a,b) for a,b in zip(automatic,framework_grads))
    assert e < 1e-12 and ef < 1e-12 and error(y,framework)<1e-12
    assert abs(finite-automatic[0][1,2].item())<1e-8
    return {'q':q.tolist(),'k':k.tolist(),'v':v.tolist(),'upstream':upstream.tolist(),
            'probabilities':p.tolist(),'output':y.tolist(),'query_shape':list(q.shape),'key_shape':list(k.shape),
            'value_shape':list(v.shape),'output_shape':list(y.shape),
            'analytic_gradient_max_abs':e,'framework_gradient_max_abs':ef,'framework_output_max_abs':error(y,framework),
            'finite_difference':finite,'q_1_2_gradient':automatic[0][1,2].item(),
            'wrong_softmax_axis_output_error':error(wrong,y),'gradients':[x.tolist() for x in automatic]}


def multihead():
    generator=torch.Generator().manual_seed(71)
    rand=lambda *shape:torch.randn(*shape,dtype=DTYPE,generator=generator)*.4
    x, memory = rand(2,3,4),rand(2,5,4)
    wq,wk,wv,wo=[rand(4,4) for _ in range(4)]
    q,k,v=x@wq,memory@wk,memory@wv
    heads=[]
    for h in range(2):
        heads.append(explicit(q[...,2*h:2*h+2],k[...,2*h:2*h+2],v[...,2*h:2*h+2])[0])
    loop=torch.cat(heads,dim=-1)@wo
    split=lambda z:z.reshape(z.shape[0],z.shape[1],2,2).transpose(1,2)
    combined=F.scaled_dot_product_attention(split(q),split(k),split(v),dropout_p=0)
    combined=combined.transpose(1,2).contiguous().reshape(2,3,4)@wo
    module=torch.nn.MultiheadAttention(4,2,dropout=0,bias=False,batch_first=True,dtype=DTYPE)
    with torch.no_grad():
        module.in_proj_weight.copy_(torch.cat([wq.T,wk.T,wv.T],dim=0))
        module.out_proj.weight.copy_(wo.T)
    official,weights=module(x,memory,memory,need_weights=True,average_attn_weights=False)
    # Valid shape, wrong memory interpretation: reshape is not transpose.
    wrongq=q.reshape(2,2,3,2)
    wrong=F.scaled_dot_product_attention(wrongq,split(k),split(v),dropout_p=0)
    wrong=wrong.transpose(1,2).reshape(2,3,4)@wo
    assert error(loop,combined)<1e-12 and error(loop,official)<1e-12
    assert error(loop,wrong)>1e-5
    return {'input_shape':list(x.shape),'memory_shape':list(memory.shape),'per_head_query_shape':list(split(q).shape),
            'attention_weight_shape':list(weights.shape),'output_shape':list(official.shape),
            'loop_combined_max_abs':error(loop,combined),'loop_official_max_abs':error(loop,official),
            'wrong_reshape_max_abs':error(loop,wrong),'reference_output':loop.tolist(),'wrong_output':wrong.tolist()}


def mask_cases():
    generator=torch.Generator().manual_seed(81)
    q=torch.randn(5,4,dtype=DTYPE,generator=generator)
    k=torch.randn(5,4,dtype=DTYPE,generator=generator)
    v=torch.randn(5,2,dtype=DTYPE,generator=generator)
    positions=torch.arange(5)
    causal=positions[None,:]<=positions[:,None]
    docs=torch.tensor([0,0,1,1,1])
    block=causal & (docs[None,:]==docs[:,None])
    changed=v.clone();changed[:2]+=100
    packed=F.scaled_dot_product_attention(q,k,v,attn_mask=block,dropout_p=0)
    packed_changed=F.scaled_dot_product_attention(q,k,changed,attn_mask=block,dropout_p=0)
    plain=F.scaled_dot_product_attention(q,k,v,attn_mask=causal,dropout_p=0)
    plain_changed=F.scaled_dot_product_attention(q,k,changed,attn_mask=causal,dropout_p=0)
    # Two appended queries at absolute positions 3 and 4, five available keys.
    cache_mask=positions[None,:]<=torch.tensor([3,4])[:,None]
    cached=F.scaled_dot_product_attention(q[3:],k,v,attn_mask=cache_mask,dropout_p=0)
    upper_left=F.scaled_dot_product_attention(q[3:],k,v,is_causal=True,dropout_p=0)
    assert error(cached,plain[3:])<1e-12 and error(cached,upper_left)>1e-4
    # MHA uses True=blocked, unlike SDPA True=allowed. Identity projections
    # make the semantics test independent of learned/random projection weights.
    smallq=tensor([[.4,.2],[.1,-.3]])[None]
    smallk=tensor([[.2,.6],[-.1,.4],[.7,-.5]])[None]
    smallv=tensor([[1.,2.],[3.,-1.],[-2.,.5]])[None]
    allow=torch.tensor([[True,False,True],[False,True,True]])
    mha=torch.nn.MultiheadAttention(2,1,bias=False,batch_first=True,dtype=DTYPE)
    with torch.no_grad():
        mha.in_proj_weight.copy_(torch.cat([torch.eye(2,dtype=DTYPE)]*3,dim=0))
        mha.out_proj.weight.copy_(torch.eye(2,dtype=DTYPE))
    mhay,_=mha(smallq,smallk,smallv,attn_mask=~allow,need_weights=True)
    sdpa=F.scaled_dot_product_attention(smallq,smallk,smallv,attn_mask=allow,dropout_p=0)
    incorrect,_=mha(smallq,smallk,smallv,attn_mask=allow,need_weights=True)
    fully_blocked=torch.zeros_like(allow)
    blocked=F.scaled_dot_product_attention(smallq,smallk,smallv,attn_mask=fully_blocked,dropout_p=0)
    naive=(smallq@smallk.transpose(-1,-2)).masked_fill(~fully_blocked,-torch.inf).softmax(-1)@smallv
    padding_mask=causal & (positions[None,:]<3)
    padding=F.scaled_dot_product_attention(q,k,v,attn_mask=padding_mask,dropout_p=0)
    assert error(mhay,sdpa)<1e-12 and error(packed[2:],packed_changed[2:])==0
    assert torch.isfinite(blocked).all() and blocked.abs().max()==0 and not torch.isfinite(naive).all()
    labels=torch.tensor([-100,1,-100,3,4])  # first token of each packed document is not a target
    return {'packed_allowed':block.tolist(),'packed_other_document_change':error(packed[2:],packed_changed[2:]),
            'plain_other_document_change':error(plain[2:],plain_changed[2:]),
            'cache_allowed':cache_mask.tolist(),'cached_full_max_abs':error(cached,plain[3:]),
            'upper_left_cache_error':error(cached,upper_left),'sdpa_mha_correct_max_abs':error(sdpa,mhay),
            'sdpa_mha_wrong_boolean_error':error(sdpa,incorrect),'fully_blocked_sdpa_output':blocked.tolist(),
            'naive_fully_blocked_is_finite':bool(torch.isfinite(naive).all()),
            'padding_query_rows':padding[3:].tolist(),'padding_query_norm':padding[3:].norm().item(),
            'packed_labels':labels.tolist(),'packed_effective_shifted_targets':int((labels[1:]!=-100).sum()),
            'valid_input_tokens':3,'unpadded_single_document_shifted_targets':2}


def rotary(x, position, convention='adjacent'):
    if x.shape[-1]%2 or convention not in ('adjacent','half'):
        raise ValueError('Use an even dimension and a declared pairing convention')
    d=x.shape[-1]
    frequencies=10000.0**(-torch.arange(0,d,2,dtype=x.dtype)/d)
    angles=torch.as_tensor(position,dtype=x.dtype)[...,None]*frequencies
    c,s=angles.cos(),angles.sin()
    if convention=='adjacent':
        a,b=x[...,0::2],x[...,1::2]
        return torch.stack([a*c-b*s,a*s+b*c],dim=-1).flatten(-2)
    a,b=x[...,:d//2],x[...,d//2:]
    return torch.cat([a*c-b*s,a*s+b*c],dim=-1)


def rope_cases():
    q,k=tensor([1.,2.,3.,4.]),tensor([-1.,.5,2.,-3.])
    direct=rotary(q,5)@rotary(k,2)
    relative=q@rotary(k,-3)
    shifted=rotary(q,16)@rotary(k,13)
    perm=torch.tensor([0,2,1,3])
    converted=rotary(q[perm],5,'half')[perm]
    wrong=rotary(q,5,'half')@rotary(k,2,'half')
    generator=torch.Generator().manual_seed(91)
    queries=torch.randn(5,4,dtype=DTYPE,generator=generator)
    keys=torch.randn(5,4,dtype=DTYPE,generator=generator)
    values=torch.randn(5,3,dtype=DTYPE,generator=generator)
    pos=torch.arange(5)
    rq,rk=rotary(queries,pos),rotary(keys,pos)
    full=F.scaled_dot_product_attention(rq,rk,values,is_causal=True,dropout_p=0)
    cached_keys=torch.cat([rotary(keys[:3],pos[:3]),rotary(keys[3:],pos[3:])],dim=0)
    allow=pos[None,:]<=pos[3:,None]
    cache=F.scaled_dot_product_attention(rotary(queries[3:],pos[3:]),cached_keys,values,attn_mask=allow,dropout_p=0)
    wrongkeys=torch.cat([rotary(keys[:3],pos[:3]),rotary(keys[3:],torch.arange(2))],dim=0)
    reset=F.scaled_dot_product_attention(rotary(queries[3:],torch.arange(2)),wrongkeys,values,attn_mask=allow,dropout_p=0)
    assert abs(direct.item()-relative.item())<1e-12 and abs(direct.item()-shifted.item())<1e-12
    assert error(rotary(q,5),converted)<1e-12 and error(full[3:],cache)<1e-12 and error(full[3:],reset)>1e-4
    return {'frequencies':[1.,.01],'q':q.tolist(),'k':k.tolist(),'positions':[5,2],
            'dot':direct.item(),'relative_dot':relative.item(),'common_shift_dot':shifted.item(),
            'norm_before':q.norm().item(),'norm_after':rotary(q,5).norm().item(),
            'pair_permutation':perm.tolist(),'converted_pairing_max_abs':error(rotary(q,5),converted),
            'wrong_pairing_dot':wrong.item(),'cache_full_max_abs':error(full[3:],cache),
            'reset_position_error':error(full[3:],reset),'cache_output':cache.tolist(),'reset_output':reset.tolist()}


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args()
    root=Path(__file__).resolve().parents[2]
    out=args.output.resolve()
    if out.exists() or not out.is_relative_to(root/'lab-runs'):
        raise ValueError('Use a new directory below lab-runs/')
    out.mkdir(parents=True)
    torch.set_num_threads(1)
    report={'schema':'attention-foundations-v1','environment':{'python':platform.python_version(),'torch':torch.__version__,'device':'cpu','dtype':'float64','threads':1},
            'scope':'fixed synthetic tensors; no model training, language quality, timing, GPU or network',
            'D05':gradients(),'D06':multihead(),'D07':mask_cases(),'D08':rope_cases(),
            'source_sha256':hashlib.sha256(Path(__file__).read_bytes()).hexdigest()}
    (out/'report.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({key:{k:v for k,v in value.items() if any(word in k for word in ('error','max_abs','difference','dot'))} for key,value in report.items() if key.startswith('D')},indent=2))


if __name__=='__main__':
    main()
