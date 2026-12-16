"""One task, one read tool, optional one synthetic write intent; persistent host loop."""
import argparse
import http.client
import json
import os
import sqlite3
import time
import urllib.error
import uuid
from pathlib import Path
from adapters import Fixture, Rule, Replay, HTTPModel, request_json
from protocol import VERSION, CATALOG_VERSION, TASK, canonical, digest, parse_json, validate, validate_observation, local_endpoint, ContractError
from oracle import check


class Store:
    def __init__(self, path):
        self.db = sqlite3.connect(path)
        self.db.execute('PRAGMA synchronous=FULL')
        self.db.execute('CREATE TABLE IF NOT EXISTS checkpoint (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL)')
    def load(self):
        row = self.db.execute('SELECT body FROM checkpoint WHERE id=1').fetchone()
        return parse_json(row[0]) if row else None
    def save(self, state, event, detail=None):
        state['events'].append({'schema': 'harness-event-v2', 'seq': len(state['events']), 'run_id': state.get('run_id'), 'task_id': state['task']['id'], 'call_id': state.get('current_call_id'), 'event': event, 'detail': detail})
        with self.db:
            self.db.execute('INSERT OR REPLACE INTO checkpoint VALUES (1,?)', (canonical(state),))


def context(state):
    return {'version': VERSION, 'task': state['task'], 'write': state['write'], 'observations': state['observations']}


def run(checkpoint, endpoint, adapter, write=False, budget=6, crash='none', final_verification=True):
    endpoint = local_endpoint(endpoint)
    adapter_config = getattr(adapter, 'config', {'name': adapter.name})
    store = Store(checkpoint)
    state = store.load()
    try:
        service = request_json(endpoint + '/health')
        if service.get('version') != VERSION or not isinstance(service.get('storage_id'), str):
            raise ContractError('service_identity_schema')
    except Exception:
        store.db.close()
        raise
    if state:
        if state['version'] != VERSION or state['catalog_version'] != CATALOG_VERSION or state['task'] != TASK:
            raise ContractError('checkpoint_version_or_task')
        if state['write'] != write or state['budget'] != budget or state['controller'] != adapter.name or state.get('adapter_config') != adapter_config or state.get('final_verification', True) != final_verification:
            raise ContractError('checkpoint_configuration_changed')
    else:
        state = {'version': VERSION, 'catalog_version': CATALOG_VERSION, 'task': TASK, 'service_storage_id': service['storage_id'], 'run_id': str(uuid.uuid4()), 'current_call_id': None,
                 'controller': adapter.name, 'adapter_config': adapter_config, 'final_verification': final_verification, 'write': write, 'budget': budget, 'attempts': 0,
                 'status': 'pending', 'reason': None, 'unknown': False, 'operation': None,
                 'responses': [], 'pending_response': None, 'observations': [], 'events': [], 'final': None}
        store.save(state, 'created')
    if state.get('service_storage_id') != service['storage_id']:
        interrupted_write = bool(state['operation'] and state['operation']['action']['tool'] == 'submit' and state['operation']['status'] in ('executing', 'unknown'))
        state.update(status='failed', reason='service_storage_identity_changed', unknown=state['unknown'] or interrupted_write)
        store.save(state, 'rejected', state['reason'])
        store.db.close()
        return state
    if state['operation'] and state['operation']['status'] == 'executing' and state['operation']['action']['tool'] == 'submit':
        state['unknown'] = True
        state['operation']['status'] = 'unknown'
        store.save(state, 'interrupted_execution_unknown')
    if state['status'] in ('succeeded', 'failed'):
        store.db.close()
        return state
    start = time.monotonic()
    try:
        while True:
            # A persisted unfinished operation is resumed before asking any controller.
            op = state['operation']
            if op is None:
                if state['attempts'] >= budget:
                    state.update(status='failed', reason='budget_exhausted')
                    store.save(state, 'stopped', state['reason'])
                    break
                state['current_call_id'] = None
                ctx = context(state)
                pending = state.get('pending_response')
                if pending is None:
                    raw, metadata = adapter.respond(ctx, len(state['responses']))
                    state['responses'].append({'context_digest': digest(ctx), 'raw': raw, 'metadata': metadata})
                    state['pending_response'] = len(state['responses']) - 1
                    store.save(state, 'model_response_recorded', {'response_index': len(state['responses']) - 1})
                    if crash == 'after-response':
                        os._exit(70)
                else:
                    recorded = state['responses'][pending]
                    if recorded['context_digest'] != digest(ctx):
                        raise ContractError('pending_response_context_changed')
                    raw = recorded['raw']
                action = validate(parse_json(raw), TASK, write)
                if action['tool'] == 'finish':
                    state['pending_response'] = None
                    state['final'] = action['arguments']
                    verdict = check(state) if not write else check({**state, 'write': False})
                    # Write completion additionally needs this client's validated receipt.
                    if write and not any(x['tool'] == 'submit' for x in state['observations']):
                        verdict = {'passed': False, 'reasons': ['missing_receipt']}
                    if not final_verification:
                        verdict = {'passed': True, 'reasons': ['teaching_ablation_skip_final_verification']}
                    state.update(status='succeeded' if verdict['passed'] else 'failed', reason=('verified' if final_verification else 'teaching_unverified_finish') if verdict['passed'] else 'oracle_rejected')
                    store.save(state, 'finished', verdict)
                    break
                if action['tool'] == 'submit' and any(x['tool'] == 'submit' for x in state['observations']):
                    raise ContractError('single_write_intent_already_completed')
                if action['tool'] == 'submit' and not any(x['tool'] == 'query' for x in state['observations']):
                    raise ContractError('query_evidence_required')
                op = {'operation_id': TASK['id'] + ':' + action['tool'], 'key': TASK['id'] + ':' + action['tool'],
                      'task_id': TASK['id'], 'action': action, 'argument_identity': digest(action['arguments']), 'status': 'pending'}
                state['operation'] = op
                state['pending_response'] = None
                store.save(state, 'operation_persisted', op.copy())
                if crash == 'before-execute' and action['tool'] == 'submit':
                    os._exit(71)
            action = op['action']
            if op['key'] != TASK['id'] + ':' + action['tool'] or op['operation_id'] != op['key'] or op['task_id'] != TASK['id'] or op['argument_identity'] != digest(action['arguments']) or validate(action, TASK, write) != action:
                raise ContractError('checkpoint_operation_identity')
            if state['attempts'] >= budget:
                state.update(status='failed', reason='budget_exhausted')
                store.save(state, 'stopped', state['reason'])
                break
            state['attempts'] += 1
            state['current_call_id'] = state.get('run_id', 'legacy') + ':' + str(state['attempts'])
            op['status'] = 'executing'
            state['status'] = 'executing'
            store.save(state, 'executing', {'operation_id': op['operation_id'], 'attempt': state['attempts']})
            try:
                if action['tool'] == 'query':
                    result = request_json(endpoint + '/query', action['arguments'])
                else:
                    result = request_json(endpoint + '/submit', {'key': op['key'], 'task_id': op['task_id'], 'arguments': action['arguments']})
                validate_observation(action, result)
                if action['tool'] == 'submit' and result['operation_id'] != op['operation_id']:
                    raise ContractError('receipt_operation_mismatch')
            except urllib.error.HTTPError as exc:
                uncertain = action['tool'] == 'submit' and exc.code not in (400, 409)
                state.update(status='unknown' if uncertain else 'failed', reason='tool_http_' + str(exc.code), unknown=uncertain or state['unknown'])
                op['status'] = state['status']
                store.save(state, 'unknown' if uncertain else 'tool_rejected', state['reason'])
                break
            except (OSError, TimeoutError, http.client.IncompleteRead) as exc:
                state.update(status='unknown', reason='tool_transport_' + type(exc).__name__, unknown=True)
                op['status'] = 'unknown'
                store.save(state, 'unknown', state['reason'])
                if crash == 'after-unknown':
                    os._exit(72)
                break
            if crash == 'after-receipt' and action['tool'] == 'submit':
                os._exit(73)
            observation = {'tool': action['tool'], 'arguments': action['arguments'], 'result': result}
            if isinstance(adapter, Replay):
                idx = len(state['observations'])
                if idx >= len(adapter.trace['observations']) or observation != adapter.trace['observations'][idx]:
                    raise ContractError('replay_observation_mismatch')
            state['observations'].append(observation)
            op['status'] = 'succeeded'
            state.update(operation=None, unknown=False, status='pending', reason=None)
            store.save(state, 'observation_recorded', observation)
        if isinstance(adapter, Replay) and state['status'] == 'succeeded':
            if len(state['responses']) != len(adapter.trace['responses']) or len(state['observations']) != len(adapter.trace['observations']):
                raise ContractError('replay_unconsumed_events')
    except (ContractError, KeyError, TypeError) as exc:
        # Invalid observations after writes cannot establish whether business committed.
        uncertain = bool(state['operation'] and state['operation']['status'] == 'executing' and state['operation']['action']['tool'] == 'submit')
        state.update(status='failed', reason=str(exc), unknown=uncertain or state['unknown'])
        store.save(state, 'rejected', state['reason'])
    finally:
        state['elapsed_seconds_last_run'] = round(time.monotonic() - start, 6)
        store.save(state, 'run_returned')
        store.db.close()
    return state


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--checkpoint', required=True)
    p.add_argument('--endpoint', required=True)
    p.add_argument('--trace', required=True)
    p.add_argument('--controller', choices=['fixture', 'rule', 'replay', 'http'], default='fixture')
    p.add_argument('--recording')
    p.add_argument('--write-demo', action='store_true')
    p.add_argument('--budget', type=int, default=6)
    p.add_argument('--crash', choices=['none', 'after-response', 'before-execute', 'after-unknown', 'after-receipt'], default='none')
    p.add_argument('--allow-model-http', action='store_true')
    p.add_argument('--model-endpoint')
    p.add_argument('--model')
    p.add_argument('--prompt-api-key', action='store_true')
    a = p.parse_args()
    if a.budget < 0:
        p.error('budget must be nonnegative')
    try:
        adapter = {'fixture': Fixture, 'rule': Rule}.get(a.controller, lambda: None)()
        if a.controller == 'replay':
            if not a.recording:
                p.error('--recording required')
            adapter = Replay(parse_json(Path(a.recording).read_text(encoding='utf-8')))
        elif a.controller == 'http':
            adapter = HTTPModel(a.model_endpoint, a.model, a.allow_model_http, a.prompt_api_key)
        state = run(a.checkpoint, a.endpoint, adapter, a.write_demo, a.budget, a.crash)
        Path(a.trace).write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding='utf-8')
        print(canonical({'status': state['status'], 'reason': state['reason'], 'controller': state['controller'], 'attempts': state['attempts'], 'unknown': state['unknown']}))
        return 0 if state['status'] == 'succeeded' else 2
    except (ContractError, OSError) as exc:
        print(canonical({'status': 'failed', 'reason': str(exc)}))
        return 2


if __name__ == '__main__':
    raise SystemExit(main())
