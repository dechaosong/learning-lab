"""只读评估已在别处产生的响应；不会启动模型或调用网络。"""
import argparse
import json
from pathlib import Path
from run import audit_output, digest


def evaluate(requests,responses,manifest):
    for key in ['model_id','revision','tokenizer_revision','prompt_version','dtype','device','generation_config']:
        if key not in manifest:raise ValueError('missing model provenance: '+key)
    expected={r['request_id']:r for r in requests}
    if len(expected)!=len(requests):raise ValueError('duplicate input request id')
    # A response can bind only to an intact frozen input, not merely to its declared hash.
    for id,req in expected.items():
        if 'input' not in req or req.get('input_sha')!=digest(req['input']):
            raise ValueError('request_input_identity_mismatch: '+str(id))
    by={}
    for row in responses:
        if row.get('request_id') not in expected:raise ValueError('unknown response request id')
        by.setdefault(row['request_id'],[]).append(row)
    results=[]
    for id,req in expected.items():
        rows=by.get(id,[]);reason=None
        if len(rows)!=1:reason='missing_response' if not rows else 'duplicate_response'
        elif rows[0].get('input_sha')!=req['input_sha']:reason='input_identity_mismatch'
        elif not isinstance(rows[0].get('raw_output'),str):reason='missing_raw_output'
        if reason:
            results.append({'request_id':id,'valid':False,'errors':[reason],'ranking_score':0.,'top_k_covered':None,'raw_output':rows[0].get('raw_output') if len(rows)==1 else None});continue
        raw=rows[0]['raw_output'];audit=audit_output(raw,req['input']['candidates'])
        results.append({'request_id':id,'raw_output':raw,**audit})
    return {'model_manifest_supplied_not_independently_verified':manifest,'requests_total':len(requests),'responses_received':len(responses),'invalid_requests':sum(not r['valid'] for r in results),'ndcg_all_requests':sum(r['ranking_score'] for r in results)/len(results) if results else None,'results':results,'manifest_sha':digest(manifest)}


def main():
    p=argparse.ArgumentParser();p.add_argument('--requests',type=Path,required=True);p.add_argument('--responses',type=Path,required=True);p.add_argument('--manifest',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args()
    read=lambda path:[json.loads(line) for line in path.read_text().splitlines() if line.strip()]
    result=evaluate(read(a.requests),read(a.responses),json.loads(a.manifest.read_text()));a.out.parent.mkdir(parents=True,exist_ok=True);a.out.write_text(json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False))
if __name__=='__main__':main()
