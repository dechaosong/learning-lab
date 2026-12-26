(function (root) {
  'use strict';
  // 原创固定教学向量；维度依次为科普、故事，不是训练所得 embedding。
  const ITEMS = Object.freeze([
    {id:'A',name:'星空入门',vector:Object.freeze([1,0])},
    {id:'B',name:'山城故事',vector:Object.freeze([0,1])},
    {id:'C',name:'科学小说',vector:Object.freeze([1,1])},
    {id:'D',name:'自然观察',vector:Object.freeze([0.8,0.2])},
    {id:'E',name:'旅途随笔',vector:Object.freeze([0.2,0.8])}
  ].map(Object.freeze));
  const DEFAULTS = Object.freeze({history:'A B C',record:'full',candidate:'D',decay:0.5,temperature:1,padding:1,positions:true});
  function vector(v,limit=10000) {if(!Array.isArray(v)||v.length!==2||v.some(x=>!Number.isFinite(x)||Math.abs(x)>limit))throw new Error('向量必须含两个有限数值；历史输入绝对值不超过 10000');}
  function dot(a,b) {vector(a,Infinity);vector(b,Infinity);const value=a[0]*b[0]+a[1]*b[1];if(!Number.isFinite(value))throw new Error('点积超出有限数值范围');return value;}
  function softmax(scores,valid) {
    if(!Array.isArray(scores)||scores.some(x=>!Number.isFinite(x)))throw new Error('softmax 分数必须有限');
    valid=valid===undefined?scores.map(()=>true):valid;
    if(!Array.isArray(valid)||valid.length!==scores.length||valid.some(x=>typeof x!=='boolean'))throw new Error('有效标记不匹配');
    let max=-Infinity;scores.forEach((x,i)=>{if(valid[i])max=Math.max(max,x);});
    if(max===-Infinity)return scores.map(()=>0);
    const exp=scores.map((x,i)=>valid[i]?Math.exp(x-max):0),sum=exp.reduce((a,b)=>a+b,0);
    return exp.map(x=>x/sum);
  }
  function rows(history) {if(!Array.isArray(history)||history.length>16)throw new Error('历史必须是最多 16 行的数组');history.forEach(x=>{if(x!==null)vector(x);});}
  function weighted(history,weights) {return [0,1].map(k=>history.reduce((s,v,i)=>s+(v===null?0:v[k]*weights[i]),0));}
  function aggregate(history,candidate,decay=0.5,temperature=1) {
    rows(history);vector(candidate);
    if(!Number.isFinite(decay)||decay<=0||decay>1)throw new Error('近期保留率必须在 (0,1]');
    if(!Number.isFinite(temperature)||temperature<0.05||temperature>10)throw new Error('温度必须在 0.05–10');
    const valid=history.map(x=>x!==null),count=valid.filter(Boolean).length;
    const meanWeights=valid.map(x=>x?1/count:0);
    let ordinal=0;const rawRecent=valid.map(on=>on?Math.pow(decay,count-1-ordinal++):0),sum=rawRecent.reduce((a,b)=>a+b,0);
    const recentWeights=rawRecent.map(x=>sum?x/sum:0);
    const logits=history.map(x=>x===null?0:dot(candidate,x)/temperature),attentionWeights=softmax(logits,valid);
    return {count,logits,meanWeights,recentWeights,attentionWeights,mean:weighted(history,meanWeights),recent:weighted(history,recentWeights),attention:weighted(history,attentionWeights)};
  }
  function selfAttention(history,causal=true,positions=true) {
    rows(history);if(typeof causal!=='boolean'||typeof positions!=='boolean')throw new Error('注意力模式必须为布尔值');
    let rank=0;const input=history.map(v=>{if(v===null)return [0,0];const j=rank++;return v.map((x,k)=>x+(positions?(k===0?0.2*j:-0.1*j):0));});
    const visible=history.map((v,i)=>history.map((w,j)=>v!==null&&w!==null&&(!causal||j<=i)));
    const scores=input.map(v=>input.map(w=>dot(v,w)/Math.sqrt(2)));
    const weights=scores.map((s,i)=>softmax(s,visible[i]));
    const output=weights.map(w=>weighted(input,w));
    return {input,visible,scores,weights,output};
  }
  function parseConfig(config) {
    if(!config||typeof config.history!=='string'||config.history.length>100)throw new Error('历史输入必须是最多 100 字符的书籍 ID');
    const ids=config.history.trim()?config.history.trim().split(/[\s,，]+/):[];
    if(ids.length>6||ids.some(id=>!ITEMS.some(i=>i.id===id)))throw new Error('历史最多 6 本，仅接受 A、B、C、D、E；空白代表无历史');
    const candidate=ITEMS.find(i=>i.id===config.candidate);
    if(!candidate)throw new Error('请选择目录中的目标候选');
    if(!Number.isInteger(config.padding)||config.padding<0||config.padding>3)throw new Error('左侧 padding 数必须为 0–3 的整数');
    if(typeof config.positions!=='boolean')throw new Error('位置开关无效');
    const history=Array(config.padding).fill(null).concat(ids.map(id=>ITEMS.find(i=>i.id===id).vector.slice()));
    // 对所有参数执行同一数学校验，空历史也不跳过。
    aggregate(history,candidate.vector,config.decay,config.temperature);
    return {ids,history,candidate};
  }
  function compute(config) {
    const parsed=parseConfig(config),{history,candidate}=parsed;
    const pooled=aggregate(history,candidate.vector,config.decay,config.temperature);
    const causal=selfAttention(history,true,config.positions),bidirectional=selfAttention(history,false,config.positions);
    const valid=history.map((v,i)=>v===null?-1:i).filter(i=>i>=0),last=valid.length?valid[valid.length-1]:-1;
    const changed=history.map(v=>v===null?null:v.slice());if(last>=0)changed[last]=[3,-2];
    const causalChanged=selfAttention(changed,true,config.positions),bidirectionalChanged=selfAttention(changed,false,config.positions);
    const previous=valid.slice(0,-1),delta=(a,b,i)=>Math.max(...a.output[i].map((x,j)=>Math.abs(x-b.output[i][j])));
    const diagnostics=previous.map(i=>({index:i,causalDelta:delta(causal,causalChanged,i),bidirectionalDelta:delta(bidirectional,bidirectionalChanged,i)}));
    const variants=[['均值',pooled.mean],['近期加权',pooled.recent],['候选条件',pooled.attention],['最后因果状态',last>=0?causal.output[last]:[0,0]]];
    const rankings=variants.map(([name,profile])=>({name,profile,scores:ITEMS.map(i=>({id:i.id,score:dot(name==='候选条件'?aggregate(history,i.vector,config.decay,config.temperature).attention:profile,i.vector)})).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id))}));
    const recorded = config.record === 'full' && parsed.ids.join(' ') === DEFAULTS.history;
    const targets = parsed.ids.slice(1);
    if (parsed.ids.length) targets.push(recorded ? 'E' : null);
    return {...parsed,targets,pooled,causal,bidirectional,changed,causalChanged,bidirectionalChanged,diagnostics,rankings,last};
  }
  function createSession() {
    let config={...DEFAULTS},result=null,stage=0;
    return {get config(){return {...config};},get result(){return result;},get stage(){return stage;},
      update(next){config={...config,...next};result=null;stage=0;},
      selectCandidate(candidate) {
        const next = {...config, candidate};
        if (result) result = compute(next);
        config = next;
      },
      next(){result=null;stage=Math.min(stage,3);try{result=compute(config);stage++;return result;}catch(e){stage=0;throw e;}},
      run(){result=null;stage=0;result=compute(config);stage=4;return result;},
      reset(){config={...DEFAULTS};result=null;stage=0;}};
  }
  const api={ITEMS,DEFAULTS,dot,softmax,aggregate,selfAttention,parseConfig,compute,createSession};
  root.SequenceLab=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof document==='undefined')return;
  const $=id=>document.getElementById(id);if(!$('sqHistory'))return;
  const session=createSession(),fmt=x=>Math.abs(x)<0.0000005?'0':Number(x.toFixed(6)).toString(),vec=x=>'['+x.map(fmt).join(', ')+']';
  const ids=['sqDecay','sqTemperature','sqPadding','sqPositions'];
  let player=null;
  const table=(caption,heads,body)=>'<table class="matrix-table"><caption>'+caption+'</caption><thead><tr>'+heads.map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+body.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  function pulseEl(el){if(!el||!el.classList)return;el.classList.remove('anim-pulse');void el.offsetWidth;el.classList.add('anim-pulse');}
  function updatePills(){const strip=$('sqStageStrip');if(!strip||typeof strip.querySelectorAll!=='function')return;strip.querySelectorAll('[data-sq-pill]').forEach(pill=>{const n=Number(pill.dataset.sqPill);if(pill.classList){pill.classList.toggle('active',session.stage>0&&n===session.stage);pill.classList.toggle('done',session.stage>0&&n<session.stage);}});}
  function renderFlow(r,animate){
    const box=$('sqFlowBox'),host=$('sqFlowSvg'),note=$('sqFlowNote');
    if(!box||!host)return;
    if(!r||session.stage<1){box.hidden=true;host.innerHTML='';if(note)note.textContent='';return;}
    box.hidden=false;
    const leakOn=Boolean($('sqLeakToggle')&&$('sqLeakToggle').checked);
    const padCount=session.config.padding,validIds=r.ids,totalSlots=r.history.length;
    const colW=96,padX=20,rightSummary=session.stage>=4?175:20;
    const svgW=Math.max(520,padX*2+Math.max(1,totalSlots)*colW+rightSummary),svgH=280;
    const slotX=idx=>padX+idx*colW+colW/2;
    const parts=[];
    parts.push('<svg viewBox="0 0 '+svgW+' '+svgH+'" role="img" aria-label="序列推荐下一项监督与因果可见性实时图示" style="--sequence-width:'+svgW+'px;display:block;width:100%;max-width:'+svgW+'px;height:auto;background:#fbfdff;border:1px solid '+(leakOn?'#e2a09a':'#d5deeb')+';border-radius:9px">');
    parts.push('<defs><marker id="sqArrBlue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#3866d9"/></marker><marker id="sqArrTeal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#188778"/></marker><marker id="sqArrRed" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#c93b32"/></marker></defs>');
    const bannerText=leakOn?'⚠ 未来泄漏模式（双向可见）：红色回流箭允许早期位置偷看后续目标':'✓ 因果模式（j ≤ t 可见）：蓝色箭头仅读当前及过去，绿箭预测下一目标';
    parts.push('<rect x="12" y="10" width="'+(svgW-24)+'" height="26" rx="6" fill="'+(leakOn?'#fdecec':'#edf4ff')+'" stroke="'+(leakOn?'#e2a09a':'#c5d6f5')+'"/><text x="22" y="27" font-size="12" font-weight="600" fill="'+(leakOn?'#a3312a':'#234ba4')+'">'+bannerText+'</text>');
    if(!validIds.length){
      for(let i=0;i<padCount;i++){
        const cx=slotX(i);
        parts.push('<rect x="'+(cx-34)+'" y="82" width="68" height="44" rx="8" fill="#f3f5f8" stroke="#b9c5d4" stroke-dasharray="4 3"/><text x="'+cx+'" y="101" text-anchor="middle" font-size="12" fill="#7c8b9e">PAD</text><text x="'+cx+'" y="118" text-anchor="middle" font-size="10" fill="#9aa8ba">屏蔽 ×</text>');
      }
      parts.push('<text x="24" y="168" font-size="13" fill="#52677f">当前有效历史为 0 条：没有可用的下一项监督对，输出零向量占位 [0, 0]。</text></svg>');
      host.innerHTML=parts.join('');
      if(note)note.textContent='空历史情形：所有权重与输出均为 0（占位值），没有个人兴趣证据。';
      return;
    }
    const validIndices=[];
    for(let i=0;i<totalSlots;i++)if(r.history[i]!==null)validIndices.push(i);
    if(session.stage>=1){
      for(let vi=0;vi<validIndices.length;vi++){
        const i=validIndices[vi],xTo=slotX(i);
        for(let vj=0;vj<=vi;vj++){
          const j=validIndices[vj],w=(leakOn?r.bidirectional:r.causal).weights[i][j];
          if(j===i){
            parts.push('<path d="M'+(xTo-10)+' 84 C'+(xTo-16)+' 58,'+(xTo+16)+' 58,'+(xTo+10)+' 84" fill="none" stroke="#3866d9" stroke-width="'+(1.2+2.2*w).toFixed(2)+'" opacity="0.72" marker-end="url(#sqArrBlue)"/>');
          }else{
            const xFrom=slotX(j),arcY=78-16*(vi-vj);
            parts.push('<path d="M'+xFrom+' 84 Q'+((xFrom+xTo)/2)+' '+arcY+' '+(xTo-6)+' 84" fill="none" stroke="#3866d9" stroke-width="'+(1.2+2.4*w).toFixed(2)+'" opacity="0.72" marker-end="url(#sqArrBlue)"/>');
          }
        }
      }
    }
    if(leakOn&&validIndices.length>=2){
      for(let vi=0;vi<validIndices.length-1;vi++){
        const i=validIndices[vi],xTo=slotX(i);
        for(let vj=vi+1;vj<validIndices.length;vj++){
          const j=validIndices[vj],xFrom=slotX(j),wLeak=r.bidirectional.weights[i][j],arcY=68-14*(vj-vi);
          parts.push('<path d="M'+xFrom+' 84 Q'+((xFrom+xTo)/2)+' '+arcY+' '+(xTo+6)+' 84" fill="none" stroke="#c93b32" stroke-width="'+(1.6+2.6*wLeak).toFixed(2)+'" stroke-dasharray="5 3" marker-end="url(#sqArrRed)"/>');
          if(vj===vi+1){
            parts.push('<text x="'+((xFrom+xTo)/2)+'" y="'+(arcY+14)+'" text-anchor="middle" font-size="10.5" font-weight="700" fill="#c93b32">泄漏 '+(100*wLeak).toFixed(0)+'%</text>');
          }
        }
      }
    }
    let tNum=0;
    for(let i=0;i<totalSlots;i++){
      const cx=slotX(i),isPad=r.history[i]===null;
      if(isPad){
        parts.push('<rect x="'+(cx-34)+'" y="84" width="68" height="46" rx="8" fill="#f3f5f8" stroke="#b9c5d4" stroke-dasharray="4 3"/><text x="'+cx+'" y="103" text-anchor="middle" font-size="12" font-weight="600" fill="#7c8b9e">PAD</text><text x="'+cx+'" y="121" text-anchor="middle" font-size="10" fill="#9aa8ba">权重 0 · ×</text>');
      }else{
        tNum++;
        const id=validIds[tNum-1],targetId=r.targets[tNum-1];
        const leakedHere=leakOn&&tNum<validIds.length;
        const boxFill=leakedHere?'#fff1f0':'#edf2ff',boxStroke=leakedHere?'#c93b32':'#3866d9';
        parts.push('<rect x="'+(cx-36)+'" y="84" width="72" height="46" rx="8" fill="'+boxFill+'" stroke="'+boxStroke+'" stroke-width="1.6"/><text x="'+cx+'" y="103" text-anchor="middle" font-size="11" fill="'+(leakedHere?'#a3312a':'#52677f')+'">t='+tNum+' 输入</text><text x="'+cx+'" y="122" text-anchor="middle" font-size="14" font-weight="700" fill="'+(leakedHere?'#a3312a':'#1f3f85')+'">'+id+'</text>');
        const arrowColor=targetId?'#188778':'#65788c',arrowMark='url(#sqArrTeal)';
        parts.push('<line x1="'+cx+'" y1="130" x2="'+cx+'" y2="162" stroke="'+arrowColor+'" stroke-width="2" marker-end="'+arrowMark+'"/>');
        const tgtFill=!targetId?'#edf2f8':(tNum===validIds.length?'#e6f6f0':'#f0f9f6');
        const tgtStroke=arrowColor;
        parts.push('<rect x="'+(cx-36)+'" y="166" width="72" height="44" rx="8" fill="'+tgtFill+'" stroke="'+tgtStroke+'" stroke-width="1.4"/><text x="'+cx+'" y="184" text-anchor="middle" font-size="10.5" fill="'+(leakedHere?'#a3312a':'#176f60')+'">'+(targetId?'下一项':'下一本')+'</text><text x="'+cx+'" y="202" text-anchor="middle" font-size="13.5" font-weight="700" fill="'+(leakedHere?'#a3312a':'#145b4f')+'">'+(targetId||'未知')+'</text>');
      }
    }
    const x = slotX(r.last);
    const score = dot(r.causal.output[r.last], r.candidate.vector);
    parts.push(`<path d="M${x} 144 h42 V245 H${x}" fill="none" stroke="#3866d9" stroke-width="2" marker-end="url(#sqArrBlue)"/>
      <rect x="${x-44}" y="226" width="84" height="40" rx="6" fill="#edf2ff" stroke="#3866d9"/>
      <text x="${x-2}" y="241" font-size="11" text-anchor="middle" fill="#234ba4">待评候选 ${r.candidate.id}</text>
      <text x="${x-2}" y="257" font-size="12" text-anchor="middle" fill="#234ba4">${session.stage===4 ? fmt(score) : '第 4 步打分'}</text>`);
    if(session.stage>=4&&r.last>=0){
      const sx=padX+totalSlots*colW+12,topBook=r.rankings[3].scores[0];
      parts.push('<rect x="'+sx+'" y="78" width="154" height="132" rx="10" fill="#eef6f3" stroke="#188778" stroke-width="1.6"/>');
      parts.push('<text x="'+(sx+12)+'" y="102" font-size="12" font-weight="700" fill="#145b4f">④ 最终因果状态</text>');
      parts.push('<text x="'+(sx+12)+'" y="126" font-size="11.5" fill="#23364b">h'+validIds.length+' = '+vec(r.causal.output[r.last])+'</text>');
      parts.push('<text x="'+(sx+12)+'" y="152" font-size="11.5" fill="#23364b">候选 '+r.candidate.id+' 分: '+fmt(dot(r.causal.output[r.last],r.candidate.vector))+'</text>');
      parts.push('<text x="'+(sx+12)+'" y="178" font-size="12" font-weight="700" fill="#234ba4">因果 Top-1: '+topBook.id+' ('+fmt(topBook.score)+')</text>');
      parts.push('<text x="'+(sx+12)+'" y="198" font-size="10.5" fill="#52677f">' + (r.diagnostics.length ? '早期因果差 = 0' : '无可比较位置') + '</text>');
    }
    parts.push('</svg>');
    host.innerHTML=parts.join('');
    if(note){
      const maxBi=r.diagnostics.length?Math.max(...r.diagnostics.map(d=>d.bidirectionalDelta)):0;
      if(session.stage<4){
        note.textContent='图中箭头表示可读位置。'+(r.diagnostics.length?'第 4 步再比较扰动末项前后的早期状态。':'当前没有可比较的早期位置。');
      }else if(leakOn){
        note.textContent=r.diagnostics.length?'未来泄漏已激活：扰动末项后，早期双向状态最大变动 Δ='+fmt(maxBi)+'（因果模式下严格为 0）。':'当前有效历史不足 2 条，无法形成跨时间步的未来泄漏。';
      }else{
        note.textContent='预测下一次事件：'+validIds.map((id,idx)=>'t='+(idx+1)+'('+id+')→'+(r.targets[idx]||'下一本未知')).join('，')+'。'+(padCount?'左侧 '+padCount+' 个 PAD 权重为 0，不污染有效位置。':'')+(r.diagnostics.length?' 勾选上方开关可对比未来泄漏（Δ='+fmt(maxBi)+'）。':'');
      }
    }
    if(animate)pulseEl(box);
  }
  function sync(){const c=session.config;$('sqRecord').value=c.record;$('sqHistory').value=c.history;$('sqCandidate').value=c.candidate;$('sqDecay').value=String(c.decay);$('sqTemperature').value=String(c.temperature);$('sqPadding').value=String(c.padding);$('sqPositions').checked=c.positions;}
  function clear(message){for(let i=1;i<=4;i++){$('sqPanel'+i).hidden=true;$('sqOutput'+i).innerHTML='';}const fb=$('sqFlowBox'),fs=$('sqFlowSvg'),fn=$('sqFlowNote');if(fb)fb.hidden=true;if(fs)fs.innerHTML='';if(fn)fn.textContent='';$('sqError').textContent='';$('sqStage').textContent=message||'尚未计算 · 点击“下一步”或“完整运行”。';updatePills();if(player)player.sync();}
  function update(){if(player)player.stop();session.update({record:$('sqRecord').value,history:$('sqHistory').value,candidate:$('sqCandidate').value,decay:$('sqDecay').value.trim()===''?NaN:Number($('sqDecay').value),temperature:$('sqTemperature').value.trim()===''?NaN:Number($('sqTemperature').value),padding:$('sqPadding').value===''?NaN:Number($('sqPadding').value),positions:$('sqPositions').checked});clear('输入已改变，旧结果已清除；请重新运行。');}
  function render(animate){const r=session.result;if(!r)return;for(let i=1;i<=4;i++)$('sqPanel'+i).hidden=i>session.stage;
    const names=r.history.map((v,i)=>v===null?'PAD':r.ids[i-session.config.padding]);
    $('sqOutput1').innerHTML=table('输入明细（按从旧到新排列；PAD 仅用于补齐长度，不代表阅读行为）',['槽位','ID','e（二维）','x = e + p','有效'],r.history.map((v,i)=>[i+1,names[i],v===null?'—':vec(v),vec(r.causal.input[i]),v===null?'否':'是']))+'<p>候选 '+r.candidate.id+' '+r.candidate.name+' = '+vec(r.candidate.vector)+'；有效历史 '+r.pooled.count+' 条。位置向量 '+(session.config.positions?'开启':'关闭')+'；ρ = '+fmt(session.config.decay)+'；τ = '+fmt(session.config.temperature)+'。</p>';
    $('sqOutput2').innerHTML=table('两种不依赖候选的兴趣摘要',['槽位 / ID','均值权重','近期权重'],names.map((name,i)=>[(i+1)+' / '+name,fmt(r.pooled.meanWeights[i]),fmt(r.pooled.recentWeights[i])]))+'<p>均值摘要 = '+vec(r.pooled.mean)+'；近期加权摘要 = '+vec(r.pooled.recent)+'。'+(r.pooled.count?'不妨点击“反转历史”，观察这两个向量谁变、谁不变。':'没有个人证据；零向量仅作占位，实际系统应回退到热门或编辑推荐。')+'</p>';
    const weightChart='<div class="sq-weight-chart" role="img" aria-label="候选条件注意力，各条横条长度表示 0 到 1 的归一化权重">'+names.map((name,i)=>'<div class="sq-weight-row"><span>'+name+'</span><div class="sq-weight-track"><i style="width:'+100*r.pooled.attentionWeights[i]+'%"></i></div><b>'+(100*r.pooled.attentionWeights[i]).toFixed(1)+'%</b></div>').join('')+'</div><p class="small muted">横条共用 0–100% 刻度，PAD 权重为 0。切换待评候选前，不妨先预测哪几条历史的权重会升高。</p>';
    $('sqOutput3').innerHTML=weightChart+table('候选条件注意力（直接基于原始向量 e 计算，不读取位置向量 p 或近期权重）',['槽位 / ID','logit = q·e / τ','softmax 权重'],names.map((name,i)=>[(i+1)+' / '+name,r.history[i]===null?'屏蔽':fmt(r.pooled.logits[i]),fmt(r.pooled.attentionWeights[i])]))+'<p>候选条件摘要 = '+vec(r.pooled.attention)+'；与待评候选点积 = '+fmt(dot(r.pooled.attention,r.candidate.vector))+'。权重只表示本段历史中的相对占比，不代表点击概率或因果关系。</p>';
    const leakOn=$('sqLeakToggle').checked;
    const visibleState=leakOn?r.bidirectional:r.causal;
    const matrixRows=visibleState.weights.map((row,i)=>[(i+1)+' / '+names[i],...row.map((w,j)=>visibleState.visible[i][j]?fmt(w):'×'),vec(visibleState.output[i])]);
    const checks=r.diagnostics.length?table('仅将最后一条有效行为替换为 [3, −2]，对比更早位置的状态变化',['更早槽位','因果模式（原状态 → 扰动后）','因果最大差','双向模式（原状态 → 扰动后）','双向最大差'],r.diagnostics.map(d=>[d.index+1,vec(r.causal.output[d.index])+' → '+vec(r.causalChanged.output[d.index]),fmt(d.causalDelta),vec(r.bidirectional.output[d.index])+' → '+vec(r.bidirectionalChanged.output[d.index]),fmt(d.bidirectionalDelta)])):'<p>至少需要两条有效行为，才能区分“更早位置”与“被扰动的未来位置”；当前无可验证的行。</p>';
    const maskGrid='<div class="sq-mask-scroll"><div class="sq-mask-grid" role="img" aria-label="注意力权重热力图，行是 Query、列是 Key，蓝色深浅表示权重大小，叉号表示屏蔽" style="grid-template-columns:80px repeat('+names.length+',minmax(52px,1fr))"><span>Query / Key</span>'+names.map((name,i)=>'<b>'+String(i+1)+' '+name+'</b>').join('')+visibleState.weights.map((row,i)=>'<b>'+String(i+1)+' '+names[i]+'</b>'+row.map((w,j)=>'<span class="sq-mask-cell '+(visibleState.visible[i][j]?'':'sq-masked')+'" style="background:rgba(56,102,217,'+(visibleState.visible[i][j]?(0.08+.4*w):0)+')">'+(visibleState.visible[i][j]?(100*w).toFixed(0)+'%':'×')+'</span>').join('')).join('')+'</div></div><p class="small muted">'+(leakOn?'双向模式允许读取后续有效行为（已产生未来泄漏）。':'每行只能读取当前及更早的有效行为。')+'PAD 所在行整行屏蔽；格子中除颜色深浅外还标有百分比与 ×，精确数值见下表。</p>';
    $('sqOutput4').innerHTML=maskGrid+table('原始缩放分数 xₜ·xⱼ / √2（× 表示不进入 Softmax 分母）',['Query / Key',...names.map((x,i)=>(i+1)+' '+x)],r.causal.scores.map((row,i)=>[(i+1)+' / '+names[i],...row.map((v,j)=>visibleState.visible[i][j]?fmt(v):'×')]))+table((leakOn?'双向':'因果')+'权重矩阵（行为 Query、列为 Key，× 表示屏蔽）',['Query / Key',...names.map((x,i)=>(i+1)+' '+x),'状态 h'],matrixRows)+checks+table('5 本候选书的点积排序（保留全部目录，包括已读图书）',['摘要方法','待评候选分数','完整排序'],r.rankings.map(x=>[x.name==='候选条件'?'候选条件（逐候选重算）':x.name,fmt(dot(x.profile,r.candidate.vector)),x.scores.map(s=>s.id+': '+fmt(s.score)).join(' → ')]))+'<p>候选条件分支会为每本候选单独重算 u(q)，而不是复用当前选中候选的向量；因此切换待评候选只改变上面板展示，不改变全目录排名。因果分支仅读取当前及更早历史，双向分支则用于演示取消屏蔽后的信息泄漏。'+(r.pooled.count?'':'空历史时所有候选同为 0 分，按 ID 顺序排列。')+'</p>';
    $('sqStage').textContent='已完成 '+session.stage+' / 4 步：'+['','核对输入','均值与近期性','候选条件兴趣','因果与未来扰动对照'][session.stage]+'。';
    renderFlow(r,animate);
    updatePills();
    if(animate&&session.stage>=1)pulseEl($('sqPanel'+session.stage));
    if(player)player.sync();
  }
  function execute(full,animate){try{full?session.run():session.next();$('sqError').textContent='';render(Boolean(animate));return true;}catch(e){clear('计算未完成；修正输入后重新运行。');$('sqError').textContent=e.message;return false;}}
  $('sqCandidate').addEventListener('change',()=>{
    if(player)player.stop();
    session.selectCandidate($('sqCandidate').value);
    render(false);
  });
  $('sqRecord').addEventListener('change',()=>{
    if($('sqRecord').value==='full')$('sqHistory').value=DEFAULTS.history;
    update();
  });
  function editHistory(){
    $('sqRecord').value='prefix';
    update();
  }
  $('sqHistory').addEventListener('input',editHistory);
  ids.forEach(id=>$(id).addEventListener(id==='sqHistory'||id==='sqDecay'||id==='sqTemperature'?'input':'change',update));
  if($('sqLeakToggle'))$('sqLeakToggle').addEventListener('change',()=>{if(player)player.stop();if(session.result)render(false);});
  $('sqNext').addEventListener('click',()=>{if(player)player.stop();execute(false,true);});
  $('sqRun').addEventListener('click',()=>{if(player)player.stop();execute(true,true);});
  $('sqReset').addEventListener('click',()=>{if(player)player.stop();if($('sqLeakToggle'))$('sqLeakToggle').checked=false;session.reset();sync();clear('已恢复默认输入并清除全部旧结果。');});
  $('sqReverse').addEventListener('click',()=>{const raw=$('sqHistory').value.trim();$('sqHistory').value=raw?raw.split(/[\s,，]+/).reverse().join(' '):'';editHistory();});
  $('sqEmpty').addEventListener('click',()=>{$('sqHistory').value='';editHistory();});
  const sqToolbar=$('sqNext')&&$('sqNext').parentNode;
  const sqLab=sqToolbar&&sqToolbar.parentNode;
  if(globalThis.Lesson&&typeof globalThis.Lesson.attachPlayer==='function'&&sqToolbar){
    player=globalThis.Lesson.attachPlayer({
      mount:sqToolbar,
      insert:'after',
      label:'序列监督与因果隔离演示',
      total:4,
      current:()=>session.stage,
      step:()=>{
        if(session.stage>=4)return false;
        const ok=execute(false,true);
        return ok&&session.stage<4;
      },
      reset:()=>{
        session.update({});
        clear('准备重新播放 4 步序列监督演示。');
      },
      describe:(idx,max)=>{
        const notes=[
          '准备就绪 · 点击播放，逐步查看下一项监督 → 均值与近期性 → 候选条件兴趣 → 因果与扰动对照',
          '① 配对输入与下一次事件，核对有效位置编号',
          '② 计算均值池化与近期加权',
          '③ 查看每本候选书对应的兴趣权重',
          '④ 对照因果状态与双向状态的未来扰动差值，核对全目录排序'
        ];
        return idx+' / '+max+' · '+(notes[idx]||'');
      },
      intervalMs:1200,
      stopOnContainer:sqLab
    });
  }
  sync();clear();
})(typeof globalThis!=='undefined'?globalThis:this);
