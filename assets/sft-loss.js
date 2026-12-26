(function(root,factory){
  const node=typeof module==='object'&&module.exports;
  const api=factory(node?require('./decoder-core.js'):root.DecoderCore,node?require('./pretraining-core.js'):root.PretrainingCore,node?require('./tiny-pretrained.js'):root.TinyPretrained);
  if(node)module.exports=api;root.SFTLoss=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(C,P,S){
  'use strict';
  const IGNORE=-100,PAD=5;
  const TRAIN=[{name:'示范 A',ids:[0,1,2,3,5],start:3},{name:'示范 B',ids:[0,4,2,1,3,5],start:3}];
  const VALID=[{name:'留出 C',ids:[0,3,2,4,5],start:3}];
  const defaults={mode:'response',owner:'model',fault:'none',eos:true,reduction:'token'};
  function options(o={}){const v={...defaults,...o};if(!['response','full'].includes(v.mode)||!['model','dataset','double'].includes(v.owner)||!['none','ignore','padding','prompt'].includes(v.fault)||!['token','sample'].includes(v.reduction)||typeof v.eos!=='boolean')throw Error('未知的监督配置。');return v;}
  function build(samples=TRAIN,o={}){
    const cfg=options(o);if(!Array.isArray(samples)||!samples.length||samples.some(s=>!s||!Array.isArray(s.ids)||s.ids.length<3||s.ids.length>29||s.ids[0]!==0||s.ids.at(-1)!==5||s.ids.some(x=>!Number.isInteger(x)||x<0||x>5)||!Number.isInteger(s.start)||s.start<1||s.start>=s.ids.length))throw Error('样本边界、词表或答案起点无效。');
    const size=Math.max(...samples.map(s=>s.ids.length))+2;
    const records=samples.map(sample=>{
      const padded=[...sample.ids,...Array(size-sample.ids.length).fill(PAD)];
      const labels=padded.map((id,pos)=>{
        const pad=pos>=sample.ids.length,eligible=!pad&&pos>0&&(cfg.mode==='full'||pos>=sample.start)&&(cfg.eos||pos!==sample.ids.length-1);
        return eligible||(cfg.fault==='padding'&&pad)?id:cfg.fault==='ignore'?PAD:IGNORE;
      });
      const offset=cfg.owner==='double'?2:1,input=padded.slice(0,-offset),targets=input.map((_,t)=>labels[t+offset]===IGNORE?null:labels[t+offset]);
      const keyMask=input.map((_,t)=>t<sample.ids.length&&(cfg.fault!=='prompt'||t===0||t>=sample.start));
      return {sample,padded,labels,input,targets,keyMask,offset,doc:[...input,0]};
    });
    return {cfg,size,records,docs:records.map(r=>r.doc),targets:records.map(r=>r.targets),keyMasks:records.map(r=>r.keyMask),reduction:cfg.reduction};
  }
  // Independent numeric forward path: the AD implementation lives in pretraining-core.
  function forward(ids,model,keyMask){
    C.parameterCount(model);if(!Array.isArray(ids)||!ids.length||ids.some(x=>!Number.isInteger(x)||x<0||x>5)||!Array.isArray(keyMask)||keyMask.length!==ids.length||keyMask[0]!==true||keyMask.some(x=>typeof x!=='boolean'))throw Error('输入与 Key mask 无效。');
    const add=(a,b)=>a.map((row,i)=>row.map((x,j)=>x+b[i][j]));
    const input=ids.map((id,i)=>model.embedding[id].map((x,j)=>x+C.positionalEncoding(i,4)[j]));
    const n1=C.layerNorm(input,model.norm1,model.epsilon),q=C.matmul(n1,model.wQ),k=C.matmul(n1,model.wK),v=C.matmul(n1,model.wV);
    const scores=q.map((row,i)=>k.map((key,j)=>j<=i&&keyMask[j]?row.reduce((a,x,n)=>a+x*key[n],0)/2:-Infinity));
    const attention=scores.map(C.softmax),r1=add(input,C.matmul(C.matmul(attention,v),model.wO));
    const n2=C.layerNorm(r1,model.norm2,model.epsilon),h1=C.matmul(n2,model.w1).map(row=>row.map((x,j)=>Math.max(0,x+model.b1[j])));
    const ffn=C.matmul(h1,model.w2).map(row=>row.map((x,j)=>x+model.b2[j]));
    const hidden=C.layerNorm(add(r1,ffn),model.finalNorm,model.epsilon),logits=C.matmul(hidden,model.lmHead);
    return {logits,probabilities:logits.map(C.softmax),attention};
  }
  function evaluate(model,batch){
    let sum=0,count=0;const rows=[],sampleMeans=[],forwards=[];
    batch.records.forEach((r,b)=>{const f=forward(r.input,model,r.keyMask);forwards.push(f);let local=0,n=0;r.targets.forEach((y,t)=>{
      const logits=f.logits[t],max=Math.max(...logits),nll=y===null?null:max+Math.log(logits.reduce((a,z)=>a+Math.exp(z-max),0))-logits[y];
      if(y!==null){sum+=nll;count++;local+=nll;n++;}
      rows.push({sample:b,t,input:r.input[t],target:y,targetPos:t+r.offset,nll,probability:y===null?null:f.probabilities[t][y]});
    });if(n)sampleMeans.push(local/n);});
    const tokenMean=count?sum/count:null,sampleMean=sampleMeans.length?sampleMeans.reduce((a,b)=>a+b,0)/sampleMeans.length:null;
    return {rows,forwards,sum,count,tokenMean,sampleMean,loss:batch.reduction==='sample'?sampleMean:tokenMean};
  }
  function gradient(model,batch){return P.gradients(model,batch.docs,batch);}
  function base(){return P.clone(S.model);}
  function step(model,batch,rate){if(!Number.isFinite(rate)||rate<=0||rate>0.5)throw Error('学习率需在 (0, 0.5] 内。');const g=gradient(model,batch);if(!g.count)throw Error('没有有效监督位置，本步不更新。');const update=P.applyUpdate(model,g.gradient,Array(212).fill(0),{...P.CONFIG,rate,momentum:0,warmup:0,clip:1},0);return {model:update.model,gradient:g.gradient,before:g.loss,after:evaluate(update.model,batch).loss,norm:update.norm,scale:update.clipScale,maxDelta:update.maxDelta};}
  const api={IGNORE,PAD,TRAIN,VALID,defaults,build,forward,evaluate,gradient,base,step};
  if(typeof document==='undefined')return api;
  const $=id=>document.getElementById(id),esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=(x,n=5)=>x===null?'—':Number(x).toFixed(n),tok=x=>x===null?'忽略':C.vocabulary[x];
  let model=base(),batch=build(),steps=0,reveal=0,selected=0,last=null,sftPlayer=null;
  const stageLabels=()=>[(batch.cfg.mode==='response'&&batch.cfg.fault!=='ignore'?'1. 目标在 Prompt 区域 mask=0 忽略':'1. 提示词目标'),'2. 首答目标','3. 后续回答','4. EOS、补齐与分母'];
  function config(){return {mode:$('sftMode').value,owner:$('sftOwner').value,fault:$('sftFault').value,eos:$('sftEOS').checked,reduction:$('sftReduction').value};}
  function scores(m){return {train:evaluate(m,batch).loss,held:evaluate(m,build(VALID)).loss,old:P.evaluate(m,P.VALID).loss};}
  let history=[scores(model)];
  function sftStageIndex(r,rows){
    if(reveal<=0)return -1;
    const cur=rows[reveal-1],start=r.sample.start,eosPos=r.sample.ids.length-1;
    if(reveal>=rows.length)return 3;
    if(cur.targetPos<start)return 0;
    if(cur.targetPos===start)return 1;
    if(cur.targetPos<eosPos)return 2;
    return 3;
  }
  function renderSpotlight(e,r,rows,valid,sum){
    const stagesEl=$('sftAnimStages'),spotEl=$('sftAnimSpotlight');
    if(!stagesEl||!spotEl)return;
    const activeStage=sftStageIndex(r,rows);
    stagesEl.innerHTML=stageLabels().map((name,i)=>{
      const cls=activeStage===i?'active':(activeStage>i?'done':'');
      return `<span class="anim-stage-pill ${cls}" role="listitem">${esc(name)}</span>`;
    }).join('');
    const cur=reveal>0?rows[reveal-1]:null,n=r.padded.length,cols=`grid-template-columns:repeat(${n},minmax(72px,1fr))`;
    const revealedByTgt=new Map();
    rows.slice(0,reveal).forEach(row=>revealedByTgt.set(row.targetPos,row));
    const boundaryClass=pos=>pos>=r.sample.ids.length?' pad-slot':pos===r.sample.ids.length-1?' eos-slot':'';
    const inputCells=r.padded.map((id,i)=>{
      const usable=i<r.input.length,isSrc=cur&&cur.t===i;
      const role=i>=r.sample.ids.length?'pad':i===0?'BOS':i>=r.sample.start?'ans':'user';
      return `<div class="sft-spot-cell${boundaryClass(i)}${isSrc?' src-active anim-pulse':''}${!usable?' unseen':''}"><small>logits[${i}] · ${role}</small><b>${esc(tok(id))}</b><span>${usable?(isSrc?'当前预测位置':'输入 ID '+id):'末位无输出'}</span></div>`;
    }).join('');
    const targetCells=r.padded.map((id,pos)=>{
      const row=revealedByTgt.get(pos),isTgt=cur&&cur.targetPos===pos,lbl=r.labels[pos];
      const isFaultTarget=row&&row.target!==null&&(batch.cfg.owner==='double'||(batch.cfg.fault==='padding'&&pos>=r.sample.ids.length)||(batch.cfg.fault==='ignore'&&((batch.cfg.mode==='response'&&pos<r.sample.start)||pos>=r.sample.ids.length)));
      let cls='sft-spot-cell'+boundaryClass(pos);
      if(!row)cls+=' unseen';
      else if(isFaultTarget)cls+=' tgt-fault';
      else if(row.target!==null)cls+=' tgt-included';
      else cls+=' tgt-masked';
      if(isTgt)cls+=' tgt-active anim-pulse';
      const badge=!row?`label ${lbl}`:(row.target===null?'mask=0 · −100 忽略':`mask=1 · ℓ=${fmt(row.nll,3)}`);
      return `<div class="${cls}"><small>pos ${pos}${pos>=r.sample.ids.length?' 补齐':pos===r.sample.ids.length-1?' 真 EOS':''}</small><b>${esc(tok(id))}</b><span>${esc(badge)}</span></div>`;
    }).join('');
    const slotW=100/n;
    let arrowSvg=`<svg class="sft-spot-svg" viewBox="0 0 800 44" role="img" aria-label="因果标签移位连线">`;
    if(cur){
      const x1=(cur.t+0.5)*slotW*8,x2=(cur.targetPos+0.5)*slotW*8,xm=(x1+x2)/2;
      const isDouble=batch.cfg.owner==='double',included=cur.target!==null;
      const stroke=isDouble?'#c93b3b':included?'#188778':'#8a9db3';
      const dash=included||isDouble?'':' stroke-dasharray="5 3"';
      arrowSvg+=`<path d="M ${x1.toFixed(1)} 4 C ${x1.toFixed(1)} 24, ${x2.toFixed(1)} 20, ${x2.toFixed(1)} 38" fill="none" stroke="${stroke}" stroke-width="2.6"${dash}/><polygon points="${(x2-5).toFixed(1)},32 ${(x2+5).toFixed(1)},32 ${x2.toFixed(1)},42" fill="${stroke}"/><rect x="${Math.max(4,Math.min(616,xm-92)).toFixed(1)}" y="8" width="184" height="20" rx="10" fill="${isDouble?'#fdeeee':included?'#e6f6f2':'#eef2f7'}" stroke="${stroke}"/><text x="${Math.max(96,Math.min(708,xm)).toFixed(1)}" y="21.5" text-anchor="middle" font-size="11" font-weight="600" fill="${isDouble?'#9c2626':included?'#115d52':'#566b82'}">shift(+${r.offset}) · ${included?'mask=1 计入损失':'mask=0 (−100) 忽略'}</text>`;
    }else{
      arrowSvg+=`<text x="400" y="26" text-anchor="middle" font-size="12" fill="#65788c">点击「▶ 自动播放演示」或「揭示下一个预测位置」，逐格观察 logits[t] → labels[t+${r.offset}] 与 −100 掩码聚焦</text>`;
    }
    arrowSvg+='</svg>';
    const isWarn=batch.cfg.owner==='double'||batch.cfg.fault==='ignore'||batch.cfg.fault==='padding';
    const chips=valid.length?valid.map(row=>`<span class="sft-eq-chip${isWarn?' warn':''}">pos ${row.targetPos}「${esc(tok(row.target))}」ℓ=${fmt(row.nll,3)}</span>`).join(' + '):'<span class="muted">尚无计入项（当前已揭示位置均为 mask=0 / −100）</span>';
    const headline=!cur
      ?'当前尚未揭示位置：下方公式将随逐格聚焦实时累加进入真实损失和的 Token。'
      :cur.target===null
        ?`聚焦 logits[${cur.t}]（「${esc(tok(cur.input))}」）→ 目标 pos ${cur.targetPos}：labels=${r.labels[cur.targetPos]}，mask=0，不进入损失和与分母。`
        :`聚焦 logits[${cur.t}]（「${esc(tok(cur.input))}」${cur.targetPos===r.sample.start?(cur.t===r.sample.start-1?' · Prompt 末位预测首答！':' · 跳了两格，首答提前一个位置接受监督'):''}）→ 目标 pos ${cur.targetPos}（「${esc(tok(cur.target))}」）：mask=1，p=${fmt(cur.probability,4)}，NLL=${fmt(cur.nll,4)} 计入损失和！`;
    const batchLine=reveal>=rows.length?`<div><strong>最终有效 Token 分母（整批）= ${e.count}</strong> · Token 均值 = ${fmt(e.tokenMean,5)} · 样本均值 = ${fmt(e.sampleMean,5)}</div>`:`<div>当前样本已计入 ${valid.length} 项（NLL 和 = ${fmt(sum,4)}，局部均值 = ${valid.length?fmt(sum/valid.length,4):'—'}）｜ 整批总有效 Token 分母 = ${e.count}</div>`;
    spotEl.innerHTML=`<div class="sft-spot-scroll" tabindex="0" role="region" aria-label="SFT 因果移位与掩码聚焦图，可横向滚动"><div class="sft-spot-board"><div class="sft-spot-row" style="${cols}">${inputCells}</div>${arrowSvg}<div class="sft-spot-row" style="${cols}">${targetCells}</div></div></div><div class="sft-loss-eq${isWarn?' warn':''}"><div>${headline}</div><div style="margin:6px 0">实时损失和：${chips}</div>${batchLine}</div>`;
  }
  function reset(){if(sftPlayer)sftPlayer.stop();batch=build(TRAIN,config());model=base();steps=0;reveal=0;last=null;history=[scores(model)];$('sftError').textContent='';render();}
  function render(){
    const e=evaluate(model,batch),r=batch.records[selected],rows=e.rows.filter(x=>x.sample===selected),visible=rows.slice(0,reveal),valid=visible.filter(x=>x.target!==null),sum=valid.reduce((a,x)=>a+x.nll,0);
    const cur=reveal>0?rows[reveal-1]:null;
    $('sftContract').textContent=`6 词教学词表 · 60 步预训练底座 · pad ID = ${PAD}（复用 EOS） · ignore index = ${IGNORE} · ${batch.cfg.owner==='dataset'?'Dataset 切出 input[:-1] 与 labels[1:]，模型不再移位':batch.cfg.owner==='double'?'错误：Dataset 先移位、模型再次移位，实际配对为 t → t + 2':'Dataset 保留同位置 labels，模型内部移位一次，实际配对为 t → t + 1'}`;
    $('sftRaw').textContent=JSON.stringify({user:r.sample.ids.slice(1,r.sample.start).map(tok).join(''),assistant:r.sample.ids.slice(r.sample.start,-1).map(tok).join(''),ids:r.sample.ids},null,2);
    $('sftTokens').innerHTML=r.padded.map((id,t)=>`<span class="sft-token ${t>=r.sample.ids.length?'pad':t>=r.sample.start?'answer':'prompt'}${cur&&cur.t===t?' spot-src':''}${cur&&cur.targetPos===t?' spot-tgt':''}"><small>${t} · ${t>=r.sample.ids.length?'padding':t===0?'BOS':t>=r.sample.start?'assistant':'user'}</small><b>${esc(tok(id))}</b><span>ID ${id} / label ${r.labels[t]}</span></span>`).join('');
    $('sftRows').innerHTML=rows.map((row,i)=>`<tr class="${i<reveal?'shown':''} ${i===reveal-1?'current':''}"><td>${row.t}</td><td>${esc(tok(row.input))}</td><td>${row.targetPos}</td><td>${esc(tok(row.target))}</td><td>${row.target===null?'0':'1'}</td><td>${i<reveal?fmt(row.probability):'待揭示'}</td><td>${i<reveal?fmt(row.nll):'待揭示'}</td></tr>`).join('');
    $('sftPartial').textContent=`逐位置 ${reveal}/${rows.length}：已计 ${valid.length} 个目标，NLL 和 ${fmt(sum)}，局部均值 ${valid.length?fmt(sum/valid.length):'无有效目标'}。这是所选样本的已揭示部分。`;
    $('sftNext').disabled=reveal>=rows.length;
    $('sftMask').innerHTML=`<table class="matrix-table"><caption>行：query 位置；列：可见 key 位置。1 表示允许注意；与右侧 loss mask 分开。</caption><thead><tr><th>q / k</th>${r.input.map((_,j)=>`<th>${j}</th>`).join('')}<th>目标位置 → loss</th></tr></thead><tbody>${r.input.map((_,i)=>`<tr class="${cur&&cur.t===i?'current':''}"><th>${i}</th>${r.input.map((__,j)=>`<td class="${j<=i&&r.keyMask[j]?'on':''}">${j<=i&&r.keyMask[j]?1:0}</td>`).join('')}<td>${i+r.offset} → ${r.targets[i]===null?0:1}</td></tr>`).join('')}</tbody></table>`;
    $('sftMean').textContent=`整批有效目标 ${e.count} · NLL 和 ${fmt(e.sum)} · Token 均值 ${fmt(e.tokenMean)} · 样本均值 ${fmt(e.sampleMean)} · 当前优化 ${batch.reduction==='token'?'Token':'样本'}均值`;
    const warnings=[];if(batch.cfg.owner==='double')warnings.push('重复 shift：输入 t 对上了 t+2，首个答案也可能在错误前缀处学习。');
    if(batch.cfg.fault==='ignore')warnings.push('忽略标签填错：把不该监督的位置填成了 5，但损失函数只忽略 -100；5 是合法的 EOS 类别，因此产生了错误的结束符监督。');
    if(batch.cfg.fault==='padding')warnings.push('padding 的 key 虽已屏蔽，但 padding 标签仍在参与损失计算；attention mask 不会自动屏蔽 loss。');
    if(batch.cfg.fault==='prompt')warnings.push('user 的 key 列被误屏蔽，导致回答能看到的上下文变了（残差与 query 自身信息仍保留，并非 prompt 彻底消失）。');
    $('sftDiagnosis').textContent=warnings.length?warnings.join(' '):'设置一致：标签仅移位一次，padding 位置已忽略，prompt 保持可见，直接监督范围按当前策略生效。';
    const g=last?last.gradient:gradient(model,batch).gradient,emb=Math.hypot(...g.filter((_,i)=>P.paths[i][0]==='embedding'&&P.paths[i][1]===2)),nz=g.filter(x=>Math.abs(x)>1e-10).length;
    $('sftGrad').textContent=`${last?'最近更新前':'当前'}梯度：user Token“喜欢”（ID 2，训练答案中不存在）的 embedding 范数 ${emb.toExponential(4)}；${nz}/212 个参数梯度非零。全部 212 个参数均可训练，非零数随当前状态而变。`;
    const now=scores(model),initial=history[0];
    $('sftMetrics').innerHTML=[['当前训练目标',initial.train,now.train],['留出 C / response-only',initial.held,now.held],['原任务留出 / 全序列',initial.old,now.old]].map(([name,a,b])=>`<div class="readout"><small>${name}</small><b>${fmt(a,4)} → ${fmt(b,4)}</b><span>CE，越低代表该目标拟合越好</span></div>`).join('');
    $('sftUpdate').textContent=`已从固定底座更新 ${steps} 步。${last?`最近一步：loss ${fmt(last.before)} → ${fmt(last.after)}；原梯度范数 ${fmt(last.norm)}，裁剪比例 ${fmt(last.scale)}；最大参数变化 ${last.maxDelta.toExponential(3)}。`:'每步对整批求梯度，使用 SGD；梯度范数裁剪到 1，无动量。'}修改监督设置会恢复同一底座，避免混淆实验。`;
    $('sftStep').disabled=steps>=80;$('sftFive').disabled=steps>=80;
    const max=Math.max(0.01,...history.flatMap(h=>Object.values(h))),w=640,h=190,pad=30,xx=i=>pad+(w-2*pad)*i/Math.max(1,history.length-1),yy=v=>h-pad-(h-2*pad)*v/max,colors=['#3866d9','#188778','#bd7950'];
    $('sftChart').innerHTML=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="训练、留出和原任务损失随更新步数的实际变化"><path d="M30 10 V160 H630" fill="none" stroke="#a3b1c8"/>${['train','held','old'].map((key,i)=>`<polyline points="${history.map((d,j)=>`${xx(j)},${yy(d[key])}`).join(' ')}" fill="none" stroke="${colors[i]}" stroke-width="2.5"/>${history.length===1?`<circle cx="${xx(0)}" cy="${yy(history[0][key])}" r="4" fill="${colors[i]}"/>`:''}`).join('')}<text x="34" y="18" font-size="11">CE 上界 ${fmt(max,2)}</text><text x="540" y="183" font-size="11">更新 ${steps} 步</text></svg>`;
    renderSpotlight(e,r,rows,valid,sum);
    if(sftPlayer)sftPlayer.sync();
  }
  function update(n){try{const raw=$('sftRate').value,rate=raw.trim()?Number(raw):NaN;if(!Number.isFinite(rate)||rate<=0||rate>0.5)throw Error('学习率需在 (0, 0.5] 内。');for(let i=0;i<n&&steps<80;i++){last=step(model,batch,rate);model=last.model;steps++;history.push(scores(model));}reveal=Math.min(reveal,batch.records[selected].input.length);$('sftError').textContent='';render();}catch(err){$('sftError').textContent=err.message;}}
  ['sftMode','sftOwner','sftFault','sftEOS','sftReduction'].forEach(id=>$(id).addEventListener('change',reset));
  $('sftSample').addEventListener('change',()=>{if(sftPlayer)sftPlayer.stop();selected=Number($('sftSample').value);reveal=0;render();});
  $('sftNext').addEventListener('click',()=>{reveal++;render();});$('sftReveal').addEventListener('click',()=>{reveal=batch.records[selected].input.length;render();});
  $('sftStep').addEventListener('click',()=>update(1));$('sftFive').addEventListener('click',()=>update(5));$('sftReset').addEventListener('click',reset);
  render();
  if(globalThis.Lesson&&typeof globalThis.Lesson.attachPlayer==='function'&&$('sftPlayerMount')){
    sftPlayer=globalThis.Lesson.attachPlayer({
      mount:$('sftPlayerMount'),
      label:'SFT 标签移位与掩码聚焦播放控制',
      total:()=>batch.records[selected].input.length,
      current:()=>reveal,
      intervalMs:950,
      stopOnContainer:$('sftLab'),
      reset:()=>{reveal=0;render();},
      step:()=>{
        const max=batch.records[selected].input.length;
        if(reveal>=max)return false;
        reveal++;render();return reveal<max;
      },
      describe:(idx,max)=>{
        const r=batch.records[selected];
        if(idx===0)return `待播放（${r.sample.name} · 共 ${max} 个预测位置）`;
        const t=idx-1,y=r.targets[t];
        return `位置 ${idx}/${max}：logits[${t}]→pos ${t+r.offset}（${y===null?'mask=0 忽略':'mask=1 计入'}）`;
      }
    });
  }
  return api;
});
