"""Wrap only the existing synthetic read-only query; no server/database imports."""
import importlib.util
from pathlib import Path

SOURCE = Path(__file__).resolve().parents[1] / 'agent_harness' / 'protocol.py'
spec = importlib.util.spec_from_file_location('teaching_catalog_contract', SOURCE)
catalog = importlib.util.module_from_spec(spec)
spec.loader.exec_module(catalog)

MCP_VERSION = '2025-11-25'
TOOL = {
    'name': 'catalog_query',
    'description': 'Read the fixed synthetic catalog for task demo-001. No writes.',
    'inputSchema': {'type': 'object', 'properties': {'max_price': {'type': 'integer', 'const': 20}},
                    'required': ['max_price'], 'additionalProperties': False},
    'annotations': {'readOnlyHint': True},
}


def query(arguments):
    action = catalog.validate({'tool': 'query', 'arguments': arguments}, catalog.TASK)
    return catalog.query(action['arguments']['max_price'])


def result_oracle(result):
    """Independent task expectations; not equality with another call to query()."""
    if not isinstance(result, dict) or result.get('isError') is not False:
        return {'passed': False, 'reason': 'tool_result_error'}
    data = result.get('structuredContent', {})
    try:
        text = catalog.parse_json(result['content'][0]['text'])
        rows = data['items']
        passed = (text == data and data['catalog_version'] == 'synthetic-catalog-v1'
                  and len(rows) == 3 and {r['id']: r['price'] for r in rows} == {'A': 12, 'B': 18, 'C': 20}
                  and all(r['available'] is True for r in rows))
    except (KeyError, TypeError, ValueError):
        passed = False
    return {'passed': passed, 'reason': 'verified' if passed else 'task_or_evidence_mismatch'}
