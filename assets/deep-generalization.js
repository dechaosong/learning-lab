(function(root){'use strict';if(typeof document==='undefined')return;const C=root.DeepGeneralization,$=id=>document.getElementById(id);if(!$('dgP'))return;let state=null,dirty=true;const fields={p:'dgP',decay:'dgDecay',mode:'dgMode',rate:'dgRate',seed:'dgSeed',patience:'dgPatience',minDelta:'dgDelta',early:'dgEarly'};const fmt=x=>x===0?'0':Math.abs(x)<1e-5||Math.abs(x)>1e6?x.toExponential(6):Number(x.toFixed(6)).toString(),axis=x=>Number(x.toPrecision(3)).toString(),vec=x=>'['+x.map(fmt).join(', ')+']';
function el(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);return n;}
function table(id,heads,rows){const t=el('table'),head=el('thead'),body=el('tbody'),tr=el('tr');t.className='matrix-table';heads.forEach(h=>{const th=el('th',h);th.setAttribute('scope','col');tr.append(th);});head.append(tr);rows.forEach(row=>{const r=el('tr');row.forEach(x=>r.append(el('td',x)));body.append(r);});t.append(head,body);$(id).replaceChildren(t);}
function plot(id,label,series,xLabel,yLabel){const w=720,h=310,s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox',`0 0 ${w} ${h}`);s.setAttribute('role','img');s.setAttribute('aria-label',label);const add=(tag,attrs,text)=>{const n=document.createElementNS(s.namespaceURI,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,String(v)));if(text!==undefined)n.textContent=text;s.append(n);};const points=series.flatMap(l=>l.points),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),xmin=Math.min(...xs),xmax=Math.max(xmin+1,...xs),ymin=Math.min(0,...ys),ymax=Math.max(ymin+.01,...ys),px=x=>72+570*(x-xmin)/(xmax-xmin),py=y=>245-200*(y-ymin)/(ymax-ymin);add('path',{d:'M72 35V245H650',stroke:'#93a5b5',fill:'none'});for(let i=0;i<=4;i++){add('text',{x:64,y:249-i*50,'text-anchor':'end','font-size':11},axis(ymin+(ymax-ymin)*i/4));add('text',{x:72+142.5*i,y:264,'text-anchor':'middle','font-size':11},axis(xmin+(xmax-xmin)*i/4));}
if(id==='dgHistoryPlot'){
  let best=state.history[0].intervention.validation;
  const delta=state.config.minDelta;
  const thresholds=[];
  for(const row of state.history.slice(1)){
    const limit=best-delta;
    if(limit>=0)thresholds.push([row.step-1,limit],[row.step,limit]);
    if(row.intervention.validation<limit)best=row.intervention.validation;
  }
  const next=best-delta;
  if(!state.step&&next>=0)thresholds.push([0,next],[1,next]);
  add('polyline',{points:thresholds.map(([x,y])=>px(x)+','+py(y)).join(' '),
    fill:'none',stroke:'#9c4120','stroke-width':2,'stroke-dasharray':'2 3'});
  add('circle',{cx:px(state.best.step),cy:py(state.bestValue),r:7,
    stroke:'#712e82','stroke-width':2,fill:'none'});
  $('dgBoundary').textContent='紫圈标出最佳步。棕色点线标出各步比较前的 best − min_delta。下一次验证损失须严格低于 '+
    fmt(next)+(next<0?'（低于图下界）。':'。');
}
series.forEach(l=>{add('polyline',{points:l.points.map(p=>px(p[0])+','+py(p[1])).join(' '),fill:'none',stroke:l.color,'stroke-width':2,'stroke-dasharray':l.dash||'none'});l.points.forEach(p=>add('circle',{cx:px(p[0]),cy:py(p[1]),r:2.5,fill:l.color}));});add('text',{x:72,y:20,'font-size':12},yLabel);add('text',{x:360,y:298,'text-anchor':'middle','font-size':12},xLabel);$(id).replaceChildren(s);}
function buttons(){const blocked=dirty||!state||state.stopped||state.ledger.attempts>=C.MAX_ATTEMPTS;['dgStep','dgMany'].forEach(id=>$(id).disabled=blocked);['dgRestore','dgProbe'].forEach(id=>$(id).disabled=dirty||!state);}
function render(){const h=state.history.at(-1),l=state.ledger;$('dgResults').hidden=false;$('dgStatus').textContent=`模型步 ${state.step}；累计接受 ${l.accepted}，求导尝试 ${l.attempts}/120，样本梯度读取 ${l.gradientReads}（两轨各 8/次），随机抽样 ${l.uniformDraws} 次。${state.stopped?'已早停：干预轨触发条件，两轨同时停止。':'已暂停；每次点击同步执行有限步更新。'}`;$('dgMetrics').textContent=`eval 模式平均半平方损失：基线 train=${fmt(h.base.train)} / validation=${fmt(h.base.validation)}；干预 train=${fmt(h.intervention.train)} / validation=${fmt(h.intervention.validation)}。最佳干预验证损失 = ${fmt(state.bestValue)}（第 ${state.best.step} 步）；连续未改善 = ${state.bad}/${state.config.patience}。`;
$('dgRng').textContent=`训练掩码随机数种子 = ${state.config.seed}；当前状态 = ${state.rng.value}，当前分支抽样次数 = ${state.rng.calls}（恢复检查点会回退当前分支随机状态，但累计抽样次数不回退）。两轨 Adam 步数 t = ${state.base.t}/${state.intervention.t}；固定 β₁ = 0.9，β₂ = 0.999，ε = 1e−8。`;
table('dgData',['样本 ID','x','y','噪声','基线 eval ŷ','干预 eval ŷ'],[...C.DATA.train,...C.DATA.validation].map(r=>[r.id,fmt(r.x),fmt(r.y),fmt(r.noise),fmt(C.forward(state.base.theta,r.x).prediction),fmt(C.forward(state.intervention.theta,r.x).prediction)]));
table('dgParameters',['索引 / 参数','基线 θ','干预 θ','干预 m','干预 v','是否衰减'],state.base.theta.map((x,i)=>[`${i} / ${i<4?'a'+i:i<8?'b'+(i-4):i<12?'v'+(i-8):'c'}`,fmt(x),fmt(state.intervention.theta[i]),fmt(state.intervention.m[i]),fmt(state.intervention.v[i]),C.penalized(i)?'是':'否（偏置）']));
const colors=['#147e86','#275fab','#b76b25','#8b5692'];plot('dgHistoryPlot','实际接受步的 eval 训练与验证损失',[[ 'base','train'],['base','validation'],['intervention','train'],['intervention','validation']].map(([lane,key],i)=>({points:state.history.map(h=>[h.step,h[lane][key]]),color:colors[i],dash:key==='validation'?'6 4':''})),'当前分支接受的更新步（恢复可回退）','平均半平方损失（线性纵轴，动态缩放）');
const grid=Array.from({length:41},(_,i)=>-1+2*i/40);plot('dgFitPlot','当前 eval 模型与目标函数曲线', [{color:'#6b7e8e',dash:'4 4',points:grid.map(x=>[x,C.target(x)])},{color:colors[0],points:grid.map(x=>[x,C.forward(state.base.theta,x).prediction])},{color:colors[2],points:grid.map(x=>[x,C.forward(state.intervention.theta,x).prediction])}],'输入 x','输出 ŷ（线性纵轴，动态缩放）');
table('dgHistory',['模型步','基线 train','基线 validation','干预 train','干预 validation'],state.history.map(h=>[h.step,fmt(h.base.train),fmt(h.base.validation),fmt(h.intervention.train),fmt(h.intervention.validation)]));
$('dgLast').textContent=state.last?`最近一次更新的训练模式采样损失：基线 ${fmt(state.last.baseSampledLoss)}，干预 ${fmt(state.last.interventionSampledLoss)}（与上方不开启 Dropout 的 eval 损失不同）。下表展示该步更新前的随机数与掩码，当前模型参数则是更新后的结果。`:'尚未执行更新，暂无训练掩码。';

const strip=$('dgMaskRow');
strip.replaceChildren();
if(state.last){
  strip.append(el('p','T1 的四条隐藏通路使用更新前的激活和本步随机数。拟合曲线使用更新后的参数，评估时四路乘数都为 1。'));
  state.last.masks[0].forEach((factor,j)=>{
    const branch=el('span','h'+j+(factor===0?' × 0 丢弃':' × '+fmt(factor)+' 保留'));
    const border=factor===0?'dashed #ac4c24':'solid #17786a';
    branch.setAttribute('style','display:inline-block;padding:.35em .6em;margin:.2em;border:2px '+border);
    strip.append(branch);
  });
}
table('dgMasks',['样本 / 隐藏单元 j','随机数 U（最近一步）','基线乘数','干预乘数'],state.last?state.last.uniforms.flatMap((row,i)=>row.map((u,j)=>['T'+(i+1)+' / '+j,fmt(u),1,fmt(state.last.masks[i][j])])):[]);buttons();}
function invalidateProbe(){$('dgProbeTable').hidden=true;$('dgProbeTable').replaceChildren();$('dgProbeStatus').textContent='';$('dgProbeError').textContent='';}
function read(){const c={};Object.entries(fields).forEach(([k,id])=>c[k]=k==='early'?$(id).value==='true':$(id).value);return c;}
function apply(){dirty=true;$('dgResults').hidden=true;invalidateProbe();$('dgError').textContent='';try{state=C.initialize(read());dirty=false;render();}catch(e){$('dgError').textContent=e.message;buttons();}}
function preset(c={}){const v={...C.DEFAULT,...c};Object.entries(fields).forEach(([k,id])=>$(id).value=String(v[k]));apply();}
function run(n){if(dirty)return;const r=C.advance(state,n);state=r.state;$('dgError').textContent=r.error||'';render();invalidateProbe();}
Object.values(fields).forEach(id=>{for(const event of ['input','change'])$(id).addEventListener(event,()=>{dirty=true;$('dgResults').hidden=true;invalidateProbe();$('dgStatus').textContent='配置已编辑；旧结果失效，请应用配置。';$('dgError').textContent='';buttons();});});
$('dgApply').addEventListener('click',apply);$('dgReset').addEventListener('click',()=>preset());$('dgStep').addEventListener('click',()=>run(1));$('dgMany').addEventListener('click',()=>run(10));$('dgPause').addEventListener('click',()=>{const s=$('dgStatus').textContent;if(!s.includes('无后台定时训练'))$('dgStatus').textContent=s+' 已暂停，无后台定时训练。';});$('dgRestore').addEventListener('click',()=>{invalidateProbe();try{state=C.restore(state);$('dgError').textContent='';render();}catch(e){$('dgError').textContent=e.message;}});
$('dgIdentity').addEventListener('click',()=>preset({p:0,mode:'none',decay:0,early:false}));$('dgHighDrop').addEventListener('click',()=>preset({p:.8,decay:0,mode:'none'}));$('dgEarlyCase').addEventListener('click',()=>preset({minDelta:1,patience:3}));$('dgFailure').addEventListener('click',()=>{preset({rate:1e308});run(1);});
['dgProbeX','dgProbeP','dgProbeSeed'].forEach(id=>{for(const event of ['input','change'])$(id).addEventListener(event,invalidateProbe);});
$('dgProbe').addEventListener('click',()=>{invalidateProbe();try{const a=C.probe(state,$('dgProbeX').value,$('dgProbeP').value,$('dgProbeSeed').value);$('dgProbeError').textContent='';$('dgProbeStatus').textContent=`独立探针：seed = ${a.seed}，p = ${a.p}，抽取 4 个随机数（不影响训练随机流、预算或检查点）。train ŷ=${fmt(a.train.prediction)}；eval ŷ=${fmt(a.evaluation.prediction)}。`;table('dgProbeTable',['j','z','h = tanh(z)','独立 U','训练乘数','train h̃','eval h'],a.train.h.map((h,j)=>[j,fmt(a.train.z[j]),fmt(h),fmt(a.uniforms[j]),fmt(a.train.mask[j]),fmt(a.train.d[j]),fmt(h)]));$('dgProbeTable').hidden=false;}catch(e){invalidateProbe();$('dgProbeError').textContent=e.message;}});
function optimizer(){try{const names=['dgTheta0','dgTheta1','dgG0','dgG1','dgOptRate','dgOptDecay'],v=names.map(id=>C.number($(id).value,id,id==='dgOptRate'?1e-6:id==='dgOptDecay'?0:-100,id==='dgOptRate'?10:100)),lane={theta:v.slice(0,2),m:[0,0],v:[0,0],t:0},g=v.slice(2,4),opts={rate:v[4],decay:v[5]},a=C.adam(lane,g,{...opts,mode:'l2'}),b=C.adam(lane,g,{...opts,mode:'adamw'});table('dgOptTable',['方式 / 坐标','实际梯度 g̃','m₁','v₁','m̂₁','v̂₁','解耦减量','θ₁'],['L2','AdamW'].flatMap((name,k)=>[0,1].map(i=>{const r=k?b:a;return [name+' / '+i,fmt(r.details.used[i]),fmt(r.m[i]),fmt(r.v[i]),fmt(r.details.mhat[i]),fmt(r.details.vhat[i]),fmt(r.details.shrink[i]),fmt(r.theta[i])];})));$('dgOptTable').hidden=false;$('dgOptError').textContent='';}catch(e){$('dgOptTable').hidden=true;$('dgOptError').textContent=e.message;}}
['dgTheta0','dgTheta1','dgG0','dgG1','dgOptRate','dgOptDecay'].forEach(id=>$(id).addEventListener('input',()=>{$('dgOptTable').hidden=true;}));$('dgOptRun').addEventListener('click',optimizer);preset();optimizer();
})(typeof globalThis!=='undefined'?globalThis:this);
