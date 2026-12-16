"""Independent frozen labels and scalar preference math; no model imports."""
import math
import re
LABELS={'R1':2,'R2':5,'R3':7,'R4':6,'R5':8,'R6':9,'R7':4,'R8':4,'V1':5,'V2':8,'H1':3,'H2':7,'H3':6,'H4':6,
        'D1':2,'D2':5,'D3':7,'D4':6,'DV1':8,'DV2':9,'DH1':3,'DH2':7,'DH3':4,'DH4':6}
def content_correct(identity,text):
    match=re.fullmatch(r'(?:The answer is )?([0-9]+)\.?',text.strip())
    return bool(match and int(match[1])==LABELS[identity])
def strict_correct(identity,text):return text.strip()==str(LABELS[identity])
def retention_correct(identity,text):return text.strip().lower().rstrip('.')=={'K1':'paris','K2':'blue'}[identity]
def softplus(x):return max(0,x)+math.log1p(math.exp(-abs(x)))
def bt(chosen,rejected):
    delta=chosen-rejected
    return {'delta':delta,'loss':softplus(-delta),'probability':math.exp(-softplus(-delta))}
def dpo(chosen,rejected,ref_chosen,ref_rejected,beta=.1):
    delta=(sum(chosen)-sum(ref_chosen))-(sum(rejected)-sum(ref_rejected));result=bt(beta*delta,0)
    return {'delta':delta,'z':beta*delta,'loss':result['loss'],'preference_probability':result['probability'],
            'chosen_absolute_probability':math.exp(sum(chosen)),'rejected_absolute_probability':math.exp(sum(rejected))}
