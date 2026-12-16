"""Optional installed135M baseline, CPU/offline; no downloads or weight updates."""
import argparse,collections,hashlib,json,platform
from pathlib import Path
import torch
from transformers import AutoTokenizer
from labs.pretrained_adaptation.download import DESTINATION,MODEL,REVISION
from labs.pretrained_adaptation.engine import load_base,verify_snapshot
from .common import dump,digest
TASKS=[{'id':f'heldout-{i}','question':f'Item K{i} is {a}; item Z{i} is {b}. What color is item K{i}?','answer':a.upper()} for i,(a,b) in enumerate([('red','blue'),('blue','green'),('green','yellow'),('yellow','red')])]
SYSTEM='Read the facts and answer with only one uppercase color word: RED, BLUE, GREEN, or YELLOW.'
def messages(row,few):
 msgs=[{'role':'system','content':SYSTEM}]
 if few:
  msgs += [{'role':'user','content':'Item A is blue; item B is red. What color is item A?'},{'role':'assistant','content':'BLUE'},{'role':'user','content':'Item C is green; item D is yellow. What color is item D?'},{'role':'assistant','content':'YELLOW'}]
 return msgs+[{'role':'user','content':row['question']}]
def main(out):
 out.mkdir(parents=True,exist_ok=True);torch.set_num_threads(1);manifest=verify_snapshot();tok=AutoTokenizer.from_pretrained(DESTINATION,local_files_only=True,trust_remote_code=False);m=load_base().eval()
 for p in m.parameters():p.requires_grad_(False)
 before=digest(m);results=[]
 for few in [False,True]:
  for row in TASKS:
   msgs=messages(row,few);ids=tok.apply_chat_template(msgs,tokenize=True,add_generation_prompt=True,return_tensors='pt');assert ids.shape[1]<=192;trials=[]
   for seed in [7,19,31]:
    torch.manual_seed(seed)
    with torch.inference_mode():z=m.generate(input_ids=ids,attention_mask=torch.ones_like(ids),max_new_tokens=6,do_sample=True,temperature=.7,top_k=20,top_p=.9,pad_token_id=tok.eos_token_id,return_dict_in_generate=True,output_scores=True)
    new=z.sequences[0,ids.shape[1]:].tolist();text=tok.decode(new,skip_special_tokens=True).strip();trials.append({'seed':seed,'output_ids':new,'text':text,'correct':text==row['answer'],'format_pass':text in {'RED','BLUE','GREEN','YELLOW'},'stop':'eos' if new and new[-1]==tok.eos_token_id else 'length','processed_probabilities':[s.softmax(-1)[0].topk(5).values.tolist() for s in z.scores]})
   counts=collections.Counter(t['text'] for t in trials);vote=max(counts,key=lambda x:counts[x]);valid=next((t for t in trials if t['format_pass']),None)
   results.append({**row,'few_shot':few,'messages':msgs,'prompt_ids':ids[0].tolist(),'prompt_tokens':ids.shape[1],'trials':trials,'first_correct':trials[0]['correct'],'majority_text':vote,'majority_correct':vote==row['answer'],'format_selected':None if valid is None else valid['text'],'format_selected_correct':None if valid is None else valid['correct']})
 assert before==digest(m)
 r={'model':MODEL,'revision':REVISION,'snapshot_sha256':manifest['files']['model.safetensors']['sha256'],'dtype':'float32','cpu_threads':1,'max_new_tokens':6,'seeds':[7,19,31],'temperature':.7,'top_k':20,'top_p':.9,'selection':'same3sample pool: first, majority(exact text; first occurrence breaks tie), first format-valid; verifier checks only allowed uppercase word, never answer','weight_digest':before,'parameters_unchanged':True,'rows':results,'limits':'4 original public color lookup tasks, two fixed demos, 3sampling seeds; single pretrained checkpoint; no training, no capability-wide inference, no external verifier authority. Repeated outputs correlated; 1-(1-p)^n independence not established.'}
 dump(out/'icl-report.json',r);print(json.dumps([{'few':few,'first':sum(x['first_correct'] for x in results if x['few_shot']==few),'majority':sum(x['majority_correct'] for x in results if x['few_shot']==few),'verified_correct':sum(x['format_selected_correct'] is True for x in results if x['few_shot']==few),'no_candidate':sum(x['format_selected'] is None for x in results if x['few_shot']==few)} for few in [False,True]],indent=2))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--out',type=Path,default=Path('lab-runs/inference-foundations'));main(p.parse_args().out)
