"""Real CPU tensor path, custom explicit preprocessing, official random tiny modules.
No pretrained vision checkpoint; this checks interfaces, never semantic ability.
"""
import argparse,hashlib,json,platform
from pathlib import Path
import torch,transformers
import torch.nn.functional as F
from transformers import CLIPVisionConfig,CLIPVisionModel,LlamaConfig,LlamaForCausalLM

def preprocess(pixels):
 assert pixels.shape==(3,16,24) and pixels.dtype==torch.uint8
 # Source is already short-edge 16: identity resize, center crop x=4:20.
 cropped=pixels[:,:,4:20].float()/255
 mean=torch.tensor([.48145466,.4578275,.40821073])[:,None,None]
 std=torch.tensor([.26862954,.26130258,.27577711])[:,None,None]
 return (cropped-mean)/std

def experiment():
 torch.set_num_threads(1);torch.manual_seed(131)
 image=torch.zeros(3,16,24,dtype=torch.uint8);image[0]=255;image[:,4:12,8:16]=torch.tensor([0,255,0],dtype=torch.uint8)[:,None,None]
 occluded=image.clone();occluded[:,4:12,8:16]=0
 border=image.clone();border[:,:,:4]=127;border[:,:,20:]=127
 cfg=CLIPVisionConfig(hidden_size=16,intermediate_size=32,num_hidden_layers=1,num_attention_heads=4,image_size=16,patch_size=4,attention_dropout=0)
 visual=CLIPVisionModel(cfg).eval();projector=torch.nn.Linear(16,12,bias=False).eval()
 decoder=LlamaForCausalLM(LlamaConfig(vocab_size=17,hidden_size=12,intermediate_size=24,num_hidden_layers=1,num_attention_heads=3,num_key_value_heads=1,max_position_embeddings=64,attention_dropout=0,attention_bias=False,mlp_bias=False,tie_word_embeddings=False)).eval()
 for module in [visual,projector,decoder]:
  for p in module.parameters():p.requires_grad_(False)
 def run(pixels):
  x=preprocess(pixels)[None]
  with torch.inference_mode():
   patches=visual.vision_model.embeddings.patch_embedding(x) # actual Conv2d
   features=visual(x).last_hidden_state # includes CLS
   projected=projector(features[:,1:,:]) # discard CLS, 16 image positions
   textids=torch.tensor([[1,5,6]]);text=decoder.get_input_embeddings()(textids)
   inputs=torch.cat([text[:,:1],projected,text[:,1:]],1) # BOS, image, two prompt IDs
   assert inputs.shape==(1,19,12)
   out=decoder(inputs_embeds=inputs,attention_mask=torch.ones(1,19,dtype=torch.long),position_ids=torch.arange(19)[None],use_cache=False)
  return {'normalized_pixels':x.tolist(),'patch_projection':patches.tolist(),'vision_tokens':features.tolist(),'projected_tokens':projected.tolist(),'language_input':inputs.tolist(),'last_logits':out.logits[0,-1].tolist(),'next_token_id':int(out.logits[0,-1].argmax()),'shapes':{'pixels':list(x.shape),'conv_patches':list(patches.shape),'vision_including_cls':list(features.shape),'image_tokens':list(projected.shape),'language_input':list(inputs.shape),'logits':list(out.logits.shape)}}
 results={name:run(p) for name,p in [('original',image),('center_occluded',occluded),('cropped_border_changed',border)]}
 original=results['original'];delta={k:float((torch.tensor(v['last_logits'])-torch.tensor(original['last_logits'])).abs().max()) for k,v in results.items()}
 # Independent patch projection: unroll a 4x4x3 patch then linear dot, not Conv2d.
 x=preprocess(image)[None];blocks=F.unfold(x,kernel_size=4,stride=4).transpose(1,2)
 manual=blocks@visual.vision_model.embeddings.patch_embedding.weight.reshape(16,-1).T
 actual=torch.tensor(original['patch_projection']).flatten(2).transpose(1,2)
 patch_error=float((manual-actual).abs().max());assert patch_error<1e-5 and delta['cropped_border_changed']==0
 return {'runtime':{'python':platform.python_version(),'torch':torch.__version__,'transformers':transformers.__version__,'device':'cpu','threads':1},'seed':131,'weights':'all random, no learned visual-language alignment; no pretrained checkpoint loaded','preprocessing':{'implementation':'explicit torch tensor operations; NOT CLIPImageProcessor parity','source_shape':[3,16,24],'source_license':'original synthetic CC0 teaching pixels','resize':'identity: short edge already16','crop_xywh':[4,0,16,16],'rescale':1/255,'mean':[.48145466,.4578275,.40821073],'std':[.26862954,.26130258,.27577711],'occlusion':'central8x8 set RGB0 BEFORE normalization; black is not normalized zero','feature_selection':'last layer, remove CLS; not claiming LLaVA penultimate layer contract'},'config':{'vision':cfg.to_dict(),'language':decoder.config.to_dict()},'parameters':{name:{'total':sum(p.numel() for p in module.parameters()),'trainable':sum(p.numel() for p in module.parameters() if p.requires_grad)} for name,module in [('vision',visual),('projector',projector),('language',decoder)]},'pixels':{'original':image.tolist(),'center_occluded':occluded.tolist(),'cropped_border_changed':border.tolist()},'results':results,'logit_max_differences':delta,'independent_unfold_linear_vs_conv_error':patch_error,'position_budget':{'bos':1,'image':16,'text':2,'input':19,'reserved_output':4,'requested_total':23,'configured_max':64},'limits':['No pretrained VLM, no image task accuracy, no vision-language training.','Pixel effects on random logits prove a numerical dependency only.','No resizing interpolation tested: identity resize and explicit center crop only.','No official processor parity and no GPU/latency/memory benchmark.','Small custom image16/patch4 differs from all cited pretrained model configurations.']}
def main(out):
 out.mkdir(parents=True,exist_ok=False);r=experiment();(out/'vision-report.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'shapes':r['results']['original']['shapes'],'deltas':r['logit_max_differences'],'parameters':r['parameters'],'patch_error':r['independent_unfold_linear_vs_conv_error']},indent=2))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--out',type=Path,required=True);main(p.parse_args().out)
