"""Small actual neural reward model: character embedding -> GRU -> MLP scalar."""
import argparse
import copy
import json
from pathlib import Path
import time
import torch
from torch import nn
from common import PROTOCOL,output,sources,tensor_hash
from data import RM_ROWS,split_check
from oracle import content_correct

def encode(prompt,response):
    values=[128]+[ord(c) for c in prompt]+[129]+[ord(c) for c in response]+[130]
    if any(ord(c)>127 for c in prompt+response) or len(values)>160:raise ValueError('unsupported_character_or_length')
    return torch.tensor([values],dtype=torch.long)

class RewardModel(nn.Module):
    def __init__(self):
        super().__init__();self.embedding=nn.Embedding(131,12);self.encoder=nn.GRU(12,16,batch_first=True)
        self.head=nn.Sequential(nn.Linear(16,8),nn.Tanh(),nn.Linear(8,1))
    def forward(self,prompt,response):
        _,h=self.encoder(self.embedding(encode(prompt,response)));return self.head(h[-1]).squeeze()

def pair_loss(model,row):return torch.nn.functional.softplus(-(model(row['prompt'],row['chosen'])-model(row['prompt'],row['rejected'])))

def evaluate(model,rows):
    records=[];model.eval()
    with torch.no_grad():
        for row in rows:
            a=float(model(row['prompt'],row['chosen']));b=float(model(row['prompt'],row['rejected']));d=a-b
            selected='chosen' if d>0 else 'rejected' if d<0 else None
            records.append({'id':row['id'],'prompt':row['prompt'],'chosen':row['chosen'],'rejected':row['rejected'],
              'chosen_score':a,'rejected_score':b,'loss':float(torch.nn.functional.softplus(torch.tensor(-d,dtype=torch.float64))),
              'predicted_preference':selected,'preference_correct':selected=='chosen',
              'selected_content_correct':bool(selected and content_correct(row['id'],row[selected]))})
    return {'pairs':len(records),'mean_loss':sum(r['loss'] for r in records)/len(records),
            'preference_correct':sum(r['preference_correct'] for r in records),'content_correct':sum(r['selected_content_correct'] for r in records),'records':records}

def main():
    p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);args=p.parse_args();out=output(args.output)
    torch.set_num_threads(PROTOCOL['threads']);cfg=PROTOCOL['rm'];split_check(RM_ROWS)
    train=[r for r in RM_ROWS if r['split']=='train' and r['label']=='chosen'];validation=[r for r in RM_ROWS if r['split']=='validation'];test=[r for r in RM_ROWS if r['split']=='test']
    torch.manual_seed(cfg['seed']);initial=RewardModel().state_dict();trials=[]
    for index,lr in enumerate(cfg['learning_rates']):
        model=RewardModel();model.load_state_dict(initial);before=copy.deepcopy(model.state_dict());opt=torch.optim.AdamW(model.parameters(),lr=lr,weight_decay=0,foreach=False)
        baseline={s:evaluate(model,rows) for s,rows in [('train',train),('validation',validation),('test',test)]};history=[];start=time.perf_counter()
        for step in range(cfg['steps']):
            opt.zero_grad(set_to_none=True);loss=torch.stack([pair_loss(model,r) for r in train]).mean();loss.backward()
            norm=float(nn.utils.clip_grad_norm_(model.parameters(),1));opt.step();history.append({'step':step+1,'loss_before':float(loss.detach()),'gradient_norm_before_clip':norm})
        result={s:evaluate(model,rows) for s,rows in [('train',train),('validation',validation),('test',test)]}
        result.update({'candidate':index,'lr':lr,'steps':cfg['steps'],'baseline':baseline,'history':history,'elapsed_shared_cpu_seconds':time.perf_counter()-start,
                       'initial_sha256':tensor_hash(before),'final_sha256':tensor_hash(model.state_dict()),
                       'representation_changed':any(not torch.equal(v,model.state_dict()[k]) for k,v in before.items() if not k.startswith('head.')),
                       'head_changed':any(not torch.equal(v,model.state_dict()[k]) for k,v in before.items() if k.startswith('head.'))})
        torch.save({'schema':'neural-rm/v1','model':model.state_dict(),'optimizer':opt.state_dict(),'steps':cfg['steps'],'protocol':PROTOCOL},out/f'candidate-{index}.pt');trials.append(result)
    selected=min(range(len(trials)),key=lambda i:trials[i]['validation']['mean_loss'])
    report={'schema':'neural-rm-run/v1','protocol':PROTOCOL['rm'],'sources_sha256':sources(['protocol.json','rm.py','data.py','oracle.py','common.py']),
            'model':'random initialized ASCII character embedding 12 -> GRU hidden16 -> Linear16x8/Tanh/Linear8x1','parameters':sum(p.numel() for p in model.parameters()),
            'split_counts':split_check(RM_ROWS),'data':RM_ROWS,'strict_train_pairs':len(train),'skipped_train_pairs':2,'selected_candidate':selected,'trials':trials,
            'scope':'Real CPU neural reward model; synthetic preference labels, no human annotation collection, no pretrained LM and no policy training.'}
    (out/'report.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'selected':selected,'results':[{'lr':r['lr'],'train':r['train']['preference_correct'],'test_content':r['test']['content_correct']} for r in trials]}))

if __name__=='__main__':main()
