"""CPU/stdlib REINFORCE variance, GAE and token-reduction bridge for E.11–13."""
import argparse
import json
import math
from pathlib import Path
import random

def trajectory(rng):
    a0=int(rng.random()<.5);a1=int(rng.random()<.5);reward=4*int(rng.random()<[[.25,.75],[.5,1]][a0][a1])
    return [(0,a0,(1-a0)+.8*reward),(1+a0,a1,reward)]
def estimate(batch,baseline):
    gradient=[0.,0.,0.];values=[2.5,2,3]
    for trajectory in batch:
        for t,(state,action,ret) in enumerate(trajectory):
            b=values[state] if baseline=='value' else ret if baseline=='return_dependent' else 0
            gradient[state]+=(.8**t)*(ret-b)*(action-.5)/len(batch)
    return gradient
def stats(values):
    mean=sum(values)/len(values);return {'mean':mean,'variance_across_seed_means':sum((v-mean)**2 for v in values)/len(values)}
def gae(rewards,values,gamma=.9,lam=.8,bootstrap=0):
    if len(rewards)!=len(values):raise ValueError('shape_mismatch')
    result=[0.]*len(rewards);carry=0.;next_value=bootstrap
    for t in range(len(rewards)-1,-1,-1):
        delta=rewards[t]+gamma*next_value-values[t];carry=delta+gamma*lam*carry;result[t]=carry;next_value=values[t]
    return result
def experiment():
    rows=[]
    for n in [1,8,32]:
        estimates={'zero':[],'value':[],'return_dependent':[]}
        for seed in range(128):
            rng=random.Random(700+seed);batch=[trajectory(rng) for _ in range(n)]
            for baseline in estimates:estimates[baseline].append(estimate(batch,baseline)[0])
        rows.append({'N':n,'seeds':128,'baselines':{name:stats(values) for name,values in estimates.items()}})
    return {'schema':'rl-foundations-cpu/v1','policy_probabilities':[.5,.5,.5],'gamma':.8,'analytic_J':2.5,
            'analytic_gradient':[-.05,.2,.2],'root_gradient_variance':rows,'rng':'Python random.Random; seeds700..827',
            'support_failure':{'target':[.5,.5],'behavior':[1.,0.],'importance_weight_for_action_1':None,'reason':'positive target mass absent from behavior'},
            'gae':{'rewards':[0,1],'old_values':[.4,.6],'gamma':.9,'lambda':.8,'advantages':gae([0,1],[.4,.6]),
                   'lambda_0':gae([0,1],[.4,.6],lam=0),'lambda_1':gae([0,1],[.4,.6],lam=1)},
            'length_reduction':{'response_lengths':[1,3],'token_actor_losses':[-2.4,1.6,1.6,1.6],
                                'response_mean':(-2.4+1.6)/2,'global_token_mean':(-2.4+3*1.6)/4},
            'scope':'finite seed ensemble of toy MDP; not actual language-model training'}
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--output',type=Path,required=True);args=parser.parse_args()
    args.output.parent.mkdir(parents=True,exist_ok=True)
    with args.output.open('x') as handle:json.dump(experiment(),handle,indent=2);handle.write('\n')
