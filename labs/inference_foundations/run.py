import argparse,json,platform
from pathlib import Path
import torch
from .common import dump,teacher,digest
from . import generation,gqa_cache,router,distill_quant

def main(out):
 out.mkdir(parents=True,exist_ok=True);torch.set_num_threads(1);m=teacher(out)
 r={'environment':{'python':platform.python_version(),'torch':torch.__version__,'device':'cpu','threads':1},'teacher':{'config':vars(m.config),'parameters':sum(p.numel() for p in m.parameters()),'steps':200,'seed':43,'hash':digest(m)},'generation':generation.run(m),'gqa_cache':gqa_cache.run(),'router':router.run(),'distillation':distill_quant.distill(m)}
 dump(out/'report-before-quantization.json',r)
 try:r['quantization']=distill_quant.quantize(m,out)
 except Exception as e:r['quantization']={'status':'failed','error_type':type(e).__name__,'error':str(e)};dump(out/'report.json',r);raise
 dump(out/'report.json',r);print(json.dumps({'gqa':r['gqa_cache'],'router_top1_grad':r['router']['top1_renormalized_task_router_gradient_max'],'distillation':[{k:v for k,v in z.items() if k in ['name','initial','final']} for z in r['distillation']['runs']],'quantization':{k:v for k,v in r['quantization'].items() if k not in ['modules','float_predictions','quant_predictions','truth','repeats']}},indent=2))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--out',type=Path,default=Path('lab-runs/inference-foundations'));main(p.parse_args().out)
