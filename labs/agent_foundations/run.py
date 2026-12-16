"""Offline foundation experiments. Run from repository root; no credentials/API."""
import argparse
import importlib
import json
from pathlib import Path

MODULES={'g01':'application','g02':'retrieval','g03':'tools','g04':'workflow','g05':'memory',
         'g06':'verification','g07':'recovery','g08':'evaluation','g09':'collaboration'}

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--unit',choices=MODULES,required=True)
    parser.add_argument('--output',type=Path,required=True,help='new directory; never overwrite')
    args=parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=False)
    report=importlib.import_module(MODULES[args.unit]).experiment()
    report={'schema':'agent-foundations-report/v1','external_model_calls':0,**report}
    (args.output/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps({'unit':report['unit'],'report':'report.json','external_model_calls':0},ensure_ascii=False))

if __name__=='__main__':main()
