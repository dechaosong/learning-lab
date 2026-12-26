(function (root) {
  'use strict';
  const ROUND = 128 * Number.EPSILON;
  const states = new WeakSet();
  function freeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
    return value;
  }
  const DEFAULT_POINTS = [[1,4],[3,2],[3,6],[5,4],[5,8],[7,6]];
  const PRESETS = freeze({
    default: DEFAULT_POINTS,
    rank1: [[1,2],[2,4],[3,6],[4,8]],
    isotropic: [[-1,0],[0,-1],[1,0],[0,1]],
    constant: [[2,3],[2,3],[2,3],[2,3]],
    outlier: DEFAULT_POINTS.map(p => p.slice()).concat([[16,-5]])
  });
  function finite(value, name) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(name + ' must be finite');
    return value;
  }
  function point(raw) {
    if (!Array.isArray(raw) || raw.length !== 2) throw new Error('Each point must contain exactly two coordinates');
    return Array.from(raw, value => {
      finite(value, 'Coordinate');
      // 明确限制非零下界，避免平方和在输入边界下溢。
      if (Math.abs(value) > 20 || (value !== 0 && Math.abs(value) < 1e-6)) throw new Error('Coordinate magnitude must be zero or in 1e-6..20');
      return value === 0 ? 0 : value;
    });
  }
  function points(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 12) throw new Error('Use 2..12 training points');
    return Array.from(raw, point);
  }
  function rejectUnderflow(token) {
    // 在 Number/JSON.parse 丢弃数量级前，区分真实零与下溢成零的非零输入。
    if (Number(token) === 0 && /[1-9]/.test(token.split(/[eE]/)[0])) throw new Error('Nonzero coordinate underflows; magnitude must be in 1e-6..20');
  }
  function parsePoints(text) {
    if (typeof text !== 'string' || !text.trim()) throw new Error('Enter 2..12 training points');
    if (text.trim().startsWith('[')) {
      const tokens = text.match(/"(?:\\.|[^"\\])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/g) || [];
      tokens.filter(token => !token.startsWith('"')).forEach(rejectUnderflow);
      let parsed;
      try { parsed = JSON.parse(text); } catch (_) { throw new Error('Invalid JSON point array'); }
      return freeze(points(parsed));
    }
    const parsed = text.trim().split(/[\n;]+/).map(line => {
      const fields = line.trim().split(/\s*,\s*|\s+/);
      if (fields.length !== 2 || fields.some(s => !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s))) throw new Error('Each line must contain two numbers: x, y');
      fields.forEach(rejectUnderflow);
      return fields.map(Number);
    });
    return freeze(points(parsed));
  }
  function validate(raw = {}) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid configuration');
    if (Object.keys(raw).some(key => !['points','scale','center','standardize'].includes(key))) throw new Error('Unknown configuration key');
    const config = {points:points(raw.points === undefined ? PRESETS.default : raw.points), scale:raw.scale === undefined ? [1,1] : raw.scale, center:raw.center === undefined ? true : raw.center, standardize:raw.standardize === undefined ? false : raw.standardize};
    if (!Array.isArray(config.scale) || config.scale.length !== 2) throw new Error('scale must contain two factors');
    config.scale = Array.from(config.scale, value => {
      finite(value, 'Scale');
      if (value < .1 || value > 10) throw new Error('Scale must be in 0.1..10');
      return value;
    });
    if (typeof config.center !== 'boolean' || typeof config.standardize !== 'boolean') throw new Error('center and standardize must be boolean');
    return freeze(config);
  }
  function seal(state) { freeze(state); states.add(state); return state; }
  function assertState(state, minimum = 0) {
    if (!state || !states.has(state)) throw new Error('Use a state returned by create or step');
    if (state.stage < minimum) throw new Error('Complete stage ' + minimum + ' first');
  }
  function create(raw = {}) { return seal({config:validate(raw),stage:0,done:false}); }
  function columnMean(rows, j) {
    // 从首项累积偏差，使常量列保持精确的零离散度。
    return rows[0][j] + rows.reduce((sum, p) => sum + (p[j] - rows[0][j]) / rows.length, 0);
  }
  function prepare(config) {
    const raw = config.points.map(p => p.slice());
    const scaled = raw.map(p => p.map((v,j) => v * config.scale[j]));
    const mean = [columnMean(scaled,0),columnMean(scaled,1)];
    const std = mean.map((m,j) => Math.sqrt(scaled.reduce((sum,p) => sum + (p[j]-m)**2,0) / (raw.length-1)));
    const zeroStd = std.map(value => value === 0);
    const divisors = std.map(value => config.standardize && value > 0 ? value : 1);
    const offset = config.center ? mean.slice() : [0,0];
    return {raw,scaled,mean,offset,divisors,std,zeroStd,points:scaled.map(p => p.map((v,j) => (v-offset[j])/divisors[j]))};
  }
  function moments(prepared, centered) {
    const rows = prepared.points, n = rows.length;
    const xx = rows.reduce((s,p) => s+p[0]*p[0],0), xy = rows.reduce((s,p) => s+p[0]*p[1],0), yy = rows.reduce((s,p) => s+p[1]*p[1],0);
    const scatter=[[xx,xy],[xy,yy]];
    const divideBy=divisor=>scatter.map(row=>row.map(value=>value/divisor));
    // Keep the same denominator for both eigensystems. Only the empirical moment divides by n.
    return {scatter,matrix:divideBy(n-1),empiricalMoment:centered?null:divideBy(n),
            totalEnergy:xx+yy,kind:centered?'covariance':'second-moment'};
  }
  function symmetricEigen2(matrix) {
    if (!Array.isArray(matrix) || matrix.length !== 2 || matrix.some(row => !Array.isArray(row) || row.length !== 2)) throw new Error('Expected a symmetric 2x2 matrix');
    const entries = matrix.flat().map(value => finite(value,'Matrix entry'));
    const norm = Math.max(...entries.map(Math.abs));
    if (norm === 0) return freeze({values:[0,0],vectors:[[1,0],[0,1]],angle:0,rank:0,unique:false,zeroSpread:true});
    let a=entries[0]/norm, b=entries[1]/norm, c=entries[2]/norm, d=entries[3]/norm;
    if (Math.abs(b-c) > ROUND) throw new Error('Expected a symmetric matrix');
    b = (b+c)/2;
    const gap = Math.hypot(a-d,2*b), high = (a+d+gap)/2;
    // det / λmax 避免用 trace-gap 相减丢失较小的正特征值。
    let low = high > 0 ? (a*d-b*b)/high : (a+d-gap)/2;
    if (high < -ROUND || low < -ROUND) throw new Error('Expected a positive semidefinite matrix');
    const top = Math.max(0,high); low = Math.max(0,low);
    const unique = gap > ROUND;
    let angle = unique ? Math.atan2(2*b,a-d)*90/Math.PI : 0;
    if (angle < 0) angle += 180;
    if (angle === 0) angle = 0;
    const rad = angle*Math.PI/180, u = [Math.cos(rad),Math.sin(rad)], v = [-u[1],u[0]];
    const values = [finite(top*norm,'Eigenvalue'),finite(low*norm,'Eigenvalue')];
    return freeze({values,vectors:[u,v],angle,rank:values.filter(value => value > ROUND*norm).length,unique,zeroSpread:top===0});
  }
  function view(angle, dimensions) {
    finite(angle,'Angle');
    if (angle < 0 || angle > 180) throw new Error('Angle must be in 0..180 degrees');
    if (!Number.isInteger(dimensions) || dimensions < 0 || dimensions > 2) throw new Error('dimensions must be 0, 1, or 2');
    const radians=angle*Math.PI/180, axis=[Math.cos(radians),Math.sin(radians)];
    return {angle,dimensions,axis,basis:[axis,[-axis[1],axis[0]]]};
  }
  function forward(prepared, config, rawPoint) { return rawPoint.map((v,j) => (v*config.scale[j]-prepared.offset[j])/prepared.divisors[j]); }
  function projectPoint(prepared, config, p, options) {
    const scores = options.basis.map(axis => p[0]*axis[0]+p[1]*axis[1]);
    const reconstructed = options.dimensions===2 ? p.slice() : options.dimensions===0 ? [0,0] : options.axis.map(v => v*scores[0]);
    const restored = reconstructed.map((v,j) => (v*prepared.divisors[j]+prepared.offset[j])/config.scale[j]);
    const error = p.reduce((s,v,j) => s+(v-reconstructed[j])**2,0);
    return {scores,reconstructed,restored,error};
  }
  function project(state, angleDegrees, dimensions = 1) {
    assertState(state,3);
    const options=view(angleDegrees,dimensions), data=state.prepared.points.map(p => projectPoint(state.prepared,state.config,p,options));
    const errors=data.map(p => p.error), reconstructed=data.map(p => p.reconstructed), n=data.length;
    const originalErrors=data.map((p,i) => p.restored.reduce((s,v,j) => s+(v-state.prepared.raw[i][j])**2,0));
    const retainedEnergy=reconstructed.reduce((s,p) => s+p[0]**2+p[1]**2,0), sse=errors.reduce((s,v) => s+v,0), totalEnergy=state.moments.totalEnergy;
    const scores=data.map(p => p.scores);
    const trueVariance=Array.from({length:dimensions},(_,j) => {
      const mean=columnMean(scores,j);
      return scores.reduce((s,p) => s+(p[j]-mean)**2,0)/(n-1);
    }).reduce((s,v) => s+v,0);
    return freeze({...options,scores,reconstructed,restored:data.map(p => p.restored),errors,originalErrors,retainedEnergy,sse,mse:sse/n,totalEnergy,ratio:totalEnergy===0?null:Math.min(1,Math.max(0,retainedEnergy/totalEnergy)),sampleVariance:state.config.center?retainedEnergy/(n-1):null,trueVariance});
  }
  function probe(state, rawPoint, angleDegrees, dimensions = 1) {
    assertState(state,3);
    const raw=point(rawPoint), options=view(angleDegrees,dimensions), analysisPoint=forward(state.prepared,state.config,raw);
    const result=projectPoint(state.prepared,state.config,analysisPoint,options);
    return freeze({analysisPoint,...result,errorOriginal:result.restored.reduce((s,v,j) => s+(v-raw[j])**2,0)});
  }
  function step(state) {
    assertState(state);
    if (state.done) return state;
    if (state.stage===0) return seal({...state,stage:1,prepared:prepare(state.config)});
    if (state.stage===1) return seal({...state,stage:2,moments:moments(state.prepared,state.config.center)});
    if (state.stage===2) return seal({...state,stage:3,eigen:symmetricEigen2(state.moments.matrix)});
    return seal({...state,stage:4,done:true,projection:project(state,0,1)});
  }
  function run(state) {
    assertState(state);
    while (!state.done) state=step(state);
    return state;
  }
  const api=freeze({PRESETS,parsePoints,validate,create,step,run,project,probe,symmetricEigen2});
  if (typeof module !== 'undefined' && module.exports) module.exports=api;
  root.PCACore=api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
