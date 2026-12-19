(function(root){
'use strict';
const VERSION='qinghe-logistic-v1',MAX_STEPS=500,PARAM_LIMIT=1000;
const X=[-2,-1,-.5,.5,1,2];
const TRAIN=X.map((x,i)=>({id:'T'+(i+1),x,y:[0,0,1,0,1,1][i]}));
const SEPARABLE=X.map((x,i)=>({id:'S'+(i+1),x,y:x>0?1:0}));
const VALIDATION=[{id:'V1',x:-1.5,y:0},{id:'V2',x:-.25,y:0},{id:'V3',x:.25,y:1},{id:'V4',x:1.5,y:1}];
const copy=x=>JSON.parse(JSON.stringify(x));
function number(raw,name,min,max){if(!['number','string'].includes(typeof raw)||(typeof raw==='string'&&!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw.trim())))throw Error(name+'请输入十进制有限数值。');const n=Number(raw);if(!Number.isFinite(n)||n<min||n>max)throw Error(name+'范围为 '+min+' 至 '+max+'。');return n;}
function defaults(){return {dataset:'overlap',w:0,b:0,lr:.5,lambda:.1,reduction:'mean'};}
function config(patch={}){if(!patch||typeof patch!=='object'||Array.isArray(patch))throw Error('配置必须是对象。');for(const k of Object.keys(patch))if(!Object.hasOwn(defaults(),k))throw Error('未知配置项：'+k);const c=Object.assign(defaults(),patch);if(!['overlap','separable','empty'].includes(c.dataset))throw Error('未知训练集。');if(!['mean','sum'].includes(c.reduction))throw Error('损失归约只能是mean或sum。');c.w=number(c.w,'初始w',-20,20);c.b=number(c.b,'初始b',-20,20);c.lr=number(c.lr,'学习率',.001,20);c.lambda=number(c.lambda,'λ',0,2);return c;}
function finite(x,name){if(typeof x!=='number'||!Number.isFinite(x))throw Error(name+'必须为有限数。');return x;}
function sigmoid(z){finite(z,'logit');if(z>=0)return 1/(1+Math.exp(-z));const e=Math.exp(z);return e/(1+e);}
function softplus(z){finite(z,'softplus输入');return Math.max(z,0)+Math.log1p(Math.exp(-Math.abs(z)));}
function bce(z,y){if(y!==0&&y!==1)throw Error('标签必须是0或1。');return softplus(y===1?-z:z);}
function model(m){if(!m||typeof m!=='object')throw Error('模型缺失。');finite(m.w,'w');finite(m.b,'b');if(Math.abs(m.w)>PARAM_LIMIT||Math.abs(m.b)>PARAM_LIMIT)throw Error('参数超出教学保护范围±1000。');return m;}
function data(rows){if(!Array.isArray(rows))throw Error('数据必须是数组。');const ids=new Set();for(const r of rows){if(!r||typeof r.id!=='string'||!r.id||ids.has(r.id))throw Error('样本ID缺失或重复。');ids.add(r.id);if(typeof r.x!=='number'||!Number.isFinite(r.x)||Math.abs(r.x)>3)throw Error('特征必须为[-3,3]内有限数值。');if(r.y!==0&&r.y!==1)throw Error('标签必须是0或1。');}return rows;}
function dataset(name){if(name==='overlap')return copy(TRAIN);if(name==='separable')return copy(SEPARABLE);if(name==='empty')return [];throw Error('未知训练集。');}
function predict(m,x){model(m);finite(x,'x');const z=m.w*x+m.b;finite(z,'logit');return {z,p:sigmoid(z)};}
function objective(m,rows,lambda=0,reduction='mean'){
 model(m);data(rows);lambda=number(lambda,'λ',0,2);if(!['mean','sum'].includes(reduction))throw Error('归约无效。');if(!rows.length)throw Error('训练集为空，不能计算训练均值或更新。');
 const scale=reduction==='mean'?1/rows.length:1;
 const terms=rows.map(r=>{const {z,p}=predict(m,r.x),dz=r.y===1?-sigmoid(-z):p;return {...r,z,p,loss:bce(z,r.y),dz,dw:scale*dz*r.x,db:scale*dz};});
 const sum=terms.reduce((s,r)=>s+r.loss,0),penalty=lambda*m.w*m.w/2,gw=terms.reduce((s,r)=>s+r.dw,0)+lambda*m.w,gb=terms.reduce((s,r)=>s+r.db,0);
 return {loss:sum*scale+penalty,bceMean:sum/rows.length,bceSum:sum,penalty,gw,gb,scale,terms};
}
function threshold(t){return number(t,'阈值τ',.01,.99);}
function evaluate(m,rows,t=.5){model(m);data(rows);t=threshold(t);const terms=rows.map(r=>{const p=predict(m,r.x);return {...r,...p,loss:bce(p.z,r.y),pred:p.p>=t?1:0};});const n=terms.length,confusion={tp:0,tn:0,fp:0,fn:0};for(const r of terms)confusion[r.y===1?(r.pred===1?'tp':'fn'):(r.pred===1?'fp':'tn')]++;return {terms,n,bceMean:n?terms.reduce((s,r)=>s+r.loss,0)/n:null,accuracy:n?(confusion.tp+confusion.tn)/n:null,confusion};}
function boundary(m,t=.5){model(m);t=threshold(t);const target=Math.log(t)-Math.log1p(-t);if(m.w===0)return {kind:'constant',x:null,target,p:sigmoid(m.b),pred:sigmoid(m.b)>=t?1:0};const x=(target-m.b)/m.w;return {kind:Number.isFinite(x)?'point':'outside',x:Number.isFinite(x)?x:null,target,direction:m.w>0?'>=':'<='};}
function probe(m,x,y){x=number(x,'探针x',-3,3);y=number(y,'探针标签',0,1);if(!Number.isInteger(y))throw Error('探针标签必须是0或1。');const p=predict(m,x);return {x,y,...p,loss:bce(p.z,y),wx:m.w*x,b:m.b,dz:y===1?-sigmoid(-p.z):p.p};}
function point(state){const a=objective(state.model,dataset(state.config.dataset),state.config.lambda,state.config.reduction),v=evaluate(state.model,VALIDATION);return {step:state.steps,w:state.model.w,b:state.model.b,objective:a.loss,trainBce:a.bceMean,validationBce:v.bceMean};}
function create(patch={}){const c=config(patch);if(!dataset(c.dataset).length)throw Error('训练集为空；请选择非空公开训练集。');const s={version:VERSION,config:c,model:{w:c.w,b:c.b},steps:0,history:[],lastUpdate:null,stop:null};s.history.push(point(s));return s;}
function step(state){
 if(state.stop)return state;if(state.steps>=MAX_STEPS){state.stop='达到500步教学上限；不宣称已收敛。';return state;}
 const before=objective(state.model,dataset(state.config.dataset),state.config.lambda,state.config.reduction);
 if(Math.hypot(before.gw,before.gb)<1e-8){state.stop='梯度范数小于1e-8，按本页规则停止；这不是泛化证明。';return state;}
 const old={...state.model},next={w:old.w-state.config.lr*before.gw,b:old.b-state.config.lr*before.gb};
 if(!Number.isFinite(next.w)||!Number.isFinite(next.b)||Math.abs(next.w)>PARAM_LIMIT||Math.abs(next.b)>PARAM_LIMIT){state.stop='下一步会超出有限参数保护范围，已拒绝整步并保留旧模型。';return state;}
 const after=objective(next,dataset(state.config.dataset),state.config.lambda,state.config.reduction);
 state.model=next;state.steps++;state.lastUpdate={at:state.steps,old,next:{...next},gw:before.gw,gb:before.gb,before:before.loss,after:after.loss,increased:after.loss>before.loss+1e-12};state.history.push(point(state));if(state.steps>=MAX_STEPS)state.stop='达到500步教学上限；不宣称已收敛。';return state;
}
function train(state,count=1){if(!Number.isInteger(count)||count<1||count>100)throw Error('每批更新步数必须为1–100的整数。');for(let i=0;i<count&&!state.stop;i++)step(state);return state;}
function snapshot(state,t=.5){t=threshold(t);return {version:state.version,config:copy(state.config),model:{...state.model},steps:state.steps,stop:state.stop,lastUpdate:copy(state.lastUpdate),history:copy(state.history),train:objective(state.model,dataset(state.config.dataset),state.config.lambda,state.config.reduction),trainEval:evaluate(state.model,dataset(state.config.dataset),t),validation:evaluate(state.model,VALIDATION,t),boundary:boundary(state.model,t),threshold:t};}
const api={VERSION,MAX_STEPS,PARAM_LIMIT,defaults,config,sigmoid,softplus,bce,predict,objective,evaluate,boundary,probe,dataset,create,step,train,snapshot};Object.defineProperty(api,'VALIDATION',{get:()=>copy(VALIDATION)});if(typeof module!=='undefined'&&module.exports)module.exports=api;root.LogisticRegression=api;
if(typeof document==='undefined')return;
const $=id=>document.getElementById(id);if(!$('lgLoad'))return;
let state=create();
const fmt=(x,d=6)=>x===null?'未定义':(Math.abs(x)<1e-8&&x!==0)||Math.abs(x)>=1e8?x.toExponential(3):Number(x).toFixed(d).replace(/\.?0+$/,'');
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const table=(heads,rows)=>'<table class="matrix-table"><thead><tr>'+heads.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
function read(){return {dataset:$('lgData').value,w:$('lgW').value,b:$('lgB').value,lr:$('lgRate').value,lambda:$('lgLambda').value,reduction:$('lgReduction').value};}
function fill(c){for(const [key,id] of Object.entries({dataset:'lgData',w:'lgW',b:'lgB',lr:'lgRate',lambda:'lgLambda',reduction:'lgReduction'}))$(id).value=c[key];}
function controls(disabled){$('lgStep').disabled=disabled;$('lgMany').disabled=disabled;}
function slopeExample(){
  const y=Number($('lgSlopeY').value),p=.8;
  const dp=y?-1/p:1/(1-p),dz=p-y;
  $('lgSlopeRead').textContent=(y?'绿点（y = 1）':'棕点（y = 0）')+' · BCE = '+fmt(bce(Math.log(4),y))+'，对 p 的斜率 '+fmt(dp)+' × 0.16 = 对 z 的斜率 '+fmt(dz);
}
$('lgSlopeY').addEventListener('change',slopeExample);
slopeExample();
function curve(r){
 const px=x=>55+(x+3)*85,py=p=>245-p*190,bd=r.boundary;
 const path=Array.from({length:121},(_,i)=>{const x=-3+i*.05;return (i?'L':'M')+px(x).toFixed(2)+' '+py(predict(r.model,x).p).toFixed(2);}).join(' ');
 const points=[...dataset(r.config.dataset).map(x=>({...x,train:true})),...VALIDATION.map(x=>({...x,train:false}))];
 const changed=points.filter(row=>{
   const p=predict(r.model,row.x).p;
   return (p>=.5)!==(p>=r.threshold);
 });
 const marks=changed.map(row=>`<circle cx="${px(row.x)}" cy="${py(row.y)}" r="10" stroke="#b96532" stroke-width="2" fill="none"/>`).join('');
 const boundaryLine=bd.kind==='point'&&bd.x>=-3&&bd.x<=3?'<path d="M'+px(bd.x)+' 40V255" stroke="#b96532" stroke-dasharray="5 4"/>':'';
 return '<svg viewBox="0 0 610 310" role="img" aria-label="当前模型概率曲线与训练验证标签，横轴特征负3到3，纵轴概率0到1"><title>当前模型概率曲线与样本标签</title>'+[0,.25,.5,.75,1].map(p=>'<path d="M55 '+py(p)+'H565" stroke="#d9e2ef"/><text x="42" y="'+(py(p)+4)+'" text-anchor="end">'+p+'</text>').join('')+[-3,-2,-1,0,1,2,3].map(x=>'<text x="'+px(x)+'" y="275" text-anchor="middle">'+x+'</text>').join('')+'<path d="M55 '+py(r.threshold)+'H565" stroke="#b96532" stroke-dasharray="5 4"/>'+boundaryLine+'<path d="'+path+'" fill="none" stroke="#3866d9" stroke-width="3"/>'+points.map(x=>'<circle cx="'+px(x.x)+'" cy="'+py(x.y)+'" r="'+(x.train?5:7)+'" stroke="'+(x.y?'#188778':'#8a668e')+'" fill="'+(x.train?(x.y?'#188778':'#8a668e'):'#fff')+'"><title>'+x.id+' x='+x.x+' y='+x.y+' '+(x.train?'训练':'验证')+'</title></circle>').join('')+marks+'<text x="310" y="304" text-anchor="middle">输入特征 x</text><text x="57" y="24">p(y = 1 | x) · 实心 = 训练标签，空心 = 验证标签 · 橙圈 = 与 τ = 0.5 相比翻类</text></svg>';
}
function lossCurve(r){const h=r.history,max=Math.max(.01,...h.map(x=>Math.max(x.trainBce,x.validationBce))),px=s=>55+510*s/Math.max(1,r.steps),py=l=>225-175*l/max;const path=key=>h.map((x,i)=>(i?'L':'M')+px(x.step).toFixed(2)+' '+py(x[key]).toFixed(2)).join(' ');return '<svg viewBox="0 0 610 280" role="img" aria-label="当前训练运行的训练与验证平均BCE，不含正则"><title>平均 BCE 历史：蓝色训练，绿色验证</title><path d="M55 40V225H565" stroke="#a7b7cb" fill="none"/><text x="12" y="46">'+fmt(max,3)+'</text><text x="35" y="230">0</text><path d="'+path('trainBce')+'" fill="none" stroke="#3866d9" stroke-width="2"/><path d="'+path('validationBce')+'" fill="none" stroke="#188778" stroke-width="2"/>'+h.filter((_,i)=>i===0||i===h.length-1).map(x=>'<circle cx="'+px(x.step)+'" cy="'+py(x.trainBce)+'" r="4" fill="#3866d9"/>').join('')+'<text x="55" y="249">0步</text><text x="565" y="249" text-anchor="end">'+r.steps+'步</text><text x="300" y="273" text-anchor="middle">蓝：训练平均 BCE · 绿：验证平均 BCE</text></svg>';}
function renderProbe(){if(!state){$('lgProbeResult').textContent='先载入一份有效模型，再检查单样本。';return;}try{const a=probe(state.model,$('lgProbeX').value,$('lgProbeY').value);$('lgProbeResult').textContent='当前模型：wx = '+fmt(a.wx)+'，b = '+fmt(a.b)+'，z = '+fmt(a.z)+'；p = '+fmt(a.p)+'，标签 y = '+a.y+'；BCE = '+fmt(a.loss)+'，∂ℓ/∂z = '+fmt(a.dz)+'（仅做单次诊断，不参与训练）。';}catch(e){$('lgProbeResult').textContent=e.message;}}
function render(){
 $('lgCurrent').hidden=!state;$('lgStep').disabled=!state||!!state.stop;$('lgMany').disabled=!state||!!state.stop;
 if(!state){$('lgStatus').textContent='配置已变化，旧模型、曲线与诊断已失效。修正后请点击“载入初始模型”。';renderProbe();return;}
 let r;try{r=snapshot(state,$('lgThreshold').value);}catch(e){$('lgError').textContent=e.message;$('lgCurrent').hidden=true;controls(true);return;}
 $('lgStatus').textContent='已完成 '+r.steps+'步；w = '+fmt(r.model.w)+'，b = '+fmt(r.model.b)+'；'+(r.stop||'本轮训练可继续，最多 500 步。');
 $('lgSummary').innerHTML=table(['当前训练目标 J','训练平均 BCE','正则项 λw²/2','验证平均 BCE','训练准确率','验证准确率'],[[fmt(r.train.loss),fmt(r.train.bceMean),fmt(r.train.penalty),fmt(r.validation.bceMean),fmt(r.trainEval.accuracy),fmt(r.validation.accuracy)]])+'<p>归约方式：'+esc(r.config.reduction)+'；λ = '+fmt(r.config.lambda)+'（不惩罚截距）。准确率按当前阈值 τ = '+r.threshold+' 计算，BCE 与梯度不受 τ 影响；4 条验证样本仅做前向评估。</p>';
 $('lgCurve').innerHTML=curve(r);$('lgLossCurve').innerHTML=lossCurve(r);
 const bd=r.boundary;$('lgBoundary').textContent=bd.kind==='constant'?'w=0：所有 x 的预测概率恒为 '+fmt(bd.p)+'，当前全部判为 '+bd.pred+'，没有唯一分界点。':bd.kind==='outside'?'非零 w 对应的决策边界超出可表示范围，当前图内没有交点。':'p = τ 对应的决策边界 x_τ = '+fmt(bd.x)+'；当前判为 1 的范围是 x '+bd.direction+' '+fmt(bd.x)+(Math.abs(bd.x)>3?'（边界在图示范围之外）。':'。')+' 只有 τ = 0.5 时才正好对应 z = 0。';
 $('lgRows').innerHTML=table(['训练 ID','x','y','当前 z','当前 p','BCE','∂ℓ/∂z','对 g_w 的贡献','对 g_b 的贡献'],r.train.terms.map(x=>[x.id,x.x,x.y,fmt(x.z),fmt(x.p),fmt(x.loss),fmt(x.dz),fmt(x.dw),fmt(x.db)]));
 $('lgGradient').textContent='下一步将基于上表当前模型计算：g_w = Σ 贡献 + λw = '+fmt(r.train.gw)+'，g_b = Σ 贡献 = '+fmt(r.train.gb)+'。所有样本汇总完毕后同步更新 w 与 b。';
 const u=r.lastUpdate;$('lgUpdate').textContent=u?'刚完成第'+u.at+'步（使用更新前梯度）：w = '+fmt(u.old.w)+' − '+r.config.lr+' × ('+fmt(u.gw)+') = '+fmt(u.next.w)+'；b = '+fmt(u.old.b)+' − '+r.config.lr+' × ('+fmt(u.gb)+') = '+fmt(u.next.b)+'。目标 J：'+fmt(u.before)+' → '+fmt(u.after)+(u.increased?'（本步目标上升，请检查学习率和归约方式）。':'。'):'尚未更新；上表梯度对应当前初始模型。';
 $('lgValidation').innerHTML=table(['验证 ID','x','标签 y','当前 p','当前预测类','BCE'],r.validation.terms.map(x=>[x.id,x.x,x.y,fmt(x.p),x.pred,fmt(x.loss)]));
 $('lgScope').textContent=(r.config.dataset==='separable'&&r.config.lambda===0?'当前训练集严格可分且无正则：持续放大参数会让损失继续减小，不存在有限的最优参数。':'Sigmoid 输出的是模型对正类的概率估计，是否已校准需要用独立数据另行检验。');renderProbe();
}
function invalidate(){state=null;$('lgError').textContent='';try{config(read());}catch(e){$('lgError').textContent=e.message;}render();}
function load(){try{state=create(read());$('lgError').textContent='';render();}catch(e){state=null;$('lgError').textContent=e.message;render();}}
function update(n){if(!state)return;try{threshold($('lgThreshold').value);train(state,n);$('lgError').textContent='';render();}catch(e){$('lgError').textContent=e.message;}}
['lgW','lgB','lgRate','lgLambda'].forEach(id=>$(id).addEventListener('input',invalidate));['lgData','lgReduction'].forEach(id=>$(id).addEventListener('change',invalidate));
$('lgThreshold').addEventListener('input',()=>{$('lgError').textContent='';render();});['lgProbeX','lgProbeY'].forEach(id=>$(id).addEventListener('input',renderProbe));
$('lgLoad').addEventListener('click',load);$('lgStep').addEventListener('click',()=>update(1));$('lgMany').addEventListener('click',()=>update(20));
$('lgReset').addEventListener('click',()=>{fill(defaults());$('lgThreshold').value=.5;$('lgProbeX').value=1;$('lgProbeY').value=1;load();});
$('lgWrong').addEventListener('click',()=>{fill({...defaults(),w:-8});$('lgThreshold').value=.5;$('lgProbeX').value=1;$('lgProbeY').value=1;load();});
$('lgSeparable').addEventListener('click',()=>{fill({...defaults(),dataset:'separable',lambda:0});$('lgThreshold').value=.5;load();});
fill(defaults());$('lgThreshold').value=.5;$('lgProbeX').value=1;$('lgProbeY').value=1;render();
})(typeof globalThis!=='undefined'?globalThis:window);
