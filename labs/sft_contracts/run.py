"""Real tokenizer serialization and a tiny official causal LM loss contract."""
import argparse
import hashlib
import json
import os
from pathlib import Path
os.environ['HF_HUB_OFFLINE'] = '1'
os.environ['TRANSFORMERS_OFFLINE'] = '1'
import torch
from torch.nn import functional as F
from transformers import AutoTokenizer, GPT2Config, GPT2LMHeadModel, __version__ as transformers_version
from labs.pretrained_adaptation.download import DESTINATION, MODEL, REVISION, sha256

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]


def load_tokenizer():
    manifest = json.loads((ROOT/'labs/pretrained_adaptation/evidence/model-manifest.json').read_text())
    names = ['tokenizer.json', 'tokenizer_config.json', 'special_tokens_map.json']
    for name in names:
        if sha256(DESTINATION/name) != manifest['files'][name]['sha256']:
            raise ValueError('Tokenizer snapshot mismatch: '+name)
    return AutoTokenizer.from_pretrained(str(DESTINATION), local_files_only=True), {
        'model': MODEL, 'revision': REVISION, 'files': {n: manifest['files'][n] for n in names}}


def validate_messages(messages):
    if not messages or messages[-1]['role'] != 'assistant':
        raise ValueError('Training example requires a final assistant answer')
    expected = 'user'
    for i, m in enumerate(messages):
        if set(m) != {'role', 'content'}:
            raise ValueError('Unsupported fields: this pinned template does not serialize tool_calls or tool_call_id')
        if not isinstance(m['content'], str) or not m['content'].strip():
            raise ValueError('Empty/non-text content is rejected even if EOT would create targets')
        if m['role'] == 'system' and i == 0:
            continue
        if m['role'] != expected:
            raise ValueError('Unsupported role/order for this text-only training contract')
        expected = 'assistant' if expected == 'user' else 'user'


def supervise(tokenizer, messages, history=True):
    validate_messages(messages)
    ids = tokenizer.apply_chat_template(messages, tokenize=True, add_generation_prompt=False)
    labels = [-100]*len(ids)
    spans = []
    for i, m in enumerate(messages):
        if m['role'] != 'assistant' or (not history and i != len(messages)-1):
            continue
        prefix = tokenizer.apply_chat_template(messages[:i], tokenize=True, add_generation_prompt=True)
        through = tokenizer.apply_chat_template(messages[:i+1], tokenize=True, add_generation_prompt=False)
        if ids[:len(prefix)] != prefix or ids[:len(through)] != through:
            raise ValueError('Template prefix tokenization is not compositional for this example')
        start, end = len(prefix), len(through)
        labels[start:end] = ids[start:end]
        spans.append({'message': i, 'start': start, 'end': end, 'targets': end-start,
                      'target_text': tokenizer.decode(ids[start:end], skip_special_tokens=False)})
    if not spans or not any(v != -100 for v in labels[1:]):
        raise ValueError('No effective targets after shift')
    return {'messages': messages, 'input_ids': ids, 'labels': labels, 'spans': spans,
            'rendered': tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=False),
            'tokens': tokenizer.convert_ids_to_tokens(ids), 'target_count': sum(v != -100 for v in labels[1:])}


def collate(rows, pad_id):
    width = max(len(r['input_ids']) for r in rows)
    return {'input_ids': torch.tensor([r['input_ids']+[pad_id]*(width-len(r['input_ids'])) for r in rows]),
            'labels': torch.tensor([r['labels']+[-100]*(width-len(r['labels'])) for r in rows]),
            'attention_mask': torch.tensor([[1]*len(r['input_ids'])+[0]*(width-len(r['input_ids'])) for r in rows])}


def audit():
    tok, identity = load_tokenizer()
    examples = [
        [{'role':'user','content':'Name one color.'},{'role':'assistant','content':'red'}],
        [{'role':'system','content':'Use short answers.'},{'role':'user','content':'Name two colors.'},
         {'role':'assistant','content':'red and blue'},{'role':'user','content':'Which one is first?'},
         {'role':'assistant','content':'red is first'}]]
    rows = [supervise(tok, x) for x in examples]
    last_only = supervise(tok, examples[1], history=False)
    tool_messages = [{'role':'user','content':'Call price for item A.'},
                     {'role':'assistant','content':'Checking.', 'tool_calls':[{'id':'c1','type':'function','function':{'name':'lookup_price_xyz','arguments':{'item':'A'}}}]},
                     {'role':'tool','content':'12','tool_call_id':'c1'},
                     {'role':'assistant','content':'12'}]
    raw_tool = tok.apply_chat_template(tool_messages, tokenize=False)
    failures = []
    for name, messages in [('tool_fields', tool_messages), ('empty_answer', [{'role':'user','content':'Hi'},{'role':'assistant','content':''}])]:
        try:
            supervise(tok, messages)
        except ValueError as exc:
            failures.append({'case': name, 'error': str(exc)})
        else:
            raise AssertionError('Expected invalid case accepted')
    rendered = rows[0]['rendered']
    normal = tok(rendered, add_special_tokens=False)['input_ids']
    add_special = tok(rendered, add_special_tokens=True)['input_ids']
    # This tokenizer does not automatically add BOS here; do not invent that failure.
    manual_bos = [tok.bos_token_id]+normal
    batch = collate(rows, tok.pad_token_id)
    torch.manual_seed(41)
    config = GPT2Config(vocab_size=len(tok), n_positions=128, n_embd=8, n_layer=1, n_head=2,
                        resid_pdrop=0., embd_pdrop=0., attn_pdrop=0., use_cache=False,
                        bos_token_id=tok.bos_token_id, eos_token_id=tok.eos_token_id,
                        pad_token_id=tok.pad_token_id, attn_implementation='eager')
    model = GPT2LMHeadModel(config)
    embedded = model.get_input_embeddings()(batch['input_ids'])
    embedded.retain_grad()
    output = model(inputs_embeds=embedded, attention_mask=batch['attention_mask'], labels=batch['labels'])
    output.logits.retain_grad()
    logits = output.logits[:, :-1]
    target = batch['labels'][:, 1:]
    per_position = F.cross_entropy(logits.reshape(-1, config.vocab_size), target.reshape(-1),
                                   ignore_index=-100, reduction='none').view_as(target)
    valid = target != -100
    sums = per_position.sum(1)
    counts = valid.sum(1)
    token_mean = sums.sum()/counts.sum()
    sample_mean = (sums/counts).mean()
    wrong_double = F.cross_entropy(output.logits[:, :-2].reshape(-1, config.vocab_size),
                                    batch['labels'][:, 2:].reshape(-1), ignore_index=-100)
    error = float((output.loss-token_mean).abs().detach())
    if error > 2e-6:
        raise AssertionError('Official internal shift disagrees with one explicit shift')
    output.loss.backward()
    probe = 3
    assert int(batch['labels'][0, probe+1]) == -100
    prompt_grad = float(embedded.grad[0, probe].norm())
    direct_grad = float(output.logits.grad[0, probe].abs().max())
    if not prompt_grad > 0 or direct_grad != 0:
        raise AssertionError('Prompt path gradient contract failed')
    truncation = {'cut_before_first_answer': rows[0]['spans'][0]['start'], 'remaining_targets': 0,
                  'decision': 'reject example, not a zero-loss successful update'}
    # Actual fixed probability example makes the weighting difference independently checkable.
    short_long = {'lengths':[1,3], 'losses':[[1.],[3.,3.,3.]], 'token_mean':2.5, 'sample_mean':2.}
    return {'schema':'sft-contracts-v1', 'identity':identity, 'environment':{'torch':str(torch.__version__),
        'transformers':transformers_version,'device':'cpu','threads':torch.get_num_threads()},
        'rows':rows,'last_only':last_only,'tool_raw_rendered':raw_tool,
        'tool_call_id_survived':'c1' in raw_tool,'tool_name_survived':'lookup_price_xyz' in raw_tool,
        'rejections':failures,'retokenize_ids_equal':normal==rows[0]['input_ids'],
        'add_special_tokens_changes_ids':normal!=add_special,'manual_bos_ids':manual_bos,
        'template_begins_with':normal[:3],'truncation':truncation,
        'batch':{k:v.tolist() for k,v in batch.items()}, 'random_model_config':config.to_dict(),
        'random_model_loss':{'official':float(output.loss.detach()),'manual_token_mean':float(token_mean.detach()),
            'sample_mean':float(sample_mean.detach()),'double_shift':float(wrong_double.detach()),
            'official_manual_error':error,'targets_per_sample':counts.tolist(),'per_position':per_position.detach().tolist(),
            'target_token_weights':(counts/counts.sum()).tolist(),'sample_weights':[.5,.5]},
        'prompt_probe':{'input_position':probe,'next_label':-100,'direct_logit_gradient':direct_grad,
                        'embedding_activation_gradient_norm':prompt_grad}, 'weighting_hand_example':short_long,
        'scope':'Real pinned tokenizer; tiny randomly initialized official GPT2 for loss/gradient only. No SFT quality or pretrained GPT2 claim.',
        'source_sha256':{str(HERE.relative_to(ROOT)/'run.py'):sha256(HERE/'run.py')}}


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--out',type=Path,default=Path('lab-runs/sft-contracts'))
    args=parser.parse_args()
    if args.out.exists(): raise ValueError('Choose a new output directory')
    torch.set_num_threads(1)
    result=audit()
    args.out.mkdir(parents=True)
    (args.out/'report.json').write_text(json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
    print(json.dumps({'loss':result['random_model_loss'], 'probe':result['prompt_probe'],
                      'counts':[r['target_count'] for r in result['rows']],
                      'retokenize':result['retokenize_ids_equal'], 'extra_special':result['add_special_tokens_changes_ids']}))


if __name__=='__main__': main()
