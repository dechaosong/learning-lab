(function(root){
  'use strict';
  // 原创合成数据；所有标签公开，用于演示协议，不是真实盲测。
  const ROWS=Object.freeze([
    {id:'r1',entity:'u1',time:1,x:1,y:2},
    {id:'r2',entity:'u2',time:2,x:2,y:4},
    {id:'r3',entity:'u1',time:3,x:3,y:5},
    {id:'r4',entity:'u3',time:4,x:null,y:3},
    {id:'r5',entity:'u4',time:5,x:4,y:7},
    {id:'r6',entity:'u4',time:6,x:5,y:8},
    {id:'r7',entity:'u5',time:7,x:8,y:10},
    {id:'r8',entity:'u6',time:8,x:12,y:13}
  ].map(Object.freeze));
  const DEFAULT_ASSIGNMENTS=Object.freeze({r1:'train',r2:'train',r3:'train',r4:'train',r5:'validation',r6:'validation',r7:'test',r8:'test'});
  const LAMBDAS=Object.freeze([0,1,10]);
  const ENTITY_FOLDS=Object.freeze({u1:'A',u3:'A',u2:'B',u5:'B',u4:'C',u6:'C'});
  const SPLITS=Object.freeze(['train','validation','test']);
  function finite(value,name){if(typeof value!=='number'||!Number.isFinite(value))throw Error(name+'必须是有限数值，不接受空输入或隐式转换');return value;}
  function checked(value,name){if(!Number.isFinite(value))throw Error(name+'超出有限数值范围');return value;}
  function mean(values){return checked(values.reduce((sum,value)=>sum+value/values.length,0),'均值');}
  function validateRows(rows){
    if(!Array.isArray(rows)||!rows.length)throw Error('数据必须是非空行数组');
    const ids=new Set();
    for(const row of rows){
      if(!row||typeof row!=='object'||typeof row.id!=='string'||!row.id.trim()||typeof row.entity!=='string'||!row.entity.trim())throw Error('每行必须有非空 ID 与实体 ID');
      if(ids.has(row.id))throw Error('重复行 ID：'+row.id);ids.add(row.id);
      finite(row.time,'时间');finite(row.y,'标签 y');if(row.x!==null)finite(row.x,'特征 x');
    }
    return true;
  }
  function config(raw,rows){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('实验配置必须是对象');
    if(Object.keys(raw).some(k=>!['assignments','scope','protocol'].includes(k)))throw Error('实验配置包含未知字段');
    const scope=raw.scope===undefined?'train':raw.scope,protocol=raw.protocol===undefined?'time':raw.protocol;
    if(!['train','all'].includes(scope))throw Error('预处理拟合范围必须为 train 或 all');
    if(!['time','group','iid'].includes(protocol))throw Error('划分协议必须为 time、group 或 iid');
    const source=raw.assignments===undefined?DEFAULT_ASSIGNMENTS:raw.assignments;
    if(!source||typeof source!=='object'||Array.isArray(source))throw Error('分配必须是覆盖全部行 ID 的对象');
    const rowIds=new Set(rows.map(row=>row.id)),keys=Object.keys(source);
    if(keys.length!==rows.length||keys.some(id=>!rowIds.has(id))||rows.some(row=>!Object.hasOwn(source,row.id)))throw Error('必须为每行提供且仅提供一个集合分配，不能遗漏或添加 ID');
    const assignments=Object.fromEntries(rows.map(row=>[row.id,source[row.id]]));
    if(Object.values(assignments).some(split=>!SPLITS.includes(split)))throw Error('行分配必须为 train、validation 或 test');
    const counts=Object.fromEntries(SPLITS.map(split=>[split,Object.values(assignments).filter(s=>s===split).length]));
    if(counts.train<2||counts.validation<1||counts.test<1)throw Error('至少需要 2 条训练、1 条验证和 1 条测试数据');
    return {assignments,scope,protocol};
  }
  function fitPreprocessor(rows){
    validateRows(rows);
    const observed=rows.filter(row=>row.x!==null);
    if(!observed.length)throw Error('拟合范围内特征全部缺失，无法计算填补均值');
    const valueMean=mean(observed.map(row=>row.x));
    // 缺失项填补为均值，方差贡献为零，但仍进入总体方差的样本数分母。
    const variance=checked(rows.reduce((sum,row)=>sum+(row.x===null?0:(row.x-valueMean)**2)/rows.length,0),'总体方差');
    const zeroVariance=variance===0,scale=zeroVariance?1:Math.sqrt(variance);
    return {mean:valueMean,scale,variance,observedCount:observed.length,fitIds:rows.map(row=>row.id),zeroVariance};
  }
  function validatePreprocessor(p){
    if(!p||typeof p!=='object')throw Error('缺少预处理参数');finite(p.mean,'填补均值');finite(p.scale,'标准化尺度');if(p.scale<=0)throw Error('标准化尺度必须为正');
  }
  function transform(x,preprocessor){
    validatePreprocessor(preprocessor);if(x!==null)finite(x,'特征 x');
    return checked(((x===null?preprocessor.mean:x)-preprocessor.mean)/preprocessor.scale,'标准化特征');
  }
  function fitRidge(rows,preprocessor,lambda=0){
    validateRows(rows);validatePreprocessor(preprocessor);finite(lambda,'岭惩罚 λ');if(lambda<0)throw Error('岭惩罚 λ 不得为负');
    const zs=rows.map(row=>transform(row.x,preprocessor)),meanZ=mean(zs),meanY=mean(rows.map(row=>row.y));
    const sumSquaredZ=checked(zs.reduce((sum,z)=>sum+(z-meanZ)**2,0),'训练中心平方和');
    const covariance=checked(rows.reduce((sum,row,i)=>sum+(zs[i]-meanZ)*(row.y-meanY),0),'训练中心交叉和');
    const denominator=checked(sumSquaredZ+lambda,'岭回归分母'),zeroDenominator=denominator===0;
    const w=zeroDenominator?0:checked(covariance/denominator,'回归斜率'),b=checked(meanY-w*meanZ,'不惩罚截距');
    return {lambda,w,b,meanZ,meanY,sumSquaredZ,covariance,denominator,zeroDenominator};
  }
  function evaluate(rows,preprocessor,model){
    validateRows(rows);validatePreprocessor(preprocessor);
    if(!model||typeof model!=='object')throw Error('缺少待评估模型');finite(model.w,'模型斜率');finite(model.b,'模型截距');
    const predictions=rows.map(row=>{
      const prediction=checked(model.b+model.w*transform(row.x,preprocessor),'预测值');
      const squaredError=checked((prediction-row.y)**2,'平方误差');
      return {id:row.id,y:row.y,prediction,squaredError};
    });
    return {mse:mean(predictions.map(row=>row.squaredError)),predictions};
  }
  function selectByMse(candidates, score) {
    // 验证误差比较到小数点后 12 位，同键时取较小 λ。
    return candidates.slice().sort((a,b)=>{
      const left=score(a)*1e12, right=score(b)*1e12;
      const delta=Number.isFinite(left)&&Number.isFinite(right)
        ? Math.round(left)-Math.round(right) : score(a)-score(b);
      return delta||a.lambda-b.lambda;
    })[0];
  }
  function nestedFold(outer, rows=ROWS) {
    validateRows(rows);
    const folds={A:[], B:[], C:[]};
    if (!Object.hasOwn(folds,outer)) throw Error('外层留出折须为 A、B 或 C');
    for (const row of rows) {
      if (!Object.hasOwn(ENTITY_FOLDS,row.entity)) throw Error('这组固定分折没有实体 '+row.entity);
      folds[ENTITY_FOLDS[row.entity]].push(row);
    }
    const remaining=Object.keys(folds).filter(fold=>fold!==outer);
    const inner=remaining.map((trainFold,index)=>{
      const validationFold=remaining[1-index];
      const train=folds[trainFold], validation=folds[validationFold];
      const preprocessing=fitPreprocessor(train);
      const candidates=LAMBDAS.map(lambda=>{
        const model=fitRidge(train,preprocessing,lambda);
        return {lambda, mse:evaluate(validation,preprocessing,model).mse};
      });
      return {trainFold,validationFold,preprocessing,candidates,count:validation.length};
    });
    const development=rows.filter(row=>ENTITY_FOLDS[row.entity]!==outer);
    const scores=LAMBDAS.map((lambda,index)=>({
      lambda,
      mse:inner.reduce((sum,fold)=>sum+fold.count/development.length*fold.candidates[index].mse,0)
    }));
    const selected=selectByMse(scores,candidate=>candidate.mse);
    const preprocessing=fitPreprocessor(development);
    const model=fitRidge(development,preprocessing,selected.lambda);
    const evaluation=evaluate(folds[outer],preprocessing,model);
    return {inner,scores,selected,preprocessing,model,evaluation};
  }
  function diagnose(c,splitRows,preprocessor){
    const warnings=['提示：本页的 8 条示例数据全部可见，这里的切分流程用于演练实验规范。'],violations=[];
    if(c.scope==='all'){
      const message='验证集与测试集特征参与预处理拟合，构成预处理泄漏；它们可能改变填补值、尺度与正则化几何，分数不保证虚高。';
      warnings.push(message);violations.push('预处理范围违规：'+message);
    }
    if(preprocessor.zeroVariance)warnings.push('拟合范围填补后总体方差为 0；标准化尺度回退为 1，并非观察到单位方差。');
    if(c.protocol==='time'){
      const maxTrain=Math.max(...splitRows.train.map(row=>row.time)),minValidation=Math.min(...splitRows.validation.map(row=>row.time));
      const maxValidation=Math.max(...splitRows.validation.map(row=>row.time)),minTest=Math.min(...splitRows.test.map(row=>row.time));
      if(!(maxTrain<minValidation))violations.push('时间协议违规：训练集最大时间 '+maxTrain+' 必须早于验证集最小时间 '+minValidation+'。');
      if(!(maxValidation<minTest))violations.push('时间协议违规：验证集最大时间 '+maxValidation+' 必须早于测试集最小时间 '+minTest+'。');
      warnings.push('时间协议检查只保证当前时间顺序；不自动保证不同实体相互独立。');
    }
    if(c.protocol==='group'){
      const entities=new Map();
      for(const split of SPLITS)for(const row of splitRows[split]){if(!entities.has(row.entity))entities.set(row.entity,new Set());entities.get(row.entity).add(split);}
      for(const [entity,splits] of entities)if(splits.size>1)violations.push('分组协议违规：实体 '+entity+' 同时出现在 '+[...splits].join('、')+'。');
      warnings.push('分组协议检查只保证实体不跨集合；不自动保证面向未来的时间泛化。');
    }
    if(c.protocol==='iid')warnings.push('IID 划分本身不保证未来预测或新实体泛化，需另行核对依赖关系与部署目标。');
    return {warnings,violations};
  }
  function analyze(raw={},rows=ROWS){
    validateRows(rows);const c=config(raw,rows);
    const splitRows=Object.fromEntries(SPLITS.map(split=>[split,rows.filter(row=>c.assignments[row.id]===split)]));
    if(splitRows.train.every(row=>row.x===null))throw Error('训练特征全部缺失；不能借验证或测试特征完成训练预处理');
    const preprocessor=fitPreprocessor(c.scope==='train'?splitRows.train:rows);
    const meanY=mean(splitRows.train.map(row=>row.y));
    const metrics=model=>Object.fromEntries(SPLITS.map(split=>[split,evaluate(splitRows[split],preprocessor,model)]));
    const baseline={mean:meanY,...metrics({w:0,b:meanY})};
    const candidates=LAMBDAS.map(lambda=>{const model=fitRidge(splitRows.train,preprocessor,lambda);return {...model,...metrics(model)};});
    const selected=selectByMse(candidates,candidate=>candidate.validation.mse);
    const outputRows=rows.map(row=>({...row,split:c.assignments[row.id],imputedX:row.x===null?preprocessor.mean:row.x,z:transform(row.x,preprocessor)}));
    return {config:c,rows:outputRows,counts:Object.fromEntries(SPLITS.map(split=>[split,splitRows[split].length])),preprocessor,baseline,candidates,selectedLambda:selected.lambda,selected,diagnostics:diagnose(c,splitRows,preprocessor)};
  }
  const api={ROWS,DEFAULT_ASSIGNMENTS,LAMBDAS,ENTITY_FOLDS,validateRows,fitPreprocessor,transform,fitRidge,evaluate,analyze,nestedFold};
  root.DataExperimentsCore=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
