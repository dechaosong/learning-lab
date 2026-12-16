"""Pinned local model helpers; no downloads, credentials or remote code."""
import hashlib
import json
import os
from pathlib import Path

os.environ['HF_HUB_OFFLINE']='1'
os.environ['HF_HUB_DISABLE_IMPLICIT_TOKEN']='1'
os.environ['HF_HUB_DISABLE_TELEMETRY']='1'
os.environ['TOKENIZERS_PARALLELISM']='false'
import torch
from transformers import AutoModelForCausalLM,AutoTokenizer

ROOT=Path(__file__).resolve().parents[2]
REVISION='12fd25f77366fa6b3b4b768ec3050bf629380bac'
SNAPSHOT=ROOT/'.cache/pretrained-models/smollm2-135m'/REVISION

def file_hash(path):
    digest=hashlib.sha256()
    with Path(path).open('rb') as handle:
        for chunk in iter(lambda:handle.read(1024*1024),b''):digest.update(chunk)
    return digest.hexdigest()

def load():
    torch.set_num_threads(2)
    manifest=json.loads((ROOT/'labs/pretrained_adaptation/evidence/model-manifest.json').read_text())
    if manifest['revision']!=REVISION:raise ValueError('model_revision_mismatch')
    for name,info in manifest['files'].items():
        if Path(name).name!=name or file_hash(SNAPSHOT/name)!=info['sha256']:raise ValueError('snapshot_hash_mismatch:'+name)
    tokenizer=AutoTokenizer.from_pretrained(SNAPSHOT,local_files_only=True,trust_remote_code=False)
    model=AutoModelForCausalLM.from_pretrained(SNAPSHOT,local_files_only=True,trust_remote_code=False,use_safetensors=True,
                                            torch_dtype=torch.float32,attn_implementation='eager')
    model.eval()
    return model,tokenizer,manifest

def prompt_ids(tokenizer,prompt,format='chat'):
    messages=[{'role':'user','content':prompt}]
    if format=='chat_fewshot':messages=[{'role':'system','content':'Answer with one integer only. Do not explain.'},
       {'role':'user','content':'What is 1 + 1?'},{'role':'assistant','content':'2'},
       {'role':'user','content':'What is 3 + 1?'},{'role':'assistant','content':'4'}]+messages
    elif format!='chat':raise ValueError('unknown_prompt_format')
    ids=tokenizer.apply_chat_template(messages,add_generation_prompt=True,tokenize=True)
    if len(ids)>160:raise ValueError('prompt_budget_exceeded')
    return ids

def token_logps(model,prompt,completion):
    ids=torch.tensor([prompt+completion],dtype=torch.long)
    logits=model(input_ids=ids,attention_mask=torch.ones_like(ids),use_cache=False).logits[0,len(prompt)-1:-1]
    return torch.log_softmax(logits,dim=-1).gather(-1,torch.tensor(completion).unsqueeze(-1)).squeeze(-1)

def sample(model,tokenizer,prompt,seed,max_tokens=8,format='chat'):
    torch.manual_seed(seed);ids=prompt_ids(tokenizer,prompt,format);inputs=torch.tensor([ids])
    model.eval()
    with torch.no_grad():
        result=model.generate(input_ids=inputs,attention_mask=torch.ones_like(inputs),max_new_tokens=max_tokens,
            do_sample=True,temperature=1.0,top_k=0,top_p=1.0,typical_p=1.0,repetition_penalty=1.0,num_beams=1,
            pad_token_id=tokenizer.eos_token_id,eos_token_id=tokenizer.eos_token_id,use_cache=True,
            return_dict_in_generate=True,output_scores=True)
        completion=result.sequences[0,len(ids):].tolist()
        sampled_logps=[float(torch.log_softmax(score[0],dim=-1)[token]) for score,token in zip(result.scores,completion)]
        recomputed=token_logps(model,ids,completion).tolist()
    return {'prompt':prompt,'prompt_format':format,'prompt_ids':ids,'completion_ids':completion,'text':tokenizer.decode(completion,skip_special_tokens=True),
            'sample_seed':seed,'sampled_logps':sampled_logps,'old_logps':recomputed,
            'sampling_recompute_max_abs':max(abs(a-b) for a,b in zip(sampled_logps,recomputed)),
            'response_mask':[1]*len(completion),'stop':'eos' if completion[-1]==tokenizer.eos_token_id else 'length_limit'}

def state_hash(state):
    digest=hashlib.sha256()
    for name,value in sorted(state.items()):
        digest.update(name.encode());digest.update(value.detach().cpu().contiguous().numpy().tobytes())
    return digest.hexdigest()

def frozen_hash(model):return state_hash({n:p for n,p in model.named_parameters() if not p.requires_grad})
