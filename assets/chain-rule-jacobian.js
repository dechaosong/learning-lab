(function(root){
'use strict';
const DEFAULTS=Object.freeze({a:'2',b:'-1',d1:'1',d2:'2',seed:'1'});
const STAGES=8,EPS=1e-4;
const clean=n=>n===0?0:n;
function finite(n){if(!Number.isFinite(n))throw Error('计算出现非有限数值，未生成结果');return clean(n);}
function number(raw,name='数值'){
  if(!['number','string'].includes(typeof raw))throw Error(name+'须为有限十进制数');
  const s=String(raw).trim();
  if(!s)throw Error(name+'不能为空');
  if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s))throw Error(name+'须为有限十进制数');
  const n=Number(s),nonzeroMantissa=/[1-9]/.test(s.split(/e/i)[0]);
  if(!Number.isFinite(n)||Math.abs(n)>10||(n!==0&&Math.abs(n)<1e-6)||(n===0&&nonzeroMantissa))throw Error(name+'须为0，或绝对值在0.000001至10之间；拒绝非零下溢');
  return clean(n);
}
function vector(v,n,name){if(!Array.isArray(v)||v.length!==n||v.some(x=>typeof x!=='number'||!Number.isFinite(x)))throw Error(name+'须有'+n+'个有限分量');return v;}
function matrix(m){if(!Array.isArray(m)||!m.length||!Array.isArray(m[0])||!m[0].length)throw Error('Jacobian须为非空矩形矩阵');const n=m[0].length;for(const row of m)vector(row,n,'Jacobian行');return m;}
function jvp(J,d){matrix(J);vector(d,J[0].length,'输入方向d');return J.map(row=>finite(row.reduce((s,x,k)=>finite(s+x*d[k]),0)));}
function vjp(J,c){matrix(J);vector(c,J.length,'输出余切c');return J[0].map((_,k)=>finite(J.reduce((s,row,j)=>finite(s+row[k]*c[j]),0)));}
// 中心差分只评价展开后的标量多项式，不读取局部Jacobian或反向结果。
function expandedScalar(a,b){return finite(.5*a*a*a*a+2*a*a*b+a*b*b+.5*b*b);}
function forwardValue(a,b){return [finite(a*b),finite(a+b),finite(a*a+b)];}
function config(raw={}){return Object.fromEntries(Object.keys(DEFAULTS).map(k=>[k,number(raw[k]===undefined?DEFAULTS[k]:raw[k],k)]));}
function difference(q){
  const x=[q.a,q.b];
  return x.map((v,k)=>{const h=EPS*Math.max(1,Math.abs(v)),lo=x.slice(),hi=x.slice();lo[k]-=h;hi[k]+=h;
    const left=finite(q.seed*expandedScalar(...lo)),right=finite(q.seed*expandedScalar(...hi));
    return {h,left,right,value:finite((right-left)/(2*h))};});
}
function analyze(raw={}){
  const q=config(raw),{a,b,seed}=q,d=[q.d1,q.d2],h=forwardValue(a,b);
  const F=finite(h[0]*h[1]+.5*h[2]*h[2]),objective=finite(seed*F);
  const J=[[b,a],[1,1],[finite(2*a),1]],outputJacobian=[h[1],h[0],h[2]];
  const tangent=jvp(J,d),cotangent=outputJacobian.map(n=>finite(seed*n));
  const contributions=J.map((row,j)=>row.map(n=>finite(cotangent[j]*n)));
  let acc=[0,0];const running=contributions.map(row=>{acc=acc.map((n,k)=>finite(n+row[k]));return acc.slice();});
  const gradient=vjp(J,cotangent),fd=difference(q),errors=fd.map((r,k)=>Math.abs(r.value-gradient[k]));
  const tolerances=gradient.map((n,k)=>1e-7+1e-6*Math.max(Math.abs(n),Math.abs(fd[k].value)));
  const directionRate=finite(cotangent.reduce((s,n,j)=>finite(s+n*tangent[j]),0));
  const dotRate=finite(gradient.reduce((s,n,k)=>finite(s+n*d[k]),0));
  const dt=EPS/Math.max(1,...d.map(Math.abs)),leftH=forwardValue(a-dt*d[0],b-dt*d[1]),rightH=forwardValue(a+dt*d[0],b+dt*d[1]);
  const tangentFD=rightH.map((n,j)=>finite((n-leftH[j])/(2*dt)));
  return {q,d,h,F,objective,J,outputJacobian,tangent,cotangent,contributions,running,gradient,fd,errors,tolerances,passed:errors.every((n,k)=>n<=tolerances[k]),directionRate,dotRate,tangentFD,dt};
}
function fault(r,mode){
  if(!r||!Array.isArray(r.contributions)||r.contributions.length!==3)throw Error('请先完成当前输入的计算');
  let acc=[0,0];const states=[];
  for(let j=0;j<3;j++){
    if(mode==='omit'&&j===2){states.push(acc.slice());continue;}
    if(mode==='overwrite')acc=r.contributions[j].slice();
    else if(mode==='correct'||mode==='omit')acc=acc.map((n,k)=>finite(n+r.contributions[j][k]));
    else throw Error('未知故障模式');
    states.push(acc.slice());
  }
  const errors=acc.map((n,k)=>Math.abs(n-r.fd[k].value));
  return {mode,gradient:acc,states,errors,passed:errors.every((n,k)=>n<=r.tolerances[k]),matchesCorrect:acc.every((n,k)=>n===r.gradient[k])};
}
function stageAfter(stage,action){if(!Number.isInteger(stage)||stage<0||stage>STAGES)throw Error('阶段须为0至8');if(action==='next')return Math.min(STAGES,stage+1);if(action==='previous')return Math.max(0,stage-1);if(action==='all')return STAGES;if(action==='invalidate')return 0;throw Error('未知阶段动作');}
const api={DEFAULTS,STAGES,EPS,number,jvp,vjp,expandedScalar,config,difference,analyze,fault,stageAfter};
root.ChainRuleJacobian=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof document==='undefined')return;
const $=id=>document.getElementById(id);if(!$('cjNext'))return;
const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);return e;};
const fmt=n=>n===0?'0':Math.abs(n)<1e-5||Math.abs(n)>=1e7?n.toExponential(6):String(Number(n.toFixed(8)));
const vec=v=>'['+v.map(fmt).join(', ')+']';
const ids={a:'cjA',b:'cjB',d1:'cjD1',d2:'cjD2',seed:'cjSeed'};
let result=null,stage=0;
function table(id,headers,rows,caption){const t=el('table');t.className='matrix-table';t.append(el('caption',caption));const head=el('thead'),tr=el('tr');headers.forEach(s=>{const c=el('th',s);c.setAttribute('scope','col');tr.append(c);});head.append(tr);t.append(head);const body=el('tbody');rows.forEach((row,j)=>{const tr=el('tr');if(['cjJacobian','cjPaths'].includes(id)&&j<stage-4)tr.setAttribute('style','border-left:5px solid '+pathColors[j]);row.forEach((s,k)=>{const td=el(k?'td':'th',s);if(!k)td.setAttribute('scope','row');tr.append(td);});body.append(tr);});t.append(body);$(id).replaceChildren(t);}
function clearFault(){$('cjFaultResult').hidden=true;$('cjFaultMessage').textContent='';}
function invalidate(message='输入已变更；旧前向、Jacobian、路径与校验已失效。'){
  result=null;stage=stageAfter(stage,'invalidate');$('cjResults').hidden=true;for(let i=1;i<=STAGES;i++)$('cjStage'+i).hidden=true;
  $('cjError').textContent='';$('cjStatus').textContent='0/8 · '+message;$('cjNext').disabled=false;$('cjPrev').disabled=true;$('cjFaultRun').disabled=true;
  $('cjGraph').replaceChildren();clearFault();
}
const pathColors=['#326b9d','#248776','#b66b37'];
function graph(r){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 760 290');svg.setAttribute('role','img');svg.setAttribute('aria-label','两输入经三个中间量到标量F的计算依赖；反向已累加'+Math.max(0,Math.min(3,stage-4))+'条路径');
  function node(tag,attrs,text){const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,v);if(text!==undefined)e.textContent=text;svg.append(e);return e;}
  const done=Math.max(0,Math.min(3,stage-4)),ys=[55,145,235];
  for(let j=0;j<3;j++){for(const y of [90,200])node('line',{x1:145,y1:y,x2:300,y2:ys[j],stroke:j<done?pathColors[j]:'#b9c8db','stroke-width':j<done?3:1.5});node('line',{x1:445,y1:ys[j],x2:595,y2:145,stroke:j<done?pathColors[j]:'#b9c8db','stroke-width':j<done?3:1.5});}
  function box(x,y,w,title,value,active){node('rect',{x,y:y-27,width:w,height:54,rx:9,fill:active?'#fff0e3':'#edf2fb',stroke:active?'#bc6a30':'#8da9d7'});node('text',{x:x+w/2,y:y-5,'text-anchor':'middle',fill:'#23364b'},title);node('text',{x:x+w/2,y:y+16,'text-anchor':'middle',fill:'#3866d9'},value);}
  box(25,90,120,'a',fmt(r.q.a),done>0);box(25,200,120,'b',fmt(r.q.b),done>0);
  ['h₁ = ab','h₂ = a+b','h₃ = a²+b'].forEach((s,j)=>box(300,ys[j],145,s,fmt(r.h[j]),j<done));box(595,145,140,'F = h₁h₂+½h₃²',fmt(r.F),stage>=4);
  $('cjGraph').replaceChildren(svg);
}
function render(){const r=result,q=r.q;
  $('cjResults').hidden=stage===0;for(let k=1;k<=STAGES;k++)$('cjStage'+k).hidden=stage<k;
  $('cjStatus').textContent=stage+'/8 · '+['准备计算','前向完成；还未求导','局部Jacobian已列出','向前传输入方向','向后传标量种子','已累加h₁路径','已累加h₁、h₂路径','三条路径已累加','独立差分已核对'][stage];
  $('cjNext').disabled=stage===STAGES;$('cjPrev').disabled=stage===0;$('cjFaultRun').disabled=stage<STAGES;
  graph(r);
  table('cjForward',['节点','定义与实际代入','前向值'],[['h₁','('+fmt(q.a)+')×('+fmt(q.b)+')',fmt(r.h[0])],['h₂',fmt(q.a)+' + ('+fmt(q.b)+')',fmt(r.h[1])],['h₃','('+fmt(q.a)+')² + ('+fmt(q.b)+')',fmt(r.h[2])],['F','('+fmt(r.h[0])+')×('+fmt(r.h[1])+') + ½×('+fmt(r.h[2])+')²',fmt(r.F)]],'同一次前向计算');
  if(stage>=2){table('cjJacobian',['输出行 / 输入列','∂/∂a','∂/∂b'],r.J.map((row,j)=>['h'+(j+1),...row.map(fmt)]),'J_h:(3,2) · 第j行是hⱼ对[a,b]的局部偏导');$('cjOutputJacobian').textContent='J_F:(1,3) = [h₂, h₁, h₃] = '+vec(r.outputJacobian)+'。行列约定一致；标量F的梯度列是J_Fᵀ。';}
  if(stage>=3){table('cjTangent',['输出分量','J的该行 · d','Jd','独立方向中心差分'],r.J.map((row,j)=>['h'+(j+1),row.map((n,k)=>'('+fmt(n)+')×('+fmt(r.d[k])+')').join(' + '),fmt(r.tangent[j]),fmt(r.tangentFD[j])]),'输入方向d:(2,)='+vec(r.d)+' → Jd:(3,)；它是h的方向变化率，不是∇ₓF');$('cjTangentNote').textContent='沿x+t·d，取Δt='+fmt(r.dt)+'，直接重算h(x±Δt·d)。d无须单位化；缩放d会缩放路径速度，零方向给出零变化率。';}
  if(stage>=4){$('cjCotangent').textContent='目标Φ=sF，当前s='+fmt(q.seed)+'，Φ='+fmt(r.objective)+'。从F收到标量种子s，传至h的余切c=s·J_Fᵀ='+vec(r.cotangent)+'，形状(3,)。'+(q.seed===0?' s=0是合法种子：整个Φ恒为0，所有反向贡献应为0；这会掩盖漏路径或覆盖错误。':' s固定，只缩放目标与反向敏感度，不改变前向h、F或J。');$('cjVjpShape').textContent='J_hᵀ:(2,3) × c:(3,1) → gₓ:(2,1)。本页数组简写gₓ:(2,)，顺序为[a,b]。行向量写法cᵀJ_h:(1,2)是同一VJP的转置。';}
  if(stage>=5){const n=Math.min(3,stage-4);table('cjPaths',['路径','上游余切cⱼ','局部行Jⱼ,:','旧值','本路增量 cⱼ·Jⱼ,:','新值 gₓ'],r.contributions.slice(0,n).map((row,j)=>['F → h'+(j+1)+' → [a,b]',fmt(r.cotangent[j]),vec(r.J[j]),vec(j?r.running[j-1]:[0,0]),vec(row),vec(r.running[j])]),'累加器从[0,0]开始；当前已处理'+n+'/3条路径');$('cjAccumulation').textContent=(n<3?'当前是部分和 ':'总反向结果 Jᵀc = ')+vec(r.running[n-1])+(n<3?'；尚不能当作完整梯度。':' = ∇ₓ(sF)，与输入[a,b]同形状。');}
  if(stage>=8){table('cjCheck',['输入坐标','反向结果','中心间隔 εₖ','Φ(x−εₖeₖ)','Φ(x+εₖeₖ)','中心差分','绝对误差 / 容差'],r.fd.map((v,k)=>[['a','b'][k],fmt(r.gradient[k]),fmt(v.h),fmt(v.left),fmt(v.right),fmt(v.value),fmt(r.errors[k])+' / '+fmt(r.tolerances[k])]),'差分直接对独立展开式 ½a⁴ + 2a²b + ab² + ½b² 求值，再乘固定 s（不读取反向结果）');$('cjCheckMessage').textContent=(r.passed?'两坐标在浮点容差内一致':'校验未在容差内一致')+'；容差 = 10⁻⁷ + 10⁻⁶ × max(|反向值|, |差分值|)。这是数值核对，不能证明所有输入都正确。';$('cjDuality').textContent='同一标量变化率：c·(Jd) = '+fmt(r.directionRate)+'；(Jᵀc)·d = '+fmt(r.dotRate)+'。两边是标量；Jd 本身仍有 3 项，Jᵀc 有 2 项。';}
}
function read(){return Object.fromEntries(Object.entries(ids).map(([k,id])=>[k,$(id).value]));}
function run(action){try{if(!result)result=analyze(read());stage=stageAfter(stage,action);$('cjError').textContent='';clearFault();render();}catch(e){invalidate('计算被拒绝，请修正输入。');$('cjError').textContent=e.message;}}
function load(kind){for(const[k,id]of Object.entries(ids))$(id).value=DEFAULTS[k];if(kind==='zero')$('cjSeed').value='0';if(kind==='cancel'){$('cjA').value='0';$('cjB').value='0';}$('cjFaultMode').value='omit';invalidate('已恢复'+(kind==='zero'?'零种子对照':kind==='cancel'?'零输入对照':'默认输入')+'，请逐步或完整计算。');}
Object.values(ids).forEach(id=>$(id).addEventListener('input',()=>invalidate()));
$('cjNext').addEventListener('click',()=>run('next'));$('cjAll').addEventListener('click',()=>run('all'));$('cjPrev').addEventListener('click',()=>{if(!result)return;stage=stageAfter(stage,'previous');clearFault();render();});
$('cjRewind').addEventListener('click',()=>invalidate('保留当前输入，已清除计算阶段。'));$('cjReset').addEventListener('click',()=>load('default'));$('cjZeroSeed').addEventListener('click',()=>{load('zero');run('all');});$('cjZeroInput').addEventListener('click',()=>{load('cancel');run('all');});
$('cjFaultMode').addEventListener('change',clearFault);$('cjFaultRun').addEventListener('click',()=>{if(!result||stage<STAGES)return;const f=fault(result,$('cjFaultMode').value);table('cjFaultTable',['处理次序','正确 += 累加器','当前模式累加器'],f.states.map((v,j)=>['h'+(j+1)+(f.mode==='omit'&&j===2?'（跳过）':''),vec(result.running[j]),vec(v)]),'同一次前向和同一组路径贡献，只改变累加操作');$('cjFaultMessage').textContent='当前结果'+vec(f.gradient)+'，正确结果'+vec(result.gradient)+'，二者shape均(2,)；'+(f.mode==='correct'?'当前模式保留全部路径，与正确累加一致。':f.matchesCorrect?'本输入下结果与正确累加重合，错误被当前数值掩盖。':'数值与正确累加不同。')+' 独立差分核对：'+(f.passed?'在当前容差内一致':'未通过')+'。'+(result.q.seed===0?'零种子会把全部贡献清为0，请恢复s=1再诊断。':f.mode==='overwrite'?'覆盖只保留最后h₃路径；默认b分量会巧合正确，仍须检查完整向量。':f.mode==='omit'?'漏掉h₃整条影响路径，合法形状不会替你找回贡献。':'正确模式保留三条贡献；累加与跨训练步不清零是两件事。');$('cjFaultResult').hidden=false;});
load('default');
})(typeof globalThis!=='undefined'?globalThis:this);
