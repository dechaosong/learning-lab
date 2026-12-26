/* E.07: column-vector LoRA on the fixed pretrained decoder's LM head. */
(function(root,factory){
  const node=typeof module==='object'&&module.exports;
  const api=factory(node?require('./decoder-core.js'):root.DecoderCore,node?require('./tiny-pretrained.js'):root.TinyPretrained);
  if(node)module.exports=api;root.LoRALab=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(C,S){
  'use strict';
  const clone=x=>JSON.parse(JSON.stringify(x));
  const zeros=(n,m)=>Array.from({length:n},()=>Array(m).fill(0));
  const transpose=m=>m[0].map((_,i)=>m.map(row=>row[i]));
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
  const mv=(m,x)=>m.map(row=>dot(row,x));
  const norm=m=>Math.sqrt(m.flat().reduce((s,x)=>s+x*x,0));
  const nonzero=m=>m.flat().filter(x=>Math.abs(x)>1e-12).length;
  const DEFAULT=Object.freeze({rank:1,alpha:1,rate:0.05,init:'standard'});
  const TRAIN=Object.freeze([{ids:[0,1,2],target:3},{ids:[0,4,2],target:3}].map(x=>Object.freeze({ids:Object.freeze(x.ids),target:x.target})));
  const VALID=Object.freeze([{ids:[0,3,2],target:4},{ids:[0,1],target:2}].map(x=>Object.freeze({ids:Object.freeze(x.ids),target:x.target})));
  function hash(text){let h=2166136261;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);return (h>>>0).toString(16);}
  const BASE=Object.freeze({modelVersion:S.model.version,trainingVersion:S.version,tokenizerVersion:S.tokenizerVersion,dataVersion:S.dataVersion,pretrainSteps:S.step,weightFingerprint:hash(JSON.stringify(S.model)),target:'lmHead',orientation:'out,in',shape:[6,4]});
  function config(raw={}){const c={...DEFAULT,...raw};if(!Number.isInteger(c.rank)||c.rank<1||c.rank>4)throw Error('rank 必须为 1–4 的整数。');if(!Number.isFinite(c.alpha)||c.alpha<0||c.alpha>8)throw Error('α 必须在 0–8 之间。');if(!Number.isFinite(c.rate)||c.rate<=0||c.rate>0.5)throw Error('学习率必须在 (0, 0.5] 内。');if(!['standard','zero'].includes(c.init))throw Error('未知初始化方式。');return c;}
  function matrixCheck(m,n,k,label){if(!Array.isArray(m)||m.length!==n||m.some(r=>!Array.isArray(r)||r.length!==k||r.some(x=>typeof x!=='number'||!Number.isFinite(x))))throw Error(label+' 形状或数值无效。');}
  function features(docs,model=S.model){if(!Array.isArray(docs)||!docs.length)throw Error('样本不能为空。');return docs.map(d=>{if(!d||!Number.isInteger(d.target)||d.target<0||d.target>5)throw Error('目标 ID 必须在 0–5。');const f=C.forward(d.ids,model);return {x:f.hidden[f.hidden.length-1].slice(),target:d.target,ids:d.ids.slice()};});}
  function make(raw){const c=config(raw),W=transpose(S.model.lmHead);return {config:c,step:0,W:clone(W),head:clone(W),A:Array.from({length:c.rank},(_,k)=>Array.from({length:4},(_,j)=>c.init==='zero'?0:0.2*Math.sin((k+1)*(j+2)))),B:zeros(6,c.rank)};}
  function validate(s){config(s.config);matrixCheck(s.W,6,4,'W');matrixCheck(s.head,6,4,'head');matrixCheck(s.A,s.config.rank,4,'A');matrixCheck(s.B,6,s.config.rank,'B');if(!Number.isInteger(s.step)||s.step<0||s.step>200)throw Error('步数必须在 0–200。');}
  function delta(s){validate(s);const scale=s.config.alpha/s.config.rank;return s.B.map(row=>Array.from({length:4},(_,j)=>scale*row.reduce((sum,b,k)=>sum+b*s.A[k][j],0)));}
  function merged(s){const d=delta(s);return s.W.map((r,i)=>r.map((w,j)=>w+d[i][j]));}
  function logits(s,x,mode='lora'){validate(s);if(!Array.isArray(x)||x.length!==4||x.some(v=>!Number.isFinite(v)))throw Error('hidden 必须为 4 个有限数值。');if(!['frozen','head','lora'].includes(mode))throw Error('未知分支。');const y=mv(mode==='head'?s.head:s.W,x);if(mode!=='lora')return y;const v=mv(s.B,mv(s.A,x)),scale=s.config.alpha/s.config.rank;return y.map((a,i)=>a+scale*v[i]);}
  function lossRow(z,target){const max=Math.max(...z),ex=z.map(v=>Math.exp(v-max)),sum=ex.reduce((a,b)=>a+b,0),p=ex.map(v=>v/sum);return {loss:max+Math.log(sum)-z[target],p};}
  function evaluate(s,data,mode='lora'){if(!Array.isArray(data)||!data.length)throw Error('特征样本不能为空。');const rows=data.map(d=>{if(!Number.isInteger(d.target)||d.target<0||d.target>5)throw Error('目标无效。');const z=logits(s,d.x,mode),r=lossRow(z,d.target);return {...r,logits:z,target:d.target,probability:r.p[d.target]};});return {loss:rows.reduce((sum,r)=>sum+r.loss,0)/rows.length,rows};}
  function gradients(s,data,mode='lora'){
    const e=evaluate(s,data,mode),dW=zeros(6,4),dA=zeros(s.config.rank,4),dB=zeros(6,s.config.rank),dx=[],scale=s.config.alpha/s.config.rank;
    data.forEach((d,n)=>{const g=e.rows[n].p.map((p,i)=>(p-(i===d.target?1:0))/data.length),ax=mv(s.A,d.x);g.forEach((v,i)=>d.x.forEach((x,j)=>dW[i][j]+=v*x));
      if(mode==='lora'){for(let k=0;k<s.config.rank;k++){const back=scale*s.B.reduce((sum,row,i)=>sum+row[k]*g[i],0);for(let j=0;j<4;j++)dA[k][j]+=back*d.x[j];for(let i=0;i<6;i++)dB[i][k]+=scale*g[i]*ax[k];}}
      const effective=mode==='head'?s.head:mode==='lora'?merged(s):s.W;dx.push(mv(transpose(effective),g));
    });return {loss:e.loss,dW,dA,dB,dx};
  }
  function step(s,data=features(TRAIN)){validate(s);if(s.step>=200)throw Error('已达到本次实验 200 步上限，请重置。');const h=gradients(s,data,'head'),l=gradients(s,data,'lora'),next=clone(s),rate=s.config.rate;next.head=next.head.map((r,i)=>r.map((v,j)=>v-rate*h.dW[i][j]));next.A=next.A.map((r,i)=>r.map((v,j)=>v-rate*l.dA[i][j]));next.B=next.B.map((r,i)=>r.map((v,j)=>v-rate*l.dB[i][j]));next.step++;validate(next);const changed={};
    for(const key of ['A','B','head'])changed[key]=next[key].reduce((sum,row,i)=>sum+row.filter((v,j)=>v!==s[key][i][j]).length,0);
    return {state:next,gradients:l,headGradients:h,changed};}
  function mergeError(s,data=features([...TRAIN,...VALID])){const m=merged(s);return Math.max(...data.flatMap(d=>logits(s,d.x).map((v,i)=>Math.abs(v-mv(m,d.x)[i]))));}
  function serialize(s){validate(s);return JSON.stringify({format:'teaching-head-lora-v1',base:BASE,rank:s.config.rank,alpha:s.config.alpha,A:s.A,B:s.B},null,2);}
  function restore(text){if(typeof text!=='string'||text.length>30000)throw Error('adapter 文本为空或太长。');let a;try{a=JSON.parse(text);}catch(_){throw Error('adapter 不是有效 JSON。');}if(!a||a.format!=='teaching-head-lora-v1'||!a.base||Object.keys(BASE).some(k=>JSON.stringify(a.base[k])!==JSON.stringify(BASE[k])))throw Error('adapter 底座版本、权重指纹、词表或目标层不匹配。');const s=make({rank:a.rank,alpha:a.alpha});matrixCheck(a.A,a.rank,4,'A');matrixCheck(a.B,6,a.rank,'B');s.A=clone(a.A);s.B=clone(a.B);
    // Finite elements alone do not guarantee finite products, sums or cross-entropy.
    const finite=values=>{if(values.some(x=>!Number.isFinite(x)))throw Error('adapter 数值使本页增量、合并或前向损失计算溢出；请使用有限且可计算的权重。');};
    finite(delta(s).flat());const mergedWeight=merged(s);finite(mergedWeight.flat());
    const samples=features([...TRAIN,...VALID]),result=evaluate(s,samples);
    finite([result.loss,...result.rows.flatMap(row=>[row.loss,...row.logits,...row.p])]);
    samples.forEach(d=>{const z=mv(mergedWeight,d.x);finite(z);const row=lossRow(z,d.target);finite([row.loss,...row.p]);});
    return s;}
  function hand(alpha=2,x=[2,-1]){
    if(!Number.isFinite(alpha)||alpha<0||alpha>4)throw Error('手算 α 必须在 0–4。');
    if(!Array.isArray(x)||x.length!==2||!x.every(Number.isFinite))throw Error('请输入两个有限的向量分量。');
    const W=[[1,0],[0,1]],A=[[1,2]],B=[[3],[-1]];
    const ax=mv(A,x),ba=B.map(row=>A[0].map(a=>row[0]*a));
    const delta=ba.map(row=>row.map(value=>alpha*value));
    const base=mv(W,x),projection=mv(B,ax);
    const update=projection.map(value=>alpha*value);
    const y=base.map((value,i)=>value+update[i]);
    const merged=W.map((row,i)=>row.map((value,j)=>value+delta[i][j]));
    return {W,A,B,x,base,ax,projection,BA:ba,delta,update,y,merged};
  }
  const api={DEFAULT,TRAIN,VALID,BASE,config,make,features,transpose,mv,norm,nonzero,delta,merged,logits,evaluate,gradients,step,mergeError,serialize,restore,hand};
  if(typeof document==='undefined')return api;
  const $=id=>document.getElementById(id);if(!$('loraLab'))return api;
  const esc=Lesson.escape,fmt=x=>Math.abs(x)<1e-12?'0':x.toFixed(5),train=features(TRAIN),valid=features(VALID);let state=make(),last=null,history=[],handStage=0;
  const table=(headers,rows)=>'<table class="matrix-table"><thead><tr>'+headers.map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  function matrix(m){return table(m[0].map((_,i)=>'列 '+i),m.map(r=>r.map(fmt)));}
  function metrics(){const modes=['frozen','head','lora'];return modes.map(mode=>({mode,train:evaluate(state,train,mode).loss,valid:evaluate(state,valid,mode).loss}));}
  function record(){history.push({step:state.step,values:metrics()});}
  function plot(){const max=Math.max(0.1,...history.flatMap(r=>r.values.flatMap(v=>[v.train,v.valid])))*1.08,w=650,h=230,left=48,top=15,bottom=190;const colors=['#65788c','#3866d9','#188778'];let svg='<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="真实测量的训练与验证 NLL 曲线，实线训练，虚线验证"><path d="M48 15V190H635" fill="none" stroke="#9aaabd"/><text x="4" y="18">'+max.toFixed(2)+'</text><text x="16" y="194">0</text><text x="48" y="218">0 步</text><text x="560" y="218">'+state.step+' 步</text>';
    colors.forEach((color,i)=>['train','valid'].forEach(key=>{const points=history.map((row,j)=>`${left+j/Math.max(1,history.length-1)*580},${bottom-row.values[i][key]/max*(bottom-top)}`).join(' ');svg+='<polyline points="'+points+'" fill="none" stroke="'+color+'" stroke-width="2"'+(key==='valid'?' stroke-dasharray="5 4"':'')+'/>';if(history.length===1)svg+='<circle cx="48" cy="'+(bottom-history[0].values[i][key]/max*(bottom-top))+'" r="3" fill="'+color+'"/>';}));$('loraPlot').innerHTML=svg+'</svg>';}
  function render(){const c=state.config,values=metrics(),names={frozen:'全部冻结',head:'仅完整 head 更新',lora:'LoRA head'};$('loraActive').textContent=`当前配置：r = ${c.rank}，α = ${c.alpha}，缩放 α/r = ${c.alpha/c.rank}，学习率 η = ${c.rate}，初始化：${c.init==='zero'?'A = B = 0（反例）':'非零 A、B = 0'}；已完成 ${state.step} / 200 步。`;
    $('loraCounts').textContent=`底座共 212 个参数，其中输出头（LM head）为 6 × 4 = 24。冻结分支可训练参数 0 个，完整 head 为 24 个，LoRA 的 A(${c.rank} × 4) + B(6 × ${c.rank}) = ${10*c.rank} 个${10*c.rank>=24?'（已不比完整 head 少）':'（比完整 head 少 '+(24-10*c.rank)+' 个）'}。`;
    $('loraMetrics').innerHTML=table(['分支','训练 NLL / Token','观察验证 NLL / Token','head / 底座状态'],values.map(v=>[names[v.mode],fmt(v.train),fmt(v.valid),v.mode==='head'?'仅 head 更新，其余 188 参数冻结':v.mode==='lora'?'底座 212 全部冻结，仅更新 A / B':'底座 212 全部冻结']));
    const g=last?last.gradients:gradients(state,train),gh=last?last.headGradients:gradients(state,train,'head');const status=(name,key,grad)=>[name,'是',fmt(norm(grad)),nonzero(grad)+' / '+grad.flat().length,last?last.changed[key]:'待更新'];
    $('loraGradients').innerHTML=table(['分支与参数','可训练','梯度 L2 范数','非零项 / 总项','本步改变项'],[
      status('LoRA A','A',g.dA),status('LoRA B','B',g.dB),status('完整 head W','head',gh.dW),
      ['LoRA 底座 W₀','否',fmt(norm(g.dW)),nonzero(g.dW)+' / 24',last?'0':'待更新'],
      ['LoRA hidden（中间量）','非参数',fmt(norm(g.dx)),nonzero(g.dx)+' / 8','—']
    ]);
    $('loraGradientTime').textContent=last?'上表展示第 '+state.step+' 步更新前算出的梯度；下方矩阵展示更新后的当前参数。':'上表展示当前参数对应的待更新梯度，尚未执行更新。';
    $('loraA').innerHTML=matrix(state.A);$('loraB').innerHTML=matrix(state.B);$('loraDelta').innerHTML=matrix(delta(state));$('loraMerge').textContent='在全部 4 个输入上，并行式 W₀x + (α/r)B(Ax) 与合并式 [W₀ + (α/r)BA]x 的最大 logit 差 = '+mergeError(state).toExponential(3)+'（本页小算例以 10⁻¹² 为容差示例）。';
    $('loraSamples').innerHTML=table(['角色','前缀 → 单个监督目标','底座 P(目标)','head P(目标)','LoRA P(目标)'],[...train,...valid].map((d,i)=>[i<2?'训练：参与每一步梯度':'观察验证：不参与梯度',esc(d.ids.map(id=>C.vocabulary[id]).join(' ')+' → '+C.vocabulary[d.target]),...['frozen','head','lora'].map(m=>fmt(evaluate(state,[d],m).rows[0].probability))]));
    $('loraHistory').innerHTML=table(['更新步','冻结训练','head 训练','LoRA 训练','冻结验证','head 验证','LoRA 验证'],history.map(r=>[r.step,...r.values.map(v=>fmt(v.train)),...r.values.map(v=>fmt(v.valid))]));$('loraStep').disabled=$('loraRun').disabled=state.step>=200;plot();
  }
  function safe(fn){try{fn();$('loraError').hidden=true;}catch(e){$('loraError').textContent=e.message;$('loraError').hidden=false;}}
  function reset(defaults){if(defaults){$('loraRank').value='1';$('loraAlpha').value='1';$('loraRate').value='0.05';$('loraInit').value='standard';}const fields=['loraRank','loraAlpha','loraRate'];if(fields.some(id=>!$(id).value.trim()))throw Error('请填完整的 rank、α 与学习率。');const next=make({rank:Number($('loraRank').value),alpha:Number($('loraAlpha').value),rate:Number($('loraRate').value),init:$('loraInit').value});state=next;last=null;history=[];$('loraAdapter').value='';delete $('loraAdapter').dataset.exportStep;$('loraReload').textContent='先导出当前 adapter，再验证重载。';record();render();}
  $('loraApply').addEventListener('click',()=>safe(()=>reset(false)));$('loraReset').addEventListener('click',()=>safe(()=>reset(true)));
  function run(n){try{for(let i=0;i<n&&state.step<200;i++){last=step(state,train);state=last.state;record();}}finally{render();}}
  $('loraStep').addEventListener('click',()=>safe(()=>run(1)));$('loraRun').addEventListener('click',()=>safe(()=>run(20)));
  $('loraExport').addEventListener('click',()=>safe(()=>{$('loraAdapter').value=serialize(state);$('loraAdapter').dataset.exportStep=state.step;$('loraReload').textContent='已将第 '+state.step+' 步的 A / B、rank、α 与底座校验信息导出到下方文本框。';}));
  $('loraAdapter').addEventListener('input',()=>{delete $('loraAdapter').dataset.exportStep;});
  $('loraVerify').addEventListener('click',()=>safe(()=>{const restored=restore($('loraAdapter').value),error=Math.max(...[...train,...valid].flatMap(d=>logits(restored,d.x).map((v,i)=>Math.abs(v-logits(state,d.x)[i]))));$('loraReload').textContent='文本来源：第 '+($('loraAdapter').dataset.exportStep??'未知')+' 步 · 当前工作台：第 '+state.step+' 步。版本与形状校验通过；与当前页面输出最大差 = '+error.toExponential(3)+'，自身合并最大差 = '+mergeError(restored).toExponential(3)+'（独立校验，不影响当前训练状态）。';}));
  function renderHand(){
    const alpha=Number($('loraHandAlpha').value);
    const v=hand(alpha,$('loraHandInput').value==='active'?[1,0]:[2,-1]);
    const vector=values=>'('+values.join(',').replaceAll('-','−')+')ᵀ';
    const quantities={
      input:vector(v.x),
      base:vector(v.base),
      ax:String(v.ax[0]),
      projection:vector(v.projection),
      update:vector(v.update),
      sum:vector(v.y)
    };
    for(const node of $('loraHandDiagram').querySelectorAll('[data-hand-value]')){
      const stage=Number(node.dataset.handStage);
      node.dataset.state=stage>handStage?'pending':stage===handStage?'current':'shown';
      node.querySelector('.lora-hand-value').textContent=stage>handStage?'待揭示':quantities[node.dataset.handValue];
    }
    const a=v.A[0],b=v.B.map(row=>row[0]);
    $('loraHandAFormula').textContent='A x · A=['+a.join(',')+']';
    $('loraHandBFormula').textContent='B(Ax) · B='+vector(b);
    $('loraHandScaleFormula').textContent='乘 α/r = '+alpha+'/'+v.A.length;
    $('loraHandAlphaValue').textContent=String(alpha);
    const explanation=v.ax[0]===0?'A 把此输入映射成 0，经过 B 和缩放仍为零。':
      alpha===0?'B 已输出非零向量，乘以 0 后增量归零。':'非零增量改变了输出。';
    const stages=[
      '从输入 '+vector(v.x)+' 出发。先预测底座输出与 Ax，再揭示两条支路的第一步。',
      'W₀ 是单位矩阵，底座保留输入。A 的点积为 '+a[0]+'×('+v.x[0]+') + '+a[1]+'×('+v.x[1]+') = '+v.ax[0]+'。',
      'B 将 '+v.ax[0]+' 映射为 '+vector(v.projection)+'，再乘 α/r='+alpha+' 得 '+vector(v.update)+'。'+explanation,
      vector(v.base)+' + '+vector(v.update)+' 得 y='+vector(v.y)+'。合并矩阵直接乘 x 也得 '+vector(mv(v.merged,v.x))+'。'+explanation
    ];
    $('loraHandOutput').textContent=stages[handStage];
    $('loraHandNext').disabled=handStage===stages.length-1;
  }
  function restartHand(){handStage=0;renderHand();}
  $('loraHandNext').addEventListener('click',()=>{handStage=Math.min(3,handStage+1);renderHand();});
  $('loraHandReset').addEventListener('click',()=>{$('loraHandInput').value='orthogonal';$('loraHandAlpha').value='2';restartHand();});
  $('loraHandAlpha').addEventListener('input',restartHand);
  $('loraHandInput').addEventListener('change',restartHand);
  record();render();renderHand();return api;
});
