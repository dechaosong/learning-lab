"""Real fresh-process crashes and service-ledger identity checks, using recorded model responses."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import sys
from contracts import HERE

def main():
    p=argparse.ArgumentParser();p.add_argument('--recording',type=Path,required=True);p.add_argument('--output',type=Path,required=True);args=p.parse_args();args.output.mkdir(parents=True,exist_ok=False);exits=[]
    def child(name,expected,*flags):
        run=subprocess.run([sys.executable,str(HERE/'runner.py'),'--output',str(args.output/name),'--recording',str(args.recording),*flags],capture_output=True,text=True,timeout=30)
        exits.append({'case':name,'flags':list(flags),'exit':run.returncode,'expected':expected})
        (args.output/(name+'-'+str(len(exits))+'.log')).write_text(run.stdout+run.stderr)
        if run.returncode!=expected:raise AssertionError('unexpected_exit:'+name+':'+run.stderr[-300:])
        return run
    child('full',0)
    child('client-crash',75,'--crash-after-receipt')
    shutil.copytree(args.output/'client-crash',args.output/'storage-replaced')
    (args.output/'storage-replaced/service.sqlite').rename(args.output/'storage-replaced/original-service.saved.sqlite')
    wrong=child('storage-replaced',1,'--resume')
    if 'original_service_ledger_required' not in wrong.stderr:raise AssertionError('missing_storage_identity_rejection')
    child('client-crash',0,'--resume')
    child('lost-receipt',1,'--drop-receipt')
    unknown=json.loads((args.output/'lost-receipt/checkpoint.json').read_text())
    if unknown.get('unknown') is not True or not unknown['pending']:raise AssertionError('missing_unknown_checkpoint')
    child('lost-receipt',0,'--resume')
    reports={name:json.loads((args.output/name/'report.json').read_text()) for name in ['full','client-crash','lost-receipt']}
    base=reports['full'];checks={name:{key:r[key]==base[key] for key in ['result','grade','ledger','responses','calls','points']} for name,r in reports.items() if name!='full'}
    if not all(all(x.values()) for x in checks.values()):raise AssertionError('recovery_difference')
    result={'schema':'p03-process-recovery/v1','passed':True,'exits':exits,'comparison':checks,'unknown_after_commit_loss':True,'new_empty_ledger_rejected':True,
            'ledger_rows_after_recovery':len(base['ledger']),'scope':'recorded model decisions replayed without inference; fresh service process on every request; client exit75 and service post-commit exit76; original ledger required; no power-loss guarantee'}
    (args.output/'report.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result))
if __name__=='__main__':main()
