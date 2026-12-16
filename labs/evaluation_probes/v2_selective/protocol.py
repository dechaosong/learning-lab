"""Public synthetic fixtures and choices frozen before any v2 model inference."""
import hashlib
import json

COLORS = ['RED', 'BLUE', 'GREEN', 'YELLOW']
LABELS = ['A', 'B', 'C', 'D', 'E']
VALUES = COLORS + ['UNKNOWN']
PROTOCOL = {
    'version': 'h05-h07-selective-v2',
    'model': 'HuggingFaceTB/SmolLM2-135M-Instruct',
    'revision': '12fd25f77366fa6b3b4b768ec3050bf629380bac',
    'device': 'cpu', 'dtype': 'float32', 'threads': 2,
    'prompt_candidates': ['plain', 'demonstrated'],
    'pilot_selection': 'highest complete factual case accuracy; then fewer total prompt tokens; then candidate name',
    'thresholds': [0, .25, .35, .45, .55, .65, .75, .85, .95, 1.000001],
    'minimum_validation_coverage': .5,
    'threshold_selection': 'among coverage >= .5: minimum observed accepted error rate, then maximum coverage, then lowest threshold',
    'confidence': 'minimum over requested fields of the maximum five-label conditional softmax; uncalibrated ranking proxy',
    'score': 'one genuine next-token forward per requested object; only A/B/C/D/E considered; no free generation, no EOS scoring',
    'metrics': 'fact accuracy over emitted fields; completeness over requested fields; host-format validity; all-facts case correctness separately',
    'test_policy': 'selected prompt and validation threshold written before any test model forward; test once with no selection',
    'scope': 'public template-shared fixtures, disjoint object names; not blind population sampling or pretraining decontamination',
}


def sha(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()


def fixtures():
    rows = []
    families = ['direct', 'current', 'negated', 'missing', 'pair', 'pair_missing']
    for split_index, split in enumerate(['pilot', 'validation', 'test']):
        for family_index, family in enumerate(families):
            for variant in range(2):
                key = f'{split.upper()}_{family_index}_{variant}'
                second = key + '_SECOND'
                color = COLORS[(family_index + variant + split_index) % 4]
                other = COLORS[(family_index + variant + split_index + 1) % 4]
                expected = {key: color}
                if family == 'current':
                    evidence = [f'Old record: {key} has color {other}.', f'Current record: {key} has color {color}.']
                elif family == 'negated':
                    evidence = [f'{key} does not have color {other}. Its actual color is {color}.']
                elif family == 'missing':
                    evidence = [f'{key} is a stored item. Its color is not recorded.']
                    expected[key] = 'UNKNOWN'
                else:
                    evidence = [f'{key} has color {color}.']
                if family.startswith('pair'):
                    expected[second] = other if family == 'pair' else 'UNKNOWN'
                    evidence.append(f'{second} has color {other}.' if family == 'pair' else f'{second} is a stored item. Its color is not recorded.')
                size = [8, 24][variant]
                records = [f'FILLER_{i} has color {COLORS[(i + variant) % 4]}.' for i in range(size)]
                position = ['start', 'middle', 'end'][(family_index + variant) % 3]
                start = {'start': 0, 'middle': size // 2, 'end': size - len(evidence)}[position]
                records[start:start + len(evidence)] = evidence
                rows.append({'id': f'{split}-{family}-{variant}', 'split': split, 'family': family,
                             'records': records, 'record_count': size, 'position': position,
                             'requested_keys': list(expected), 'expected': expected})
    return rows


def messages(row, key, candidate):
    system = ('Read the records. Current records override old records. A negated color is not the actual color. '
              'If the requested color is not recorded, choose UNKNOWN. Choose one label only: '
              'A = RED; B = BLUE; C = GREEN; D = YELLOW; E = UNKNOWN.')
    result = [{'role': 'system', 'content': system}]
    if candidate == 'demonstrated':
        result += [{'role': 'user', 'content': 'DEMO has color GREEN.\nWhat is the color of DEMO? Reply with one label.'},
                   {'role': 'assistant', 'content': 'C'},
                   {'role': 'user', 'content': 'DEMO2 is an item. Its color is not recorded.\nWhat is the color of DEMO2? Reply with one label.'},
                   {'role': 'assistant', 'content': 'E'}]
    elif candidate != 'plain':
        raise ValueError('unknown prompt candidate')
    result.append({'role': 'user', 'content': '\n'.join(row['records']) + '\nWhat is the color of ' + key + '? Reply with one label.'})
    return result
