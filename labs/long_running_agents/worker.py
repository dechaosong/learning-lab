"""Finite synthetic work with durable artifacts; no model, shell tool, or external I/O."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import stat
import sys

VERSION = 'long-work-v1'
TASK = 'long-demo-001'
STEPS = ['extract.json', 'summary.json', 'delivery.json']
SOURCE = {'version': 'reports-v1', 'rows': [{'id': 'A', 'amount': 12, 'include': True}, {'id': 'B', 'amount': 18, 'include': True}, {'id': 'C', 'amount': 20, 'include': True}, {'id': 'D', 'amount': 30, 'include': False}]}


def packed(data):
    return json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode('utf-8')


def digest(data):
    return hashlib.sha256(data).hexdigest()


def path(root, name):
    p = root / name
    if p.exists() or p.is_symlink():
        if not stat.S_ISREG(p.lstat().st_mode):
            raise ValueError('non_regular_lab_file: ' + name)
    return p


def atomic_write(root, name, data):
    p, temp = path(root, name), path(root, name + '.tmp')
    with open(temp, 'wb') as f:
        f.write(data); f.flush(); os.fsync(f.fileno())
    os.replace(temp, p)


def initialize(root):
    root = Path(root)
    root.mkdir(parents=True, exist_ok=False)
    atomic_write(root, 'marker.json', packed({'schema': VERSION, 'task': TASK}))
    atomic_write(root, 'source.json', packed(SOURCE))
    baseline = {'schema': VERSION, 'task': TASK, 'source_sha256': digest(packed(SOURCE)),
                'worker_sha256': digest(Path(__file__).read_bytes()), 'milestones': STEPS,
                'constraint': 'include=true; count=3; sum(amount)=50; final review independent'}
    atomic_write(root, 'baseline.json', packed(baseline))
    with sqlite3.connect(root / 'artifacts.sqlite') as db:
        db.execute('PRAGMA synchronous=FULL')
        db.execute('CREATE TABLE artifacts (name TEXT PRIMARY KEY, sha256 TEXT NOT NULL, body BLOB NOT NULL)')
    handoff(root, [])
    return baseline


def handoff(root, rows):
    record = {'schema': VERSION, 'task': TASK, 'baseline_sha256': digest(path(root, 'baseline.json').read_bytes()),
              'completed': [{'name': name, 'sha256': sha} for name, sha, _ in rows],
              'pending': [name for name in STEPS if name not in {r[0] for r in rows}],
              'unresolved': [], 'next_action': 'Verify baseline and existing artifacts; continue the first pending milestone; run independent oracle at the end.'}
    atomic_write(root, 'handoff.json', packed(record))


def validate_root(root):
    if root.is_symlink() or not root.is_dir():
        raise ValueError('invalid_lab_root')
    if json.loads(path(root, 'marker.json').read_bytes()) != {'schema': VERSION, 'task': TASK}:
        raise ValueError('not_this_synthetic_lab')
    baseline = json.loads(path(root, 'baseline.json').read_bytes())
    if baseline.get('schema') != VERSION or baseline.get('task') != TASK or baseline.get('milestones') != STEPS:
        raise ValueError('baseline_contract_changed')
    if baseline['source_sha256'] != digest(path(root, 'source.json').read_bytes()):
        raise ValueError('source_drift')
    if baseline['worker_sha256'] != digest(Path(__file__).read_bytes()):
        raise ValueError('worker_version_drift')
    path(root, 'artifacts.sqlite')
    return baseline


def recover_files(root, rows, events):
    known = {r[0]: r[1] for r in rows}
    h = json.loads(path(root, 'handoff.json').read_bytes())
    if h.get('task') != TASK or h.get('schema') != VERSION or h.get('baseline_sha256') != digest(path(root, 'baseline.json').read_bytes()):
        raise ValueError('handoff_identity_changed')
    if not isinstance(h.get('completed'), list):
        raise ValueError('handoff_schema')
    for claim in h['completed']:
        if known.get(claim.get('name')) != claim.get('sha256') or claim.get('name') not in known:
            raise ValueError('handoff_claim_not_in_ledger')
    for name, sha, body in rows:
        if name not in STEPS or digest(body) != sha:
            raise ValueError('ledger_artifact_invalid')
        output = path(root, name)
        if output.exists():
            if digest(output.read_bytes()) != sha:
                raise ValueError('artifact_drift: ' + name)
        else:
            atomic_write(root, name, body)
            events.append({'event': 'materialized_from_ledger', 'name': name})
    if len(h['completed']) != len(rows):
        events.append({'event': 'stale_handoff_reconciled', 'claimed': len(h['completed']), 'durable': len(rows)})


def make_artifact(root, name):
    if name == 'extract.json':
        source = json.loads(path(root, 'source.json').read_bytes())
        return {'source_version': source['version'], 'items': [{'id': r['id'], 'amount': r['amount']} for r in source['rows'] if r['include']]}
    if name == 'summary.json':
        rows = json.loads(path(root, 'extract.json').read_bytes())['items']
        return {'item_ids': [r['id'] for r in rows], 'count': len(rows), 'total': sum(r['amount'] for r in rows)}
    return {'task_id': TASK, 'status': 'ready_for_review', 'files': {n: digest(path(root, n).read_bytes()) for n in STEPS[:2]}}


def run(root, limit=3, crash='none'):
    root = Path(root)
    validate_root(root)
    events = []
    with sqlite3.connect(root / 'artifacts.sqlite') as db:
        db.execute('PRAGMA synchronous=FULL')
        rows = db.execute('SELECT name,sha256,body FROM artifacts ORDER BY rowid').fetchall()
        if [r[0] for r in rows] != STEPS[:len(rows)]:
            raise ValueError('milestone_order_invalid')
        recover_files(root, rows, events)
        added = 0
        for name in STEPS[len(rows):]:
            if added >= limit:
                break
            if path(root, name).exists():
                raise ValueError('untracked_artifact: ' + name)
            body = packed(make_artifact(root, name))
            sha = digest(body)
            # Artifact bytes and their unique publication identity are one durable transaction.
            with db:
                db.execute('INSERT INTO artifacts VALUES (?,?,?)', (name, sha, body))
            events.append({'event': 'artifact_committed', 'name': name, 'sha256': sha})
            if crash == 'after-ledger':
                os._exit(75)
            atomic_write(root, name, body)
            added += 1
            rows = db.execute('SELECT name,sha256,body FROM artifacts ORDER BY rowid').fetchall()
            handoff(root, rows)
            if crash == 'after-handoff':
                os._exit(76)
        handoff(root, rows)
    return {'schema': VERSION, 'task': TASK, 'pid': os.getpid(), 'new_artifacts': added,
            'durable_publications': len(rows), 'events': events, 'status': 'ready_for_review' if len(rows) == 3 else 'partial',
            'next_action': 'Run independent oracle' if len(rows) == 3 else 'Continue from handoff'}


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('command', choices=['init', 'run'])
    p.add_argument('--root', required=True)
    p.add_argument('--limit', type=int, choices=[1, 2, 3], default=3)
    p.add_argument('--crash', choices=['none', 'after-ledger', 'after-handoff'], default='none')
    a = p.parse_args()
    try:
        result = initialize(a.root) if a.command == 'init' else run(a.root, a.limit, a.crash)
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except (ValueError, KeyError, OSError, sqlite3.Error) as exc:
        print(json.dumps({'status': 'blocked', 'reason': str(exc), 'pid': os.getpid()}))
        sys.exit(2)
