"""Offline CPU model evaluation. No training, remote service, or automatic download."""
import argparse,hashlib,json,math,platform,time
from pathlib import Path
import torch,transformers
from transformers import AutoTokenizer
from labs.pretrained_adaptation.download import DESTINATION,MODEL,REVISION
from labs.pretrained_adaptation.engine import load_base,verify_snapshot
from labs.inference_foundations.common import digest
from .protocol import PROTOCOL,matrix,reliability,retrieve,sha
from .metrics import bootstrap,audit,selective,threshold

def dump(path,obj):path.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n')
def generate(model,tok,id,messages):
 ids=tok.apply_chat_template(messages,tokenize=True,add_generation_prompt=True,return_tensors='pt');n=ids.shape[1]
 assert n+16<=1024 and n+16<=model.config.max_position_embeddings
 start=time.perf_counter()
 with torch.inference_mode():out=model.generate(input_ids=ids,attention_mask=torch.ones_like(ids),do_sample=False,max_new_tokens=16,pad_token_id=tok.eos_token_id,return_dict_in_generate=True,output_scores=True)
 seconds=time.perf_counter()-start;new=out.sequences[0,n:].tolist()
 logps=[float(s.log_softmax(-1)[0,t]) for s,t in zip(out.scores,new)]
 return {'id':id,'messages':messages,'prompt_ids':ids[0].tolist(),'prompt_tokens':n,'output_ids':new,'text':tok.decode(new,skip_special_tokens=True).strip(),'stop':'eos' if new[-1]==tok.eos_token_id else 'length','seconds':seconds,'selected_log_probabilities':logps,'confidence_proxy':math.exp(sum(logps)/len(logps)),'confidence_definition':'geometric mean selected-token probability INCLUDING EOS if emitted; uncalibrated proxy for exact response correctness, not factual probability','actual_cache_note':'generate caches prompt and all output tokens except last sampled token','kv_payload_upper_bound_bytes':2*model.config.num_hidden_layers*model.config.num_key_value_heads*(model.config.hidden_size//model.config.num_attention_heads)*(n+len(new))*4}

def main(out):
 out.mkdir(parents=True,exist_ok=False);torch.set_num_threads(1)
 dataset={'matrix':matrix(),'reliability':reliability()};locked={'protocol':PROTOCOL,'dataset':dataset,'protocol_sha256':sha(PROTOCOL),'dataset_sha256':sha(dataset)}
 dump(out/'locked-input.json',locked) # Written BEFORE any model load or inference.
 manifest=verify_snapshot();tok=AutoTokenizer.from_pretrained(DESTINATION,local_files_only=True,trust_remote_code=False);model=load_base().eval()
 for p in model.parameters():p.requires_grad_(False)
 before=digest(model);rows=[]
 for item in dataset['matrix']:
  entry=dict(item)
  for mode in PROTOCOL['modes']:
   records=item['records'] if mode=='full' else retrieve(item)
   messages=[{'role':'system','content':'Read only the exact requested item names. Reply with uppercase color words only, separated by one space, in the requested order.'},{'role':'user','content':'\n'.join(records)+'\n'+item['question']}]
   result=generate(model,tok,item['id']+'-'+mode,messages);result['correct']=result['text']==item['answer'];result['retrieved_records']=records if mode=='retrieved' else None
   entry[mode]=result
  rows.append(entry)
  dump(out/'matrix-progress.json',rows)
 rel=[];chosen=None
 for split in ['validation','test']:
  for item in [r for r in dataset['reliability'] if r['split']==split]:
   messages=[{'role':'system','content':'Use only the supplied sources. Current version overrides old version. Reply exactly COLOR [S1] or COLOR [S2] with uppercase color, citing the supporting source. If no color is recorded reply UNKNOWN.'},{'role':'user','content':'\n'.join(f'[{k}] {v}' for k,v in item['sources'].items())+'\n'+item['question']}]
   result={**item,**generate(model,tok,item['id'],messages)};result['audit']=audit(item,result['text']);rel.append(result)
  if split=='validation':
   chosen=threshold(rel);dump(out/'threshold-before-test.json',{'threshold':chosen,'validation_ids':[r['id'] for r in rel],'validation_output_sha256':sha(rel),'selection':PROTOCOL['threshold_selection']})
  dump(out/'reliability-progress.json',rel)
 after=digest(model);assert before==after
 def totals(mode):return {'count':len(rows),'correct':sum(r[mode]['correct'] for r in rows),'prompt_tokens':sum(r[mode]['prompt_tokens'] for r in rows),'generated_tokens':sum(len(r[mode]['output_ids']) for r in rows),'seconds_single_pass_not_benchmark':sum(r[mode]['seconds'] for r in rows)}
 reliability_report={'rows':rel,'chosen_threshold':chosen,'splits':{s:selective([r for r in rel if r['split']==s],chosen) for s in ['validation','test']},'citation_verifier':{s:{'accepted':sum(r['audit']['citation_exists_pass'] for r in rel if r['split']==s),'false_accepts':sum(r['audit']['citation_exists_pass'] and not r['audit']['strict_correct'] for r in rel if r['split']==s),'missed_correct':sum(not r['audit']['citation_exists_pass'] and r['audit']['strict_correct'] for r in rel if r['split']==s)} for s in ['validation','test']}}
 report={'locked':locked,'runtime':{'python':platform.python_version(),'torch':torch.__version__,'transformers':transformers.__version__,'device':'cpu','threads':1},'identity':{'model':MODEL,'revision':REVISION,'files':manifest['files'],'chat_template_sha256':hashlib.sha256(tok.chat_template.encode()).hexdigest(),'parameters':sum(p.numel() for p in model.parameters()),'weights_sha256':before,'weights_unchanged':True,'configured_context_limit':model.config.max_position_embeddings,'largest_prompt_tested':max(r[m]['prompt_tokens'] for r in rows for m in PROTOCOL['modes']),'context_policy':'no RoPE changes, no truncation; <=1024 total positions enforced; does not establish model long-window ability'},'matrix':rows,'summary':{m:totals(m) for m in PROTOCOL['modes']},'paired':bootstrap(rows),'reliability':reliability_report,'test_access_log':[{'scope':'matrix','uses':1,'purpose':'fixed public demonstration; never used to train/select prompts'},{'scope':'reliability-test','uses':1,'purpose':'threshold frozen before these 8 generations'}],'limits':['No fine-tuning or model comparison; full vs exact-key retrieval is an input pipeline comparison.','All fixtures public and synthetic; no proof of pretraining decontamination.','Greedy one response per item; no repeated-sampling variance estimate.','Bootstrap has only four correlated fixture families; not a population-level confidence claim.','Timing is one CPU wall-clock span per generation, no warmup/repeats; do not use as throughput benchmark.','Claim extraction and strict-format grading do not audit arbitrary natural language.']}
 dump(out/'report.json',report);print(json.dumps({'summary':report['summary'],'paired':report['paired'],'reliability':{k:v for k,v in reliability_report.items() if k!='rows'}},indent=2))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--out',type=Path,required=True);main(p.parse_args().out)
