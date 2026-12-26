(function(root){
'use strict';if(typeof document==='undefined')return;
const C=root.EntropyKL,$=id=>document.getElementById(id);if(!$('ekNext'))return;
const f=x=>x===Infinity?'+∞':x===-Infinity?'−∞':Object.is(x,-0)?'0':String(x);
const probability=(x,values,i,soft=false)=>x===0&&soft?'0（浮点下溢，数学q>0）':x===1&&(soft||values.some((v,j)=>j!==i&&v>0))?'≈1（浮点舍入，其余概率仍正）':f(x);
const ceDisplay=(value,rounded)=>rounded?'0（浮点尾质量下溢，数学CE仍>0）':f(value);
const softCE=r=>ceDisplay(r.forward.ce,r.ceRoundedZero);
const klDisplay=(value,rounded,rounding)=>rounded?'0（浮点尾质量丢失，数学KL仍>0）':f(value)+(rounding?'（浮点舍入量级，不能据浮点0证明数学精确0或收敛）':'');
const softKL=r=>klDisplay(r.forward.kl,r.klRoundedZero,r.forward.rounding);
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const read=prefix=>[0,1,2].map(i=>$(prefix+i).value),write=(prefix,xs)=>xs.forEach((x,i)=>$(prefix+i).value=String(x));
let manual=null,stage=0,training=null;
function table(head,rows){return '<table><thead><tr>'+head.map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>';}
function bars(items,unit){const finite=items.map(x=>x[1]).filter(Number.isFinite),max=Math.max(1,...finite);return '<div class="ek-bars">'+items.map(([name,value])=>'<div class="ek-bar-row"><span>'+name+'</span><div class="ek-track">'+(value===Infinity?'<span class="ek-infinite">+∞，超出有限刻度</span>':'<i style="width:'+Math.max(0,value)/max*100+'%"></i>')+'</div><span>'+f(value)+' '+unit+'</span></div>').join('')+'<p class="small muted">同一有限刻度最大值='+f(max)+'；无穷不压成有限条长。负的舍入小量不画作数学负值，保留右侧原始数值。</p></div>';}
function invalidateManual(){manual=null;stage=0;$('ekResults').hidden=true;$('ekError').textContent='';$('ekStatus').textContent='输入已修改，旧结果已清空；点击“下一步”将重新归一化并计算。';}
function renderManual(){const q=manual,u=q.unit,a=q.forward,b=q.reverse;$('ekResults').hidden=false;for(let i=1;i<=4;i++)$('ekStage'+i).hidden=i>stage;$('ekStatus').textContent=stage+'/4 · 已固定本次 p、q 与单位 '+u+'，正按步骤依次展开结果。';
 $('ekNormalized').innerHTML=table(['信号','p 权重 / 总和','p（目标分布）','q 权重 / 总和','q（预测分布）'],['芽','雨','风'].map((name,i)=>[name,f(q.pNorm.weights[i])+' / '+f(q.pNorm.total),probability(q.p[i],q.p,i),f(q.qNorm.weights[i])+' / '+f(q.qNorm.total),probability(q.q[i],q.q,i)]));
 $('ekEntropy').textContent='H(p) = '+a.rows.map(r=>f(r.h)).join(' + ')+' = '+f(a.h)+' '+u+'（只取决于目标分布 p）。';
 $('ekTerms').innerHTML=table(['信号','−pᵢ log pᵢ','−pᵢ log qᵢ','pᵢ log(pᵢ/qᵢ)','边界说明'],a.rows.map((r,i)=>[['芽','雨','风'][i],f(r.h),f(r.ce),f(r.kl),r.p===0?'pᵢ = 0：该行加权项约定为 0（含 0/0 形式），不直接计算 log 0':r.q===0?'pᵢ>0 且 qᵢ = 0：−log 0 = +∞，该项发散为 +∞':'有限项；KL 单项可为负，整体非负性要求按精确概率求和']));
 $('ekIdentity').textContent='H(p)='+f(a.h)+'；CE(p,q)='+f(a.ce)+'；KL(p∥q)='+f(a.kl)+' '+u+'。'+(a.identityResidual===null?'CE与KL同时+∞，用逐项支持判定验证关系；不计算∞−∞。':'CE−H−KL的浮点残差='+f(a.identityResidual)+'。')+(a.rounding?' 近相同分布：KL处于舍入量级，原始浮点值='+f(a.kl)+'；不能据小负值否定非负定理，也不伪称精确0。':'');
 $('ekReverse').textContent='反向另以q加权：H(q)='+f(b.h)+'；CE(q,p)='+f(b.ce)+'；KL(q∥p)='+f(b.kl)+' '+u+'。'+(b.rounding?'反向KL同样处于舍入量级，保留原值。':'')+' CE不是距离；p=q时CE=H(p)，通常不为0。';
 $('ekBars').innerHTML=bars([['H(p)',a.h],['CE(p,q)',a.ce],['KL(p∥q)',a.kl],['KL(q∥p)',b.kl]],u);
 const scale=Math.max(...a.rows.map(row=>Number.isFinite(row.kl)?Math.abs(row.kl):0))||1;
 $('ekBars').innerHTML+=`<svg viewBox="0 0 440 136" role="img" aria-label="逐项 KL，负值向左，正值向右">
   <text x="10" y="18" font-size="13">KL 单项（${u}） · 竖线为零，左负右正</text>
   <path d="M200 28V128" stroke="#607487"/>
   ${a.rows.map(({kl},i)=>{
     const w=Number.isFinite(kl)?105*Math.abs(kl)/scale:0;
     const y=34+32*i;
     return `<text x="10" y="${y+15}">${['芽','雨','风'][i]}</text>
       <rect x="${kl<0?200-w:200}" y="${y}" width="${w}" height="20" fill="${kl<0?'#ae4961':'#188778'}"/>
       <text x="315" y="${y+15}" font-size="12">${Number.isFinite(kl)?Number(kl.toPrecision(5)):'+∞'}</text>`;
   }).join('')}
 </svg>`;

}
function calculate(all){try{if(!manual)manual=C.analyze(read('ekP'),read('ekQ'),$('ekUnit').value);stage=all?4:Math.min(4,stage+1);$('ekError').textContent='';renderManual();}catch(e){invalidateManual();$('ekError').textContent=e.message;}}
$('ekNext').addEventListener('click',()=>calculate(false));$('ekAll').addEventListener('click',()=>calculate(true));
for(const id of ['ekP0','ekP1','ekP2','ekQ0','ekQ1','ekQ2','ekUnit'])for(const event of ['input','change'])$(id).addEventListener(event,invalidateManual);
function preset(p,q){write('ekP',p);write('ekQ',q);invalidateManual();calculate(true);}
$('ekReset').addEventListener('click',()=>{$('ekUnit').value='nats';preset([2,1,1],[1,1,2]);});
$('ekSame').addEventListener('click',()=>preset([2,1,1],[2,1,1]));
$('ekDirection').addEventListener('click',()=>preset([1,0,0],[1,1,0]));
$('ekFiniteDirection').addEventListener('click',()=>preset([2,1,1],[1,1,1]));
$('ekMissing').addEventListener('click',()=>preset([2,1,1],[1,0,1]));
$('ekNear').addEventListener('click',()=>preset([1,1,1],[1,1,1.0000000000000002]));
function invalidateTraining(){training=null;$('ekTrainResults').hidden=true;$('ekTrainError').textContent='';$('ekTrainStatus').textContent='训练配置已修改，旧参数与损失曲线已清空；请点击“按当前配置重置”建立新起点。';$('ekStep').disabled=true;$('ekBatch').disabled=true;$('ekCompareResult').textContent='';}
const trainInputs=['ekTP0','ekTP1','ekTP2','ekZ0','ekZ1','ekZ2','ekRate','ekTrainUnit'];for(const id of trainInputs)for(const ev of ['input','change'])$(id).addEventListener(ev,invalidateTraining);
function renderTraining(){const s=training,r=s.result,u=s.unit;$('ekTrainResults').hidden=false;$('ekTrainStatus').textContent='已执行 '+s.steps+'/120 步；学习率 η = '+f(s.rate)+'（每批最多 20 步，点击即同步计算）。';$('ekStep').disabled=s.steps>=120;$('ekBatch').disabled=s.steps>=120;
 $('ekTrainSummary').textContent='CE='+softCE(r)+'；H(p)='+f(r.forward.h)+'；KL(p∥q)='+softKL(r)+' '+u+'。初始CE='+ceDisplay(s.history[0].ce,s.history[0].ceRoundedZero)+'；初始KL='+klDisplay(s.history[0].kl,s.history[0].klRoundedZero,s.history[0].klRounding)+'；当前−初始CE='+f(r.forward.ce-s.history[0].ce)+'。'+(r.forward.rounding?'KL处于浮点舍入量级，原值保留，不等于证明精确收敛。':'')+' q、梯度、CE差值与曲线均为浮点计算；显示0梯度或曲线持平不证明数学梯度为0；不能据浮点0证明数学精确0或收敛。';
 $('ekTrainRows').innerHTML=table(['信号','固定目标p','当前z','q=exp(logq)','稳定logq','∂CE/∂z'],['芽','雨','风'].map((name,i)=>[name,probability(r.p[i],r.p,i),f(s.z[i]),probability(r.q[i],r.q,i,true),f(r.logq[i]),f(r.grad[i])]));
 $('ekHistory').innerHTML=table(['已接受步','CE ('+u+')','KL ('+u+')'],s.history.map(h=>[h.step,ceDisplay(h.ce,h.ceRoundedZero),klDisplay(h.kl,h.klRoundedZero,h.klRounding)]));
 const ys=s.history.map(h=>h.ce),hi=Math.max(1,...ys),coords=ys.map((y,i)=>(50+600*i/120)+','+(205-160*y/hi)).join(' '),dot=ys.length===1?'<circle cx="50" cy="'+(205-160*ys[0]/hi)+'" r="4" fill="#188778"/>':'';$('ekCurve').innerHTML='<svg viewBox="0 -26 720 276" width="720" role="img" aria-label="当前训练实际浮点CE轨迹，横轴0到120步，纵轴0到'+esc(hi)+' '+u+'"><path d="M50 35V205H660" fill="none" stroke="#91a6bc"/><path d="M50 '+(205-160*r.forward.h/hi)+'H650" stroke="#b66b37" stroke-dasharray="6 3"/><text x="50" y="22">虚线 H(p) · 与 CE 的差为 KL</text><polyline points="'+coords+'" fill="none" stroke="#188778" stroke-width="3"/>'+dot+'<text x="50" y="230">0步</text><text x="610" y="230">120步</text><text x="50" y="-3">CE 纵轴上限 ≈ '+esc(Number(hi.toPrecision(6)))+' '+u+'</text></svg>';
}
function resetTraining(){try{const next=C.createTraining(read('ekTP'),read('ekZ'),$('ekRate').value,$('ekTrainUnit').value);training=next;$('ekTrainError').textContent='';$('ekCompareResult').textContent='';renderTraining();}catch(e){invalidateTraining();$('ekTrainError').textContent=e.message;}}
$('ekIllustration').addEventListener('click',()=>{
  write('ekTP',[2,1,1]);
  write('ekZ',[0,0,Math.log(2)]);
  $('ekRate').value=String(.2*Math.log(2));
  $('ekTrainUnit').value='bits';
  resetTraining();
});
function stepTraining(count){if(!training){$('ekTrainError').textContent='先重置建立有效配置，旧结果不能继续训练。';return;}try{const next=C.advance(training,count);training=next;$('ekTrainError').textContent='';renderTraining();}catch(e){$('ekTrainError').textContent=e.message+'；本次不提交参数。';}}
$('ekTrainReset').addEventListener('click',resetTraining);$('ekStep').addEventListener('click',()=>stepTraining(1));$('ekBatch').addEventListener('click',()=>stepTraining(20));
$('ekCompare').addEventListener('click',()=>{try{const rows=C.compare(read('ekTP'),read('ekZ'),$('ekTrainUnit').value);$('ekCompareResult').textContent='独立配对：两者均从输入框初始z出发、固定同一p和单位，各同步一步；不修改当前训练。'+rows.map(r=>' η='+r.rate+'：'+ceDisplay(r.before,r.beforeCeRoundedZero)+' → '+ceDisplay(r.after,r.afterCeRoundedZero)+'，ΔCE='+f(r.delta)+(r.delta>0?'（过大步长上升）':r.delta<0?'（本次下降）':'（浮点持平，不证明精确收敛）')).join('；');}catch(e){$('ekCompareResult').textContent=e.message;}});
function invalidateProbe(){$('ekProbeTable').innerHTML='';$('ekProbeResult').textContent='探针输入已改变，旧读数失效。';}
for(const id of ['ekProbeZ0','ekProbeZ1','ekProbeZ2','ekProbeTarget'])for(const ev of ['input','change'])$(id).addEventListener(ev,invalidateProbe);
function probe(){invalidateProbe();try{const p=$('ekProbeTarget').value==='zero'?[1,0,0]:[2,1,1],r=C.fromLogits(p,read('ekProbeZ'),'nats'),exact=C.analyze(p,[1,0,0]);$('ekProbeTable').innerHTML=table(['信号','q','稳定 log q'],r.q.map((x,i)=>[['芽','雨','风'][i],probability(x,r.q,i,true),f(r.logq[i])]));
 $('ekProbeResult').textContent='独立探针（nats） · Softmax 的 logq=['+r.logq.map(f).join(', ')+']；q=['+r.q.map((x,i)=>probability(x,r.q,i,true)).join(', ')+']。\nSoftmax 预测：稳定CE='+softCE(r)+'；KL(p∥q)='+softKL(r)+'；反向KL(q∥p)='+klDisplay(r.reverse.kl,false,r.reverse.rounding)+(r.reverseGradientAvailable?'；此处只诊断，不执行反向训练。':'：softmax数学q处处>0而p有精确0，故+∞；不存在可供本页使用的有限反向梯度。')+'\n手工精确q=(1,0,0)：CE='+f(exact.forward.ce)+'；反向KL(q∥p)='+f(exact.reverse.kl)+'。\n先 exp 再 log 在下溢项会得到 −∞，不能替换有限 logq。探针不改训练参数。';}catch(e){$('ekProbeResult').textContent=e.message;}}
$('ekProbe').addEventListener('click',probe);$('ekExtreme').addEventListener('click',()=>{write('ekProbeZ',[1000,0,-1000]);probe();});
invalidateManual();resetTraining();
})(typeof globalThis!=='undefined'?globalThis:this);
