"""Assemble a portable CPU project from existing, local E15 evidence.
Does not train, download, or change the frozen source labs.
"""
import argparse,hashlib,json,shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def main(out):
 out=out.resolve();out.mkdir(parents=True,exist_ok=False);provenance={}
 def copy(src,dest):
  source=ROOT/src;target=out/dest;target.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(source,target);provenance[dest]={'source':src,'source_sha256':sha(source)}
 for f in ['decoder_lab.py','epoch_resume.py','text_corpus.py']:copy('labs/transformer/'+f,'src/'+f)
 for p in sorted((ROOT/'labs/transformer/corpus').iterdir()):copy(str(p.relative_to(ROOT)),'src/corpus/'+p.name)
 for kind in ['synthetic','text']:
  for f in ['head-only.pt','full.pt','head-only.jsonl','full.jsonl','manifest.json','report.json']:copy('lab-runs/transformer/'+kind+'/'+f,'runs/'+kind+'/'+f)
 for f in ['epoch-checkpoint.pt','restored.pt','report.json']:copy('lab-runs/transformer/epoch-resume/'+f,'runs/epoch/'+f)
 copy('labs/language_model_project/check_package.py','check_package.py')
 copy('labs/language_model_project/PACKAGE_README.md','README.md')
 copy('requirements-labs.txt','requirements.txt')
 for f in ['requirements-labs.txt','requirements-labs-pretrained.txt','requirements-labs-pretrained-macos.lock']:copy(f,'optional/'+f)
 # Optional extension reproducer preserved without copying any 135M weights/cache.
 for p in sorted((ROOT/'labs/pretrained_adaptation').glob('*.py')):copy(str(p.relative_to(ROOT)),'optional/labs/pretrained_adaptation/'+p.name)
 for f in ['protocol.json','README.md']:copy('labs/pretrained_adaptation/'+f,'optional/labs/pretrained_adaptation/'+f)
 for p in sorted((ROOT/'labs/pretrained_adaptation/evidence').glob('*.json')):copy(str(p.relative_to(ROOT)),'optional/labs/pretrained_adaptation/evidence/'+p.name)
 # Check original E16 source digests rather than quietly relabeling a changed script.
 e16=json.loads((ROOT/'labs/pretrained_adaptation/evidence/report.json').read_text())
 for name,digest in e16['source_sha256'].items():
  if sha(ROOT/name)!=digest:raise ValueError('E16 evidence/source drift: '+name)
 if sha(ROOT/'labs/pretrained_adaptation/protocol.json')!=e16['protocol_sha256']:raise ValueError('E16 protocol drift')
 manifest={'schema':'language-model-project-v1','purpose':'Portable core package: synthetic and document LM evaluation + checkpoint continuation, with optional historical E16 evidence','files':{str(p.relative_to(out)):{'bytes':p.stat().st_size,'sha256':sha(p),**provenance.get(str(p.relative_to(out)),{})} for p in sorted(out.rglob('*')) if p.is_file()},'core_dependencies':{'python':'3.12','torch':'2.9.1','numpy':'2.3.5'},'training':'Reuse existing 160 updates per mode per corpus. Rebuild commands supplied; no silent retraining.','extension':'Optional 135M model files omitted. E16 inference reload/merge evidence is distinct from training state continuation.','security':'No signature. Compare manifest via trusted channel; load only this project\u2019s checkpoints.'}
 (out/'package-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'files':len(manifest['files']),'bytes':sum(v['bytes'] for v in manifest['files'].values()),'manifest_sha256':sha(out/'package-manifest.json')},indent=2))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--out',type=Path,required=True);main(p.parse_args().out)
