"""Pinned LLaVA config, limited no-resize synthetic processor, meta parameter inventory."""
import json,hashlib,argparse
from pathlib import Path
import numpy as np
import torch
from torch import nn
ROOT=Path(__file__).parent/'llava-config'

def load():
 p=json.loads((ROOT/'provenance.json').read_text())
 for name,info in p['files'].items():
  if hashlib.sha256((ROOT/name).read_bytes()).hexdigest()!=info['sha256']:raise ValueError('snapshot hash mismatch')
 return json.loads((ROOT/'config.json').read_text()),json.loads((ROOT/'preprocessor_config.json').read_text())

def process(image,config):
 # Exactly exercise config's identity resize case; no undocumented interpolation substitute.
 if image.dtype!=np.uint8 or image.ndim!=3 or image.shape[2]!=3:raise ValueError('RGB uint8 required')
 if min(image.shape[:2])!=config['size']['shortest_edge']:raise ValueError('this limited path requires shortest edge already 336; bicubic resize is not implemented')
 h,w=config['crop_size']['height'],config['crop_size']['width'];y=(image.shape[0]-h)//2;x=(image.shape[1]-w)//2
 crop=image[y:y+h,x:x+w];pixels=(crop.astype(np.float32)*np.float32(config['rescale_factor'])-np.array(config['image_mean'],dtype=np.float32))/np.array(config['image_std'],dtype=np.float32)
 return pixels.transpose(2,0,1)[None],(y,x)

class Inventory(nn.Module):
 """Own meta inventory of parameter shapes, NOT official model construction or pretrained load."""
 def __init__(self,config):
  super().__init__();self.vision=nn.ParameterDict();self.projector=nn.ParameterDict();self.language=nn.ParameterDict()
  def add(group,key,*shape):group[key]=nn.Parameter(torch.empty(shape,device='meta'))
  v=config['vision_config'];d=v['hidden_size'];f=v['intermediate_size'];p=v['patch_size'];n=(v['image_size']//p)**2+1
  add(self.vision,'patch',d,3,p,p);add(self.vision,'cls',d);add(self.vision,'position',n,d)
  for label in ('pre','post'):
   for name in ('weight','bias'):add(self.vision,label+'_'+name,d)
  for layer in range(v['num_hidden_layers']):
   for name in ('q','k','v','o'):add(self.vision,f'l{layer}_{name}_weight',d,d);add(self.vision,f'l{layer}_{name}_bias',d)
   for name in ('ln1','ln2'):
    for suffix in ('weight','bias'):add(self.vision,f'l{layer}_{name}_{suffix}',d)
   add(self.vision,f'l{layer}_up',f,d);add(self.vision,f'l{layer}_up_bias',f);add(self.vision,f'l{layer}_down',d,f);add(self.vision,f'l{layer}_down_bias',d)
  # Omitted Llama fields resolved from Transformers v4.36.0 LlamaConfig defaults.
  t=config['text_config'];h=t.get('hidden_size',4096);f=t.get('intermediate_size',11008);layers=t.get('num_hidden_layers',32);vocab=t['vocab_size']
  add(self.projector,'linear1_weight',h,d);add(self.projector,'linear1_bias',h);add(self.projector,'linear2_weight',h,h);add(self.projector,'linear2_bias',h)
  add(self.language,'embedding',vocab,h);add(self.language,'head',vocab,h);add(self.language,'final_norm',h)
  for i in range(layers):
   for name in ('q','k','v','o'):add(self.language,f'l{i}_{name}',h,h)
   for name in ('gate','up'):add(self.language,f'l{i}_{name}',f,h)
   add(self.language,f'l{i}_down',h,f)
   for name in ('norm1','norm2'):add(self.language,f'l{i}_{name}',h)
 def stage(self,stage):
  if stage not in ('alignment','instruction'):raise ValueError('invalid stage')
  for p in self.vision.parameters():p.requires_grad_(False)
  for p in self.projector.parameters():p.requires_grad_(True)
  for p in self.language.parameters():p.requires_grad_(stage=='instruction')
  return {name:{'total':sum(p.numel() for p in group.parameters()),'trainable':sum(p.numel() for p in group.parameters() if p.requires_grad)} for name,group in [('vision',self.vision),('projector',self.projector),('language',self.language)]}

def run():
 torch.set_num_threads(1);c,p=load();image=np.zeros((336,504,3),dtype=np.uint8);image[:,:,1]=128;image[:,:84,0]=255;image[:,420:,2]=255
 pixels,origin=process(image,p);patch=c['vision_config']['patch_size'];patches=torch.from_numpy(pixels.copy()).unfold(2,patch,patch).unfold(3,patch,patch)
 assert patches.shape==(1,3,24,24,14,14)
 inv=Inventory(c);stages={s:inv.stage(s) for s in ('alignment','instruction')}
 # Independent algebraic formulas, not sum of this class's individual tensor shapes.
 d=1024;f=4096;h=4096;ff=11008;vocab=32064
 formula={'vision':3*14**2*d+d+577*d+4*d+24*(4*d*d+2*d*f+9*d+f),'projector':d*h+h+h*h+h,'language':2*vocab*h+h+32*(4*h*h+3*h*ff+2*h)}
 assert formula=={k:v['total'] for k,v in stages['alignment'].items()}
 return {'protocol':'llava-config-shapes-v1','revision':'e2214c2851fadaf9241c9f9ac91dcdee51981021','source_implementation':'transformers v4.36.0','environment':{'torch':torch.__version__,'numpy':np.__version__},'input_shape':list(image.shape),'resize_shape':list(image.shape),'resize_scope':'identity resize only; no general bicubic implementation','crop_origin_yx':list(origin),'pixel_values_shape':list(pixels.shape),'pixel_top_left':pixels[0,:,0,0].tolist(),'crop_loses_red_blue_edge_markers':bool(np.all(image[origin[0]:origin[0]+336,origin[1]:origin[1]+336,0]==0) and np.all(image[:,84:420,2]==0)),'patch_grid':[24,24],'patches':576,'vision_sequence_with_cls':577,'selected_vision_layer':c['vision_feature_layer'],'selected_tokens':576,'connector_shape':[1,576,4096],'toy_text_positions':20,'merged_positions':596,'image_placeholder_positions_before_expansion':1,'stages':stages,'parameter_formula':formula,'all_inventory_tensors_meta':all(p.is_meta for p in inv.parameters()),'evidence_level':'config + limited own processor + custom meta inventory; no AutoProcessor/AutoModel invocation, no weights or encoder forward','official_processor_pixel_parity_measured':False,'training_performed':False}
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--out',default='lab-runs/architecture-variants/multimodal.json');a=p.parse_args();r=run();Path(a.out).parent.mkdir(parents=True,exist_ok=True);Path(a.out).write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n');print(json.dumps(r,ensure_ascii=False,indent=2))
