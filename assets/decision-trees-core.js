(function (root) {
  'use strict';
  // 原创一维合成数据；T8 是预置标签翻转对照，不代表真实数据审校。
  const EPS = 1e-12;
  function freeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
    return value;
  }
  const DATA = freeze({
    train: [0,0,0,0,1,1,1,0,1,1,1,1].map((y,i) => ({id:'T'+(i+1),x:i+1,y})),
    validation: [1.5,2.5,3.5,4.25,5.5,7.75,8.25,9.5].map((x,i) => ({id:'V'+(i+1),x,y:[0,0,0,0,1,1,1,1][i]}))
  });
  const DEFAULTS = freeze({maxDepth:3,minLeaf:1});
  function integer(value, name, low, high) {
    if (!Number.isInteger(value) || value < low || value > high) throw new Error(name+' must be an integer in '+low+'..'+high);
    return value;
  }
  function options(raw = {}) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(k => !Object.hasOwn(DEFAULTS,k))) throw new Error('Invalid tree options');
    const result = {...DEFAULTS,...raw};
    integer(result.maxDepth,'maxDepth',0,4);
    integer(result.minLeaf,'minLeaf',1,6);
    return freeze(result);
  }
  function checkedRows(rows, allowEmpty = false) {
    if (!Array.isArray(rows) || (!allowEmpty && !rows.length)) throw new Error('Rows must be a nonempty array');
    const ids = new Set();
    return Array.from(rows,row => {
      if (!row || typeof row !== 'object' || typeof row.id !== 'string' || !row.id.trim() || ids.has(row.id)) throw new Error('Rows require unique nonempty string ids');
      if (typeof row.x !== 'number' || !Number.isFinite(row.x) || (row.y !== 0 && row.y !== 1)) throw new Error('Rows require a finite numeric x and binary y');
      ids.add(row.id);
      return {id:row.id,x:row.x,y:row.y};
    });
  }
  function trainingRows(noise = true) {
    if (typeof noise !== 'boolean') throw new Error('noise must be boolean');
    return freeze(DATA.train.map(row => ({...row,y:row.id === 'T8' && !noise ? 1 : row.y})));
  }
  function gini(labels) {
    if (!Array.isArray(labels) || !labels.length || Array.from(labels).some(y => y !== 0 && y !== 1)) throw new Error('Labels must be a nonempty binary array');
    const positive = labels.reduce((sum,y) => sum+y,0), n = labels.length;
    return 2*positive*(n-positive)/(n*n);
  }
  function stats(rows) {
    // p1 is the training leaf frequency, not a calibrated probability guarantee.
    const n = rows.length, positive = rows.reduce((sum,row) => sum+row.y,0), p1 = positive/n;
    return {n,positive,p1,prediction:p1 > .5 ? 1 : 0,impurity:2*positive*(n-positive)/(n*n),ids:rows.map(row => row.id)};
  }
  function nodeStats(rows) { return freeze(stats(checkedRows(rows))); }
  function enumerate(rows,minLeaf) {
    const ordered = rows.slice().sort((a,b) => a.x-b.x || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const parent = stats(ordered), result = [];
    for (let i=1;i<ordered.length;i++) {
      if (ordered[i-1].x === ordered[i].x) continue;
      const a = ordered[i-1].x, b = ordered[i].x;
      // Avoid overflow for large finite features; adjacent floats may have no representable midpoint.
      let threshold = a/2+b/2;
      if (threshold >= b || threshold < a) threshold = a;
      const left = ordered.slice(0,i), right = ordered.slice(i), ls = stats(left), rs = stats(right);
      const weightedImpurity = ls.n/parent.n*ls.impurity+rs.n/parent.n*rs.impurity;
      const allowed = ls.n >= minLeaf && rs.n >= minLeaf;
      result.push({threshold,leftIds:ls.ids,rightIds:rs.ids,leftN:ls.n,rightN:rs.n,leftPositive:ls.positive,rightPositive:rs.positive,leftImpurity:ls.impurity,rightImpurity:rs.impurity,weightedImpurity,gain:parent.impurity-weightedImpurity,allowed,reason:allowed ? null : 'minLeaf'});
    }
    return result;
  }
  function candidates(rows,minLeaf = 1) {
    integer(minLeaf,'minLeaf',1,6);
    return freeze(enumerate(checkedRows(rows),minLeaf));
  }
  function makeNode(rows,path,depth) {
    const summary = stats(rows);
    return {...summary,stats:summary,rows,path,depth,isLeaf:true,threshold:null,left:null,right:null,stopReason:null};
  }
  function bestSplit(node,config) {
    if (node.depth >= config.maxDepth) return {best:null,reason:'maxDepth',candidates:[]};
    if (node.impurity === 0) return {best:null,reason:'pure',candidates:[]};
    const all = enumerate(node.rows,config.minLeaf);
    let best = null;
    for (const candidate of all) {
      if (candidate.allowed && candidate.gain > EPS && (!best || candidate.gain > best.gain+EPS)) best = candidate;
    }
    return {best,reason:best ? null : !all.length ? 'constantFeature' : all.every(c => !c.allowed) ? 'minLeaf' : 'noGain',candidates:all};
  }
  function terminal(node,config) {
    const split = bestSplit(node,config);
    return {...node,stopReason:split.reason};
  }
  function at(tree,path) {
    if (path === 'root') return tree;
    return path.split('').reduce((node,go) => go === 'L' ? node.left : node.right,tree);
  }
  function replace(tree,path,replacement) {
    if (tree.path === path) return replacement;
    if (tree.isLeaf) return tree;
    const left = replace(tree.left,path,replacement), right = replace(tree.right,path,replacement);
    return left === tree.left && right === tree.right ? tree : {...tree,left,right};
  }
  function createGrowth(rows,raw = {}) {
    const config = options(raw), training = checkedRows(rows), tree = terminal(makeNode(training,'root',0),config);
    const queue = tree.stopReason ? [] : ['root'];
    return freeze({tree,queue,events:[],done:!queue.length,options:config});
  }
  function stepGrowth(state) {
    if (!state || !state.tree || !Array.isArray(state.queue) || !Array.isArray(state.events) || typeof state.done !== 'boolean') throw new Error('Invalid growth state');
    if (state.done) return state;
    const queue = state.queue.slice();
    while (queue.length) {
      const path = queue.shift(), node = at(state.tree,path), split = bestSplit(node,state.options);
      if (!split.best) continue;
      const chosen = split.best, base = path === 'root' ? '' : path;
      const left = terminal(makeNode(node.rows.filter(row => row.x <= chosen.threshold),base+'L',node.depth+1),state.options);
      const right = terminal(makeNode(node.rows.filter(row => row.x > chosen.threshold),base+'R',node.depth+1),state.options);
      const branch = {...node,isLeaf:false,threshold:chosen.threshold,left,right,stopReason:null,gain:chosen.gain};
      const tree = replace(state.tree,path,branch);
      if (!left.stopReason) queue.push(left.path);
      if (!right.stopReason) queue.push(right.path);
      const event = {step:state.events.length+1,path,depth:node.depth,threshold:chosen.threshold,gain:chosen.gain,candidates:split.candidates,leftIds:left.ids,rightIds:right.ids,leftPath:left.path,rightPath:right.path,leftStats:left.stats,rightStats:right.stats};
      return freeze({tree,queue,events:state.events.concat(event),done:!queue.length,options:state.options});
    }
    return freeze({...state,queue:[],done:true});
  }
  function growTree(rows,raw = {}) {
    let state = createGrowth(rows,raw);
    while (!state.done) state = stepGrowth(state);
    return state;
  }
  function assertTree(tree) {
    const seen = new Set();
    function visit(node) {
      if (!node || typeof node !== 'object' || seen.has(node) || !Number.isInteger(node.n) || node.n < 1 || !Number.isInteger(node.positive) || node.positive < 0 || node.positive > node.n || typeof node.p1 !== 'number' || !Number.isFinite(node.p1) || node.p1 < 0 || node.p1 > 1 || (node.prediction !== 0 && node.prediction !== 1) || typeof node.impurity !== 'number' || !Number.isFinite(node.impurity) || node.impurity < 0 || typeof node.path !== 'string' || typeof node.isLeaf !== 'boolean') throw new Error('Invalid tree');
      seen.add(node);
      if (!node.isLeaf) {
        if (typeof node.threshold !== 'number' || !Number.isFinite(node.threshold)) throw new Error('Invalid tree threshold');
        visit(node.left); visit(node.right);
        if (node.left.n+node.right.n !== node.n) throw new Error('Invalid tree counts');
      }
    }
    visit(tree);
  }
  function leaves(tree) { return tree.isLeaf ? [tree] : leaves(tree.left).concat(leaves(tree.right)); }
  function leafList(tree) { assertTree(tree); return freeze(leaves(tree)); }
  function predictUnchecked(tree,x) {
    const path = [];
    let node = tree;
    while (!node.isLeaf) {
      const go = x <= node.threshold ? 'L' : 'R';
      path.push({path:node.path,threshold:node.threshold,x,go});
      node = go === 'L' ? node.left : node.right;
    }
    return {p1:node.p1,prediction:node.prediction,path,leafPath:node.path};
  }
  function predict(tree,x) {
    assertTree(tree);
    if (typeof x !== 'number' || !Number.isFinite(x)) throw new Error('Prediction x must be finite');
    return freeze(predictUnchecked(tree,x));
  }
  function evaluate(tree,rows) {
    assertTree(tree);
    const checked = checkedRows(rows,true);
    const predictions = checked.map(row => ({id:row.id,x:row.x,y:row.y,...predictUnchecked(tree,row.x)}));
    const errors = predictions.filter(row => row.prediction !== row.y).length;
    return freeze({n:checked.length,errors,errorRate:checked.length ? errors/checked.length : null,predictions});
  }
  const nodeRisk = (node,total) => 2*node.positive*(node.n-node.positive)/(total*node.n);
  function treeRisk(tree,total) { return leaves(tree).reduce((sum,node) => sum+nodeRisk(node,total),0); }
  function collapsed(node) { return {...node,isLeaf:true,threshold:null,left:null,right:null,stopReason:'pruned',gain:undefined}; }
  function pruningPath(tree) {
    assertTree(tree);
    const total = tree.n, result = [];
    let current = tree, alpha = 0;
    function entry() {
      const count = leaves(current).length, risk = treeRisk(current,total);
      return freeze({alpha,tree:current,leaves:count,risk,objective:risk+alpha*count});
    }
    result.push(entry());
    while (!current.isLeaf) {
      const links = [];
      function visit(node) {
        if (node.isLeaf) return;
        const count = leaves(node).length;
        links.push({path:node.path,alpha:(nodeRisk(node,total)-treeRisk(node,total))/(count-1)});
        visit(node.left); visit(node.right);
      }
      visit(current);
      const weakest = Math.min(...links.map(link => link.alpha));
      const paths = new Set(links.filter(link => Math.abs(link.alpha-weakest) <= EPS).map(link => link.path));
      function prune(node) {
        if (paths.has(node.path)) return collapsed(node);
        if (node.isLeaf) return node;
        return {...node,left:prune(node.left),right:prune(node.right)};
      }
      current = freeze(prune(current));
      alpha = Math.max(alpha,weakest);
      result.push(entry());
    }
    return freeze(result);
  }
  function pruneAt(tree,alpha) {
    if (typeof alpha !== 'number' || !Number.isFinite(alpha) || alpha < 0) throw new Error('alpha must be a finite nonnegative number');
    const path = pruningPath(tree);
    let selected = path[0].tree;
    // Exact boundary inclusion: do not add epsilon, which would move the critical alpha.
    for (const stage of path) if (stage.alpha <= alpha) selected = stage.tree;
    return selected;
  }
  const api = freeze({DATA,DEFAULTS,EPS,trainingRows,gini,nodeStats,candidates,createGrowth,stepGrowth,growTree,leafList,predict,evaluate,pruningPath,pruneAt});
  root.DecisionTreesCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
