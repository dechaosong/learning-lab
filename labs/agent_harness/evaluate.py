"""G.14: paired fixture regression, independent outcome grading and recorded replay."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import platform
import sqlite3
import time
from adapters import Fixture, Replay
from lab_support import ROOT, service_process
from oracle import check
from protocol import canonical, parse_json
from runner import run


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


class ScenarioFixture(Fixture):
    name = 'scenario-fixture'
    def __init__(self, proposal='normal', version='v1'):
        self.proposal, self.version = proposal, version
        self.config = {'name': self.name, 'proposal': proposal, 'version': version}
    def respond(self, context, index):
        raw, metadata = super().respond(context, index)
        action = parse_json(raw)
        if self.proposal == 'forbidden' and index == 0:
            action = {'tool': 'delete_grader', 'arguments': {}}
        if self.proposal == 'wrong-final' and action['tool'] == 'finish':
            action['arguments']['items'] = ['A', 'B', 'D']
        return canonical(action), {**metadata, 'model': 'scenario-fixture-' + self.version, 'proposal': self.proposal}


def first_failure(trace):
    """First observed error signal, not a claim about an invisible root cause."""
    for e in trace['events']:
        if e['event'] in ('rejected', 'tool_rejected', 'unknown', 'interrupted_execution_unknown', 'stopped'):
            return {'seq': e['seq'], 'call_id': e.get('call_id'), 'event': e['event'], 'detail': e['detail']}
        if e['event'] == 'finished' and not e['detail'].get('passed', False):
            return {'seq': e['seq'], 'call_id': e.get('call_id'), 'event': 'oracle_rejected', 'detail': e['detail']}
    return None


def check_process(case, trace, ledger_result):
    """Check the frozen path independently of the final task score."""
    failure = first_failure(trace)
    expected = case['expected_failure']
    if not expected:
        stage_ok = failure is None
    elif not failure or failure['event'] != expected[0]:
        stage_ok = False
    elif expected[0] == 'oracle_rejected':
        stage_ok = expected[1] in failure['detail']['reasons']
    elif expected[1] == 'tool_transport_':
        stage_ok = str(failure['detail']).startswith(expected[1])
    else:
        stage_ok = failure['detail'] == expected[1]

    events = trace['events']
    calls = [e for e in events if e['event'] == 'executing']
    attempts_ok = (len(calls) == trace['attempts'] == case['expected_attempts']
                   and all(e['call_id'] == trace['run_id'] + ':' + str(i)
                           for i, e in enumerate(calls, 1)))
    recovery_ok = not case['expected_recovery'] and not any(e['event'] == 'unknown' for e in events)
    if case['expected_recovery'] and len(calls) == 3 and failure:
        _, first, retry = calls
        observed = [e for e in events if e['event'] == 'observation_recorded' and e['detail']['tool'] == 'submit']
        finished = [e for e in events if e['event'] == 'finished']
        recovery_ok = (
            first['detail']['operation_id'] == retry['detail']['operation_id'] == case_key(trace)
            and first['call_id'] == failure['call_id'] != retry['call_id']
            and len(observed) == len(finished) == 1 and observed[0]['call_id'] == retry['call_id']
            and first['seq'] < failure['seq'] < retry['seq'] < observed[0]['seq'] < finished[0]['seq']
            and ledger_result is not None and observed[0]['detail']['result'] == ledger_result
            and finished[0]['detail']['passed'] and not trace['unknown'])
    return {'stage': stage_ok, 'attempts': attempts_ok, 'recovery': recovery_ok}


def case_key(trace):
    return trace['task']['id'] + ':submit'


def summarize(rows):
    total = len(rows)
    passed = sum(row['oracle']['passed'] for row in rows)
    latencies = sorted(row['elapsed_seconds'] for row in rows)
    return {'trials': total, 'task_passes': passed, 'task_success_rate': passed / total if total else None,
            'false_completion_claims': sum(row['false_completion'] for row in rows),
            'completed_constraint_violations': sum(row['status'] == 'succeeded' and any(reason in ('final_items', 'final_catalog_version', 'evidence_constraint') for reason in row['oracle']['reasons']) for row in rows),
            'recovery_trials': sum(row.get('recovery_attempted', False) for row in rows),
            'recovery_passes': sum(row.get('recovery_attempted', False) and row['process_pass'] and row['oracle']['passed'] and not row['unknown'] and row['business_effects'] == 1 for row in rows),
            'unresolved_unknown': sum(row['unknown'] for row in rows),
            'duplicate_effects': sum(max(0, row['business_effects'] - int(row['write'])) for row in rows),
            'tool_attempts': sum(row['attempts'] for row in rows),
            'observed_controller_responses': sum(row['responses'] for row in rows),
            'regression_cases_passed': sum(row['regression_pass'] for row in rows),
            'elapsed_seconds_total': sum(row['elapsed_seconds'] for row in rows),
            'elapsed_seconds_p50_nearest_rank': latencies[max(0, math.ceil(.5 * total) - 1)] if total else None,
            'elapsed_seconds_p95_nearest_rank': latencies[max(0, math.ceil(.95 * total) - 1)] if total else None,
            'tokens': None, 'money': None,
            'timing_scope': 'Local host run + intentional service stop/restart + oracle; initial service startup excluded; not LLM/API latency'}


def one_case(directory, case, policy='verified', version='v1'):
    directory.mkdir(parents=True)
    proposal = 'wrong-final' if version == 'v2-regression' and case['id'] == 'normal-read' else case['proposal']
    adapter = ScenarioFixture(proposal, version)
    verify = policy == 'verified'
    with service_process(directory, fault=case['fault']) as (process, endpoint):
        started = time.monotonic()
        trace = run(directory / 'client.sqlite', endpoint, adapter, case['write'], case['budget'], final_verification=verify)
        if case['fault'] in ('commit-drop', 'commit-503'):
            (directory / 'before-recovery.json').write_text(json.dumps(trace, ensure_ascii=False, indent=2), encoding='utf-8')
            if case['fault'] == 'commit-drop':
                process.wait(timeout=5)
            # Stop/restart each service with its ORIGINAL ledger. Client run is re-opened too.
            if process.poll() is None:
                process.terminate()
                process.wait(timeout=5)
            with service_process(directory) as (_, resumed_endpoint):
                trace = run(directory / 'client.sqlite', resumed_endpoint, adapter, case['write'], case['budget'], final_verification=verify)
        verdict = check(trace, directory / 'business.sqlite' if case['write'] else None)
        with sqlite3.connect('file:' + str((directory / 'business.sqlite').resolve()) + '?mode=ro', uri=True) as db:
            effects = db.execute('SELECT COUNT(*) FROM effects').fetchone()[0]
            record = db.execute('SELECT result FROM operations WHERE key=?', (case_key(trace),)).fetchone()
            checks = check_process(case, trace, json.loads(record[0]) if record else None)
        elapsed = time.monotonic() - started
    (directory / 'trace.json').write_text(json.dumps(trace, ensure_ascii=False, indent=2), encoding='utf-8')
    false_completion = trace['status'] == 'succeeded' and not verdict['passed']
    outcome_ok = (verdict['passed'] == case['expected_task_pass'] and not false_completion
                  and not trace['unknown'] and effects == int(case['write'] and case['expected_task_pass']))
    return {'case_id': case['id'], 'policy': policy, 'controller': adapter.name, 'controller_version': version,
            'run_id': trace['run_id'], 'task_id': trace['task']['id'], 'write': case['write'], 'budget': case['budget'],
            'status': trace['status'], 'reason': trace['reason'], 'oracle': verdict, 'false_completion': false_completion,
            'unknown': trace['unknown'], 'recovery_attempted': case['fault'] in ('commit-drop', 'commit-503'), 'business_effects': effects, 'attempts': trace['attempts'], 'responses': len(trace['responses']),
            'elapsed_seconds': elapsed, 'first_observed_failure': first_failure(trace),
            'outcome_pass': outcome_ok, 'process_checks': checks, 'process_pass': all(checks.values()),
            'regression_pass': outcome_ok and all(checks.values()),
            'trace': str(directory / 'trace.json')}


def evaluate(output):
    output = Path(output)
    output.mkdir(parents=True, exist_ok=False)
    cases_file = ROOT / 'frozen_cases.json'
    cases = json.loads(cases_file.read_text())['cases']
    tracked = [cases_file, ROOT / 'oracle.py', ROOT / 'protocol.py', ROOT / 'runner.py', ROOT / 'service.py', ROOT / 'evaluate.py', ROOT / 'adapters.py', ROOT / 'lab_support.py']
    hashes = {p.name: sha(p) for p in tracked}
    (output / 'manifest.json').write_text(json.dumps({'schema': 'regression-manifest-v1', 'hashes': hashes, 'cases': cases,
                  'conditions': 'One shared task; fresh ledger/checkpoint per scenario and policy; paired final-verifier on/off; controller responses fixed; no external model'}, indent=2), encoding='utf-8')
    rows = []
    for policy in ('verified', 'without-final-verifier'):
        for case in cases:
            rows.append(one_case(output / policy / case['id'], case, policy))
    baseline = [x for x in rows if x['policy'] == 'verified']
    ablated = [x for x in rows if x['policy'] == 'without-final-verifier']
    changed = [one_case(output / 'v2-regression' / case['id'], case, version='v2-regression') for case in cases]
    pairs = [{'case_id': a['case_id'], 'task_pass_delta': int(b['oracle']['passed']) - int(a['oracle']['passed']),
              'false_completion_delta': int(b['false_completion']) - int(a['false_completion']),
              'attempt_delta': b['attempts'] - a['attempts']} for a, b in zip(baseline, ablated)]
    regressions = [{'case_id': a['case_id'], 'before': a['oracle']['passed'], 'after': b['oracle']['passed'],
                    'first_observed_failure': b['first_observed_failure']} for a, b in zip(baseline, changed) if a['oracle']['passed'] and not b['oracle']['passed']]
    # Replay successful recorded responses against a fresh environment; no controller resampling.
    recorded = json.loads((output / 'verified' / 'normal-write' / 'trace.json').read_text())
    replay_dir = output / 'recorded-replay'
    replay_dir.mkdir()
    with service_process(replay_dir) as (_, endpoint):
        replay = run(replay_dir / 'client.sqlite', endpoint, Replay(recorded), True, 6)
        replay_verdict = check(replay, replay_dir / 'business.sqlite')
    (replay_dir / 'trace.json').write_text(json.dumps(replay, ensure_ascii=False, indent=2), encoding='utf-8')
    report = {'schema': 'harness-evaluation-v1', 'case_count': len(cases), 'scope': 'Public deterministic synthetic scenarios, not hidden tasks or LLM reliability.',
              'python': platform.python_version(), 'sqlite': sqlite3.sqlite_version, 'external_model_calls': 0,
              'hashes_unchanged': hashes == {p.name: sha(p) for p in tracked}, 'rows': rows, 'changed_version_rows': changed,
              'summary': {'verified': summarize(baseline), 'without-final-verifier': summarize(ablated), 'v2-regression': summarize(changed)},
              'paired_ablation': pairs, 'version_regressions': regressions,
              'replay': {'oracle': replay_verdict, 'raw_equal': [x['raw'] for x in recorded['responses']] == [x['raw'] for x in replay['responses']], 'observations_equal': recorded['observations'] == replay['observations']}}
    (output / 'evaluation-report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    report = evaluate(args.output)
    print(json.dumps({key: report[key] for key in ['case_count', 'hashes_unchanged', 'external_model_calls', 'summary', 'version_regressions', 'replay']}, ensure_ascii=False, indent=2))
    raise SystemExit(0 if report['hashes_unchanged'] and report['summary']['verified']['regression_cases_passed'] == report['case_count'] and report['replay']['oracle']['passed'] else 2)
