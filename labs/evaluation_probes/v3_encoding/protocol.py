"""All inputs and comparison rules are fixed before any model forward."""
import hashlib
import json
import re

VALUES = ['RED', 'BLUE', 'GREEN', 'YELLOW', 'UNKNOWN']
SCHEMES = {
    'original': ['A', 'B', 'C', 'D', 'E'],
    'permuted': ['C', 'D', 'A', 'E', 'B'],
    'direct': VALUES.copy(),
}
PROTOCOL = {
    'version': 'h05-h07-encoding-v3',
    'model': 'HuggingFaceTB/SmolLM2-135M-Instruct',
    'revision': '12fd25f77366fa6b3b4b768ec3050bf629380bac',
    'device': 'cpu', 'dtype': 'float32', 'threads': 2,
    'splits': ['validation', 'test'], 'schemes': SCHEMES,
    'baselines': ['constant_unknown', 'record_rule'],
    'prompt_selection': 'none: one fixed prompt pattern, no examples or pilot search',
    'candidate_sequence': 'standalone tokenizer.encode(output, add_special_tokens=False), then exactly one tokenizer.eos_token_id; append IDs to chat-template generation prompt',
    'score': 'sum full-vocabulary teacher-forced log probabilities of every candidate token AND EOS; first answer token uses final prompt logit; no length averaging',
    'selection': 'largest complete-sequence log probability; exact ties use VALUES order',
    'confidence': 'softmax over five complete-sequence sums, field maximum; minimum across required fields; uncalibrated and not comparable reliability across encodings',
    'abstention': 'none; all five methods answer every requested field; no threshold selection on either split',
    'comparisons': [['original', 'permuted'], ['original', 'direct']],
    'metrics': 'whole-case exact facts, correct/requested fields, emitted/requested completeness, legal host format; paired case and field correctness counts',
    'test_policy': 'all data, source and protocol locked before any forward; finish all validation methods, persist no-change decision, then run all predeclared test methods once; no winner selection',
    'limits': '24 public synthetic cases, shared grammar and six families; disjoint opaque object names; not blind population sampling or pretraining decontamination',
}


def sha(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()


def fixtures():
    rows = []
    families = ['direct', 'revised', 'negated', 'missing', 'pair', 'pair_missing']
    for split_index, split in enumerate(PROTOCOL['splits']):
        for family_index, family in enumerate(families):
            for variant in range(2):
                suffix = hashlib.sha256(f'cargo-ledger-v3:{split}:{family}:{variant}'.encode()).hexdigest()[:8].upper()
                key, second = 'BOX-' + suffix, 'CRATE-' + suffix
                color = VALUES[(family_index + variant + split_index + 2) % 4]
                other = VALUES[(family_index + variant + split_index + 3) % 4]
                expected = {key: color}
                evidence = [f'Receipt 18: cargo {key} has verified color {color}.']
                if family == 'revised':
                    old = f'Receipt 9: cargo {key} has verified color {other}.'
                    evidence = [evidence[0], old] if variant else [old, evidence[0]]
                elif family == 'negated':
                    evidence.insert(0, f'Receipt 11: cargo {key} is not {other}.')
                elif family == 'missing':
                    expected[key] = 'UNKNOWN'
                    evidence = [f'Receipt 18: cargo {key} was inspected; color unmeasured.']
                if family.startswith('pair'):
                    expected[second] = other if family == 'pair' else 'UNKNOWN'
                    evidence.append(f'Receipt 20: cargo {second} has verified color {other}.' if family == 'pair'
                                    else f'Receipt 20: cargo {second} was inspected; color unmeasured.')
                size = [10, 18][variant]
                records = [f'Receipt {30 + i}: cargo BIN-{suffix}-{i} has verified color {VALUES[(i + variant) % 4]}.' for i in range(size)]
                records[-1] = f'Receipt 99: cargo {key}-ARCHIVE has verified color {other}.'
                position = ['start', 'middle', 'end'][(family_index + variant) % 3]
                start = {'start': 0, 'middle': size // 2, 'end': size - len(evidence)}[position]
                records[start:start + len(evidence)] = evidence
                rows.append({'id': f'{split}-{family}-{variant}', 'split': split, 'family': family,
                             'records': records, 'record_count': size, 'position': position,
                             'requested_keys': list(expected), 'expected': expected})
    return rows


def public_input(row):
    """The rule baseline receives no labels, split, family, or expected answer."""
    return {'records': row['records'], 'requested_keys': row['requested_keys']}


def baseline(public, method):
    if method == 'constant_unknown':
        return {key: 'UNKNOWN' for key in public['requested_keys']}
    if method != 'record_rule':
        raise ValueError('unknown baseline')
    answer = {}
    for key in public['requested_keys']:
        pattern = re.compile(r'Receipt (\d+): cargo ' + re.escape(key) + r' has verified color (RED|BLUE|GREEN|YELLOW)\.')
        matches = [match for line in public['records'] if (match := pattern.fullmatch(line))]
        answer[key] = max(matches, key=lambda m: int(m[1]))[2] if matches else 'UNKNOWN'
    return answer


def messages(row, key, scheme):
    outputs = SCHEMES[scheme]
    mapping = '; '.join(f'{value} => {output}' for value, output in zip(VALUES, outputs))
    system = ('Read the cargo receipts. Use the verified color for the EXACT requested cargo name. '
              'When there are multiple verified colors, use the highest receipt number, regardless of line order. '
              'A statement saying not a color is not a verified color. If no verified color is recorded, use UNKNOWN. '
              'Encode the answer with this mapping: ' + mapping + '. Reply with exactly the mapped output and stop.')
    return [{'role': 'system', 'content': system},
            {'role': 'user', 'content': '\n'.join(row['records']) + '\nRequested cargo: ' + key}]
