"""Pinned Qwen2.5 configuration accounting; optional custom PyTorch meta layout.
No model weights/tokenizer are downloaded. No pretrained inference is performed.
"""
import argparse
import hashlib
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parent


def load_snapshot():
    raw=(ROOT/'config.json').read_bytes()
    provenance=json.loads((ROOT/'provenance.json').read_text())
    if hashlib.sha256(raw).hexdigest()!=provenance['local_config_sha256']:
        raise ValueError('Local config snapshot no longer matches provenance')
    return json.loads(raw),provenance


def ledger(c,batch=1,tokens=128,bytes_per_element=2):
    keys=['hidden_size','num_attention_heads','num_key_value_heads','intermediate_size','num_hidden_layers','vocab_size','max_position_embeddings']
    if any(type(c[k]) is not int or c[k]<=0 for k in keys):raise ValueError('Positive integer config dimensions required')
    if any(type(v) is not int or v<=0 for v in [batch,tokens,bytes_per_element]):raise ValueError('Positive integer workload dimensions required')
    d,h,k,f,l,v=(c[key] for key in keys[:6])
    if d%h or h%k or tokens>c['max_position_embeddings']:raise ValueError('Invalid head partition or context length')
    if type(c['tie_word_embeddings']) is not bool:raise ValueError('Explicit Boolean tying required')
    if c['model_type']!='qwen2' or c['hidden_act']!='silu' or c['use_sliding_window']:raise ValueError('This layout is limited to the documented dense Qwen2 SwiGLU contract')
    head=d//h;kv=k*head
    per_layer={'q_weight':d*d,'q_bias':d,'k_weight':kv*d,'k_bias':kv,'v_weight':kv*d,'v_bias':kv,'o_weight':d*d,'gate_weight':f*d,'up_weight':f*d,'down_weight':d*f,'input_rms_scale':d,'post_attention_rms_scale':d}
    total=v*d+l*sum(per_layer.values())+d+(0 if c['tie_word_embeddings'] else v*d)
    return {'per_layer':per_layer,'layer_total':sum(per_layer.values()),'embedding':v*d,'final_norm':d,'extra_head':0 if c['tie_word_embeddings'] else v*d,'unique_parameters':total,'q_shape':[batch,h,tokens,head],'kv_shape':[batch,k,tokens,head],'score_shape':[batch,h,tokens,tokens],'logits_shape':[batch,tokens,v],'kv_cache_bytes':2*batch*l*tokens*k*head*bytes_per_element,'weight_payload_bytes':total*bytes_per_element,'assumptions':'QKV biases only; O/FFN/head no bias; RMSNorm scale only; RoPE has no learned parameters; BF16 payload is 2 bytes, not measured memory'}


def meta_model(c):
    """Our module layout, not transformers.AutoModel. Meta tensors have no numeric data."""
    import torch
    from torch import nn
    from torch.nn import functional as F
    d,h,k,f,l,v=(c[key] for key in ['hidden_size','num_attention_heads','num_key_value_heads','intermediate_size','num_hidden_layers','vocab_size'])
    head=d//h
    class ScaleNorm(nn.Module):
        def __init__(self):
            super().__init__();self.weight=nn.Parameter(torch.empty(d,device='meta'))
        def forward(self,x):return x*torch.rsqrt(x.square().mean(-1,keepdim=True)+c['rms_norm_eps'])*self.weight
    class Layer(nn.Module):
        def __init__(self):
            super().__init__()
            self.input_layernorm=ScaleNorm();self.post_attention_layernorm=ScaleNorm()
            self.q_proj=nn.Linear(d,d,bias=True,device='meta')
            self.k_proj=nn.Linear(d,k*head,bias=True,device='meta')
            self.v_proj=nn.Linear(d,k*head,bias=True,device='meta')
            self.o_proj=nn.Linear(d,d,bias=False,device='meta')
            self.gate_proj=nn.Linear(d,f,bias=False,device='meta')
            self.up_proj=nn.Linear(d,f,bias=False,device='meta')
            self.down_proj=nn.Linear(f,d,bias=False,device='meta')
        def forward(self,x):
            b,t,_=x.shape;z=self.input_layernorm(x)
            q=self.q_proj(z).view(b,t,h,head).transpose(1,2)
            key=self.k_proj(z).view(b,t,k,head).transpose(1,2)
            value=self.v_proj(z).view(b,t,k,head).transpose(1,2)
            # RoPE operates on Q/K only. These meta ops validate shape, never numeric values.
            positions=torch.arange(t,device='meta')
            rate=1./(c['rope_theta']**(torch.arange(0,head,2,device='meta').float()/head))
            angles=torch.outer(positions,rate);angles=torch.cat((angles,angles),dim=-1)
            def rope(a):
                first,second=a.chunk(2,dim=-1)
                return a*angles.cos()+torch.cat((-second,first),dim=-1)*angles.sin()
            q,key=rope(q),rope(key)
            key=key.repeat_interleave(h//k,dim=1);value=value.repeat_interleave(h//k,dim=1)
            scores=q@key.transpose(-1,-2)/(head**.5)
            mask=torch.triu(torch.ones(t,t,device='meta',dtype=torch.bool),diagonal=1)
            mixed=(scores.masked_fill(mask,-torch.inf).softmax(-1)@value).transpose(1,2).reshape(b,t,d)
            x=x+self.o_proj(mixed);z=self.post_attention_layernorm(x)
            return x+self.down_proj(F.silu(self.gate_proj(z))*self.up_proj(z))
    class Layout(nn.Module):
        def __init__(self):
            super().__init__();self.embed_tokens=nn.Embedding(v,d,device='meta');self.layers=nn.ModuleList([Layer() for _ in range(l)]);self.norm=ScaleNorm();self.lm_head=nn.Linear(d,v,bias=False,device='meta')
            if c['tie_word_embeddings']:self.lm_head.weight=self.embed_tokens.weight
        def forward(self,ids):
            if not ids.is_meta:raise ValueError('Shape-only layout requires meta inputs; no numeric inference supported')
            x=self.embed_tokens(ids)
            for layer in self.layers:x=layer(x)
            return self.lm_head(self.norm(x))
    return Layout()


def inspect(c,batch=1,tokens=128,with_meta=False):
    result={'derived':ledger(c,batch,tokens),'verification':'formula only; no framework/weights loaded'}
    if with_meta:
        import torch
        model=meta_model(c)
        count=sum(p.numel() for p in model.parameters())
        if count!=result['derived']['unique_parameters']:raise AssertionError('Parameter formula/layout mismatch')
        if not all(p.is_meta for p in model.parameters()):raise AssertionError('Unexpected real parameter allocation')
        logits=model(torch.empty((batch,tokens),dtype=torch.long,device='meta'))
        if list(logits.shape)!=result['derived']['logits_shape']:raise AssertionError('Output shape mismatch')
        result['meta']={'torch':str(torch.__version__),'unique_parameters':count,'named_entries_without_deduplication':sum(p.numel() for _,p in model.named_parameters(remove_duplicate=False)),'embedding_head_same_parameter':model.embed_tokens.weight is model.lm_head.weight,'logits_shape':list(logits.shape),'all_parameters_meta':True,'tensor_shapes':{n:list(p.shape) for n,p in model.named_parameters()},'first_layer_tree':str(model.layers[0])}
        result['verification']='Custom PyTorch meta module construction + shape propagation; no pretrained weights, values, throughput or quality verified'
    return result


def main():
    p=argparse.ArgumentParser();p.add_argument('--meta',action='store_true');p.add_argument('--batch',type=int,default=1);p.add_argument('--tokens',type=int,default=128);p.add_argument('--output',type=Path)
    args=p.parse_args();c,provenance=load_snapshot();report={'provenance':provenance,**inspect(c,args.batch,args.tokens,args.meta)}
    text=json.dumps(report,ensure_ascii=False,indent=2)
    if args.output:args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(text+'\n')
    else:print(text)
if __name__=='__main__':main()
