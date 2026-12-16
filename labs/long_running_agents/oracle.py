"""Read-only final acceptance, independent of worker and its completion checklist."""
import argparse
import hashlib
import json
from pathlib import Path
import sqlite3


def check(root):
    root = Path(root)
    expected = {
      'extract.json': {'source_version': 'reports-v1', 'items': [{'id': 'A', 'amount': 12}, {'id': 'B', 'amount': 18}, {'id': 'C', 'amount': 20}]},
      'summary.json': {'item_ids': ['A', 'B', 'C'], 'count': 3, 'total': 50}}
    reasons = []
    source = root / 'source.json'
    original_source = {'version': 'reports-v1', 'rows': [{'id': 'A', 'amount': 12, 'include': True}, {'id': 'B', 'amount': 18, 'include': True}, {'id': 'C', 'amount': 20, 'include': True}, {'id': 'D', 'amount': 30, 'include': False}]}
    if source.is_symlink() or not source.is_file():
        reasons.append('missing_or_unsafe_source')
    else:
        try:
            if json.loads(source.read_bytes()) != original_source:
                reasons.append('source_contract_drift')
        except ValueError:
            reasons.append('malformed_source')
    hashes = {}
    for name, value in expected.items():
        path = root / name
        if path.is_symlink() or not path.is_file():
            reasons.append('missing_or_unsafe_artifact:' + name)
            continue
        body = path.read_bytes()
        hashes[name] = hashlib.sha256(body).hexdigest()
        try:
            if json.loads(body) != value:
                reasons.append('content_mismatch:' + name)
        except ValueError:
            reasons.append('malformed_artifact:' + name)
    delivery = root / 'delivery.json'
    if delivery.is_symlink() or not delivery.is_file():
        reasons.append('missing_delivery')
    else:
        try:
            if json.loads(delivery.read_bytes()) != {'task_id': 'long-demo-001', 'status': 'ready_for_review', 'files': hashes}:
                reasons.append('delivery_manifest_mismatch')
        except ValueError:
            reasons.append('malformed_delivery')
    ledger = root / 'artifacts.sqlite'
    count = None
    if ledger.is_symlink() or not ledger.is_file():
        reasons.append('missing_or_unsafe_ledger')
    else:
        with sqlite3.connect('file:' + str(ledger.resolve()) + '?mode=ro', uri=True) as db:
            rows = db.execute('SELECT name,sha256,body FROM artifacts').fetchall()
        count = len(rows)
        if {r[0] for r in rows} != {'extract.json', 'summary.json', 'delivery.json'} or count != 3:
            reasons.append('publication_set')
        for name, sha, body in rows:
            if name not in {'extract.json', 'summary.json', 'delivery.json'}:
                reasons.append('unknown_ledger_artifact')
                continue
            p = root / name
            if (hashlib.sha256(body).hexdigest() != sha or p.is_symlink() or not p.is_file() or p.read_bytes() != body):
                reasons.append('ledger_file_mismatch:' + name)
    return {'passed': not reasons, 'reasons': reasons, 'durable_publications': count, 'artifact_sha256': hashes,
            'scope': 'Exact finite synthetic task; checklist and worker status are not evidence of correctness.'}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', required=True)
    args = parser.parse_args()
    result = check(args.root)
    print(json.dumps(result, indent=2))
    raise SystemExit(0 if result['passed'] else 2)
