"""Prepare a new frozen run, then separately execute local cached CPU inference."""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import platform
import time

os.environ['HF_HUB_OFFLINE'] = '1'
os.environ['HF_HUB_DISABLE_IMPLICIT_TOKEN'] = '1'
os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
os.environ['TOKENIZERS_PARALLELISM'] = 'false'

from .protocol import PROTOCOL, SCHEMES, VALUES, fixtures, public_input, baseline, messages, sha
from .scoring import targets, candidate_ids, batch_layout, probabilities, audit, summary, paired

ROOT = Path(__file__).resolve().parents[3]
HERE = Path(__file__).parent
ALIGN_ATOL = 1e-3  # Fixed FP32 batch-versus-single absolute log-probability tolerance.
SOURCES = [f'labs/evaluation_probes/v3_encoding/{name}' for name in
           ['protocol.py', 'scoring.py', 'run.py', 'test_encoding.py']] + [
               'labs/pretrained_adaptation/engine.py', 'labs/pretrained_adaptation/download.py']


def dump(path, value):
    # Never overwrite an earlier phase, partial failure, or experiment artifact.
    with path.open('x') as handle:
        handle.write(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + '\n')


def frozen():
    data = fixtures()
    return {'protocol': PROTOCOL, 'dataset': data, 'protocol_sha256': sha(PROTOCOL), 'dataset_sha256': sha(data),
            'source_sha256': {name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest() for name in SOURCES},
            'batch_single_alignment': {'validation_field': 'validation-direct-0:first requested object',
                                       'scheme': 'direct', 'single_forwards': 5, 'absolute_logprob_tolerance': ALIGN_ATOL}}


def prepare(out):
    out.mkdir(parents=True, exist_ok=False)
    lock = frozen()
    dump(out / 'locked-input.json', lock)
    print(json.dumps({'prepared': str(out), 'protocol_sha256': lock['protocol_sha256'],
                      'dataset_sha256': lock['dataset_sha256'], 'model_forwards': 0}), flush=True)


def run(out):
    lock = json.loads((out / 'locked-input.json').read_text())
    if lock != frozen():
        raise ValueError('source/protocol/data changed after preparation; preserve this run and prepare a new directory')
    dump(out / 'execution-started.json', {'locked_sha256': sha(lock), 'event': 'all_rules_frozen_before_any_model_forward'})
    try:
        execute(out, lock)
    except Exception as error:
        dump(out / 'failure.json', {'type': type(error).__name__, 'message': str(error),
                                   'policy': 'partial records preserved; do not rerun this output directory'})
        raise


def execute(out, lock):
    import torch
    import transformers
    from transformers import AutoTokenizer
    from labs.pretrained_adaptation.engine import verify_snapshot, load_base, weight_digest
    from labs.pretrained_adaptation.download import DESTINATION
    torch.set_num_threads(PROTOCOL['threads'])
    manifest = verify_snapshot()
    tok = AutoTokenizer.from_pretrained(DESTINATION, local_files_only=True, trust_remote_code=False)
    encoded = {scheme: [candidate_ids(tok, text) for text in outputs] for scheme, outputs in SCHEMES.items()}
    dump(out / 'tokenization.json', {'outputs': SCHEMES, 'candidate_token_ids_including_eos': encoded,
                                   'candidate_token_pieces': {s: [tok.convert_ids_to_tokens(ids) for ids in candidates] for s, candidates in encoded.items()},
                                   'eos_token_id': tok.eos_token_id, 'eos_token': tok.eos_token,
                                   'chat_template': tok.chat_template, 'standalone_candidate_encoding': True})
    model = load_base().eval()
    for parameter in model.parameters():
        parameter.requires_grad_(False)
    before = weight_digest(model)
    access = [{'event': 'protocol_frozen', 'locked_sha256': sha(lock)}]
    rows_by_split = {split: [r for r in lock['dataset'] if r['split'] == split] for split in PROTOCOL['splits']}
    results = {split: {} for split in PROTOCOL['splits']}
    alignment = []
    pad = tok.pad_token_id if tok.pad_token_id is not None else tok.eos_token_id

    def forward(prompt, sequences):
        layout = batch_layout(prompt, sequences, pad, model.config.max_position_embeddings)
        tensor = torch.tensor(layout['input_ids'])
        mask = torch.tensor(layout['attention_mask'])
        started = time.perf_counter()
        with torch.inference_mode():
            logits = model(input_ids=tensor, attention_mask=mask, use_cache=False).logits
            records = []
            for batch_index, ids in enumerate(sequences):
                per_token = []
                for position, target in targets(len(prompt), ids):
                    distribution = logits[batch_index, position].double()
                    raw = distribution[target].item()
                    normalizer = distribution.logsumexp(-1).item()
                    per_token.append({'logit_position': position, 'target_position': position + 1,
                                      'token_id': target, 'token_piece': tok.convert_ids_to_tokens(target),
                                      'is_eos': target == tok.eos_token_id, 'raw_target_logit': raw,
                                      'logsumexp': normalizer, 'logprob': raw - normalizer})
                records.append({'token_ids': ids, 'tokens': per_token,
                                'sequence_logprob': math.fsum(t['logprob'] for t in per_token)})
        elapsed = time.perf_counter() - started
        return records, {'seconds': elapsed, 'padded_input_slots': layout['padded_input_slots'],
                         'nonpadding_input_tokens': layout['nonpadding_input_tokens'], 'batch_size': len(sequences)}

    for split in PROTOCOL['splits']:
        access.append({'event': 'begin_split', 'split': split, 'schemes': list(SCHEMES)})
        for method in PROTOCOL['baselines']:
            results[split][method] = []
            for row in rows_by_split[split]:
                answer = baseline(public_input(row), method)
                results[split][method].append({**row, 'answer': answer, 'audit': audit(row['expected'], answer)})
            dump(out / f'{split}-{method}.json', results[split][method])
        for scheme in SCHEMES:
            access.append({'event': 'begin_model_forwards', 'split': split, 'scheme': scheme})
            evaluated = []
            for row in rows_by_split[split]:
                fields = []
                for key in row['requested_keys']:
                    chat = messages(row, key, scheme)
                    prompt = tok.apply_chat_template(chat, tokenize=True, add_generation_prompt=True)
                    candidates, cost = forward(prompt, encoded[scheme])
                    for value, output, candidate in zip(VALUES, SCHEMES[scheme], candidates):
                        candidate.update({'value': value, 'output': output})
                    probs = probabilities([candidate['sequence_logprob'] for candidate in candidates])
                    best = max(range(5), key=lambda i: probs[i])
                    field = {'key': key, 'messages': chat, 'prompt_ids': prompt, 'prompt_tokens': len(prompt),
                             'candidates': candidates, 'conditional_probabilities': probs, 'value': VALUES[best],
                             'output': SCHEMES[scheme][best], 'confidence': probs[best], **cost}
                    fields.append(field)
                    # Persist this small unit before any subsequent forward, including validation check forwards.
                    dump(out / f'{row["id"]}-{scheme}-{len(fields)}.json', field)
                    if split == 'validation' and scheme == 'direct' and row['id'] == 'validation-direct-0' and len(fields) == 1:
                        for i, ids in enumerate(encoded[scheme]):
                            singles, single_cost = forward(prompt, [ids])
                            errors = [abs(a['logprob'] - b['logprob']) for a, b in zip(candidates[i]['tokens'], singles[0]['tokens'])]
                            check = {'value': VALUES[i], 'single_candidate': singles[0], 'max_abs_logprob_error': max(errors), **single_cost}
                            alignment.append(check)
                            dump(out / f'alignment-{i}.json', check)
                            if max(errors) > ALIGN_ATOL:
                                raise AssertionError('predeclared batch/single alignment tolerance failed')
                answer = {field['key']: field['value'] for field in fields}
                evaluated.append({**row, 'scheme': scheme, 'fields': fields, 'answer': answer,
                                  'confidence': min(f['confidence'] for f in fields), 'audit': audit(row['expected'], answer)})
            results[split][scheme] = evaluated
            dump(out / f'{split}-{scheme}.json', evaluated)
        if split == 'validation':
            dump(out / 'decision-before-test.json', {'event': 'all_prespecified_methods_retained_without_selection',
                 'locked_sha256': sha(lock), 'validation_sha256': sha(results['validation']),
                 'threshold': None, 'selected_winner': None, 'test_runs_per_method': 1})
            access.append({'event': 'unchanged_methods_locked_before_test', 'threshold': None, 'selected_winner': None})
        dump(out / f'access-after-{split}.json', access)
    after = weight_digest(model)
    if before != after:
        raise AssertionError('frozen weights changed')
    summaries = {split: {method: summary(rows) for method, rows in methods.items()} for split, methods in results.items()}
    report = {'schema': 'evaluation-encoding-v3', 'locked': lock,
              'identity': {'model': PROTOCOL['model'], 'revision': PROTOCOL['revision'], 'files': manifest['files'],
                           'weights_sha256': before, 'weights_unchanged': True, 'eos_token_id': tok.eos_token_id,
                           'chat_template_sha256': hashlib.sha256(tok.chat_template.encode()).hexdigest()},
              'runtime': {'python': platform.python_version(), 'torch': str(torch.__version__), 'transformers': transformers.__version__,
                          'threads': torch.get_num_threads(), 'device': 'cpu', 'dtype': 'float32'},
              'results': results, 'summary': summaries,
              'paired': {split: {a + '_vs_' + b: paired(results[split][a], results[split][b]) for a, b in PROTOCOL['comparisons']} for split in PROTOCOL['splits']},
              'alignment': {'absolute_logprob_tolerance': ALIGN_ATOL, 'records': alignment, 'extra_model_forwards': len(alignment),
                            'extra_candidate_sequences': len(alignment), 'extra_nonpadding_input_tokens': sum(r['nonpadding_input_tokens'] for r in alignment),
                            'extra_padded_input_slots': sum(r['padded_input_slots'] for r in alignment),
                            'extra_seconds_single_pass': sum(r['seconds'] for r in alignment)},
              'access_log': access,
              'limits': ['All methods always answer: no threshold or validation-selected winner.',
                         'A single prescribed permutation checks this mapping sensitivity, not all label/order causes.',
                         'Sequence likelihood includes EOS and length effects; softmax over five sums is not correctness probability.',
                         'Rule baseline is specific to the declared exact receipt grammar, not open-language extraction.',
                         'Host guarantees the requested keys and legal values; no claim of free-generation formatting ability.',
                         'Synthetic shared templates and 12 cases per split do not establish population generalization.',
                         'Single-pass timing excludes loading/tokenization/serialization; no throughput benchmark or peak-memory measurement.']}
    dump(out / 'report.json', report)
    print(json.dumps({'summary': summaries, 'paired': report['paired'], 'alignment': {k: v for k, v in report['alignment'].items() if k != 'records'}}, indent=2), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--prepare', action='store_true')
    args = parser.parse_args()
    prepare(args.out) if args.prepare else run(args.out)
