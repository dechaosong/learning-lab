"""Run real stdio child-process exchanges against fixed synthetic data."""
import argparse
import hashlib
import json
from pathlib import Path
import platform
from bridge import MCP_VERSION, SOURCE, catalog, query, result_oracle
from client import Client, ProtocolError


def demo(output):
    output = Path(output)
    output.mkdir(parents=True, exist_ok=False)
    rows = []
    with Client() as client:
        initialized = client.initialize()
        discovered = client.discover()
        result = client.call('catalog_query', {'max_price': 20})
        direct = query({'max_price': 20})
        oracle = result_oracle(result)
        events = client.events
    (output / 'normal-trace.json').write_text(json.dumps({'schema': 'mcp-stdio-trace-v1', 'events': events}, ensure_ascii=False, indent=2)+'\n')
    rows.append({'case': 'normal', 'oracle': oracle, 'direct_result_equal': direct == result['structuredContent'],
                 'server_exit': client.exit_code, 'protocol_version': initialized['protocolVersion'],
                 'discovered_names': [x['name'] for x in discovered['tools']]})
    for fault in ('tool-error', 'wrong-id', 'delay'):
        with Client(fault, timeout=2) as client:
            client.initialize()
            client.discover()
            client.timeout = .05 if fault == 'delay' else 2
            try:
                outcome = client.call('catalog_query', {'max_price': 20})
                reason = 'tool_execution_error' if outcome.get('isError') else 'unexpected_success'
            except (ProtocolError, TimeoutError) as exc:
                reason = str(exc)
        rows.append({'case': fault, 'reason': reason, 'server_exit': client.exit_code,
                     'passed': reason == {'tool-error': 'tool_execution_error', 'wrong-id': 'response_identity_or_envelope', 'delay': 'stdio_response_timeout'}[fault]})
        (output / (fault+'-trace.json')).write_text(json.dumps({'schema': 'mcp-stdio-trace-v1', 'events': client.events}, ensure_ascii=False, indent=2)+'\n')
    with Client() as client:
        try:
            client.initialize('unsupported-teaching-version')
        except ProtocolError as exc:
            reason = str(exc)
    rows.append({'case': 'version-mismatch', 'reason': reason, 'passed': reason == 'unsupported_server_version', 'server_exit': client.exit_code})
    (output / 'version-trace.json').write_text(json.dumps({'schema': 'mcp-stdio-trace-v1', 'events': client.events}, indent=2)+'\n')
    files = [Path(__file__), Path(__file__).with_name('bridge.py'), Path(__file__).with_name('server.py'), Path(__file__).with_name('client.py'), SOURCE]
    report = {'schema': 'mcp-local-report-v1', 'python': platform.python_version(), 'protocol_version': MCP_VERSION,
              'scope': 'Real local stdio subprocess; fixed teaching subset only; no external SDK conformance test.',
              'external_network_calls': 0, 'model_calls': 0, 'business_write_tools_exposed': 0,
              'case_count': len(rows), 'cases': rows,
              'source_hashes': {('agent_harness/protocol.py' if p == SOURCE else p.name): hashlib.sha256(p.read_bytes()).hexdigest() for p in files},
              'all_expected': oracle['passed'] and rows[0]['direct_result_equal'] and all(x['passed'] for x in rows[1:]),
              'not_implemented': ['general JSON Schema interpreter', 'HTTP transport and authentication', 'resources/prompts', 'server-initiated requests', 'concurrent requests', 'task augmentation', 'A2A wire transport', 'persistent recovery']}
    (output / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n')
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    print(json.dumps(demo(args.output), ensure_ascii=False, indent=2))
