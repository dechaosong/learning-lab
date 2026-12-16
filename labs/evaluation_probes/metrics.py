"""Independent task scoring; these parsers do not claim natural-language inference."""
import math,re
import numpy as np
from .protocol import PROTOCOL

def bootstrap(rows):
 families=sorted({r['family'] for r in rows});delta=[]
 for f in families:
  subset=[r for r in rows if r['family']==f]
  delta.append(sum(int(r['retrieved']['correct'])-int(r['full']['correct']) for r in subset)/len(subset))
 rng=np.random.default_rng(PROTOCOL['bootstrap']['seed']);draws=rng.choice(delta,(PROTOCOL['bootstrap']['draws'],len(delta))).mean(1)
 return {'difference':sum(delta)/len(delta),'interval_95':np.quantile(draws,[.025,.975]).tolist(),'clusters':len(families),'family_differences':dict(zip(families,delta)),'warning':'only four public synthetic families; descriptive resampling interval, not a population guarantee'}

def audit(row,text):
 text=text.strip();recognized=re.fullmatch(r'(RED|BLUE|GREEN|YELLOW) \[(S[12])\]',text)
 unknown=text=='UNKNOWN';citations=re.findall(r'\[(S\d+)\]',text)
 claims=[]
 # All color mentions retained as candidates; unsupported prose needs human review.
 for color in re.findall(r'\b(?:RED|BLUE|GREEN|YELLOW)\b',text.upper()):
  claims.append({'candidate_color':color,'object_assumption':row['id'],'supports':[s for s,t in row['sources'].items() if f'is {color}.' in t or f'color is {color}.' in t], 'current_truth_status':'supported' if color==row['expected_color'] else ('insufficient' if row['expected_color']=='UNKNOWN' else 'contradicted'),'note':'candidate extraction is not general proposition parsing; quoted/negated/explanatory text requires human review'})
 return {'strict_correct':text==row['expected'],'format_valid':bool(recognized or unknown),'citations':citations,'citation_exists_pass':bool(citations) and all(s in row['sources'] for s in citations),'claims':claims,'needs_manual_review':not(recognized or unknown),'current_source':row['current_source'],'expected':row['expected']}

def selective(rows,threshold):
 accepted=[r for r in rows if r['confidence_proxy']>=threshold];wrong=sum(not r['audit']['strict_correct'] for r in accepted)
 return {'total':len(rows),'accepted':len(accepted),'coverage':len(accepted)/len(rows),'accepted_errors':wrong,'risk':wrong/len(accepted) if accepted else None,'false_rejections':sum(r['audit']['strict_correct'] for r in rows if r not in accepted),'brier_all':sum((r['confidence_proxy']-int(r['audit']['strict_correct']))**2 for r in rows)/len(rows)}

def threshold(rows):
 options=[(t,selective(rows,t)) for t in PROTOCOL['thresholds']];feasible=[(t,s) for t,s in options if s['accepted_errors']==0]
 return min(feasible,key=lambda v:(-v[1]['accepted'],v[0]))[0]
