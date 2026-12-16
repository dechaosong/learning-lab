"""Freeze on validation, then evaluate held-out fixtures without retuning."""
import argparse
import hashlib
import json
from pathlib import Path
from decisions import THRESHOLDS, calibration, choice, compose, decide, freeze_threshold, risk_coverage, score, noul

HERE = Path(__file__).resolve().parent


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def load():
    data=json.loads((HERE/'fixtures.json').read_text());truth=json.loads((HERE/'labels.json').read_text())['labels']
    rows=data['rows']
    if len({r['id'] for r in rows}) != len(rows) or set(truth) != {r['id'] for r in rows}:
        raise ValueError('dataset_identity')
    return rows,truth


def freeze(output):
    rows,truth=load();validation=[r for r in rows if r['split']=='validation']
    policy=freeze_threshold(validation,truth)
    policy.update(schema='typed-gate-policy-v1', dataset_sha256=sha(HERE/'fixtures.json'), labels_sha256=sha(HERE/'labels.json'),
                  selector_sha256=sha(HERE/'decisions.py'), fit_split='validation', fit_ids=[r['id'] for r in validation])
    with open(output,'x',encoding='utf-8') as f:json.dump(policy,f,ensure_ascii=False,indent=2);f.write('\n')
    return policy


def evaluate(policy_path,output):
    rows,truth=load();policy=json.loads(Path(policy_path).read_text())
    if (policy['dataset_sha256']!=sha(HERE/'fixtures.json') or policy['labels_sha256']!=sha(HERE/'labels.json')
            or policy['selector_sha256']!=sha(HERE/'decisions.py') or policy.get('fit_split')!='validation'):
        raise ValueError('frozen_policy_identity_changed')
    validation=[r for r in rows if r['split']=='validation']
    expected=freeze_threshold(validation,truth)
    if policy.get('fit_ids')!=[r['id'] for r in validation] or any(policy.get(k)!=v for k,v in expected.items()):
        raise ValueError('frozen_policy_content_changed')
    reports={}
    for split in ('validation','test','shift'):
        subset=[r for r in rows if r['split']==split]
        compare={}
        for interface in ('rule','json-fixture','typed-fixture'):
            predictions=[decide(r,interface) for r in subset]
            compare[interface]={'n':len(subset),'correct':sum(p['choice']==truth[r['id']] for r,p in zip(subset,predictions)),
                                'scope':'Authored fixtures/public rule; not a comparison of model capability'}
        reports[split]={'frozen_operating_point':risk_coverage(subset,truth,policy['threshold']),
                        'diagnostic_curve_no_retuning':[risk_coverage(subset,truth,t) for t in THRESHOLDS],
                        'noul_probability_diagnostics':calibration(subset,truth),'interface_comparison':compare}
    report={'schema':'typed-fixture-evaluation-v1','source':'offline-authored-v1; no actual Jev/LLM sampling',
            'reference_docs_checked':'2026-10-29','model_version':'not_applicable_offline_fixture','external_calls':0,
            'frozen_threshold':policy['threshold'],'policy_sha256':sha(policy_path),'splits':reports,
            'formula_checks':{'choice':choice([.6,.3,.1]),'score':score([0,.57,.43]),'noul':noul(.2)},
            'scope_guard':compose('catalog',.01,1,[]),
            'source_hashes':{n:sha(HERE/n) for n in ('decisions.py','evaluate.py','fixtures.json','labels.json')},
            'limitations':['8 examples per split','author-designed probability/label relations','no confidence intervals or population reliability claim','test curves are diagnostic, not authorization to retune']}
    with open(output,'x',encoding='utf-8') as f:json.dump(report,f,ensure_ascii=False,indent=2);f.write('\n')
    return report


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('command',choices=['freeze','evaluate']);p.add_argument('--output',required=True);p.add_argument('--policy');a=p.parse_args()
    if a.command=='evaluate' and not a.policy:p.error('--policy required')
    result=freeze(a.output) if a.command=='freeze' else evaluate(a.policy,a.output)
    print(json.dumps(result,ensure_ascii=False,indent=2))
