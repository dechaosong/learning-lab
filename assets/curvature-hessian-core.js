(function(root){
  'use strict';
  const VERSION='m11-polynomial-geometry-v1', LIMIT=120, COORD_LIMIT=20, STOP=1e-10;
  const presets={
    rotated:{name:'旋转正定二次',dim:2,formula:'f(u,v)=½(5u²+8uv+5v²)',gradient:'[5u+4v,4u+5v]',hessian:'[[5,4],[4,5]]',point:[1,0],direction:[1,0],eta:.15,region:'整个ℝ²上H恒正定，特征值1、9；全局严格凸，原点是唯一全局极小。',remainder:'二次函数：R₂在精确算术下恒为0；显示残差仍受浮点舍入影响。'},
    ill:{name:'病态正定二次',dim:2,formula:'f(u,v)=½u²+50v²',gradient:'[u,100v]',hessian:'[[1,0],[0,100]]',point:[1,1],direction:[0,1],eta:.015,region:'整个ℝ²上H恒正定，特征值1、100；条件数100，梯度步需兼顾两种尺度。',remainder:'二次函数：R₂在精确算术下恒为0。'},
    saddle:{name:'不定二次',dim:2,formula:'f(u,v)=½(u²−v²)',gradient:'[u,−v]',hessian:'[[1,0],[0,−1]]',point:[1,2],direction:[0,1],eta:.15,region:'H在整个ℝ²不定，函数不凸；只有原点是驻点并为鞍点。[1,2]不是驻点，不能称其为鞍点。',remainder:'二次函数：R₂在精确算术下恒为0。'},
    well:{name:'非线性双井',dim:2,formula:'f(u,v)=¼u⁴−½u²+½v²',gradient:'[u³−u,v]',hessian:'[[3u²−1,0],[0,1]]',point:[1,0],direction:[1,0],eta:.15,region:'全域不凸：u=0有负曲率。各半平面u>1/√3、u<−1/√3上H正定；不能把二者的并集称凸区域。',remainder:'沿单位d：R₂=u·t³·d₁³+¼t⁴d₁⁴；在固定u、d附近为O(|t|³)，u=0时三次项恰好消失。'},
    flatmin:{name:'零特征值：极小',dim:2,formula:'f(u,v)=u⁴+½v²',gradient:'[4u³,v]',hessian:'[[12u²,0],[0,1]]',point:[0,0],direction:[1,0],eta:.15,region:'全域H半正定且函数凸；由u⁴+½v²≥0且仅原点取0，可独立证明原点严格全局极小。',remainder:'沿单位d：R₂=4u·t³·d₁³+t⁴d₁⁴；原点是t⁴d₁⁴。'},
    flatsaddle:{name:'零特征值：鞍点',dim:2,formula:'f(u,v)=−u⁴+½v²',gradient:'[−4u³,v]',hessian:'[[−12u²,0],[0,1]]',point:[0,0],direction:[1,0],eta:.15,region:'全域不凸；原点与前例同为g=0、H=diag(0,1)，沿u为负、沿v为正，所以是鞍点。',remainder:'沿单位d：R₂=−4u·t³·d₁³−t⁴d₁⁴；原点是−t⁴d₁⁴。'},
    cubic:{name:'一维：驻点非极值',dim:1,formula:'f(u)=u³',gradient:'[3u²]',hessian:'[[6u]]',point:[0],direction:[1],eta:.15,region:'全ℝ不凸；在[0,+∞)凸。原点g=H=0，但u³穿过0，既非局部极小也非局部极大。',remainder:'沿单位d（本例d=±1）：R₂=t³d₁³，精确代数恒等式。'}
  };
  function number(raw,name='数值',lo=-20,hi=20){
    if(!['number','string'].includes(typeof raw)||!String(raw).trim()||!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(String(raw).trim()))throw Error(name+'须为非空有限十进制数。');
    const value=Number(raw),mantissa=String(raw).split(/[eE]/)[0];
    if(!Number.isFinite(value)||value<lo||value>hi||(value===0&&/[1-9]/.test(mantissa))||(value!==0&&Math.abs(value)<1e-12))throw Error(name+'须在['+lo+','+hi+']，非零绝对值至少1e−12。');
    return value;
  }
  function preset(id){if(!Object.prototype.hasOwnProperty.call(presets,id))throw Error('未知函数。');return presets[id];}
  function vector(p,n,bound=Infinity){if(!Array.isArray(p)||p.length!==n||p.some(x=>!Number.isFinite(x)||Math.abs(x)>bound))throw Error('坐标维度或范围无效。');return p.slice();}
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0), norm=a=>Math.hypot(...a);
  function evaluate(id,p){
    const spec=preset(id);vector(p,spec.dim);const [u,v=0]=p;let f,g,H;
    if(id==='rotated'){f=(5*u*u+8*u*v+5*v*v)/2;g=[5*u+4*v,4*u+5*v];H=[[5,4],[4,5]];}
    if(id==='ill'){f=u*u/2+50*v*v;g=[u,100*v];H=[[1,0],[0,100]];}
    if(id==='saddle'){f=(u*u-v*v)/2;g=[u,-v];H=[[1,0],[0,-1]];}
    if(id==='well'){f=u**4/4-u*u/2+v*v/2;g=[u**3-u,v];H=[[3*u*u-1,0],[0,1]];}
    if(id==='flatmin'||id==='flatsaddle'){const s=id==='flatmin'?1:-1;f=s*u**4+v*v/2;g=[s*4*u**3,v];H=[[s*12*u*u,0],[0,1]];}
    if(id==='cubic'){f=u**3;g=[3*u*u];H=[[6*u]];}
    if(![f,...g,...H.flat()].every(Number.isFinite))throw Error('函数评价超出有限数值范围。');return {f,g,H};
  }
  function spectrum(H){
    if(H.length===1)return {values:[H[0][0]],vectors:[[1]],tolerance:1e-10*Math.max(1,Math.abs(H[0][0]))};
    const a=H[0][0],b=H[0][1],c=H[1][1],mid=(a+c)/2,r=Math.hypot((a-c)/2,b),theta=.5*Math.atan2(2*b,a-c);
    return {values:[mid-r,mid+r],vectors:[[-Math.sin(theta),Math.cos(theta)],[Math.cos(theta),Math.sin(theta)]],tolerance:1e-10*Math.max(1,Math.abs(mid-r),Math.abs(mid+r))};
  }
  function geometry(id,p){
    const e=evaluate(id,p),s=spectrum(e.H),tol=s.tolerance,positive=s.values.every(x=>x>tol),negative=s.values.every(x=>x< -tol),indefinite=s.values[0]< -tol&&s.values.at(-1)>tol,exactStationary=e.g.every(x=>x===0);
    const type=positive?'正定':negative?'负定':indefinite?'不定':'退化/近零特征值（容差判断）';
    let conclusion=exactStationary?(positive?'驻点：严格局部极小':negative?'驻点：严格局部极大':indefinite?'驻点：鞍点':'驻点：二阶判定不足，须查看高阶项'):'非驻点：不能套用驻点二阶判定';
    if(exactStationary&&id==='flatmin')conclusion+='；本例由非负分解另证严格极小';
    if(exactStationary&&id==='flatsaddle')conclusion+='；本例沿两轴符号相反，另证鞍点';
    if(exactStationary&&id==='cubic')conclusion+='；本例u³穿过0，另证非极值';
    return {...e,...s,type,conclusion,exactStationary,gradientNorm:norm(e.g)};
  }
  function remainder(id,p,d,t){const u=p[0],z=t*d[0];if(['rotated','ill','saddle'].includes(id))return 0;if(id==='well')return u*z**3+z**4/4;if(id==='flatmin')return 4*u*z**3+z**4;if(id==='flatsaddle')return -4*u*z**3-z**4;return z**3;}
  function probe(id,p,rawDirection,t=.5){
    const spec=preset(id);vector(p,spec.dim);const raw=vector(rawDirection,spec.dim,10),length=norm(raw);if(length===0)throw Error('零方向不能归一化；当前优化状态保持不变。');
    if(!Number.isFinite(t)||Math.abs(t)>2)throw Error('观察位移t须在[−2,2]。');
    const d=raw.map(x=>x/length),e=evaluate(id,p),slope=dot(e.g,d),curvature=dot(d,e.H.map(row=>dot(row,d)));
    function sample(z){const x=p.map((x,i)=>x+z*d[i]),actual=evaluate(id,x).f,first=e.f+z*slope,second=first+z*z*curvature/2;return {t:z,x,actual,first,second,error1:actual-first,error2:actual-second,algebraicRemainder:remainder(id,p,d,z)};}
    const radius=Math.max(.25,Math.abs(t)),samples=Array.from({length:101},(_,i)=>sample(-radius+2*radius*i/100));
    return {p:p.slice(),raw,d,length,t,f:e.f,slope,curvature,at:sample(t),samples,halving:[t,t/2,t/4,t/8].map(sample),radius};
  }
  // Partial-pivot elimination solves the actual (H+μI)p=-g system; no inverse is formed.
  function solve(A,b){
    const n=b.length;if(![1,2].includes(n)||A.length!==n||A.some(r=>r.length!==n)||![...A.flat(),...b].every(Number.isFinite))throw Error('线性系统维度无效。');
    const a=A.map((r,i)=>[...r,b[i]]),scale=Math.max(...A.flat().map(Math.abs)),threshold=1e-12*Math.max(1,scale);
    for(let k=0;k<n;k++){let pivot=k;for(let i=k+1;i<n;i++)if(Math.abs(a[i][k])>Math.abs(a[pivot][k]))pivot=i;if(Math.abs(a[pivot][k])<=threshold)return {ok:false,reason:'线性系统奇异或在数值阈值内近奇异，拒绝Newton步。',threshold};[a[k],a[pivot]]=[a[pivot],a[k]];for(let i=k+1;i<n;i++){const m=a[i][k]/a[k][k];for(let j=k;j<=n;j++)a[i][j]-=m*a[k][j];}}
    const x=Array(n).fill(0);for(let i=n-1;i>=0;i--){x[i]=(a[i][n]-a[i].slice(i+1,n).reduce((s,v,j)=>s+v*x[i+1+j],0))/a[i][i];}
    const residual=norm(A.map((r,i)=>dot(r,x)-b[i]));return {ok:x.every(Number.isFinite),x,residual,threshold};
  }
  function config(input={}){
    const id=input.id||'rotated',spec=preset(id),point=vector(input.point||spec.point,spec.dim,COORD_LIMIT),eta=number(input.eta??spec.eta,'步长η',1e-6,1),mu=number(input.mu??0,'阻尼μ',0,200),method=input.method||'gradient';if(!['gradient','newton'].includes(method))throw Error('未知更新方法。');return {id,point,eta,mu,method};
  }
  function create(input={}){const c=config(input),e=evaluate(c.id,c.point);return {config:c,point:c.point.slice(),steps:0,history:[{k:0,point:c.point.slice(),f:e.f}],status:'ready',message:'已应用配置，起点已真实评价。'};}
  function candidate(state){
    const c=state.config,e=evaluate(c.id,state.point),gn=norm(e.g);let direction=e.g.map(x=>-x),linear=null;
    if(c.method==='newton'){
      const A=e.H.map((r,i)=>r.map((v,j)=>v+(i===j?c.mu:0)));linear=solve(A,e.g.map(x=>-x));if(!linear.ok)return {ok:false,reason:linear.reason,e,linear};direction=linear.x;
    }
    if(gn<=STOP)return {ok:false,reason:'梯度范数≤1e−10，按数值停止阈值暂停；这不是极小值证明。',e,linear};
    const directional=dot(e.g,direction);if(c.method==='newton'&&directional>=0)return {ok:false,reason:'g·p='+directional+'≥0：Newton候选不是严格下降方向，本实验拒绝应用。',e,linear,direction,directional};
    const next=state.point.map((x,i)=>x+c.eta*direction[i]);if(!next.every(x=>Number.isFinite(x)&&Math.abs(x)<=COORD_LIMIT))return {ok:false,reason:'候选超出本实验|坐标|≤20的数值安全范围，旧状态保留；这不是数学定义域。',e,linear,direction,directional,next};
    const after=evaluate(c.id,next).f;if(Math.abs(after)>1e8)return {ok:false,reason:'候选函数值超过数值安全上限，旧状态保留。',e,linear};
    return {ok:true,e,direction,directional,next,after,change:after-e.f,first:e.f+c.eta*directional,second:e.f+c.eta*directional+c.eta*c.eta*dot(direction,e.H.map(r=>dot(r,direction)))/2,linear};
  }
  function step(state){
    if(state.status!=='ready')return state;
    if(state.steps>=LIMIT)return {...state,status:'limit',message:'达到120步上限；重新应用或恢复默认可重置。'};
    const next=candidate(state);if(!next.ok)return {...state,status:'stopped',message:next.reason,last:next};
    const k=state.steps+1;return {...state,point:next.next.slice(),steps:k,history:[...state.history,{k,point:next.next.slice(),f:next.after}],last:next,status:k>=LIMIT?'limit':'ready',message:'第'+k+'步已应用，Δf='+next.change+(next.change>0?'；真实函数上升，固定步长没有下降保证。':'；请结合真实值和局部近似判断。')};
  }
  function run(state,count=10){if(!Number.isInteger(count)||count<1||count>LIMIT)throw Error('批量步数须为1–120的整数。');let s=state;for(let i=0;i<count&&s.status==='ready';i++)s=step(s);return s;}
  const api={VERSION,LIMIT,COORD_LIMIT,STOP,presets,number,preset,evaluate,spectrum,geometry,probe,solve,config,create,candidate,step,run,dot,norm};
  if(typeof module==='object'&&module.exports)module.exports=api;root.CurvatureHessian=api;
})(typeof globalThis!=='undefined'?globalThis:this);
