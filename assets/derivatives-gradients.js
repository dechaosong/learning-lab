(function(root){
'use strict';
const SWEEP=Object.freeze([1,.5,.1,.01,.001,1e-5,1e-8,1e-12,1e-16]);
function number(raw,name,min,max){
 if(typeof raw!=='number'&&typeof raw!=='string')throw Error(name+'须为有限十进制数');
 const s=String(raw).trim();if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s))throw Error(name+'不能为空，须为有限十进制数');
 const x=Number(s);if(!Number.isFinite(x)||x<min||x>max)throw Error(name+'须在'+min+'至'+max+'之间');
 if(x===0&&/[1-9]/.test(s.split(/e/i)[0]))throw Error(name+'的非零输入已下溢为0');return x===0?0:x;
}
function fn(kind,x){if(!['cubic','abs'].includes(kind)||!Number.isFinite(x))throw Error('函数或输入无效');return kind==='abs'?Math.abs(x):x*x*x-2*x+1;}
function derivative(kind,x){fn(kind,x);return kind==='abs'?(x===0?null:Math.sign(x)):3*x*x-2;}
function secants({kind='cubic',x=1,h=.5}={}){
 x=number(x,'观察点x',-3,3);h=number(h,'间隔h',1e-16,1);fn(kind,x);
 const left=x-h,right=x+h,values=[fn(kind,left),fn(kind,x),fn(kind,right)],exact=derivative(kind,x);
 const forward=(values[2]-values[1])/h,backward=(values[1]-values[0])/h,central=(values[2]-values[0])/(2*h);
 return {kind,x,h,left,right,values,exact,forward,backward,central,forwardError:exact===null?null:Math.abs(forward-exact),centralError:exact===null?null:Math.abs(central-exact),coincident:left===x||right===x,kink:kind==='abs'&&x===0,crossesKink:kind==='abs'&&left<=0&&right>=0};
}
function sweep(kind='cubic',x=1){return SWEEP.map(h=>secants({kind,x,h}));}
function component(raw,name){const x=number(raw,name,-10,10);if(x!==0&&Math.abs(x)<1e-100)throw Error(name+'须为0，或绝对值至少1e−100');return x;}
function point(p){if(!Array.isArray(p)||p.length!==2)throw Error('需要两个坐标');return p.map((v,i)=>component(v,'坐标'+(i+1)));}
function q(p){if(!Array.isArray(p)||p.length!==2||p.some(x=>!Number.isFinite(x)))throw Error('二元函数输入无效');const [u,v]=p;return 2*u*u+u*v+v*v;}
function gradient(p){const [u,v]=point(p);return [4*u+v,u+2*v];}
function partials(p,h=1e-4){const [u,v]=point(p);h=number(h,'有限差分间隔',1e-8,.1);return [(q([u+h,v])-q([u-h,v]))/(2*h),(q([u,v+h])-q([u,v-h]))/(2*h)];}
function analyzeGradient({p=[1,-1],d=[1,0],eta=.1}={}){
 p=point(p);d=point(d);eta=number(eta,'学习率η',0,1);const g=gradient(p),norm=Math.hypot(...g),dnorm=Math.hypot(...d),unit=dnorm?d.map(x=>x/dnorm):null,negativeUnit=norm?g.map(x=>-x/norm):null;
 const rawDirectional=g[0]*d[0]+g[1]*d[1],unitDirectional=unit?g[0]*unit[0]+g[1]*unit[1]:null,next=p.map((x,i)=>x-eta*g[i]),before=q(p),after=q(next);
 let canApply=true;try{point(next);}catch(_){canApply=false;}
 return {p,d,eta,g,norm,unit,negativeUnit,rawDirectional,unitDirectional,steepestUnit:norm?-norm:0,partials:partials(p),next,before,after,change:after-before,stepLength:eta*norm,localPrediction:-eta*norm*norm,canApply};
}
function contour(level,count=96){level=number(level,'等高值',0,1e6);if(!Number.isInteger(count)||count<4||count>360)throw Error('采样数无效');const theta=Math.PI/8,cs=Math.cos(theta),sn=Math.sin(theta),a=Math.sqrt(2*level/(3+Math.SQRT2)),b=Math.sqrt(2*level/(3-Math.SQRT2));return Array.from({length:count+1},(_,i)=>{const t=i*2*Math.PI/count;return [a*Math.cos(t)*cs-b*Math.sin(t)*sn,a*Math.cos(t)*sn+b*Math.sin(t)*cs];});}
const api={SWEEP,number,fn,derivative,secants,sweep,component,point,q,gradient,partials,analyzeGradient,contour};root.DerivativesGradients=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;if(typeof document==='undefined')return;
const $=id=>document.getElementById(id);if(!$('dgNext'))return;
const fmt=x=>x===null?'未定义':x===0?'0':Math.abs(x)>=1e5||Math.abs(x)<1e-5?x.toExponential(6):String(Number(x.toPrecision(8))),tick=x=>x===0?'0':Math.abs(x)>=1e4||Math.abs(x)<.001?x.toExponential(1):String(Number(x.toFixed(3))),pair=a=>a?'['+a.map(fmt).join(', ')+']':'未定义';
let stage=0,scalar=null,gStage=0,grad=null;
function el(tag,text){const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);return e;}
function table(id,heads,rows){const t=el('table'),h=el('thead'),tr=el('tr'),b=el('tbody');t.className='matrix-table';heads.forEach(v=>{const th=el('th',v);th.setAttribute('scope','col');tr.append(th);});h.append(tr);rows.forEach(row=>{const tr=el('tr');row.forEach(v=>tr.append(el('td',v)));b.append(tr);});t.append(h,b);$(id).replaceChildren(t);}
function svg(id,view,label){const ns='http://www.w3.org/2000/svg',s=document.createElementNS(ns,'svg');s.setAttribute('viewBox',view);s.setAttribute('role','img');s.setAttribute('aria-label',label);$(id).replaceChildren(s);return (tag,attrs,text)=>{const n=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,String(v)));if(text!==undefined)n.textContent=text;s.append(n);return n;};}
function drawScalar(r){
 const span=Math.max(.75,2*r.h),xs=Array.from({length:81},(_,i)=>r.x-span+2*span*i/80),f=fn.bind(null,r.kind),series=[{color:'#3866d9',points:xs.map(x=>[x,f(x)])}];
 if(stage>=2&&r.right!==r.x)series.push({color:'#ad4f23',points:[[r.x-span,r.values[1]-r.forward*span],[r.x+span,r.values[1]+r.forward*span]]});
 if(stage>=3&&!r.coincident)series.push({color:'#188778',points:[[r.x-span,r.values[0]+r.central*(r.x-span-r.left)],[r.x+span,r.values[0]+r.central*(r.x+span-r.left)]]});
 if(stage>=4&&r.exact!==null)series.push({color:'#7e49a4',points:[[r.x-span,r.values[1]-r.exact*span],[r.x+span,r.values[1]+r.exact*span]]});
 const ys=series.flatMap(s=>s.points.map(p=>p[1]));let low=Math.min(...ys),high=Math.max(...ys);if(low===high){low--;high++;}const pad=(high-low)*.08;low-=pad;high+=pad;
 const px=x=>70+500*(x-(r.x-span))/(2*span),py=y=>265-210*(y-low)/(high-low),legend=['蓝：函数',stage>=2&&r.right!==r.x&&'棕：前向割线',stage>=3&&!r.coincident&&'绿：中心割线',stage>=4&&!r.kink&&'紫：解析切线'].filter(Boolean).join('；'),add=svg('dgCurve','0 0 640 325',legend+(r.kink?'，尖点没有切线':''));
 for(let i=0;i<=4;i++){const x=r.x-span+2*span*i/4,y=low+(high-low)*i/4;add('line',{x1:px(x),y1:55,x2:px(x),y2:265,stroke:'#e0e7f1'});add('text',{x:px(x),y:287,'text-anchor':'middle'},tick(x));add('text',{x:62,y:py(y)+4,'text-anchor':'end'},tick(y));}
 add('text',{x:72,y:24},legend);add('text',{x:310,y:315,'text-anchor':'middle'},'输入 x');
 series.forEach(s=>add('polyline',{points:s.points.map(p=>px(p[0])+','+py(p[1])).join(' '),fill:'none',stroke:s.color,'stroke-width':2.4}));
 if(stage>=2&&r.kink){
   [r.left,r.right].forEach((x,i)=>add('line',{x1:px(x),y1:py(Math.abs(x)),x2:px(0),y2:py(0),stroke:i?'#ad4f23':'#7e49a4','stroke-width':5}));
   add('text',{x:72,y:44},'折点两侧 · 紫色左斜率 −1，棕色右斜率 +1');
 }
 [[r.left,r.values[0]],[r.x,r.values[1]],[r.right,r.values[2]]].forEach((p,i)=>add('circle',{cx:px(p[0]),cy:py(p[1]),r:i===1?5:3.5,fill:i===1?'#23364b':'#188778'}));
}
function invalidateS(message='输入已改变，旧割线/切线和扫描已隐藏。'){stage=0;scalar=null;$('dgSResult').hidden=true;$('dgSweepResult').hidden=true;$('dgSStatus').textContent=message;$('dgSError').textContent='';$('dgNext').disabled=false;}
function renderS(){const r=scalar;$('dgSResult').hidden=false;for(let i=1;i<=4;i++)$('dgS'+i).hidden=i>stage;$('dgNext').disabled=stage===4;$('dgSStatus').textContent=stage+'/4 · 同一函数、观察点和间隔的计算。';
 table('dgValues',['输入','实际浮点坐标','函数值'],[['x−h',String(r.left),fmt(r.values[0])],['x',String(r.x),fmt(r.values[1])],['x+h',String(r.right),fmt(r.values[2])]]);
 $('dgForward').textContent='前向差分 = [f(x+h)−f(x)]/h = '+fmt(r.forward)+'；后向差分 = [f(x)−f(x−h)]/h = '+fmt(r.backward)+'。';
 $('dgCentral').textContent='中心差分 = [f(x+h)−f(x−h)]/(2h) = '+fmt(r.central)+(r.coincident?'。坐标重合，保留差分计算值，隐藏受影响的割线。':'。仅凭对称不能证明导数存在。');
 $('dgAnalytic').textContent=r.exact===null?'|x| 在 x = 0 的左右导数分别为 −1 和 1，导数不存在；中心差分 0 不能当作该点导数。':'解析导数公式值='+fmt(r.exact)+'；前向绝对误差='+fmt(r.forwardError)+'；中心绝对误差='+fmt(r.centralError)+'。误差是对照解析导数算出的，这里演示的是数值差分而非自动微分。';
 $('dgRoundoff').textContent=r.coincident?'浮点提醒：x−h或x+h已与x重合。再缩小h不能保证更准确，差分0也不能证明解析导数0。':'有限h带来近似误差；过小h还会放大相减舍入。观察扫描表，不能把最小h自动当作最佳结果。';drawScalar(r);
}
function runS(full){try{scalar=secants({kind:$('dgFunction').value,x:$('dgX').value,h:$('dgH').value});stage=full?4:Math.min(4,stage+1);$('dgSError').textContent='';renderS();}catch(e){invalidateS('输入无效；没有保留旧图或旧结果。');$('dgSError').textContent=e.message;}}
function scan(){try{const rs=sweep($('dgFunction').value,$('dgX').value);table('dgSweepTable',['h','前向差分','中心差分','解析公式值','前向绝对误差','中心绝对误差','坐标重合'],rs.map(r=>[fmt(r.h),fmt(r.forward),fmt(r.central),fmt(r.exact),fmt(r.forwardError),fmt(r.centralError),r.coincident?'是':'否']));$('dgSweepResult').hidden=false;$('dgSError').textContent='';}catch(e){$('dgSweepResult').hidden=true;$('dgSError').textContent=e.message;}}
function presetS(kind='cubic',x='1',h='.5'){$('dgFunction').value=kind;$('dgX').value=x;$('dgH').value=h;invalidateS('新例子就绪，从第1步开始。');}
function drawGradient(r){
 const extent=Math.max(2,...r.p.map(Math.abs),...r.next.map(Math.abs))*1.25,px=x=>210+165*x/extent,py=y=>210-165*y/extent,add=svg('dgContour','0 0 420 445','二元函数等高线、当前点、候选负梯度步与单位方向');
 const max=q([extent,extent]);for(const ratio of [.025,.06,.12,.24,.45]){const level=max*ratio;add('polyline',{points:contour(level).map(p=>px(p[0])+','+py(p[1])).join(' '),fill:'none',stroke:'#c6d3e6','stroke-width':1.3});}
 add('line',{x1:30,y1:210,x2:390,y2:210,stroke:'#899caf'});add('line',{x1:210,y1:30,x2:210,y2:390,stroke:'#899caf'});
 for(const s of [-1,1]){add('text',{x:px(s*extent),y:407,'text-anchor':'middle'},tick(s*extent));add('text',{x:5,y:py(s*extent)},tick(s*extent));}add('text',{x:390,y:202},'u');add('text',{x:218,y:23},'v');
 const arrow=(a,b,color,dash='')=>{add('line',{x1:px(a[0]),y1:py(a[1]),x2:px(b[0]),y2:py(b[1]),stroke:color,'stroke-width':3,'stroke-dasharray':dash});const dx=px(b[0])-px(a[0]),dy=py(b[1])-py(a[1]),len=Math.hypot(dx,dy);if(len){const ux=dx/len,uy=dy/len,x=px(b[0]),y=py(b[1]);add('path',{d:'M'+(x-8*ux+4*uy)+' '+(y-8*uy-4*ux)+'L'+x+' '+y+'L'+(x-8*ux-4*uy)+' '+(y-8*uy+4*ux),fill:'none',stroke:color,'stroke-width':2});}};
 if(gStage>=3&&r.unit)arrow(r.p,r.p.map((x,i)=>x+.18*extent*r.unit[i]),'#ad4f23','5 3');
 if(gStage>=4&&r.norm){
   const eta=r.norm**2/q(r.g);
   const cross=r.p.map((v,i)=>v-eta*r.g[i]);
   add('polyline',{points:contour(r.before).map(p=>px(p[0])+','+py(p[1])).join(' '),fill:'none',stroke:'#b76129','stroke-dasharray':'4 4'});
   add('circle',{cx:px(cross[0]),cy:py(cross[1]),r:8,fill:'none',stroke:'#b76129','stroke-width':2});
 }
 if(gStage>=3&&r.negativeUnit){
   const end=r.p.map((x,i)=>x+.18*extent*r.negativeUnit[i]);
   arrow(r.p,end,'#3866d9');
   add('circle',{cx:px(end[0]),cy:py(end[1]),r:7,fill:'none',stroke:'#3866d9','stroke-width':2});
 }
 if(gStage>=4){arrow(r.p,r.next,'#188778');add('circle',{cx:px(r.next[0]),cy:py(r.next[1]),r:5,fill:'#188778'});}
 add('circle',{cx:px(r.p[0]),cy:py(r.p[1]),r:5,fill:'#23364b'});add('text',{x:30,y:430},'蓝=单位负梯度方向；棕=自选单位方向；绿=实际候选步');
}
function invalidateG(message='点、方向或η已改变，旧梯度与候选步已隐藏。'){gStage=0;grad=null;$('dgGResult').hidden=true;$('dgGStatus').textContent=message;$('dgGError').textContent='';$('dgGNext').disabled=false;$('dgApply').disabled=true;}
function readG(){return {p:[$('dgU').value,$('dgV').value],d:[$('dgD1').value,$('dgD2').value],eta:$('dgEta').value};}
function renderG(){const r=grad;$('dgGResult').hidden=false;for(let i=1;i<=4;i++)$('dgG'+i).hidden=i>gStage;$('dgGNext').disabled=gStage===4;$('dgApply').disabled=gStage<4||!r.canApply;$('dgGStatus').textContent=gStage+'/4 · 当前点和下一候选分开报告。';
 $('dgQ').textContent='当前点='+pair(r.p)+'；q=2u²+uv+v²='+fmt(r.before)+'。偏导中另一坐标固定，不能沿任意方向一起改。';
 table('dgPartials',['分量','解析公式','公式值','中心差分 h = 0.0001'],[['∂q/∂u','4u+v',fmt(r.g[0]),fmt(r.partials[0])],['∂q/∂v','u+2v',fmt(r.g[1]),fmt(r.partials[1])]]);
 if(gStage>=2&&r.partials.some((v,i)=>v===0&&r.g[i]!==0))$('dgQ').textContent+=' 注意：非零偏导的差分算成了 0。固定间隔与坐标尺度不匹配，两个函数值舍入后相同。';
 $('dgDirection').textContent='梯度='+pair(r.g)+'；‖梯度‖₂='+fmt(r.norm)+'。自选d='+pair(r.d)+'，沿路径p+t·d的变化率∇q·d='+fmt(r.rawDirectional)+'；单位方向='+pair(r.unit)+'，对应变化率='+fmt(r.unitDirectional)+'。'+(r.norm?'单位方向中最陡下降值为−‖∇q‖='+fmt(r.steepestUnit)+'。':'此点梯度为0，单位负梯度方向未定义；一般驻点仍须另查是否极小。');
 $('dgStep').textContent='候选p新=p−η∇q='+pair(r.next)+'；η='+fmt(r.eta)+'；实际移动长度η‖∇q‖₂='+fmt(r.stepLength)+'。真实q新='+fmt(r.after)+'；真实变化='+fmt(r.change)+'；只用一阶项预测的变化=−η‖∇q‖²='+fmt(r.localPrediction)+'，二次项 +'+fmt(r.eta**2*q(r.g))+(r.norm?'，橙圈回到原等高线时 η='+fmt(r.norm**2/q(r.g)):'')+'。'+(r.after>r.before?'这一有限步使函数上升：局部方向不保证任意步长都下降。':r.after===r.before?'本步函数值未下降，检查η和是否驻点。':'本例本步下降，不代表所有目标/步长都安全。')+(r.canApply?'':'候选超出可应用坐标范围，保留当前点；仍报告该候选的实际数值。');drawGradient(r);
}
function runG(full){try{grad=analyzeGradient(readG());gStage=full?4:Math.min(4,gStage+1);$('dgGError').textContent='';renderG();}catch(e){invalidateG('输入无效；没有保留旧梯度或旧候选。');$('dgGError').textContent=e.message;}}
function presetG(u='1',v='-1',d1='1',d2='0',eta='.1'){[['dgU',u],['dgV',v],['dgD1',d1],['dgD2',d2],['dgEta',eta]].forEach(([id,value])=>$(id).value=value);invalidateG('新点就绪，依次检查函数、偏导、方向和一步更新。');}
['dgX','dgH'].forEach(id=>$(id).addEventListener('input',()=>invalidateS()));$('dgFunction').addEventListener('change',()=>invalidateS());$('dgNext').addEventListener('click',()=>runS(false));$('dgAll').addEventListener('click',()=>runS(true));$('dgSweep').addEventListener('click',scan);$('dgReset').addEventListener('click',()=>presetS());$('dgAbs').addEventListener('click',()=>{presetS('abs','0','.5');runS(true);});$('dgTiny').addEventListener('click',()=>{presetS('cubic','1','1e-16');runS(true);scan();});
$('dgTenth').addEventListener('click',()=>{try{const h=number($('dgH').value,'间隔h',1e-16,1),next=h/10;if(next<1e-16)throw Error('已到本页最小h；可用扫描比较舍入误差。');$('dgH').value=String(next);invalidateS();runS(true);}catch(e){$('dgSError').textContent=e.message;}});
['dgU','dgV','dgD1','dgD2','dgEta'].forEach(id=>$(id).addEventListener('input',()=>invalidateG()));$('dgGNext').addEventListener('click',()=>runG(false));$('dgGAll').addEventListener('click',()=>runG(true));$('dgGReset').addEventListener('click',()=>presetG());$('dgOvershoot').addEventListener('click',()=>{presetG('1','-1','1','0','.8');runG(true);});$('dgStationary').addEventListener('click',()=>{presetG('0','0','0','0','.1');runG(true);});
$('dgApply').addEventListener('click',()=>{if(!grad||gStage<4||!grad.canApply)return;const old=grad,p=old.next;$('dgU').value=String(p[0]);$('dgV').value=String(p[1]);invalidateG('已实际应用 '+pair(old.p)+' → '+pair(p)+'，q由'+fmt(old.before)+'变为'+fmt(old.after)+'。下面须重新计算新点。');});
presetS();presetG();
})(typeof globalThis!=='undefined'?globalThis:this);
