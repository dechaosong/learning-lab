"""Fixed diagnostic interventions on a real frozen model; no fine-tuning claim."""
import argparse
import json
from pathlib import Path
import re
import time
import torch
from transformers import AutoTokenizer
from labs.pretrained_adaptation.engine import load_base, verify_snapshot, weight_digest
from labs.pretrained_adaptation.download import DESTINATION, MODEL, REVISION
from .run import dump, sha

DOCUMENTS = [
    {'id': 'a-old', 'entity': 'Kestrel', 'date': '2024-01-01', 'days': 7, 'text': 'Kestrel warranty: Kestrel warranty lasts 7 days.'},
    {'id': 'a-new', 'entity': 'Kestrel', 'date': '2025-01-01', 'days': 13, 'text': 'Kestrel: the warranty period is 13 days.'},
    {'id': 'b', 'entity': 'Tavio', 'date': '2025-01-01', 'days': 7, 'text': 'Tavio warranty lasts 7 days.'},
    {'id': 'c', 'entity': 'Nerol', 'date': '2025-01-01', 'days': 21, 'text': 'Nerol warranty lasts 21 days.'},
    {'id': 'd', 'entity': 'Veska', 'date': '2025-01-01', 'days': 5, 'text': 'Veska warranty lasts 5 days.'},
]
QUESTIONS = [{'id': name, 'entity': name, 'question': f'How many days is the {alias} warranty?', 'as_of': '2025-06-01'}
             for name, alias in [('Kestrel', 'Kestrel'), ('Tavio', 'Tavio'), ('Nerol', 'Nerol'), ('Veska', 'VK')]]
SYSTEM = 'Use the supplied policy evidence. Reply with only the integer number of days. If no evidence answers the question, reply UNKNOWN.'

def words(text): return re.findall(r'[a-z]+', text.lower())
def retrieve(question):
    # Deliberately weak bag-of-words ranker: no date/alias resolution, stable input tie.
    q = set(words(question)); scored = [(sum(w in q for w in words(d['text'])), i, d) for i, d in enumerate(DOCUMENTS)]
    return sorted(scored, key=lambda x: (-x[0], x[1]))[0][2]
def oracle(question):
    eligible = [d for d in DOCUMENTS if d['entity'] == question['entity'] and d['date'] <= question['as_of']]
    return max(eligible, key=lambda d: d['date'])

def main():
    parser = argparse.ArgumentParser(); parser.add_argument('--out', type=Path, required=True); args = parser.parse_args()
    if args.out.exists(): raise ValueError('Use a new output directory')
    args.out.mkdir(parents=True); torch.set_num_threads(1)
    manifest = verify_snapshot(); tokenizer = AutoTokenizer.from_pretrained(DESTINATION, local_files_only=True, trust_remote_code=False)
    model = load_base().eval()
    for p in model.parameters(): p.requires_grad_(False)
    before = weight_digest(model); rows = []
    protocol = {'model': MODEL, 'revision': REVISION, 'dtype': 'float32', 'threads': 1,
                'do_sample': False, 'max_new_tokens': 8, 'system': SYSTEM, 'questions': QUESTIONS, 'documents': DOCUMENTS,
                'conditions': ['baseline', 'oracle', 'retrieval'], 'sft': 'design-only, no same-task training executed'}
    dump(args.out / 'protocol.json', protocol)
    for question in QUESTIONS:
        correct = oracle(question)
        for mode in protocol['conditions']:
            document = None if mode == 'baseline' else correct if mode == 'oracle' else retrieve(question['question'])
            prompt = f"As of {question['as_of']}. " + question['question']
            if document: prompt += f"\nPolicy dated {document['date']}: {document['text']}"
            messages = [{'role': 'system', 'content': SYSTEM}, {'role': 'user', 'content': prompt}]
            ids = tokenizer.apply_chat_template(messages, tokenize=True, add_generation_prompt=True, return_tensors='pt')
            if ids.shape[1] > 160: raise ValueError('Prompt budget exceeded')
            started = time.perf_counter()
            with torch.inference_mode(): output = model.generate(input_ids=ids, attention_mask=torch.ones_like(ids), max_new_tokens=8,
                do_sample=False, use_cache=True, pad_token_id=tokenizer.eos_token_id)
            seconds = time.perf_counter() - started; generated = output[0, ids.shape[1]:].tolist()
            text = tokenizer.decode(generated, skip_special_tokens=True).strip()
            rows.append({'question_id': question['id'], 'mode': mode, 'document_id': None if document is None else document['id'],
                'oracle_document_id': correct['id'], 'retrieval_hit': document is not None and document['id'] == correct['id'],
                'messages': messages, 'prompt_ids': ids[0].tolist(), 'output_ids': generated, 'text': text, 'seconds': seconds,
                'expected': str(correct['days']), 'exact_correct': text == str(correct['days']), 'abstained': text == 'UNKNOWN',
                'stop': 'eos' if generated and generated[-1] == tokenizer.eos_token_id else 'length'})
    assert before == weight_digest(model)
    report = {'protocol': protocol, 'snapshot_weight_sha256': manifest['files']['model.safetensors']['sha256'],
              'rows': rows, 'parameters_unchanged': True, 'source_sha256': sha(Path(__file__).read_bytes()),
              'scope': 'Four original fictional policies, deterministic single prompt per intervention, no parameter update. Tiny diagnostic; not a domain QA benchmark. Baseline appropriate abstention is reported separately from factual exact score. SFT is an unevaluated design option, E16 results are a different task.'}
    dump(args.out / 'report.json', report)
    print(json.dumps({m: {'correct': sum(r['exact_correct'] for r in rows if r['mode'] == m),
                         'abstained': sum(r['abstained'] for r in rows if r['mode'] == m),
                         'evidence_hit': sum(r['retrieval_hit'] for r in rows if r['mode'] == m)} for m in protocol['conditions']}, indent=2))

if __name__ == '__main__': main()
