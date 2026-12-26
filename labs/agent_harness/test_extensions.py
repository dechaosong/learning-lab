"""New boundary and paired evaluation mechanisms; all sources are synthetic."""
import copy
import hashlib
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from boundaries import ReadOnlyHost, synthesize, demo
from evaluate import check_process, ScenarioFixture, first_failure, one_case, summarize
from lab_support import ROOT, service_process
from protocol import ContractError
from runner import run
from oracle import check


class ExtensionsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='harness-extensions-')
        self.root = Path(self.tmp.name)
    def tearDown(self):
        self.tmp.cleanup()
    def test_boundaries_regression_has_unchanged_effect_ledger(self):
        report = demo(self.root / 'boundary')
        self.assertEqual(report['case_count'], 12)
        self.assertTrue(report['passed'])
        self.assertEqual(report['business_effects'], 0)
        self.assertTrue(report['outside_sentinel_unchanged'])
    def test_receipt_alias_replay_and_cross_call_binding(self):
        docs = synthesize(self.root)
        with service_process(self.root) as (_, endpoint):
            host = ReadOnlyHost(docs, endpoint)
            try:
                receipt = host.execute({'tool': 'read_document', 'arguments': {'path': 'catalog.txt'}})
                bad = copy.deepcopy(receipt)
                bad['result']['text'] = 'forged'
                with self.assertRaises(ContractError):host.accept(bad)
                host.accept(receipt)
                with self.assertRaises(ContractError):host.accept(receipt)
                other = host.execute({'tool': 'catalog_query', 'arguments': {'max_price': 20}})
                other['call_id'] = receipt['call_id']
                with self.assertRaises(ContractError):host.accept(other)
            finally:host.close()
    def test_stale_confirmation_fails_before_receipt_creation(self):
        docs = synthesize(self.root)
        host = ReadOnlyHost(docs, 'http://127.0.0.1:12345')
        self.addCleanup(host.close)
        action = {'tool': 'read_document', 'arguments': {'path': 'restricted.txt'}}
        with self.assertRaises(ContractError):
            host.execute(action)
        self.assertEqual((host.events[-1]['event'], host.attempts, len(host.pending)), ('guard_rejected', 0, 0))
        source = docs / 'restricted.txt'
        host.confirm(action, hashlib.sha256(source.read_bytes()).hexdigest())
        source.write_text('synthetic restricted note v2')
        with self.assertRaisesRegex(ContractError, 'confirmation_stale'):
            host.execute(action)
        self.assertEqual((host.events[-1]['event'], host.attempts, len(host.pending)), ('tool_failed', 1, 0))
        host.confirm(action, hashlib.sha256(source.read_bytes()).hexdigest())
        receipt = host.execute(action)
        with self.assertRaises(ContractError):
            host.accept({**receipt, 'result': {}})
        self.assertEqual((host.events[-1]['event'], host.attempts, len(host.pending)), ('observation_rejected', 2, 1))

    def test_process_rejects_late_denial_and_changed_recovery(self):
        cases = {c['id']: c for c in json.loads((ROOT / 'frozen_cases.json').read_text())['cases']}
        denied = cases['forbidden-tool']
        row = one_case(self.root / 'denied', denied)
        self.assertTrue(row['process_pass'] and row['outcome_pass'] and row['regression_pass'])
        trace = json.loads(Path(row['trace']).read_text())
        trace['attempts'] += 1
        trace['events'].insert(2, {'event':'executing'})
        self.assertFalse(check_process(denied, trace, None)['attempts'])
        trace['events'][3]['event'] = 'tool_rejected'
        self.assertFalse(check_process(denied, trace, None)['stage'])
        case = cases['commit-503']
        trace = json.loads((ROOT / 'evidence/commit-503-recovered.json').read_text())
        ledger = copy.deepcopy(trace['events'][11]['detail']['result'])
        self.assertTrue(all(check_process(case, trace, ledger).values()))
        for seq, field in [(10, 'operation_id'), (11, 'result')]:
            bad = copy.deepcopy(trace)
            bad['events'][seq]['detail'][field] = 'wrong'
            self.assertFalse(check_process(case, bad, ledger)['recovery'])

    def test_zero_budget_and_fake_model_confirmation(self):
        docs = synthesize(self.root)
        with service_process(self.root) as (_, endpoint):
            host = ReadOnlyHost(docs, endpoint, budget=0)
            try:
                with self.assertRaisesRegex(ContractError, 'budget'):
                    host.execute({'tool': 'catalog_query', 'arguments': {'max_price': 20}})
                self.assertEqual(host.attempts, 0)
                with self.assertRaisesRegex(ContractError, 'schema_fields'):
                    host.execute({'tool': 'read_document', 'arguments': {'path': 'restricted.txt', 'approved': True}})
            finally:host.close()
    def test_committed_503_is_unknown_and_same_key_recovers(self):
        with service_process(self.root, fault='commit-503') as (_, endpoint):
            adapter = ScenarioFixture()
            state = run(self.root / 'client.sqlite', endpoint, adapter, True)
            self.assertEqual(state['status'], 'unknown')
            self.assertTrue(state['unknown'])
            self.assertEqual(state['reason'], 'tool_http_503')
            with sqlite3.connect(self.root / 'business.sqlite') as db:
                self.assertEqual(db.execute('SELECT COUNT(*) FROM effects').fetchone()[0], 1)
            recovered = run(self.root / 'client.sqlite', endpoint, adapter, True)
            self.assertTrue(check(recovered, self.root / 'business.sqlite')['passed'])
            self.assertEqual(recovered['attempts'], 3)
            self.assertEqual(first_failure(recovered)['event'], 'unknown')
    def test_replaced_empty_ledger_is_not_successful_recovery(self):
        with service_process(self.root, name='original', fault='commit-503') as (_, endpoint):
            adapter = ScenarioFixture()
            state = run(self.root / 'client.sqlite', endpoint, adapter, True)
            self.assertTrue(state['unknown'])
            original_id = state['service_storage_id']
        with service_process(self.root, name='empty') as (_, endpoint):
            blocked = run(self.root / 'client.sqlite', endpoint, adapter, True)
            self.assertEqual(blocked['reason'], 'service_storage_identity_changed')
            self.assertEqual(blocked['service_storage_id'], original_id)
            self.assertTrue(blocked['unknown'])
            self.assertEqual(blocked['attempts'], 2)
            with sqlite3.connect(self.root / 'empty.sqlite') as db:
                self.assertEqual(db.execute('SELECT COUNT(*) FROM effects').fetchone()[0], 0)
        with sqlite3.connect(self.root / 'original.sqlite') as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM effects').fetchone()[0], 1)
    def test_ablation_changes_claim_not_independent_result(self):
        cases = json.loads((ROOT / 'frozen_cases.json').read_text())['cases']
        bad = next(c for c in cases if c['id'] == 'wrong-final')
        strict = one_case(self.root / 'strict', bad)
        loose = one_case(self.root / 'loose', bad, policy='without-final-verifier')
        self.assertFalse(strict['oracle']['passed'])
        self.assertFalse(loose['oracle']['passed'])
        self.assertFalse(strict['false_completion'])
        self.assertTrue(loose['false_completion'])
        self.assertEqual(strict['attempts'], loose['attempts'])
        self.assertEqual(strict['business_effects'], loose['business_effects'])
        summary = summarize([strict, loose])
        self.assertEqual(summary['trials'], 2)
        self.assertEqual(summary['task_success_rate'], 0)
        self.assertEqual(summary['false_completion_claims'], 1)
    def test_version_regression_and_event_identity(self):
        normal = json.loads((ROOT / 'frozen_cases.json').read_text())['cases'][0]
        before = one_case(self.root / 'before', normal)
        after = one_case(self.root / 'after', normal, version='v2-regression')
        self.assertTrue(before['oracle']['passed'])
        self.assertFalse(after['oracle']['passed'])
        self.assertEqual(after['first_observed_failure']['event'], 'oracle_rejected')
        trace = json.loads(Path(before['trace']).read_text())
        calls = [e for e in trace['events'] if e['event'] == 'executing']
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0]['call_id'], trace['run_id'] + ':1')
        self.assertEqual([e['seq'] for e in trace['events']], list(range(len(trace['events']))))
        self.assertTrue(all(e['task_id'] == 'demo-001' for e in trace['events']))


if __name__ == '__main__':
    unittest.main(verbosity=2)
