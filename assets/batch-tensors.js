(function (root) {
'use strict';
const DEFAULTS = Object.freeze({x:'1, 2\n-1, 1\n2, 0',w:'1, -1\n0.5, 1',b:'0.5, -0.5',v:'2\n-1',c:'0.25',y:'2\n-1\n3',reduction:'mean'});
const clean = n => n === 0 ? 0 : n;
function number(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') throw Error('请输入有限十进制数值');
  const s = String(raw).trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)) throw Error('数值不能为空，且须为有限十进制数');
  const n = Number(s);
  if (!Number.isFinite(n) || Math.abs(n)>1000 || (n!==0 && Math.abs(n)<1e-6) || (n===0 && /[1-9]/.test(s.split(/e/i)[0]))) throw Error('输入绝对值须 ≤ 1000；非零数须 ≥ 0.000001，零与负数均合法');
  return clean(n);
}
function matrix(a) {
  if (!Array.isArray(a) || a.length<1 || a.length>6 || !Array.isArray(a[0]) || a[0].length<1 || a[0].length>4) throw Error('矩阵不能为空，支持 1–6 行、1–4 列');
  const width=a[0].length;
  return a.map(row=>{if (!Array.isArray(row)||row.length!==width) throw Error('矩阵必须为矩形，每行列数一致'); return row.map(number);});
}
function parse(raw) {
  if(typeof raw!=='string'||!raw.trim()) throw Error('矩阵不能为空');
  return matrix(raw.trim().replace(/，/g,',').split(/[;\n]/).map(row=>{
    if(!row.trim()) throw Error('矩阵不能含空行');
    return row.trim().includes(',')?row.trim().split(',').map(number):row.trim().split(/\s+/).map(number);
  }));
}
function shape(a) { return [a.length,a[0].length]; }
function sameShape(a,s,name) { if(a.length!==s[0]||a[0].length!==s[1]) throw Error(name+'形状须为('+s.join(',')+')，实际为('+shape(a).join(',')+')'); }
function config(raw) {
  if(!raw||typeof raw!=='object') throw Error('需要完整实验输入');
  const read=k=>typeof raw[k]==='string'?parse(raw[k]):matrix(raw[k]);
  const x=read('x'),w=read('w'),b=read('b'),v=read('v'),y=read('y'),c=number(raw.c),reduction=raw.reduction;
  sameShape(x,[x.length,2],'X'); sameShape(w,[2,2],'W'); sameShape(b,[1,2],'b（按一行两个数输入，语义为向量 (2,)）'); sameShape(v,[2,1],'v'); sameShape(y,[x.length,1],'y（每样本一个标签，须保留列轴）');
  if(!['mean','sum'].includes(reduction)) throw Error('归约方式只支持 mean 或 sum');
  return {x,w,b:b[0],v,c,y,reduction,batch:x.length};
}
function finite(n) { if(!Number.isFinite(n)) throw Error('计算超出有限数值范围'); return clean(n); }
// 本内核固定二维前向，所有点积实际执行标量乘加；并未依赖NumPy/PyTorch。
function forward(raw) {
  const q=config(raw),{x,w,b,v,c,y,batch,reduction}=q;
  const p=x.map(row=>[0,1].map(j=>finite(row[0]*w[0][j]+row[1]*w[1][j])));
  const z=p.map(row=>row.map((n,j)=>finite(n+b[j]))),h=z.map(row=>row.map(n=>Math.max(0,n)));
  const prediction=h.map(row=>[finite(row[0]*v[0][0]+row[1]*v[1][0]+c)]);
  const residual=prediction.map((row,i)=>[finite(row[0]-y[i][0])]);
  const losses=residual.map(row=>[finite(.5*row[0]*row[0])]);
  const total=finite(losses.reduce((s,row)=>s+row[0],0)),mean=finite(total/batch),denominator=reduction==='mean'?batch:1;
  const d=residual.map(row=>[finite(row[0]/denominator)]);
  const hiddenDelta=z.map((row,i)=>row.map((n,j)=>finite(n>0?d[i][0]*v[j][0]:0)));
  const gradient={w:[0,1].map(k=>[0,1].map(j=>finite(x.reduce((s,row,i)=>s+row[k]*hiddenDelta[i][j],0)))),b:[0,1].map(j=>finite(hiddenDelta.reduce((s,row)=>s+row[j],0))),v:[0,1].map(j=>[finite(h.reduce((s,row,i)=>s+row[j]*d[i][0],0))]),c:finite(d.reduce((s,row)=>s+row[0],0))};
  return {q,p,z,h,prediction,residual,losses,total,mean,denominator,loss:reduction==='mean'?mean:total,d,hiddenDelta,gradient};
}
function broadcastShape(a,b) {
  for(const s of [a,b]) if(!Array.isArray(s)||s.some(n=>!Number.isInteger(n)||n<1)) throw Error('轴长度须为正整数；标量形状用[]');
  const result=[];
  for(let k=1;k<=Math.max(a.length,b.length);k++) {const x=a[a.length-k]??1,y=b[b.length-k]??1; if(x!==y&&x!==1&&y!==1) throw Error('广播失败：右端匹配的轴长度 '+x+' 与 '+y+' 不相等，且均不为 1'); result.unshift(Math.max(x,y));}
  return result;
}
function reduction(a,axis,op,keepdims) {
  if(!Array.isArray(a)||!a.length||!Array.isArray(a[0])||!a[0].length||a.some(row=>!Array.isArray(row)||row.length!==a[0].length||row.some(n=>typeof n!=='number'||!Number.isFinite(n)))) throw Error('归约需要非空有限矩形矩阵');
  if(![0,1].includes(axis)||!['sum','mean'].includes(op)||typeof keepdims!=='boolean') throw Error('汇总轴须为 0 或 1，操作须为 sum 或 mean');
  const groups=axis===0?a[0].map((_,j)=>a.map(row=>row[j])):a;
  const count=axis===0?a.length:a[0].length,values=groups.map(group=>finite(group.reduce((s,n)=>s+n,0)/(op==='mean'?count:1)));
  return {groups,values,count,shape:keepdims?(axis===0?[1,a[0].length]:[a.length,1]):[values.length],data:keepdims?(axis===0?[values]:values.map(n=>[n])):values};
}
// 故障对照从同一次有效前向生成，只改变被诊断的一项语义。
function diagnose(r,mode) {
  const B=r.q.batch;
  if(mode==='bias-column') {
    const outShape=broadcastShape([B,2],[2,1]);
    const out=Array.from({length:outShape[0]},(_,i)=>r.p[B===1?0:i].map(n=>finite(n+r.q.b[i])));
    return {shape:outShape,data:out,correct:false,note:B===1?'形状可以广播，但结果从 (1, 2) 扩成了 (2, 2)，凭空多出了一行样本。':'形状可广播，但语义错误：第一行全加了 b₁，第二行全加了 b₂；正确做法是每一行的第 j 列加上 bⱼ。'};
  }
  if(mode==='target-flat') {
    const outShape=broadcastShape([B,1],[B]);
    const data=r.prediction.map(row=>r.q.y.map(target=>finite(.5*(row[0]-target[0])**2)));
    const wrong=finite(data.flat().reduce((s,n)=>s+n,0)/(r.q.reduction==='mean'?B*B:1));
    return {shape:outShape,data,correct:B===1,loss:wrong,note:B===1?'单样本时恰好退化为同一个配对，错误暂时被掩盖；一旦换成多样本，就会变成全配对矩阵。':'形状可广播，但把每个预测与全部标签两两配对。只有主对角线属于原任务，错误归约的总项数变成了 B²。'};
  }
  if(mode==='axis-flat'||mode==='axis-keep') {
    const keep=mode==='axis-keep',red=reduction(r.h,1,'mean',keep),outShape=broadcastShape([B,2],red.shape);
    const data=r.h.map((row,i)=>row.map((n,j)=>finite(n-(keep?red.values[i]:red.values[red.values.length===1?0:j]))));
    return {shape:outShape,data,correct:keep||B===1,red,note:keep?'沿 axis=1 求每行隐藏特征均值，保留 (B, 1) 后每行减去自己的均值（仅作中心化对照，不改写网络本身）。':B===1?'只有一行时，长度为 1 的结果碰巧作用于整行；这无法验证多行情况下的轴语义。':'形状碰巧可广播，但一维长度 B 匹配到了最右边的隐藏轴，把样本统计量当成了列统计量。'};
  }
  if(mode==='bias-row') return {shape:[B,2],data:r.z,correct:true,note:'b:(2,) 从右端匹配为 (1, 2)，沿样本轴复用；所有行共享这两个偏置，不需要按样本复制参数。'};
  throw Error('未知故障模式');
}
const api={DEFAULTS,number,matrix,parse,config,forward,broadcastShape,reduction,diagnose};
root.BatchTensors=api; if(typeof module!=='undefined'&&module.exports) module.exports=api;
if(typeof document==='undefined') return;
const $=id=>document.getElementById(id); if(!$('btNext')) return;
const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);return e;};
const fmt=n=>n===0?'0':Math.abs(n)<1e-5||Math.abs(n)>=1e7?n.toExponential(6):String(Number(n.toFixed(8)));
const shp=s=>'('+s.join(', ')+(s.length===1?',':'')+')';
function table(id,headers,rows,caption,mark) {
  const t=el('table');t.className='matrix-table';t.append(el('caption',caption));
  const head=el('thead'),tr=el('tr');headers.forEach(s=>{const c=el('th',s);c.setAttribute('scope','col');tr.append(c);});head.append(tr);t.append(head);
  const body=el('tbody');rows.forEach((row,i)=>{const tr=el('tr');row.forEach((s,j)=>{const td=el(j===0?'th':'td',s);if(j===0)td.setAttribute('scope','row');if(mark)td.className=mark(i,j)||'';tr.append(td);});body.append(tr);});t.append(body);$(id).replaceChildren(t);
}
function grid(id,title,a,mark) {table(id,['行 / 列',...a[0].map((_,j)=>j+1)],a.map((row,i)=>[''+(i+1),...row.map(fmt)]),title+' · '+shp([a.length,a[0].length]),mark);}
let result=null,stage=0;
function clearFault() {$('btFaultResult').hidden=true;$('btFaultError').textContent='';}
function invalidate() {
  result=null;stage=0;$('btResults').hidden=true;for(let i=1;i<=5;i++)$('btStage'+i).hidden=true;
  $('btError').textContent='';$('btStatus').textContent='0/5 阶段 · 输入已变更，请重新计算。';$('btNext').disabled=false;$('btFaultRun').disabled=true;clearFault();
}
function read(){return {x:$('btX').value,w:$('btW').value,b:$('btB').value,v:$('btV').value,c:$('btC').value,y:$('btY').value,reduction:$('btReduction').value};}
function sampleOptions(B) {const selected=Number($('btSample').value)||0;const options=[];for(let i=0;i<B;i++){const o=el('option','样本 '+(i+1));o.value=String(i);options.push(o);}$('btSample').replaceChildren(...options);$('btSample').value=String(Math.min(selected,B-1));}
function trace() {
  if(!result)return;
  const r=result,q=r.q,i=Number($('btSample').value),j=Number($('btHidden').value);
  if(stage===5){
    grid('btDGrid','每行对共享偏置 b 的梯度贡献 D',r.hiddenDelta,(a,b)=>a===i&&b?'bt-row':'');
    if(!$('btFaultResult').hidden&&$('btFaultMode').value==='target-flat')drawPairs(diagnose(r,'target-flat'));
  }
  grid('btXGrid','X · batch × features',q.x,(a,b)=>a===i&&b>0?'bt-row':'');
  grid('btWGrid','W · features × hidden',q.w,(_,b)=>b===j+1?'bt-col':'');
  grid('btPGrid','P = XW · batch × hidden',r.p,(a,b)=>a===i&&b===j+1?'bt-active':'');
  $('btDot').textContent='当前追踪 P['+(i+1)+','+(j+1)+'] = ('+fmt(q.x[i][0])+') × ('+fmt(q.w[0][j])+') + ('+fmt(q.x[i][1])+') × ('+fmt(q.w[1][j])+') = '+fmt(r.p[i][j])+'。蓝色高亮样本行，青色高亮隐藏列，共同求和的轴是 2 个输入特征。';
  if(stage>=2){grid('btZGrid','Z = P + b',r.z,(a,b)=>a===i&&b===j+1?'bt-active':'');grid('btHGrid','H = ReLU(Z)',r.h,(a,b)=>a===i&&b===j+1?'bt-active':'');$('btSingleHidden').textContent='单样本核对：z['+(j+1)+'] = '+fmt(r.p[i][j])+' + ('+fmt(q.b[j])+') = '+fmt(r.z[i][j])+'；h['+(j+1)+'] = max(0, '+fmt(r.z[i][j])+') = '+fmt(r.h[i][j])+'。结果与单独算这一行完全一致。';}
  if(stage>=3)$('btSingleOutput').textContent='样本 '+(i+1)+'：ŷ = ('+fmt(r.h[i][0])+') × ('+fmt(q.v[0][0])+') + ('+fmt(r.h[i][1])+') × ('+fmt(q.v[1][0])+') + ('+fmt(q.c)+') = '+fmt(r.prediction[i][0])+'；真实标签 y = '+fmt(q.y[i][0])+'（回归输出，不经过 sigmoid）。';
}
function render() {
  const r=result,q=r.q,B=q.batch;
  $('btResults').hidden=false;for(let k=1;k<=5;k++)$('btStage'+k).hidden=stage<k;
  $('btStatus').textContent=stage+'/5 阶段 · 共 '+B+' 个样本，共享 9 个参数 · '+(stage===5?'已完成前向、损失归约与梯度计算（未更新参数）。':'后续阶段尚未展开。');
  $('btNext').disabled=stage===5;$('btFaultRun').disabled=stage<5;
  $('btShapeFlow').textContent='X '+shp([B,2])+' → XW '+shp([B,2])+(stage>=2?' → Z / H '+shp([B,2]):'')+(stage>=3?' → ŷ '+shp([B,1]):'')+(stage>=4?' → ℓ '+shp([B,1])+' → L ()':'');
  table('btDots',['输出格','逐项乘加（沿输入特征 k 求和）','结果'],r.p.flatMap((row,i)=>row.map((n,j)=>['P['+(i+1)+','+(j+1)+']',q.x[i].map((x,k)=>'('+fmt(x)+') × ('+fmt(q.w[k][j])+')').join(' + '),fmt(n)])),'每格都是两个特征的点积，样本之间互不干扰');
  if(stage>=2)table('btActivations',['样本 / 隐藏','P + 对应列偏置 = Z','ReLU(Z)'],r.z.flatMap((row,i)=>row.map((n,j)=>[(i+1)+' / '+(j+1),fmt(r.p[i][j])+' + ('+fmt(q.b[j])+') = '+fmt(n),'max(0, '+fmt(n)+') = '+fmt(r.h[i][j])])),'偏置只有 2 项并沿样本行复用；ReLU 逐元素计算');
  if(stage>=3)table('btOutputs',['样本','h₁v₁ + h₂v₂ + c','预测 ŷ','标签 y'],r.prediction.map((row,i)=>[i+1,r.h[i].map((n,j)=>'('+fmt(n)+') × ('+fmt(q.v[j][0])+')').join(' + ')+' + ('+fmt(q.c)+')',fmt(row[0]),fmt(q.y[i][0])]),'输出与标签保持相同形状 '+shp([B,1]));
  if(stage>=4){table('btLosses',['样本','残差 e = ŷ − y','损失 ℓ = ½e²','δ = ∂L/∂ŷ'],r.losses.map((row,i)=>[i+1,fmt(r.prediction[i][0])+' − ('+fmt(q.y[i][0])+') = '+fmt(r.residual[i][0]),'½ × ('+fmt(r.residual[i][0])+')² = '+fmt(row[0]),fmt(r.residual[i][0])+' / '+r.denominator+' = '+fmt(r.d[i][0])]),'先算逐样本损失，再沿样本轴汇总');$('btReductionReadout').textContent='总和 sum ℓ = '+r.losses.map(row=>fmt(row[0])).join(' + ')+' = '+fmt(r.total)+'；平均 mean ℓ = '+fmt(r.total)+' / '+B+' = '+fmt(r.mean)+'。本次 L_'+q.reduction+' = '+fmt(r.loss)+'，δ 的分母为 '+r.denominator+'（按样本数 B 平均，而非按隐藏单元数 2）。';}
  if(stage>=5){grid('btGradW','∂L/∂W = XᵀD',r.gradient.w);table('btGradientRows',['参数','沿 batch 累加的各项','梯度'],[...r.gradient.b.map((n,j)=>['b'+(j+1),r.hiddenDelta.map(row=>'('+fmt(row[j])+')').join(' + '),fmt(n)]),...r.gradient.v.map((row,j)=>['v'+(j+1),r.h.map((h,i)=>'('+fmt(h[j])+') × ('+fmt(r.d[i][0])+')').join(' + '),fmt(row[0])]),['c',r.d.map(row=>'('+fmt(row[0])+')').join(' + '),fmt(r.gradient.c)]],'共享参数的分支贡献沿 batch 求和；'+(q.reduction==='mean'?'mean的δ已包含1/B，不得再次平均':'sum的δ未除以B，共享贡献直接求和'));table('btGradWTerms',['W 元素','Σᵢ Xᵢₖ Dᵢⱼ','梯度'],r.gradient.w.flatMap((row,k)=>row.map((n,j)=>['W['+(k+1)+','+(j+1)+']',q.x.map((x,i)=>'('+fmt(x[k])+') × ('+fmt(r.hiddenDelta[i][j])+')').join(' + '),fmt(n)])),'此时共同求和轴是样本轴：Xᵀ:(2, B) × D:(B, 2) → (2, 2)');$('btGradientNote').textContent='Dᵢⱼ = δᵢ × vⱼ × 1[Zᵢⱼ > 0]（ReLU 在零点约定导数为 0）。梯度 ∂b:(2,)、∂v:(2, 1)、∂c:() 与对应参数形状一致。当前归约为'+q.reduction+'；全部梯度基于同一次前向，未执行参数更新。';}
  trace();
}
function run(full) {
  try {if(!result){result=forward(read());sampleOptions(result.q.batch);}stage=full?5:Math.min(5,stage+1);$('btError').textContent='';render();}
  catch(e){invalidate();$('btError').textContent=e.message;}
}
function load(mode) {
  for(const [key,id] of Object.entries({x:'btX',w:'btW',b:'btB',v:'btV',c:'btC',y:'btY',reduction:'btReduction'}))$(id).value=DEFAULTS[key];
  if(mode==='two'){$('btX').value='1, 2\n-1, 1';$('btY').value='2\n-1';}
  if(mode==='zero'){$('btX').value='0, 0\n0, 0\n0, 0';$('btW').value='0, 0\n0, 0';$('btB').value='0, 0';$('btV').value='0\n0';$('btC').value='0';$('btY').value='0\n0\n0';}
  $('btSample').value='0';$('btHidden').value='0';$('btFaultMode').value='bias-row';invalidate();
}
['btX','btW','btB','btV','btC','btY'].forEach(id=>$(id).addEventListener('input',invalidate));$('btReduction').addEventListener('change',invalidate);
$('btNext').addEventListener('click',()=>run(false));$('btRun').addEventListener('click',()=>run(true));$('btReset').addEventListener('click',()=>load('default'));$('btTwo').addEventListener('click',()=>load('two'));$('btZero').addEventListener('click',()=>load('zero'));
['btSample','btHidden'].forEach(id=>$(id).addEventListener('change',trace));$('btFaultMode').addEventListener('change',clearFault);
function drawPairs(r){
  const selected=Number($('btSample').value);
  grid('btFaultGrid','每个预测与标签配对后的半平方误差 · 绿色为对应行',r.data,
    (i,j)=>j===i+1?(i===selected?'bt-pair bt-picked':'bt-pair'):i===selected?'bt-row':'');
}
$('btFaultRun').addEventListener('click',()=>{
  clearFault();if(!result||stage<5)return;
  try {const r=diagnose(result,$('btFaultMode').value);if($('btFaultMode').value==='target-flat')drawPairs(r);else grid('btFaultGrid','实际对照结果',r.data);$('btFaultMessage').textContent='输出形状 '+shp(r.shape)+'。'+r.note+(r.loss===undefined?'':' 逐行配对 L = '+fmt(result.loss)+'，全配对误算 L = '+fmt(r.loss)+'。')+(r.red?' 各行均值 = '+r.red.values.map(fmt).join(', ')+'，统计量形状 '+shp(r.red.shape)+'。':'');$('btFaultResult').hidden=false;}
  catch(e){$('btFaultError').textContent=e.message+'。形状不兼容时无法生成矩阵；可以装入两样本预设，看看形状恰好合法时语义错在哪里。';}
});
load('default');
})(typeof globalThis!=='undefined'?globalThis:this);
