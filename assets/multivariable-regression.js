(function(root){
'use strict';
const ROWS=Object.freeze([
 {id:'T1',split:'train',x:[1,1],y:6},{id:'T2',split:'train',x:[1,3],y:12},
 {id:'T3',split:'train',x:[3,1],y:10},{id:'T4',split:'train',x:[3,3],y:16},
 {id:'V1',split:'validation',x:[2,2],y:11},{id:'V2',split:'validation',x:[4,1],y:13}
].map(r=>Object.freeze({...r,x:Object.freeze(r.x)})));
const DEFAULTS=Object.freeze({unit:1,eta:.1,constant:false});
const LIMITS=Object.freeze({steps:200,loss:1e8,parameter:1e6});
function number(v,name,min,max){if(typeof v==='string'){if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim()))throw Error(name+'请输入有限十进制数值');v=Number(v);}if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error(name+'范围为 '+min+'–'+max);return v;}
function vector(x){if(!Array.isArray(x)||x.length!==2||[0,1].some(j=>typeof x[j]!=='number'||!Number.isFinite(x[j])))throw Error('特征/权重必须是两个有限数值');}
function config(raw={}){if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!Object.hasOwn(DEFAULTS,k)))throw Error('无效实验配置');const c={...DEFAULTS,...raw};c.unit=number(c.unit,'单位倍率',1,100);if(![1,20,100].includes(c.unit))throw Error('单位倍率仅支持1、20、100');c.eta=number(c.eta,'学习率',.0001,3);if(typeof c.constant!=='boolean')throw Error('常数开关必须为布尔值');return c;}
function validateRows(rows){if(!Array.isArray(rows)||!rows.length)throw Error('数据不能为空');const ids=new Set();for(const r of rows){if(!r||typeof r.id!=='string'||!r.id||ids.has(r.id)||!['train','validation'].includes(r.split))throw Error('行ID重复或划分无效');ids.add(r.id);vector(r.x);if(typeof r.y!=='number'||!Number.isFinite(r.y))throw Error('标签必须有限');}}
function data(raw={}){const c=config(raw);return ROWS.map(r=>({...r,x:[r.x[0],(c.constant?2:r.x[1])*c.unit]}));}
function fitScaler(rows){validateRows(rows);const train=rows.filter(r=>r.split==='train');if(train.length<2)throw Error('至少两条训练行');const mean=[0,1].map(j=>train.reduce((s,r)=>s+r.x[j]/train.length,0));const variance=[0,1].map(j=>train.reduce((s,r)=>s+(r.x[j]-mean[j])**2/train.length,0));if([...mean,...variance].some(v=>!Number.isFinite(v)))throw Error('统计量溢出');return {mean,variance,scale:variance.map(v=>v===0?1:Math.sqrt(v)),constant:variance.map(v=>v===0),fitIds:train.map(r=>r.id)};}
function transform(x,p){vector(x);if(!p||!Array.isArray(p.mean)||!Array.isArray(p.scale))throw Error('缺少缩放统计量');vector(p.mean);vector(p.scale);if(p.scale.some(s=>s<=0))throw Error('缩放尺度必须为正');const z=x.map((v,j)=>(v-p.mean[j])/p.scale[j]);vector(z);return z;}
function predict(model,x){if(!model||typeof model.b!=='number'||!Number.isFinite(model.b))throw Error('截距必须有限');vector(model.w);vector(x);const y=model.b+model.w[0]*x[0]+model.w[1]*x[1];if(!Number.isFinite(y))throw Error('预测溢出');return y;}
function fromRaw(model,p){return {w:model.w.map((w,j)=>w*p.scale[j]),b:model.b+model.w.reduce((s,w,j)=>s+w*p.mean[j],0)};}
function toRaw(model,p){const w=model.w.map((v,j)=>v/p.scale[j]);return {w,b:model.b-w.reduce((s,v,j)=>s+v*p.mean[j],0)};}
function evaluate(rows,model){validateRows(rows);const predictions=rows.map(r=>{const prediction=predict(model,r.x),error=prediction-r.y;return {id:r.id,y:r.y,prediction,error};});const loss=predictions.reduce((s,r)=>s+r.error*r.error/(2*rows.length),0);if(!Number.isFinite(loss))throw Error('损失溢出');return {loss,mse:2*loss,predictions};}
function gradient(rows,model){const e=evaluate(rows,model),dw=[0,1].map(j=>e.predictions.reduce((s,p,i)=>s+p.error*rows[i].x[j]/rows.length,0)),db=e.predictions.reduce((s,p)=>s+p.error/rows.length,0);if([...dw,db].some(v=>!Number.isFinite(v)))throw Error('梯度溢出');return {dw,db,loss:e.loss};}
function snapshot(model,rows,step){const train=rows.filter(r=>r.split==='train'),validation=rows.filter(r=>r.split==='validation');return {step,w:model.w.slice(),b:model.b,train:evaluate(train,model),validation:evaluate(validation,model),gradient:gradient(train,model)};}
function initialize(raw={},source){const c=config(raw),rows=source===undefined?data(c):source.map(r=>({...r,x:Array.isArray(r.x)?r.x.slice():r.x}));validateRows(rows);if(!rows.some(r=>r.split==='validation'))throw Error('至少一条独立验证行');const scaler=fitScaler(rows),standardized=rows.map(r=>({...r,x:transform(r.x,scaler)})),initial={w:[.5,.25/c.unit],b:1};const make=(m,rs)=>({model:m,history:[snapshot(m,rs,0)],stopped:false,reason:'',attempts:0});return {config:c,rows,scaler,standardized,tick:0,raw:make(initial,rows),scaled:make(fromRaw(initial,scaler),standardized)};}
function advance(result,count=1){if(!Number.isInteger(count)||count<1||count>200)throw Error('更新次数必须为1–200整数');for(let i=0;i<count;i++){
 if(result.tick>=LIMITS.steps||result.raw.stopped&&result.scaled.stopped)break;result.tick++;
 for(const [key,rows] of [['raw',result.rows],['scaled',result.standardized]]){const lane=result[key];if(lane.stopped)continue;lane.attempts++;try{const g=lane.history.at(-1).gradient,model={w:lane.model.w.map((w,j)=>w-result.config.eta*g.dw[j]),b:lane.model.b-result.config.eta*g.db};if([...model.w,model.b].some(v=>!Number.isFinite(v)||Math.abs(v)>LIMITS.parameter))throw Error('参数超出安全阈值10⁶');const next=snapshot(model,rows,result.tick);if(next.train.loss>LIMITS.loss)throw Error('训练J超过安全阈值10⁸');lane.model=model;lane.history.push(next);}catch(error){lane.stopped=true;lane.reason='第'+result.tick+'次更新被拒绝：'+error.message+'；保留上一个有限状态。';}}
 }return result;}
function makeState(raw={}){return {config:config(raw),revision:0,result:null};}
function configure(state,raw){const c=config(raw);state.config=c;state.revision++;state.result=null;return state;}
const api={ROWS,DEFAULTS,LIMITS,config,data,fitScaler,transform,predict,fromRaw,toRaw,evaluate,gradient,initialize,advance,makeState,configure};root.MultivariableRegression=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;if(typeof document==='undefined')return;
const $=id=>document.getElementById(id);if(!$('mvUnit'))return;let state=makeState(),player=null;const RACE_STEPS=20;
const el=(tag,value)=>{const node=document.createElement(tag);if(value!==undefined)node.textContent=String(value);return node;},fmt=v=>Number(v.toFixed(6)).toString(),shortFmt=v=>Math.abs(v)>=1000||v!==0&&Math.abs(v)<.001?v.toExponential(2):Number(v.toFixed(4)).toString();
function pulseEl(node){if(!node||!node.classList)return;node.classList.remove('anim-pulse');void node.offsetWidth;node.classList.add('anim-pulse');}
function updateStagePills(){const strip=$('mvStageStrip');if(!strip||typeof strip.querySelectorAll!=='function')return;const r=state.result,stage=!r?0:r.tick===0?1:r.tick<=5?2:r.tick<=15?3:4;strip.querySelectorAll('[data-mv-pill]').forEach(pill=>{const n=Number(pill.dataset.mvPill);if(pill.classList){pill.classList.toggle('active',stage>0&&n===stage);pill.classList.toggle('done',stage>0&&n<stage);}});}
function table(id,heads,rows){const t=el('table');t.className='matrix-table';const h=el('thead'),hr=el('tr');heads.forEach(v=>{const th=el('th',v);th.setAttribute('scope','col');hr.append(th);});h.append(hr);const b=el('tbody');rows.forEach(values=>{const tr=el('tr');values.forEach(v=>tr.append(el('td',v)));b.append(tr);});t.append(h,b);$(id).replaceChildren(t);}
function chart(id,series,xLabel,yLabel,opts={}){const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 640 290');svg.setAttribute('role','img');svg.setAttribute('aria-label',xLabel+'与'+yLabel+'；蓝色原坐标，绿色标准化。');const points=series.flatMap(s=>s.points),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);let minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);if(maxX===minX)maxX=minX+1;if(maxY===minY)maxY=minY+1;const x=v=>58+(v-minX)/(maxX-minX)*555,y=v=>240-(v-minY)/(maxY-minY)*205;const add=(tag,attrs,text)=>{const n=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,String(v)));if(text!==undefined)n.textContent=text;svg.append(n);};add('path',{d:'M58 30V240H615',fill:'none',stroke:'#9aabc1'});for(let i=0;i<=4;i++){const v=minY+(maxY-minY)*i/4;add('text',{x:52,y:y(v)+4,'text-anchor':'end','font-size':11},Math.abs(v)>=1000||v!==0&&Math.abs(v)<.001?v.toExponential(1):Number(v.toFixed(3)).toString());}add('text',{x:58,y:261,'font-size':11},fmt(minX));add('text',{x:610,y:261,'text-anchor':'end','font-size':11},fmt(maxX));add('text',{x:350,y:283,'text-anchor':'middle','font-size':12},xLabel);add('text',{x:60,y:17,'font-size':12},yLabel);if(opts.cursorX!==undefined){const cx=x(opts.cursorX);add('line',{x1:cx,y1:30,x2:cx,y2:240,stroke:'#b7c8e6','stroke-dasharray':'4 3','stroke-width':1.2});}if(opts.badge){add('text',{x:610,y:17,'text-anchor':'end','font-size':11.5,fill:'#2c4a76','font-weight':600},opts.badge);}series.forEach((s,i)=>{const color=i===0?'#3866d9':'#188778';add('polyline',{points:s.points.map(p=>x(p[0])+','+y(p[1])).join(' '),fill:'none',stroke:color,'stroke-width':2.5});s.points.forEach((p,idx)=>{const isLatest=opts.highlightLast&&idx===s.points.length-1;const attrs={cx:x(p[0]),cy:y(p[1]),r:isLatest?5.2:2,fill:color};if(isLatest){attrs.stroke='#ffffff';attrs['stroke-width']=1.8;if(opts.animate)attrs.class='anim-pulse';}add('circle',attrs);if(isLatest&&s.stopped){add('text',{x:Math.min(606,x(p[0])+8),y:Math.max(42,y(p[1])-6),'font-size':11,fill:'#a33e35','font-weight':700},'✕ 停');}});});$(id).replaceChildren(svg);}
function renderContour(r,animate){const host=$('mvContour');if(!host)return;const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 640 290');svg.setAttribute('role','img');svg.setAttribute('aria-label','每组权重先优化截距时的损失等高线与同步轨迹；蓝色原坐标，绿色标准化。');const add=(tag,attrs,text)=>{const n=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,String(v)));if(text!==undefined)n.textContent=text;svg.append(n);};const p=r.scaler,unit=r.config.unit,isConst=p.constant[1];const rawPts=r.raw.history.map(s=>[s.w[0],s.w[1]*unit]);const scaledPts=r.scaled.history.map(s=>{const orig=toRaw({w:s.w,b:s.b},p);return [orig.w[0],orig.w[1]*unit];});const minX=-.5,maxX=3.8,minY=-.8,maxY=4.2;const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));const x=v=>64+(clamp(v,minX,maxX)-minX)/(maxX-minX)*540,y=v=>240-(clamp(v,minY,maxY)-minY)/(maxY-minY)*205;const rx=dx=>dx/(maxX-minX)*540,ry=dy=>dy/(maxY-minY)*205;add('path',{d:'M64 30V240H608',fill:'none',stroke:'#9aabc1'});add('text',{x:64,y:17,'font-size':12,fill:'#23364b'},'w₂·倍率（物理活动权重）');add('text',{x:340,y:283,'text-anchor':'middle','font-size':12,fill:'#23364b'},'w₁（预订组权重）');add('text',{x:608,y:17,'text-anchor':'end','font-size':11.5,fill:'#52677f'},isConst?'常数列：最低 J*=4.5':unit>1?'图中 u₂ 曲率为 1，未折算 w₂ 曲率为 '+unit*unit:'两轴显示比例不同');if(isConst){for(const d of [.4,.9,1.5]){add('line',{x1:x(2-d),y1:34,x2:x(2-d),y2:236,stroke:'#c8d6ec','stroke-dasharray':'4 3'});add('line',{x1:x(2+d),y1:34,x2:x(2+d),y2:236,stroke:'#c8d6ec','stroke-dasharray':'4 3'});}add('line',{x1:x(2),y1:34,x2:x(2),y2:236,stroke:'#188778','stroke-width':1.6,'stroke-dasharray':'6 3'});add('text',{x:x(2)+6,y:48,'font-size':11,fill:'#176f60'},'最优谷线 w₁=2');}else{
  const clip=document.createElementNS(ns,'clipPath'),windowRect=document.createElementNS(ns,'rect');
  clip.setAttribute('id','mvContourWindow');
  for(const [name,value] of Object.entries({x:64,y:35,width:540,height:205}))windowRect.setAttribute(name,String(value));
  clip.append(windowRect);svg.append(clip);
  for(const lvl of [.25,1,2.5,5]){const rad=Math.sqrt(2*lvl);add('ellipse',{'clip-path':'url(#mvContourWindow)',cx:x(2),cy:y(3),rx:rx(rad),ry:ry(rad),fill:'none',stroke:'#cedbf0','stroke-width':1.1,'stroke-dasharray':lvl===.25?'':'4 3'});add('text',{x:x(2)+6,y:y(3-rad)+3,'font-size':10,fill:'#7b8fa8'},'J*='+lvl);}add('text',{x:x(2),y:y(3)+4,'text-anchor':'middle','font-size':14,fill:'#176f60','font-weight':700},'★');add('text',{x:x(2)+10,y:y(3)-8,'font-size':11,fill:'#176f60'},'最优点 (2, 3)');}for(const [vx,label] of [[0,'0'],[1,'1'],[2,'2'],[3,'3']])add('text',{x:x(vx),y:259,'text-anchor':'middle','font-size':11,fill:'#65788c'},label);for(const [vy,label] of [[0,'0'],[1,'1'],[2,'2'],[3,'3'],[4,'4']])add('text',{x:56,y:y(vy)+4,'text-anchor':'end','font-size':11,fill:'#65788c'},label);const drawLane=(pts,color,stopped,tag)=>{
  // Intersect each segment with the visible rectangle before mapping to pixels.
  const inside=([a,b])=>a>=minX&&a<=maxX&&b>=minY&&b<=maxY;
  pts.forEach((point,i)=>{
    const latest=i===pts.length-1;
    if(i){
      const previous=pts[i-1],delta=point.map((v,j)=>v-previous[j]);
      let enter=0,leave=1;
      for(const [j,low,high] of [[0,minX,maxX],[1,minY,maxY]]){
        if(!delta[j]){
          if(previous[j]<low||previous[j]>high)leave=-1;
          continue;
        }
        const a=(low-previous[j])/delta[j],b=(high-previous[j])/delta[j];
        enter=Math.max(enter,Math.min(a,b));
        leave=Math.min(leave,Math.max(a,b));
      }
      if(enter<=leave){
        const at=t=>[x(previous[0]+t*delta[0]),y(previous[1]+t*delta[1])];
        const [x1,y1]=at(enter),[x2,y2]=at(leave);
        add('line',{x1,y1,x2,y2,stroke:color,'stroke-width':2.4});
        if(!inside(point))add('path',{d:'M-10 -5L0 0L-10 5Z',fill:color,transform:`translate(${x2} ${y2}) rotate(${Math.atan2(y2-y1,x2-x1)*180/Math.PI})`});
      }
    }
    if(!inside(point))return;
    const cx=x(point[0]),cy=y(point[1]);
    add('circle',{cx,cy,r:latest?5.5:2.2,fill:color,stroke:'#fff','stroke-width':latest?1.8:0,class:animate&&latest?'anim-pulse':''});
    if(latest)add('text',{x:clamp(cx+8,70,540),y:clamp(cy+(color==='#3866d9'?-8:14),42,232),'font-size':11,fill:color},tag+(stopped?' 停':''));
  });
};
drawLane(rawPts,'#3866d9',r.raw.stopped,'原坐标');drawLane(scaledPts,'#188778',r.scaled.stopped,'标准化');host.replaceChildren(svg);}
function renderRaceGap(r,animate){
  const box=$('mvRaceGap');
  if(!box)return;
  const item=(label,value)=>{
    const row=el('span');
    row.append(el('strong',label),el('span',value));
    return row;
  };
  const show=(lane,label)=>{
    const s=lane.history.at(-1),previous=lane.history.at(-2);
    const raw=lane===r.raw?s:toRaw(s,r.scaler);
    const x=raw.w[0],y=raw.w[1]*r.config.unit,best=11-2*x-2*y;
    const optimum=((x-2)**2+(r.config.constant?9:(y-3)**2))/2;
    const outside=[x<-.5?'左':x>3.8?'右':'',y<-.8?'下':y>4.2?'上':''].join('');
    const trend=previous?'，上一步 J='+shortFmt(previous.train.loss)+(s.train.loss>previous.train.loss?'，上升':s.train.loss<previous.train.loss?'，下降':'，持平'):'';
    return item(label+' · 步 '+s.step+' · η='+r.config.eta+(lane.stopped?' 已停':'')+(outside?' · 向'+outside+'出界':''),
      '原单位 b='+shortFmt(raw.b)+'，b*='+shortFmt(best)+'，J*='+shortFmt(optimum)+'，截距多付 '+shortFmt((raw.b-best)**2/2)+'，实际 J='+shortFmt(s.train.loss)+trend);
  };
  const diff=r.raw.history.at(-1).train.loss-r.scaled.history.at(-1).train.loss;
  const leader=Math.abs(diff)<1e-9?'两路持平':diff<0?'原坐标当前损失更低':'标准化当前损失更低';
  box.replaceChildren(item('进度：','第 '+r.tick+' / '+Math.max(RACE_STEPS,r.tick)+' 步'),show(r.raw,'原坐标（蓝）'),show(r.scaled,'标准化（绿）'),item('当前损失差 ΔJ：',shortFmt(Math.abs(diff))+' · '+leader));
  if(animate)pulseEl(box);
}
function invalidate(message){state.result=null;$('mvResults').hidden=true;$('mvError').textContent='';$('mvStatus').textContent=message||'参数已改变，旧轨迹隐藏；请重新初始化或更新。';$('mvStep').disabled=false;$('mvMany').disabled=false;updateStagePills();if(player)player.sync();}
function read(){return {unit:$('mvUnit').value,eta:$('mvEta').value,constant:$('mvConstant').checked};}
function renderProbe(r){try{const x=[number($('mvX1').value,'新样本预订组数',0,10),number($('mvX2').value,'新样本活动分钟',0,10)*r.config.unit],z=transform(x,r.scaler);table('mvNew',['新样本原坐标','沿用训练z','原坐标预测 / 本','标准化预测 / 本'],[[x.map(fmt).join(', '),z.map(fmt).join(', '),fmt(predict(r.raw.model,x)),fmt(predict(r.scaled.model,z))]]);}catch(error){const out=el('p','新样本输入无效，旧预测已清除。'+error.message+'；训练状态保留，可继续更新。');out.className='mv-error';out.setAttribute('role','status');$('mvNew').replaceChildren(out);}}
function render(animate=false){const r=state.result;if(!r)return;$('mvResults').hidden=false;const p=r.scaler;table('mvData',['ID / 集合','x₁（预订组）','x₂（当前单位）','y（本）','z₁','z₂'],r.rows.map((row,i)=>[row.id+' / '+(row.split==='train'?'训练':'验证'),row.x[0],row.x[1],row.y,fmt(r.standardized[i].x[0]),fmt(r.standardized[i].x[1])]));$('mvScale').textContent='仅在训练集拟合（'+p.fitIds.join('、')+'）：μ=['+p.mean.map(fmt).join(', ')+']，σ=['+p.scale.map(fmt).join(', ')+']。'+(p.constant[1]?'第二列训练方差0，σ₂ 回退为 1，训练 z₂ 全为 0，该特征的独立效应不可辨认。':'按总体方差（分母 n = 4）计算，新样本沿用这组统计量。');
 const lanes=[['raw','原坐标（蓝）'],['scaled','标准化（绿）']];table('mvModels',['路径 / 已接受步数','当前参数（原 w/b，标准 θ/β）','换回原坐标 w₁ / w₂ / b','训练 J / MSE','验证 J / MSE','当前坐标训练梯度（两权重 / 截距）'],lanes.map(([key,name])=>{const lane=r[key],s=lane.history.at(-1),original=key==='scaled'?toRaw(lane.model,p):lane.model;return [name+' / '+s.step,[...s.w,s.b].map(fmt).join(' / '),[...original.w,original.b].map(fmt).join(' / '),fmt(s.train.loss)+' / '+fmt(s.train.mse),fmt(s.validation.loss)+' / '+fmt(s.validation.mse),[...s.gradient.dw,s.gradient.db].map(fmt).join(' / ')];}));
 renderProbe(r);
 renderRaceGap(r,animate);
 const rawLoss=r.raw.history.at(-1).train.loss,stdLoss=r.scaled.history.at(-1).train.loss;
 table('mvPredictions',['样本 / 标签','原坐标当前预测','标准化当前预测'],r.rows.map((row,i)=>[row.id+' / '+row.y,fmt(predict(r.raw.model,row.x)),fmt(predict(r.scaled.model,r.standardized[i].x))]));chart('mvLoss',lanes.map(([key])=>({points:r[key].history.map(s=>[s.step,s.train.loss]),stopped:r[key].stopped})),'已接受同步更新步','训练 J = MSE / 2',{highlightLast:true,animate,cursorX:r.tick,badge:'步 '+r.tick+' · ΔJ = '+shortFmt(Math.abs(rawLoss-stdLoss))});renderContour(r,animate);const center=p.mean[1];chart('mvSlice',lanes.map(([key])=>({points:[0,1,2,3,4].map(x1=>{const v=[x1,center];return [x1,predict(r[key].model,key==='raw'?v:transform(v,p))];}),stopped:r[key].stopped})),'预订组数 x₁（固定活动为训练均值）','预测销量 / 本',{highlightLast:false,animate:false});
 $('mvStatus').textContent='更新时钟 '+r.tick+'/200；两路共用 η = '+fmt(r.config.eta)+'、相同 J 与相同初始函数。'+lanes.map(([key,name])=>r[key].stopped?name+'已停止：'+r[key].reason:'').join(' ')+(r.tick>=200?' 已达到 200 步演示上限（触顶不代表已经收敛）。':'');$('mvStep').disabled=$('mvMany').disabled=r.tick>=200||r.raw.stopped&&r.scaled.stopped;updateStagePills();if(player)player.sync();}
function execute(count,animate=false){try{const c=config(read());if(!state.result||count===0){state.config=c;state.result=initialize(c);}if(count)advance(state.result,count);$('mvError').textContent='';render(animate);return true;}catch(e){invalidate('本次计算未完成；请修正输入。');$('mvError').textContent=e.message;return false;}}
function reset(){if(player)player.stop();state=makeState();$('mvUnit').value='1';$('mvEta').value='0.1';$('mvConstant').checked=false;$('mvX1').value='2';$('mvX2').value='4';invalidate('默认设置就绪；初始化查看同一预测函数。');}
['mvUnit','mvEta','mvConstant'].forEach(id=>$(id).addEventListener(id==='mvEta'?'input':'change',()=>{if(player)player.stop();invalidate();}));['mvX1','mvX2'].forEach(id=>$(id).addEventListener('input',()=>{if(state.result)renderProbe(state.result);}));$('mvInit').addEventListener('click',()=>{if(player)player.stop();execute(0,true);});$('mvStep').addEventListener('click',()=>{if(player)player.stop();execute(1,true);});$('mvMany').addEventListener('click',()=>{if(player)player.stop();execute(20,true);});$('mvReset').addEventListener('click',reset);$('mvFailure').addEventListener('click',()=>{reset();$('mvEta').value='3';execute(20,true);});
const mvToolbar=$('mvStep')&&$('mvStep').parentNode,mvLab=mvToolbar&&mvToolbar.parentNode;
if(globalThis.Lesson&&typeof globalThis.Lesson.attachPlayer==='function'&&mvToolbar){
  player=globalThis.Lesson.attachPlayer({
    mount:mvToolbar,
    insert:'after',
    label:'原坐标 vs 标准化梯度下降同步竞速演示',
    total:RACE_STEPS+1,
    current:()=>state.result?Math.min(RACE_STEPS+1,state.result.tick+1):0,
    step:()=>{
      if(!state.result)return execute(0,true);
      if(state.result.tick>=RACE_STEPS||state.result.raw.stopped&&state.result.scaled.stopped)return false;
      const ok=execute(1,true);
      if(!ok||!state.result)return false;
      return state.result.tick<RACE_STEPS&&!(state.result.raw.stopped&&state.result.scaled.stopped);
    },
    reset:()=>{
      state.result=null;$('mvResults').hidden=true;$('mvError').textContent='';$('mvStatus').textContent='准备重新播放 20 步双路同步竞速。';$('mvStep').disabled=false;$('mvMany').disabled=false;updateStagePills();
    },
    describe:(idx,max)=>{
      if(!state.result)return '准备就绪 · 点击播放演示原坐标(蓝) vs 标准化(绿) 20 步同步竞速';
      const r=state.result,rj=r.raw.history.at(-1).train.loss,sj=r.scaled.history.at(-1).train.loss;
      return '步 '+r.tick+'/'+RACE_STEPS+' · 原坐标 J='+shortFmt(rj)+' vs 标准化 J='+shortFmt(sj)+' · ΔJ='+shortFmt(Math.abs(rj-sj));
    },
    intervalMs:420,
    stopOnContainer:mvLab
  });
}
reset();
})(typeof globalThis!=='undefined'?globalThis:this);
