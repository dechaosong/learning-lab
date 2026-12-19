(function(root){
  'use strict';
  const clone=x=>JSON.parse(JSON.stringify(x));
  function freeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}
  const INITIAL=freeze({P:[[1,.5],[.5,1]],Q:[[1,1],[.5,1],[1,0]]});
  const TRAIN=freeze([{u:0,i:0,r:4},{u:0,i:1,r:2},{u:1,i:1,r:3}]);
  const HOLDOUT=freeze([{u:1,i:0,r:1}]);
  const VERSION='qinghe-factorization-v1';
  function number(raw,min,max,name){if(!['number','string'].includes(typeof raw)||!String(raw).trim()||!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(String(raw).trim()))throw Error(name+'须为有限数值。');const n=Number(raw);if(!Number.isFinite(n)||n<min||n>max)throw Error(name+'范围为 '+min+'–'+max+'。');return n;}
  function modelCheck(m,limit=20){if(!m||typeof m!=='object'||Array.isArray(m)||Object.keys(m).sort().join(',')!=='P,Q')throw Error('参数须只包含 P、Q。');for(const [key,rows] of [['P',2],['Q',3]]){if(!Array.isArray(m[key])||m[key].length!==rows)throw Error(key+' 的行数无效。');for(const row of m[key])if(!Array.isArray(row)||row.length!==2||Array.from(row).some(x=>typeof x!=='number'||!Number.isFinite(x)||Math.abs(x)>limit))throw Error(key+' 必须为二维有限数值行，绝对值不超过 '+limit+'。');}return m;}
  function parseModel(text){if(typeof text!=='string'||text.length>2000)throw Error('参数 JSON 太长或类型无效。');let m;try{m=JSON.parse(text);}catch(_){throw Error('参数须为合法 JSON。');}modelCheck(m,3);return clone(m);}
  function observations(rows){if(!Array.isArray(rows)||rows.length>6)throw Error('评分必须是至多 6 项的数组。');const seen=new Set();for(const x of rows){if(!x||!Number.isInteger(x.u)||x.u<0||x.u>1||!Number.isInteger(x.i)||x.i<0||x.i>2||typeof x.r!=='number'||!Number.isFinite(x.r)||x.r<1||x.r>5)throw Error('评分须包含有效 u、i 和 1–5 分 r。');const key=x.u+':'+x.i;if(seen.has(key))throw Error('同一用户物品评分不能重复。');seen.add(key);}return rows;}
  function options(raw={}){if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('训练配置无效。');const c={learningRate:.1,lambda:.1,steps:20,...raw};c.learningRate=number(c.learningRate,.001,1,'学习率');c.lambda=number(c.lambda,0,2,'正则系数');c.steps=number(c.steps,1,50,'批量步数');if(!Number.isInteger(c.steps))throw Error('批量步数须为整数。');return c;}
  function dot(a,b){return a[0]*b[0]+a[1]*b[1];}
  function predict(m){modelCheck(m);return m.P.map(p=>m.Q.map(q=>dot(p,q)));}
  function evaluate(m,rows){modelCheck(m);observations(rows);const terms=rows.map(x=>{const products=m.P[x.u].map((p,k)=>p*m.Q[x.i][k]),prediction=products[0]+products[1],error=prediction-x.r;return {...x,products,prediction,error,squared:error*error};});const sum=terms.reduce((s,t)=>s+t.squared,0);return {n:terms.length,terms,mse:terms.length?sum/terms.length:null,rmse:terms.length?Math.sqrt(sum/terms.length):null,halfMSE:terms.length?sum/(2*terms.length):null};}
  function objective(m,rows,lambda=0){modelCheck(m);lambda=number(lambda,0,2,'正则系数');const data=evaluate(m,rows),normSquared=[...m.P,...m.Q].flat().reduce((s,x)=>s+x*x,0),penalty=lambda*normSquared/2;return {...data,normSquared,penalty,total:data.n?data.halfMSE+penalty:null};}
  function gradients(m,rows,lambda=0){const result=objective(m,rows,lambda),g={P:m.P.map(()=>[0,0]),Q:m.Q.map(()=>[0,0])};if(!result.n)return {gradient:g,result,supervised:false};
    for(const t of result.terms)for(let k=0;k<2;k++){g.P[t.u][k]+=t.error*m.Q[t.i][k]/result.n;g.Q[t.i][k]+=t.error*m.P[t.u][k]/result.n;}
    for(const key of ['P','Q'])g[key].forEach((row,r)=>row.forEach((_,k)=>{g[key][r][k]+=Number(lambda)*m[key][r][k];}));return {gradient:g,result,supervised:true};
  }
  function step(m,rows,raw={}){const c=options(raw),g=gradients(m,rows,c.lambda);if(!g.supervised)throw Error('没有训练观测：损失未定义，本页不执行仅正则收缩。');const next={};for(const key of ['P','Q'])next[key]=m[key].map((row,r)=>row.map((value,k)=>value-c.learningRate*g.gradient[key][r][k]));try{modelCheck(next);}catch(_){throw Error('更新超过参数安全范围 ±20；本次未提交，请降低学习率或初始幅度。');}return {before:clone(m),after:next,gradient:g.gradient,beforeLoss:g.result,afterLoss:objective(next,rows,c.lambda)};}
  function preset(name='default'){if(!['default','single','zero','empty'].includes(name))throw Error('未知初始例。');const m=clone(INITIAL);let train=clone(TRAIN),lambda=.1;if(name==='single'){m.P[0]=[1,2];m.Q[0]=[2,1];train=[{u:0,i:0,r:5}];lambda=0;}if(name==='zero'){m.P=m.P.map(()=>[0,0]);m.Q=m.Q.map(()=>[0,0]);}if(name==='empty')train=[];return {model:m,train,holdout:clone(HOLDOUT),lambda,name};}
  function session(name='default',model,raw={}){const data=preset(name),c=options({...raw,lambda:raw.lambda===undefined?data.lambda:raw.lambda});const m=model===undefined?data.model:clone(model);modelCheck(m,3);return {version:VERSION,name,initial:clone(m),model:clone(m),train:data.train,holdout:data.holdout,options:c,iteration:0,history:[{iteration:0,loss:objective(m,data.train,c.lambda).total,train:evaluate(m,data.train).rmse,holdout:evaluate(m,data.holdout).rmse}]};}
  function train(state,count=1){count=number(count,1,50,'更新次数');if(!Number.isInteger(count)||!Number.isSafeInteger(state.iteration)||state.iteration+count>500)throw Error('每批至多 50 步、每轮总计至多 500 步。');const next=clone(state);let last;for(let j=0;j<count;j++){last=step(next.model,next.train,next.options);next.model=last.after;next.iteration++;next.history.push({iteration:next.iteration,loss:last.afterLoss.total,train:evaluate(next.model,next.train).rmse,holdout:evaluate(next.model,next.holdout).rmse});}return {state:next,last};}
  function implicitExample(alpha=2){alpha=number(alpha,0,5,'隐式置信权重 α');const rows=[{count:3,score:.8},{count:0,score:.4}].map(x=>{const target=x.count>0?1:0,confidence=1+alpha*x.count;return {...x,target,confidence,halfWeighted:confidence*(x.score-target)**2/2};});return {alpha,rows,total:rows.reduce((s,x)=>s+x.halfWeighted,0)};}
  const api={VERSION,INITIAL,TRAIN,HOLDOUT,number,modelCheck,parseModel,observations,options,dot,predict,evaluate,objective,gradients,step,preset,session,train,implicitExample};root.MatrixFactorization=api;if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof document==='undefined')return;
  const $=id=>document.getElementById(id),fmt=x=>x===null?'未定义':Number(x.toFixed(6)).toString();let state=null,frame=null,stage=0;
  function el(tag,text){const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);return node;}
  function table(id,rows){const node=$(id);node.replaceChildren();for(const values of rows){const tr=el('tr');values.forEach(v=>tr.appendChild(el('td',v)));node.appendChild(tr);}}
  function invalidate(){state=null;frame=null;stage=0;['mfForwardPanel','mfLossPanel','mfGradientPanel','mfUpdatePanel'].forEach(id=>$(id).hidden=true);$('mfHistoryPanel').hidden=true;$('mfStatus').textContent='配置已改变，旧训练结果失效；应用配置开始。';$('mfError').textContent='';['mfNext','mfTrain','mfCompare'].forEach(id=>$(id).disabled=true);}
  function read(){return options({learningRate:$('mfRate').value,lambda:$('mfLambda').value,steps:$('mfSteps').value});}
  function drawHistory(){table('mfHistoryRows',state.history.map(x=>[x.iteration,fmt(x.loss),fmt(x.train),fmt(x.holdout)]));$('mfHistoryPanel').hidden=false;const end=state.history.at(-1),first=state.history[0];$('mfComparison').textContent='同一初始参数与固定划分：训练 RMSE '+fmt(first.train)+' → '+fmt(end.train)+'；留出 RMSE '+fmt(first.holdout)+' → '+fmt(end.holdout)+'。目标 J '+fmt(first.loss)+' → '+fmt(end.loss)+'。留出从不进入梯度；反复查看它调参后，就不能再把它称为未见测试集。';}
  function makeFrame(){const g=gradients(state.model,state.train,state.options.lambda);return {before:clone(state.model),gradient:g.gradient,beforeLoss:g.result,after:null,afterLoss:null};}
  function inspectMissing() {
    const rows = $('mfPredictionRows');
    rows.className = 'mf-inspect';
    const model = frame.before;
    $('mfProduct').textContent = `U1 [${model.P[0].map(fmt)}] × C [${model.Q[2].map(fmt)}] 的点积为 ${fmt(dot(model.P[0],model.Q[2]))}。C 无训练评分，U1 仍可从其他书得到梯度。`;
  }
  function render(){const labels=['准备','前向：用更新前参数计算所有点积','损失：只重构训练观测，并单列正则','梯度：所有导数仍使用同一旧参数','更新：两组向量同时写入'];$('mfStatus').textContent=stage+'/4 · '+labels[stage]+'；已完成 '+state.iteration+' 次更新。';['mfForwardPanel','mfLossPanel','mfGradientPanel','mfUpdatePanel'].forEach((id,i)=>$(id).hidden=stage<i+1);['mfNext','mfTrain','mfCompare'].forEach(id=>$(id).disabled=false);
    if(stage>=1){const predictions=predict(frame.before);table('mfPredictionRows',predictions.map((row,u)=>['U'+(u+1),...row.map((v,i)=>{const t=state.train.find(x=>x.u===u&&x.i===i),h=state.holdout.find(x=>x.u===u&&x.i===i);return fmt(v)+' / '+(t?'训练评分 '+t.r:h?'留出评分 '+h.r:'未观测');})]));const body = $('mfPredictionRows');
      body.className = '';
      $('mfProduct').textContent = '';
      const cell = body.children[0].children[3];
      const button = el('button', 'U1/C · ' + cell.textContent);
      button.type = 'button';
      button.className = 'btn';
      button.addEventListener('click', inspectMissing);
      cell.replaceChildren();
      cell.appendChild(button);
      table('mfTermRows',frame.beforeLoss.terms.map(t=>['U'+(t.u+1)+' / '+['A','B','C'][t.i],t.r,t.products.map(fmt).join(' + '),fmt(t.prediction),fmt(t.error),fmt(t.squared)]));}
    if(stage>=2){const x=frame.beforeLoss;$('mfLoss').textContent='N='+x.n+'；数据项 Σe²/(2N)='+fmt(x.halfMSE)+'；参数平方和='+fmt(x.normSquared)+'；λ/2 × 平方和='+fmt(x.penalty)+'；目标 J='+fmt(x.total)+'。\n训练 RMSE='+fmt(x.rmse)+'；留出 RMSE='+fmt(evaluate(frame.before,state.holdout).rmse)+'。'+(!x.n?' 没有监督时不更新，也不执行仅正则收缩。':'');}
    if(stage>=3){table('mfGradientRows',['P','Q'].flatMap(key=>frame.before[key].flatMap((row,r)=>row.map((value,k)=>[key+'['+r+','+k+']',fmt(value),frame.beforeLoss.n?fmt(frame.gradient[key][r][k]-state.options.lambda*value):'未定义',fmt(state.options.lambda*value),frame.beforeLoss.n?fmt(frame.gradient[key][r][k]):'未执行']))));if(!frame.beforeLoss.n)$('mfGradientNote').textContent='空观测：返回占位零梯度用于展示；数据梯度未定义，不允许更新。';else $('mfGradientNote').textContent='数据梯度按 N 平均，再加 λ×旧参数；物品 C 无训练观测，只有正则项，不能据其向量变化宣称学到了偏好。';}
    if(stage>=4){table('mfUpdateRows',['P','Q'].flatMap(key=>frame.before[key].map((row,r)=>[key+'['+r+']','['+row.map(fmt).join(', ')+']','['+frame.gradient[key][r].map(fmt).join(', ')+']','['+frame.after[key][r].map(fmt).join(', ')+']'])));$('mfAfter').textContent='J：'+fmt(frame.beforeLoss.total)+' → '+fmt(frame.afterLoss.total)+'；变化 '+fmt(frame.afterLoss.total-frame.beforeLoss.total)+'。'+(frame.afterLoss.total>frame.beforeLoss.total?'本步目标上升；梯度方向不保证任意步长都会下降。':'本步目标未上升；仍需单独检查留出。');const before = predict(frame.before);
      const after = predict(frame.after);
      const held = state.holdout[0];
      $('mfAfter').textContent += ` 未观测 U1/C 点积 ${fmt(before[0][2])} → ${fmt(after[0][2])}。留出 U2/A 的绝对误差 ${fmt(Math.abs(before[1][0]-held.r))} → ${fmt(Math.abs(after[1][0]-held.r))}。`;
      drawHistory();}}
  function attempt(fn){try{fn();$('mfError').textContent='';}catch(e){$('mfError').textContent=e.message;}}
  function apply(){invalidate();attempt(()=>{state=session($('mfPreset').value,parseModel($('mfVectors').value),read());$('mfStatus').textContent='0/4 · 已应用参数。训练观测 '+state.train.length+'，留出 '+state.holdout.length+'；初始参数和划分已固定。';['mfNext','mfTrain','mfCompare'].forEach(id=>$(id).disabled=false);});}
  function next(){if(!state)return;if(stage===4||stage===0){frame=makeFrame();stage=1;}else if(stage===3){const trained=train(state,1);state=trained.state;frame=trained.last;stage=4;}else stage++;render();}
  function loadPreset(){const p=preset($('mfPreset').value);$('mfVectors').value=JSON.stringify(p.model,null,2);$('mfRate').value='.1';$('mfLambda').value=String(p.lambda);$('mfSteps').value='20';invalidate();$('mfPresetNote').textContent=p.name==='single'?'单条手算：只有 U1/A=5 参与训练，λ=0；U2/A=1 仍单独留出。':p.name==='empty'?'空观测：训练集合为空；不把缺失评分补成 0。':p.name==='zero'?'全零初始化：即使误差非零，点积两侧梯度也可能都为 0。':'默认：训练 U1/A=4、U1/B=2、U2/B=3；留出 U2/A=1；C 的两个位置均未观测。';}
  $('mfApply').addEventListener('click',apply);$('mfNext').addEventListener('click',()=>attempt(next));$('mfTrain').addEventListener('click',()=>attempt(()=>{if(!state)return;if(stage>0&&stage<4)throw Error('请先完成当前单步更新，或重新应用配置；批量运行仅从完整边界开始。');const trained=train(state,state.options.steps);state=trained.state;frame=trained.last;stage=4;render();}));$('mfCompare').addEventListener('click',()=>{if(state)drawHistory();});$('mfReset').addEventListener('click',()=>{$('mfPreset').value='default';loadPreset();apply();});$('mfPreset').addEventListener('change',loadPreset);['mfVectors','mfRate','mfLambda','mfSteps'].forEach(id=>$(id).addEventListener('input',invalidate));
  function implicit(){try{const x=implicitExample($('mfAlpha').value);table('mfImplicitRows',x.rows.map(r=>[r.count,r.target,r.confidence,r.score,fmt(r.halfWeighted)]));$('mfImplicitTotal').textContent='两项半加权平方和 = '+fmt(x.total)+'。未观测项的目标 0 是低置信建模假设，不是实际不喜欢；此表不训练上方显式评分模型。';}catch(e){$('mfImplicitRows').replaceChildren();$('mfImplicitTotal').textContent=e.message;}}
  $('mfAlpha').addEventListener('input',implicit);loadPreset();apply();implicit();
})(typeof globalThis!=='undefined'?globalThis:this);
