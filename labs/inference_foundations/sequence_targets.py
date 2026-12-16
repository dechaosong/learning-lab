"""Construct text supervision across vocabularies; does not train the student."""
import argparse,json
from pathlib import Path
from transformers import AutoTokenizer
from labs.pretrained_adaptation.download import DESTINATION,MODEL,REVISION
from labs.transformer.decoder_lab import TOKENS
from .common import dump

def encode(tokenizer,prompt,text):
 messages=[{'role':'user','content':prompt}];prefix=tokenizer.apply_chat_template(messages,tokenize=True,add_generation_prompt=True);whole=tokenizer.apply_chat_template(messages+[{'role':'assistant','content':text}],tokenize=True,add_generation_prompt=False)
 if whole[:len(prefix)]!=prefix:raise ValueError('Student chat template does not preserve prompt prefix')
 return {'input_ids':whole,'labels':[-100]*len(prefix)+whole[len(prefix):],'prefix_length':len(prefix),'effective_targets_after_shift':len(whole)-len(prefix),'student_target_ids':whole[len(prefix):]}
def main(folder):
 r=json.loads((folder/'report.json').read_text());trial=r['generation']['trials'][0];text=' '.join(TOKENS[i] for i in trial['outputs']);tok=AutoTokenizer.from_pretrained(DESTINATION,local_files_only=True,trust_remote_code=False)
 result={'teacher_vocab':TOKENS,'teacher_output_ids':trial['outputs'],'teacher_generated_text':text,'teacher_trial':{'template':trial['template'],'mode':trial['mode'],'seed':trial['seed']},'student_tokenizer_model':MODEL,'student_tokenizer_revision':REVISION,'student_vocab_size':len(tok),'encoded':encode(tok,'Continue this synthetic token sequence.',text),'student_training_executed':False,'limits':'Text comes from a synthetic teacher and may be wrong; labels preserve it rather than relabel it as ground truth. Student weights are not loaded. Different vocabulary columns cannot be compared by token KL.'};dump(folder/'sequence-targets.json',result);print(json.dumps({k:result[k] for k in ['teacher_output_ids','teacher_generated_text','student_vocab_size','student_training_executed']},ensure_ascii=False))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--out',type=Path,default=Path('lab-runs/inference-foundations'));main(p.parse_args().out)
