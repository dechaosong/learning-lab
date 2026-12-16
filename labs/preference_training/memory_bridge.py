"""Read I.06 evidence and reconcile an E.15 tensor ledger; never run a profiler."""
import argparse
import json
from pathlib import Path
from common import file_hash
ROOT=Path(__file__).resolve().parents[2]
SOURCE=ROOT/'labs/training_systems/evidence/profile/report.json'
def bridge():
    actual=json.loads(SOURCE.read_text());vocab,width,context,layers,ff=13,64,16,2,128
    terms={'token_embedding':vocab*width,'position_embedding':context*width,'attention_qkv_out':layers*4*width*width,
           'feedforward':layers*(2*width*ff+ff+width),'block_norms':layers*4*width,'final_norm':2*width,'untied_output_head':width*vocab}
    parameters=sum(terms.values());tensors=25;expected={'initial_before_first_update':4*parameters,
       'ready_after_warmup_zero_grad':12*parameters+4*tensors,'after_backward':16*parameters+4*tensors,'after_update':16*parameters+4*tensors}
    stages=[]
    for name,value in expected.items():
        record=actual['baseline'][name]
        stages.append({'stage':name,'predicted_persistent_bytes':value,'actual_storage_bytes':record['tracked_persistent_total_bytes'],
           'weight_bytes':record['parameter_bytes'],'gradient_bytes':record['gradient_bytes'],'adam_bytes_including_steps':record['optimizer_tensor_bytes'],
           'matches':value==record['tracked_persistent_total_bytes']})
    if not all(s['matches'] for s in stages):raise ValueError('I06_source_or_architecture_changed')
    return {'schema':'e14-memory-bridge/v1','source':'labs/training_systems/evidence/profile/report.json','source_sha256':file_hash(SOURCE),
       'workload':actual['workload'],'parameter_terms':terms,'parameters':parameters,'parameter_tensors':tensors,'stages':stages,
       'baseline_profiler_tracked_cpu_peak':actual['baseline']['profiler_tracked_cpu_peak_bytes'],
       'checkpoint_profiler_tracked_cpu_peak':actual['checkpoint']['profiler_tracked_cpu_peak_bytes'],
       'baseline_lifetime_rss':actual['baseline']['process_lifetime_peak_rss_bytes'],'cuda':actual['cuda'],'gradient_and_update_check':actual['comparison'],
       'scope':'Read-only reconciliation of existing I06 evidence; no new profile or hardware measurement. Persistent storage sums are not activation peaks or RSS.'}
def main():
    p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);args=p.parse_args();report=bridge();args.output.parent.mkdir(parents=True,exist_ok=True)
    with args.output.open('x') as handle:json.dump(report,handle,indent=2);handle.write('\n')
    print(json.dumps({'parameters':report['parameters'],'stages_match':all(s['matches'] for s in report['stages'])}))
if __name__=='__main__':main()
