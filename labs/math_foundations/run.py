"""Small fixed-data math/embedding bridges; no model downloads or external APIs."""
from __future__ import annotations
import argparse,csv,json,math
from pathlib import Path
import numpy as np
import torch
from torch import nn
DT=torch.float64

def t(x,grad=False):return torch.tensor(x,dtype=DT,requires_grad=grad)
def val(x):return x.detach().tolist()
def setup():torch.set_num_threads(1);torch.use_deterministic_algorithms(True);torch.manual_seed(29)

def notation():
    x=np.array([1.,2.,3.]);y=np.array([2.,5.,8.]);terms=[(2*a+1-b)**2 for a,b in zip(x,y)]
    raw=np.array([2.,999.,8.]);mask=np.array([True,False,True]);weights=np.array([1.,0.,3.])
    return {'inputs':x.tolist(),'targets':y.tolist(),'squared_errors':terms,'loop_mean':sum(terms)/len(terms),'array_mean':float(((2*x+1-y)**2).mean()),'masked_values':raw[mask].tolist(),'effective_count':int(mask.sum()),'masked_mean':float(raw[mask].mean()),'weighted_mean':float(np.dot(weights,raw)/weights.sum()),'empty_mean':'undefined: count=0; do not fill with zero','probability':.8,'length':5000,'power':.8**5000,'loop_product':math.prod([.8]*5000),'log_product':5000*math.log(.8),'zero_log':'negative infinity in extended arithmetic; math.log(0) raises ValueError','unit':'predictions and targets dimensionless in this example; squared error dimensionless; natural log in nat'}

def geometry():
    query=np.array([0.,0.,1.]);candidates=np.array([[0.,0.,-1.],[.1,0.,.9]])
    distances=np.linalg.norm(candidates-query,axis=1);projected=np.linalg.norm(candidates[:,:2]-query[:2],axis=1)
    a=np.array([1.,0.]);b=np.array([1.,0.]);c=np.array([1.,1.]);rotation=np.array([[0.,-1.],[1.,0.]])
    return {'same_dot':[float(a@b),float(a@c)],'different_cosine':[float(a@b/np.linalg.norm(b)),float(a@c/np.linalg.norm(c))],'query':query.tolist(),'candidates':candidates.tolist(),'original_distances':distances.tolist(),'projected_distances':projected.tolist(),'original_nearest':int(np.argmin(distances)),'projected_nearest':int(np.argmin(projected)),'rotated_dot':float((rotation@a)@(rotation@c)),'zero_cosine':'undefined in mathematics; epsilon implementations specify a different boundary convention'}

def matrices():
    x=np.array([[1.,2.,3.],[-1.,0.,2.]]);weight=np.array([[1.,0.,-1.],[2.,1.,0.],[0.,-1.,2.],[1.,1.,1.]]);bias=np.array([.5,-.5,1.,0.])
    scalar=[[sum(row[k]*weight[j,k] for k in range(3))+bias[j] for j in range(4)] for row in x];array=x@weight.T+bias
    layer=nn.Linear(3,4).double()
    with torch.no_grad():layer.weight.copy_(t(weight));layer.bias.copy_(t(bias))
    error=None
    try:x@weight
    except ValueError as exc:error=str(exc)
    square=np.array([[1.,2.],[3.,4.]]);row=np.array([[1.,0.]])
    return {'shapes':{'X':list(x.shape),'framework_weight':list(weight.shape),'output':list(array.shape)},'scalar':scalar,'numpy':array.tolist(),'torch_linear':val(layer(t(x))),'column_sample_result':(weight@x.T+bias[:,None]).T.tolist(),'wrong_non_square_error':error,'square_correct':(row@square.T).tolist(),'square_wrong':(row@square).tolist()}

def differences():
    # Exact polynomial f=x^3-2x+1 at x=1.3, analytic derivative 3*x^2-2.
    x=1.3;exact=3*x*x-2;f=lambda z:z*z*z-2*z+1;rows=[]
    for power in range(1,17):
        h=10.**(-power);forward=(f(x+h)-f(x))/h;central=(f(x+h)-f(x-h))/(2*h)
        rows.append({'h':h,'forward':forward,'central':central,'forward_abs_error':abs(forward-exact),'central_abs_error':abs(central-exact)})
    point=np.array([1.,-1.]);g=np.array([3.,-1.]);direction=np.array([.6,.8]);q=lambda z:2*z[0]**2+z[0]*z[1]+z[1]**2
    return {'polynomial':'x^3-2x+1','x':x,'analytic':exact,'scan':rows,'point':point.tolist(),'gradient':g.tolist(),'unit_direction':direction.tolist(),'directional_derivative':float(g@direction),'loss_before':q(point),'steps':[{'eta':eta,'point':(point-eta*g).tolist(),'actual_loss':q(point-eta*g),'linear_prediction':q(point)-eta*float(g@g)} for eta in [.1,1.]],'relu_zero':{'left_derivative':0,'right_derivative':1,'central_difference':.5,'ordinary_derivative':'undefined'}}

def products():
    def h(x):a,b=x;return torch.stack((a*b,a+b,a*a+b))
    def f(x):z=h(x);return z[0]*z[1]+.5*z[2]**2
    x=t([2.,-1.]);d=t([1.,2.]);z,jd=torch.func.jvp(h,(x,),(d,));c=t([1.,-2.,3.]);primal,pullback=torch.func.vjp(h,x);gx=pullback(c)[0]
    eps=1e-5;fd=(h(x+eps*d)-h(x-eps*d))/(2*eps)
    def expanded(a,b):return .5*a**4+2*a*a*b+a*b*b+.5*b*b
    coordinate_fd=[]
    for i in range(2):
        plus=x.tolist();minus=x.tolist();plus[i]+=eps;minus[i]-=eps;coordinate_fd.append((expanded(*plus)-expanded(*minus))/(2*eps))
    seed_results=[]
    for seed in [0.,1.,-2.]:
        leaf=x.clone().requires_grad_();loss=f(leaf);gradient=torch.autograd.grad(loss,leaf,grad_outputs=t(seed))[0];seed_results.append({'seed':seed,'forward':loss.item(),'gradient':val(gradient)})
    return {'x':val(x),'direction':val(d),'h':val(z),'vjp_forward':val(primal),'jvp':val(jd),'jvp_difference':val(fd),'cotangent':val(c),'vjp':val(gx),'independent_expanded_gradient':coordinate_fd,'duality_left':float(c@jd),'duality_right':float(gx@d),'seed_results':seed_results,'explicit_jacobian_constructed':False}

def probability():
    table=[[18,12],[7,63]];r=sum(table[0]);s=table[0][0]+table[1][0];total=sum(map(sum,table))
    rates=[.5,.25,.8];prob=math.prod(rates);posterior=[]
    for prior in [.3,.01]:
        true=prior*.6;false=(1-prior)*.1;posterior.append({'prior':prior,'positive_probability':true+false,'posterior':true/(true+false)})
    return {'table':table,'N':total,'R_given_S':18/s,'S_given_R':18/r,'posteriors':posterior,'token_conditionals':rates,'sequence_probability':prob,'sequence_log_probability':sum(math.log(p) for p in rates),'conditions':['P(t1)','P(t2|t1)','P(t3|t1,t2)'],'zero_condition':'conditional ratio undefined when conditioning event probability is zero','causal_claim':False}

INITIAL=[[.9,.2],[1,.1],[-.3,.9],[-.2,1],[-1,-.1],[-.9,-.2],[.1,-1],[.2,-.9]]
TRAIN=[[0,2,1],[2,4,3],[4,6,5],[6,0,7],[1,3,0],[3,5,2],[5,7,4],[7,1,6]]
HOLDOUT=[[0,4,3],[4,0,7],[2,6,5],[6,2,1],[1,5,4],[5,1,0],[3,7,6],[7,3,2]]

def embedding():
    ids=torch.tensor(TRAIN,dtype=torch.long);initial=t(INITIAL);layer=nn.Embedding(8,2,scale_grad_by_freq=False,sparse=False).double()
    with torch.no_grad():layer.weight.copy_(initial)
    def loss(table,tau=.5):
        a,p,n=nn.functional.embedding(ids,table).unbind(1);gap=(a*p).sum(-1)-(a*n).sum(-1)
        return nn.functional.softplus(-gap/tau).mean()+.02*table.square().sum()/(2*16)
    def metrics(table):
        hold=torch.tensor(HOLDOUT);a,p,n=table[hold].unbind(1);gaps=(a*p).sum(-1)-(a*n).sum(-1)
        def nearest(metric):
            reps=table if metric=='dot' else table/table.norm(dim=1,keepdim=True)
            score=reps@reps.T;score.fill_diagonal_(-float('inf'));nnids=score.argmax(-1).tolist()
            return {'neighbors':nnids,'behavior_top1':sum(i%2==j%2 for i,j in enumerate(nnids))/8,'topic_top1':sum(i//2==j//2 for i,j in enumerate(nnids))/8}
        return {'known_id_new_edge_wins':int((gaps>0).sum()),'known_id_new_edge_ties':int((gaps==0).sum()),'holdout_size':8,'holdout_loss':nn.functional.softplus(-gaps/.5).mean().item(),'dot':nearest('dot'),'cosine':nearest('cosine')}
    # Independent scalar derivative, summed per role and normalized by number of triples.
    manual=torch.zeros_like(initial)
    for ai,pi,ni in TRAIN:
        a,p,n=INITIAL[ai],INITIAL[pi],INITIAL[ni];gap=sum(a[j]*(p[j]-n[j]) for j in range(2));coef=(1/(1+math.exp(gap/.5)))/(.5*8)
        for j in range(2):manual[ai,j]+=coef*(n[j]-p[j]);manual[pi,j]-=coef*a[j];manual[ni,j]+=coef*a[j]
    manual+=.02*initial/16
    first=loss(layer.weight);first.backward();gradient=layer.weight.grad.clone();before=metrics(layer.weight.detach());opt=torch.optim.SGD(layer.parameters(),lr=.6);logs=[]
    for step in range(100):
        opt.zero_grad(set_to_none=True);current=loss(layer.weight);current.backward();opt.step()
        if step in [0,9,49,99]:logs.append({'updates':step+1,'loss':loss(layer.weight).item(),**metrics(layer.weight.detach())})
    learned=layer.weight.detach();after=metrics(learned)
    repeat=nn.Embedding(8,2,scale_grad_by_freq=False,sparse=False).double();upstream=t([[1,2],[3,4],[-1,.5]]);(repeat(torch.tensor([2,2,5]))*upstream).sum().backward()
    rotation=t([[0,-1],[1,0]]);rotated=learned@rotation.T
    unseen=None
    try:layer(torch.tensor([8]))
    except (IndexError,RuntimeError) as exc:unseen=str(exc)
    # Cold-start alternative is a fixed topic-only least-squares feature encoder.
    # Opposite behavior groups share each topic feature; this representation cannot separate them.
    features=torch.nn.functional.one_hot(torch.arange(8)//2,4).to(DT);weights=torch.linalg.lstsq(features,learned).solution
    cold_feature=t([1,0,0,0]);cold=cold_feature@weights;scores=learned@cold;neighbor=int(scores.argmax())
    temperature=[]
    for tau in [.25,.5,1.]:
        e=initial.clone().requires_grad_();l=loss(e,tau);g=torch.autograd.grad(l,e)[0];temperature.append({'tau':tau,'initial_loss':l.item(),'gradient_norm':g.norm().item()})
    return {'config':{'updates':100,'lr':.6,'tau':.5,'lambda':.02,'regularization_denominator':16,'triples_per_update':8,'lookup_occurrences_per_update':24,'padding_idx':None,'max_norm':None,'scale_grad_by_freq':False,'sparse':False},'lookup_one_hot_max_error':float((nn.functional.embedding(torch.tensor([2,2,5]),initial)-nn.functional.one_hot(torch.tensor([2,2,5]),8).to(DT)@initial).abs().max()),'initial_table':INITIAL,'first_gradient':val(gradient),'manual_gradient':val(manual),'initial_loss':first.item(),'before':before,'after':after,'logs':logs,'learned_table':val(learned),'repeated_id_gradient':val(repeat.weight.grad),'rotation_dot_max_error':float((learned@learned.T-rotated@rotated.T).abs().max()),'rotation_loss_difference':abs(loss(learned).item()-loss(rotated).item()),'temperature':temperature,'unseen_id':{'id':8,'lookup_error':unseen,'topic':'户外','declared_behavior_group':'夜行组','topic_encoder_vector':val(cold),'topic_encoder_nearest_id':neighbor,'topic_hit':neighbor//2==0,'behavior_hit':neighbor%2==0,'known_same_topic_encoding_equal':bool(torch.equal(features[0]@weights,features[1]@weights)),'scope':'Feature encoder was fitted only to known-ID embeddings. Shared topic features cannot distinguish opposite behavior groups; one synthetic cold item is not a cold-start benchmark.'}}

def suite(output):
    out=Path(output);out.mkdir(parents=True,exist_ok=True);report={'environment':{'torch':str(torch.__version__),'numpy':np.__version__,'dtype':'float64','device':'cpu','threads':1},'M01':notation(),'M02':geometry(),'M03':matrices(),'M04':differences(),'M05':products(),'M06':probability(),'B09':embedding()}
    (out/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
    rows=report['M04']['scan']
    with (out/'difference-scan.csv').open('w') as f:w=csv.DictWriter(f,fieldnames=rows[0].keys());w.writeheader();w.writerows(rows)
    # A reproducible log-log error curve without an extra plotting dependency.
    def points(key):return ' '.join(f'{55+35*i},{50-20*max(-16,math.log10(max(1e-16,r[key])))}' for i,r in enumerate(rows))
    svg=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 660 440" role="img" aria-label="Finite difference error versus h, both log scales"><rect width="660" height="440" fill="white"/><text x="30" y="25">x^3-2x+1 at x=1.3; absolute derivative error</text><polyline points="{points("forward_abs_error")}" fill="none" stroke="#3366bb"/><polyline points="{points("central_abs_error")}" fill="none" stroke="#bb6633"/>'
    for i in range(16):svg+=f'<text x="{45+35*i}" y="400" font-size="10">-{i+1}</text>'
    for exponent in range(0,-17,-4):svg+=f'<text x="2" y="{55-20*exponent}" font-size="11">10^{exponent}</text>'
    svg+='<text x="200" y="425">x axis log10(h); blue forward / orange central</text></svg>';(out/'difference-scan.svg').write_text(svg)
    return report
if __name__=='__main__':
    setup();parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--output',type=Path,default=Path('lab-runs/math_foundations'));args=parser.parse_args();suite(args.output);print(args.output/'report.json')
