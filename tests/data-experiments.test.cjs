'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const core=require('../assets/data-experiments-core.js');
let tests=0;
function test(name,fn){fn();tests++;console.log('✓ '+name);}
function near(actual,expected,tolerance=1e-10){assert.ok(Number.isFinite(actual)&&Number.isFinite(expected)&&Math.abs(actual-expected)<=tolerance,`${actual} != ${expected}`);}
const copy=value=>JSON.parse(JSON.stringify(value));
const fixture=[
  {id:'r1',entity:'u1',time:1,x:1,y:2},{id:'r2',entity:'u2',time:2,x:2,y:4},
  {id:'r3',entity:'u1',time:3,x:3,y:5},{id:'r4',entity:'u3',time:4,x:null,y:3},
  {id:'r5',entity:'u4',time:5,x:4,y:7},{id:'r6',entity:'u4',time:6,x:5,y:8},
  {id:'r7',entity:'u5',time:7,x:8,y:10},{id:'r8',entity:'u6',time:8,x:12,y:13}
];
const assignments={r1:'train',r2:'train',r3:'train',r4:'train',r5:'validation',r6:'validation',r7:'test',r8:'test'};
const splits=['train','validation','test'];
// 独立参考在填补后的原 x 坐标内解带截距的正规方程；生产代码在标准化 z 内拟合。
function reference(rows,assignments,scope,lambda){
  const fit=rows.filter(row=>scope==='all'||assignments[row.id]==='train');
  const observed=fit.filter(row=>row.x!==null),mean=observed.reduce((s,r)=>s+r.x,0)/observed.length;
  const x=row=>row.x===null?mean:row.x;
  const variance=fit.reduce((s,row)=>s+(x(row)-mean)**2,0)/fit.length,scale=variance===0?1:Math.sqrt(variance);
  const train=rows.filter(row=>assignments[row.id]==='train'),n=train.length;
  const trainMeanX=train.reduce((sum,row)=>sum+x(row),0)/n,meanY=train.reduce((sum,row)=>sum+row.y,0)/n;
  const xx=train.reduce((sum,row)=>sum+(x(row)-trainMeanX)**2,0),xy=train.reduce((sum,row)=>sum+(x(row)-trainMeanX)*(row.y-meanY),0);
  const divisor=xx+lambda*scale*scale,slope=divisor===0?0:xy/divisor,intercept=meanY-slope*trainMeanX;
  const metrics={};
  for(const split of splits){const part=rows.filter(row=>assignments[row.id]===split);const predictions=part.map(row=>({id:row.id,y:row.y,prediction:intercept+slope*x(row)}));metrics[split]={predictions,mse:predictions.reduce((sum,p)=>sum+(p.y-p.prediction)**2,0)/part.length};}
  return {mean,variance,scale,w:slope*scale,b:intercept+slope*mean,meanY,metrics};
}
test('固定原创数据、默认分配与 λ 公开且冻结，浏览器和 CommonJS 导出可用',()=>{
  assert.deepEqual(core.ROWS,fixture);assert.deepEqual(core.DEFAULT_ASSIGNMENTS,assignments);assert.deepEqual(core.LAMBDAS,[0,1,10]);
  assert.ok(Object.isFrozen(core.ROWS)&&core.ROWS.every(Object.isFrozen)&&Object.isFrozen(core.DEFAULT_ASSIGNMENTS)&&Object.isFrozen(core.LAMBDAS));
  const context={};vm.runInNewContext(fs.readFileSync(require.resolve('../assets/data-experiments-core.js'),'utf8'),context);
  assert.equal(typeof context.DataExperimentsCore.analyze,'function');assert.equal(context.DataExperimentsCore.analyze().selectedLambda,0);
});
test('训练预处理手算：缺失填均值2，总体方差含填补行为分母得到1/2',()=>{
  const r=core.analyze(),p=r.preprocessor;
  assert.deepEqual(p.fitIds,['r1','r2','r3','r4']);assert.equal(p.observedCount,3);assert.equal(p.zeroVariance,false);
  near(p.mean,(1+2+3)/3);near(p.variance,((1-2)**2+(2-2)**2+(3-2)**2+0)/4);near(p.scale,Math.sqrt(.5));
  assert.deepEqual(r.counts,{train:4,validation:2,test:2});
  const z=[-Math.sqrt(2),0,Math.sqrt(2),0,2*Math.sqrt(2),3*Math.sqrt(2),6*Math.sqrt(2),10*Math.sqrt(2)];
  r.rows.forEach((row,i)=>{near(row.z,z[i]);assert.equal(row.split,assignments[row.id]);assert.equal(row.imputedX,row.x===null?2:row.x);});
  near(core.transform(null,p),0);near(core.transform(3,p),Math.sqrt(2));
});
test('不惩罚截距的岭闭式解符合手算斜率、三集合 MSE 和逐行平方误差',()=>{
  const r=core.analyze(),expected=[
    {lambda:0,w:3/(2*Math.sqrt(2)),b:3.5,train:.125,validation:.125,test:18.25},
    {lambda:1,w:3*Math.sqrt(2)/5,b:3.5,train:.17,validation:1.01,test:3.37},
    {lambda:10,w:3*Math.sqrt(2)/14,b:3.5,train:137/196,validation:1697/196,test:4177/196}
  ];
  for(const value of expected){const c=r.candidates.find(c=>c.lambda===value.lambda);near(c.w,value.w);near(c.b,value.b);near(c.meanZ,0);near(c.meanY,3.5);near(c.sumSquaredZ,4);near(c.covariance,3*Math.sqrt(2));near(c.denominator,4+value.lambda);assert.equal(c.zeroDenominator,false);
    for(const split of splits){near(c[split].mse,value[split]);let sum=0;for(const prediction of c[split].predictions){near(prediction.squaredError,(prediction.prediction-prediction.y)**2);sum+=prediction.squaredError;}near(c[split].mse,sum/c[split].predictions.length);}
  }
});
test('常数基线仅用训练标签均值，验证选 λ0 而非测试 MSE 更低的 λ1',()=>{
  const r=core.analyze();near(r.baseline.mean,(2+4+5+3)/4);near(r.baseline.train.mse,1.25);near(r.baseline.validation.mse,16.25);near(r.baseline.test.mse,66.25);
  for(const split of splits)assert.ok(r.baseline[split].predictions.every(p=>p.prediction===3.5));
  assert.equal(r.selectedLambda,0);assert.equal(r.selected.lambda,0);assert.ok(r.candidates[1].test.mse<r.selected.test.mse);assert.equal(r.selected,r.candidates[0]);
});
test('scope all 的手算反例：均值5、总体方差11，泄漏不保证成绩虚高',()=>{
  const safe=core.analyze(),leaked=core.analyze({scope:'all'}),p=leaked.preprocessor;
  near(p.mean,(1+2+3+4+5+8+12)/7);near(p.variance,((1-5)**2+(2-5)**2+(3-5)**2+0+(4-5)**2+(5-5)**2+(8-5)**2+(12-5)**2)/8);near(p.scale,Math.sqrt(11));assert.equal(p.observedCount,7);assert.deepEqual(p.fitIds,fixture.map(r=>r.id));
  const expected=[{w:6*Math.sqrt(11)/35,b:136/35,train:83/70,val:13.861632653061224,test:46.99795918367347},{w:6*Math.sqrt(11)/79,b:290/79,train:1.2056561448485819,val:15.167841692036532,test:57.31044704374298},{w:6*Math.sqrt(11)/475,b:1676/475,train:1.2408753462603876,val:16.06737063711911,test:64.71797229916896}];
  leaked.candidates.forEach((candidate,i)=>{near(candidate.w,expected[i].w);near(candidate.b,expected[i].b);near(candidate.train.mse,expected[i].train);near(candidate.validation.mse,expected[i].val);near(candidate.test.mse,expected[i].test);});
  assert.ok(leaked.selected.validation.mse>safe.selected.validation.mse);assert.ok(leaked.selected.test.mse>safe.selected.test.mse);assert.deepEqual(leaked.baseline,safe.baseline);assert.ok(leaked.diagnostics.violations.some(v=>v.includes('预处理范围违规')));assert.ok(leaked.diagnostics.warnings.some(v=>v.includes('正则化几何')&&v.includes('不保证虚高')));
});
test('2520 组完整4/2/2划分、预处理范围与协议符合原坐标独立参考',()=>{
  let checked=0;
  function walk(index,counts,allocation){
    if(index===fixture.length){if(counts.join('/')!=='4/2/2')return;
      for(const scope of ['train','all'])for(const protocol of ['time','group','iid']){
        const r=core.analyze({assignments:allocation,scope,protocol});checked++;
        const refs=[0,1,10].map(lambda=>reference(fixture,allocation,scope,lambda));
        near(r.preprocessor.mean,refs[0].mean);near(r.preprocessor.variance,refs[0].variance);near(r.preprocessor.scale,refs[0].scale);
        r.candidates.forEach((candidate,i)=>{near(candidate.w,refs[i].w);near(candidate.b,refs[i].b);for(const split of splits){near(candidate[split].mse,refs[i].metrics[split].mse);candidate[split].predictions.forEach((prediction,j)=>near(prediction.prediction,refs[i].metrics[split].predictions[j].prediction));}});
        const selected=r.candidates.find(c=>c.lambda===r.selectedLambda);near(selected.validation.mse,Math.min(...refs.map(ref=>ref.metrics.validation.mse)));
      }return;
    }
    for(let split=0;split<3;split++)if(counts[split]<[4,2,2][split]){const next=counts.slice();next[split]++;walk(index+1,next,{...allocation,[fixture[index].id]:splits[split]});}
  }
  walk(0,[0,0,0],{});assert.equal(checked,2520);
});
test('测试标签不参与拟合或选 λ，验证标签可以改变选择而不改变训练模型',()=>{
  const before=core.analyze();
  const changedTest=copy(fixture);changedTest[6].y=-100;changedTest[7].y=200;
  for(const scope of ['train','all']){const base=core.analyze({scope}),changed=core.analyze({scope},changedTest);assert.deepEqual(changed.preprocessor,base.preprocessor);assert.equal(changed.selectedLambda,base.selectedLambda);near(changed.baseline.mean,base.baseline.mean);changed.candidates.forEach((c,i)=>{near(c.w,base.candidates[i].w);near(c.b,base.candidates[i].b);assert.deepEqual(c.validation,base.candidates[i].validation);assert.notEqual(c.test.mse,base.candidates[i].test.mse);});}
  const changedVal=copy(fixture);changedVal[4].y=before.candidates[2].validation.predictions[0].prediction;changedVal[5].y=before.candidates[2].validation.predictions[1].prediction;
  const after=core.analyze({},changedVal);assert.equal(after.selectedLambda,10);after.candidates.forEach((c,i)=>{near(c.w,before.candidates[i].w);near(c.b,before.candidates[i].b);});
});
test('验证/测试特征变化不改变 train 预处理与模型，但 all 范围实际受污染',()=>{
  const rows=copy(fixture);rows[4].x=30;rows[6].x=80;rows[7].x=null;
  const safe=core.analyze({},rows),before=core.analyze();assert.deepEqual(safe.preprocessor,before.preprocessor);safe.candidates.forEach((c,i)=>{near(c.w,before.candidates[i].w);near(c.b,before.candidates[i].b);});
  const all=core.analyze({scope:'all'},rows);assert.notEqual(all.preprocessor.mean,core.analyze({scope:'all'}).preprocessor.mean);assert.notEqual(all.candidates[1].w,safe.candidates[1].w);
});
test('验证 MSE 按12位键解并列后选择较小 λ',()=>{
  const rows=copy(fixture);rows[4].y=(6.5+5.9)/2;rows[5].y=(8+7.1)/2;
  const r=core.analyze({},rows);near(r.candidates[0].validation.mse,r.candidates[1].validation.mse);assert.equal(Math.round(r.candidates[0].validation.mse*1e12),Math.round(r.candidates[1].validation.mse*1e12));assert.equal(r.selectedLambda,0);
});
test('大但有限的误差不会因12位键溢出而把不同验证成绩当成并列',()=>{
  const rows=copy(fixture);rows[4].y=5.5;rows[5].y=6.5;rows.forEach(row=>{row.y*=1e150;});
  const r=core.analyze({},rows);assert.equal(r.selectedLambda,1);assert.ok(r.candidates.every(candidate=>Number.isFinite(candidate.validation.mse)));assert.ok(r.candidates[1].validation.mse<r.candidates[0].validation.mse);assert.ok(r.candidates[1].validation.mse<r.candidates[2].validation.mse);
});
test('时间协议检查两个严格先后边界，分组协议检查任意集合的实体交叉，IID明确局限',()=>{
  for(const protocol of ['time','group'])assert.deepEqual(core.analyze({protocol}).diagnostics.violations,[]);
  const temporal={...assignments,r1:'test',r8:'train'},time=core.analyze({protocol:'time',assignments:temporal});assert.equal(time.diagnostics.violations.length,2);assert.ok(time.diagnostics.violations.every(v=>v.includes('时间协议违规')));
  const equalTime=copy(fixture);equalTime[4].time=4;assert.equal(core.analyze({},equalTime).diagnostics.violations.length,1);
  const grouped={...assignments,r3:'validation',r5:'train'},group=core.analyze({protocol:'group',assignments:grouped});assert.equal(group.diagnostics.violations.length,2);assert.ok(group.diagnostics.violations.some(v=>v.includes('u1')));assert.ok(group.diagnostics.violations.some(v=>v.includes('u4')));
  const trainTest=core.analyze({protocol:'group',assignments:{...assignments,r3:'test',r7:'train'}});assert.ok(trainTest.diagnostics.violations.some(v=>v.includes('u1')&&v.includes('train')&&v.includes('test')));
  const iid=core.analyze({protocol:'iid',assignments:grouped});assert.deepEqual(iid.diagnostics.violations,[]);assert.ok(iid.diagnostics.warnings.some(v=>v.includes('不保证未来预测或新实体泛化')));assert.ok(time.candidates.length===3&&group.candidates.length===3);
});
test('常数特征尺度回退1；λ0零分母斜率回退0，不伪造标准化方差',()=>{
  const rows=copy(fixture).map(row=>({...row,x:row.x===null?null:4})),r=core.analyze({},rows);
  near(r.preprocessor.mean,4);near(r.preprocessor.variance,0);near(r.preprocessor.scale,1);assert.equal(r.preprocessor.zeroVariance,true);assert.ok(r.diagnostics.warnings.some(v=>v.includes('回退为 1')));
  for(const c of r.candidates){near(c.w,0);near(c.b,3.5);assert.deepEqual(c.train,r.baseline.train);assert.deepEqual(c.validation,r.baseline.validation);assert.deepEqual(c.test,r.baseline.test);}
  assert.equal(r.candidates[0].zeroDenominator,true);assert.equal(r.candidates[1].zeroDenominator,false);assert.equal(r.selectedLambda,0);
});
test('全缺失训练特征在 train/all 均拒绝，局部缺失保留均值填补逻辑',()=>{
  const rows=copy(fixture);rows.slice(0,4).forEach(row=>{row.x=null;});for(const scope of ['train','all'])assert.throws(()=>core.analyze({scope},rows),/训练特征全部缺失/);
  assert.throws(()=>core.fitPreprocessor(rows.slice(0,4)),/全部缺失/);
  rows[0].x=2;const r=core.analyze({},rows);assert.equal(r.preprocessor.observedCount,1);near(r.preprocessor.mean,2);assert.equal(r.preprocessor.zeroVariance,true);
});
test('非法配置、缺损分配、未知ID/集合与不足样本数均拒绝',()=>{
  for(const raw of [null,[],1,{scope:''},{scope:'test'},{protocol:''},{protocol:'random'},{unknown:true},{assignments:null},{assignments:[]},{assignments:{...assignments,extra:'train'}},{assignments:{...assignments,r1:'holdout'}},{assignments:{...assignments,r1:''}},{assignments:{...assignments,r1:null}}])assert.throws(()=>core.analyze(raw));
  const missing={...assignments};delete missing.r8;assert.throws(()=>core.analyze({assignments:missing}));
  for(const allocation of [Object.fromEntries(fixture.map(r=>[r.id,'train'])),{...assignments,r1:'test',r2:'test',r3:'test'},{...assignments,r5:'test',r6:'test'},{...assignments,r7:'validation',r8:'validation'}])assert.throws(()=>core.analyze({assignments:allocation}),/至少需要/);
});
test('空数据、重复ID、非有限及隐式转换行字段、无效辅助输入拒绝',()=>{
  for(const rows of [null,{},[],[null],fixture.concat(fixture[0])])assert.throws(()=>core.analyze({},rows));
  for(const [field,value] of [['x',''],['x','2'],['x',undefined],['x',NaN],['x',Infinity],['y',null],['y','2'],['y',NaN],['time','1'],['time',Infinity],['id',''],['entity','']]){const rows=copy(fixture);rows[0][field]=value;assert.throws(()=>core.analyze({},rows));}
  const p=core.fitPreprocessor(fixture.slice(0,4));
  for(const lambda of [-1,NaN,Infinity,'1',null])assert.throws(()=>core.fitRidge(fixture.slice(0,4),p,lambda));
  for(const x of ['',undefined,'2',NaN,Infinity])assert.throws(()=>core.transform(x,p));
  for(const preprocessor of [null,{mean:0,scale:0},{mean:'0',scale:1},{mean:0,scale:Infinity}])assert.throws(()=>core.transform(2,preprocessor));
  assert.throws(()=>core.evaluate([],p,{w:0,b:0}));assert.throws(()=>core.evaluate(fixture,p,{w:NaN,b:0}));
  const extreme=copy(fixture);extreme[0].x=1e308;assert.throws(()=>core.analyze({},extreme),/有限数值范围/);
});
test('分析与失败不突变配置和行；返回配置、行与拟合ID均不共享输入容器',()=>{
  const rows=copy(fixture),raw={assignments:{...assignments},scope:'train',protocol:'time'},rowsBefore=copy(rows),rawBefore=copy(raw),r=core.analyze(raw,rows);
  assert.deepEqual(rows,rowsBefore);assert.deepEqual(raw,rawBefore);r.rows[0].x=50;r.config.assignments.r1='test';r.preprocessor.fitIds[0]='changed';
  assert.deepEqual(rows,rowsBefore);assert.deepEqual(raw,rawBefore);
  const invalid={...raw,assignments:{...assignments,r1:'invalid'}},before=copy(invalid);assert.throws(()=>core.analyze(invalid,rows));assert.deepEqual(invalid,before);
  assert.deepEqual(core.ROWS,fixture);assert.deepEqual(core.DEFAULT_ASSIGNMENTS,assignments);
});
const pageHtml=fs.readFileSync(require.resolve('../data-experiments.html'),'utf8');
const pageScript=fs.readFileSync(require.resolve('../assets/data-experiments.js'),'utf8');
const attr=(text,name)=>{const match=text.match(new RegExp('(?:^|\\s)'+name+'="([^"]*)"'));return match?match[1]:null;};
class Element {
  constructor(tag='div'){
    this.tagName=tag;this.children=[];this.dataset={};this.style={};this.listeners={};this.attributes={};this.value='';this.hidden=false;this.disabled=false;this._text='';
    const classes=new Set();this.classList={add:className=>classes.add(className),remove:className=>classes.delete(className),contains:className=>classes.has(className),toggle:(className,on)=>{if(on)classes.add(className);else classes.delete(className);}};
  }
  get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
  set textContent(value){this._text=String(value);this.children=[];}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this._text='';this.children=nodes;}
  setAttribute(name,value){this.attributes[name]=String(value);if(name==='id')this.id=String(value);}
  setPointerCapture(pointerId){(this.capturedPointers??=[]).push(pointerId);}
  getBoundingClientRect(){return this.bounds;}
  addEventListener(event,handler){this.listeners[event]=handler;}
  fire(event,extra={}){if(event==='click'&&this.disabled)return;this.listeners[event]?.({type:event,target:this,preventDefault(){},...extra});}
}
function mount(){
  const nodes={},zones=[],calls=[];
  for(const [,tag,attrs] of pageHtml.matchAll(/<([a-z][\w-]*)\b([^>]*\bid="[^"]+"[^>]*)>/g)){
    const element=new Element(tag);element.id=attr(attrs,'id');element.hidden=/(?:^|\s)hidden(?:\s|$)/.test(attrs);nodes[element.id]=element;
  }
  for(const [,attrs,body] of pageHtml.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/g)){
    const id=attr(attrs,'id'),options=[...body.matchAll(/<option\b([^>]*)>/g)],chosen=options.find(m=>/(?:^|\s)selected(?:\s|$)/.test(m[1]))||options[0];if(nodes[id]&&chosen)nodes[id].value=attr(chosen[1],'value');
  }
  for(const [,split] of pageHtml.matchAll(/\bdata-de-split="([^"]+)"/g)){const zone=new Element();zone.dataset.deSplit=split;const left=zones.length*120;zone.bounds={left,right:left+100,top:0,bottom:50};zones.push(zone);}
  function descendant(node,id){if(node.id===id)return node;for(const child of node.children){const match=descendant(child,id);if(match)return match;}return null;}
  const document={getElementById(id){if(nodes[id])return nodes[id];for(const node of Object.values(nodes)){const found=descendant(node,id);if(found)return found;}return null;},createElement:tag=>new Element(tag),querySelectorAll:selector=>selector==='[data-de-split]'?zones:[]};
  const context={document,DataExperimentsCore:{...core,analyze(raw){calls.push(copy(raw));return core.analyze(raw);}}};context.globalThis=context;vm.runInNewContext(pageScript,context);
  return {$:id=>document.getElementById(id),zones,calls,drop(id,split){const zone=zones.find(z=>z.dataset.deSplit===split);zone.fire('drop',{dataTransfer:{getData:type=>type==='text/plain'?id:''}});}};
}
const hiddenPanels=$=>{for(let i=1;i<=4;i++)assert.equal($('dePanel'+i).hidden,true);};
test('嵌套分折逐行计权，每条外层预测只用另外两折选参和重拟合',()=>{
  // 独立在原 x 坐标按分数解正规方程。标准化后的惩罚在原坐标中为 λσ²β²。
  const expected={
    A:{lambda:0, inner:[18599/16245,63947/32490,3778859/422370], outer:4848329/433200},
    B:{lambda:1, inner:[114697/8664,4639771/415872,112617379/4392648], outer:419029/540225},
    C:{lambda:1, inner:[206/45,3217/720,89839/7605], outer:3006689/1345600}
  };
  const heldOut=[];
  for(const [fold,truth] of Object.entries(expected)){
    const result=core.nestedFold(fold);
    assert.equal(result.selected.lambda,truth.lambda);
    result.scores.forEach((score,index)=>near(score.mse,truth.inner[index]));
    near(result.evaluation.mse,truth.outer);
    heldOut.push(...result.evaluation.predictions.map(row=>row.id));
    const otherLabels=fixture.map(row=>core.ENTITY_FOLDS[row.entity]===fold?{...row,x:101,y:-42}:row);
    const changed=core.nestedFold(fold,otherLabels);
    for(const key of ['inner','selected','model','preprocessing'])assert.deepEqual(changed[key],result[key]);
    assert.notEqual(changed.evaluation.mse,result.evaluation.mse);
    for(const run of result.inner){
      assert.notEqual(run.trainFold,run.validationFold);
      const fitRows=fixture.filter(row=>core.ENTITY_FOLDS[row.entity]===run.trainFold);
      assert.deepEqual(run.preprocessing.fitIds,fitRows.map(row=>row.id));
    }
  }
  assert.deepEqual(heldOut.sort(),fixture.map(row=>row.id).sort());
});
test('折角色图交换内层后重算均值，切换外层时收起旧预测',()=>{
  const {$}=mount(), fit=$('deFoldFit'), report=$('deFoldReport');
  assert.match(fit.textContent,/折 B 上拟合.*均值为 5/);
  assert.deepEqual(Array.from($('deFoldMap').children,card=>card.dataset.role),['outer','train','validation']);
  const selected=$('deFoldSelect').textContent;
  $('deSwapFold').fire('click');
  assert.match(fit.textContent,/折 C 上拟合.*均值为 7/);
  assert.equal($('deFoldSelect').textContent,selected);
  assert.equal(report.hidden,true);
  $('deFoldReveal').fire('click');
  assert.equal(report.hidden,false);assert.match(report.textContent,/固定 λ=0/);
  $('deOuterFold').value='B';$('deOuterFold').fire('change');
  assert.equal(report.hidden,true);assert.match(report.textContent,/固定 λ=1/);
  assert.match($('deFoldAggregate').textContent,/MSE 约为 5\.229/);
});
test('A.02 DOM四步按序展示，完整运行只到验证选择，测试仅在第四步出现',()=>{
  const {$}=mount();hiddenPanels($);assert.equal($('deReveal').disabled,true);assert.equal($('deTestPick').disabled,true);assert.equal($('deNext').disabled,false);
  $('deReveal').fire('click');assert.match($('deStage').textContent,/^0\/4/);
  for(let stage=1;stage<=3;stage++){
    $('deNext').fire('click');assert.equal($('deError').textContent,'');assert.match($('deStage').textContent,new RegExp('^'+stage+'/4'));
    for(let panel=1;panel<=4;panel++)assert.equal($('dePanel'+panel).hidden,panel>stage);
    assert.equal($('deTestSummary').textContent,'');assert.equal($('deTestRows').children.length,0);assert.equal($('deTestPick').disabled,true);assert.equal($('deReveal').disabled,stage<3);
  }
  $('deReveal').fire('click');assert.equal($('dePanel4').hidden,false);assert.match($('deTestSummary').textContent,/固定λ=0.*18\.25/);assert.equal($('deNext').disabled,true);assert.equal($('deReveal').disabled,true);assert.equal($('deTestPick').disabled,false);
  const final=$('deStage').textContent;$('deNext').fire('click');assert.equal($('deStage').textContent,final);
  const full=mount().$;full('deRun').fire('click');assert.match(full('deStage').textContent,/^3\/4/);assert.equal(full('dePanel4').hidden,true);assert.equal(full('deTestSummary').textContent,'');assert.equal(full('deReveal').disabled,false);assert.equal(full('deTestPick').disabled,true);
  full('deNext').fire('click');assert.match(full('deStage').textContent,/^4\/4/);assert.equal(full('deTestSummary').textContent,$('deTestSummary').textContent);
});
test('A.02 DOM：切分、fit范围和协议改变都隐藏旧结果并按最新配置重算',()=>{
  for(const [id,value] of [['deScope','all'],['deProtocol','group']]){
    const {$,calls}=mount();$('deRun').fire('click');$(id).value=value;$(id).fire('change');hiddenPanels($);assert.equal($('deReveal').disabled,true);assert.equal($('deTestPick').disabled,true);assert.equal($('deNext').disabled,false);
    $('deRun').fire('click');assert.equal($('deError').textContent,'');assert.equal(calls.at(-1)[id==='deScope'?'scope':'protocol'],value);if(id==='deScope'){assert.match($('dePreprocess').textContent,/μ=5.*总体方差=11/);assert.match($('deAudit').textContent,/预处理范围违规/);}
  }
  const {$,calls}=mount();$('deRun').fire('click');$('deSplit-r8').value='train';$('deSplit-r8').fire('change');hiddenPanels($);assert.match($('deTrainIds').textContent,/r8/);assert.doesNotMatch($('deTestIds').textContent,/r8/);$('deRun').fire('click');assert.equal(calls.at(-1).assignments.r8,'train');assert.match($('deAudit').textContent,/时间协议违规/);
});
test('A.02 DOM拖放与下拉写入同一分配；未知拖放不改变当前结果',()=>{
  const a=mount(),b=mount();a.$('deSplit-r3').value='test';a.$('deSplit-r3').fire('change');b.drop('r3','test');
  for(const id of ['deTrainIds','deValidationIds','deTestIds'])assert.equal(a.$(id).textContent,b.$(id).textContent);
  assert.equal(b.$('deSplit-r3').value,'test');a.$('deRun').fire('click');b.$('deRun').fire('click');assert.deepEqual(a.calls.at(-1).assignments,b.calls.at(-1).assignments);assert.equal(a.$('deModels').textContent,b.$('deModels').textContent);
  const before=b.$('deStage').textContent;b.drop('unknown','train');assert.equal(b.$('deStage').textContent,before);assert.equal(b.$('dePanel3').hidden,false);
  const zone=b.zones.find(z=>z.dataset.deSplit==='train');zone.fire('dragover',{dataTransfer:{}});assert.equal(zone.classList.contains('de-over'),true);zone.fire('dragleave');assert.equal(zone.classList.contains('de-over'),false);
});
function pointerRow($,id){return $('deDataset').children[0].children[1].children.find(row=>row.dataset.row===id);}
test('A.02 DOM显式拖柄捕获pointer，超过6px后落到目标区与下拉分配完全一致',()=>{
  const pointer=mount(),select=mount();pointer.$('deRun').fire('click');select.$('deRun').fire('click');
  const row=pointerRow(pointer.$,'r1'),grip=row.children[0].children[0],target=pointer.zones.find(zone=>zone.dataset.deSplit==='test');
  grip.fire('pointerdown',{button:0,pointerId:7,clientX:20,clientY:100});assert.deepEqual(grip.capturedPointers,[7]);
  grip.fire('pointermove',{pointerId:7,clientX:260,clientY:25});assert.equal(row.classList.contains('de-dragging'),true);assert.equal(target.classList.contains('de-over'),true);
  grip.fire('pointerup',{pointerId:7,clientX:260,clientY:25});assert.equal(row.classList.contains('de-dragging'),false);assert.ok(pointer.zones.every(zone=>!zone.classList.contains('de-over')));assert.equal(pointer.$('deSplit-r1').value,'test');hiddenPanels(pointer.$);
  select.$('deSplit-r1').value='test';select.$('deSplit-r1').fire('change');
  for(const id of ['deTrainIds','deValidationIds','deTestIds'])assert.equal(pointer.$(id).textContent,select.$(id).textContent);
  pointer.$('deRun').fire('click');select.$('deRun').fire('click');assert.deepEqual(pointer.calls.at(-1).assignments,select.calls.at(-1).assignments);assert.equal(pointer.$('deModels').textContent,select.$('deModels').textContent);
});
test('A.02 DOM拖柄取消、目标外松手、未越6px和非左键均不重新分配',()=>{
  for(const mode of ['cancel','outside','threshold','right-button']){
    const {$,zones}=mount();$('deRun').fire('click');const before=$('deStage').textContent,row=pointerRow($,'r1'),grip=row.children[0].children[0];
    grip.fire('pointerdown',{button:mode==='right-button'?2:0,pointerId:9,clientX:260,clientY:25});
    if(mode==='threshold')grip.fire('pointermove',{pointerId:9,clientX:266,clientY:25});
    else grip.fire('pointermove',{pointerId:9,clientX:mode==='outside'?400:280,clientY:25});
    grip.fire(mode==='cancel'?'pointercancel':'pointerup',{pointerId:9,clientX:mode==='outside'?400:280,clientY:25});
    assert.equal($('deSplit-r1').value,'train',mode);assert.equal($('deStage').textContent,before,mode);assert.equal($('dePanel3').hidden,false);assert.equal(row.classList.contains('de-dragging'),false);assert.ok(zones.every(zone=>!zone.classList.contains('de-over')));
    if(mode==='right-button')assert.equal(grip.capturedPointers,undefined);
  }
});
test('A.02 DOM下拉普通pointer操作不触发拖柄捕获，仍可独立修改集合',()=>{
  const {$}=mount(),row=pointerRow($,'r1'),grip=row.children[0].children[0],select=$('deSplit-r1');let prevented=false;
  assert.equal(select.listeners.pointerdown,undefined);assert.equal(row.listeners.pointerdown,undefined);
  select.fire('pointerdown',{button:0,pointerId:12,clientX:20,clientY:100,preventDefault(){prevented=true;}});assert.equal(prevented,false);assert.equal(grip.capturedPointers,undefined);
  select.value='test';select.fire('change');assert.equal(select.value,'test');assert.match($('deTestIds').textContent,/r1/);assert.doesNotMatch($('deTrainIds').textContent,/r1/);$('deRun').fire('click');assert.equal($('deError').textContent,'');
});
test('A.02 DOM验证集清空后拒绝计算，不复制测试样本；补回样本可恢复',()=>{
  const {$}=mount();$('deRun').fire('click');for(const id of ['r5','r6']){$('deSplit-'+id).value='train';$('deSplit-'+id).fire('change');}
  assert.equal($('deValidationIds').textContent,'空集合');$('deRun').fire('click');hiddenPanels($);assert.match($('deError').textContent,/至少需要 2 条训练、1 条验证和 1 条测试/);assert.equal($('deReveal').disabled,true);assert.equal($('deTestPick').disabled,true);
  assert.equal($('deTestIds').textContent,'r7、r8');$('deSplit-r6').value='validation';$('deSplit-r6').fire('change');$('deRun').fire('click');assert.equal($('deError').textContent,'');assert.equal($('dePanel3').hidden,false);
});
test('A.02 DOM按测试分改选明确标记污染，仍保留原验证选择作对照',()=>{
  const {$}=mount();$('deRun').fire('click');$('deTestPick').fire('click');assert.equal($('deTestMisuse').hidden,true);assert.doesNotMatch($('deAudit').textContent,/后续结果属于探索/);
  $('deReveal').fire('click');$('deTestPick').fire('click');assert.equal($('deTestMisuse').hidden,false);assert.match($('deTestMisuse').textContent,/改选λ=1/);assert.match($('deTestMisuse').textContent,/3\.37/);assert.match($('deTestMisuse').textContent,/测试已经参与选择/);assert.match($('deAudit').textContent,/后续结果属于探索/);
  assert.match($('deSelection').textContent,/固定λ=0/);assert.match($('deTestSummary').textContent,/固定λ=0.*18\.25/);assert.match($('deTestAll').textContent,/已参与选择/);
});
test('A.02 DOM测试看过后恢复默认仍保留已知和探索标记；未看测试的重置不造污染',()=>{
  const {$}=mount();$('deRun').fire('click');$('deReset').fire('click');assert.doesNotMatch($('deAudit').textContent,/后续结果属于探索/);
  $('deRun').fire('click');$('deReveal').fire('click');$('deReset').fire('click');hiddenPanels($);assert.match($('deStage').textContent,/已看过的测试信息仍然已知/);assert.match($('deAudit').textContent,/后续结果属于探索/);assert.match($('deAudit').textContent,/恢复默认也不会创造新的独立测试证据/);
  assert.equal($('deScope').value,'train');assert.equal($('deProtocol').value,'time');assert.equal($('deSplit-r8').value,'test');$('deRun').fire('click');assert.match($('deAudit').textContent,/后续结果属于探索/);assert.equal($('deTestMisuse').hidden,true);
});
test('A.02 DOM全量fit故障真实改变数值且标注违规，重置后恢复训练范围',()=>{
  const {$}=mount();$('deRun').fire('click');assert.match($('dePreprocess').textContent,/μ=2.*总体方差=0\.5/);
  $('deLeak').fire('click');hiddenPanels($);assert.equal($('deScope').value,'all');$('deRun').fire('click');assert.match($('dePreprocess').textContent,/μ=5.*总体方差=11/);assert.match($('deAudit').textContent,/预处理范围违规/);assert.match($('deSelection').textContent,/13\.861633/);
  assert.match($('deBaseline').textContent,/测试特征已泄漏.*测试标签未用于拟合/);
  $('deReveal').fire('click');$('deTestPick').fire('click');
  assert.match($('deTestMisuse').textContent,/仍选λ=0.*测试已经参与选择/);
  assert.doesNotMatch($('deTestMisuse').textContent,/更小|改选/);
  $('deReset').fire('click');$('deRun').fire('click');assert.match($('dePreprocess').textContent,/μ=2.*总体方差=0\.5/);assert.match($('deSelection').textContent,/0\.125/);assert.doesNotMatch($('deAudit').textContent,/预处理范围违规/);
});
const numericAnswers={
  'de-mean-ex':(2+4+5+3)/4,'de-impute-ex':(1+2+3)/3,'de-variance-ex':((1-2)**2+(2-2)**2+(3-2)**2+(2-2)**2)/4,
  'de-transform-ex':(4-2)/Math.sqrt(.5),'de-baseline-ex':((7-3.5)**2+(8-3.5)**2)/2,'de-mse-ex':((6.5-7)**2+(8-8)**2)/2
};
const choiceAnswers={'de-fit-ex':'boundary','de-group-ex':'entity','de-selection-ex':'validation','de-reset-ex':'interface'};
const forms=[...pageHtml.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)].map(m=>({attrs:m[1],body:m[2],id:attr(m[1],'id')}));
test('A.02 10道练习元数据符合6项独立手算与4项协议判断，ID与关联输入唯一',()=>{
  assert.match(pageHtml,/data-chapter="A\.02"/);assert.equal(forms.length,10);assert.equal(new Set(forms.map(f=>f.id)).size,10);
  const ids=[...pageHtml.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
  for(const [id,expected] of Object.entries(numericAnswers)){const form=forms.find(f=>f.id===id);assert.ok(form);near(Number(attr(form.attrs,'data-answer')),expected);assert.ok(Number(attr(form.attrs,'data-tolerance'))>=0);const inputId=form.body.match(/<input[^>]*\bid="([^"]+)"/)[1];assert.ok(form.body.includes('for="'+inputId+'"'));assert.match(form.body,/<details>/);assert.ok(attr(form.attrs,'data-explanation'));}
  for(const [id,expected] of Object.entries(choiceAnswers)){const form=forms.find(f=>f.id===id);assert.equal(attr(form.attrs,'data-answer'),expected);const values=[...form.body.matchAll(/<input[^>]*type="radio"[^>]*value="([^"]+)"/g)].map(m=>m[1]);assert.equal(values.length,2);assert.equal(new Set(values).size,2);assert.ok(values.includes(expected));assert.ok(values.some(v=>v!==expected));assert.ok(attr(form.attrs,'data-explanation'));}
});
function mountExercises(){
  const mounted=forms.map(source=>{const form=new Element('form');form.id=source.id;form.dataset={answer:attr(source.attrs,'data-answer'),explanation:attr(source.attrs,'data-explanation')};const tolerance=attr(source.attrs,'data-tolerance');if(tolerance!==null)form.dataset.tolerance=tolerance;const input=new Element('input'),feedback=new Element('p');let checked=null;
    form.querySelector=selector=>selector==='input'?input:selector==='.feedback'?feedback:selector==='input[type=radio]:checked'?checked:null;
    const radios=[...source.body.matchAll(/<input[^>]*type="radio"[^>]*>/g)].map(([tag])=>({
      value:attr(tag,'value'),dataset:{feedback:attr(tag,'data-feedback')}
    }));
    return {source,form,input,feedback,select(value){checked=value===null?null:radios.find(r=>r.value===value);}};
  });
  const document={createElement:tag=>new Element(tag),body:{dataset:{chapter:'A.02'}},getElementById:()=>null,querySelectorAll(selector){if(selector==='.numeric-exercise')return mounted.filter(item=>item.source.id in numericAnswers).map(item=>item.form);if(selector==='.choice-exercise')return mounted.filter(item=>item.source.id in choiceAnswers).map(item=>item.form);return [];}};
  const context={document,location:{search:'?preview=1'},URLSearchParams,addEventListener(){}};context.globalThis=context;vm.runInNewContext(fs.readFileSync(require.resolve('../assets/lesson.js'),'utf8'),context);return mounted;
}
test('A.02 六数值题通过真实公共submit监听拒绝空/错/非数值并接受独立正确值',()=>{
  const mounted=mountExercises();
  for(const [id,answer] of Object.entries(numericAnswers)){const item=mounted.find(item=>item.form.id===id);for(const raw of ['',' ','NaN','Infinity','wrong',String(answer+1)]){item.input.value=raw;item.form.fire('submit');assert.equal(item.feedback.dataset.state,'incorrect');}
    item.input.value=String(answer);item.form.fire('submit');assert.equal(item.feedback.dataset.state,'correct');assert.match(item.feedback.textContent,/计算正确/);
  }
});
test('A.02 四选择题通过真实公共submit监听分别检查未选、错误与正确答案',()=>{
  const mounted=mountExercises();
  for(const [id,answer] of Object.entries(choiceAnswers)){const item=mounted.find(item=>item.form.id===id);item.select(null);item.form.fire('submit');assert.equal(item.feedback.dataset.state,'incorrect');assert.match(item.feedback.textContent,/先选择/);
    item.select('wrong');item.form.fire('submit');assert.equal(item.feedback.dataset.state,'incorrect');
    assert.match(item.feedback.textContent,({'de-fit-ex':/填补值/,'de-group-ex':/实体/,'de-selection-ex':/测试分数/,'de-reset-ex':/重置/})[id]);
    item.select(answer);item.form.fire('submit');assert.equal(item.feedback.dataset.state,'correct');assert.match(item.feedback.textContent,/判断正确/);
  }
});
console.log(`\n${tests} data experiments core and UI checks passed.`);
