"""Independent loopback business service. A transaction owns both effect and receipt."""
import argparse
import hashlib
import json
import os
import sqlite3
import threading
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote
from protocol import VERSION, TASK, canonical, digest, parse_json, validate, query, ContractError


def connect(path):
    db = sqlite3.connect(path, timeout=10)
    db.execute('PRAGMA synchronous=FULL')
    return db


def initialize(path):
    with connect(path) as db:
        db.execute('CREATE TABLE IF NOT EXISTS metadata (version TEXT NOT NULL)')
        row = db.execute('SELECT version FROM metadata').fetchone()
        if row and row[0] != VERSION:
            raise ContractError('service_version')
        if not row:
            db.execute('INSERT INTO metadata VALUES (?)', (VERSION,))
        db.execute('CREATE TABLE IF NOT EXISTS storage_identity (id TEXT PRIMARY KEY)')
        if not db.execute('SELECT id FROM storage_identity').fetchone():
            db.execute('INSERT INTO storage_identity VALUES (?)', (str(uuid.uuid4()),))
        db.execute('CREATE TABLE IF NOT EXISTS operations (key TEXT PRIMARY KEY, task_id TEXT NOT NULL, args TEXT NOT NULL, identity TEXT NOT NULL, result TEXT NOT NULL)')
        db.execute('CREATE TABLE IF NOT EXISTS effects (key TEXT PRIMARY KEY REFERENCES operations(key), items TEXT NOT NULL)')


def submit(path, request, before_commit=None):
    if not isinstance(request, dict) or set(request) != {'key', 'task_id', 'arguments'}:
        raise ContractError('request_schema')
    if request['task_id'] != TASK['id'] or request['key'] != TASK['id'] + ':submit':
        raise ContractError('task_scope')
    args = validate({'tool': 'submit', 'arguments': request['arguments']}, TASK, write=True)['arguments']
    # Service also enforces actual catalog business conditions, independent of model claims.
    valid = {x['id'] for x in query(TASK['max_price'])['items']}
    key = request['key']
    with connect(path) as db:
        db.execute('BEGIN IMMEDIATE')
        previous = db.execute('SELECT task_id,args,result FROM operations WHERE key=?', (key,)).fetchone()
        if previous:
            if previous[:2] != (request['task_id'], canonical(args)):
                raise ContractError('idempotency_conflict')
            return parse_json(previous[2])
        if not set(args['items']).issubset(valid):
            raise ContractError('business_constraint')
        result = dict(args, operation_id=key, receipt='receipt-' + hashlib.sha256(key.encode()).hexdigest()[:12])
        db.execute('INSERT INTO operations VALUES (?,?,?,?,?)', (key, request['task_id'], canonical(args), digest(args), canonical(result)))
        db.execute('INSERT INTO effects VALUES (?,?)', (key, canonical(args['items'])))
        if before_commit:
            before_commit()
    return result


class Server(ThreadingHTTPServer):
    daemon_threads = True
    def __init__(self, address, path, fault):
        super().__init__(address, Handler)
        self.path, self.fault = path, fault
        self.fault_lock = threading.Lock()
    def consume(self, name):
        with self.fault_lock:
            if self.fault == name:
                self.fault = 'none'
                return True
            return False


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass
    def respond(self, status, value):
        body = canonical(value).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def do_GET(self):
        if self.path == '/health':
            with connect(self.server.path) as db:
                storage_id = db.execute('SELECT id FROM storage_identity').fetchone()[0]
            self.respond(200, {'version': VERSION, 'storage_id': storage_id})
        elif self.path.startswith('/receipt/'):
            key = unquote(self.path[len('/receipt/'):])
            with connect(self.server.path) as db:
                row = db.execute('SELECT result FROM operations WHERE key=?', (key,)).fetchone()
            self.respond(200, {'result': parse_json(row[0]) if row else None})
        else:
            self.respond(404, {'error': 'route'})
    def do_POST(self):
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= 16384:
                raise ContractError('body_size')
            request = parse_json(self.rfile.read(size).decode())
            if self.path == '/query':
                action = validate({'tool': 'query', 'arguments': request}, TASK)
                if self.server.consume('query-error'):
                    self.respond(503, {'error': 'query_unavailable'})
                    return
                result = query(action['arguments']['max_price'])
                if self.server.consume('bad-observation'):
                    del result['catalog_version']
                self.respond(200, result)
            elif self.path == '/submit':
                before = (lambda: os._exit(81)) if self.server.consume('precommit-exit') else None
                result = submit(self.server.path, request, before)
                if self.server.consume('commit-drop'):
                    # True process loss after COMMIT; no response bytes leave this server.
                    os._exit(82)
                if self.server.consume('commit-503'):
                    self.respond(503, {'error': 'response_failure_after_commit'})
                    return
                self.respond(200, result)
            else:
                self.respond(404, {'error': 'route'})
        except ContractError as exc:
            self.respond(409 if 'conflict' in str(exc) else 400, {'error': str(exc)})
        except (ValueError, UnicodeError):
            self.respond(400, {'error': 'malformed_request'})


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--db', required=True)
    p.add_argument('--port', type=int, default=0)
    p.add_argument('--ready-file', required=True)
    p.add_argument('--fault', choices=['none', 'precommit-exit', 'commit-drop', 'commit-503', 'query-error', 'bad-observation'], default='none')
    a = p.parse_args()
    initialize(a.db)
    server = Server(('127.0.0.1', a.port), a.db, a.fault)
    Path(a.ready_file).write_text(canonical({'url': 'http://127.0.0.1:' + str(server.server_port), 'version': VERSION}), encoding='utf-8')
    server.serve_forever()


if __name__ == '__main__':
    main()
