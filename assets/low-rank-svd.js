(function(root){
  'use strict';
  const VERSION='m10-two-by-two-v1';
  const DEFAULT=[[3,1],[1,3]], PROJECTION_DEFAULT=[[2,4],[1,2]];
  function number(raw,name='数值',limit=100){
    if(!['string','number'].includes(typeof raw)||!String(raw).trim()||!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(String(raw).trim()))throw Error(name+'须为有限十进制数。');
    const value=Number(raw);
    if(!Number.isFinite(value)||Math.abs(value)>limit||(value===0&&/[1-9]/.test(String(raw).split(/[eE]/)[0]))||(value!==0&&Math.abs(value)<1e-100))throw Error(name+'绝对值须为 0 或 1e−100–'+limit+'。');
    return value;
  }
  function matrix(A,limit=100){
    if(!Array.isArray(A)||A.length!==2||A.some(r=>!Array.isArray(r)||r.length!==2||r.some(x=>typeof x!=='number'||!Number.isFinite(x)||Math.abs(x)>limit||(x!==0&&Math.abs(x)<1e-100))))throw Error('矩阵须为 2×2 有限实数，元素绝对值为 0 或 1e−100–'+limit+'。');
    return A.map(r=>r.slice());
  }
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
  const mv=(A,v)=>A.map(r=>dot(r,v));
  const transpose=A=>[[A[0][0],A[1][0]],[A[0][1],A[1][1]]];
  const mul=(A,B)=>A.map(r=>transpose(B).map(c=>dot(r,c)));
  const outer=(u,v)=>u.map(x=>v.map(y=>x*y));
  const squaredError=(A,B)=>A.reduce((s,r,i)=>s+r.reduce((t,x,j)=>t+(x-B[i][j])**2,0),0);
  const perp=v=>[-v[1],v[0]];
  const columns=(a,b)=>[[a[0],b[0]],[a[1],b[1]]];
  function tolerance(raw=1e-10){const t=number(raw,'相对秩容差',1);if(t<1e-14||t>.1)throw Error('相对秩容差范围为 1e−14–0.1。');return t;}
  function decompose(input,relativeTolerance=1e-10){
    const A=input.map(row=>row.slice()),rtol=tolerance(relativeTolerance),scale=Math.max(...A.flat().map(Math.abs));
    if(scale===0)return {A,U:[[1,0],[0,1]],V:[[1,0],[0,1]],VT:[[1,0],[0,1]],singular:[0,0],gram:[[0,0],[0,0]],eigenvalues:[0,0],rank:0,threshold:0,rtol,repeated:true,zero:true,determinant:0};
    // Scale before forming AᵀA. Its smaller eigenvalue is recovered via det(A),
    // avoiding cancellation in (trace-gap)/2. This is a bounded teaching solver.
    const N=A.map(r=>r.map(x=>x/scale)),G=mul(transpose(N),N),p=G[0][0],q=G[0][1],r=G[1][1];
    const gap=Math.hypot(p-r,2*q),trace=p+r,theta=.5*Math.atan2(2*q,p-r);
    const v1=[Math.cos(theta),Math.sin(theta)];
    if(v1[Math.abs(v1[0])>=Math.abs(v1[1])?0:1]<0){v1[0]*=-1;v1[1]*=-1;}
    const v2=perp(v1),av=mv(N,v1),s1=Math.hypot(...av),det=N[0][0]*N[1][1]-N[0][1]*N[1][0],s2=Math.abs(det)/s1;
    const u1=av.map(x=>x/s1),u2=perp(u1).map(x=>x*(det<0?-1:1)),U=columns(u1,u2),V=columns(v1,v2),singular=[s1*scale,s2*scale],threshold=rtol*singular[0];
    return {A,U,V,VT:transpose(V),singular,gram:G.map(row=>row.map(x=>x*scale*scale)),eigenvalues:singular.map(x=>x*x),rank:singular.filter(x=>x>threshold).length,threshold,rtol,repeated:gap<=64*Number.EPSILON*trace,zero:false,determinant:det*scale*scale};
  }
  function svd2(input,relativeTolerance=1e-10){return decompose(matrix(input),relativeTolerance);}
  function reconstruct(decomposition,k){
    if(!Number.isInteger(k)||k<0||k>2)throw Error('保留项数须为 0、1、2。');
    const {U,V,singular}=decomposition;
    const result=[[0,0],[0,0]];
    for(let j=0;j<k;j++)for(let a=0;a<2;a++)for(let b=0;b<2;b++)result[a][b]+=singular[j]*U[a][j]*V[b][j];
    return result;
  }
  function analyze(A,rtol=1e-10){const d=svd2(A,rtol);return {...d,approximations:[0,1,2].map(k=>{const approximation=reconstruct(d,k);return {k,matrix:approximation,squaredError:squaredError(d.A,approximation),tailSquared:d.singular.slice(k).reduce((s,x)=>s+x*x,0)};})};}
  function probe(d,x){if(!Array.isArray(x)||x.length!==2)throw Error('探针须为二维向量。');x=x.map((v,i)=>number(v,'x'+(i+1)));const rotated=mv(d.VT,x),scaled=rotated.map((v,i)=>v*d.singular[i]);return {x,rotated,scaled,result:mv(d.U,scaled),direct:mv(d.A,x)};}
  function projection(input,direction){const C=matrix(input);if(!Array.isArray(direction)||direction.length!==2)throw Error('方向须有两个坐标。');const q=direction.map((x,i)=>number(x,'q'+(i+1))),norm=Math.hypot(...q);if(norm===0)throw Error('零向量不能定义一维投影方向，请给 q 至少一个非零坐标。');const unit=q.map(x=>x/norm),P=outer(unit,unit),projected=mul(P,C),residual=C.map((r,i)=>r.map((x,j)=>x-projected[i][j])),best=analyze(C);return {C,q,unit,P,projected,residual,squaredError:squaredError(C,projected),coefficients:transpose(C).map(v=>dot(unit,v)),best:best.approximations[1],rank:best.rank};}
  function factorUpdate(b,f){if(!Array.isArray(b)||!Array.isArray(f)||b.length!==2||f.length!==2)throw Error('B、F 各需两个元素。');b=b.map(x=>number(x,'B'));f=f.map(x=>number(x,'F'));const update=outer(b,f),merged=update.map((r,i)=>r.map((x,j)=>x+(i===j?1:0)));return {b,f,update,merged,rank:decompose(update,1e-10).rank,mergedRank:decompose(merged,1e-10).rank,parameters:4};}
  const api={VERSION,DEFAULT,PROJECTION_DEFAULT,number,matrix,dot,mv,transpose,mul,outer,squaredError,svd2,reconstruct,analyze,probe,projection,factorUpdate};
  root.LowRankSVD=api;if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof document==='undefined')return;
  const $=id=>document.getElementById(id),fmt=x=>{if(x===0||Object.is(x,-0))return '0';return Math.abs(x)<1e-5||Math.abs(x)>=1e6?x.toExponential(6):String(+x.toFixed(6));},vec=v=>'['+v.map(fmt).join(', ')+']',mat=A=>'['+A.map(vec).join(', ')+']';
  let state=null,stage=0,pState=null,pStage=0;
  function text(id,value){$(id).textContent=value;}
  function readMatrix(prefix){return [0,1].map(i=>[0,1].map(j=>number($(prefix+i+j).value,prefix+'['+i+','+j+']')));}
  function writeMatrix(prefix,A){A.forEach((r,i)=>r.forEach((x,j)=>$(prefix+i+j).value=String(x)));}
  function toggle(prefix,count,step){for(let i=1;i<=count;i++)$(prefix+i).hidden=step<i;}
  function fail(id,fn){try{fn();text(id,'');}catch(e){text(id,e.message);}}
  function invalidate(){state=null;stage=0;toggle('lrPanel',4,0);$('lrView').hidden=true;$('lrComparison').hidden=true;['lrNext','lrAll','lrCompare'].forEach(id=>$(id).disabled=true);text('lrStatus','输入已改变；旧分解已隐藏，请应用矩阵。');text('lrError','');text('lrProbeResult','请先应用矩阵。');}
  function updateProbe(){if(!state)return;fail('lrProbeError',()=>{const p=probe(state,[$('lrX0').value,$('lrX1').value]);text('lrProbeResult','x='+vec(p.x)+' → Vᵀx='+vec(p.rotated)+' → ΣVᵀx='+vec(p.scaled)+' → UΣVᵀx='+vec(p.result)+'；直接 Ax='+vec(p.direct)+'。探针只做前向计算，未改变分解。');});}
  function renderPlot(){
    const svg=$('lrDrawing');svg.replaceChildren();const svgNS='http://www.w3.org/2000/svg';
    function add(tag,attrs,label){const n=document.createElementNS(svgNS,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,String(v)));if(label!==undefined)n.textContent=label;svg.append(n);return n;}
    function panel(cx,title,transform,colors){
      const sample=Array.from({length:97},(_,i)=>transform([Math.cos(i*2*Math.PI/96),Math.sin(i*2*Math.PI/96)]));
      const lim=Math.max(1,$('lrSameScale').checked?state.singular[0]:Math.max(...sample.flat().map(Math.abs)))*1.2,scale=110/lim,X=x=>cx+x*scale,Y=y=>150-y*scale;
      add('text',{x:cx,y:23,'text-anchor':'middle',class:'lr-plot-label'},title);
      add('line',{x1:cx-120,y1:150,x2:cx+120,y2:150,stroke:'#bccbdc'});add('line',{x1:cx,y1:30,x2:cx,y2:270,stroke:'#bccbdc'});
      add('polyline',{points:sample.map(v=>X(v[0])+','+Y(v[1])).join(' '),fill:'none',stroke:'#6b88c0','stroke-width':2});
      colors.forEach(([v,color,label])=>{const w=transform(v);add('line',{x1:cx,y1:150,x2:X(w[0]),y2:Y(w[1]),stroke:color,'stroke-width':3});add('circle',{cx:X(w[0]),cy:Y(w[1]),r:4,fill:color});add('text',{x:X(w[0])+6,y:Y(w[1])-7,fill:color},label);});
      add('text',{x:cx,y:296,'text-anchor':'middle',class:'lr-plot-note'},'每半轴范围 ±'+fmt(lim)+($('lrSameScale').checked?'；同尺度':'；两图各自缩放'));
    }
    const v1=[state.V[0][0],state.V[1][0]],v2=[state.V[0][1],state.V[1][1]];
    panel(165,'输入：单位圆与右方向 v',x=>x,[[v1,'#3866d9','v₁'],[v2,'#168d8a','v₂']]);
    panel(505,'输出：A 映射后的椭圆',x=>mv(state.A,x),[[v1,'#3866d9','Av₁'],[v2,'#168d8a','Av₂']]);
    $('lrView').hidden=false;
  }
  function render(){
    toggle('lrPanel',4,stage);text('lrStatus',stage+'/4 · '+['已应用；从第一阶段开始','把单位圆送进 A','从 AᵀA 找正交输入方向','拆成旋转/反射、缩放、旋转/反射','比较保留 0、1、2 项'][stage]);$('lrNext').disabled=stage===4;$('lrAll').disabled=stage===4;
    if(stage>=1){text('lrMap','A='+mat(state.A)+'；列向量 Ae₁='+vec([state.A[0][0],state.A[1][0]])+'，Ae₂='+vec([state.A[0][1],state.A[1][1]])+'。');renderPlot();}
    if(stage>=2){text('lrGram','AᵀA='+mat(state.gram)+'；特征值 λ='+vec(state.eigenvalues)+'。V='+mat(state.V)+'（每一列为 vᵢ）。');text('lrUniqueness',state.zero?'全零矩阵：任意正交输入/输出基都可用，本页选择单位基；没有唯一主方向。':state.repeated?'两奇异值在舍入精度内无法分离，不能据此声称唯一主方向；本页展示一组数值正交方向，精确重复时方向不唯一。':'本例奇异值可分离；每对 uᵢ、vᵢ 同时翻转符号不改变对应外积。');}
    if(stage>=3){text('lrFactors','U='+mat(state.U)+'；Σ=diag'+vec(state.singular)+'；Vᵀ='+mat(state.VT)+'。\nσᵢ=√λᵢ；非零项满足 Avᵢ=σᵢuᵢ。σᵢ=0 时不用除零，补选正交基。\n数值秩='+state.rank+'：只计 σᵢ>τ，τ=rtol×σ₁='+fmt(state.threshold)+'，rtol='+fmt(state.rtol)+'。数值秩是容差判断，不是代数证明。');}
    if(stage>=4){const k=Number($('lrKeep').value),r=state.approximations[k];
      $('lrResiduals').innerHTML='<table class="matrix-table"><caption>残差 A−Aₖ · 四项平方相加核对误差</caption><tbody>'+state.A.map((row,i)=>
        '<tr>'+row.map((v,j)=>{
          const error=v-r.matrix[i][j];
          return '<td style="background:'+(error<0?'#ffe6de':'#e4f3ef')+';color:#20354b">('+fmt(error)+')² = '+fmt(error**2)+'</td>';
        }).join('')+'</tr>').join('')+'</tbody></table>';
      text('lrReconstruction','保留 k='+k+' 项，Aₖ='+mat(r.matrix)+'；实际 Σ(A−Aₖ)²='+fmt(r.squaredError)+'；丢弃奇异值平方和='+fmt(r.tailSquared)+'；Frobenius 误差='+fmt(Math.sqrt(r.squaredError))+'。'+(state.zero?' 相对误差在 A=0 时为 0/0，未定义。':' 相对 Frobenius 误差='+fmt(Math.sqrt(r.squaredError/state.approximations[0].squaredError))+'。'));}
  }
  function compare(){if(!state)return;const s=state.approximations.map(r=>'k='+r.k+'：平方误差 '+fmt(r.squaredError)+'，丢弃谱能量 '+fmt(r.tailSquared)).join('；');text('lrComparison',s+'。这里的最优性只针对固定完整矩阵、秩至多 k、Frobenius 范数；不是推荐效果或任意训练目标的最优保证。');$('lrComparison').hidden=false;}
  function apply(){invalidate();fail('lrError',()=>{state=analyze(readMatrix('lrA'),$('lrTolerance').value);['lrNext','lrAll','lrCompare'].forEach(id=>$(id).disabled=false);render();updateProbe();});}
  const presets={default:DEFAULT,negative:[[0,-3],[2,0]],rank1:[[2,4],[1,2]],zero:[[0,0],[0,0]],repeated:[[0,-2],[2,0]],near:[[1,0],[0,1e-12]]};
  function loadPreset(){writeMatrix('lrA',presets[$('lrPreset').value]||DEFAULT);invalidate();}
  function invalidateP(){pState=null;pStage=0;toggle('lrPPanel',3,0);$('lrPComparison').hidden=true;['lrPNext','lrPAll','lrPCompare'].forEach(id=>$(id).disabled=true);text('lrPStatus','本实验输入已改变；请重新应用。主实验不受影响。');text('lrPError','');}
  function renderP(){toggle('lrPPanel',3,pStage);$('lrPNext').disabled=pStage===3;$('lrPAll').disabled=pStage===3;text('lrPStatus',pStage+'/3 · '+['已应用独立矩阵 C 与方向','方向单位化','逐列投影与残差','与最优秩1重构、因子更新对照'][pStage]);const p=pState.projection,f=pState.factor;
    if(pStage>=1)text('lrPDirection','C='+mat(p.C)+'；q='+vec(p.q)+' → q̂='+vec(p.unit)+'；q̂ᵀC='+vec(p.coefficients)+'（两个列投影系数）。');
    if(pStage>=2)text('lrPResult','P=q̂q̂ᵀ='+mat(p.P)+'；PC='+mat(p.projected)+'；残差 C−PC='+mat(p.residual)+'；平方 Frobenius 误差='+fmt(p.squaredError)+'。P²=P、Pᵀ=P（浮点容差内）。');
    if(pStage>=3){text('lrPBest','同一 C 的截断 SVD：C₁='+mat(p.best.matrix)+'，平方误差='+fmt(p.best.squaredError)+'。任取一个投影方向得到秩≤1，并不保证选中了最好的方向。');text('lrFactorResult','B='+vec(f.b)+'ᵀ（2×1），F='+vec(f.f)+'（1×2）；ΔW=BF='+mat(f.update)+'；数值秩 '+f.rank+'≤1。\nW₀=I₂，W₀+BF='+mat(f.merged)+'，数值秩='+f.mergedRank+'。本例因子共 4 个参数，原 2×2 也是 4 个，微型例没有参数节省。');}
  }
  function applyP(){invalidateP();fail('lrPError',()=>{pState={projection:projection(readMatrix('lrC'),[$('lrQ0').value,$('lrQ1').value]),factor:factorUpdate([$('lrB0').value,$('lrB1').value],[$('lrF0').value,$('lrF1').value])};['lrPNext','lrPAll','lrPCompare'].forEach(id=>$(id).disabled=false);renderP();});}
  $('lrApply').addEventListener('click',apply);$('lrNext').addEventListener('click',()=>{if(state&&stage<4){stage++;render();}});$('lrAll').addEventListener('click',()=>{if(state){stage=4;render();}});$('lrCompare').addEventListener('click',compare);
  $('lrPreset').addEventListener('change',loadPreset);['lrA00','lrA01','lrA10','lrA11','lrTolerance'].forEach(id=>$(id).addEventListener('input',invalidate));
  $('lrSameScale').addEventListener('change',()=>{if(state)renderPlot();});
  $('lrKeep').addEventListener('change',()=>{if(state)render();});['lrX0','lrX1'].forEach(id=>$(id).addEventListener('input',()=>{text('lrProbeResult','');text('lrProbeError','');updateProbe();}));
  $('lrReset').addEventListener('click',()=>{$('lrSameScale').checked=false;$('lrPreset').value='default';$('lrTolerance').value='1e-10';$('lrKeep').value='1';$('lrX0').value='1';$('lrX1').value='0';loadPreset();apply();});
  $('lrPApply').addEventListener('click',applyP);$('lrPNext').addEventListener('click',()=>{if(pState&&pStage<3){pStage++;renderP();}});$('lrPAll').addEventListener('click',()=>{if(pState){pStage=3;renderP();}});$('lrPCompare').addEventListener('click',()=>{if(!pState)return;const p=pState.projection; text('lrPComparison','当前方向平方误差 '+fmt(p.squaredError)+'；同矩阵最优秩≤1平方误差 '+fmt(p.best.squaredError)+'。把 q 改为 [2,1] 再应用：默认 C 可完整投影回来；改 q 不会改变 C，也不训练 B、F。');$('lrPComparison').hidden=false;});
  ['lrC00','lrC01','lrC10','lrC11','lrQ0','lrQ1','lrB0','lrB1','lrF0','lrF1'].forEach(id=>$(id).addEventListener('input',invalidateP));
  function resetP(){writeMatrix('lrC',PROJECTION_DEFAULT);['lrQ0','lrQ1','lrB0','lrB1','lrF0','lrF1'].forEach((id,i)=>$(id).value=String([1,0,2,1,1,2][i]));applyP();}
  $('lrPReset').addEventListener('click',resetP);loadPreset();apply();resetP();
})(typeof globalThis!=='undefined'?globalThis:this);
