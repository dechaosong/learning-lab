"""Explicit non-model controller probes isolate host faults hidden by actual model intent failures."""
import argparse
import json
from pathlib import Path
from contracts import TASKS,REQUESTS,canonical,digest
from runner import run

class HostFixture:
    name='explicit-host-test-fixture-not-LLM'
    def choose(self,context,menu):
        if context['stage']=='intent':result={'goal':next(k for k,v in REQUESTS.items() if v==context['request'])}
        else:result=next(x for name in ['catalog','details','policy','finish'] for x in menu if x['action']==name)
        return {'raw':canonical(result),'context_sha256':digest(context),'menu_sha256':digest(menu)}
def main():
    p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);args=p.parse_args();args.output.mkdir(parents=True,exist_ok=False)
    rows=[]
    for task_id in TASKS:
        r=run(args.output/task_id,task_id,HostFixture());rows.append({'task':task_id,'grade':r['grade'],'stop':r['stop'],'result':r['result'],'calls':r['calls'],'points':r['points'],'errors':r['errors'],'tool_order':[o['tool'] for o in r['observations']]})
    expected_failed={'Q10','Q12'}
    if any(r['grade']['correct']!=(r['task'] not in expected_failed) for r in rows):raise AssertionError('host_mechanism_difference')
    result={'schema':'p03-host-fault-probes/v1','passed':True,'controller':'explicit fixture, not model output','rows':rows,
            'scope':'isolates source, attempt, budget and business checks; cannot be added to real model success denominator'}
    (args.output/'report.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'passed':True,'correct':sum(r['grade']['correct'] for r in rows),'total':12}))
if __name__=='__main__':main()
