"""Bounded, offline CPU language foundations. No pretrained weights downloaded."""
import argparse,hashlib,json,math,platform,unicodedata
from pathlib import Path
import regex,torch,tokenizers,transformers
from torch import nn
from tokenizers import Tokenizer,models,trainers,pre_tokenizers,decoders,normalizers,processors
from transformers import BertConfig,BertForMaskedLM,T5Config,T5ForConditionalGeneration,GPT2Config,GPT2LMHeadModel
from labs.transformer.decoder_lab import Config,Decoder

def dump(p,x):p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def digest(x):return hashlib.sha256(x).hexdigest()
def score(logp,targets,valid=None):
 """Shared interface: normalized next-token log probabilities, aligned target indices."""
 valid=torch.ones_like(targets,dtype=torch.bool) if valid is None else valid
 values=-logp.gather(-1,targets[:,None]).squeeze(-1)[valid]
 return {'target_count':len(values),'nll_sum':values.sum().item(),'mean_nll':values.mean().item(),'ppl':values.mean().exp().item(),'per_target_nll':values.tolist()}

def probability():
 counts=torch.tensor([[2,0,0,0,1,0,0],[0,2,0,0,0,0,0],[0,0,2,1,0,0,0],[0,0,0,0,0,2,0]],dtype=torch.float64)
 # rows BOS,我,喜欢,猫; target vocab 我,喜欢,猫,狗,你,EOS,UNK.
 logp=(counts/counts.sum(-1,keepdim=True)).log();targets=torch.tensor([0,1,2,5]);a=score(logp,targets)
 logits=torch.tensor([[math.log(2),0],[0,0],[math.log(3),0]],dtype=torch.float64);neural=score(logits.log_softmax(-1),torch.tensor([0,1,0]))
 same_total=math.log(4);return {'bigram':a,'bigram_without_eos':score(logp,targets,torch.tensor([True,True,True,False])),'logit_example':neural,'logit_manual_total':-math.log(2/3)-math.log(.5)-math.log(.75),'retokenization_counterexample':{'text':'ab','whole_tokens':1,'split_tokens':2,'same_sequence_nll':same_total,'whole_ppl':math.exp(same_total),'split_ppl':math.exp(same_total/2),'utf8_bytes':2,'same_bits_per_byte':same_total/math.log(2)/2},'seen_zero_edge':0,'unseen_context':'undefined without smoothing','smoothed_unseen_context':1/7}

def tokenizer_lab(out):
 corpus=['我 喜欢 猫','我 喜欢 狗','你 喜欢 猫','Hello world!','Hello  CPU\nnext line','café e\u0301','emoji 😀']
 tok=Tokenizer(models.BPE(unk_token='<unk>'));tok.pre_tokenizer=pre_tokenizers.ByteLevel(add_prefix_space=False);tok.decoder=decoders.ByteLevel()
 tok.train_from_iterator(corpus,trainers.BpeTrainer(vocab_size=290,min_frequency=2,special_tokens=['<unk>','<bos>','<eos>'],initial_alphabet=pre_tokenizers.ByteLevel.alphabet(),show_progress=False))
 tok.post_processor=processors.TemplateProcessing(single='<bos> $A <eos>',special_tokens=[('<bos>',tok.token_to_id('<bos>')),('<eos>',tok.token_to_id('<eos>'))]);tok.save(str(out/'tokenizer.json'));loaded=Tokenizer.from_file(str(out/'tokenizer.json'))
 samples=['我喜欢猫','Hello  CPU\nnext line','👩\u200d💻','e\u0301','é','𠮷','<bos>hello']
 records=[]
 for text in samples:
  x=loaded.encode(text,add_special_tokens=False);wrapped=loaded.encode(text);decoded=loaded.decode(x.ids,skip_special_tokens=False)
  records.append({'text':text,'codepoints':len(text),'graphemes':len(regex.findall(r'\X',text)),'utf8_bytes':len(text.encode()),'tokens':x.tokens,'ids':x.ids,'offsets':x.offsets,'decoded_keep_special':decoded,'decoded_skip_special':loaded.decode(x.ids),'roundtrip_keep_special':decoded==text,'unknown_count':x.ids.count(tok.token_to_id('<unk>')),'wrapped_ids':wrapped.ids,'special_mask':wrapped.special_tokens_mask})
 norm=Tokenizer.from_str(tok.to_str());norm.normalizer=normalizers.NFC();norm.save(str(out/'tokenizer-nfc.json'));raw='e\u0301';normalized=norm.decode(norm.encode(raw,add_special_tokens=False).ids,skip_special_tokens=False)
 # Reorder two IDs without changing vocabulary size. Same integer now addresses another token.
 bad=json.loads(tok.to_str());v=bad['model']['vocab'];a,b=v['a'],v['b'];v['a'],v['b']=b,a;wrong=Tokenizer.from_str(json.dumps(bad));a_ids=tok.encode('a',add_special_tokens=False).ids
 fragment=tok.encode('😀',add_special_tokens=False).ids[:1]
 return {'versions':{'tokenizers':tokenizers.__version__,'regex':regex.__version__,'unicode_python':unicodedata.unidata_version},'training_corpus':corpus,'requested_vocab':290,'actual_vocab':tok.get_vocab_size(),'artifact_sha256':digest((out/'tokenizer.json').read_bytes()),'nfc_artifact_sha256':digest((out/'tokenizer-nfc.json').read_bytes()),'samples':records,'normalization':{'original':raw,'decoded':normalized,'raw_roundtrip':normalized==raw,'normalized_roundtrip':normalized==unicodedata.normalize('NFC',raw)},'wrong_id_contract':{'same_vocab_size':tok.get_vocab_size()==wrong.get_vocab_size(),'ids':a_ids,'correct':tok.decode(a_ids),'wrong':wrong.decode(a_ids)},'truncated_byte_token':{'ids':fragment,'decoded':tok.decode(fragment),'full_text':'😀'},'limit':'Tokenizer is locally trained byte-BPE, not any pretrained model tokenizer; offsets are library source-character offsets, not UTF8 byte indices.'}

def representations():
 torch.manual_seed(17);emb=nn.Embedding(4,3);ids=torch.tensor([1,1,2]);emb(ids).sum().backward();grad=emb.weight.grad.tolist();before=emb.weight.detach().clone()
 # Task labels are artificial two classes; train only embedding rows with a fixed linear readout.
 emb=nn.Embedding(4,3);head=torch.tensor([[1.,0.,-1.],[-1.,0.,1.]]);x=torch.arange(4);y=torch.tensor([0,0,1,1]);opt=torch.optim.SGD(emb.parameters(),lr=.2)
 initial=nn.functional.cross_entropy(emb(x)@head.T,y).item()
 for _ in range(100):opt.zero_grad();loss=nn.functional.cross_entropy(emb(x)@head.T,y);loss.backward();opt.step()
 final=nn.functional.cross_entropy(emb(x)@head.T,y).item()
 c=Config(width=16,heads=4,layers=2,ff=32);torch.manual_seed(29);model=Decoder(c).eval();a=torch.tensor([[0,10,2,3]]);b=torch.tensor([[0,11,2,3]]);f=torch.tensor([[0,10,2,7]])
 before={n:p.detach().clone() for n,p in model.named_parameters()}
 def hidden(ids):
  states=[model.embedding(ids).detach()];z=states[0]+model.position(torch.arange(ids.shape[1]));states.append(z.detach())
  for block in model.blocks:z,_=block(z);states.append(z.detach())
  return states
 with torch.no_grad():ha,hb,hf=hidden(a),hidden(b),hidden(f)
 return {'embedding_repeated_id_grad':grad,'embedding_training':{'task':'four IDs to two arbitrary labels; fixed readout, only embedding trained','steps':100,'initial_nll':initial,'final_nll':final,'accuracy':(emb(x)@head.T).argmax(-1).eq(y).float().mean().item()},'decoder_config':vars(c),'contexts':[a.tolist()[0],b.tolist()[0]],'same_id':2,'position':2,'states':[{'stage':s,'shape':list(ha[i].shape),'context_a':ha[i][0,2].tolist(),'context_b':hb[i][0,2].tolist(),'max_abs_context_difference':(ha[i][0,2]-hb[i][0,2]).abs().max().item(),'future_change_past_max_abs':(ha[i][0,:3]-hf[i][0,:3]).abs().max().item()} for i,s in enumerate(['embedding lookup','embedding + position','block1','block2'])],'parameters_unchanged':all(torch.equal(before[n],p) for n,p in model.named_parameters()),'limits':'Untrained two-layer Decoder: activation dependence, not learned semantic disambiguation.'}

def families(out):
 torch.manual_seed(37);original=[5,6,7,8,9];cs={'bert':BertConfig(vocab_size=32,hidden_size=12,num_hidden_layers=1,num_attention_heads=3,intermediate_size=24,max_position_embeddings=16,hidden_dropout_prob=0,attention_probs_dropout_prob=0),'t5':T5Config(vocab_size=32,d_model=12,d_kv=4,d_ff=24,num_layers=1,num_decoder_layers=1,num_heads=3,dropout_rate=0,decoder_start_token_id=0,pad_token_id=0,eos_token_id=1),'gpt':GPT2Config(vocab_size=32,n_embd=12,n_layer=1,n_head=3,n_inner=24,n_positions=16,resid_pdrop=0,embd_pdrop=0,attn_pdrop=0,bos_token_id=0,eos_token_id=1)}
 result={}
 for name,config in cs.items():
  folder=out/name;config.save_pretrained(folder);config=type(config).from_pretrained(folder,local_files_only=True);config._attn_implementation='eager'
  if name=='bert':
   model=BertForMaskedLM(config).eval();ids=torch.tensor([[5,6,2,2,9]]);labels=torch.tensor([[-100,-100,7,8,-100]]);kw={'input_ids':ids,'attention_mask':torch.ones_like(ids),'labels':labels};n=2;shifted=None
  elif name=='t5':
   model=T5ForConditionalGeneration(config).eval();ids=torch.tensor([[5,6,30,9,1]]);labels=torch.tensor([[30,7,8,31,1]]);kw={'input_ids':ids,'attention_mask':torch.ones_like(ids),'labels':labels};n=5;shifted=model.prepare_decoder_input_ids_from_labels(labels).tolist()
  else:
   model=GPT2LMHeadModel(config).eval();ids=torch.tensor([[0]+original+[1]]);labels=ids.clone();kw={'input_ids':ids,'attention_mask':torch.ones_like(ids),'labels':labels};n=6;shifted=None
  with torch.no_grad():o=model(**kw,output_hidden_states=True,output_attentions=True)
  logits=o.logits[:,:-1] if name=='gpt' else o.logits;target=labels[:,1:] if name=='gpt' else labels;manual=nn.functional.cross_entropy(logits.reshape(-1,32),target.reshape(-1),ignore_index=-100)
  assert abs(manual.item()-o.loss.item())<1e-6
  hidden=o.encoder_hidden_states if name=='t5' else o.hidden_states
  result[name]={'config':config.to_dict(),'config_sha256':digest((folder/'config.json').read_bytes()),'input_ids':ids.tolist()[0],'labels':labels.tolist()[0],'decoder_input_ids':shifted,'supervised_targets':n,'logits_shape':list(o.logits.shape),'hidden_shapes':[list(x.shape) for x in hidden],'loss':o.loss.item(),'manual_ce_error':abs(manual.item()-o.loss.item()),'attention_shape':list((o.encoder_attentions if name=='t5' else o.attentions)[0].shape),'parameters':sum(p.numel() for p in model.parameters()),'shared_score':score(logits.reshape(-1,32).log_softmax(-1)[target.flatten()>=0],target.flatten()[target.flatten()>=0]),'attention_first_head':(o.encoder_attentions if name=='t5' else o.attentions)[0][0,0].tolist(),'decoder_attention_first_head':o.decoder_attentions[0][0,0].tolist() if name=='t5' else None,'cross_attention_shape':list(o.cross_attentions[0].shape) if name=='t5' else None}
 return {'text':'我 喜欢 学习 语言 模型','ids':original,'special_ids':{'BOS_or_T5_decoder_start':0,'EOS':1,'MASK':2,'sentinel0':30,'sentinel1':31},'cases':result,'limits':'Local tiny official architecture configs; random weights, synthetic IDs shared only for objective audit. Not pretrained checkpoints/tokenizers or BERT80/10/10 sampling reproduction.'}

def run(out):
 out.mkdir(parents=True,exist_ok=True);torch.set_num_threads(1)
 report={'environment':{'python':platform.python_version(),'torch':torch.__version__,'transformers':transformers.__version__,'device':'cpu','threads':1},'probability':probability(),'tokenizer':tokenizer_lab(out),'representations':representations(),'families':families(out)}
 dump(out/'report.json',report);print(json.dumps({'tokenizer_vocab':report['tokenizer']['actual_vocab'],'embedding_training':report['representations']['embedding_training'],'hidden_differences':[x['max_abs_context_difference'] for x in report['representations']['states']],'framework_loss_errors':{k:v['manual_ce_error'] for k,v in report['families']['cases'].items()}},ensure_ascii=False,indent=2))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--out',type=Path,default=Path('lab-runs/text-foundations'));run(p.parse_args().out)
