"""Fixed CPU numerical bridges for M.07-M.12; all data are synthetic and public."""
from __future__ import annotations
import argparse,csv,itertools,json,math
from pathlib import Path
import numpy as np
import torch
from torch import nn
DT=torch.float64

def t(x,grad=False):return torch.tensor(x,dtype=DT,requires_grad=grad)
def val(x):return x.detach().tolist()
def setup():torch.set_num_threads(1);torch.use_deterministic_algorithms(True);torch.manual_seed(29)

def moments():
    x=t([0,1,2,3]);y=t([0,2,1,3]);p=t([1,2,1,4])/8;mu=(x*p).sum();variance=((x-mu)**2*p).sum();my=(y*p).sum();cov=((x-mu)*(y-my)*p).sum()
    batches=np.array(list(itertools.product([1.,3.],repeat=4)));means=batches.mean(1);copied=np.repeat(np.array([[1.],[3.]]),4,axis=1).mean(1)
    rng=np.random.default_rng(29);sample=rng.choice([1.,3.],size=(2000,4));reward=t([1,2,3,4]);m=reward.mean();desc=reward.var(correction=0);unbiased=reward.var(correction=1)
    first=second=0.;ema=[]
    for step,g in enumerate([1.,3.],1):
        first=.5*first+.5*g;second=.5*second+.5*g*g;ema.append({'step':step,'gradient':g,'ema':first,'second_raw_moment_ema':second,'corrected_ema':first/(1-.5**step),'corrected_second':second/(1-.5**step)})
    return {'mean':mu.item(),'second_moment':(x*x*p).sum().item(),'variance':variance.item(),'covariance':cov.item(),'gradient_distribution':[1,3],'all_16_independent_batch_means':means.tolist(),'exact_independent_mean_variance':float(means.var()),'copied_observation_mean_variance':float(copied.var()),'simulation_repeats':2000,'simulation_mean_variance':float(sample.mean(1).var()),'reward':val(reward),'descriptive_variance':desc.item(),'sample_variance':unbiased.item(),'standardized_reward':val((reward-m)/desc.sqrt()),'singleton_sample_variance':'undefined: n-1=0','ema':ema,'scope':'Expectation/variance are over independent draws at fixed parameters; copied observations are dependent.'}

def likelihood():
    y=t([1,1,1,0]);theta=t(.75);z=torch.logit(theta).expand_as(y);bce_sum=nn.functional.binary_cross_entropy_with_logits(z,y,reduction='sum');bce_mean=nn.functional.binary_cross_entropy_with_logits(z,y)
    prior=torch.distributions.Beta(t(2),t(2));posterior=torch.distributions.Beta(t(5),t(3));grid=t([.1,.5,2/3,.9]);density=posterior.log_prob(grid).exp()
    w=t(3.,True);data_sum=4*.5*(w-1)**2;sum_objective=data_sum+w*w/4;mean_objective=data_sum/4+w*w/16;wrong_mean=data_sum/4+w*w/4
    gs=torch.autograd.grad(sum_objective,w,retain_graph=True)[0];gm=torch.autograd.grad(mean_objective,w,retain_graph=True)[0];gw=torch.autograd.grad(wrong_mean,w)[0]
    return {'records':[1,1,1,0],'mle':.75,'likelihood':.75**3*.25,'sum_nll':bce_sum.item(),'mean_nll':bce_mean.item(),'posterior_shape':[5,3],'map_theta':2/3,'posterior_predictive':posterior.mean.item(),'grid':val(grid),'posterior_density':val(density),'logit_density_peak_mapped_to_theta':5/8,'regularization':{'n':4,'prior_variance':2,'w':3,'sum_objective':sum_objective.item(),'equivalent_mean_objective':mean_objective.item(),'wrong_mean_objective':wrong_mean.item(),'sum_gradient':gs.item(),'equivalent_mean_gradient':gm.item(),'wrong_mean_gradient':gw.item(),'sum_and_equivalent_mean_optimum':8/9,'wrong_mean_optimum':2/3},'no_data_mle':'all theta tie','beta_half_half_map':'unbounded density at both boundaries; no unique finite peak'}

def information():
    p=t([[.5,.25,.25],[.5,.25,.25]]);q=t([[.25,.25,.5],[.25,.25,.5]]);logq=q.log();point=nn.functional.kl_div(logq,p,reduction='none');ce=nn.functional.cross_entropy(logq,p,reduction='none');entropy=-(p*p.log()).sum(-1)
    logits=t([[0.,0.,0.]],True);target=p[:1];loss=nn.functional.cross_entropy(logits,target);gradient=torch.autograd.grad(loss,logits)[0]
    extreme=t([[1000.,0.,-1000.]]);logsoft=nn.functional.log_softmax(extreme,dim=-1);extreme_ce=nn.functional.cross_entropy(extreme,target)
    return {'p':val(p),'q':val(q),'entropy_per_row':val(entropy),'cross_entropy_per_row':val(ce),'kl_pointwise':val(point),'kl_batchmean':nn.functional.kl_div(logq,p,reduction='batchmean').item(),'kl_sum':point.sum().item(),'kl_element_mean':point.mean().item(),'reverse_kl':nn.functional.kl_div(p.log(),q,reduction='batchmean').item(),'asymmetric_forward':nn.functional.kl_div(t([[.5,.5]]).log(),t([[.8,.2]]),reduction='batchmean').item(),'asymmetric_reverse':nn.functional.kl_div(t([[.8,.2]]).log(),t([[.5,.5]]),reduction='batchmean').item(),'logit_gradient':val(gradient),'extreme_logits':val(extreme),'stable_log_softmax':val(logsoft),'display_probability':val(logsoft.exp()),'stable_extreme_ce':extreme_ce.item(),'support_conflict':'p_i>0,q_i=0 exactly implies +infinity; do not replace with display-underflow zero','bit_conversion':'divide nat by ln(2)','scope':'Soft targets sum to one, no class weights, no smoothing, N=2,C=3.'}

def low_rank():
    matrix=np.array([[3.,0.],[0.,1.],[0.,0.]]);u,s,vh=np.linalg.svd(matrix,full_matrices=False);rows=[]
    for rank in range(3):
        reconstruction=(u[:,:rank]*s[:rank])@vh[:rank];rows.append({'rank':rank,'reconstruction':reconstruction.tolist(),'frobenius_error':float(np.linalg.norm(matrix-reconstruction)),'tail_squared_sum':float((s[rank:]**2).sum())})
    b=np.array([[1.],[2.],[3.]]);a=np.array([[2.,-1.]]);delta=b@a
    tiny=np.diag([1.,1e-12]);thresholds=[1e-14,1e-10];ranks=[int(np.linalg.matrix_rank(tiny,tol=tol)) for tol in thresholds]
    centered=matrix-matrix.mean(0);cu,cs,cvh=np.linalg.svd(centered,full_matrices=False)
    return {'matrix':matrix.tolist(),'U_shape':list(u.shape),'S':s.tolist(),'Vh_shape':list(vh.shape),'truncations':rows,'BA':delta.tolist(),'BA_shape':list(delta.shape),'BA_rank':int(np.linalg.matrix_rank(delta)),'factor_parameters':int(a.size+b.size),'dense_parameters':int(delta.size),'tiny_singular_values':[1,1e-12],'tolerances':thresholds,'numerical_ranks':ranks,'centered_PCA_singular_values':cs.tolist(),'PCA_mean':matrix.mean(0).tolist(),'scope':'Truncated SVD optimizes Frobenius reconstruction of this matrix; BA is an update factorization, not an SVD of pretrained weights.'}

def curvature():
    f=lambda x:.5*x[0]**2+50*x[1]**2;x=t([1.,1.]);h=torch.func.hessian(f)(x);eigen=torch.linalg.eigvalsh(h)
    trajectories=[]
    for name,eta,precondition in [('original',.015,t([1,1])),('scaled',.5,t([1,.01])),('unstable',.025,t([1,1]))]:
        point=x.clone();rows=[{'step':0,'point':val(point),'loss':f(point).item()}]
        for step in range(1,9):point=point-eta*precondition*torch.func.grad(f)(point);rows.append({'step':step,'point':val(point),'loss':f(point).item()})
        trajectories.append({'name':name,'eta':eta,'diagonal_preconditioner':val(precondition),'rows':rows})
    saddle=lambda x:.5*(x[0]**2-x[1]**2);sp=t([1.,2.]);g=torch.func.grad(saddle)(sp);sh=torch.func.hessian(saddle)(sp);direction=torch.linalg.solve(sh,-g)
    # Scalar HVP identity independently checks an automatic Hessian without comparing its eigenvectors.
    d=t([.6,.8]);eps=1e-4;second=(f(x+eps*d)-2*f(x)+f(x-eps*d))/(eps*eps)
    return {'hessian':val(h),'eigenvalues':val(eigen),'condition_number':float(eigen[-1]/eigen[0]),'stable_eta_open_interval':[0,.02],'direction':val(d),'direction_curvature':float(d@h@d),'direction_second_difference':second.item(),'trajectories':trajectories,'scaled_coordinates':'z=[u,10v], f=.5||z||^2; gradient step in z maps to P=diag(1,.01) in x','newton_failure':{'point':val(sp),'gradient':val(g),'direction':val(direction),'g_dot_p':float(g@direction),'before':saddle(sp).item(),'after':saddle(sp+direction).item()}}

def paired_interval(a,b,repeats=2000,seed=29):
    a=np.asarray(a,dtype=float);b=np.asarray(b,dtype=float)
    if a.shape!=b.shape or a.ndim!=1 or len(a)<2:raise ValueError('paired arrays need equal shape and at least two independent units')
    difference=a-b;ix=np.random.default_rng(seed).integers(0,len(a),(repeats,len(a)));means=difference[ix].mean(1);ordered=np.sort(means)
    def nearest(q):return float(ordered[max(0,math.ceil(q*repeats)-1)])
    return {'effect_mean_loss_A_minus_B':float(difference.mean()),'interval_95_percentile':[nearest(.025),nearest(.975)],'standard_error_bootstrap':float(means.std(ddof=1)),'units':len(a),'resamples':repeats,'seed':seed,'method':'paired percentile, nearest rank; approximate coverage, not BCa','differences':difference.tolist()}

def statistics():
    gen=torch.Generator().manual_seed(20261029);trainx=torch.randn(48,2,generator=gen,dtype=DT);trainy=(trainx[:,0]*trainx[:,1]+.3*trainx[:,0]).unsqueeze(1)
    testx=torch.randn(16,2,generator=gen,dtype=DT);testy=(testx[:,0]*testx[:,1]+.3*testx[:,0]).unsqueeze(1)
    # Eight independently generated users, each with three related sessions.
    userbase=torch.randn(8,1,2,generator=gen,dtype=DT);sessions=userbase+.1*torch.randn(8,3,2,generator=gen,dtype=DT);usery=(sessions[:,:,0]*sessions[:,:,1]+.3*sessions[:,:,0]).unsqueeze(-1)
    runs=[];fixed=None
    for seed in [11,22,33]:
        models=[]
        for nonlinear in [False,True]:
            torch.manual_seed(seed);m=(nn.Sequential(nn.Linear(2,8),nn.Tanh(),nn.Linear(8,1)) if nonlinear else nn.Linear(2,1)).double();opt=torch.optim.Adam(m.parameters(),lr=.03,foreach=False)
            for _ in range(60):opt.zero_grad(set_to_none=True);loss=(.5*(m(trainx)-trainy)**2).mean();loss.backward();opt.step()
            m.eval();models.append(m)
        with torch.no_grad():
            losses=[(.5*(m(testx)-testy)**2).reshape(-1).numpy() for m in models];userloss=[(.5*(m(sessions)-usery)**2).squeeze(-1).numpy() for m in models]
        runs.append({'seed':seed,'updates_each':60,'train_samples_read_each':2880,'loss_A':float(losses[0].mean()),'loss_B':float(losses[1].mean()),'effect_A_minus_B':float((losses[0]-losses[1]).mean())})
        if seed==11:fixed=(losses,userloss)
    losses,userloss=fixed;task=paired_interval(*losses);duplicated=paired_interval(np.repeat(losses[0],4),np.repeat(losses[1],4));grouped=paired_interval(*[np.repeat(v,4).reshape(16,4).mean(1) for v in losses]);users=paired_interval(*[v.mean(1) for v in userloss]);wrong_sessions=paired_interval(*[v.reshape(-1) for v in userloss]);effects=np.array([r['effect_A_minus_B'] for r in runs])
    return {'task_ids':list(range(16)),'fixed_seed':11,'fixed_model_task_bootstrap':task,'four_copies_wrong_row_bootstrap':duplicated,'four_copies_source_group_bootstrap':grouped,'seed_runs':runs,'seed_effect_sample_sd':float(effects.std(ddof=1)),'user_ids':list(range(8)),'sessions_each':3,'user_mean_loss_bootstrap':users,'wrong_session_bootstrap':wrong_sessions,'scope':'Fixed seed chosen before results. Task interval conditions on trained models; three seeds describe training randomness, not a reliable population CI. User interval resamples independent users, not their sessions. Synthetic data only; no p-value without random assignment design.'}

def suite(output):
    out=Path(output);out.mkdir(parents=True,exist_ok=True);report={'environment':{'torch':str(torch.__version__),'numpy':np.__version__,'device':'cpu','dtype':'float64','threads':1},'M07':moments(),'M08':likelihood(),'M09':information(),'M10':low_rank(),'M11':curvature(),'M12':statistics()}
    (out/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
    for filename,rows in [('svd-errors.csv',report['M10']['truncations']),('seed-effects.csv',report['M12']['seed_runs'])]:
        with (out/filename).open('w') as f:w=csv.DictWriter(f,fieldnames=rows[0].keys());w.writeheader();w.writerows(rows)
    points=' '.join(f'{70+rank*180},{220-50*r["frobenius_error"]}' for rank,r in enumerate(report['M10']['truncations']))
    svg=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 280" role="img" aria-label="Truncation rank versus Frobenius reconstruction error"><rect width="540" height="280" fill="white"/><text x="25" y="25">Rank vs Frobenius error: fixed 3 x 2 matrix</text><polyline points="{points}" stroke="#3366bb" fill="none"/>'
    for rank,r in enumerate(report['M10']['truncations']):svg+=f'<circle cx="{70+rank*180}" cy="{220-50*r["frobenius_error"]}" r="4" fill="#3366bb"/><text x="{55+rank*180}" y="250">r={rank}</text><text x="{60+rank*180}" y="{205-50*r["frobenius_error"]}">{r["frobenius_error"]:.6g}</text>'
    svg+='</svg>';(out/'svd-errors.svg').write_text(svg);return report
if __name__=='__main__':
    setup();p=argparse.ArgumentParser(description=__doc__);p.add_argument('--output',type=Path,default=Path('lab-runs/math_statistics'));a=p.parse_args();suite(a.output);print(a.output/'report.json')
