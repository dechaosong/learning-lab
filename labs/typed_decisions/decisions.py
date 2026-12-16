"""Offline authored distributions, not Jev or LLM sampling; stdlib formulas and gates."""
import json
import math

OPTIONS = ['catalog', 'summary', 'manual']
THRESHOLDS = [0, .25, .5, .75, 1]


def probabilities(values):
    if not isinstance(values, list) or len(values) < 2 or any(type(p) not in (int, float) or not math.isfinite(p) or not 0 <= p <= 1 for p in values):
        raise ValueError('invalid_probabilities')
    if not math.isclose(sum(values), 1, abs_tol=1e-9):
        raise ValueError('probabilities_must_sum_to_one')
    return values


def choice(values):
    p = probabilities(values);n = len(p);m = p.index(max(p))
    return {'index': m, 'top_probability': p[m], 'confidence': (p[m] - 1/n) / (1 - 1/n)}


def score(values):
    p = probabilities(values);n = len(p);m = p.index(max(p))
    spread = sum(v * abs(i-m) for i,v in enumerate(p))
    uniform = sum(abs(i-(n-1)/2) for i in range(n))/n
    return {'score': sum(i*v for i,v in enumerate(p)), 'mode': m, 'spread': spread,
            'uniform_mad': uniform, 'confidence': max(0, 1-spread/uniform)}


def noul(value):
    if type(value) not in (int, float) or not math.isfinite(value) or not 0 <= value <= 1:
        raise ValueError('invalid_noul')
    return {'type': 'noul', 'noul': value}  # No independent confidence field.


def decide(row, interface='typed-fixture'):
    if interface == 'rule':
        text = row['state'].lower()
        label = 'catalog' if 'catalog' in text else 'summary' if 'summary' in text else 'manual'
        return {'choice': label, 'confidence': None, 'probabilities': None, 'source': 'public-keyword-rule'}
    values = row['choice_probabilities'];stat = choice(values)
    result = {'type': 'choice', 'choice': OPTIONS[stat['index']], 'confidence': stat['confidence'],
              'probabilities': dict(zip(OPTIONS, values))}
    if interface == 'json-fixture':
        result = json.loads(json.dumps(result))
    elif interface != 'typed-fixture':
        raise ValueError('unknown_interface')
    return {**result, 'source': 'authored-offline-fixture; not Jev or LLM output'}


def risk_coverage(rows, truth, threshold):
    accepted = []
    for row in rows:
        prediction = decide(row)
        if prediction['confidence'] + 1e-12 >= threshold:
            accepted.append(prediction['choice'] == truth[row['id']])
    return {'total': len(rows), 'accepted': len(accepted), 'errors': len(accepted)-sum(accepted),
            'coverage': len(accepted)/len(rows) if rows else None,
            'risk': (len(accepted)-sum(accepted))/len(accepted) if accepted else None, 'threshold': threshold}


def freeze_threshold(rows, truth):
    if not rows or any(r['split'] != 'validation' for r in rows):
        raise ValueError('threshold_selection_requires_validation_only')
    candidates = [risk_coverage(rows, truth, threshold) for threshold in THRESHOLDS]
    eligible = [x for x in candidates if x['accepted'] >= 3 and x['risk'] == 0]
    if not eligible:
        raise ValueError('no_threshold_meets_frozen_selection_rule')
    winner = max(eligible, key=lambda x: (x['coverage'], -x['threshold']))
    return {'threshold': winner['threshold'], 'selection_rule': 'validation only; empirical risk=0, accepted>=3; maximize coverage, tie choose lower threshold', 'candidates': candidates}


def calibration(rows, truth):
    if not rows:
        raise ValueError('calibration_requires_nonempty_split')
    # Fixed bins: [0,1/3), [1/3,2/3), [2/3,1]. Probability, never Choice confidence.
    bins = [[] for _ in range(3)];brier = 0
    for row in rows:
        p = noul(row['noul_probability'])['noul'];y = int(truth[row['id']] == 'manual')
        brier += (p-y)**2;bins[min(2, int(p*3))].append((p,y))
    summaries=[];ece=0
    for index, values in enumerate(bins):
        avg = sum(p for p,_ in values)/len(values) if values else None
        observed = sum(y for _,y in values)/len(values) if values else None
        if values:ece += len(values)/len(rows)*abs(avg-observed)
        summaries.append({'bin': index, 'n': len(values), 'mean_yes_probability': avg, 'observed_yes_rate': observed})
    return {'target': 'manual yes/no', 'n': len(rows), 'binary_brier': brier/len(rows), 'ece_three_fixed_bins': ece, 'bins': summaries,
            'scope': 'Tiny authored fixture; illustrative scoring only, no evidence of real model calibration. Brier measures more than calibration alone.'}


def compose(route, needs_write_probability, confidence, allowed_tools):
    noul(needs_write_probability)
    if type(confidence) not in (int,float) or not math.isfinite(confidence) or not 0 <= confidence <= 1:
        raise ValueError('invalid_confidence')
    if needs_write_probability >= .7:
        return {'action': 'manual_review', 'reason': 'write_requirement_is_not_write_authorization'}
    if confidence < .5:
        return {'action': 'abstain', 'reason': 'below_teaching_confidence_gate'}
    if route == 'manual':
        return {'action': 'manual_review', 'reason': 'routed_to_manual_review'}
    tool = {'catalog': 'catalog_query', 'summary': 'read_summary'}.get(route)
    if tool not in allowed_tools:
        return {'action': 'denied', 'reason': 'host_scope'}
    return {'action': 'read_proposal', 'tool': tool, 'reason': 'host_still_validates_objects_before_execution'}
