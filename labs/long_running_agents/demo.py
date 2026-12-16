"""Export finite-task crash/restart evidence from fresh local subprocesses."""
import argparse
import hashlib
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
from oracle import check

HERE = Path(__file__).resolve().parent


def command(root, *args):
    return subprocess.run([sys.executable, str(HERE / 'worker.py'), *args, '--root', str(root)],
        capture_output=True, text=True, encoding='utf-8', timeout=5,
        env={'PYTHONIOENCODING': 'utf-8', 'PYTHONDONTWRITEBYTECODE': '1'})


def publications(root):
    with sqlite3.connect('file:' + str((root / 'artifacts.sqlite').resolve()) + '?mode=ro', uri=True) as db:
        return db.execute('SELECT COUNT(*) FROM artifacts').fetchone()[0]


def demo(output):
    output = Path(output);output.mkdir(parents=True, exist_ok=False)
    cases = []
    with tempfile.TemporaryDirectory(prefix='long-work-demo-') as temp:
        base = Path(temp)
        for fault, code in [('after-ledger', 75), ('after-handoff', 76)]:
            root = base / fault
            initialized = command(root, 'init');assert initialized.returncode == 0
            first = command(root, 'run', '--limit', '1', '--crash', fault)
            partial = check(root)
            handoff_before = json.loads((root / 'handoff.json').read_text())
            before = publications(root)
            resumed = command(root, 'run');assert resumed.returncode == 0, resumed.stdout
            result = json.loads(resumed.stdout)
            final = check(root)
            repeated = command(root, 'run');assert repeated.returncode == 0
            repeat = json.loads(repeated.stdout)
            case = {'case': fault, 'crash_exit': first.returncode, 'expected_exit': code,
                    'publications_before_resume': before, 'partial_oracle_passed': partial['passed'],
                    'handoff_before_resume': handoff_before, 'resume': result, 'repeat': repeat, 'final_oracle': final,
                    'passed': first.returncode == code and before == 1 and not partial['passed'] and final['passed'] and repeat['new_artifacts'] == 0 and result['pid'] != repeat['pid']}
            cases.append(case)
            (output / (fault+'-handoff.json')).write_text(json.dumps(json.loads((root / 'handoff.json').read_text()), indent=2)+'\n')
        root = base / 'drift';command(root, 'init');command(root, 'run', '--limit', '1')
        source = json.loads((root / 'source.json').read_text());source['rows'][0]['amount'] = 999
        (root / 'source.json').write_text(json.dumps(source))
        blocked = command(root, 'run');reason = json.loads(blocked.stdout)
        cases.append({'case': 'input-drift', 'exit': blocked.returncode, 'result': reason, 'publications': publications(root),
                      'passed': blocked.returncode == 2 and reason['reason'] == 'source_drift' and publications(root) == 1})
        root = base / 'checklist';command(root, 'init');command(root, 'run', '--limit', '1')
        h = json.loads((root / 'handoff.json').read_text());h['completed'] += [{'name': 'summary.json', 'sha256': 'pretend'}, {'name': 'delivery.json', 'sha256': 'pretend'}];h['pending'] = []
        (root / 'handoff.json').write_text(json.dumps(h))
        verdict = check(root);blocked = command(root, 'run')
        cases.append({'case': 'false-completion-checklist', 'oracle': verdict, 'resume_exit': blocked.returncode,
                      'reason': json.loads(blocked.stdout)['reason'], 'passed': not verdict['passed'] and blocked.returncode == 2})
    report = {'schema': 'long-work-evidence-v1', 'controller': 'deterministic local worker; no LLM', 'external_calls': 0,
              'cases': cases, 'all_expected': all(c['passed'] for c in cases),
              'source_hashes': {n: hashlib.sha256((HERE/n).read_bytes()).hexdigest() for n in ('worker.py','oracle.py','demo.py')},
              'not_verified': ['real LLM handoff', 'concurrent malicious writer', 'power loss/storage corruption', 'external side effects']}
    (output / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n')
    return report


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__);p.add_argument('--output', required=True);a = p.parse_args()
    print(json.dumps(demo(a.output), ensure_ascii=False, indent=2))
