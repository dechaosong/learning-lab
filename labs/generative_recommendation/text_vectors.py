"""固定公开缓存只读前向；没有下载入口，不训练语言模型。"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import resource
import sys
import time
os.environ['HF_HUB_OFFLINE']='1'
os.environ['HF_HUB_DISABLE_IMPLICIT_TOKEN']='1'
os.environ['HF_HUB_DISABLE_TELEMETRY']='1'
os.environ['TOKENIZERS_PARALLELISM']='false'
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT))
import torch
from transformers import AutoTokenizer
from labs.pretrained_adaptation.engine import verify_snapshot,load_base,weight_digest
from labs.pretrained_adaptation.download import DESTINATION
from labs.pretrained_adaptation.data import encode


def main():
    p=argparse.ArgumentParser();p.add_argument('--out',type=Path,default=ROOT/'lab-runs/generative_recommendation');a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    torch.set_num_threads(1);start=time.perf_counter();manifest=verify_snapshot();tok=AutoTokenizer.from_pretrained(DESTINATION,local_files_only=True,trust_remote_code=False);model=load_base().eval();model.requires_grad_(False);before=weight_digest(model)
    rows=json.loads((Path(__file__).parent/'texts.json').read_text());vectors=[]
    with torch.inference_mode():
        for row in rows:
            ids=tok(row['text'],add_special_tokens=False)['input_ids']
            if not 0<len(ids)<=32:raise ValueError('text token budget exceeded; no truncation')
            t=time.perf_counter();hidden=model.model(input_ids=torch.tensor([ids]),attention_mask=torch.ones(1,len(ids),dtype=torch.long),use_cache=False).last_hidden_state[0]
            vector=hidden.mean(0).numpy().tolist()
            vectors.append({**row,'input_ids':ids,'valid_tokens':len(ids),'pooling':'mean final decoder hidden over all input tokens, no special tokens, no L2 normalization','vector':vector,'seconds':time.perf_counter()-t,'text_sha':hashlib.sha256(row['text'].encode()).hexdigest()})
        # 同一固定底座、完整assistant多token响应概率；只打分，不更新底座。
        pairs=[]
        for history,chosen,rejected in [('A B','1 0','1 1 0'),('D E','1 1 0','0 0')]:
            question='History: '+history+'. Catalog codes: A=0 0; B=0 1; C=1 0; D=1 1; E=1 1 0. Return one code only.'
            outputs=[]
            for answer in [chosen,rejected]:
                row=encode(tok,{'question':question,'answer':answer});ids=torch.tensor([row['input_ids']]);labels=torch.tensor(row['labels'][1:]);logits=model(input_ids=ids,attention_mask=torch.ones_like(ids),use_cache=False).logits[0,:-1];mask=labels.ne(-100);logps=torch.log_softmax(logits[mask],-1).gather(-1,labels[mask,None]).squeeze(-1)
                outputs.append({**row,'assistant_token_logps':logps.tolist(),'sum_logp':float(logps.sum()),'mean_logp':float(logps.mean()),'target_tokens_including_template_terminators':int(mask.sum())})
            delta=outputs[0]['sum_logp']-outputs[1]['sum_logp'];reference_chosen=outputs[0]['sum_logp'];reference_rejected=outputs[1]['sum_logp'];dpo_margin=delta-(reference_chosen-reference_rejected);pairs.append({'history':history,'chosen':outputs[0],'rejected':outputs[1],'sft_chosen_token_mean_nll':-outputs[0]['mean_logp'],'bpr_sequence_score_loss':float(torch.nn.functional.softplus(torch.tensor(-delta))),'dpo_at_identical_policy_and_reference':float(torch.nn.functional.softplus(torch.tensor(-.2*dpo_margin))),'beta':.2,'reference_chosen_sum_logp':reference_chosen,'reference_rejected_sum_logp':reference_rejected,'dpo_margin':dpo_margin,'policy_and_reference_identical':True})
    after=weight_digest(model)
    if before!=after:raise ValueError('frozen weight mutation')
    # Darwin ru_maxrss以bytes，Linux以KiB。报告本进程峰值，不等同参数载荷。
    rss=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    rss_bytes=int(rss if sys.platform=='darwin' else rss*1024)
    report={'manifest':manifest,'runtime':{'torch':torch.__version__,'device':'cpu','dtype':'float32','threads':1,'parameter_count':sum(p.numel() for p in model.parameters()),'peak_process_rss_bytes':rss_bytes,'elapsed_seconds':time.perf_counter()-start},'frozen_before':before,'frozen_after':after,'representation_warning':'mean pooled decoder hidden is not a sentence embedding training objective or semantic quality benchmark','vectors':vectors,'real_base_response_interfaces':pairs,'training_updates':0,'sources':{name:hashlib.sha256((Path(__file__).parent/name).read_bytes()).hexdigest() for name in ['text_vectors.py','texts.json']}}
    with (a.out/'real-base-sft.jsonl').open('w') as f:
        for pair in pairs:f.write(json.dumps(pair['chosen'],ensure_ascii=False)+'\n')
    with (a.out/'real-base-preference.jsonl').open('w') as f:
        for pair in pairs:f.write(json.dumps({'history':pair['history'],'chosen':pair['chosen'],'rejected':pair['rejected']},ensure_ascii=False)+'\n')
    (a.out/'text-vectors.json').write_text(json.dumps(report,ensure_ascii=False,indent=2,allow_nan=False));print(json.dumps(report['runtime']));print('frozen hash unchanged:',before==after)
if __name__=='__main__':main()
