"""Real bounded CPU request loop. Not HTTP, vLLM, tensor batching or paged KV storage."""
import hashlib,json,math,time
from dataclasses import asdict
import torch
from labs.transformer.decoder_lab import Config,Decoder,TOKENS
CFG=Config(width=32,heads=4,layers=1,ff=64,context=32)

def make_model():
 torch.set_num_threads(1);torch.manual_seed(73);m=Decoder(CFG).eval()
 for p in m.parameters():p.requires_grad_(False)
 return m

def workload():
 return [{'id':f'R{i}','prompt':p,'max_new':n} for i,(p,n) in enumerate([('<BOS> step1 0',4),('<BOS> step2 1 3 5',6),('<BOS> 2',8),('<BOS> step3 0 3',4),('<BOS> step1 0',6),('<BOS> step2 0 2 4 6',8)])]

def tokenize(text):
 ids=[]
 for token in text.split():
  if token not in TOKENS:raise ValueError('unknown whitespace token: '+token)
  ids.append(TOKENS.index(token))
 if not ids:raise ValueError('empty prompt')
 return ids

def kv_bytes(cache):return sum(t.numel()*t.element_size() for pair in (cache or []) for t in pair)

class Blocks:
 def __init__(self,n=16,size=4):self.free=list(range(n));self.size=size;self.owners={}
 def reserve(self,key,tokens):
  n=math.ceil(tokens/self.size)
  if n>len(self.free):return False
  self.owners[key]=self.free[:n];self.free=self.free[n:];return True
 def release(self,key):self.free=sorted(self.free+self.owners.pop(key,[]))

def serve(model,specs=None,slots=2,use_cache=True,prefix_cache=False,max_dispatches=1000):
 if slots not in (1,2,4) or max_dispatches<1:raise ValueError('invalid limits')
 specs=workload() if specs is None else list(specs)
 # Block ownership and event replay both use the request ID as the key.
 if len({spec['id'] for spec in specs}) != len(specs):
  raise ValueError('duplicate request id')
 pool=Blocks();queue=[];active=[];requests=[];events=[];prefix={};dispatches=0;peak_live_kv=0;peak_reserved=0;peak_prefix=0
 start=time.perf_counter_ns()
 def now():return time.perf_counter_ns()-start
 def emit(kind,r=None,**fields):events.append({'time_ns':now(),'event':kind,'request':None if r is None else r['id'],**fields})
 def release(r,kind):
  r['status']=kind;r['end_ns']=now();pool.release(r['id']);r['cache']=None;emit('release',r,status=kind,free_blocks=len(pool.free))
 # All arrivals form one burst; arrival timestamps include actual tokenization/submission time.
 for spec in specs:
  r={'id':spec['id'],'arrival_ns':now(),'status':'queued','outputs':[],'token_times_ns':[],'cache':None,'model_ns':0,'cancel_after':spec.get('cancel_after'),'max_new':spec['max_new']}
  requests.append(r)
  try:
   r['prompt_ids']=tokenize(spec['prompt'])
   if not isinstance(r['max_new'],int) or not 1<=r['max_new']<=16 or len(r['prompt_ids'])+r['max_new']>CFG.context:raise ValueError('length outside declared limits')
   if len(queue)>=8:raise ValueError('queue capacity8 exceeded')
   queue.append(r);emit('enqueue',r,prompt_tokens=len(r['prompt_ids']),max_new=r['max_new'])
  except ValueError as e:r['status']='rejected';r['end_ns']=now();r['reason']=str(e);emit('reject',r,reason=str(e))
 with torch.inference_mode():
  while (queue or active) and dispatches<max_dispatches:
   while queue and len(active)<slots:
    r=queue[0];needed=len(r['prompt_ids'])+r['max_new']-1
    if not pool.reserve(r['id'],needed):break
    queue.pop(0);r['admit_ns']=now();r['status']='active';active.append(r);emit('admit',r,reserved_blocks=pool.owners[r['id']].copy(),free_blocks=len(pool.free))
   if not active:raise RuntimeError('request cannot fit pool; admission deadlock')
   for r in list(active):
    if dispatches>=max_dispatches:break
    phase='prefill' if not r['outputs'] else 'decode';key=tuple(r['prompt_ids']);hit=phase=='prefill' and prefix_cache and key in prefix
    begin=now();emit('execute_start',r,phase=phase,prefix_hit=hit)
    if hit:logits,cache=prefix[key]
    elif phase=='prefill':
     logits,cache=model(torch.tensor([r['prompt_ids']]))
     if prefix_cache and len(prefix)<2:prefix[key]=(logits[:,-1:].clone(),[(k.clone(),v.clone()) for k,v in cache])
    elif use_cache:logits,cache=model(torch.tensor([[r['outputs'][-1]]]),r['cache'])
    else:logits,cache=model(torch.tensor([r['prompt_ids']+r['outputs']]))
    token=int(logits[0,-1].argmax());r['model_ns']+=now()-begin;r['cache']=cache if use_cache else None;r['outputs'].append(token);r['token_times_ns'].append(now());dispatches+=1
    current_kv=sum(kv_bytes(x['cache']) for x in active);prefix_bytes=sum(kv_bytes(v[1]) for v in prefix.values());peak_live_kv=max(peak_live_kv,current_kv);peak_prefix=max(peak_prefix,prefix_bytes);peak_reserved=max(peak_reserved,16-len(pool.free))
    emit('token',r,phase=phase,token=token,generated=len(r['outputs']),cache_tokens=0 if r['cache'] is None else r['cache'][0][0].shape[2],live_kv_bytes=current_kv,prefix_kv_bytes=prefix_bytes,reserved_blocks=16-len(pool.free))
    cache=None;logits=None  # Drop temporary references before request/prefix lifecycle cleanup.
    if r['cancel_after'] is not None and len(r['outputs'])>=r['cancel_after']:release(r,'cancelled');active.remove(r)
    elif len(r['outputs'])==r['max_new']:release(r,'completed');active.remove(r)
  for r in active+queue:release(r,'unfinished')
 prefix.clear();emit('shutdown',free_blocks=len(pool.free),prefix_entries=len(prefix));end=now()
 assert not pool.owners and len(pool.free)==16
 for r in requests:
  r.pop('cache');r['ttft_ns']=r['token_times_ns'][0]-r['arrival_ns'] if r['token_times_ns'] else None
  r['queue_ns']=r.get('admit_ns',r['end_ns'])-r['arrival_ns']
  r['e2e_ns']=r['end_ns']-r['arrival_ns']
  r['tpot_ns']=(r['token_times_ns'][-1]-r['token_times_ns'][0])/(len(r['outputs'])-1) if len(r['outputs'])>1 else None
 counts={s:sum(r['status']==s for r in requests) for s in ['completed','cancelled','rejected','unfinished']};all_tokens=sum(len(r['outputs']) for r in requests);completed_tokens=sum(len(r['outputs']) for r in requests if r['status']=='completed')
 return {'config':asdict(CFG),'slots':slots,'incremental_kv':use_cache,'exact_prompt_cache':prefix_cache,'offered':len(requests),'counts':counts,'duration_ns':end,'dispatches':dispatches,'all_emitted_tokens':all_tokens,'completed_request_tokens':completed_tokens,'completed_token_throughput_per_s':completed_tokens/(end/1e9),'all_emitted_throughput_per_s':all_tokens/(end/1e9),'requests':requests,'events':events,'peak_live_kv_logical_bytes':peak_live_kv,'peak_prefix_kv_logical_bytes':peak_prefix,'peak_reserved_blocks':peak_reserved,'final_free_blocks':len(pool.free),'block_scope':'logical admission reservation,4 token slots/block; actual KV uses ordinary tensors including noncontiguous views, no paged attention kernel','boundary':'in-process CPU submit/tokenize/queue/admission/model/argmax/token timestamp/release; model construction and output JSON excluded; CPU synchronous single thread; no HTTP/network or external arrivals'}
