"""Bounded synchronous teaching client; one outstanding request, no SDK/network."""
import json
import os
from pathlib import Path
import select
import subprocess
import sys
import time
import uuid
from bridge import MCP_VERSION, TOOL, catalog


class ProtocolError(ValueError):
    pass


class Client:
    def __init__(self, fault='none', timeout=2):
        self.process = subprocess.Popen([sys.executable, '-u', str(Path(__file__).with_name('server.py')), '--fault', fault],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            env={'PYTHONIOENCODING': 'utf-8', 'PYTHONDONTWRITEBYTECODE': '1'})
        self.timeout, self.buffer, self.next_id = timeout, b'', 1
        self.ready, self.tools, self.sent_ids = False, {}, set()
        self.events, self.session_id = [], str(uuid.uuid4())
        self.exit_code = None

    def log(self, direction, message):
        self.events.append({'seq': len(self.events), 'session_id': self.session_id, 'direction': direction, 'message': message})

    def send(self, message):
        self.log('client_to_server', message)
        self.process.stdin.write((catalog.canonical(message) + '\n').encode('utf-8'))
        self.process.stdin.flush()

    def receive(self):
        deadline = time.monotonic() + self.timeout
        while b'\n' not in self.buffer:
            remaining = deadline - time.monotonic()
            if remaining <= 0 or not select.select([self.process.stdout], [], [], remaining)[0]:
                raise TimeoutError('stdio_response_timeout')
            chunk = os.read(self.process.stdout.fileno(), 4096)
            if not chunk:
                raise ProtocolError('stdio_eof_before_response')
            self.buffer += chunk
            if len(self.buffer) > 65536:
                raise ProtocolError('response_size_limit')
        line, self.buffer = self.buffer.split(b'\n', 1)
        response = catalog.parse_json(line.decode('utf-8'))
        self.log('server_to_client', response)
        return response

    def request(self, method, params=None):
        request_id = self.next_id
        self.next_id += 1
        self.sent_ids.add(request_id)
        message = {'jsonrpc': '2.0', 'id': request_id, 'method': method}
        if params is not None:
            message['params'] = params
        self.send(message)
        try:
            response = self.receive()
        except TimeoutError:
            if method != 'initialize':
                self.send({'jsonrpc': '2.0', 'method': 'notifications/cancelled', 'params': {'requestId': request_id, 'reason': 'Local deadline'}})
            self.ready = False
            raise
        if (not isinstance(response, dict) or response.get('jsonrpc') != '2.0' or type(response.get('id')) is not int
                or response['id'] != request_id or ('result' in response) == ('error' in response)):
            self.ready = False
            raise ProtocolError('response_identity_or_envelope')
        if 'error' in response:
            err = response['error']
            if not isinstance(err, dict) or type(err.get('code')) is not int or not isinstance(err.get('message'), str):
                raise ProtocolError('malformed_rpc_error')
            raise ProtocolError('rpc_%s: %s' % (err['code'], err['message']))
        if not isinstance(response['result'], dict):
            raise ProtocolError('result_object_required')
        return response['result']

    def initialize(self, supported=MCP_VERSION):
        result = self.request('initialize', {'protocolVersion': supported, 'capabilities': {},
                              'clientInfo': {'name': 'learning-lab-host', 'version': '1.0.0'}})
        if result.get('protocolVersion') != supported:
            self.close()
            raise ProtocolError('unsupported_server_version')
        caps = result.get('capabilities', {})
        if not isinstance(caps, dict) or not isinstance(caps.get('tools'), dict):
            raise ProtocolError('tools_capability_missing')
        self.send({'jsonrpc': '2.0', 'method': 'notifications/initialized'})
        self.ready = True
        return result

    def discover(self):
        if not self.ready:
            raise ProtocolError('host_not_ready')
        result = self.request('tools/list')
        # This is a closed teaching contract, not a general JSON Schema interpreter.
        if result != {'tools': [TOOL]}:
            raise ProtocolError('unexpected_tool_contract')
        self.tools = {TOOL['name']: TOOL}
        return result

    def call(self, name, arguments):
        if not self.ready or name not in self.tools:
            raise ProtocolError('host_tool_not_discovered')
        # Host authority is fixed independently of discovery/annotations.
        catalog.validate({'tool': 'query', 'arguments': arguments}, catalog.TASK)
        return self.request('tools/call', {'name': name, 'arguments': arguments})

    def close(self):
        if self.exit_code is not None:
            return
        self.ready = False
        self.process.stdin.close()
        try:
            self.process.wait(timeout=.2)
        except subprocess.TimeoutExpired:
            self.process.terminate()
            try:
                self.process.wait(timeout=1)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait(timeout=1)
        self.exit_code = self.process.returncode
        self.process.stdout.close()
        self.process.stderr.close()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()
