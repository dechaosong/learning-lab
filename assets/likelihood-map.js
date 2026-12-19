(function(root){
  'use strict';
  if(typeof document==='undefined')return;
  const C=root.LikelihoodMap,$=id=>document.getElementById(id),inputIds=['lmS','lmF','lmAlpha','lmBeta'];
  let frozen=null,stage=0;
  // Exact shortest-roundtrip θ text distinguishes representable interior points
  // from exact endpoints; ordinary quantities get an explicit approximation.
  function scalar(x){if(x===null)return '未定义';if(x===Infinity)return '+∞';if(x===-Infinity)return '−∞';if(x===0)return '0';return '≈'+Number(x.toPrecision(10)).toString();}
  function likelihood(p){return scalar(p.likelihood)+(p.underflow?'（浮点下溢，数学似然仍为正）':'');}
  function density(x){return x===Infinity?'+∞（该端密度无界）':scalar(x);}
  function position(m){
    if(m.kind==='uniform')return '[0,1]处处并列（密度1）';
    if(m.kind==='unbounded')return m.sides.map(x=>'θ→'+x).join('、')+' 时密度无界；无唯一有限MAP';
    if(m.kind==='boundary')return 'θ='+m.value+'（有限边界峰）';
    if(m.roundedToBoundary)return '唯一内部峰：θ'+(m.value===1?'≈1，1−θ':'≈0，θ')+'='+String(m.value===1?m.distanceTo1:m.distanceTo0)+'；位置的Double舍入落在端点，仍非精确端点';
    return '唯一内部峰：θ='+String(m.value)+'；1−θ='+String(m.distanceTo1);
  }
  function clearProbe(){ if(frozen)$('lmCurve').innerHTML=plot(frozen); $('lmProbeResult').hidden=true;$('lmProbeResult').textContent='';$('lmProbeError').textContent=''; }
  function invalidate(){frozen=null;stage=0;$('lmResults').hidden=true;$('lmError').textContent='';$('lmStatus').textContent='0/4 · 输入尚未锁定或已被修改，请重新揭示；旧结果与探针已清空。';clearProbe();}
  function read(){return {s:$('lmS').value,f:$('lmF').value,alpha:$('lmAlpha').value,beta:$('lmBeta').value};}
  function plot(q,probe){
    const points=C.curve(q);
    function panel(low,high,title){
      const x=t=>50+660*(t-low)/(high-low);
      const visible=t=>t!==null&&t>=low&&t<=high;
      const line=points.filter(p=>visible(p.theta))
        .map(p=>x(p.theta)+','+(225-180*p.relative)).join(' ');
      const peak=q.mle.value;
      return `<svg viewBox="0 0 760 274" role="img" aria-label="${title}，相对似然峰高为1">
        <text x="50" y="24">${title} · 峰高 1 · 绿线为唯一 MLE · 橙圈为探针</text>
        <path d="M50 45V225H710" fill="none" stroke="#65788c"/>
        <path d="M50 45H710" stroke="#d2dce8" stroke-dasharray="4 4"/>
        <polyline points="${line}" fill="none" stroke="#3866d9" stroke-width="3"/>
        ${visible(peak)?`<path d="M${x(peak)} 35V225" stroke="#188778" stroke-dasharray="5 4"/><circle cx="${x(peak)}" cy="45" r="5" fill="#188778"/>`:''}
        ${probe&&visible(probe.theta)?`<circle cx="${x(probe.theta)}" cy="${225-180*probe.relative}" r="7" stroke="#c25919" fill="none" stroke-width="3"/>`:''}
        <text x="12" y="49">1</text><text x="12" y="230">0</text>
        <text x="50" y="249">${low}</text><text x="380" y="249" text-anchor="middle">参数 θ</text>
        <text x="710" y="249" text-anchor="end">${high}</text></svg>`;
    }
    let html=panel(0,1,'相对似然');
    if(q.mle.kind==='boundary'&&q.n>12){
      const width=12/q.n;
      html+=q.mle.value===1?panel(1-width,1,'右端放大'):panel(0,width,'左端放大');
    }
    return html;
  }
  function render(){const q=frozen,{s,f,alpha,beta}=q.input,best=C.probe(q,q.mle.value===null?.5:q.mle.value);$('lmResults').hidden=false;for(let i=1;i<=4;i++)$('lmStage'+i).hidden=i>stage;
    $('lmFrozen').textContent='当前输入：s = '+s+'、f = '+f+'、n = '+q.n+'；先验 Beta('+alpha+', '+beta+')。'+(s===3&&f===1?'对应正文默认记录 D = (1, 1, 1, 0)。':'这里按固定顺序记录的充分计数计算似然，不额外乘组合数。');
    $('lmLikelihood').textContent='L(θ; D) = θ^'+s+'(1−θ)^'+f+'；log L = '+s+' ln θ + '+f+' ln(1−θ)。计数为 0 的项直接取 0，空数据乘积取 1。';
    $('lmMLE').textContent='MLE：'+(q.mle.kind==='tied'?'[0, 1] 全部并列':String(q.mle.value)+(q.mle.kind==='boundary'?'（精确边界）':'（内部解析解）'))+'；最大logL='+scalar(q.bestLogLikelihood)+'，最大L='+likelihood(best)+'；sum NLL='+scalar(q.sumNLL)+' nat，mean NLL='+scalar(q.meanNLL)+(q.n?' nat/条。':'（n = 0，无法除以 0）。');
    $('lmCurve').innerHTML=plot(q);
    const values=[...new Set([0,.25,.5,.75,1,...(q.mle.value===null?[]:[q.mle.value])])].sort((a,b)=>a-b);
    $('lmRows').innerHTML='<table class="matrix-table"><caption>固定顺序数据的似然与连续参数 θ 的密度（两者含义不同，不能直接相加比较）</caption><thead><tr><th>θ（双精度）</th><th>似然 L</th><th>对数似然 log L</th><th>先验密度</th><th>后验密度</th></tr></thead><tbody>'+values.map(theta=>{const p=C.probe(q,theta);return '<tr><th>'+String(theta)+'</th><td>'+likelihood(p)+'</td><td>'+scalar(p.logL)+'</td><td>'+density(p.priorDensity)+'</td><td>'+density(p.posteriorDensity)+'</td></tr>';}).join('')+'</tbody></table>';
    $('lmPosterior').textContent='后验分布为 Beta(a, b)，其中 a = s + α = '+String(q.a)+'，b = f + β = '+String(q.b)+'；对应指数 u = s + (α − 1) = '+String(q.u)+'，v = f + (β − 1) = '+String(q.v)+'，归一化对数常数 log B(a, b) = '+scalar(q.logBeta)+'。边界与峰的分类严格依据 u、v 的正负号。';
    $('lmMAP').textContent='θ 坐标 MAP：'+position(q.map)+'。峰密度='+density(q.map.density)+'；后验均值 E[θ|D] = '+scalar(q.posteriorMean)+'。'+(q.map.kind==='interior'&&q.map.roundedToBoundary?' 峰密度直接用对数坐标 log θ 与 log(1−θ) 计算，不把舍入后的位置误判为端点。':'');
    $('lmPrediction').textContent='在同一独立 Bernoulli 模型下，下一次观测为 1 的后验预测概率 P(y新 = 1 | D) = E[θ|D] = '+scalar(q.predictive)+'。若改在 z = logit(θ) 坐标下求后验密度峰，映回原坐标得 θ = '+String(q.logitMode.value)+'（z = '+scalar(q.logitMode.z)+'）；θ 坐标的 MAP、后验均值与后验预测各有不同定义，即使偶尔数值相等也不代表概念相同。';
    $('lmStatus').textContent=stage+'/4 · 已锁定当前输入，正按公式分步展示解析结果。';
  }
  function reveal(all){try{if(!frozen)frozen=C.analyze(read());$('lmError').textContent='';stage=all?4:Math.min(4,stage+1);render();}catch(e){invalidate();$('lmError').textContent=e.message;}}
  function setPreset(v){inputIds.forEach((id,i)=>$(id).value=String(v[i]));invalidate();reveal(true);}
  inputIds.forEach(id=>$(id).addEventListener('input',invalidate));
  $('lmTheta').addEventListener('input',clearProbe);
  $('lmNext').addEventListener('click',()=>reveal(false));$('lmAll').addEventListener('click',()=>reveal(true));
  $('lmReset').addEventListener('click',()=>{inputIds.forEach((id,i)=>$(id).value=String([3,1,2,2][i]));$('lmTheta').value='0.75';invalidate();});
  for(const [id,v]of Object.entries({lmEmpty:[0,0,2,2],lmUniform:[0,0,1,1],lmEnds:[4,0,1,1],lmUnbounded:[0,0,.5,.5],lmSingle:[0,3,.5,2],lmFinite:[0,3,1,2],lmNear:[0,0,1.0000000000000002,1.0000000000000004],lmRounded:[100000,0,2,1.0000000000000002]}))$(id).addEventListener('click',()=>setPreset(v));
  $('lmProbe').addEventListener('click',()=>{try{clearProbe();if(!frozen)throw Error('请先冻结数据与先验（点击“揭示下一步”或“完整揭示”），再计算单个 θ 的探针');const p=C.probe(frozen,$('lmTheta').value);$('lmCurve').innerHTML=plot(frozen,p);$('lmProbeResult').textContent='探针θ='+String(p.theta)+(p.theta===0||p.theta===1?'（精确端点）':'（内部可表示值；不是端点）')+'；相对似然 = '+scalar(p.relative)+'；L='+likelihood(p)+'，logL='+scalar(p.logL)+'；sum NLL='+scalar(p.sumNLL)+' nat，mean NLL='+scalar(p.meanNLL)+'；先验密度 = '+density(p.priorDensity)+'，后验密度='+density(p.posteriorDensity)+'。上述 MLE/MAP 与展示步数均未改变。';$('lmProbeResult').hidden=false;}catch(e){$('lmProbeError').textContent=e.message;}});
  invalidate();
})(typeof globalThis!=='undefined'?globalThis:window);
