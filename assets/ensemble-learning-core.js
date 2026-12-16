(function (root) {
  'use strict';
  // 公开合成回归数据；验证集只评估，不参与拟合。OOB 不是盲测。
  const EPS = 1e-12, UINT_RANGE = 4294967296, FEATURES = ['x', 'z'];
  function freeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
    return value;
  }
  const DATA = freeze({
    train: Array.from({length:16}, (_,i) => {
      const x = 1 + Math.floor(i/4), z = i%4;
      return {id:'T'+(i+1),x,z,y:2*Number(x>2)+Number(z>1)};
    }),
    validation: [1.25,1.75,1.25,1.75,3.25,3.75,3.25,3.75].map((x,i) => ({id:'V'+(i+1),x,z:[.25,.75,2.25,2.75,.25,.75,2.25,2.75][i],y:[0,0,1,1,2,2,3,3][i]}))
  });
  const DEFAULTS = freeze({seed:7,rounds:8,maxDepth:1,minLeaf:1,eta:.3,noise:true,bootstrap:true});
  const states = new WeakSet();
  function integer(value,name,low,high) {
    if (!Number.isInteger(value) || value<low || value>high) throw new Error(name+' must be an integer in '+low+'..'+high);
    return value;
  }
  function finite(value,name) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(name+' must be finite');
    return value;
  }
  function record(value,name) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid '+name);
  }
  function configOptions(raw = {}) {
    record(raw,'configuration');
    if (Object.keys(raw).some(k => !Object.hasOwn(DEFAULTS,k))) throw new Error('Unknown configuration key');
    const c = {...DEFAULTS,...raw};
    integer(c.seed,'seed',0,UINT_RANGE-1); integer(c.rounds,'rounds',1,20);
    integer(c.maxDepth,'maxDepth',1,2); integer(c.minLeaf,'minLeaf',1,4);
    finite(c.eta,'eta');
    if (c.eta<=0 || c.eta>2) throw new Error('eta must be in (0,2]');
    if (typeof c.noise !== 'boolean' || typeof c.bootstrap !== 'boolean') throw new Error('noise and bootstrap must be boolean');
    return c;
  }
  function trainingRows(noise = true) {
    if (typeof noise !== 'boolean') throw new Error('noise must be boolean');
    return freeze(DATA.train.map(row => ({...row,y:row.y+(noise && row.id==='T11' ? 4 : 0)})));
  }
  function checkedRows(rows) {
    if (!Array.isArray(rows) || !rows.length) throw new Error('Rows must be a nonempty array');
    const ids = new Map();
    return Array.from(rows,row => {
      record(row,'row');
      if (typeof row.id !== 'string' || !row.id.trim()) throw new Error('Rows require a nonempty id');
      const copy = {id:row.id,x:finite(row.x,'x'),z:finite(row.z,'z'),y:finite(row.y,'y')};
      const prior = ids.get(copy.id);
      if (prior && (prior.x!==copy.x || prior.z!==copy.z || prior.y!==copy.y)) throw new Error('Duplicate id has conflicting values');
      ids.set(copy.id,copy);
      return copy;
    });
  }
  function stats(rows) {
    const n=rows.length;
    // Equal targets have an exact zero dispersion; avoid a rounded repeated mean inventing variance.
    const mean=rows.every(row=>row.y===rows[0].y)?rows[0].y:rows.reduce((sum,row) => sum+row.y/n,0);
    const sse=rows.reduce((sum,row) => sum+(row.y-mean)**2,0);
    finite(mean,'mean'); finite(sse,'SSE');
    return {n,mean,sse};
  }
  function nodeStats(rows) { return freeze(stats(checkedRows(rows))); }
  function checkedRng(raw) {
    record(raw,'RNG state');
    return {state:integer(raw.state,'RNG state',0,UINT_RANGE-1),calls:integer(raw.calls,'RNG calls',0,Number.MAX_SAFE_INTEGER)};
  }
  function nextUint(rng) {
    if (rng.calls>=Number.MAX_SAFE_INTEGER) throw new Error('RNG call count exhausted');
    rng.state=(Math.imul(1664525,rng.state)+1013904223)>>>0;
    rng.calls++;
    return rng.state;
  }
  function drawInt(rng,n) {
    const width=Math.floor(UINT_RANGE/n), limit=width*n;
    let value;
    do { value=nextUint(rng); } while (value>=limit);
    return Math.floor(value/width);
  }
  // 等宽高位桶；拒绝尾部以免取模偏差。调用数包括拒绝的 uint32 抽取。
  function randomInt(raw,n) {
    integer(n,'bucket count',1,UINT_RANGE);
    const rng=checkedRng(raw), value=drawInt(rng,n);
    return freeze({value,rng});
  }
  function enumerate(rows,features,minLeaf,parent) {
    const result=[];
    for (const feature of features) {
      const values=[...new Set(rows.map(row=>row[feature]))].sort((a,b)=>a-b);
      for (let i=1;i<values.length;i++) {
        const a=values[i-1], b=values[i];
        let threshold=a/2+b/2;
        if (threshold>=b || threshold<a) threshold=a;
        const left=rows.filter(row=>row[feature]<=threshold),right=rows.filter(row=>row[feature]>threshold);
        const ls=stats(left),rs=stats(right),sse=ls.sse+rs.sse;
        const allowed=ls.n>=minLeaf && rs.n>=minLeaf;
        result.push({feature,threshold,leftN:ls.n,rightN:rs.n,leftMean:ls.mean,rightMean:rs.mean,leftSSE:ls.sse,rightSSE:rs.sse,sse,gain:parent.sse-sse,allowed,reason:allowed?null:'minLeaf',leftIds:left.map(r=>r.id),rightIds:right.map(r=>r.id)});
      }
    }
    return result;
  }
  function fitTree(rawRows,rawOptions = {},rawFeatureState = {state:(7^0x9e3779b9)>>>0,calls:0}) {
    record(rawOptions,'tree options');
    if (Object.keys(rawOptions).some(k=>!['maxDepth','minLeaf','mtry'].includes(k))) throw new Error('Unknown tree option');
    const c={maxDepth:1,minLeaf:1,mtry:2,...rawOptions};
    integer(c.maxDepth,'maxDepth',1,2); integer(c.minLeaf,'minLeaf',1,4); integer(c.mtry,'mtry',1,2);
    const rows=checkedRows(rawRows),rng=checkedRng(rawFeatureState),trace=[],work={candidateScores:0};
    function grow(subset,path,depth) {
      const summary=stats(subset);
      const node={path,depth,...summary,feature:null,threshold:null,left:null,right:null,isLeaf:true,sourceIds:subset.map(r=>r.id),featuresTried:[],stopReason:null};
      const event={path,depth,...summary,featuresTried:[],candidates:[],selected:null,stopReason:null};
      trace.push(event);
      if (depth>=c.maxDepth) event.stopReason='maxDepth';
      else if (summary.sse<=EPS) event.stopReason='pure';
      else if (subset.length<2*c.minLeaf) event.stopReason='minLeaf';
      else {
        event.featuresTried=c.mtry===2?FEATURES.slice():[FEATURES[drawInt(rng,2)]];
        node.featuresTried=event.featuresTried.slice();
        event.candidates=enumerate(subset,event.featuresTried,c.minLeaf,summary);
        work.candidateScores+=event.candidates.length;
        // 候选按 x、z、阈值升序生成；EPS 内同分保留先出现者。
        for (const candidate of event.candidates) {
          if (candidate.allowed && candidate.gain>EPS && (!event.selected || candidate.gain>event.selected.gain+EPS)) event.selected=candidate;
        }
        if (!event.selected) event.stopReason=!event.candidates.length?'constantFeature':event.candidates.every(c=>!c.allowed)?'minLeaf':'noGain';
      }
      node.stopReason=event.stopReason;
      if (event.selected) {
        const chosen=event.selected,base=path==='root'?'':path;
        Object.assign(node,{isLeaf:false,feature:chosen.feature,threshold:chosen.threshold,gain:chosen.gain});
        node.left=grow(subset.filter(r=>r[chosen.feature]<=chosen.threshold),base+'L',depth+1);
        node.right=grow(subset.filter(r=>r[chosen.feature]>chosen.threshold),base+'R',depth+1);
      }
      // 教学约定：RF 所抽特征无正增益时直接停，不回补另一特征。
      return node;
    }
    return freeze({tree:grow(rows,'root',0),featureState:rng,trace,work});
  }
  function checkedPoint(point) {
    record(point,'prediction point');
    return {x:finite(point.x,'x'),z:finite(point.z,'z')};
  }
  function assertTree(tree) {
    const seen=new Set();
    function visit(node) {
      if (!node || typeof node!=='object' || seen.has(node) || typeof node.isLeaf!=='boolean') throw new Error('Invalid tree');
      seen.add(node); finite(node.mean,'tree mean'); finite(node.sse,'tree SSE');
      integer(node.n,'tree n',1,Number.MAX_SAFE_INTEGER);
      if (node.sse<0) throw new Error('Invalid tree SSE');
      if (!node.isLeaf) {
        if (!FEATURES.includes(node.feature)) throw new Error('Invalid tree feature');
        finite(node.threshold,'threshold'); visit(node.left); visit(node.right);
        if (node.left.n+node.right.n!==node.n) throw new Error('Invalid tree counts');
      }
    }
    visit(tree);
  }
  function treeValue(tree,point) {
    let node=tree;
    while (!node.isLeaf) node=point[node.feature]<=node.threshold?node.left:node.right;
    return node.mean;
  }
  function predictTree(tree,point) { assertTree(tree); return treeValue(tree,checkedPoint(point)); }
  function leaves(tree) { return tree.isLeaf?[tree]:leaves(tree.left).concat(leaves(tree.right)); }
  function leafList(tree) { assertTree(tree); return Object.freeze(leaves(tree)); }
  function seal(state) { freeze(state); states.add(state); return state; }
  function assertState(state) { if (!state || !states.has(state)) throw new Error('Use a state returned by create or step'); }
  function create(raw = {}) {
    const config=configOptions(raw),rows=trainingRows(config.noise);
    const feature={state:(config.seed^0x9e3779b9)>>>0,calls:0};
    const single=fitTree(rows,{maxDepth:config.maxDepth,minLeaf:config.minLeaf,mtry:2},feature);
    return seal({config,rows,single,bag:[],forest:[],boost:{initial:stats(rows).mean,trees:[]},rng:{sample:{state:config.seed,calls:0},feature},history:[],events:[],last:null,done:false});
  }
  function methodValue(state,method,point) {
    if (method==='single') return {value:treeValue(state.single.tree,point),components:[treeValue(state.single.tree,point)],initial:0,eta:1,kind:'single'};
    const items=method==='bag'?state.bag:method==='forest'?state.forest:state.boost.trees;
    const components=items.map(item=>treeValue(item.tree,point));
    if (method==='boost') return {value:state.boost.initial+state.config.eta*components.reduce((s,v)=>s+v,0),components,initial:state.boost.initial,eta:state.config.eta,kind:'additive'};
    return {value:components.length?components.reduce((s,v)=>s+v,0)/components.length:null,components,initial:0,eta:1,kind:'average'};
  }
  function checkMethod(method) { if (!['single','bag','forest','boost'].includes(method)) throw new Error('Invalid method'); }
  function predict(state,method,point) { assertState(state); checkMethod(method); return freeze(methodValue(state,method,checkedPoint(point))); }
  function report(state) {
    const result={};
    for (const method of ['single','bag','forest','boost']) {
      function evaluation(rows) {
        const predictions=rows.map(row=>({id:row.id,x:row.x,z:row.z,y:row.y,prediction:methodValue(state,method,row).value}));
        const mse=predictions[0].prediction===null?null:predictions.reduce((sum,row)=>sum+(row.y-row.prediction)**2,0)/predictions.length;
        return {predictions,mse};
      }
      const train=evaluation(state.rows),validation=evaluation(DATA.validation);
      const items=method==='single'?[state.single]:method==='bag'?state.bag:method==='forest'?state.forest:state.boost.trees;
      result[method]={models:items.length,leaves:items.reduce((sum,item)=>sum+leaves(item.tree).length,0),trainMSE:train.mse,validationMSE:validation.mse,trainPredictions:train.predictions,validationPredictions:validation.predictions};
    }
    return result;
  }
  function summary(state) { assertState(state); return freeze(report(state)); }
  function step(state) {
    assertState(state);
    if (state.done) return state;
    const {config,rows}=state,sample=checkedRng(state.rng.sample),featureBefore=state.rng.feature;
    const sampleIndices=config.bootstrap?Array.from({length:rows.length},()=>drawInt(sample,rows.length)):rows.map((_,i)=>i);
    const sampleRows=sampleIndices.map(i=>rows[i]),treeOptions={maxDepth:config.maxDepth,minLeaf:config.minLeaf,mtry:2};
    const bagFit=fitTree(sampleRows,treeOptions,featureBefore);
    const forestFit=fitTree(sampleRows,{...treeOptions,mtry:1},featureBefore);
    const before=rows.map(row=>methodValue(state,'boost',row).value);
    const residualRows=rows.map((row,i)=>({...row,y:row.y-before[i]}));
    const boostFit=fitTree(residualRows,treeOptions,featureBefore);
    const bagItem={tree:bagFit.tree,sampleIndices:sampleIndices.slice(),trace:bagFit.trace,work:bagFit.work};
    const forestItem={tree:forestFit.tree,sampleIndices:sampleIndices.slice(),trace:forestFit.trace,work:forestFit.work};
    const boostItem={tree:boostFit.tree,trace:boostFit.trace,work:boostFit.work};
    const counts=rows.map((row,i)=>({id:row.id,count:sampleIndices.filter(j=>j===i).length}));
    const round=state.events.length+1;
    const last={round,sampleIndices,sampleIds:sampleRows.map(row=>row.id),counts,oobIds:counts.filter(row=>!row.count).map(row=>row.id),sampleCalls:sample.calls-state.rng.sample.calls,featureCalls:forestFit.featureState.calls-featureBefore.calls,sampleRng:{before:state.rng.sample,after:sample},featureRng:{before:featureBefore,after:forestFit.featureState},bagTree:bagFit.tree,forestTree:forestFit.tree,boostTree:boostFit.tree,residuals:rows.map((row,i)=>{const h=treeValue(boostFit.tree,row);return {id:row.id,y:row.y,before:before[i],residual:residualRows[i].y,h,after:before[i]+config.eta*h};}),featureChoices:forestFit.trace.filter(event=>event.featuresTried.length).map(event=>({path:event.path,featuresTried:event.featuresTried.slice()})),work:{single:0,bag:bagFit.work.candidateScores,forest:forestFit.work.candidateScores,boost:boostFit.work.candidateScores}};
    const next={config,rows,single:state.single,bag:state.bag.concat(bagItem),forest:state.forest.concat(forestItem),boost:{initial:state.boost.initial,trees:state.boost.trees.concat(boostItem)},rng:{sample,feature:forestFit.featureState},history:state.history.slice(),events:state.events.concat(last),last,done:round>=config.rounds};
    next.history.push({round,...report(next)});
    return seal(next);
  }
  function oob(state,method='bag') {
    assertState(state);
    if (!['bag','forest'].includes(method)) throw new Error('OOB supports bag or forest');
    const rows=state.rows.map((row,index)=>{
      const voters=state[method].filter(item=>!item.sampleIndices.includes(index));
      const count=voters.length,prediction=count?voters.reduce((sum,item)=>sum+treeValue(item.tree,row),0)/count:null;
      return {id:row.id,y:row.y,count,prediction,errorSquared:count?(row.y-prediction)**2:null};
    });
    const covered=rows.filter(row=>row.count>0);
    return freeze({covered:covered.length,total:rows.length,mse:covered.length?covered.reduce((sum,row)=>sum+row.errorSquared,0)/covered.length:null,rows});
  }
  const api=freeze({DATA,DEFAULTS,trainingRows,nodeStats,fitTree,predictTree,leafList,create,step,predict,summary,oob,randomInt});
  if (typeof module==='object' && module.exports) module.exports=api;
  root.EnsembleLearningCore=api;
})(typeof globalThis!=='undefined'?globalThis:this);
