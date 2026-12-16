"""A fresh stdlib process per local tool request, backed by a separate SQLite receipt ledger."""
import argparse
import json
import os
from pathlib import Path
import sqlite3
import sys
import uuid
from contracts import SOURCE,TASKS,canonical,digest,validate,parse

def connect(path):
    db=sqlite3.connect(path,timeout=10);db.execute('PRAGMA synchronous=FULL')
    with db:
        db.execute('CREATE TABLE IF NOT EXISTS metadata(id TEXT NOT NULL, source TEXT NOT NULL)')
        row=db.execute('SELECT id,source FROM metadata').fetchone()
        if not row:db.execute('INSERT INTO metadata VALUES (?,?)',(str(uuid.uuid4()),digest(SOURCE)))
        elif row[1]!=digest(SOURCE):raise ValueError('source_identity_changed')
        db.execute('CREATE TABLE IF NOT EXISTS receipts(key TEXT PRIMARY KEY, task TEXT NOT NULL, identity TEXT NOT NULL, tool TEXT NOT NULL, body TEXT NOT NULL)')
    return db

def execute(db,request):
    if not isinstance(request,dict) or set(request)!={'key','task','action'} or request['task'] not in TASKS:raise ValueError('request_schema')
    task=TASKS[request['task']];a=validate(request['action'],task);identity=digest(a)
    if not isinstance(request['key'],str) or not request['key'].startswith(task['id']+':call-'):raise ValueError('operation_scope')
    db.execute('BEGIN IMMEDIATE');old=db.execute('SELECT identity,body FROM receipts WHERE key=?',(request['key'],)).fetchone()
    if old:
        if old[0]!=identity:raise ValueError('operation_identity_conflict')
        db.commit();return parse(old[1]),False
    attempt=db.execute('SELECT COUNT(*) FROM receipts WHERE task=? AND tool=?',(task['id'],a['tool'])).fetchone()[0]+1
    source=SOURCE['fixtures'][task['id']];tool=a['tool'];fault=task['fault']
    if tool=='policy':
        output={'ok':True,'version':SOURCE['identities']['policy'],'at':40,'docs':source['docs']}
        if fault=='stale' and attempt==1:output={'ok':True,'version':'p03-policy-v1','at':20,'docs':[]}
    elif tool=='catalog':output={'ok':True,'version':SOURCE['identities']['catalog'],'at':40,'items':[{k:r[k] for k in ['id','title','topic','tags','popularity','publishedAt','knownAt']} for r in source['rows'] if r['topic']==a['args']['topic']]}
    else:
        output={'ok':False,'error':'timeout'} if fault=='always-timeout' or fault=='timeout' and attempt==1 else {'ok':True,'version':SOURCE['identities']['details'],'at':40,'items':[{k:r[k] for k in ['id','duration','level','creator']} for identity in a['args']['ids'] for r in source['rows'] if r['id']==identity]}
    receipt={'operation_id':request['key'],'task_id':task['id'],'tool':tool,'args':a['args'],'attempt':attempt,'source':SOURCE['version'],'output':output}
    db.execute('INSERT INTO receipts VALUES (?,?,?,?,?)',(request['key'],task['id'],identity,tool,canonical(receipt)));db.commit();return receipt,True

def main():
    p=argparse.ArgumentParser();p.add_argument('--db',type=Path,required=True);p.add_argument('--mode',choices=['health','execute','receipt','ledger'],required=True);p.add_argument('--drop-after-commit',action='store_true');args=p.parse_args()
    with connect(args.db) as db:
        if args.mode=='health':result={'storage_id':db.execute('SELECT id FROM metadata').fetchone()[0],'source_sha256':digest(SOURCE)}
        elif args.mode=='ledger':result=[parse(r[0]) for r in db.execute('SELECT body FROM receipts ORDER BY key')]
        elif args.mode=='receipt':
            q=parse(sys.stdin.read());row=db.execute('SELECT body FROM receipts WHERE key=?',(q['key'],)).fetchone();result=parse(row[0]) if row else None
        else:
            request=parse(sys.stdin.read());receipt,new=execute(db,request)
            if args.drop_after_commit and new:os._exit(76)
            result=parse(canonical(receipt));fault=TASKS[request['task']]['fault']
            if result['tool']=='catalog' and result['attempt']==1:
                if fault=='wrong-request':result['task_id']='wrong-task'
                if fault=='forged':result['output']['items'][0]['popularity']=99
    print(canonical(result))
if __name__=='__main__':main()
