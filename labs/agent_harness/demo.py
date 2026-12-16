"""Generate inspectable synthetic traces; subprocesses bind only 127.0.0.1."""
import argparse
import json
from pathlib import Path
import platform
import sqlite3
import subprocess
import sys
import time
from adapters import request_json
from protocol import canonical
from oracle import check

ROOT = Path(__file__).resolve().parent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', required=True, help='A new experiment directory; never overwrite an existing run')
    args = parser.parse_args()
    out = Path(args.output).resolve()
    out.mkdir(parents=True, exist_ok=False)
    children = []
    cases = []
    def start(dbname, fault='none'):
        ready = out / ('ready-' + str(len(children)) + '.json')
        child = subprocess.Popen([sys.executable, str(ROOT / 'service.py'), '--db', str(out / dbname), '--ready-file', str(ready), '--fault', fault], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        children.append(child)
        for _ in range(200):
            if ready.exists():
                try:
                    url = json.loads(ready.read_text())['url']
                    request_json(url + '/health')
                    return child, url
                except (ValueError, OSError):
                    pass
            if child.poll() is not None:
                raise RuntimeError('service_start_failed: ' + child.stderr.read().decode())
            time.sleep(.01)
        raise RuntimeError('service_readiness_timeout')
    def cli(url, name, checkpoint=None, extra=(), expected=0):
        command = [sys.executable, str(ROOT / 'runner.py'), '--endpoint', url, '--checkpoint', str(out / ((checkpoint or name) + '.sqlite')), '--trace', str(out / (name + '.json')), *extra]
        result = subprocess.run(command, capture_output=True, text=True, timeout=40)
        (out / (name + '.stdout.txt')).write_text(result.stdout + result.stderr, encoding='utf-8')
        if result.returncode != expected:
            raise RuntimeError(name + ': unexpected exit ' + str(result.returncode))
        return json.loads((out / (name + '.json')).read_text()) if (out / (name + '.json')).exists() else None
    try:
        _, read_url = start('read-business.sqlite')
        for name, extra in [('read', []), ('rule', ['--controller', 'rule'])]:
            trace = cli(read_url, name, extra=extra)
            cases.append({'case': name, 'controller': trace['controller'], 'oracle': check(trace), 'attempts': trace['attempts']})
        process, url = start('business.sqlite', 'commit-drop')
        cli(url, 'crashed', checkpoint='client', extra=['--write-demo', '--crash', 'after-unknown'], expected=72)
        process.wait(timeout=5)
        with sqlite3.connect(out / 'client.sqlite') as db:
            snapshot = json.loads(db.execute('SELECT body FROM checkpoint').fetchone()[0])
        (out / 'unknown-checkpoint.json').write_text(json.dumps(snapshot, ensure_ascii=False, indent=2), encoding='utf-8')
        with sqlite3.connect(out / 'business.sqlite') as db:
            before = db.execute('SELECT COUNT(*) FROM effects').fetchone()[0]
        if process.returncode != 82 or snapshot['status'] != 'unknown' or before != 1:
            raise RuntimeError('commit_drop_independent_expectation_failed')
        _, recovered_url = start('business.sqlite')
        recovered = cli(recovered_url, 'recovered', checkpoint='client', extra=['--write-demo'])
        cases.append({'case': 'commit-drop-restart-both', 'controller': 'fixture', 'service_exit': 82, 'client_exit': 72,
                      'effects_before_recovery': before, 'attempts': recovered['attempts'], 'oracle': check(recovered, out / 'business.sqlite')})
        _, replay_url = start('replay-business.sqlite')
        replayed = cli(replay_url, 'replay', extra=['--write-demo', '--controller', 'replay', '--recording', str(out / 'recovered.json')])
        cases.append({'case': 'recorded-response-execution-replay', 'controller': 'replay',
                      'raw_responses_equal': [x['raw'] for x in recovered['responses']] == [x['raw'] for x in replayed['responses']],
                      'observations_equal': recovered['observations'] == replayed['observations'], 'oracle': check(replayed, out / 'replay-business.sqlite')})
        report = {'schema': 'harness-report-v1', 'python': platform.python_version(), 'sqlite': sqlite3.sqlite_version,
                  'task': 'demo-001', 'environment': 'synthetic-catalog-v1', 'external_model_calls': 0,
                  'controller_scope': 'fixture/rule/replay only; not LLM evaluation', 'cases': cases,
                  'all_oracles_passed': all(x['oracle']['passed'] for x in cases),
                  'not_verified': ['real model/provider compatibility', 'power loss or disk corruption', 'distributed replicas', 'reader learning outcomes']}
        (out / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0 if report['all_oracles_passed'] else 2
    finally:
        for child in children:
            if child.poll() is None:
                child.terminate()
            child.wait(timeout=5)
            if child.stderr:
                child.stderr.close()


if __name__ == '__main__':
    raise SystemExit(main())
