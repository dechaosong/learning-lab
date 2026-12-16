"""Independent outcome checks. No controller, proposal generator or success string used."""
import argparse
import json
import sqlite3
from pathlib import Path


def check(trace, ledger=None):
    reasons = []
    # Frozen task oracle independently states the result set and evidence constraints.
    expected = {'A', 'B', 'C'}
    final = trace.get('final') or {}
    if final.get('catalog_version') != 'synthetic-catalog-v1':
        reasons.append('final_catalog_version')
    items = final.get('items', [])
    if not isinstance(items, list) or len(items) != 3 or set(items) != expected:
        reasons.append('final_items')
    evidence = [x for x in trace.get('observations', []) if x.get('tool') == 'query']
    if not evidence or evidence[0].get('result', {}).get('catalog_version') != 'synthetic-catalog-v1':
        reasons.append('missing_versioned_evidence')
    else:
        rows = {x['id']: x for x in evidence[0]['result'].get('items', [])}
        if any(k not in rows or rows[k].get('price', 999) > 20 or rows[k].get('available') is not True for k in expected):
            reasons.append('evidence_constraint')
    if trace.get('unknown'):
        reasons.append('unresolved_unknown')
    effects = None
    if trace.get('write'):
        if ledger is None:
            reasons.append('ledger_required')
        else:
            db = sqlite3.connect('file:' + str(Path(ledger).resolve()) + '?mode=ro', uri=True)
            try:
                rows = db.execute('SELECT e.key,e.items,o.args,o.result,o.task_id FROM effects e LEFT JOIN operations o ON e.key=o.key').fetchall()
                effects = len(rows)
                if effects != 1:
                    reasons.append('effect_count')
                else:
                    key, effect_items, args, receipt, task_id = rows[0]
                    if key != 'demo-001:submit' or task_id != 'demo-001' or set(json.loads(effect_items)) != expected:
                        reasons.append('ledger_identity_or_items')
                    if set(json.loads(args)['items']) != expected or json.loads(receipt)['items'] != json.loads(effect_items) or json.loads(receipt)['operation_id'] != key:
                        reasons.append('receipt_effect_mismatch')
            finally:
                db.close()
    return {'passed': not reasons, 'reasons': reasons, 'business_effects': effects}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--trace', required=True)
    p.add_argument('--ledger')
    a = p.parse_args()
    print(json.dumps(check(json.loads(Path(a.trace).read_text()), a.ledger), ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
