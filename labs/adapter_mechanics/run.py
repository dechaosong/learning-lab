"""Bounded CPU internal-adapter comparison and an explicit NF4 tensor audit."""
import argparse
import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
os.environ['HF_HUB_OFFLINE']='1'
os.environ['TRANSFORMERS_OFFLINE']='1'
import torch
from torch.nn import functional as F
import transformers
import peft
from transformers import LlamaConfig, LlamaForCausalLM
from peft import LoraConfig, PeftModel, TaskType, get_peft_model
from labs.transformer.decoder_lab import dataset

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
PROTOCOL={'seeds':[11,22,33], 'rates':[.003,.01], 'updates':40, 'batch':6, 'rank':2, 'alpha':4,
          'methods':['full','head','qv','ffn'], 'clip':1., 'weight_decay':0.,
          'comparison':'all fixed conditions reported; no best checkpoint, candidate selection or final test',
          'scope':'random tiny official Llama, synthetic modular sequences; not pretrained LLM capability'}


def config():
    return LlamaConfig(vocab_size=13,hidden_size=16,intermediate_size=32,num_hidden_layers=1,
                       num_attention_heads=4,num_key_value_heads=2,max_position_embeddings=32,
                       attention_dropout=0.,tie_word_embeddings=False,use_cache=False,
                       bos_token_id=0,eos_token_id=1,pad_token_id=1,attn_implementation='eager')


def state_hash(parameters):
    h=hashlib.sha256()
    for n,p in parameters:
        h.update(n.encode());h.update(p.detach().contiguous().numpy().tobytes())
    return h.hexdigest()


def base(seed):
    torch.manual_seed(seed)
    return LlamaForCausalLM(config())


def adapt(model,method):
    if method=='full': return model
    if method=='head':
        for n,p in model.named_parameters():p.requires_grad_(n=='lm_head.weight')
        return model
    targets={'qv':['q_proj','v_proj'],'ffn':['gate_proj','up_proj','down_proj']}[method]
    return get_peft_model(model,LoraConfig(task_type=TaskType.CAUSAL_LM,r=PROTOCOL['rank'],
        lora_alpha=PROTOCOL['alpha'],lora_dropout=0.,target_modules=targets,bias='none'))


def tensors(rows):
    ids=torch.tensor([r['ids'] for r in rows])
    labels=ids.clone();labels[:,:3]=-100  # BOS, step and first number are the prompt.
    return ids,labels


def evaluate(model,rows):
    x,y=tensors(rows)
    model.eval()
    with torch.no_grad():
        out=model(x,labels=y);v=y[:,1:]!=-100
        z=out.logits[:,:-1]
        return {'nll':float(out.loss),'targets':int(v.sum()),
                'correct':int(((z.argmax(-1)==y[:,1:])&v).sum()),'logits':out.logits}


def load_bound(folder,seed):
    binding=json.loads((folder/'binding.json').read_text())
    model=base(seed)
    if state_hash(model.named_parameters())!=binding['initial_base_sha256']:
        raise ValueError('Wrong base weights for adapter/head checkpoint')
    if binding['method'] in ['qv','ffn']:
        return PeftModel.from_pretrained(model,str(folder/'adapter'),is_trainable=False)
    model.load_state_dict(torch.load(folder/'model.pt',map_location='cpu',weights_only=True))
    return model


def train(method,rate,seed,folder):
    folder.mkdir()
    model=base(seed);initial_hash=state_hash(model.named_parameters())
    model=adapt(model,method)
    frozen_before=state_hash((n,p) for n,p in model.named_parameters() if not p.requires_grad)
    before={n:p.detach().clone() for n,p in model.named_parameters()}
    opt=torch.optim.AdamW([p for p in model.parameters() if p.requires_grad],lr=rate,
                          betas=(.9,.999),eps=1e-8,weight_decay=PROTOCOL['weight_decay'],foreach=False)
    data=dataset();x,y=tensors(data['train']);rng=torch.Generator().manual_seed(seed+1000)
    batches=[torch.randint(len(x),(PROTOCOL['batch'],),generator=rng).tolist() for _ in range(PROTOCOL['updates'])]
    history=[];first_grad={};target_reads=0
    for step,indices in enumerate(batches,1):
        model.train();opt.zero_grad(set_to_none=True)
        out=model(x[indices],labels=y[indices]);out.loss.backward()
        for n,p in model.named_parameters():
            if not p.requires_grad and p.grad is not None:raise AssertionError('Frozen gradient exists')
            if p.requires_grad and (p.grad is None or not torch.isfinite(p.grad).all()):raise AssertionError('Missing/nonfinite gradient')
            if step==1 and p.requires_grad:first_grad[n]=float(p.grad.norm())
        norm=torch.nn.utils.clip_grad_norm_([p for p in model.parameters() if p.requires_grad],PROTOCOL['clip'],error_if_nonfinite=True)
        opt.step();target_reads+=int((y[indices,1:]!=-100).sum())
        history.append({'update':step,'loss':float(out.loss.detach()),'norm_before_clip':float(norm),'target_reads':target_reads})
    frozen_after=state_hash((n,p) for n,p in model.named_parameters() if not p.requires_grad)
    assert frozen_before==frozen_after
    record=evaluate(model,data['validation']);reference=record.pop('logits')
    binding={'method':method,'seed':seed,'initial_base_sha256':initial_hash,'config':config().to_dict(),
             'protocol':PROTOCOL,'rate':rate,'data_sha256':hashlib.sha256(json.dumps(data,sort_keys=True).encode()).hexdigest(),
             'scope':'inference artifact; optimizer/RNG not saved, no training resume claim'}
    (folder/'binding.json').write_text(json.dumps(binding,indent=2)+'\n')
    if method in ['qv','ffn']:model.save_pretrained(folder/'adapter')
    else:torch.save(model.state_dict(),folder/'model.pt')
    loaded=load_bound(folder,seed);reloaded=evaluate(loaded,data['validation']).pop('logits')
    reload_error=float((reference-reloaded).abs().max());assert reload_error<1e-6
    merge_error=None
    if method in ['qv','ffn']:
        merged=loaded.merge_and_unload();merged_logits=evaluate(merged,data['validation']).pop('logits')
        merge_error=float((reference-merged_logits).abs().max());assert merge_error<1e-5
    wrong_base_refused=False
    try:load_bound(folder,seed+100)
    except ValueError:wrong_base_refused=True
    assert wrong_base_refused
    return {'method':method,'lr':rate,'seed':seed,'initial_base_sha256':initial_hash,
        'batch_sha256':hashlib.sha256(json.dumps(batches).encode()).hexdigest(),'batch_ids':batches,
        'parameters':sum(p.numel() for p in model.parameters()),
        'trainable':sum(p.numel() for p in model.parameters() if p.requires_grad),
        'parameter_ledger':[{'name':n,'shape':list(p.shape),'trainable':p.requires_grad,'count':p.numel()} for n,p in model.named_parameters()],
        'changed':[n for n,p in model.named_parameters() if not torch.equal(before[n],p)],
        'first_grad_norms':first_grad,'frozen_sha256_before':frozen_before,'frozen_sha256_after':frozen_after,
        'updates':len(history),'target_reads':target_reads,'history':history,'validation':record,
        'reload_error':reload_error,'merge_error':merge_error,'wrong_base_refused':wrong_base_refused}


CODE=torch.tensor([-1,-.6961928009986877,-.5250730514526367,-.39491748809814453,-.28444138169288635,
                   -.18477343022823334,-.09105003625154495,0,.07958029955625534,.16093020141124725,
                   .24611230194568634,.33791524171829224,.44070982933044434,.5626170039176941,.7229568362236023,1],dtype=torch.float64)


def quantize(w):
    blocks=w.flatten().reshape(-1,4);scales=blocks.abs().amax(1)
    normalized=blocks/scales.clamp_min(1e-30)[:,None]
    codes=(normalized[:,:,None]-CODE).abs().argmin(-1).flatten().to(torch.uint8)
    payload=codes[::2]|(codes[1::2]<<4)
    return payload,scales


def dequantize(payload,scales):
    codes=torch.stack([payload&15,payload>>4],1).flatten().long()
    return (CODE[codes].reshape(-1,4)*scales[:,None]).reshape(2,4)


def nf4_audit():
    w=torch.tensor([[.9,-.35,.2,.05],[-.4,.65,-.15,.3]],dtype=torch.float64)
    payload,scales=quantize(w);decoded=dequantize(payload,scales)
    a=torch.nn.Parameter(torch.tensor([[.5,-.25,.75,.125]],dtype=torch.float64))
    b=torch.nn.Parameter(torch.zeros(2,1,dtype=torch.float64))
    x=torch.tensor([[1.,2.,-1.,.5]],dtype=torch.float64,requires_grad=True)
    target=torch.tensor([[.2,-.1]],dtype=torch.float64)
    output=F.linear(x,decoded)+F.linear(F.linear(x,a),b)
    loss=(output-target).square().sum()/2;loss.backward()
    first={'a':a.grad.tolist(),'b':b.grad.tolist(),'input':x.grad.tolist(),'loss':float(loss.detach())}
    # Explicit SGD step; decoded base has no grad but the input path remains live.
    with torch.no_grad():
        a-=.05*a.grad;b-=.05*b.grad
    merged=decoded+b@a
    p2,s2=quantize(merged);requantized=dequantize(p2,s2)
    y2=F.linear(x.detach(),decoded)+F.linear(F.linear(x.detach(),a),b)
    error=float((y2-F.linear(x.detach(),merged)).abs().max().detach())
    return {'payload':payload.tolist(),'payload_dtype':str(payload.dtype),'scale_dtype':str(scales.dtype),
            'compute_dtype':str(decoded.dtype),'codes_bytes':payload.numel()*payload.element_size(),
            'scale_bytes':scales.numel()*scales.element_size(),'decoded_bytes':decoded.numel()*decoded.element_size(),
            'codebook_shared_bytes':CODE.numel()*CODE.element_size(), 'decoded':decoded.tolist(),
            'quantization_max_abs':float((w-decoded).abs().max()),'first_gradients':first,
            'merge_error':error,'requantized_output_error':float((y2-F.linear(x.detach(),requantized)).abs().max().detach()),
            'quantized_payload_requires_grad':payload.requires_grad,'scales_require_grad':scales.requires_grad,
            'bitsandbytes_installed':importlib.util.find_spec('bitsandbytes') is not None,
            'cuda_available':torch.cuda.is_available(), 'bitsandbytes_executed':False,
            'double_quantization_executed':False,'paged_optimizer_executed':False,
            'scope':'original uint8 NF4 packing + FP64 PyTorch linear/autograd, not a bitsandbytes kernel or full QLoRA'}


def main():
    p=argparse.ArgumentParser();p.add_argument('--out',type=Path,default=Path('lab-runs/adapter-mechanics'));args=p.parse_args()
    if args.out.exists():raise ValueError('Choose a new output directory')
    args.out.mkdir(parents=True);torch.set_num_threads(1)
    report={'schema':'adapter-mechanics-v1','complete':False,'protocol':PROTOCOL,'config':config().to_dict(),
            'environment':{'torch':str(torch.__version__),'transformers':transformers.__version__,'peft':peft.__version__,'device':'cpu','threads':1},
            'nf4':nf4_audit(),'trials':[], 'source_sha256':{str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest()
                    for p in [HERE/'run.py',ROOT/'labs/transformer/decoder_lab.py']}}
    def save():(args.out/'report.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
    save()
    for rate in PROTOCOL['rates']:
        for seed in PROTOCOL['seeds']:
            for method in PROTOCOL['methods']:
                row=train(method,rate,seed,args.out/f'{method}-{rate}-{seed}');report['trials'].append(row);save()
                print(json.dumps({k:row[k] for k in ['method','lr','seed','trainable','validation','reload_error','merge_error']}),flush=True)
    report['complete']=True;save()


if __name__=='__main__':main()
