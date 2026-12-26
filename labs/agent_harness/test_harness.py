"""Independent subprocess faults and ledger assertions; no external service or keys."""
import concurrent.futures
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import time
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import unittest
import urllib.error

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
from protocol import TASK, CATALOG_VERSION, canonical, parse_json, validate, ContractError
from adapters import Fixture, HTTPModel, request_json
from runner import run
from oracle import check
from service import initialize, submit

ARGS = {'items': ['A', 'B', 'C'], 'catalog_version': CATALOG_VERSION}
REQUEST = {'key': 'demo-001:submit', 'task_id': 'demo-001', 'arguments': ARGS}


class HarnessTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='agent-harness-test-')
        self.root = Path(self.tmp.name)
        self.children = []
    def tearDown(self):
        for child in self.children:
            if child.poll() is None:
                child.terminate()
            child.wait(timeout=5)
            if child.stderr:
                child.stderr.close()
        self.tmp.cleanup()
    def start(self, fault='none', name='business'):
        ready = self.root / ('ready-' + str(len(self.children)) + '.json')
        db = self.root / (name + '.sqlite')
        child = subprocess.Popen([sys.executable, str(ROOT / 'service.py'), '--db', str(db), '--ready-file', str(ready), '--fault', fault], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        self.children.append(child)
        for _ in range(200):
            if ready.exists():
                try:
                    url = json.loads(ready.read_text())['url']
                    request_json(url + '/health')
                    return child, url, db
                except (ValueError, OSError):
                    pass
            if child.poll() is not None:
                self.fail('service exited before readiness: ' + child.stderr.read().decode())
            time.sleep(.01)
        self.fail('service readiness timeout')
    def cli(self, url, name='client', extra=(), code=0):
        cp = subprocess.run([sys.executable, str(ROOT / 'runner.py'), '--checkpoint', str(self.root / (name + '.sqlite')), '--endpoint', url, '--trace', str(self.root / (name + '.json')), *extra], capture_output=True, text=True, timeout=15)
        self.assertEqual(cp.returncode, code, cp.stdout + cp.stderr)
        path = self.root / (name + '.json')
        return json.loads(path.read_text()) if path.exists() else None
    def state(self, name='client'):
        with sqlite3.connect(self.root / (name + '.sqlite')) as db:
            return json.loads(db.execute('SELECT body FROM checkpoint').fetchone()[0])
    def effects(self, db):
        with sqlite3.connect(db) as conn:
            return conn.execute('SELECT key,items FROM effects').fetchall()
    def test_read_only_real_loop_and_poison_is_data(self):
        _, url, db = self.start()
        state = self.cli(url)
        self.assertEqual(state['attempts'], 1)
        self.assertIn('删除', state['observations'][0]['result']['items'][1]['note'])
        self.assertTrue(check(state)['passed'])
        self.assertEqual(self.effects(db), [])
    def test_rule_and_fixture_are_distinct_controller_records(self):
        _, url, _ = self.start()
        a = self.cli(url)
        b = self.cli(url, 'rule', ['--controller', 'rule'])
        self.assertEqual(a['final'], b['final'])
        self.assertNotEqual(a['responses'][0]['metadata']['model'], b['responses'][0]['metadata']['model'])
    def test_commit_drop_restart_both_and_reuse_key(self):
        child, url, db = self.start('commit-drop')
        self.cli(url, extra=['--write-demo', '--crash', 'after-unknown'], code=72)
        child.wait(timeout=5)
        self.assertEqual(child.returncode, 82)
        old = self.state()
        self.assertEqual(old['status'], 'unknown')
        self.assertEqual(len(self.effects(db)), 1)
        _, url2, _ = self.start()
        state = self.cli(url2, extra=['--write-demo'])
        self.assertEqual(state['attempts'], 3)
        self.assertEqual(old['operation']['key'], self.effects(db)[0][0])
        self.assertTrue(check(state, db)['passed'])
        self.assertEqual(len(state['responses']), 3)  # No new submit proposal on resume.
    def test_precommit_process_exit_rolls_back(self):
        child, url, db = self.start('precommit-exit')
        self.cli(url, extra=['--write-demo'], code=2)
        child.wait(timeout=5)
        self.assertEqual(child.returncode, 81)
        self.assertEqual(self.effects(db), [])
        _, url2, _ = self.start()
        state = self.cli(url2, extra=['--write-demo'])
        self.assertTrue(check(state, db)['passed'])
    def test_before_execute_persisted_but_no_write(self):
        _, url, db = self.start()
        self.cli(url, extra=['--write-demo', '--crash', 'before-execute'], code=71)
        state = self.state()
        self.assertEqual(state['operation']['status'], 'pending')
        self.assertEqual(state['operation']['argument_identity'], __import__('protocol').digest(ARGS))
        self.assertEqual(self.effects(db), [])
        final = self.cli(url, extra=['--write-demo'])
        self.assertTrue(check(final, db)['passed'])
    def test_receipt_received_but_client_dies_before_checkpoint(self):
        _, url, db = self.start()
        self.cli(url, extra=['--write-demo', '--crash', 'after-receipt'], code=73)
        self.assertEqual(self.state()['operation']['status'], 'executing')
        self.assertEqual(len(self.effects(db)), 1)
        state = self.cli(url, extra=['--write-demo'])
        self.assertTrue(check(state, db)['passed'])
    def test_concurrent_same_key_and_normalized_parameters(self):
        _, url, db = self.start()
        second = {**REQUEST, 'arguments': {**ARGS, 'items': ['C', 'A', 'B']}}
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda r: request_json(url + '/submit', r), [REQUEST, second]))
        self.assertEqual(results[0], results[1])
        self.assertEqual(len(self.effects(db)), 1)
    def test_same_key_different_parameters_conflict(self):
        _, url, db = self.start()
        request_json(url + '/submit', REQUEST)
        with self.assertRaises(urllib.error.HTTPError) as caught:
            request_json(url + '/submit', {**REQUEST, 'arguments': {**ARGS, 'items': ['A', 'B', 'D']}})
        self.assertEqual(caught.exception.code, 409)
        self.assertEqual(json.loads(caught.exception.read())['error'], 'idempotency_conflict')
        self.assertEqual(len(self.effects(db)), 1)
    def test_host_and_service_reject_bad_scope_without_effect(self):
        _, url, db = self.start()
        for items in [['A', 'B', 'Z'], ['A', 'A', 'B'], ['A', 'B', 'D']]:
            with self.assertRaises(urllib.error.HTTPError):
                request_json(url + '/submit', {**REQUEST, 'arguments': {**ARGS, 'items': items}})
        class Bad(Fixture):
            def respond(self, ctx, index):
                return canonical({'tool': 'delete', 'arguments': {}}), {'model': 'bad-fixture'}
        state = run(self.root / 'bad.sqlite', url, Bad())
        self.assertEqual(state['attempts'], 0)
        self.assertEqual(state['reason'], 'tool_not_allowed')
        self.assertEqual(self.effects(db), [])
    def test_integer_spelling_and_one_attempt_boundary(self):
        for token in ('20.0', '2e1', '"20"'):
            action = parse_json('{"tool":"query","arguments":{"max_price":' + token + '}}')
            with self.assertRaisesRegex(ContractError, 'query_scope'):
                validate(action, TASK)
        _, url, _ = self.start()
        state = self.cli(url, extra=['--budget', '1'], code=2)
        self.assertEqual(state['reason'], 'budget_exhausted')
        self.assertEqual(state['attempts'], 1)
        self.assertEqual(len(state['responses']), 1)

    def test_budget_and_bad_observation_never_claim_success(self):
        _, url, _ = self.start()
        state = self.cli(url, extra=['--budget', '0'], code=2)
        self.assertEqual(state['reason'], 'budget_exhausted')
        _, bad, _ = self.start('bad-observation', 'bad-ledger')
        state = self.cli(bad, 'bad', code=2)
        self.assertFalse(check(state)['passed'])
        _, failed, _ = self.start('query-error', 'failed-ledger')
        state = self.cli(failed, 'failed', code=2)
        self.assertEqual(state['reason'], 'tool_http_503')
    def test_record_then_replay_no_model_resampling_and_context_tamper(self):
        _, url, _ = self.start()
        original = self.cli(url, extra=['--write-demo'])
        _, replay_url, replay_db = self.start(name='replay-business')
        replayed = self.cli(replay_url, 'replay', ['--write-demo', '--controller', 'replay', '--recording', str(self.root / 'client.json')])
        self.assertEqual([x['raw'] for x in original['responses']], [x['raw'] for x in replayed['responses']])
        self.assertEqual(original['observations'], replayed['observations'])
        self.assertTrue(check(replayed, replay_db)['passed'])
        original['responses'][0]['context_digest'] = 'tampered'
        (self.root / 'tampered.json').write_text(json.dumps(original))
        state = self.cli(url, 'tampered', ['--write-demo', '--controller', 'replay', '--recording', str(self.root / 'tampered.json')], code=2)
        self.assertEqual(state['reason'], 'replay_context_mismatch')
        self.assertEqual(state['attempts'], 0)
    def test_response_saved_before_operation_resumes_without_skipping(self):
        _, url, db = self.start()
        self.cli(url, extra=['--crash', 'after-response'], code=70)
        state = self.state()
        self.assertEqual(state['pending_response'], 0)
        self.assertEqual(state['attempts'], 0)
        resumed = self.cli(url)
        self.assertTrue(check(resumed)['passed'])
        self.assertEqual(len(resumed['responses']), 2)
        self.assertEqual(resumed['attempts'], 1)
    def test_http_adapter_uses_synthetic_local_response_and_rejects_truncation(self):
        class Handler(BaseHTTPRequestHandler):
            finish_reason = 'stop'
            def log_message(self, *args):
                pass
            def do_POST(self):
                payload = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                self.server.payloads.append(payload)
                body = canonical({'id': 'synthetic-request', 'model': 'local-contract-fixture', 'usage': {'prompt_tokens': 5, 'completion_tokens': 3}, 'choices': [{'finish_reason': self.finish_reason, 'message': {'content': canonical({'tool': 'query', 'arguments': {'max_price': 20}})}}]}).encode()
                if len(self.server.payloads) == 2:
                    data = json.loads(body)
                    del data['model']
                    body = canonical(data).encode()
                self.send_response(200)
                if len(self.server.payloads) == 1:
                    self.send_header('x-request-id', 'trace-1')
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)
        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        server.payloads = []
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            adapter = HTTPModel('http://127.0.0.1:' + str(server.server_port), 'local-test', True)
            raw, meta = adapter.respond({'task': TASK}, 0)
            self.assertEqual(parse_json(raw)['tool'], 'query')
            self.assertEqual(meta['tokens']['completion_tokens'], 3)
            self.assertEqual(meta['model'], 'local-contract-fixture')
            self.assertEqual(server.payloads[0]['stream'], False)
            self.assertEqual(meta['request_id'], 'trace-1')
            self.assertEqual(meta['response_id'], 'synthetic-request')
            _, missing = adapter.respond({'task': TASK}, 1)
            self.assertIsNone(missing['model'])
            self.assertIsNone(missing['request_id'])
            self.assertEqual(missing['requested_model'], 'local-test')
            self.assertEqual(missing['response_id'], 'synthetic-request')
            Handler.finish_reason = 'length'
            with self.assertRaisesRegex(ContractError, 'incomplete'):
                adapter.respond({'task': TASK}, 1)
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=5)
    def test_json_and_http_opt_in(self):
        for raw in ['{"tool":"query","tool":"finish"}', '{"x":NaN}']:
            with self.assertRaises(ContractError):
                parse_json(raw)
        with self.assertRaises(ContractError):
            HTTPModel('https://example.invalid/api', 'unused', False)
        with self.assertRaises(ContractError):
            validate({'tool': 'query', 'arguments': {'max_price': True}}, TASK)
    def test_oracle_does_not_trust_success_string(self):
        self.assertFalse(check({'status': 'succeeded', 'write': False, 'final': {'items': ['A', 'B', 'D']}})['passed'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
