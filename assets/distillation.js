(function(root){
'use strict';
if(typeof document==='undefined')return;
const C=root.Distillation,$=id=>document.getElementById(id),esc=root.Lesson.escape;
const f=x=>Object.is(x,-0)?'−0':x===0?'0':Math.abs(x)<1e-5||Math.abs(x)>=1e5?x.toExponential(8):Number(x.toPrecision(10)).toString();
const vec=xs=>'['+xs.map(f).join(', ')+']',pct=x=>f(100*x)+'%',unit=c=>c.unit==='bits'?'bit':'nat';
const kl=x=>f(x)+(Math.abs(x)<1e-12?'（浮点舍入量级，不据此证明精确相等）':'');
function table(head,rows){return '<table><thead><tr>'+head.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';}
function error(id,e){$(id).textContent=e?e.message||String(e):'';}
let handStep=0,handResult=null;
function invalidateHand(){$('ddHandResults').hidden=true;handStep=0;handResult=null;$('ddHandStatus').textContent='输入已修改，旧结果已清除；请重新计算。';error('ddHandError','');}
function renderHand(){const r=handResult,T=r.p.T,u=$('ddHandUnit').value==='bits'?'bit':'nat';$('ddHandResults').hidden=false;for(let i=1;i<=4;i++)$('ddHandStage'+i).hidden=handStep<i;
 $('ddHandRows').innerHTML=table(['类别','教师 logit','教师 logit / T','p_T','学生 logit','q_T','log q_T'],['A','B','C'].map((k,i)=>[k,f(r.p.z[i]),f(r.p.z[i]/T),f(r.p.p[i])+(r.p.underflow[i]?'（指数下溢，数学>0）':''),f(r.q.z[i]),f(r.q.p[i])+(r.q.underflow[i]?'（指数下溢，数学>0）':''),f(r.q.logp[i])]));
 $('ddHandTerms').textContent='H(p_T) = '+f(r.soft.h)+' '+u+'；CE(p_T,q_T)='+f(r.soft.ce)+' '+u+'；KL(p_T ∥ q_T) = '+kl(r.soft.kl)+' '+u+'；CE − H − KL = '+f(r.soft.residual)+'（浮点残差）。';
 $('ddHandGradient').textContent='T² = '+f(T*T)+'；T²KL = '+kl(r.softLoss)+' '+u+'；∂(T²KL)/∂z_student = T(q_T − p_T) × 单位换算因子 = '+vec(r.gradient)+'；在 x = 0 处特征 φ = [1, 0]，因此这也是三个偏置项的单样本梯度（斜率梯度均为 0）。';
 const next=r.q.z.map((z,i)=>z-.15*r.gradient[i]),after=C.point(r.p.z,next,1,{...C.DEFAULT,temperature:T,unit:$('ddHandUnit').value,mode:'soft'});
 $('ddHandUpdate').textContent='仅用 x = 0 这一条样本、T = '+f(T)+'、学习率 η = 0.15 更新一步：新 logits = '+vec(next)+'；更新后 T²KL = '+kl(after.softLoss)+' '+u+'。下方训练台会对全部选中训练样本的梯度求平均。';
 $('ddHandStatus').textContent='已揭示 '+handStep+'/4 步；T = '+f(T)+'；教师固定为 curved-v1 在 x = 0 处的输出（真实标签 B）。';
}
function handRun(all){try{if(!handResult)handResult=C.hand($('ddHandT').value,[0,1,2].map(i=>$('ddHandZ'+i).value),$('ddHandUnit').value);handStep=all?4:Math.min(handStep+1,4);error('ddHandError','');renderHand();}catch(e){invalidateHand();error('ddHandError',e);}}
['ddHandT','ddHandZ0','ddHandZ1','ddHandZ2','ddHandUnit'].forEach(id=>['input','change'].forEach(event=>$(id).addEventListener(event,invalidateHand)));
$('ddHandNext').addEventListener('click',()=>handRun(false));$('ddHandAll').addEventListener('click',()=>handRun(true));
$('ddHandReset').addEventListener('click',()=>{$('ddHandT').value='2';$('ddHandUnit').value='nats';[0,1,2].forEach(i=>$('ddHandZ'+i).value='0');invalidateHand();handRun(true);});
$('ddHandExtreme').addEventListener('click',()=>{$('ddHandT').value='2';$('ddHandUnit').value='nats';[1000,0,-1000].forEach((x,i)=>$('ddHandZ'+i).value=String(x));invalidateHand();handRun(true);});
$('ddHandNear').addEventListener('click',()=>{$('ddHandT').value='2';$('ddHandUnit').value='nats';[0,Math.log(4)+1e-10,0].forEach((x,i)=>$('ddHandZ'+i).value=String(x));invalidateHand();handRun(true);});
const fields={teacher:'ddTeacher',coverage:'ddCoverage',capacity:'ddCapacity',mode:'ddMode',term:'ddTerm',temperature:'ddT',alpha:'ddAlpha',rate:'ddRate',unit:'ddUnit'};
let state=null,dirty=false;
function getConfig(){return C.config(Object.fromEntries(Object.entries(fields).map(([k,id])=>[k,$(id).value])));}
function getInitial(c){const rows=$('ddInitial').value.trim().split(';').map(row=>row.split(',').map(x=>x.trim()));return C.weights(rows,c.capacity);}
function buttons(){for(const id of ['ddStep','ddBatch','ddCompare'])$(id).disabled=dirty||!state||(id!=='ddCompare'&&state.steps>=C.MAX_STEPS);}
function invalidate(){dirty=true;$('ddTrainResults').hidden=true;$('ddCompareOutput').textContent='';$('ddProbeOutput').textContent='';error('ddTrainError','');$('ddTrainStatus').textContent='训练配置已修改，旧结果已失效；请点击“应用并重置”开始新实验。';buttons();}
function chart(history,key,label,range){const W=800,H=260,L=70,R=18,top=24,bottom=48,values=history.map(h=>key(h));let lo=range?range[0]:Math.min(0,...values),hi=range?range[1]:Math.max(...values);if(hi===lo)hi=lo+1;const xx=n=>L+n/C.MAX_STEPS*(W-L-R),yy=v=>top+(hi-v)/(hi-lo)*(H-top-bottom),points=history.map((h,i)=>f(xx(h.step))+','+f(yy(values[i]))).join(' ');return '<svg viewBox="0 0 800 260" role="img" aria-label="'+esc(label)+'"><rect width="800" height="260" fill="#f7fafc"/><path d="M70 24V212H782" stroke="#7389a1" fill="none"/><text x="12" y="20" font-size="12">'+esc(label)+'</text><text x="4" y="45" font-size="12">'+esc(f(hi))+'</text><text x="8" y="212" font-size="12">'+esc(f(lo))+'</text><text x="70" y="238" font-size="12">0</text><text x="625" y="238" font-size="12">SGD 步数（0–240）</text><polyline points="'+points+'" fill="none" stroke="#168b83" stroke-width="2.5"/>'+history.map((h,i)=>'<circle cx="'+f(xx(h.step))+'" cy="'+f(yy(values[i]))+'" r="2" fill="#168b83"/>').join('')+'</svg>';}
function render(){const c=state.config,v=state.current,t=v.train,h=v.holdout,u=unit(c);$('ddTrainResults').hidden=false;error('ddTrainError','');$('ddTrainStatus').textContent='已执行 '+state.steps+'/240 步（单次最多推进 20 步，重置可重新计数）。';
 $('ddIdentity').textContent='教师 '+state.teacherId+'（固定 W = '+JSON.stringify(C.TEACHERS[c.teacher].weights)+'）；学生 W 形状 [3, '+state.W[0].length+']，共 '+state.W.flat().length+'参数；训练N='+t.n+'，固定留出 N = 6；T = '+f(c.temperature)+'；有效 α = '+f(c.mode==='hard'?0:c.mode==='soft'?1:c.alpha)+'；'+c.mode+' / '+c.term+'；按类求和、按样本平均，单位 '+u+'。初始 W = '+JSON.stringify(state.initial)+'。';
 $('ddMetrics').textContent='训练总损失 = '+f(t.loss)+' '+u+'；未乘 T² 的训练 soft CE = '+f(t.softCE)+'、教师熵 H = '+f(t.entropy)+'、KL = '+kl(t.softKL)+'；留出集 KL (T = 1) = '+kl(h.kl1)+' '+u+'；留出真实标签准确率 = '+pct(h.accuracy)+'；留出教师 Top-1 一致率 = '+pct(h.agreement)+'；教师自身留出准确率 = '+pct(h.teacherAccuracy)+'（准确率与一致率均按 T = 1 计算）。';
 const grad=C.objective(state.W,c).gradient;$('ddParameters').innerHTML=table(['类别','学生参数 W 行','当前全批梯度行','对应特征'],state.W.map((row,k)=>[['A','B','C'][k],vec(row),vec(grad[k]),c.capacity==='linear'?'[1, x]':'[1, x, x²]']));
 $('ddData').innerHTML=table(['划分 / 编号','x','真实标签 y','教师 logits','p_T','学生 logits','q_T','学生 Top-1','预测正确?'],[...t.details.map(r=>({...r,split:'训练'})),...h.details.map(r=>({...r,split:'留出'}))].map(r=>[r.split+' / '+r.id,f(r.x),['A','B','C'][r.y],vec(r.teacherZ),vec(r.calc.p.p),vec(r.z),vec(r.calc.q.p),['A','B','C'][r.pred],r.pred===r.y?'是':'否']));
 $('ddLossCurve').innerHTML=chart(state.history,h=>h.train.loss,'训练总损失（'+u+'）');$('ddQualityCurve').innerHTML=chart(state.history,h=>h.holdout.accuracy,'留出集真实标签准确率',[0,1]);
 $('ddHistory').innerHTML=table(['步数','训练总损失 ('+u+')','训练 soft CE ('+u+')','训练 soft KL ('+u+')','留出 KL (T=1, '+u+')','留出准确率','留出教师一致率'],state.history.map(r=>[String(r.step),f(r.train.loss),f(r.train.softCE),kl(r.train.softKL),kl(r.holdout.kl1),pct(r.holdout.accuracy),pct(r.holdout.agreement)]));buttons();}
function apply(){try{const c=getConfig(),initial=getInitial(c),candidate=C.create(c,initial);state=candidate;dirty=false;$('ddCompareOutput').textContent='';$('ddProbeOutput').textContent='';render();}catch(e){invalidate();error('ddTrainError',e);}}
function run(n){if(dirty||!state)return;try{const candidate=C.advance(state,n);state=candidate;render();$('ddProbeOutput').textContent='';}catch(e){error('ddTrainError',new Error(e.message+'；整批不提交参数、步数或曲线。'));}}
Object.values(fields).concat('ddInitial').forEach(id=>['input','change'].forEach(event=>$(id).addEventListener(event,invalidate)));
$('ddCapacity').addEventListener('change',()=>{const d=$('ddCapacity').value==='linear'?2:3;$('ddInitial').value=Array.from({length:3},()=>Array(d).fill('0').join(',')).join(';');});
$('ddApply').addEventListener('click',apply);$('ddStep').addEventListener('click',()=>run(1));$('ddBatch').addEventListener('click',()=>run(20));
$('ddReset').addEventListener('click',()=>{for(const [k,id] of Object.entries(fields))$(id).value=String(C.DEFAULT[k]);$('ddInitial').value='0,0;0,0;0,0';apply();});
$('ddCompare').addEventListener('click',()=>{if(dirty||!state)return;try{const rows=C.compare(state.config,20,state.initial);$('ddCompareOutput').textContent=rows.map(r=>{const s=r.state;return r.mode+'：0→20步损失 '+f(s.history[0].train.loss)+' → '+f(s.current.train.loss)+' '+unit(s.config)+'，留出准确率 '+pct(s.current.holdout.accuracy)+'，留出 KL (T=1) '+kl(s.current.holdout.kl1);}).join('；')+'。三组共用同一初始权重、数据与步数；不同损失函数基准不同，请对比同一定义下的留出准确率与 KL。此对照不影响上方主训练状态。';}catch(e){error('ddTrainError',e);}});
$('ddBadTeacher').addEventListener('click',()=>{$('ddTeacher').value='biased';$('ddCoverage').value='full';$('ddMode').value='soft';$('ddTerm').value='kl';$('ddCapacity').value='linear';$('ddInitial').value='0,0;0,0;0,0';$('ddT').value='2';$('ddRate').value='.15';$('ddUnit').value='nats';apply();});
$('ddNarrow').addEventListener('click',()=>{for(const [k,id] of Object.entries(fields))$(id).value=String(C.DEFAULT[k]);$('ddInitial').value='0,0;0,0;0,0';$('ddCoverage').value='left';invalidate();apply();});
$('ddProbeX').addEventListener('input',()=>{$('ddProbeOutput').textContent='探针已编辑，点击计算；训练状态未改变。';});
$('ddProbe').addEventListener('click',()=>{try{if(dirty||!state)throw Error('请先应用有效训练配置');const r=C.probe($('ddProbeX').value,state).details[0];$('ddProbeOutput').textContent='单点探针 x = '+f(r.x)+'，真实标签 = '+['A','B','C'][r.y]+'；教师 logits = '+vec(r.teacherZ)+'，学生 logits = '+vec(r.z)+'；p_T = '+vec(r.calc.p.p)+'，q_T = '+vec(r.calc.q.p)+'；KL(T) = '+kl(r.calc.soft.kl)+' '+unit(state.config)+'（仅前向查看，不追加训练也不改动留出集）。';}catch(e){$('ddProbeOutput').textContent=e.message;}});
invalidateHand();$('ddHandStatus').textContent='默认手算已就绪，点击“揭示下一步”从 logits 算出两个概率分布。';apply();
})(typeof globalThis!=='undefined'?globalThis:this);
