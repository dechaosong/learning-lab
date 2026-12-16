"""Pure scoring contracts, independent of model inference."""
import math
from .protocol import VALUES


def targets(prompt_length, candidate_ids):
    if prompt_length < 1 or len(candidate_ids) < 2:
        raise ValueError('nonempty prompt and answer plus EOS required')
    return [(prompt_length - 1 + offset, token) for offset, token in enumerate(candidate_ids)]


def candidate_ids(tokenizer, text):
    ids = tokenizer.encode(text, add_special_tokens=False)
    eos = tokenizer.eos_token_id
    if not ids or eos is None or eos in ids:
        raise ValueError('candidate must be nonempty text without EOS; explicit EOS required')
    return ids + [eos]


def batch_layout(prompt, sequences, pad, context_limit):
    if not prompt or not sequences:
        raise ValueError('nonempty prompt and candidates required')
    full = [prompt + ids for ids in sequences]
    width = max(map(len, full))
    if width > min(1024, context_limit):
        raise ValueError('complete prompt+candidate+EOS exceeds input budget; no truncation')
    return {'input_ids': [ids + [pad] * (width - len(ids)) for ids in full],
            'attention_mask': [[1] * len(ids) + [0] * (width - len(ids)) for ids in full],
            'nonpadding_input_tokens': sum(map(len, full)), 'padded_input_slots': len(full) * width}


def probabilities(scores):
    if len(scores) != 5 or not all(math.isfinite(x) for x in scores):
        raise ValueError('five finite sequence sums required')
    weights = [math.exp(x - max(scores)) for x in scores]
    return [x / sum(weights) for x in weights]


def audit(expected, answer):
    requested = set(expected)
    emitted = requested.intersection(answer)
    correct = sum(answer[key] == expected[key] for key in emitted)
    return {'requested': len(requested), 'emitted': len(emitted), 'correct_fields': correct,
            'field_accuracy': correct / len(requested) if requested else None,
            'emitted_precision': correct / len(emitted) if emitted else None,
            'completeness': len(emitted) / len(requested) if requested else None,
            'format_valid': set(answer).issubset(requested) and all(v in VALUES for v in answer.values()),
            'all_facts_correct': set(answer) == requested and correct == len(requested)}


def summary(rows):
    fields = [f for row in rows for f in row.get('fields', [])]
    n = len(rows)
    correct_cases = sum(row['audit']['all_facts_correct'] for row in rows)
    requested = sum(row['audit']['requested'] for row in rows)
    emitted = sum(row['audit']['emitted'] for row in rows)
    return {'cases': n, 'correct_cases': correct_cases, 'requested_fields': requested,
            'correct_fields': sum(row['audit']['correct_fields'] for row in rows),
            'emitted_fields': emitted, 'complete_cases': sum(row['audit']['completeness'] == 1 for row in rows),
            'format_valid_cases': sum(row['audit']['format_valid'] for row in rows),
            'coverage': 1.0 if n else None, 'case_risk': (n - correct_cases) / n if n else None,
            'model_forward_batches': len(fields), 'candidate_sequences': sum(len(f['candidates']) for f in fields),
            'prompt_tokens_unique_per_field': sum(f['prompt_tokens'] for f in fields),
            'prompt_tokens_repeated_across_candidates': sum(f['prompt_tokens'] * len(f['candidates']) for f in fields),
            'candidate_tokens_including_eos': sum(len(c['token_ids']) for f in fields for c in f['candidates']),
            'padded_input_slots': sum(f['padded_input_slots'] for f in fields),
            'seconds_single_pass': sum(f['seconds'] for f in fields)}


def paired(left, right):
    if [r['id'] for r in left] != [r['id'] for r in right]:
        raise ValueError('paired comparison requires identical cases in order')
    counts = {unit: {'both_correct': 0, 'left_only': 0, 'right_only': 0, 'both_wrong': 0, 'disagreements': 0}
              for unit in ['cases', 'fields']}
    def add(unit, a, b, differs):
        bucket = 'both_correct' if a and b else 'left_only' if a else 'right_only' if b else 'both_wrong'
        counts[unit][bucket] += 1
        counts[unit]['disagreements'] += bool(differs)
    for a, b in zip(left, right):
        if a['expected'] != b['expected']:
            raise ValueError('paired comparison requires identical targets')
        add('cases', a['audit']['all_facts_correct'], b['audit']['all_facts_correct'], a['answer'] != b['answer'])
        for key, expected in a['expected'].items():
            add('fields', a['answer'].get(key) == expected, b['answer'].get(key) == expected, a['answer'].get(key) != b['answer'].get(key))
    return counts
