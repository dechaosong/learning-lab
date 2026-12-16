"""Original synthetic pairs; complete prompt groups never cross splits."""
def row(identity,split,a,b,style='long_chosen',label='chosen'):
    answer=a+b;chosen=f'The answer is {answer}.' if style=='long_chosen' else str(answer)
    rejected=str(answer+1) if style=='long_chosen' else f'The answer is {answer+1}.'
    return {'id':identity,'group':f'addition-{a}-{b}','split':split,'prompt':f'What is {a} + {b}?',
            'chosen':chosen,'rejected':rejected,'label':label,'synthetic_votes':(['chosen','rejected'] if label=='disagreement' else [label,label]),
            'annotation_source':'authored synthetic labels, not collected human votes','a':a,'b':b}

RM_ROWS=[row('R1','train',1,1),row('R2','train',2,3),row('R3','train',3,4),row('R4','train',4,2),row('R5','train',5,3),row('R6','train',6,3),
 row('R7','train',1,3,label='tie'),row('R8','train',2,2,label='disagreement'),row('V1','validation',3,2),row('V2','validation',4,4),
 row('H1','test',2,1,'short_chosen'),row('H2','test',5,2,'short_chosen'),row('H3','test',3,3),row('H4','test',1,5)]
DPO_ROWS=[row('D1','train',1,1,'short_chosen'),row('D2','train',2,3,'short_chosen'),row('D3','train',3,4,'short_chosen'),row('D4','train',4,2,'short_chosen'),
 row('DV1','validation',5,3,'short_chosen'),row('DV2','validation',6,3,'short_chosen'),
 row('DH1','test',1,2,'short_chosen'),row('DH2','test',4,3,'short_chosen'),row('DH3','test',2,2,'short_chosen'),row('DH4','test',1,5,'short_chosen')]
for item in DPO_ROWS:item['prompt']+=' Answer with only the integer.'
RETENTION=[{'id':'K1','prompt':'What is the capital of France? Answer with one word.'},
           {'id':'K2','prompt':'What color is a clear daytime sky? Answer with one word.'}]

def split_check(rows):
    seen={}
    for r in rows:
        old=seen.setdefault(r['group'],r['split'])
        if old!=r['split']:raise ValueError('prompt_group_leakage')
    return {s:len([r for r in rows if r['split']==s]) for s in ['train','validation','test']}
