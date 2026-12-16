"""Independent exact labels and pure-Python token objective recomputation."""
import math
LABELS={'T1':'5','T2':'5','H1':'3','H2':'7','H3':'7','H4':'6'}
def correct(identity,text):return text.strip()==LABELS[identity]
def group_advantages(rewards):
    if not rewards:raise ValueError('empty_group')
    mean=sum(rewards)/len(rewards);std=math.sqrt(sum((r-mean)**2 for r in rewards)/len(rewards))
    return {'mean':mean,'std':std,'zero_variance':std<=1e-8,'advantages':[0.0 if std<=1e-8 else (r-mean)/std for r in rewards]}
def objective(rows,current_logps,epsilon=.2,beta=.02):
    terms=[];kl=[];ratios=[];active=[]
    for row,logs in zip(rows,current_logps):
        if not(len(logs)==len(row['old_logps'])==len(row['reference_logps'])==len(row['response_mask'])):raise ValueError('token_shape_mismatch')
        selected=[];k_selected=[]
        for lp,old,ref,mask in zip(logs,row['old_logps'],row['reference_logps'],row['response_mask']):
            if not mask:continue
            ratio=math.exp(lp-old);cap=min(1+epsilon,max(1-epsilon,ratio));a=row['advantage'];delta=ref-lp
            k=math.exp(delta)-delta-1;selected.append(-min(ratio*a,cap*a)+beta*k);k_selected.append(k);ratios.append(ratio)
            active.append(int(a>0 and ratio>1+epsilon or a<0 and ratio<1-epsilon))
        if not selected:raise ValueError('empty_response_mask')
        terms.append(sum(selected)/len(selected));kl.append(sum(k_selected)/len(k_selected))
    if not terms:raise ValueError('empty_group')
    return {'loss':sum(terms)/len(terms),'sampled_k3':sum(kl)/len(kl),'ratio_min':min(ratios),'ratio_max':max(ratios),'clipped_tokens':sum(active),'tokens':len(ratios)}
