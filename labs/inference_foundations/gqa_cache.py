import math,torch
from torch import nn
from labs.transformer.decoder_lab import Config,Decoder
class GQA(nn.Module):
 def __init__(self,hkv):
  super().__init__();self.hkv=hkv;self.q=nn.Linear(16,16,bias=False);self.k=nn.Linear(16,4*hkv,bias=False);self.v=nn.Linear(16,4*hkv,bias=False);self.out=nn.Linear(16,16,bias=False);self.wrong=False
 def forward(self,x,cache=None,causal=True):
  b,t,d=x.shape;q=self.q(x).view(b,t,4,4).transpose(1,2);k=self.k(x).view(b,t,self.hkv,4).transpose(1,2);v=self.v(x).view(b,t,self.hkv,4).transpose(1,2);offset=0 if cache is None else cache[0].shape[2]
  if cache is not None:k=torch.cat([cache[0],k],2);v=torch.cat([cache[1],v],2)
  allow=torch.arange(k.shape[2])[None,:]<=offset+torch.arange(t)[:,None]
  kr=k.repeat(1,4//self.hkv,1,1) if self.wrong else k.repeat_interleave(4//self.hkv,1);vr=v.repeat(1,4//self.hkv,1,1) if self.wrong else v.repeat_interleave(4//self.hkv,1)
  a=nn.functional.scaled_dot_product_attention(q,kr,vr,attn_mask=allow if causal else None,dropout_p=0)
  return self.out(a.transpose(1,2).reshape(b,t,16)),(k,v)
class RankOneAdapter(nn.Module):
 def __init__(self,base):
  super().__init__();self.base=base;self.active=False;self.register_buffer('A',torch.zeros(1,base.in_features,dtype=base.weight.dtype));self.register_buffer('B',torch.zeros(base.out_features,1,dtype=base.weight.dtype));self.A[0,0]=1;self.B[0,0]=.7
 def forward(self,x):return self.base(x)+(nn.functional.linear(nn.functional.linear(x,self.A),self.B) if self.active else 0)
def build(h):
 torch.manual_seed(61);m=Decoder(Config(width=16,heads=4,layers=2,ff=32))
 for b in m.blocks:b.attn=GQA(h)
 return m.double().eval()
def run():
 results=[];ids=torch.tensor([[0,10,2,3,4,5]])
 with torch.inference_mode():
  for h in [4,2,1]:
   m=build(h);full,_=m(ids);cache=None;parts=[];lengths=[]
   for i in range(ids.shape[1]):y,cache=m(ids[:,i:i+1],cache);parts.append(y);lengths.append([pair[0].shape[2] for pair in cache])
   error=(torch.cat(parts,1)-full).abs().max().item();_,prefix=m(ids[:,:3]);chunk,_=m(ids[:,3:],prefix)
   for b in m.blocks:b.attn.wrong=True
   wrong,_=m(ids)
   results.append({'kv_heads':h,'query_heads':4,'head_dim':4,'map':[i//(4//h) for i in range(4)],'cache_max_abs':error,'chunk_decode_max_abs':(chunk-full[:,3:]).abs().max().item(),'cache_lengths_by_step':lengths,'kv_bytes_actual':sum(t.numel()*t.element_size() for pair in cache for t in pair),'kv_bytes_formula':2*1*2*6*h*4*8,'wrong_repeat_error':(wrong-full).abs().max().item()})
  # CPU enable_gqa path is checked separately against explicit expansion.
  torch.manual_seed(62);q=torch.randn(1,4,3,4,dtype=torch.float64);k=torch.randn(1,2,5,4,dtype=torch.float64);v=torch.randn_like(k);mask=torch.arange(5)[None,:]<=torch.arange(2,5)[:,None]
  direct=nn.functional.scaled_dot_product_attention(q,k,v,attn_mask=mask,enable_gqa=True);repeat=nn.functional.scaled_dot_product_attention(q,k.repeat_interleave(2,1),v.repeat_interleave(2,1),attn_mask=mask);sdpa_error=(direct-repeat).abs().max().item()
  # Variable length batch uses per-sample valid-key mask and absolute positions.
  torch.manual_seed(63);q=torch.randn(2,4,1,4,dtype=torch.float64);k=torch.randn(2,2,6,4,dtype=torch.float64);v=torch.randn_like(k);lens=[4,6];mask=torch.arange(6)[None,:]<torch.tensor(lens)[:,None];bat=nn.functional.scaled_dot_product_attention(q,k,v,attn_mask=mask[:,None,None,:],enable_gqa=True)
  err=max((bat[i:i+1]-nn.functional.scaled_dot_product_attention(q[i:i+1],k[i:i+1,:,:n],v[i:i+1,:,:n],enable_gqa=True)).abs().max().item() for i,n in enumerate(lens))
  m=build(2);full,_=m(ids);_,good=m(ids[:,:3]);badids=ids[:,:3].clone();badids[0,1]=11;_,bad=m(badids);stale,_=m(ids[:,3:],bad)
  hook=m.position.register_forward_pre_hook(lambda module,args:(torch.arange(args[0].numel()),))
  wrong_position,_=m(ids[:,3:],good);hook.remove()
  # Actual rank-one adapter toggle on K projection; old base-only caches are invalid.
  adapter=RankOneAdapter(m.blocks[0].attn.k);m.blocks[0].attn.k=adapter;adapter.active=True;fresh,_=m(ids);stale_weights,_=m(ids[:,3:],good)
 return {'dtype':'float64','layers':2,'rows':results,'sdpa_enable_gqa_max_abs':sdpa_error,'variable_batch':{'lengths':lens,'padded_key_length':6,'per_sample_mask_error':err,'logical_valid_kv_bytes':2*2*(4+6)*4*8,'padded_storage_kv_bytes':2*2*2*6*4*8},'failures':{'wrong_position_max_abs':(wrong_position-full[:,3:]).abs().max().item(),'wrong_prefix_max_abs':(stale-full[:,3:]).abs().max().item(),'changed_k_projection_stale_cache_max_abs':(stale_weights-fresh[:,3:]).abs().max().item()},'adapter_switch':{'implementation':'actual PyTorch K(x)+B(Ax), rank1, scale1, toggled off→on; no PEFT dependency','rank':1,'old_cache_binding':'adapter off','current_forward':'adapter on'},'limits':'Full two-layer random Decoder cache checks; variable-batch test is one actual SDPA layer, not full variable-batch Decoder. Rank-one K adapter really toggled; not a PEFT implementation or trained adapter.'}
