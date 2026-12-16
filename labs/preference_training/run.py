"""Bound all authored neural preference candidates in separate CPU processes."""
import argparse
import json
from pathlib import Path
import subprocess
import sys
from common import HERE,PROTOCOL,output
def main():
    p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);args=p.parse_args();out=output(args.output);exits=[]
    for name in ['rm','dpo']:
        with (out/(name+'.log')).open('x') as log:
            child=subprocess.run([sys.executable,str(HERE/(name+'.py')),'--output',str(out/name)],stdout=log,stderr=subprocess.STDOUT,timeout=PROTOCOL['limits']['seconds_per_process'])
        exits.append({'phase':name,'exit':child.returncode});print(json.dumps(exits[-1]),flush=True)
        if child.returncode:raise RuntimeError('candidate_process_failed:'+name)
    (out/'processes.json').write_text(json.dumps({'schema':'preference-processes/v1','timeout_seconds_per_process':240,'exits':exits},indent=2)+'\n')
if __name__=='__main__':main()
