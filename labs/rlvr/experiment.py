"""Run the frozen CPU experiment in separate bounded local processes."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

HERE=Path(__file__).resolve().parent

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--output',type=Path,required=True);args=parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=False)
    limit=json.loads((HERE/'protocol.json').read_text())['limits']['process_timeout_seconds']
    commands=[('full',0,['train.py','--output',str(args.output/'full')]),
              ('crash',75,['train.py','--output',str(args.output/'resumed'),'--crash-after-updates','1']),
              ('resume',0,['train.py','--output',str(args.output/'resumed'),'--resume']),
              ('audit',0,['audit.py','--run',str(args.output/'full'),'--compare',str(args.output/'resumed'),'--output',str(args.output/'audit.json')]),
              ('recovery',0,['check_recovery.py','--full',str(args.output/'full'),'--resumed',str(args.output/'resumed'),'--output',str(args.output/'recovery.json')])]
    exits=[]
    for name,expected,parts in commands:
        with (args.output/(name+'.log')).open('x') as log:
            result=subprocess.run([sys.executable,str(HERE/parts[0]),*parts[1:]],stdout=log,stderr=subprocess.STDOUT,timeout=limit)
        exits.append({'phase':name,'exit':result.returncode,'expected':expected})
        if result.returncode!=expected:raise RuntimeError('unexpected_exit:'+name)
        print(json.dumps(exits[-1]),flush=True)
    (args.output/'processes.json').write_text(json.dumps({'schema':'rlvr-processes/v1','timeout_seconds_per_process':limit,'exits':exits},indent=2)+'\n')

if __name__=='__main__':main()
