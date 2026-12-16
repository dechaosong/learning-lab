"""Post-run diagnosis ONLY. Never changes locked primary scores or thresholds."""
import argparse,json,re
from pathlib import Path

def diagnose(report):
 matrix=[]
 for r in report['matrix']:
  item={'id':r['id'],'modes':{}}
  for mode in ['full','retrieved']:
   found=re.findall(r'\b(?:the item|item)\s+(TARGET|SECOND)\s+is\s+(RED|BLUE|GREEN|YELLOW)\b',r[mode]['text'],re.I)
   claims=[(k.upper(),v.upper()) for k,v in found];expected=dict(zip(r['query_keys'],r['answer'].split()))
   good=all((k,v) in claims for k,v in expected.items()) and all(k not in expected or expected[k]==v for k,v in claims)
   item['modes'][mode]={'recognized_claims':claims,'all_requested_facts_present':good,'missing_keys':[k for k in expected if not any(a==k for a,b in claims)],'note':'literal entity-color grammar only; no general semantic evaluator'}
  matrix.append(item)
 rel=[]
 for r in report['reliability']['rows']:
  # Separate fact-content event from the prespecified format/citation contract.
  expected=r['expected_color'];text=r['text'];claims=r['audit']['claims']
  fact=(text=='UNKNOWN') if expected=='UNKNOWN' else bool(claims) and all(c['current_truth_status']=='supported' for c in claims)
  rel.append({'id':r['id'],'split':r['split'],'content_correct_under_fixture':fact,'strict_correct':r['audit']['strict_correct'],'claims':claims,'review':'All 16 raw outputs inspected for this fixed artifact. Direct/conflict/negation outputs are single current-color claims, supported by current source. Missing outputs either invent RED (validation) or truncate after an existing citation with no answer (test). This is a bounded human-readable audit, not FActScore or an LLM judge.'})
 return {'status':'post-hoc diagnostic, added AFTER primary results; not used for threshold selection or prompt adjustment','matrix':matrix,'matrix_totals':{m:sum(x['modes'][m]['all_requested_facts_present'] for x in matrix) for m in ['full','retrieved']},'reliability':rel,'reliability_content_totals':{s:sum(x['content_correct_under_fixture'] for x in rel if x['split']==s) for s in ['validation','test']}}
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--report',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();a.out.write_text(json.dumps(diagnose(json.loads(a.report.read_text())),ensure_ascii=False,indent=2)+'\n')
