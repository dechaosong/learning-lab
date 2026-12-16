"""神经序列、残差K-means与同模型trie；无网页算法改动。"""
import copy
import hashlib
import json
import math
import numpy as np
import torch
from torch import nn
from torch.nn import functional as F


def digest(value):return hashlib.sha256(json.dumps(value,sort_keys=True,ensure_ascii=False).encode()).hexdigest()


def state_digest(model):
    h=hashlib.sha256()
    for name,value in model.state_dict().items():h.update(name.encode());h.update(value.detach().numpy().tobytes())
    return h.hexdigest()


class TinyGenerator(nn.Module):
    def __init__(self, vocabulary, dim=12):
        super().__init__();self.vocabulary=list(vocabulary);self.bos=len(vocabulary)
        self.history_embedding=nn.Embedding(5,dim)
        self.history_gru=nn.GRU(dim,dim,batch_first=True)
        self.token_embedding=nn.Embedding(len(vocabulary)+1,dim)
        self.decoder=nn.GRU(dim,dim,batch_first=True)
        self.head=nn.Linear(dim,len(vocabulary))

    def forward(self,histories,inputs):
        _,h=self.history_gru(self.history_embedding(histories))
        out,_=self.decoder(self.token_embedding(inputs),h)
        return self.head(out)

    def log_probs(self,history,prefix):
        ids=torch.tensor([[ord(i)-65 for i in history]],dtype=torch.long)
        prev=torch.tensor([[self.bos]+[self.vocabulary.index(t) for t in prefix]],dtype=torch.long)
        return F.log_softmax(self(ids,prev)[0,-1],-1)


def batch_logps(model,rows,mapping):
    targets=[mapping[r['target']]+['EOS'] for r in rows];length=max(map(len,targets))
    ys=torch.full((len(rows),length),-100,dtype=torch.long);inputs=torch.full_like(ys,model.bos)
    histories=torch.tensor([[ord(i)-65 for i in r['history']] for r in rows],dtype=torch.long)
    for n,target in enumerate(targets):
        ids=[model.vocabulary.index(t) for t in target];ys[n,:len(ids)]=torch.tensor(ids)
        if len(ids)>1:inputs[n,1:len(ids)]=torch.tensor(ids[:-1])
    logits=model(histories,inputs);mask=ys.ne(-100)
    lp=F.log_softmax(logits,-1).gather(-1,ys.clamp_min(0).unsqueeze(-1)).squeeze(-1)*mask
    return lp,mask,ys,inputs


def path_logp(model,history,tokens,mode='raw',mapping=None):
    total=0.;steps=[]
    for t,token in enumerate(tokens):
        prefix=tokens[:t];lp=model.log_probs(history,prefix);raw=float(lp[model.vocabulary.index(token)].detach());normalizer=0.
        if mode=='renormalized':
            allowed=allowed_tokens(mapping,prefix)
            if token not in allowed:return {'logp':-math.inf,'steps':steps}
            normalizer=float(torch.logsumexp(lp[[model.vocabulary.index(x) for x in allowed]],0).detach())
        total+=raw-normalizer;steps.append({'prefix':prefix,'token':token,'raw_logp':raw,'allowed_mass':math.exp(normalizer),'used_logp':raw-normalizer})
    return {'logp':total,'probability':math.exp(total),'steps':steps}


def allowed_tokens(mapping,prefix):
    leaves=[code+['EOS'] for code in mapping.values()]
    return sorted({tokens[len(prefix)] for tokens in leaves if len(tokens)>len(prefix) and tokens[:len(prefix)]==prefix})


def resolve(mapping,tokens):
    if not tokens or tokens[-1]!='EOS':return None
    ids=[id for id,code in mapping.items() if code==tokens[:-1]]
    return ids[0] if len(ids)==1 else None


def beam_search(model,history,mapping,width=1,mode='raw',constrained=True,limit=4):
    if width<1:raise ValueError('beam width must be positive')
    beam=[{'tokens':[],'logp':0.,'done':False}];trace=[];expanded=0
    for _ in range(limit):
        rows=[]
        for state in beam:
            if state['done']:rows.append(state);continue
            lp=model.log_probs(history,state['tokens']).detach()
            allowed=allowed_tokens(mapping,state['tokens']) if constrained else model.vocabulary
            norm=float(torch.logsumexp(lp[[model.vocabulary.index(t) for t in allowed]],0)) if mode=='renormalized' and allowed else 0.
            for token in allowed:
                tokens=state['tokens']+[token];score=state['logp']+float(lp[model.vocabulary.index(token)])-norm
                rows.append({'tokens':tokens,'logp':score,'done':token=='EOS'});expanded+=1
        beam=sorted(rows,key=lambda r:(-r['logp'],r['tokens']))[:width];trace.append(copy.deepcopy(beam))
        if all(r['done'] for r in beam):break
    return {'results':[{**r,'item':resolve(mapping,r['tokens'])} for r in beam],'trace':trace,'expanded_edges':expanded,'mode':mode,'constrained':constrained}


def full_paths(model,history,mapping,mode='raw'):
    rows=[{'item':id,**path_logp(model,history,code+['EOS'],mode,mapping)} for id,code in mapping.items()]
    return sorted(rows,key=lambda r:(-r['logp'],r['item']))


def kmeans(x,k,steps):
    centers=[x[0].copy()]
    while len(centers)<k:
        distance=((x[:,None]-np.array(centers))**2).sum(-1).min(1);centers.append(x[int(distance.argmax())].copy())
    centers=np.array(centers);trace=[]
    for _ in range(steps):
        labels=((x[:,None]-centers)**2).sum(-1).argmin(1)
        for j in range(k):
            if (labels==j).any():centers[j]=x[labels==j].mean(0)
        trace.append(float(((x-centers[labels])**2).sum(1).mean()))
    labels=((x[:,None]-centers)**2).sum(-1).argmin(1)
    return centers,labels,trace


def residual_quantize(vectors,train_count=8,levels=2,k=2,steps=12):
    residual=vectors.copy();reconstruction=np.zeros_like(vectors);books=[];codes=[];reports=[]
    for stage in range(levels):
        centers,_,trace=kmeans(residual[:train_count],k,steps)
        assignment=((residual[:,None]-centers)**2).sum(-1).argmin(1)
        chosen=centers[assignment];reconstruction+=chosen;residual-=chosen
        books.append(centers.tolist());codes.append(assignment.tolist())
        counts=np.bincount(assignment[:train_count],minlength=k);prob=counts[counts>0]/train_count
        reports.append({'stage':stage,'training_distortion_trace':trace,'training_mean_squared_l2':float((residual[:train_count]**2).sum(1).mean()),'nontraining_mean_squared_l2':float((residual[train_count:]**2).sum(1).mean()),'used_codes':int((counts>0).sum()),'codewords':k,'counts':counts.tolist(),'perplexity':float(np.exp(-(prob*np.log(prob)).sum()))})
    return {'books':books,'codes':np.array(codes).T.tolist(),'reconstruction':reconstruction.tolist(),'residual':residual.tolist(),'stages':reports}


def stable_mapping(ids,codes,registry=None):
    registry=copy.deepcopy(registry or {});result={}
    for id,code in zip(ids,codes):
        key='/'.join(map(str,code));group=registry.setdefault(key,{})
        if id not in group:group[id]=max(group.values(),default=-1)+1
        result[id]=[str(x) for x in code]+['s'+str(group[id])]
    return result,registry


def version_guard(expected,actual):
    differences=[k for k in ['model_sha','vocab_sha','codebook_sha','mapping_sha','catalog_sha'] if expected.get(k)!=actual.get(k)]
    if differences:raise ValueError('version mismatch: '+','.join(differences))
    return True


def preference_loss(model,reference,pairs,mapping,objective,beta):
    chosen=[{'history':r['history'],'target':r['chosen']} for r in pairs]
    rejected=[{'history':r['history'],'target':r['rejected']} for r in pairs]
    lp,mask,_,_=batch_logps(model,chosen,mapping)
    if objective=='sft':return -lp.sum()/mask.sum()
    ln,_,_,_=batch_logps(model,rejected,mapping);delta=lp.sum(1)-ln.sum(1)
    if objective=='bpr':return F.softplus(-delta).mean()
    if objective!='dpo':raise ValueError('unknown objective')
    with torch.no_grad():
        rp,_,_,_=batch_logps(reference,chosen,mapping);rn,_,_,_=batch_logps(reference,rejected,mapping);refdelta=rp.sum(1)-rn.sum(1)
    return F.softplus(-beta*(delta-refdelta)).mean()
