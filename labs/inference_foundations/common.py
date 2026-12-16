import hashlib,json
from pathlib import Path
import torch
from labs.transformer.decoder_lab import Config,Decoder,dataset,batch,evaluate,optimizer,update
CFG=Config(width=32,heads=4,layers=2,ff=64,context=16)
def dump(path,x):Path(path).write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def digest(m):return hashlib.sha256(b''.join(p.detach().cpu().numpy().tobytes() for p in m.parameters())).hexdigest()
def teacher(out):
 torch.set_num_threads(1);torch.manual_seed(43);m=Decoder(CFG);o=optimizer(m,'full');g=torch.Generator().manual_seed(143)
 for step in range(200):update(m,o,g,step)
 m.eval()
 for p in m.parameters():p.grad=None;p.requires_grad_(False)
 torch.save({'config':vars(CFG),'state':m.state_dict()},out/'teacher.pt');return m

def load_teacher(folder):
 s=torch.load(folder/'teacher.pt',weights_only=True);m=Decoder(Config(**s['config']));m.load_state_dict(s['state']);m.eval()
 for p in m.parameters():p.requires_grad_(False)
 return m
