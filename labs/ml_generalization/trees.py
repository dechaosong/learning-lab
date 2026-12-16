"""Small transparent CART-style trees, not scikit-learn estimators.
Tie: score rounded to 12 decimals, lower feature, lower threshold.
"""
import copy
import numpy as np
import torch

def impurity(y, classification):
    if classification:
        p=float(np.mean(y)); return 2*p*(1-p)
    return float(np.mean((y-np.mean(y))**2))

def grow(x,y,max_depth=3,min_leaf=1,classification=True,rng=None,max_features=None):
    x=np.asarray(x,dtype=float); y=np.asarray(y,dtype=float)
    costs=dict(fit_row_visits=0,threshold_scores=0,feature_candidates=0)
    def node(ix,depth,path):
        xx=x[ix]; yy=y[ix]; n=len(ix); costs['fit_row_visits']+=n
        value=float(np.mean(yy)); score=impurity(yy,classification)
        out=dict(n=n,value=value,impurity=score,depth=depth,path=path,indices=ix.tolist(),feature=None)
        if depth>=max_depth or score<1e-14:return out
        features=np.arange(x.shape[1])
        if max_features is not None and max_features<len(features):
            features=np.sort(rng.choice(features,max_features,replace=False))
        costs['feature_candidates']+=len(features); options=[]
        for f in features:
            unique=np.unique(xx[:,f]); thresholds=unique[:-1]/2+unique[1:]/2
            for t in thresholds:
                left=xx[:,f]<=t; nl=int(left.sum())
                if min(nl,n-nl)<min_leaf:continue
                costs['threshold_scores']+=1
                weighted=(nl*impurity(yy[left],classification)+(n-nl)*impurity(yy[~left],classification))/n
                options.append((weighted,int(f),float(t),left))
        if not options:return out
        best=min(options,key=lambda q:(round(q[0],12),q[1],q[2]))
        if score-best[0]<=1e-12:return out
        _,f,t,left=best;out.update(feature=f,threshold=t)
        out['left']=node(ix[left],depth+1,path+'L');out['right']=node(ix[~left],depth+1,path+'R');return out
    return node(np.arange(len(y)),0,'R'),costs

def predict(tree,x,classification=False):
    result=[]
    for row in x:
        node=tree
        while node['feature'] is not None:
            node=node['left'] if row[node['feature']]<=node['threshold'] else node['right']
        result.append(int(node['value']>.5) if classification else node['value'])
    return np.array(result)

def leaf_stats(tree,total):
    if tree['feature'] is None:return tree['n']/total*tree['impurity'],1
    l=leaf_stats(tree['left'],total);r=leaf_stats(tree['right'],total);return l[0]+r[0],l[1]+r[1]

def prune_path(tree):
    """Weakest-link nested path, global training denominator; simultaneous minimum alpha."""
    current=copy.deepcopy(tree); total=tree['n']; path=[];alpha=0.
    while True:
        risk,leaves=leaf_stats(current,total)
        path.append(dict(alpha=alpha,risk=risk,leaves=leaves,tree=copy.deepcopy(current)))
        if current['feature'] is None:break
        candidates=[]
        def visit(node):
            if node['feature'] is None:return
            risk,leaves=leaf_stats(node,total)
            effective=(node['n']/total*node['impurity']-risk)/(leaves-1)
            candidates.append((effective,node))
            visit(node['left']);visit(node['right'])
        visit(current);alpha=min(a for a,_ in candidates)
        for a,node in candidates:
            if abs(a-alpha)<=1e-12:
                node['feature']=None;node.pop('left',None);node.pop('right',None);node.pop('threshold',None)
    return path

def rules(tree,prefix=None):
    prefix=[] if prefix is None else prefix
    if tree['feature'] is None:return [dict(conditions=prefix,value=tree['value'],n=tree['n'],depth=tree['depth'])]
    f=tree['feature'];t=tree['threshold']
    return rules(tree['left'],prefix+[f'x[{f}] <= {t:g}'])+rules(tree['right'],prefix+[f'x[{f}] > {t:g}'])

def torch_split_scores(x,y):
    """Independent tensor mask/one-hot Gini scoring for every root candidate."""
    xx=torch.tensor(x,dtype=torch.float64); yy=torch.nn.functional.one_hot(torch.tensor(y,dtype=torch.long),2).to(torch.float64)
    rows=[]
    for f in range(xx.shape[1]):
        u=torch.unique(xx[:,f],sorted=True)
        for t in (u[:-1]+u[1:])/2:
            mask=xx[:,f]<=t
            count=torch.stack([yy[mask].sum(0),yy[~mask].sum(0)])
            sizes=count.sum(1); proportions=count/sizes[:,None]
            score=((1-proportions.square().sum(1))*sizes).sum()/len(x)
            rows.append(dict(feature=f,threshold=t.item(),weighted_gini=score.item()))
    return rows
