"""Model-independent scoring and validation-only decisions."""
import math
from .protocol import PROTOCOL, VALUES


def restricted(scores):
    if len(scores) != 5 or not all(math.isfinite(x) for x in scores):
        raise ValueError('five finite candidate logits required')
    weights = [math.exp(x - max(scores)) for x in scores]
    return [x / sum(weights) for x in weights]


def audit(expected, answer):
    requested = set(expected)
    emitted = requested.intersection(answer)
    correct = sum(answer[k] == expected[k] for k in emitted)
    return {'requested': len(requested), 'emitted_requested': len(emitted), 'correct_fields': correct,
            'field_accuracy': correct / len(emitted) if emitted else None,
            'completeness': len(emitted) / len(requested),
            'format_valid': set(answer).issubset(requested) and all(v in VALUES for v in answer.values()),
            'all_facts_correct': set(answer) == requested and correct == len(requested)}


def selective(rows, threshold):
    accepted = [r for r in rows if r['confidence'] >= threshold]
    errors = sum(not r['audit']['all_facts_correct'] for r in accepted)
    return {'total': len(rows), 'accepted': len(accepted), 'accepted_errors': errors,
            'coverage': len(accepted) / len(rows), 'risk': errors / len(accepted) if accepted else None,
            'correct_rejected': sum(r['audit']['all_facts_correct'] for r in rows if r not in accepted)}


def choose_threshold(rows):
    if not rows or any(r['split'] != 'validation' for r in rows):
        raise ValueError('threshold selection only accepts validation rows')
    table = [{'threshold': t, **selective(rows, t)} for t in PROTOCOL['thresholds']]
    eligible = [r for r in table if r['coverage'] >= PROTOCOL['minimum_validation_coverage']]
    chosen = min(eligible, key=lambda r: (r['risk'], -r['coverage'], r['threshold']))
    return {'threshold': chosen['threshold'], 'validation': chosen, 'candidates': table,
            'warning': 'coverage floor is a prespecified operating preference, not a risk guarantee; test coverage may differ'}


def summary(rows):
    requested = sum(r['audit']['requested'] for r in rows)
    correct = sum(r['audit']['correct_fields'] for r in rows)
    calls = [f for r in rows for f in r['fields']]
    return {'cases': len(rows), 'correct_cases': sum(r['audit']['all_facts_correct'] for r in rows),
            'requested_fields': requested, 'correct_fields': correct, 'field_accuracy': correct / requested,
            'complete_cases': sum(r['audit']['completeness'] == 1 for r in rows),
            'format_valid_cases': sum(r['audit']['format_valid'] for r in rows),
            'model_forwards': len(calls), 'prompt_tokens': sum(f['prompt_tokens'] for f in calls),
            'seconds_single_pass': sum(f['seconds'] for f in calls)}
