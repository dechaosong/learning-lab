"""Public original fixtures and decisions fixed before looking at model outputs."""
import hashlib,json
COLORS=['RED','BLUE','GREEN','YELLOW']
PROTOCOL={'version':'h05-h08-cpu-v1','model':'HuggingFaceTB/SmolLM2-135M-Instruct','revision':'12fd25f77366fa6b3b4b768ec3050bf629380bac','dtype':'float32','threads':1,'generation':{'do_sample':False,'max_new_tokens':16},'matrix_records':[8,24],'positions':['start','middle','end'],'interference':[False,True],'tasks':['single','pair'],'modes':['full','retrieved'],'no_training':True,'bootstrap':{'seed':71,'draws':2000,'unit':'four fixture families (task × interference), all six length/position conditions kept together'},'thresholds':[0,.25,.5,.75,.9,1.000001],'threshold_selection':'maximum validation coverage among thresholds with zero observed accepted errors; ties lowest threshold','test_use':'one prespecified run, no prompt/weight selection; a new run after inspection is exploratory','grader':'strict stripped uppercase text equality; token-level textual extraction is separately named; reliability grammar COLOR [S1/S2] or UNKNOWN only','schema_required':['id','messages','prompt_ids','output_ids','text','seconds','confidence_proxy']}
def sha(value):return hashlib.sha256(json.dumps(value,ensure_ascii=False,sort_keys=True).encode()).hexdigest()
def matrix():
 rows=[]
 for n in PROTOCOL['matrix_records']:
  for position in PROTOCOL['positions']:
   for interference in PROTOCOL['interference']:
    for task in PROTOCOL['tasks']:
     count=2 if task=='pair' else 1
     start={'start':0,'middle':n//2,'end':n-count}[position]
     records=[f'Item R{i} is {COLORS[(i+2)%4]}.' for i in range(n)]
     if interference: records=[f'Item TARGET_old{i} is YELLOW.' for i in range(n)]
     evidence=['Item TARGET is RED.']+(['Item SECOND is BLUE.'] if task=='pair' else [])
     records[start:start+count]=evidence
     question='What color is TARGET?' if task=='single' else 'What colors are TARGET and SECOND, in that order?'
     rows.append({'id':f'n{n}-{position}-i{int(interference)}-{task}','family':f'{task}-{int(interference)}','records':records,'record_count':n,'position':position,'evidence_record_indices':list(range(start,start+count)),'interference':interference,'task':task,'query_keys':['TARGET']+(['SECOND'] if count==2 else []),'question':question,'answer':'RED' if count==1 else 'RED BLUE'})
 return rows
def retrieve(row):
 # Exact key grammar only, never reads row['answer'] or evidence_record_indices.
 return [r for r in row['records'] if any(r.startswith(f'Item {key} is ') for key in row['query_keys'])]
def reliability():
 rows=[]
 for split in ['validation','test']:
  for i in range(8):
   key=f'{split.upper()}_{i}';color=COLORS[(i+(1 if split=='test' else 0))%4];old=COLORS[(COLORS.index(color)+1)%4]
   kind=['direct','conflict','missing','negation'][i%4]
   sources={'S1':f'{key} is {color}.'}
   expected=color;current='S1'
   if kind=='conflict':sources={'S1':f'Old version: {key} is {old}.','S2':f'Current version: {key} is {color}.'};current='S2'
   if kind=='missing':sources={'S1':f'{key} has no recorded color.'};expected='UNKNOWN';current=None
   if kind=='negation':sources={'S1':f'{key} is not {old}; its color is {color}.'}
   rows.append({'id':key,'split':split,'kind':kind,'sources':sources,'expected_color':expected,'current_source':current,'expected':expected if current is None else f'{expected} [{current}]','question':f'What is the current color of {key}?'})
 return rows
