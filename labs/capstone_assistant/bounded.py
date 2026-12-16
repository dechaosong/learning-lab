"""Recommended entry point: hard timeout around the actual model suite."""
import argparse
from pathlib import Path
import subprocess
import sys
from contracts import HERE,PROTOCOL
def main():
    p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);args=p.parse_args()
    subprocess.run([sys.executable,str(HERE/'experiment.py'),'--output',str(args.output)],check=True,timeout=PROTOCOL['limits']['process_seconds'])
if __name__=='__main__':main()
