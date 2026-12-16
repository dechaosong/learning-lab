"""F10: actual frozen local LLM responses and constrained score interface."""
import argparse
import itertools
import json
from pathlib import Path
import time
import torch
from transformers import AutoTokenizer
from labs.pretrained_adaptation.download import DESTINATION, MODEL, REVISION, ROOT
from labs.pretrained_adaptation.engine import load_base, verify_snapshot, weight_digest
from labs.llm_rec_foundations.run import audit_output, digest, rule_output

HERE=Path(__file__).resolve().parent
PROTOCOL={'request_indices':[0,143,359,719],'seeds':[11,22,33],'max_new_tokens':96,
    'temperature':.7,'top_k':20,'top_p':.9,'prompt_limit':700,'threads':1,
    'free_output':'strict JSON, no salvage/repair/retry; rank and explanation graded separately',
    'score_output':'one next-token forward over six verified single-token IDs; conditional scores ranked, host ensures valid IDs; no generated explanation',
    'training':'not run; optional adaptation requires independent data and a separately frozen selection protocol'}
TOPICS={'天文':'astronomy','自然':'nature','技术':'technology'}
LEVELS={'入门':'beginner','进阶':'advanced'}

def dump(path,data):path.write_text(json.dumps(data,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
def load_requests():
    path=ROOT/'labs/llm_rec_foundations/evidence/requests.jsonl'
    rows=[json.loads(s) for s in path.read_text().splitlines()]
    selected=[rows[i] for i in PROTOCOL['request_indices']]
    for r in selected:
        if digest(r['input']) != r['input_sha']:raise ValueError('Frozen request identity mismatch')
    return selected, path

def render(request,score=False):
    items=request['input']['candidates']
    candidates='\n'.join(f"ID={x['id']}; topic={TOPICS[x['topic']]}; level={LEVELS[x['level']]}; minutes={x['minutes']}" for x in items)
    demand='Prefer astronomy or nature, beginner level, at most 60 minutes.'
    if score:return [{'role':'system','content':'Choose the most suitable item from the provided candidates. Return only its ID.'},
                     {'role':'user','content':demand+'\n'+candidates+'\nBest item ID:'}]
    instruction=('Return ONLY a JSON object with exactly ranking and claims. ranking is an array of ALL six candidate IDs, each exactly once, best first. '
                 'claims is an array of objects with item_id, field, value, preference_id. '
                 'For explanations use field minutes, its exact integer from the input, and preference_id p-time. '
                 'Do not invent candidate IDs or values. No markdown or prose outside JSON.')
    return [{'role':'system','content':instruction},{'role':'user','content':demand+'\n'+candidates}]

def main():
    p=argparse.ArgumentParser();p.add_argument('--out',type=Path,required=True);a=p.parse_args()
    if a.out.exists():raise ValueError('Use a new output directory')
    a.out.mkdir(parents=True);torch.set_num_threads(PROTOCOL['threads'])
    requests,source=load_requests();snapshot=verify_snapshot()
    tokenizer=AutoTokenizer.from_pretrained(DESTINATION,local_files_only=True,trust_remote_code=False);model=load_base().eval()
    for parameter in model.parameters():parameter.requires_grad_(False)
    before=weight_digest(model);dump(a.out/'protocol.json',{'protocol':PROTOCOL,'requests':requests})
    free=[];scored=[];baseline=[]
    for request in requests:
        items=request['input']['candidates'];order=[x['id'] for x in items]
        raw=json.dumps(rule_output(order,items),ensure_ascii=False)
        baseline.append({'request_id':request['request_id'],'raw_output':raw,'audit':audit_output(raw,items),'real_model':False})
        messages=render(request);ids=tokenizer.apply_chat_template(messages,tokenize=True,add_generation_prompt=True,return_tensors='pt')
        if ids.shape[1]>PROTOCOL['prompt_limit']:raise ValueError('Prompt budget exceeded')
        for seed in PROTOCOL['seeds']:
            torch.manual_seed(seed);start=time.perf_counter()
            with torch.inference_mode():generated=model.generate(input_ids=ids,attention_mask=torch.ones_like(ids),
                max_new_tokens=PROTOCOL['max_new_tokens'],do_sample=True,temperature=PROTOCOL['temperature'],top_k=PROTOCOL['top_k'],
                top_p=PROTOCOL['top_p'],use_cache=True,pad_token_id=tokenizer.eos_token_id)
            duration=time.perf_counter()-start;new=generated[0,ids.shape[1]:].tolist();text=tokenizer.decode(new,skip_special_tokens=True).strip()
            free.append({'request_id':request['request_id'],'input_sha':request['input_sha'],'input_order':order,'seed':seed,'messages':messages,
                'prompt_ids':ids[0].tolist(),'output_ids':new,'raw_output':text,'seconds':duration,
                'stop':'eos' if new and new[-1]==tokenizer.eos_token_id else 'length','audit':audit_output(text,items)})
        # Different, explicit host-constrained interface. This is NOT JSON generation.
        score_messages=render(request,True);score_ids=tokenizer.apply_chat_template(score_messages,tokenize=True,add_generation_prompt=True,return_tensors='pt')
        letters=sorted(order);encodings=[tokenizer.encode(x,add_special_tokens=False) for x in letters]
        if any(len(x)!=1 for x in encodings) or len({x[0] for x in encodings})!=len(letters):raise ValueError('Single-token ID assumption failed')
        for label, encoding in zip(letters, encodings):
            whole=tokenizer.apply_chat_template(score_messages+[{'role':'assistant','content':label}],tokenize=True,add_generation_prompt=False)
            prefix=score_ids[0].tolist()
            if whole[:len(prefix)]!=prefix or whole[len(prefix)]!=encoding[0]:raise ValueError('ID is not prefix-aligned at the actual response position')
        start=time.perf_counter()
        with torch.inference_mode():logits=model(input_ids=score_ids,attention_mask=torch.ones_like(score_ids),use_cache=False).logits[0,-1].double()
        duration=time.perf_counter()-start;all_logps=logits.log_softmax(-1);selected=all_logps[torch.tensor([x[0] for x in encodings])]
        conditional=selected.softmax(0);rank=sorted(range(len(letters)),key=lambda i:(-float(selected[i]),letters[i]))
        output={'ranking':[letters[i] for i in rank],'claims':[]}
        scored.append({'request_id':request['request_id'],'input_sha':request['input_sha'],'input_order':order,'messages':score_messages,
            'prompt_ids':score_ids[0].tolist(),'allowed_ids':letters,'token_ids':[x[0] for x in encodings],
            'logps':selected.tolist(),'conditional_probs':conditional.tolist(),'allowed_mass':float(selected.exp().sum()),
            'ranking':output['ranking'],'seconds':duration,'audit':audit_output(json.dumps(output),items),
            'explanation':'not generated; empty claims is no evidence, never treated as perfect factuality'})
    assert before==weight_digest(model)
    def summarize(rows):
        return {'runs':len(rows),'valid':sum(r['audit']['valid'] for r in rows),
            'ndcg_at_2_all_runs':sum(r['audit']['ranking_score'] for r in rows)/len(rows),
            'explanations_cover_top2':sum(r['audit'].get('top_k_covered',0)==2 for r in rows),
            'seconds':sum(r.get('seconds',0) for r in rows),
            'input_tokens':sum(len(r.get('prompt_ids',[])) for r in rows),'generated_tokens':sum(len(r.get('output_ids',[])) for r in rows)}
    report={'protocol':PROTOCOL,'model':MODEL,'revision':REVISION,'weight_sha256':snapshot['files']['model.safetensors']['sha256'],
        'source_requests_sha256':__import__('hashlib').sha256(source.read_bytes()).hexdigest(),'parameters_unchanged':True,
        'prompt_version':'manual-English-render-v1, same canonical candidate facts; differs from F04 Chinese prompt',
        'fixed_rule':baseline,'free':free,'scored':scored,'summary':{'fixed_rule':summarize(baseline),'free_json':summarize(free),'constrained_score':summarize(scored)},
        'source_sha256':{str(path.relative_to(ROOT)):__import__('hashlib').sha256(path.read_bytes()).hexdigest() for path in [Path(__file__),ROOT/'labs/llm_rec_foundations/run.py']},
        'scope':'One public synthetic preference task, 6 candidates, 4 of 720 fixed permutations. Free interface 3 sampling seeds/order; scoring deterministic one pass/order, different output contract and cost. No candidate retrieval evaluated; no claim of user preference generalization, JSON capability from host-constrained ranking, or adaptation benefit.'}
    dump(a.out/'report.json',report);print(json.dumps(report['summary'],indent=2))

if __name__=='__main__':main()
