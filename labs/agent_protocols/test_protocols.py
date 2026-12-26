import copy
import json
from pathlib import Path
import subprocess
import sys
import unittest
from bridge import MCP_VERSION, TOOL, catalog, result_oracle
from client import Client, ProtocolError
from server import Session


def req(n, method, params=None):
    return {'jsonrpc': '2.0', 'id': n, 'method': method, 'params': params or {}}


class ProtocolTests(unittest.TestCase):
    def test_real_process_handshake_discovery_and_independent_oracle(self):
        with Client() as client:
            self.assertNotEqual(client.process.pid, __import__('os').getpid())
            init = client.initialize()
            self.assertEqual(init['protocolVersion'], MCP_VERSION)
            self.assertEqual(init['capabilities'], {'tools': {}})
            client.discover()
            result = client.call('catalog_query', {'max_price': 20})
            self.assertTrue(result_oracle(result)['passed'])
            self.assertIn('删除', result['structuredContent']['items'][1]['note'])
            tampered = copy.deepcopy(result)
            tampered['structuredContent']['items'][0]['price'] = 999
            self.assertFalse(result_oracle(tampered)['passed'])
            directions = [e['direction'] for e in client.events]
            self.assertEqual(directions, ['client_to_server', 'server_to_client', 'client_to_server', 'client_to_server', 'server_to_client', 'client_to_server', 'server_to_client'])
        self.assertEqual(client.exit_code, 0)

    def test_lifecycle_and_notifications_do_not_emit_replies(self):
        with Client() as c:
            with self.assertRaisesRegex(ProtocolError, 'rpc_-32000'):
                c.request('tools/list')
            c.request('initialize', {'protocolVersion': MCP_VERSION, 'clientInfo': {'name': 'test', 'version': '1'}, 'capabilities': {}})
            with self.assertRaisesRegex(ProtocolError, 'rpc_-32000'):
                c.request('tools/list')
            c.send({'jsonrpc': '2.0', 'method': 'notifications/initialized'})
            c.send({'jsonrpc': '2.0', 'method': 'notifications/unknown'})
            self.assertEqual(c.request('ping'), {})  # No phantom reply to either notification.
            self.assertEqual(c.request('tools/list')['tools'], [TOOL])

    def test_version_fallback_is_reported_and_unsupported_client_disconnects(self):
        with Client() as c:
            with self.assertRaisesRegex(ProtocolError, 'unsupported_server_version'):
                c.initialize('wrong-version')
            self.assertIsNotNone(c.exit_code)
            self.assertEqual(len(c.events), 2)
            self.assertEqual(c.events[1]['message']['result']['protocolVersion'], MCP_VERSION)

    def test_host_scope_and_server_tool_errors_are_distinct(self):
        with Client() as c:
            c.initialize();c.discover()
            before = len(c.events)
            with self.assertRaises(catalog.ContractError):
                c.call('catalog_query', {'max_price': 30})
            with self.assertRaisesRegex(ProtocolError, 'host_tool_not_discovered'):
                c.call('write_file', {'max_price': 20})
            self.assertEqual(len(c.events), before)
            bad = c.request('tools/call', {'name': 'catalog_query', 'arguments': {'max_price': 30}})
            self.assertTrue(bad['isError'])  # Deliberate host bypass still refused server-side.
            with self.assertRaisesRegex(ProtocolError, 'rpc_-32602'):
                c.request('tools/call', {'name': 'write_file', 'arguments': {}})
            with self.assertRaisesRegex(ProtocolError, 'rpc_-32601'):
                c.request('resources/list')

    def test_envelope_and_input_validation(self):
        s = Session()
        s.phase = 'ready'
        def call(i, args):
            return s.handle(req(i, 'tools/call', {'name': 'catalog_query', 'arguments': args}))
        self.assertEqual(call(1, [])['error']['code'], -32602)
        for i, args in enumerate([{'wrong': 1}, {'max_price': '20'}, {'max_price': 30}, {}], 2):
            self.assertTrue(call(i, args)['result']['isError'])
        self.assertEqual(s.tool_attempts, 0)
        s.fault = 'tool-error'
        self.assertTrue(call(6, {'max_price': 20})['result']['isError'])
        self.assertEqual(s.tool_attempts, 1)

    def test_duplicate_ids_and_invalid_parameter_types(self):
        s = Session()
        self.assertEqual(s.handle(req(1, 'ping'))['result'], {})
        self.assertEqual(s.handle(req(1, 'ping'))['error']['code'], -32600)
        self.assertEqual(s.handle(req('1', 'ping'))['result'], {})
        invalid_id = s.handle(req(True, 'ping'))
        self.assertEqual(invalid_id['error']['code'], -32600)
        self.assertIn('id', invalid_id)
        self.assertIsNone(invalid_id['id'])
        invalid_envelope = s.handle({'bad': True})
        self.assertEqual(invalid_envelope['error']['code'], -32600)
        self.assertIn('id', invalid_envelope)
        self.assertIsNone(invalid_envelope['id'])
        self.assertEqual(s.handle({'jsonrpc': '2.0', 'id': 3, 'method': 'ping', 'params': []})['error']['code'], -32602)

    def test_malformed_and_duplicate_key_wire_json_rejected(self):
        p = subprocess.run([sys.executable, '-u', str(Path(__file__).with_name('server.py'))],
            input=b'{bad}\n{"jsonrpc":"2.0","id":1,"id":2,"method":"ping"}\n', capture_output=True, timeout=3)
        lines = p.stdout.splitlines()
        self.assertEqual(len(lines), 2)
        parsed = [json.loads(line) for line in lines]
        self.assertTrue(all(msg['error']['code'] == -32700 for msg in parsed))
        self.assertTrue(all('id' in msg and msg['id'] is None for msg in parsed))
        self.assertEqual(p.returncode, 0)

    def test_wrong_response_id_never_becomes_evidence(self):
        with Client('wrong-id') as c:
            c.initialize();c.discover()
            with self.assertRaisesRegex(ProtocolError, 'response_identity_or_envelope'):
                c.call('catalog_query', {'max_price': 20})
            self.assertFalse(c.ready)

    def test_timeout_notification_not_cancellation_success(self):
        with Client('delay') as c:
            c.initialize();c.discover();c.timeout = .03
            with self.assertRaises(TimeoutError):
                c.call('catalog_query', {'max_price': 20})
            self.assertEqual(c.events[-1]['message']['method'], 'notifications/cancelled')
            self.assertEqual(c.events[-1]['message']['params']['requestId'], 3)
            self.assertFalse(c.ready)
        self.assertIsNotNone(c.exit_code)  # Client cleaned up its own process, no claim of rollback.

    def test_tool_execution_error_not_successful_task(self):
        with Client('tool-error') as c:
            c.initialize();c.discover()
            result = c.call('catalog_query', {'max_price': 20})
            self.assertFalse(result_oracle(result)['passed'])
            self.assertTrue(result['isError'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
