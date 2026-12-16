"""Six foundation bridges: exact page models, synthetic CPU diagnostics, no downloads."""
from __future__ import annotations
import argparse, copy, csv, json, math, subprocess, sys
from pathlib import Path
import torch
from torch import nn
from torch.utils.data import DataLoader, TensorDataset
DT=torch.float64

def tensor(x,grad=False):return torch.tensor(x,dtype=DT,requires_grad=grad)
def values(x):return x.detach().tolist()
def flat(xs):return torch.cat([x.detach().reshape(-1) for x in xs])
def setup():torch.set_num_threads(1);torch.use_deterministic_algorithms(True);torch.manual_seed(29)

def mlp():
    x=tensor([[0,0],[0,1],[1,0],[1,1]]);y=tensor([0,1,1,0])
    w=tensor([[1,1],[1,1]]);b=tensor([0,-1]);v=tensor([2,-4]);c=tensor(-1)
    z=x@w.T+b;h=z.relu();o=h@v+c
    scalar=[]
    for row in x.tolist():
        hidden=[max(0,sum(row[k]*w[j,k].item() for k in range(2))+b[j].item()) for j in range(2)]
        scalar.append(sum(hidden[j]*v[j].item() for j in range(2))+c.item())
    linear=(x@w.T+b)@v+c;collapsed=x@(v@w)+(v@b+c)
    zero=tensor([0.]*9,True)
    def zero_forward(p):return torch.tanh(x@p[:4].reshape(2,2).T+p[4:6])@p[6:8]+p[8]
    nn.functional.binary_cross_entropy_with_logits(zero_forward(zero),y).backward()
    dead=tensor([1,1,1,1,-5,-5,.8,-1.1,-.1],True)
    dh=(x@dead[:4].reshape(2,2).T+dead[4:6]).relu();do=dh@dead[6:8]+dead[8]
    nn.functional.binary_cross_entropy_with_logits(do,y).backward()
    activations=[]
    for a in [-8.,-1.,0.,1.,8.]:
        q=tensor(a,True);sig=q.sigmoid();tanh=q.tanh()
        activations.append({'z':a,'sigmoid':sig.item(),'sigmoid_derivative':(sig*(1-sig)).item(),'tanh':tanh.item(),'tanh_derivative':(1-tanh*tanh).item(),'relu_derivative':float(a>0)})
    return {'parameter_count':9,'x':values(x),'z':values(z),'hidden':values(h),'logits':values(o),'scalar_logits':scalar,'probabilities':values(o.sigmoid()),'linear_logits':values(linear),'collapsed_logits':values(collapsed),'tanh_zero_gradient':values(zero.grad),'dead_relu_gradient':values(dead.grad),'activations':activations}

def backprop():
    # Exact B.02 active preset: x=2,y=4,w=1,b=1,v=2,c=-1.
    def loss(p):w,b,v,c=p;return .5*(v*torch.relu(w*2+b)+c-4)**2
    p=tensor([1,1,2,-1],True);l=loss(p);l.backward();auto=p.grad.clone()
    eps=1e-5;finite=[]
    for j in range(4):
        up=p.detach().clone();down=up.clone();up[j]+=eps;down[j]-=eps;finite.append(((loss(up)-loss(down))/(2*eps)).item())
    # Shared parameter participates in two distinct outgoing edges.
    q=tensor(2,True);shared=q*3+q*q;shared.backward()
    broken=tensor(2,True);broken_output=broken*3+(broken*broken).detach();broken_output.backward()
    w,b,v,c=p.detach().tolist();z=w*2+b;activation=max(0,z);error=v*activation+c-4;local=1. if z>0 else 0.
    analytic=[error*v*local*2,error*v*local,error*activation,error]
    x=tensor([2,3],True);output=torch.stack((x[0]*x[1],x[0]+x[1]));seed=tensor([2,-1]);vjp=torch.autograd.grad(output,x,seed)[0]
    return {'loss':l.item(),'analytic':analytic,'autograd':values(auto),'finite_difference':finite,'before':values(p),'sgd_eta_01_after':values(p-.1*auto),'shared':{'w':2,'forward':shared.item(),'correct_gradient':q.grad.item(),'missing_second_path':broken.grad.item()},'vjp':{'x':[2,3],'seed':[2,-1],'output':values(output),'result':values(vjp)},'kink':{'autograd_relu_zero':0,'central_difference_relu_zero':.5,'meaning':'different at a nondifferentiable point; finite difference is not the derivative'}}

def batch():
    x=tensor([[1,2],[-1,1],[2,0]]);y=tensor([[2],[-1],[3]])
    w=tensor([[1,-1],[.5,1]],True);b=tensor([.5,-.5],True);v=tensor([[2],[-1]],True);c=tensor(.25,True);params=(w,b,v,c)
    def prediction(a):return (a@w+b).relu()@v+c
    pred=prediction(x);per=.5*(pred-y)**2;loss=per.mean();full=torch.autograd.grad(loss,params)
    micro=[]
    for sl in [slice(0,1),slice(1,3)]:micro.append(torch.autograd.grad((.5*(prediction(x[sl])-y[sl])**2).mean(),params))
    correct=[(a+2*b)/3 for a,b in zip(*micro)];wrong=[(a+b)/2 for a,b in zip(*micro)]
    bug=pred-y.squeeze(-1)
    sequence=tensor([[[1,2],[3,4],[9,9]],[[5,6],[9,9],[9,9]]]);mask=torch.tensor([[1,1,0],[1,0,0]],dtype=torch.bool)
    token_values=sequence.sum(-1);valid=token_values[mask]
    return {'shapes':{'X':list(x.shape),'W':list(w.shape),'y':list(y.shape),'prediction':list(pred.shape),'bad_residual':list(bug.shape),'sequence_BTD':list(sequence.shape)},'predictions':values(pred),'per_sample_half_square':values(per),'loss':loss.item(),'gradient':values(flat(full)),'weighted_gradient':values(flat(correct)),'wrong_equal_gradient':values(flat(wrong)),'broadcast_loss':(.5*bug**2).mean().item(),'valid_token_count':int(mask.sum()),'valid_token_values':values(valid),'token_mean':valid.mean().item(),'wrong_padded_mean':token_values.mean().item()}

INITIAL=[.4,.1,-.6,.2,.5,-.3,.05]
TRAIN_X=[-1,-.5,.5,1];TRAIN_Y=[-.8,-.5,.5,.8]
class Seven(nn.Module):
    def __init__(self):super().__init__();self.theta=nn.Parameter(tensor(INITIAL))
    def forward(self,x):
        w1,b1,w2,b2,v1,v2,c=self.theta
        return v1*torch.tanh(w1*x+b1)+v2*torch.tanh(w2*x+b2)+c

def loop(output):
    output=Path(output);output.mkdir(parents=True,exist_ok=True);model=Seven();x=tensor(TRAIN_X);y=tensor(TRAIN_Y)
    # Independent scalar formula for the exact browser first full-batch step.
    manual=[0.]*7
    for a,target in zip(TRAIN_X,TRAIN_Y):
        w1,b1,w2,b2,v1,v2,c=INITIAL;h1=math.tanh(w1*a+b1);h2=math.tanh(w2*a+b2);e=v1*h1+v2*h2+c-target;d1=e*v1*(1-h1*h1)/4;d2=e*v2*(1-h2*h2)/4
        for j,g in enumerate([d1*a,d1,d2*a,d2,e*h1/4,e*h2/4,e/4]):manual[j]+=g
    initial_loss=(.5*(model(x)-y)**2).mean();initial_loss.backward();first_gradient=values(model.theta.grad);first_after=values(model.theta-.15*model.theta.grad)
    model=Seven();opt=torch.optim.SGD(model.parameters(),lr=.15);gen=torch.Generator().manual_seed(29)
    loader=DataLoader(TensorDataset(x,y,torch.arange(4)),batch_size=3,shuffle=True,generator=gen,num_workers=0)
    vx=tensor([-.75,0,.75]);vy=tensor([-.65,0,.65]);logs=[];id_logs=[];updates=0
    for epoch in range(60):
        model.train();sum_loss=0.;count=0;epoch_ids=[]
        for bx,by,ids in loader:
            assert torch.equal(by,y[ids]),'labels lost alignment'
            opt.zero_grad(set_to_none=True);pred=model(bx);loss=(.5*(pred-by)**2).mean();loss.backward();opt.step();updates+=1
            sum_loss+=loss.item()*len(ids);count+=len(ids);epoch_ids.extend(ids.tolist())
        model.eval()
        with torch.no_grad():validation=(.5*(model(vx)-vy)**2).mean().item();fixed_train=(.5*(model(x)-y)**2).mean().item()
        logs.append({'epoch':epoch+1,'updates':updates,'online_train_loss':sum_loss/count,'fixed_train_loss':fixed_train,'validation_loss':validation});id_logs.append(epoch_ids)
    checkpoint=output/'seven.pt';config={'lr':.15,'epochs':60,'batch_size':3,'seed':29,'model':'Seven','data':'four public synthetic rows; separate three validation rows'}
    torch.save({'model':model.state_dict(),'config':config,'predictions':model(vx).detach()},checkpoint)
    loaded=output/'loaded.json';subprocess.run([sys.executable,str(Path(__file__).resolve()),'load','--output',str(loaded),'--checkpoint',str(checkpoint)],check=True,capture_output=True,text=True)
    return {'first_loss':initial_loss.item(),'first_gradient':first_gradient,'analytic_gradient':manual,'first_sgd_after':first_after,'config':config,'updates':updates,'sample_reads':240,'logs':logs,'epoch_ids':id_logs,'reload':json.loads(loaded.read_text()),'scope':'Inference checkpoint only; full continuation state belongs to B.14/labs/optimizers.'}

def init_probe():
    cases=[]
    for kind in ['zero','xavier','he']:
        for clip in [None,.1]:
            torch.manual_seed(29);model=nn.Sequential(nn.Linear(2,8),nn.ReLU(),nn.Linear(8,8),nn.ReLU(),nn.Linear(8,1)).double()
            for layer in model:
                if isinstance(layer,nn.Linear):
                    if kind=='zero':nn.init.zeros_(layer.weight)
                    elif kind=='he' and layer.out_features!=1:nn.init.kaiming_normal_(layer.weight,nonlinearity='relu')
                    else:nn.init.xavier_normal_(layer.weight,gain=1)
                    nn.init.zeros_(layer.bias)
            gen=torch.Generator().manual_seed(17);x=torch.randn(16,2,generator=gen,dtype=DT);y=(x[:,0]-.5*x[:,1]).unsqueeze(1)
            saved={};handles=[]
            def hook(name):
                def collect(module,inputs,out):out.retain_grad();saved[name]=out
                return collect
            for index,layer in enumerate(model):handles.append(layer.register_forward_hook(hook(str(index))))
            before=[p.detach().clone() for p in model.parameters()];pred=model(x);loss=(.5*(pred-y)**2).mean();loss.backward();raw=flat([p.grad for p in model.parameters()]);rows=[]
            for name,a in saved.items():rows.append({'layer':name,'shape':list(a.shape),'activation_mean':a.detach().mean().item(),'activation_variance':a.detach().var(unbiased=False).item(),'activation_second_moment':a.detach().square().mean().item(),'zero_fraction':(a.detach()==0).double().mean().item(),'activation_gradient_norm':a.grad.norm().item()})
            if clip is not None:nn.utils.clip_grad_norm_(model.parameters(),clip,error_if_nonfinite=True)
            used=flat([p.grad for p in model.parameters()]);opt=torch.optim.SGD(model.parameters(),lr=.05);opt.step()
            ratios=[]
            for (name,p),old in zip(model.named_parameters(),before):
                denominator=old.norm().item();update=(p.detach()-old).norm().item();ratios.append({'parameter':name,'parameter_norm':denominator,'update_norm':update,'update_to_parameter':update/denominator if denominator else None})
            for handle in handles:handle.remove()
            cases.append({'initialization':kind,'clip':clip,'loss':loss.item(),'raw_gradient_norm':raw.norm().item(),'used_gradient_norm':used.norm().item(),'layers':rows,'updates':ratios})
    return cases

def normalization():
    x=tensor([[1,3],[3,7]]);bn=nn.BatchNorm1d(2,eps=1,momentum=.5).double();ln=nn.LayerNorm(2,eps=1).double()
    bn.train();train=bn(x);running_mean=values(bn.running_mean);running_var=values(bn.running_var);bn.eval();evaluate=bn(x);snapshot=copy.deepcopy(bn.state_dict());bn(x);eval_unchanged=all(torch.equal(snapshot[k],v) for k,v in bn.state_dict().items())
    other=x.clone();other[1]=tensor([30,70]);bn.train();changed=bn(other)
    # 3D convention is N,C,L for BN1d versus B,T,D for LN(D).
    seq=tensor([[[1,3],[2,4],[3,5]],[[4,8],[5,9],[6,10]]]);bn3=nn.BatchNorm1d(2,eps=1,affine=False,track_running_stats=False).double();normalized=bn3(seq.transpose(1,2)).transpose(1,2);mu=seq.mean((0,1));var=seq.var((0,1),unbiased=False);manual=(seq-mu)/torch.sqrt(var+1)
    fail=None
    try:nn.BatchNorm1d(2).double().train()(tensor([[1,2]]))
    except ValueError as exc:fail=str(exc)
    # Cancellation and distinct pre/post normalization Jacobian-vector products.
    r=tensor([1,3],True);cancel=r+(-r);cancel.sum().backward()
    z=tensor([1,3],True);layer=nn.LayerNorm(2,eps=1).double();pre=z+.5*layer(z);post=layer(z+.5*z);seed=tensor([1,2]);pre_grad=torch.autograd.grad(pre,z,seed,retain_graph=True)[0];post_grad=torch.autograd.grad(post,z,seed)[0]
    return {'train_bn':values(train),'eval_bn':values(evaluate),'running_mean':running_mean,'running_variance':running_var,'eval_state_unchanged':eval_unchanged,'ln_train':values(ln(x)),'ln_eval':values(ln.eval()(x)),'changed_batch_first_bn':values(changed[0]),'changed_batch_first_ln':values(ln(other)[0]),'bn3_BTD':values(normalized),'bn3_manual':values(manual),'bn_singleton_error':fail,'cancel_input_gradient':values(r.grad),'pre_ln_output':values(pre),'post_ln_output':values(post),'pre_ln_vjp':values(pre_grad),'post_ln_vjp':values(post_grad)}

def suite(output):
    output=Path(output);output.mkdir(parents=True,exist_ok=True)
    report={'environment':{'torch':str(torch.__version__),'device':'cpu','dtype':'float64','threads':1},'B01':mlp(),'B02':backprop(),'B03':batch(),'B04':loop(output),'B06':init_probe(),'B07':normalization()}
    (output/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
    with (output/'training.csv').open('w') as f:
        writer=csv.DictWriter(f,fieldnames=report['B04']['logs'][0].keys());writer.writeheader();writer.writerows(report['B04']['logs'])
    # Dependency-free numeric diagnostic diagram; cells display actual measured values.
    cells=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 1180" role="img" aria-label="Initialization activation and gradient diagnostics"><rect width="760" height="1180" fill="white"/><text x="15" y="25" font-size="18">CPU float64: activation second moment / activation gradient norm</text>']
    diagnostic=[]
    for case in report['B06']:
        for row in case['layers']:
            record={'initialization':case['initialization'],'clip':case['clip'],**row};diagnostic.append(record)
            ypos=55+len(diagnostic)*34
            label=f"{case['initialization']} clip={case['clip']} layer={row['layer']}"
            cells.append(f'<rect x="10" y="{ypos-20}" width="735" height="30" fill="#edf4fb"/><text x="18" y="{ypos}" font-size="14">{label}</text><text x="385" y="{ypos}" font-size="14">{row["activation_second_moment"]:.6g}</text><text x="570" y="{ypos}" font-size="14">{row["activation_gradient_norm"]:.6g}</text>')
    cells.append('</svg>');(output/'initialization-diagnostics.svg').write_text(''.join(cells))
    with (output/'initialization-diagnostics.csv').open('w') as f:
        writer=csv.DictWriter(f,fieldnames=diagnostic[0].keys());writer.writeheader();writer.writerows(diagnostic)
    return report
if __name__=='__main__':
    setup();p=argparse.ArgumentParser(description=__doc__);p.add_argument('command',choices=['suite','load']);p.add_argument('--output',type=Path,required=True);p.add_argument('--checkpoint',type=Path);a=p.parse_args()
    if a.command=='load':
        saved=torch.load(a.checkpoint,weights_only=True);m=Seven();m.load_state_dict(saved['model']);m.eval()
        with torch.no_grad():pred=m(tensor([-.75,0,.75]))
        a.output.write_text(json.dumps({'new_process':True,'predictions':values(pred),'equal':torch.equal(pred,saved['predictions'])})+'\n')
    else:suite(a.output);print(a.output/'report.json')
