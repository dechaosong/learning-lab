import copy,torch
from torch import nn
X=torch.tensor([[-2.,-1.],[-1.5,1.],[-1.,-.5],[-.5,1.],[.5,-1.],[1.,.5],[1.5,-.5],[2.,1.]])
Y=torch.tensor([-1.,-1.,-1.,-1.,1.,1.,1.,1.])
EXPERT=torch.tensor([-1.,0.,1.])
def forward(router,x,k=2):
 p=router(x).softmax(-1);values,indices=p.topk(k,sorted=True);g=values/values.sum(-1,keepdim=True);output=(g*EXPERT[indices]).sum(-1);counts=torch.bincount(indices.flatten(),minlength=3);f=counts.detach()/indices.numel();aux=3*(f*p.mean(0)).sum();return output,aux,p,indices,g,counts

def snapshot(m):
 with torch.no_grad():
  out,aux,p,ix,g,counts=forward(m,X);capacity=3;used=[0]*3;drop=[];dropped_output=torch.zeros(len(X))
  for i in range(len(X)):
   for j,e in enumerate(ix[i].tolist()):
    accepted=used[e]<capacity;used[e]+=1
    if accepted:dropped_output[i]+=g[i,j]*EXPERT[e]
    else:drop.append({'token':i,'expert':e})
  return {'pre_capacity_load':counts.tolist(),'requests':16,'tokens':8,'capacity_per_expert':capacity,'dropped_branches':drop,'queue_rounds':max((int(c)+capacity-1)//capacity for c in counts),'task_mse':((out-Y)**2).mean().item(),'aux':aux.item(),'drop_task_mse':((dropped_output-Y)**2).mean().item(),'outputs':out.tolist(),'drop_outputs':dropped_output.tolist(),'targets':Y.tolist(),'probabilities':p.tolist(),'selected':ix.tolist(),'gates':g.tolist()}
def run():
 rows=[]
 for strength in [0.,.2]:
  torch.manual_seed(83);m=nn.Linear(2,3,bias=False);opt=torch.optim.SGD(m.parameters(),lr=.3);initial=snapshot(m);trace=[]
  for step in range(100):
   opt.zero_grad();out,aux,p,ix,g,c=forward(m,X);task=((out-Y)**2).mean();loss=task+strength*aux;loss.backward();gn=m.weight.grad.norm().item();opt.step()
   trace.append({'step':step+1,'task_mse':task.item(),'aux_loss':aux.item(),'aux_weight':strength,'gradient_norm':gn,'pre_capacity_load':c.tolist(),'would_drop':sum(max(0,int(n)-3) for n in c)})
  rows.append({'aux_weight':strength,'initial':initial,'final':snapshot(m),'trace':trace,'router_parameters':6,'expert_parameters':0,'expert_kind':'fixed scalar function outputs[-1,0,1]; not trained FFN experts','training_policy':'all top2 requests eventually served (queue); drop is an evaluation counterfactual, no post-drop gate renormalization'})
 torch.manual_seed(83);m=nn.Linear(2,3,bias=False);out,*_=forward(m,X,k=1);((out-Y)**2).mean().backward()
 return {'runs':rows,'top1_renormalized_task_router_gradient_max':m.weight.grad.abs().max().item(),'limits':'Router-only training on8 fixed synthetic tokens, no held-out quality claim. Top-k indices nondifferentiable, selected normalized gates differentiable; auxiliary form uses top2 request fraction, not original Switch top1 coefficient convention. No distributed communication measured.'}
