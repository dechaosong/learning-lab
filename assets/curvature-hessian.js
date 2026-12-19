(function(root){
  'use strict';
  if(typeof document==='undefined')return;
  const M=root.CurvatureHessian,$=id=>document.getElementById(id),NS='http://www.w3.org/2000/svg';
  let state=null,stage=0,dirty=false,running=false,timer=null,remaining=0,epoch=0;
  const fmt=x=>x===null||x===undefined?'未定义':x===0?'0':Math.abs(x)<1e-5||Math.abs(x)>=1e6?x.toExponential(6):Number(x.toPrecision(8)).toString();
  const pair=x=>'['+x.map(fmt).join(', ')+']';
  function node(tag,text){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;}
  function svgNode(tag,attrs,text){const e=document.createElementNS(NS,tag);for(const [k,v]of Object.entries(attrs||{}))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;return e;}
  function table(id,heads,rows){const t=node('table'),h=node('thead'),hr=node('tr'),b=node('tbody');heads.forEach(x=>hr.append(node('th',x)));h.append(hr);rows.forEach(row=>{const tr=node('tr');row.forEach(x=>tr.append(node('td',String(x))));b.append(tr);});t.append(h,b);$(id).replaceChildren(t);}
  function stop(message){epoch++;if(timer!==null)clearTimeout(timer);timer=null;running=false;remaining=0;if(message)$('chStatus').textContent=message;buttons();}
  function buttons(){const active=!!state&&!dirty&&stage===4&&state.status==='ready';$('chNext').disabled=dirty||stage>=4||running;$('chAll').disabled=dirty||stage>=4||running;$('chStep').disabled=!active||running;$('chBatch').disabled=!active||running;$('chStop').disabled=!running;$('chMu').disabled=$('chMethod').value!=='newton';}
  function invalidate(){stop();dirty=true;stage=0;$('chResult').hidden=true;$('chError').textContent='';$('chStatus').textContent='配置已修改，旧结果已清空。点击“应用配置并从起点开始”即可按新设置重新计算。';buttons();}
  function dimension(){const n=M.preset($('chFunction').value).dim;$('chY').disabled=n===1;$('chD2').disabled=n===1;$('chDim').textContent=n===1?'当前是一维函数，v 与 d₂ 不参与计算。':'当前是二维函数，坐标顺序固定为 [u, v]。';}
  function fill(id){const s=M.preset(id);$('chFunction').value=id;$('chX').value=String(s.point[0]);$('chY').value=String(s.point[1]??0);$('chEta').value=String(s.eta);$('chMethod').value='gradient';$('chMu').value='0';$('chD1').value=String(s.direction[0]);$('chD2').value=String(s.direction[1]??0);$('chT').value='.5';dimension();}
  function read(){const id=$('chFunction').value,n=M.preset(id).dim,point=[M.number($('chX').value,'起点u')];if(n===2)point.push(M.number($('chY').value,'起点v'));return {id,point,eta:M.number($('chEta').value,'步长η',1e-6,1),method:$('chMethod').value,mu:$('chMethod').value==='newton'?M.number($('chMu').value,'阻尼μ',0,200):0};}
  function apply(reveal=0){stop();try{state=M.create(read());dirty=false;stage=reveal;$('chError').textContent='';render();}catch(e){dirty=true;stage=0;$('chResult').hidden=true;$('chError').textContent=e.message;$('chStatus').textContent='未应用无效配置；旧优化状态未更改。';buttons();}}
  function axes(title,xName,yName,xb,yb){
    const svg=svgNode('svg',{viewBox:'0 0 660 330',role:'img','aria-label':title}),left=76,right=622,top=36,bottom=270;
    const X=x=>left+(x-xb[0])/(xb[1]-xb[0])*(right-left),Y=y=>bottom-(y-yb[0])/(yb[1]-yb[0])*(bottom-top);
    svg.append(svgNode('title',{},title),svgNode('text',{x:76,y:20,fill:'#405a76','font-size':13},title));
    for(let i=0;i<=4;i++){const x=xb[0]+(xb[1]-xb[0])*i/4,y=yb[0]+(yb[1]-yb[0])*i/4;svg.append(svgNode('line',{x1:X(x),y1:top,x2:X(x),y2:bottom,stroke:'#e3e9f1'}),svgNode('line',{x1:left,y1:Y(y),x2:right,y2:Y(y),stroke:'#e3e9f1'}),svgNode('text',{x:X(x),y:289,'text-anchor':'middle','font-size':11,fill:'#52677f'},fmt(x)),svgNode('text',{x:left-8,y:Y(y)+4,'text-anchor':'end','font-size':11,fill:'#52677f'},fmt(y)));}
    svg.append(svgNode('rect',{x:left,y:top,width:right-left,height:bottom-top,fill:'none',stroke:'#9dacc0'}),svgNode('text',{x:350,y:317,'text-anchor':'middle','font-size':12},xName),svgNode('text',{x:12,y:158,transform:'rotate(-90 12 158)','text-anchor':'middle','font-size':12},yName));return {svg,X,Y};
  }
  function range(values,pad=.08){let lo=Math.min(...values),hi=Math.max(...values);if(hi===lo){lo-=.5;hi+=.5;}const d=(hi-lo)*pad;return [lo-d,hi+d];}
  function line(chart,points,color,dash){chart.svg.append(svgNode('polyline',{points:points.map(([x,y])=>chart.X(x)+','+chart.Y(y)).join(' '),fill:'none',stroke:color,'stroke-width':2.3,...(dash?{'stroke-dasharray':dash}:{})}));}
  function renderProbe(){
    if(dirty||!state||stage<3)return;$('chProbe').hidden=true;$('chProbeError').textContent='';
    try{const d=[M.number($('chD1').value,'d₁',-10,10)];if(state.point.length===2)d.push(M.number($('chD2').value,'d₂',-10,10));const t=M.number($('chT').value,'位移t',-2,2),r=M.probe(state.config.id,state.point,d,t),a=r.at;
      $('chProbe').hidden=false;$('chDirection').textContent='原始方向 = '+pair(r.raw)+'，长度 = '+fmt(r.length)+'；单位化方向 d = '+pair(r.d)+'。方向导数 g·d = '+fmt(r.slope)+'，方向曲率 dᵀHd = '+fmt(r.curvature)+'。当前基点='+pair(state.point)+'。';
      table('chTaylor',['位移 t','真实 f(x + td)','一阶 T₁','二阶 T₂','f − T₁（有符号）','f − T₂（有符号）'],[[fmt(t),fmt(a.actual),fmt(a.first),fmt(a.second),fmt(a.error1),fmt(a.error2)]]);
      $('chRemainder').textContent=M.preset(state.config.id).remainder+' 当前解析余项 = '+fmt(a.algebraicRemainder)+'；数值差 f − T₂ = '+fmt(a.error2)+'。';
      table('chErrorTable',['缩小位移 t','|f − T₁|','|f − T₂|','解析余项 R₂'],r.halving.map(a=>[fmt(a.t),fmt(Math.abs(a.error1)),fmt(Math.abs(a.error2)),fmt(a.algebraicRemainder)]));
      const all=r.samples.flatMap(a=>[a.actual,a.first,a.second]),c=axes('沿单位方向的切片与 Taylor 近似 · 曲率 '+fmt(r.curvature),'有符号位移 t','函数值 f',[-r.radius,r.radius],range(all));
      line(c,r.samples.map(a=>[a.t,a.actual]),'#3866d9');line(c,r.samples.map(a=>[a.t,a.first]),'#b36b35','7 5');line(c,r.samples.map(a=>[a.t,a.second]),'#188778','3 4');c.svg.append(svgNode('circle',{cx:c.X(t),cy:c.Y(a.actual),r:4,fill:'#23364b'}));$('chSlice').replaceChildren(c.svg);
    }catch(e){$('chProbeError').textContent=e.message+' 仅暂停方向切片，当前优化点、步数与轨迹未受影响。';}
  }
  function renderTrajectory(){
    const id=state.config.id,h=state.history,n=state.point.length;
    if(n===1){const xb=range(h.map(r=>r.point[0])),samples=Array.from({length:101},(_,i)=>{const u=xb[0]+(xb[1]-xb[0])*i/100;return [u,M.evaluate(id,[u]).f];}),yb=range(samples.map(p=>p[1])),c=axes('一维函数曲线与接受的更新轨迹','u','f(u)',xb,yb);line(c,samples,'#3866d9');line(c,h.map(r=>[r.point[0],r.f]),'#ad588b');h.forEach(r=>c.svg.append(svgNode('circle',{cx:c.X(r.point[0]),cy:c.Y(r.f),r:3,fill:'#ad588b'})));$('chPath').replaceChildren(c.svg);}
    else{
      const all=[...h.map(r=>r.point),[0,0]],xrange=range(all.map(p=>p[0]),.18),yrange=range(all.map(p=>p[1]),.18),span=Math.max(xrange[1]-xrange[0],yrange[1]-yrange[0]),xc=(xrange[0]+xrange[1])/2,yc=(yrange[0]+yrange[1])/2;
      const xSpan=$('chEqual').checked?span*546/234:span;
      const c=axes('接受的坐标轨迹（按步序连线）','u','v',[xc-xSpan/2,xc+xSpan/2],[yc-span/2,yc+span/2]);
      line(c,h.map(r=>r.point),'#3866d9');h.forEach((r,i)=>c.svg.append(svgNode('circle',{cx:c.X(r.point[0]),cy:c.Y(r.point[1]),r:i===h.length-1?5:3,fill:i===0?'#b36b35':i===h.length-1?'#188778':'#3866d9'})));$('chPath').replaceChildren(c.svg);
    }
    table('chHistory',['步数 k','坐标 xₖ','真实 f(xₖ)','该点梯度'],h.map(r=>[r.k,pair(r.point),fmt(r.f),pair(M.evaluate(id,r.point).g)]));
  }
  function render(){
    $('chResult').hidden=dirty||stage===0;for(let i=1;i<=4;i++)$('chStage'+i).hidden=i>stage;
    if(!state||dirty){buttons();return;}const spec=M.preset(state.config.id),e=M.geometry(state.config.id,state.point);
    $('chStatus').textContent=(running?'连续计算中，余下最多 '+remaining+' 步。':'')+state.message+' 已接受'+state.steps+'/120步；当前 x = '+pair(state.point)+'。';
    $('chDefinition').textContent=spec.formula+'（定义域 ℝ'+(spec.dim===2?'²':'')+'）；解析梯度 g = '+spec.gradient+'；海森矩阵 H = '+spec.hessian+'。';
    table('chValues',['当前点 x','f(x)（标量）','梯度 g（形状 ('+spec.dim+',)）','Hessian H（形状 ('+spec.dim+', '+spec.dim+')）'],[[pair(state.point),fmt(e.f),pair(e.g),e.H.map(pair).join('；')]]);
    table('chEigen',['特征值 λ（升序）','对应单位特征方向 e','方向曲率 eᵀHe'],e.values.map((v,i)=>[fmt(v),pair(e.vectors[i]),fmt(M.dot(e.vectors[i],e.H.map(r=>M.dot(r,e.vectors[i]))))]));
    $('chGeometry').textContent='当前点 H 的定性：'+e.type+'。'+e.conclusion+'。‖g‖₂ = '+fmt(e.gradientNorm)+'；谱符号容差 = '+fmt(e.tolerance)+'（近零仅作数值提示）。';$('chRegion').textContent=spec.region;
    if(stage>=3)renderProbe();
    if(stage>=4){const c=M.candidate(state);$('chCandidate').classList.toggle('warning',!c.ok);$('chCandidate').textContent=c.ok?'候选方向 p = '+pair(c.direction)+'；方向导数 g·p = '+fmt(c.directional)+'。候选新点 x新 = x + ηp = '+pair(c.next)+'；真实 f新 = '+fmt(c.after)+'（Δf = '+fmt(c.change)+'）。局部一阶预测 T₁ = '+fmt(c.first)+'，二阶预测 T₂ = '+fmt(c.second)+(c.linear?'；线性系统残差 ‖(H+μI)p+g‖₂ = '+fmt(c.linear.residual):'')+'（尚未应用）。':'下一步拒绝 / 停止：'+c.reason;
      $('chLast').textContent=state.last&&state.last.ok?'最近一次接受步：真实 Δf = '+fmt(state.last.change)+'；该步一阶预测 = '+fmt(state.last.first)+'，二阶预测 = '+fmt(state.last.second)+'。':state.steps>0?'本次候选未被接受；此前 '+state.steps+' 个接受步保留在下表。':'尚未应用任何更新步。';renderTrajectory();}
    buttons();
  }
  function update(){if(dirty||stage<4||!state)return;state=M.step(state);render();}
  function batch(){if(dirty||stage<4||!state||state.status!=='ready')return;stop();running=true;remaining=20;const token=epoch;function tick(){if(!running||epoch!==token)return;state=M.step(state);remaining--;if(remaining<=0||state.status!=='ready'){running=false;timer=null;render();return;}render();timer=setTimeout(tick,90);}tick();}
  ['chX','chY','chEta','chMu'].forEach(id=>$(id).addEventListener('input',invalidate));$('chMethod').addEventListener('change',invalidate);
  $('chFunction').addEventListener('change',()=>{fill($('chFunction').value);invalidate();});['chD1','chD2','chT'].forEach(id=>$(id).addEventListener('input',renderProbe));
  $('chApply').addEventListener('click',()=>apply());$('chNext').addEventListener('click',()=>{if(!dirty){stage=Math.min(4,stage+1);render();}});$('chAll').addEventListener('click',()=>{if(!dirty){stage=4;render();}});$('chStep').addEventListener('click',update);$('chBatch').addEventListener('click',batch);$('chStop').addEventListener('click',()=>{stop();if(state)state={...state,message:'已暂停；当前点、接受步数与轨迹保留。'};render();});
  $('chEqual').addEventListener('change',()=>{if(!dirty&&stage>=4)renderTrajectory();});
  function example(id,changes={}){fill(id);for(const [k,v]of Object.entries(changes))$(k).value=String(v);apply(4);}
  $('chReset').addEventListener('click',()=>{$('chEqual').checked=true;fill('rotated');apply();});$('chOvershoot').addEventListener('click',()=>example('rotated',{chEta:.25}));$('chSaddleOrigin').addEventListener('click',()=>example('saddle',{chX:0,chY:0}));$('chNewtonFail').addEventListener('click',()=>example('saddle',{chMethod:'newton',chEta:1}));$('chSingular').addEventListener('click',()=>example('cubic',{chX:0,chMethod:'newton',chEta:1}));$('chNonlinear').addEventListener('click',()=>example('well'));$('chNewtonFull').addEventListener('click',()=>example('rotated',{chMethod:'newton',chEta:1}));
  if(root.addEventListener){root.addEventListener('pagehide',()=>{stop();render();});root.addEventListener('pageshow',()=>buttons());}
  $('chEqual').checked=true;fill('rotated');apply();
})(typeof globalThis!=='undefined'?globalThis:this);
