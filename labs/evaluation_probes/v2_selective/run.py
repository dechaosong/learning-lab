"""Local cached model only; freeze decisions before test; no training or generation."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import time

os.environ['HF_HUB_OFFLINE'] = '1'
os.environ['HF_HUB_DISABLE_IMPLICIT_TOKEN'] = '1'
os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
os.environ['TOKENIZERS_PARALLELISM'] = 'false'

from .protocol import PROTOCOL, LABELS, VALUES, fixtures, messages, sha
from .metrics import restricted, audit, choose_threshold, selective, summary

HERE = Path(__file__).parent


def dump(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + '\n')


def main(out):
    out.mkdir(parents=True, exist_ok=False)
    data = fixtures()
    sources = {name: hashlib.sha256((HERE / name).read_bytes()).hexdigest()
               for name in ['protocol.py', 'metrics.py', 'run.py']}
    locked = {'protocol': PROTOCOL, 'dataset': data, 'protocol_sha256': sha(PROTOCOL),
              'dataset_sha256': sha(data), 'source_sha256': sources}
    dump(out / 'locked-input.json', locked)  # Before model loading and ALL inference.
    import torch
    import transformers
    from transformers import AutoTokenizer
    from labs.pretrained_adaptation.engine import verify_snapshot, load_base, weight_digest
    from labs.pretrained_adaptation.download import DESTINATION
    torch.set_num_threads(PROTOCOL['threads'])
    manifest = verify_snapshot()
    tok = AutoTokenizer.from_pretrained(DESTINATION, local_files_only=True, trust_remote_code=False)
    model = load_base().eval()
    for parameter in model.parameters():
        parameter.requires_grad_(False)
    before = weight_digest(model)
    label_ids = [tok.encode(label, add_special_tokens=False) for label in LABELS]
    if any(len(ids) != 1 for ids in label_ids) or len({ids[0] for ids in label_ids}) != 5:
        raise ValueError('five distinct single-token labels required; do not silently alter score contract')
    label_ids = [ids[0] for ids in label_ids]
    access_log = []

    def evaluate(split, candidate):
        access_log.append({'phase': split, 'prompt': candidate, 'event': 'begin_model_forwards'})
        rows = []
        for row in [r for r in data if r['split'] == split]:
            fields = []
            for key in row['requested_keys']:
                chat = messages(row, key, candidate)
                ids = tok.apply_chat_template(chat, tokenize=True, add_generation_prompt=True)
                if len(ids) > 1024 or len(ids) >= model.config.max_position_embeddings:
                    raise ValueError('prompt budget exceeded; no truncation allowed')
                tensor = torch.tensor([ids])
                started = time.perf_counter()
                with torch.inference_mode():
                    logits = model(input_ids=tensor, attention_mask=torch.ones_like(tensor), use_cache=False).logits[0, -1].float()
                    candidate_logits = logits[label_ids].tolist()
                    candidate_logps = logits.log_softmax(-1)[label_ids].tolist()
                elapsed = time.perf_counter() - started
                probabilities = restricted(candidate_logits)
                best = max(range(5), key=lambda i: probabilities[i])
                fields.append({'key': key, 'messages': chat, 'prompt_ids': ids, 'prompt_tokens': len(ids),
                               'candidate_logits': candidate_logits, 'full_vocab_logps': candidate_logps,
                               'candidate_probabilities': probabilities, 'label': LABELS[best], 'value': VALUES[best],
                               'confidence': probabilities[best], 'seconds': elapsed})
            answer = {f['key']: f['value'] for f in fields}
            rows.append({**row, 'prompt_candidate': candidate, 'fields': fields, 'answer': answer,
                         'confidence': min(f['confidence'] for f in fields), 'audit': audit(row['expected'], answer)})
            dump(out / (split + '-' + candidate + '-progress.json'), rows)
        return rows

    pilot = {candidate: evaluate('pilot', candidate) for candidate in PROTOCOL['prompt_candidates']}
    pilot_summaries = {candidate: summary(rows) for candidate, rows in pilot.items()}
    selected = min(PROTOCOL['prompt_candidates'], key=lambda c: (-pilot_summaries[c]['correct_cases'],
                                                                pilot_summaries[c]['prompt_tokens'], c))
    dump(out / 'pilot.json', {'runs': pilot, 'summaries': pilot_summaries, 'selected_prompt': selected})
    access_log.append({'phase': 'pilot', 'event': 'prompt_selected', 'prompt': selected})
    dump(out / 'prompt-before-validation.json', {'selected_prompt': selected, 'pilot_sha256': sha(pilot)})
    validation = evaluate('validation', selected)
    decision = choose_threshold(validation)
    decision.update({'validation_sha256': sha(validation), 'selected_prompt': selected,
                     'sources_sha256': sources, 'dataset_sha256': sha(data)})
    dump(out / 'threshold-before-test.json', decision)
    access_log.append({'phase': 'validation', 'event': 'threshold_locked', 'threshold': decision['threshold']})
    # Test outputs are first requested only AFTER persisted prompt and threshold decisions.
    test = evaluate('test', selected)
    after = weight_digest(model)
    if before != after:
        raise AssertionError('frozen weights changed')
    report = {'schema': 'evaluation-selective-v2', 'locked': locked,
              'identity': {'model': PROTOCOL['model'], 'revision': PROTOCOL['revision'],
                           'files': manifest['files'], 'label_ids': label_ids, 'labels': LABELS, 'values': VALUES,
                           'chat_template_sha256': hashlib.sha256(tok.chat_template.encode()).hexdigest(),
                           'weights_sha256': before, 'weights_unchanged': True},
              'runtime': {'python': platform.python_version(), 'torch': str(torch.__version__),
                          'transformers': transformers.__version__, 'threads': torch.get_num_threads(), 'device': 'cpu'},
              'pilot': pilot, 'pilot_summaries': pilot_summaries, 'selected_prompt': selected,
              'validation': validation, 'threshold_decision': decision, 'test': test,
              'summary': {s: summary(rows) for s, rows in [('validation', validation), ('test', test)]},
              'selective': {s: selective(rows, decision['threshold']) for s, rows in [('validation', validation), ('test', test)]},
              'access_log': access_log,
              'limits': ['All candidate token logits are from the cached pretrained model; no synthetic score replacement.',
                         'The host enumerates requested objects and restricts labels, so completeness and legal format are host guarantees, not free-generation abilities.',
                         'Conditional five-label probability and minimum-field aggregation are uncalibrated; not factual probabilities.',
                         '12 cases per split share six template families; no population confidence or model ranking claim.',
                         'The 50% validation coverage floor is a declared operating constraint, not a risk bound.',
                         'One timing per CPU forward, no warmup, performance repetition or peak-memory measurement.']}
    dump(out / 'report.json', report)
    print(json.dumps({k: report[k] for k in ['pilot_summaries', 'selected_prompt', 'summary', 'selective']}, indent=2), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', type=Path, required=True)
    main(parser.parse_args().out)
