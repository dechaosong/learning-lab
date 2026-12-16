"""Bounded real generation before choosing any training or held-out protocol."""
import argparse
import json
from pathlib import Path
import re
import time
from model import load,sample,REVISION

PROBES=[('p1','What is 1 + 1? Answer with only the integer.',2),
        ('p2','What is 2 + 3? Answer with only the integer.',5),
        ('p3','What is 12 + 7? Answer with only the integer.',19),
        ('p4','What is 9 - 4? Answer with only the integer.',5)]
def main():
    parser=argparse.ArgumentParser();parser.add_argument('--output',type=Path,required=True);parser.add_argument('--format',choices=['chat','chat_fewshot'],default='chat');args=parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=False);model,tokenizer,manifest=load();start=time.perf_counter();rows=[]
    for index,(identity,prompt,answer) in enumerate(PROBES):
        for draw in range(4):
            row=sample(model,tokenizer,prompt,seed=1700+index*4+draw,format=args.format)
            text=row['text'].strip();reward=int(bool(re.fullmatch(r'[0-9]+',text)) and int(text)==answer)
            row.update({'id':identity,'draw':draw,'expected':answer,'strict_reward':reward});rows.append(row)
            print(json.dumps({'id':identity,'draw':draw,'text':row['text'],'reward':reward}),flush=True)
    result={'schema':'rlvr-preflight/v1','model_revision':REVISION,'weights_sha256':manifest['files']['model.safetensors']['sha256'],
            'purpose':'capability and reward-spread precheck; not a held-out evaluation','prompt_format':args.format,'max_new_tokens':8,'temperature':1,'top_k':0,'top_p':1,
            'rows':rows,'summary':{'n':len(rows),'correct':sum(r['strict_reward'] for r in rows),
            'per_prompt_rewards':{identity:[r['strict_reward'] for r in rows if r['id']==identity] for identity,_,_ in PROBES}},
            'elapsed_seconds_shared_cpu':time.perf_counter()-start}
    (args.output/'report.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')

if __name__=='__main__':main()
