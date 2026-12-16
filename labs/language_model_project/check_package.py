"""Portable package verifier: authenticate identities against an unsigned manifest,
then check real evaluation and fresh-process continuations. No network or training rerun.
"""
import argparse,hashlib,json,subprocess,sys
from pathlib import Path

def sha(path):
 with path.open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest()
def verify_files(root):
 root=root.resolve();manifest=json.loads((root/'package-manifest.json').read_text())
 if manifest.get('schema')!='language-model-project-v1':raise ValueError('Unknown package schema')
 for name,entry in manifest['files'].items():
  p=root/name
  if p.is_symlink() or not p.resolve().is_relative_to(root) or not p.is_file():raise ValueError('Unsafe or missing package file: '+name)
  if p.stat().st_size!=entry['bytes'] or sha(p)!=entry['sha256']:raise ValueError('File identity mismatch: '+name)
 return manifest

def main(root,out):
 manifest=verify_files(root);out.mkdir(parents=True,exist_ok=False)
 sys.path.insert(0,str(root/'src'))
 import torch
 import decoder_lab as d
 import text_corpus as text
 import epoch_resume as epoch
 torch.set_num_threads(1);torch.use_deterministic_algorithms(True)
 results={};negative={}
 for kind in ['synthetic','text']:
  evidence=json.loads((root/'runs'/kind/'report.json').read_text());rows,identity=(d.dataset(),d.manifest()) if kind=='synthetic' else text.load_corpus(root/'src/corpus/manifest.json')
  results[kind]={}
  for mode in ['head-only','full']:
   checkpoint=root/'runs'/kind/(mode+'.pt');model,opt,rng,state=d.restore(checkpoint,identity)
   evaluate=d.evaluate if kind=='synthetic' else text.evaluate_rows
   actual=evaluate(model,rows['validation']);expected=evidence[mode]['validation']
   error=max(abs(actual[k]-expected[k]) for k in ['nll','perplexity','accuracy','tokens']);assert error<=1e-7
   if kind=='synthetic':
    generated=d.generate(model);assert generated==evidence[mode]['generated']
    reference=d.snapshot_after_step(model,opt,rng,state['step'])
    cmd=[sys.executable,str(root/'src/decoder_lab.py'),'resume-worker','--checkpoint',str(checkpoint),'--output',str(out/(kind+'-'+mode+'.pt'))]
   else:
    generated=[0]
    with torch.no_grad():
     for _ in range(24):
      z,_=model(torch.tensor([generated]));n=int(z[0,-1].argmax());generated.append(n)
      if n==1:break
    generated=''.join(identity['tokenizer'][i] for i in generated);assert generated==evidence[mode]['generated']
    reference=text.snapshot(model,opt,rng,state['step'],rows['train'])
    cmd=[sys.executable,str(root/'src/text_corpus.py'),'--manifest',str(root/'src/corpus/manifest.json'),'--worker-checkpoint',str(checkpoint),'--output',str(out/(kind+'-'+mode+'.pt'))]
   process=subprocess.run(cmd,capture_output=True,text=True,timeout=120);(out/(kind+'-'+mode+'.log')).write_text(process.stdout+process.stderr);assert process.returncode==0
   recovered=torch.load(out/(kind+'-'+mode+'.pt'),weights_only=True);delta=d.maximum_difference(reference,recovered);assert delta<=1e-7
   results[kind][mode]={'validation':actual,'evaluation_max_abs':error,'new_process_next_update_max_abs':delta,'checkpoint_step':state['step'],'generated':generated,'compared':['next batch','loss','unclipped gradient','model','AdamW','sampler RNG','torch RNG']}
   if kind=='synthetic' and mode=='full':
    wrong_model,_,wrong_rng,wrong_state=d.restore(checkpoint,identity);wrong_opt=d.optimizer(wrong_model,'full');wrong=d.snapshot_after_step(wrong_model,wrong_opt,wrong_rng,wrong_state['step']);delta=d.maximum_difference(reference['parameters'],wrong['parameters']);assert delta>1e-7
    negative['reset_optimizer_same_model_batch_step']={'parameter_max_abs':delta,'same_batch':reference['record']['batch']==wrong['record']['batch'],'why':'Weights alone omit AdamW moments and step; sampler and completed update kept fixed.'}
 checkpoint=root/'runs/epoch/epoch-checkpoint.pt';reference=epoch.continue_steps(epoch.restore(checkpoint));path=out/'epoch-restored.pt'
 p=subprocess.run([sys.executable,str(root/'src/epoch_resume.py'),'--worker',str(checkpoint),'--output',str(path)],capture_output=True,text=True,timeout=120);(out/'epoch.log').write_text(p.stdout+p.stderr);assert p.returncode==0
 recovered=torch.load(path,weights_only=True);delta=d.maximum_difference(reference,recovered);assert delta<=1e-7
 historical=torch.load(root/'runs/epoch/restored.pt',weights_only=True);historical_delta=d.maximum_difference(reference,historical);assert historical_delta<=1e-7
 results['epoch']={'new_process_five_updates_max_abs':delta,'historical_snapshot_max_abs':historical_delta,'effective_targets':[r['effective_targets'] for r in reference],'lr_used':[r['lr_used'] for r in reference],'epochs':[r['epoch'] for r in reference],'compared':['tail batch','reshuffle','StepLR','loss','gradients','parameters','AdamW','sampler/torch RNG']}
 # A serialized checkpoint with the wrong dataset binding must be rejected even if readable.
 bad=torch.load(root/'runs/synthetic/full.pt',weights_only=True);bad['manifest']['version']='wrong-dataset';path=out/'wrong-identity.pt';torch.save(bad,path)
 try:d.restore(path)
 except ValueError:negative['wrong_dataset_rejected']=True
 else:raise AssertionError('Bad checkpoint binding accepted')
 result={'schema':'language-model-project-verification-v1','environment':d.environment(),'package_manifest_sha256':sha(root/'package-manifest.json'),'checked_file_count':len(manifest['files']),'results':results,'negative_controls':negative,'adaptation_extension':'E16 report/source identity included; 135M weights/training not rerun or bundled; no optimizer continuation claim','limits':['CPU same torch version only','Unsigned SHA manifest checks integrity against supplied manifest, not provenance','Local checkpoint files generated by this project only, weights_only=True','Main 160-step training evidence reused; only restoration updates executed here']}
 (out/'report.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps(result,ensure_ascii=False,indent=2));return result
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--package',type=Path,default=Path(__file__).parent);p.add_argument('--out',type=Path,required=True);a=p.parse_args();main(a.package.resolve(),a.out.resolve())
