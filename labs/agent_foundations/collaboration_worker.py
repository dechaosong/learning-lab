"""An isolated rule worker. No shared corpus or truth table imported."""
import hashlib
import json
import os
import sys

def perform(context):
    required={'task_id','role','field','source','allowed_fields'}
    if set(context)!=required or context['field'] not in context['allowed_fields']:raise ValueError('assignment_scope')
    if set(context['source'])!={'version','value'}:raise ValueError('source_schema')
    return {'task_id':context['task_id'],'role':context['role'],'field':context['field'],**context['source'],
            'context_sha256':hashlib.sha256(json.dumps(context,sort_keys=True).encode()).hexdigest(),
            'visible_context':context,'tool_calls':1,'worker_pid':os.getpid()}

if __name__=='__main__':
    try:print(json.dumps(perform(json.loads(sys.stdin.read()))))
    except (ValueError,TypeError,KeyError) as exc:print(json.dumps({'error':str(exc),'worker_pid':os.getpid()}));sys.exit(2)
