"""F05–08固定CPU实验。先运行text_vectors.py；这里不加载大模型。"""
import argparse
import copy
import hashlib
import json
import math
from pathlib import Path
import time
import numpy as np
import torch
from core import TinyGenerator,batch_logps,path_logp,full_paths,beam_search,residual_quantize,stable_mapping,version_guard,preference_loss,digest,state_digest
ROOT=Path(__file__).resolve().parent


def count_paths(fixture,alpha=.5):
    mapping={i['id']:i['code'] for i in fixture['items']};category={i['id']:i['category'] for i in fixture['items']};counts={}
    for row in fixture['train']:
        if row['time']>40 or row['visible']>40:raise ValueError('future training row')
        context=category[row['history'][-1]];tokens=mapping[row['target']]+['EOS']
        for t,token in enumerate(tokens):
            key=(context,tuple(tokens[:t]));counts.setdefault(key,[0,0,0])[['0','1','EOS'].index(token)]+=1
    output={}
    for context in ['S','N']:
        output[context]=[]
        for id,code in mapping.items():
            steps=[]
            for t,token in enumerate(code+['EOS']):
                c=counts.get((context,tuple(code[:t])),[0,0,0]);p=(c[['0','1','EOS'].index(token)]+alpha)/(sum(c)+3*alpha);steps.append(p)
            output[context].append({'item':id,'token_probs':steps,'probability':math.prod(steps),'log_probability':sum(math.log(x) for x in steps)})
    return output


def evaluate(model,rows,mapping):
    records=[]
    with torch.no_grad():
        for row in rows:
            paths=full_paths(model,row['history'],mapping);order=[x['item'] for x in paths]
            raw=beam_search(model,row['history'],mapping,constrained=False)
            records.append({'id':row['id'],'target':row['target'],'all_candidate_paths':paths,'ranking':order,'recall_at_2':int(row['target']in order[:2]),'ndcg_at_2':1/math.log2(order.index(row['target'])+2) if row['target']in order[:2] else 0.,'unconstrained_greedy':raw,'greedy_valid':raw['results'][0]['item'] is not None,'greedy_correct':raw['results'][0]['item']==row['target']})
        lp,mask,_,_=batch_logps(model,rows,mapping)
    return {'rows':records,'n':len(records),'valid_token_count':int(mask.sum()),'token_mean_nll':float(-lp.sum()/mask.sum()),'mean_ndcg_at_2':float(np.mean([r['ndcg_at_2'] for r in records])),'valid_greedy_fraction':float(np.mean([r['greedy_valid'] for r in records])),'greedy_recall_at_1':float(np.mean([r['greedy_correct'] for r in records]))}


def history_probes(model,fixture,mapping):
    # Public, post-selection diagnostics. Keep the original four requests separate.
    probes=[{'id':f'n{i}','time':50+i,'visible':50+i,'history':list(s[:2]),'target':s[2]}
            for i,s in enumerate(('ABE','BAA','EDB','BCC','CED'),1)]
    seen={tuple(r['history']) for r in fixture['train']}
    results={}
    for key,known in [('known_history_new_pair',True),('new_history',False)]:
        group=[r for r in probes if (tuple(r['history']) in seen)==known]
        metrics=evaluate(model,group,mapping)
        hits=sum(r['recall_at_2'] for r in metrics['rows'])
        results[key]={'requests':group,'n':len(group),'hits':hits,'macro_recall_at_2':hits/len(group),
                      'macro_ndcg_at_2':metrics['mean_ndcg_at_2'],'orders':[r['ranking'] for r in metrics['rows']]}
    return results


def train_model(fixture,mapping,vocab,seed,protocol):
    torch.manual_seed(seed);m=TinyGenerator(vocab);optimizer=torch.optim.SGD(m.parameters(),lr=protocol['learning_rate']);losses=[];initial=state_digest(m)
    initial_eval=evaluate(m,fixture['test'],mapping)
    for _ in range(protocol['steps']):
        optimizer.zero_grad(set_to_none=True);lp,mask,_,_=batch_logps(m,fixture['train'],mapping);loss=-lp.sum()/mask.sum()
        if not torch.isfinite(loss):raise ValueError('nonfinite_loss')
        losses.append(float(loss.detach()));loss.backward();optimizer.step()
    return m,{'seed':seed,'initial_sha':initial,'final_sha':state_digest(m),'parameters':sum(p.numel() for p in m.parameters()),'updates':len(losses),'train_response_tokens_per_update':int(mask.sum()),'losses':losses,'test_before_fixed_training':initial_eval,'test_after_fixed_training':evaluate(m,fixture['test'],mapping),'history_probes':history_probes(m,fixture,mapping),'status':'complete'}


def search_audit(model,history,mapping):
    with torch.no_grad():
        modes={mode:{'complete_paths':full_paths(model,history,mapping,mode),'beams':[beam_search(model,history,mapping,width=w,mode=mode) for w in [1,2,5]]} for mode in ['raw','renormalized']}
    for mode in modes:modes[mode]['legal_leaf_probability_sum']=sum(r['probability'] for r in modes[mode]['complete_paths'])
    return modes


def enumerate_unconstrained(model,history,mapping,limit=4):
    leaves=[]
    def walk(prefix,prob):
        if len(prefix)==limit:leaves.append({'tokens':prefix,'probability':prob,'ended':False,'valid':False});return
        lp=model.log_probs(history,prefix).detach()
        for j,token in enumerate(model.vocabulary):
            p=prob*math.exp(float(lp[j]));tokens=prefix+[token]
            if token=='EOS':leaves.append({'tokens':tokens,'probability':p,'ended':True,'valid':any(code+['EOS']==tokens for code in mapping.values())})
            else:walk(tokens,p)
    with torch.no_grad():walk([],1.)
    return {'leaves':leaves,'mass_total':sum(r['probability'] for r in leaves),'valid_mass':sum(r['probability'] for r in leaves if r['valid']),'invalid_ended_mass':sum(r['probability'] for r in leaves if r['ended'] and not r['valid']),'unfinished_mass':sum(r['probability'] for r in leaves if not r['ended'])}


def rq_audit(real):
    rows=real['vectors'];x=np.array([r['vector'] for r in rows],dtype=np.float64);ids=[r['id'] for r in rows];rq=residual_quantize(x)
    # 码本仅拟合前8；后4冻结编码，拆分heldout/new指标。
    error=np.sum((x-np.array(rq['reconstruction']))**2,axis=1)
    rq['per_item']=[{'id':r['id'],'split':r['split'],'code':rq['codes'][i],'squared_reconstruction_error':float(error[i])} for i,r in enumerate(rows)]
    mapping,registry=stable_mapping(ids[:8],rq['codes'][:8]);expanded,newregistry=stable_mapping(ids,rq['codes'],registry)
    rq['mapping']=mapping;rq['expanded_mapping']=expanded;rq['stable_existing_suffixes']=all(expanded[id]==mapping[id] for id in mapping)
    groups={}
    for id,code in zip(ids[:8],rq['codes'][:8]):groups.setdefault(tuple(code),[]).append(id)
    rq['collision_groups']=[{'code':list(code),'ids':group} for code,group in groups.items() if len(group)>1];rq['unique_raw_codes']=len(groups)
    rq['encoder_identity']={'model':real['manifest']['model'],'revision':real['manifest']['revision'],'weights_sha':real['frozen_after'],'text_sha':digest([r['text_sha'] for r in rows]),'pooling':rows[0]['pooling']}
    # 可复算的词袋对照：只拟合训练文本词表和IDF，保持量化预算相同。
    docs=[r['text'].lower().split() for r in rows];vocab=sorted(set(sum(docs[:8],[])));idf=np.array([1+math.log(9/(1+sum(w in d for d in docs[:8]))) for w in vocab]);bow=np.array([[d.count(w) for w in vocab] for d in docs])*idf
    rq['tfidf_comparison']=residual_quantize(bow);rq['tfidf_comparison']['vocabulary']=vocab;rq['tfidf_comparison']['dimension']=len(vocab)
    return rq


def versions(model,rq):
    mapping={k:v for k,v in rq['mapping'].items() if k in 'ABCDE'};base={'model_sha':state_digest(model),'vocab_sha':digest(model.vocabulary),'codebook_sha':digest(rq['books']),'mapping_sha':digest(mapping),'catalog_sha':digest(sorted(mapping))}
    # 新物品N1/N2使用冻结码本，追加稳定suffix。重建trie不改变模型。
    newer={**mapping,**{k:v for k,v in rq['expanded_mapping'].items() if k.startswith('N')}}
    newversion={**base,'mapping_sha':digest(newer),'catalog_sha':digest(sorted(newer))}
    swapped=copy.deepcopy(rq['books']);swapped[0].reverse();swapped_codes=[[1-code[0],code[1]] for code in rq['codes'][:8]];swapped_map,_=stable_mapping(list(rq['mapping']),swapped_codes)
    mismatch={**base,'codebook_sha':digest(swapped),'mapping_sha':digest({k:v for k,v in swapped_map.items() if k in 'ABCDE'})}
    refusals=[]
    for name,version in [('new_catalog_old_trie',newversion),('swapped_codebook_with_old_model',mismatch)]:
        try:version_guard(base,version)
        except ValueError as exc:refusals.append({'case':name,'reason':str(exc)})
    compatible=all(newer[id]==mapping[id] for id in mapping) and all(t in model.vocabulary for code in newer.values() for t in code)
    if not compatible:raise ValueError('new mapping cannot reuse vocabulary or old identities')
    actual={'model_sha':state_digest(model),'vocab_sha':digest(model.vocabulary),'codebook_sha':digest(rq['books']),'mapping_sha':digest(newer),'catalog_sha':digest(sorted(newer))}
    version_guard(newversion,actual) # 使用从当前参数与映射重新计算的身份，不复用旧trie元数据。
    with torch.no_grad():scores=full_paths(model,['A','B'],newer)
    return {'base':base,'rejections':refusals,'swapped_old_A':mapping['A'],'swapped_new_A':swapped_map['A'],'compatible_append':{'manifest':newversion,'existing_codes_unchanged':compatible,'candidate_paths':scores,'new_model_updates':0,'warning':'positive probability and legal ID do not show learned new-item preference'}}


def adapt(model,fixture,mapping,protocol,seed):
    pairs=[{'id':'p1','history':['A','B'],'chosen':'C','rejected':'A','event':25,'known':26},
           {'id':'p2','history':['C','A'],'chosen':'C','rejected':'B','event':26,'known':27},
           {'id':'p3','history':['D','E'],'chosen':'E','rejected':'D','event':27,'known':28},
           {'id':'p4','history':['A','D'],'chosen':'D','rejected':'A','event':28,'known':29}]
    reference=copy.deepcopy(model).requires_grad_(False);reference.eval();refsha=state_digest(reference);results=[]
    for objective in ['sft','bpr','dpo']:
        policy=copy.deepcopy(model);optim=torch.optim.SGD(policy.parameters(),lr=protocol['adapt_lr']);trace=[]
        before=evaluate(policy,fixture['test'],mapping)
        for _ in range(protocol['adapt_steps']):
            optim.zero_grad(set_to_none=True);loss=preference_loss(policy,reference,pairs,mapping,objective,protocol['beta']);loss.backward();trace.append(float(loss.detach()));optim.step()
        with torch.no_grad():
            comparisons=[]
            for pair in pairs:
                c=path_logp(policy,pair['history'],mapping[pair['chosen']]+['EOS']);r=path_logp(policy,pair['history'],mapping[pair['rejected']]+['EOS']);rc=path_logp(reference,pair['history'],mapping[pair['chosen']]+['EOS']);rr=path_logp(reference,pair['history'],mapping[pair['rejected']]+['EOS'])
                comparisons.append({'pair':pair,'policy_chosen':c,'policy_rejected':r,'reference_chosen':rc,'reference_rejected':rr,'dpo_logit':protocol['beta']*((c['logp']-r['logp'])-(rc['logp']-rr['logp']))})
        results.append({'objective':objective,'seed':seed,'initial_sha':state_digest(model),'reference_sha':refsha,'reference_unchanged':state_digest(reference)==refsha,'losses':trace,'before':before,'after':evaluate(policy,fixture['test'],mapping),
                        'probes_before':history_probes(reference,fixture,mapping),
                        'probes_after':history_probes(policy,fixture,mapping),'pairs':comparisons})
    return results


def validate_protocol(p):
    fixed={'dtype':'float64','threads':1,'device':'cpu','selection':'fixed_before_test_no_tuning','loss_reduction':'SFT_mean_over_valid_response_tokens;BPR_DPO_mean_over_pairs_with_sum_response_logp','search_max_tokens':4,'beam_widths':[1,2,5],'rq_levels':2,'rq_codewords':2,'rq_steps':12}
    if any(p.get(k)!=v for k,v in fixed.items()):raise ValueError('unsupported fixed protocol; update algorithm and evidence together')
    for key in ['steps','adapt_steps']:
        if type(p[key])is not int or p[key]<=0:raise ValueError('positive integer update budget required')
    for key in ['learning_rate','adapt_lr','beta']:
        if not isinstance(p[key],(int,float)) or not math.isfinite(p[key]) or p[key]<=0:raise ValueError('positive finite hyperparameter required')
    if not p['seeds'] or len(set(p['seeds']))!=len(p['seeds']) or any(type(seed)is not int or seed<0 for seed in p['seeds']):raise ValueError('unique nonnegative seeds required')


def main():
    p=argparse.ArgumentParser();p.add_argument('--out',type=Path,default=Path('lab-runs/generative_recommendation'));p.add_argument('--vectors',type=Path,default=Path('lab-runs/generative_recommendation/text-vectors.json'));a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    protocol=json.loads((ROOT/'protocol.json').read_text());validate_protocol(protocol);fixture=json.loads((ROOT/'fixtures.json').read_text());real=json.loads(a.vectors.read_text());torch.set_num_threads(1);torch.set_default_dtype(torch.float64);start=time.perf_counter()
    if real['frozen_before']!=real['frozen_after']:raise ValueError('invalid frozen vector source')
    rq=rq_audit(real);manual={i['id']:i['code'] for i in fixture['items']};atomic={id:[id] for id in manual};semantic={id:rq['mapping'][id] for id in manual}
    specs={'atomic':(atomic,list('ABCDE')+['EOS']),'manual':(manual,['0','1','EOS']),'rq':(semantic,['0','1']+['s'+str(i) for i in range(12)]+['EOS'])}
    report={'protocol':protocol,'count_reproduction':count_paths(fixture),'rq':rq,'trials':[],'adaptation':[]};models={}
    for name,(mapping,vocab) in specs.items():
        for seed in protocol['seeds']:
            try:
                model,row=train_model(fixture,mapping,vocab,seed,protocol);models[(name,seed)]=model;row['encoding']=name;row['mapping']=mapping;row['vocabulary']=vocab
            except (ValueError,RuntimeError) as exc:row={'encoding':name,'seed':seed,'status':'failed','reason':str(exc)}
            report['trials'].append(row)
    m=models[('manual',protocol['seeds'][0])];report['search']=search_audit(m,['A','B'],manual);report['unconstrained_mass']=enumerate_unconstrained(m,['A','B'],manual)
    report['versions']=versions(models[('rq',protocol['seeds'][0])],rq)
    for seed in protocol['seeds']:report['adaptation']+=adapt(models[('manual',seed)],fixture,manual,protocol,seed)
    lp,mask,ys,inputs=batch_logps(m,fixture['train'],manual)
    report['training_tensor_example']={'first_row':fixture['train'][0],'inputs':inputs[0].tolist(),'labels':ys[0].tolist(),'response_mask':mask[0].tolist(),'vocabulary':m.vocabulary,'bos_input_id':m.bos}
    report['real_vector_file_sha']=hashlib.sha256(a.vectors.read_bytes()).hexdigest();report['elapsed_seconds']=time.perf_counter()-start;report['sources']={name:hashlib.sha256((ROOT/name).read_bytes()).hexdigest() for name in ['run.py','core.py','protocol.json','fixtures.json','texts.json']}
    (a.out/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2,allow_nan=False))
    # Keep the five diagnostic requests separate from the original h1-h4.
    probes = {key: report[key] for key in ('sources', 'real_vector_file_sha', 'protocol')}
    probes['trials'] = [
        {key: row[key] for key in ('encoding', 'seed', 'status', 'reason', 'final_sha', 'history_probes') if key in row}
        for row in report['trials']
    ]
    probes['adaptation'] = [
        {key: row[key] for key in ('objective', 'seed', 'initial_sha', 'reference_unchanged', 'probes_before', 'probes_after')}
        for row in report['adaptation']
    ]
    (a.out/'history-probes.json').write_text(json.dumps(probes,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
    summary={'trials':len(report['trials']),'failed':[r for r in report['trials'] if r['status']!='complete'],'adaptation_trials':len(report['adaptation']),'rq_stages':rq['stages'],'raw_code_collisions':rq['collision_groups'],'search_mass':{k:v['legal_leaf_probability_sum'] for k,v in report['search'].items()},'unconstrained_mass':{k:v for k,v in report['unconstrained_mass'].items() if k!='leaves'},'elapsed_seconds':report['elapsed_seconds']}
    (a.out/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2,allow_nan=False));print(json.dumps(summary,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
