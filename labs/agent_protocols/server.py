"""Teaching subset of MCP 2025-11-25 over real UTF-8 newline-delimited stdio."""
import argparse
import json
import sys
import time
from bridge import MCP_VERSION, TOOL, catalog, query

MAX_LINE = 65536


def error(code, message, request_id=None):
    return {'jsonrpc': '2.0', 'id': request_id, 'error': {'code': code, 'message': message}}


class Session:
    def __init__(self, fault='none'):
        self.phase = 'new'
        self.seen = set()
        self.fault = fault
        self.tool_attempts = 0

    def handle(self, message):
        if not isinstance(message, dict) or message.get('jsonrpc') != '2.0' or not isinstance(message.get('method'), str):
            return error(-32600, 'Invalid request')
        request_id = message.get('id')
        if 'id' not in message:
            # Notifications never receive a JSON-RPC response, including unsupported ones.
            if message['method'] == 'notifications/initialized' and self.phase == 'initializing':
                self.phase = 'ready'
            # Sequential immediate tool: cancellation is best effort and cannot undo a completed call.
            return None
        if type(request_id) not in (int, str):
            return error(-32600, 'Request ID must be an integer or string')
        key = (type(request_id), request_id)
        if key in self.seen:
            return error(-32600, 'Request ID reused in this session', request_id)
        self.seen.add(key)
        method, params = message['method'], message.get('params', {})
        if not isinstance(params, dict):
            return error(-32602, 'Object params required', request_id)
        result = None
        if method == 'ping':
            result = {}
        elif method == 'initialize':
            if self.phase != 'new':
                return error(-32600, 'Already initialized', request_id)
            info = params.get('clientInfo')
            if (not isinstance(params.get('protocolVersion'), str) or not isinstance(params.get('capabilities'), dict)
                    or not isinstance(info, dict) or not isinstance(info.get('name'), str) or not isinstance(info.get('version'), str)):
                return error(-32602, 'Invalid initialization params', request_id)
            self.phase = 'initializing'
            # Unsupported requested version: reply with the version this server supports.
            result = {'protocolVersion': MCP_VERSION, 'capabilities': {'tools': {}},
                      'serverInfo': {'name': 'learning-lab-read-only', 'version': '1.0.0'}}
        elif self.phase != 'ready':
            return error(-32000, 'Teaching server requires initialize then initialized', request_id)
        elif method == 'tools/list':
            if params:
                return error(-32602, 'Single fixed page; no cursor or filters supported', request_id)
            result = {'tools': [TOOL]}
        elif method == 'tools/call':
            if set(params) - {'name', 'arguments'} or not isinstance(params.get('name'), str):
                return error(-32602, 'Malformed tools/call', request_id)
            if params['name'] != TOOL['name']:
                return error(-32602, 'Unknown tool', request_id)
            arguments = params.get('arguments', {})
            if not isinstance(arguments, dict):
                return error(-32602, 'Arguments must be an object', request_id)
            try:
                data = query(arguments)
            except catalog.ContractError as exc:
                result = {'content': [{'type': 'text', 'text': 'Tool input rejected: ' + str(exc)}], 'isError': True}
            else:
                self.tool_attempts += 1
                if self.fault == 'delay':
                    time.sleep(1)
                if self.fault == 'tool-error':
                    result = {'content': [{'type': 'text', 'text': 'Synthetic catalog unavailable'}], 'isError': True}
                else:
                    result = {'content': [{'type': 'text', 'text': catalog.canonical(data)}], 'structuredContent': data, 'isError': False}
                if self.fault == 'wrong-id':
                    request_id = 'unrelated-id'
        else:
            return error(-32601, 'Method not found', request_id)
        return {'jsonrpc': '2.0', 'id': request_id, 'result': result}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fault', choices=['none', 'tool-error', 'wrong-id', 'delay'], default='none')
    args = parser.parse_args()
    session = Session(args.fault)
    while True:
        line = sys.stdin.buffer.readline(MAX_LINE + 1)
        if not line:
            return
        if len(line) > MAX_LINE or not line.endswith(b'\n'):
            response = error(-32700, 'Line too large or missing newline')
            print(catalog.canonical(response), flush=True)
            return
        try:
            request = catalog.parse_json(line.decode('utf-8'))
        except (UnicodeError, ValueError):
            response = error(-32700, 'Invalid UTF-8 JSON')
        else:
            response = session.handle(request)
        if response is not None:
            try:
                print(catalog.canonical(response), flush=True)
            except BrokenPipeError:
                return


if __name__ == '__main__':
    main()
