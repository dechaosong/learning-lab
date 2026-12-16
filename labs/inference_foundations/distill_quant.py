import copy,io,time,statistics,torch
from torch import nn
from .common import CFG,Config,Decoder,dataset,batch,evaluate,digest

def mixed_loss(student_logits,teacher_logits,labels,T=2.,alpha=.5):
 n=labels.numel();logq=(student_logits/T).log_softmax(-1);logp=(teacher_logits.detach()/T).log_softmax(-1);p=logp.exp();kl=(p*(logp-logq)).sum()/n;hard=nn.functional.cross_entropy(student_logits.flatten(0,1),labels.flatten());return (1-alpha)*hard+alpha*T*T*kl,hard,kl

def distill(m):
 data=dataset();xv,yv=batch(data['validation']);before=digest(m);results=[]
 with torch.inference_mode():teacher_val,_=m(xv)
 for name,alpha,bias in [('hard',0.,False),('mixed',.5,False),('biased_soft',1.,True)]:
  torch.manual_seed(101);s=Decoder(Config(width=16,heads=4,layers=1,ff=32));o=torch.optim.AdamW(s.parameters(),lr=.004,weight_decay=0);gen=torch.Generator().manual_seed(201);trace=[]
  def metrics():
   s.eval()
   with torch.inference_mode():
    z,_=s(xv);t=teacher_val.clone()
    if bias:t[...,2]+=8
    loss,hard,kl=mixed_loss(z,t,yv,2,alpha);pred=z.argmax(-1);tgt=t.argmax(-1)
   return {'truth_nll':hard.item(),'truth_accuracy':pred.eq(yv).float().mean().item(),'teacher_agreement':pred.eq(tgt).float().mean().item(),'teacher_kl_T2':kl.item(),'predictions':pred.tolist(),'truth':yv.tolist(),'teacher_predictions':tgt.tolist()}
  initial=metrics()
  for step in range(100):
   s.train();ix=torch.randperm(18,generator=gen)[:8];x,y=batch([data['train'][i] for i in ix]);o.zero_grad()
   with torch.no_grad():t,_=m(x)
   if bias:t=t.clone();t[...,2]+=8
   z,_=s(x);loss,hard,kl=mixed_loss(z,t,y,2,alpha);loss.backward();nn.utils.clip_grad_norm_(s.parameters(),1,error_if_nonfinite=True);o.step();trace.append({'step':step+1,'hard_nll':hard.item(),'kl':kl.item(),'total':loss.item(),'target_tokens':y.numel()})
  results.append({'name':name,'alpha':alpha,'T':2,'teacher_bias_token2':8 if bias else 0,'student_parameters':sum(p.numel() for p in s.parameters()),'initial':initial,'final':metrics(),'trace':trace})
 assert digest(m)==before and all(p.grad is None for p in m.parameters())
 return {'teacher_parameters':sum(p.numel() for p in m.parameters()),'teacher_validation':evaluate(m,data['validation']),'teacher_frozen_hash_unchanged':True,'teacher_no_grad':True,'runs':results,'limits':'Same13-token vocabulary and exactly same X positions; KL sum over vocabulary divided by valid target count B*T (not B*T*V). No padding here. Teacher trained200steps, student100; one initialization; biased teacher is an explicit logit-corruption negative control. Different tokenizer requires text/sequence targets, not vocabulary-column KL.'}

def quantize(m,out):
 from torch.ao.quantization import quantize_dynamic,per_channel_dynamic_qconfig
 if 'qnnpack' not in torch.backends.quantized.supported_engines:return {'status':'unsupported','engines':torch.backends.quantized.supported_engines}
 torch.backends.quantized.engine='qnnpack';q=quantize_dynamic(copy.deepcopy(m),{nn.Linear:per_channel_dynamic_qconfig},inplace=False);data=dataset();x,y=batch(data['validation']);modules=[]
 for name,mod in q.named_modules():
  if isinstance(mod,torch.ao.nn.quantized.dynamic.Linear):
   w=mod.weight();codes=w.int_repr();sc=w.q_per_channel_scales();zp=w.q_per_channel_zero_points();manual=(codes.double()-zp[:,None])*sc[:,None];err=(manual-w.dequantize().double()).abs().max().item()
   modules.append({'name':name,'bias_logical_bytes':0 if mod.bias() is None else mod.bias().numel()*mod.bias().element_size(),'weight_shape':list(w.shape),'dtype':str(w.dtype),'qscheme':str(w.qscheme()),'axis':w.q_per_channel_axis(),'scale_dtype':str(sc.dtype),'zero_point_dtype':str(zp.dtype),'zero_points':zp.tolist(),'scales':sc.tolist(),'code_min':codes.min().item(),'code_max':codes.max().item(),'code_payload_bytes':codes.numel()*codes.element_size(),'scale_zero_logical_bytes':sc.numel()*sc.element_size()+zp.numel()*zp.element_size(),'dequantization_reference_max_abs':err})
 with torch.inference_mode():
  a,_=m(x);b,_=q(x)
  with torch.profiler.profile(activities=[torch.profiler.ProfilerActivity.CPU]) as prof:q(x)
  opnames=[e.key for e in prof.key_averages() if 'quantized' in e.key]
  # Paired bounded timing: only forward, same held-out batch; no training/HTTP/queue.
  for _ in range(3):m(x);q(x)
  repeats=[]
  for repeat in range(7):
   row={'repeat':repeat}
   for name,mod in ([('float',m),('int8',q)] if repeat%2==0 else [('int8',q),('float',m)]):
    begin=time.perf_counter_ns()
    for _ in range(10):mod(x)
    row[name+'_10_forward_ns']=time.perf_counter_ns()-begin
   repeats.append(row)
 torch.save(m.state_dict(),out/'float-state.pt');torch.save(q.state_dict(),out/'int8-state.pt')
 return {'status':'executed','engine':'qnnpack','modules':modules,'operators':opnames,'float_validation':evaluate(m,data['validation']),'quant_validation':evaluate(q,data['validation']),'logits_max_abs':(a-b).abs().max().item(),'float_predictions':a.argmax(-1).tolist(),'quant_predictions':b.argmax(-1).tolist(),'truth':y.tolist(),'repeats':repeats,'float_median_forward_ns':statistics.median(r['float_10_forward_ns']/10 for r in repeats),'int8_median_forward_ns':statistics.median(r['int8_10_forward_ns']/10 for r in repeats),'serialized_bytes':{'float':(out/'float-state.pt').stat().st_size,'int8':(out/'int8-state.pt').stat().st_size},'unquantized_parameter_scope':'ordinary named parameters only; packed Linear FP32 biases listed per module, not double counted; excludes backend packing/workspace/allocator','unquantized_parameter_logical_bytes':sum(p.numel()*p.element_size() for p in q.parameters()),'calibration':'Weight per-output-channel observer on trained weights only; no offline activation calibration set. Dynamic operator determines activation quantization at runtime per input; held-out inputs do not fit persistent weights or scales.','limits':'FP32 Embedding/Norm/attention intermediates remain; actual quantized::linear_dynamic operators, not pure integer whole-model execution. CPU synchronous,1thread,3warmups,7pairs×10forward. No processRSS/allocator peak measured; serialized files include metadata/packing. Deprecated torch.ao path fixed to2.9.1, no installation/migration performed.'}
