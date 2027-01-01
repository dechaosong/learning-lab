(() => {
  'use strict';
  const api=globalThis.TraceLab;
  const $=id=>document.getElementById(id);
  const fmt=(x,d=4)=>Number(x.toFixed(d)).toString();
  const percent=n=>fmt(n*100,2)+'%';
  const vec=(v,d=4)=>'['+v.map(x=>fmt(x,d)).join(', ')+']';
  const press=(btn,on)=>btn.setAttribute('aria-pressed',String(on));
  function stats(id,values) {
    $(id).innerHTML=values.map(([label,x])=>`<div><span>${label}</span><b>${x}</b></div>`).join('');
  }
  function group(id,key,choose) {
    $(id).addEventListener('click',event=>{
      const button=event.target.closest('button');
      if (button) choose(button.dataset[key]);
    });
  }
  const nav=document.querySelector('.nav-chapter');
  const title=document.createElement('b');
  title.textContent='一条请求的四次实验';
  nav.replaceChildren('语言模型 · 跨章实验',title);
  if (new URLSearchParams(location.search).get('preview')==='1') {
    for (const a of document.querySelectorAll('main a[href*=".html"]')) {
      const url=new URL(a.href);
      if (!/^https?:/i.test(a.getAttribute('href'))) {
        url.searchParams.set('preview','1');
        a.href=url.href;
      }
    }
  }

  // The controls keep their DOM identity when a different cell becomes active.
  let i=1, j=0, step=0;
  const variables=['X 查表','Q K 旋转','s 打分','α 遮罩','o 汇总','KV 追加'];
  const snippets=[
    'X = E[ids]','Q, K = rotate(X, pos × θ)','s = Q[i] @ K.T / √2',
    'α = softmax(mask(s, i))','o = α @ X','Kc, Vc ← 追加当前旋转键和原值'
  ];
  $('queries').innerHTML=api.trace().ids.map((_,k)=>`<button type="button" data-i="${k}"></button>`).join('');
  $('variables').innerHTML=variables.map((v,k)=>`<button type="button" data-step="${k}">${v}</button>`).join('');
  $('matrix').innerHTML=`<div class="tl-m-head"><span>来源 j</span><b></b><span></span></div>`+
    api.trace().ids.map((_,k)=>`<div><button type="button" data-j="${k}"></button><b></b><span></span></div>`).join('');
  function renderMath(r) {
    const {x,rotated,cacheK,cacheV,position,angle,ids}=r;
    const scores=r.batch.scores[i], alpha=r.batch.weights[i], kept=r.visible[i];
    const a=angle*180/Math.PI;
    const cols=[
      ['查表 Xⱼ','词表行',k=>vec(x[k]),k=>'ID '+ids[k]],
      ['旋转后 Kⱼ','旋转角',k=>vec(rotated[k],3),k=>fmt(k*a,1)+'°'],
      ['缩放分数 sⱼ','点积',k=>fmt(scores[k]),k=>fmt(scores[k]*Math.SQRT2,3)],
      ['权重 αⱼ','遮罩后',k=>fmt(alpha[k]),k=>kept[k]?fmt(scores[k],3):'−∞'],
      ['贡献 αⱼ Vⱼ','权重',k=>vec(x[k].map(z=>alpha[k]*z),3),k=>fmt(alpha[k],3)],
      ['缓存的键','缓存的值',k=>cacheK[k]?vec(cacheK[k],3):'—',k=>cacheV[k]?vec(cacheV[k]):'—']
    ][step];
    for(const [k,row] of [...$('matrix').children].entries()) {
      const [btn,active,other]=row.children;
      active.textContent=k?cols[2](k-1):cols[0];
      other.textContent=k?cols[3](k-1):cols[1];
      if (k) {
        btn.textContent=(k-1)+' '+api.words[ids[k-1]];
        press(btn,k-1===j);
        row.classList.toggle('tl-selected',k-1===j);
      }
    }
    const q=rotated[i],key=rotated[j];
    const products=q.map((v,k)=>v*key[k]);
    const expo=scores.map((s,k)=>kept[k]?Math.exp(s):0);
    const total=expo.reduce((sum,v)=>sum+v,0);
    const contribution=x[j].map(v=>v*alpha[j]);
    const terms=[
      ['X · 词表中的哪一行？',
       `第 ${j} 个位置是“${api.words[ids[j]]}”，词表编号 ${ids[j]}。<br>X[${j}] = E[${ids[j]}] = ${vec(x[j])}。把周五换成周六，位置不变，查到的向量会变。`],
      ['Q 和 K · 一起转动',
       `查询 Q[${i}] 旋转 ${fmt(i*a)}° 得 ${vec(q)}。<br>键 K[${j}] 旋转 ${fmt(j*a)}° 得 ${vec(key)}。<br>两者相对角度的位移为 (${j} − ${i}) × ${fmt(a)}°。`],
      ['s · 先点积再缩放',
       `Q[${i}] · K[${j}] = ${fmt(products[0])} + (${fmt(products[1])})。<br>s[${j}] = ${fmt(scores[j]*Math.SQRT2)} ÷ √2 ≈ ${fmt(scores[j])}。每个键有 2 个坐标。`],
      ['α · 在可见列内归一化',
       `第 ${j} 列${kept[j]?'可见，分子为 exp('+fmt(scores[j])+')':'被拦住，分子为 0'}。<br>α[${j}] ≈ ${fmt(expo[j])} ÷ ${fmt(total)} = ${fmt(alpha[j])}。分母只加上面可见项的指数。`],
      ['o · 权重乘值，再求和',
       `第 ${j} 行贡献 ${fmt(alpha[j])} × ${vec(x[j])} ≈ ${vec(contribution)}。<br>四项按坐标相加，o[${i}] = ${vec(r.output)}。形状 (1 × 4)(4 × 2) → 1 × 2。`],
      ['KV · 只追加当前行',
       `已有 ${position} 行。本次用位置 ${r.offset} 旋转 Q 和 K，追加后共有 ${cacheK.length} 行。${j>i?'选中行还没有进入缓存。':'所选行已在缓存内。'}<br>对缓存再做打分、归一化与汇总，得到 ${vec(r.cached.output[0])}。`]
    ][step];
    $('mathTitle').textContent=terms[0];
    $('mathLine').innerHTML=terms[1];
    $('codeLine').innerHTML=snippets.map((s,k)=>`<div class="${k===step?'tl-here':''}">${s}</div>`).join('');
    for(const [k,button] of [...$('variables').children].entries()) press(button,k===step);
    $('prevStep').disabled=step===0;
    $('nextStep').disabled=step===variables.length-1;
    $('stepCount').textContent=`第 ${step+1} 步 / 6`;
  }
  function renderToken() {
    const fault=$('fault').value;
    const r=api.trace({position:i,alternate:$('replaceDay').checked,fault,angle:+$('angle').value*Math.PI/180});
    const ids=r.ids, alpha=r.batch.weights[i];
    for(const [k,button] of [...$('queries').children].entries()) {
      button.innerHTML=`<span>${k}</span><b>${api.words[ids[k]]}</b>`;
      press(button,k===i);
    }
    const center=k=>50+100*k;
    const lines=alpha.map((weight,k)=>`<path d="M${center(i)},0 C${center(i)},26 ${center(k)},20 ${center(k)},46" class="${weight?'':'tl-blocked'}" stroke-width="${1+7*weight}"/>`);
    $('arcs').innerHTML=`<svg viewBox="0 0 400 46" preserveAspectRatio="none">${lines.join('')}</svg>`;
    $('weights').innerHTML=alpha.map((weight,k)=>`<b class="${weight?'':'tl-blocked'}">${weight?percent(weight):'遮住'}<i style="width:${percent(weight)}"></i></b>`).join('');
    $('readWeights').textContent='整句计算时，“'+api.words[ids[i]]+'”这一行分给各列的权重。'+
      (i<3?'这一行要预测的下一个词元是“'+api.words[ids[i+1]]+'”。':'短句到此结束，本例没有再给句号配标签。');
    const err=r.error<1e-10?0:r.error;
    stats('tokenStats',[['整句输出',vec(r.output)],['缓存输出',vec(r.cached.output[0])],['最大坐标差',fmt(err)]]);
    $('tokenReason').textContent=fault==='future'?
      (i===3?'已经读到最后一行，没有未来列暴露。试试点回“改到”。':
        '整句路径放开了第 '+(i+1)+' 行以后的内容（含该行）。缓存里还没有这些词。'+(!err?'这次向量碰巧相同，仍需检查可见范围。':'')):
      fault==='restart'?
        (err?'续写时本应从位置 '+i+' 开始，却把新词按位置 0 旋转。过去的键还留在原来的坐标里。':
        '位置虽设为 0，这组数值仍相同。试试查询“改到”，每格旋转 45°。'):
        '两个输出一致。整句计算先屏蔽未来，逐词计算只读已经存下的键和值。';
    renderMath(r);
  }
  group('queries','i',v=>{ i=+v; renderToken(); });
  group('matrix','j',v=>{ j=+v; renderToken(); });
  group('variables','step',v=>{ step=+v; renderToken(); });
  $('prevStep').onclick=()=>{step--;renderToken();};
  $('nextStep').onclick=()=>{step++;renderToken();};
  for(const id of ['fault','angle','replaceDay']) $(id).onchange=renderToken;
  $('resetToken').onclick=()=>{
    i=1;j=step=0;
    $('fault').value='none';
    $('replaceDay').checked=false;
    $('angle').value='45';
    renderToken();
  };
  renderToken();

  let mode='sft';
  const goalNames={text:'预训练目标',sft:'SFT',dpo:'DPO'};
  const days=['周五','周六'];
  function renderTraining() {
    const winner=+$('day').value,loser=1-winner, steps=+$('updates').value;
    const adapter=$('param').value==='adapter';
    const runs=Object.keys(goalNames).map(m=>[m,api.train({mode:m,adapter,winner,steps})]);
    const {first,last,weights,a,b}=runs.find(([m])=>m===mode)[1];
    for (const btn of $('goals').children) press(btn,btn.dataset.mode===mode);
    $('updateLabel').value=steps+' 步';
    $('supervision').innerHTML=last.rows.map((rows,k)=>{
      const tags=rows.map(row=>{
        const [tone,status]=row.coefficient<0?['minus','相对压低']:row.coefficient>0?
          ['plus',mode==='dpo'?'相对提高':'预测目标'] : ['',mode==='sft'&&k!==winner?'本句不用':'仅作条件'];
        return `<div class="${tone}"><b>${api.words[row.target]}</b><span>${status}</span></div>`;
      });
      return `<div class="tl-targets"><div><b>读书会</b><span>${mode==='sft'&&k!==winner?'本句不用':'起点'}</span></div>${tags.join('')}</div>`;
    }).join('');
    $('goalHelp').textContent={
      text:'两段文本都读。各有 3 个下一词目标，合计 6 项。选择周五或周六不会改变这个目标。',
      sft:'只用含“'+days[winner]+'”的句子，算日期和句号的损失。“读书会”“改到”都可见，不直接记入平均损失。',
      dpo:'给定相同提示，比较完整回答。日期和句号各贡献一项对数概率，合成 1 个偏好对的损失。标签表示优化方向，单词的概率不保证逐项往这个方向变化。'
    }[mode];
    stats('trainStats',[['可训练参数',adapter?'7 个 · A 和 B':'10 个 · W'],['初始损失',fmt(first.loss)],['当前损失',fmt(last.loss)]]);
    $('compareTrain').innerHTML=[['初始',first.pFriday],...runs.map(([m,r])=>[goalNames[m],r.last.pFriday])].map(([name,p])=>
      `<div class="tl-bar ${name===goalNames[mode]?'tl-now':''}"><span>${name}</span><div><i style="width:${100*p}%"></i></div><b>${percent(p)}</b></div>`).join('');
    $('trainReason').textContent=(mode==='dpo'?'当前偏好差值为 '+fmt(last.margin)+'。正数表示相对参考模型，更偏向“'+days[winner]+'”这份回答。':
      mode==='text'?'两条文本都参加了训练，损失反映 6 个位置的平均表现。':
      '当前用“'+days[winner]+'。”示范。注意句号也占了一半的监督位置。')+
      (adapter?' 低秩更新只动 2 + 5 个数，原始 W₀ 保持冻结。':' 本次可以直接改 W 的 5 × 2 个数。');
    const next=last.rows[0][1].prob;
    const best=next.indexOf(Math.max(...next));
    const friday=next[2]/(next[2]+next[4]);
    $('prediction').innerHTML=`在五个候选中选，第一名是“${api.words[best]}”，概率 ${percent(next[best])}。<br>若只允许“周五”和“周六”，就把两项重新归一化。周五占 ${percent(next[2])} ÷ (${percent(next[2])} + ${percent(next[4])}) ≈ ${percent(friday)}，此时选“${friday>=.5?'周五':'周六'}”。`;
    const piece=(list)=>list.map(row=>fmt(row.nll)).join(' + ');
    const [left,right]=last.rows;
    const detail={
      text:`（${piece(left)} + ${piece(right)}）÷ 6 ≈ ${fmt(last.loss)}。`,
      sft:`（${piece(last.rows[winner].slice(1))}）÷ 2 ≈ ${fmt(last.loss)}。`,
      dpo:`对每个回答，把日期和句号的对数概率相加。参考模型是固定初始模型。偏好差值 m = (${fmt(last.logp[winner])} − (${fmt(api.reference[winner])})) − (${fmt(last.logp[loser])} − (${fmt(api.reference[loser])})) ≈ ${fmt(last.margin)}。取 β = 0.5，损失 ln(1 + exp(−βm)) ≈ ${fmt(last.loss)}。`
    }[mode];
    $('lossMath').innerHTML=`<p><b>第 ${steps} 步后的损失　</b>${detail}</p><p>若单个位置的正确词编号为 y，则负对数似然对打分 zⱼ 的导数为 pⱼ − 1[j = y]。乘以输入向量 h，再乘这个位置的系数，就得到它对第 j 行权重的梯度。${mode==='dpo'?'对偏好回答的每项，系数为 β ÷ (1 + exp(βm))，另一回答取负值。':'被计入的每一项系数为 1/'+(mode==='text'?6:2)+'，忽略项为 0。'}</p>`;
    $('headMath').innerHTML=api.words.map((word,k)=>`<div>${word}　${vec(api.head[k])} → ${vec(weights[k])}</div>`).join('')+
      (adapter?`<div>A　${vec(a)}</div><div>Bᵀ　${vec(b)}</div>`:'');
  }
  group('goals','mode',v=>{mode=v;renderTraining();});
  $('param').onchange=$('day').onchange=$('updates').oninput=renderTraining;
  $('resetTraining').onclick=()=>{
    mode='sft';
    $('day').value='0';
    $('param').value='head';
    $('updates').value='4';
    renderTraining();
  };
  renderTraining();

  const labels={ok:'按时',late:'超时',rejected:'拒收'};
  let selected=3;
  $('timeline').innerHTML='<div class="tl-axis"></div>'+api.schedule().jobs.map((row,k)=>
    `<button type="button" class="tl-job" data-row="${k}"></button>`).join('');
  function renderService() {
    const memory=+$('budget').value, parallel=+$('slots').value, timeout=+$('deadline').value;
    const result=api.schedule({memory,parallel,timeout,archive:+$('archive').value});
    $('budgetLabel').value=memory+' MiB';
    $('slotsLabel').value=parallel+' 条';
    const ms=n=>n===null?'无样本':n+' ms';
    $('capacity').textContent=`每 MiB 存 64 个位置。可用 ${result.capacity} 个，峰值占用 ${result.peak} 个。首词计入输出上限。`;
    stats('serviceStats',[['按时 / 到达',result.ok+' / 4'],['已完成 P95',ms(result.p95)],['只看按时 P95',ms(result.onTime95)]]);
    const stop=Math.max(...result.jobs.map(row=>row.end??row.arrival));
    const limit=Math.max(20,Math.ceil(stop/10)*10);
    const scale=t=>t*100/limit+'%';
    const segment=(from,to,kind)=>`<i class="${kind}" style="left:${scale(from)};width:${scale(to-from)}"></i>`;
    $('timeline').firstElementChild.innerHTML=`<span>0</span><span>${limit/2}</span><span>${limit} ms</span>`;
    for (const [k,job] of result.jobs.entries()) {
      const label=labels[job.status], denied=job.status==='rejected';
      const chart=denied?`<i class="tl-cross" style="left:${scale(job.arrival)}">×</i>`:
        segment(job.arrival,job.start,'tl-queue')+segment(job.start,job.first,'tl-first')+segment(job.first,job.end,'tl-rest');
      const btn=$('timeline').children[k+1];
      btn.innerHTML=`<b>${job.name}</b><span class="tl-lane">${chart}</span><span class="tl-tag ${job.status}">${label}${denied?'':' '+job.latency+' ms'}</span>`;
      btn.setAttribute('aria-label',`${job.name} 到达 ${job.arrival} 毫秒，${label}${denied?'':'，总延迟 '+job.latency+' 毫秒'}。查看计算`);
      press(btn,k===selected);
    }
    const job=result.jobs[selected];
    const reason=job.waits?.length ? ' 等待原因包括'+job.waits.join('、')+'。' : '';
    const timing=job.status==='rejected'?
      `单项超过 ${result.capacity} 个可用位置，到达就拒收，不进入延迟分位数。`:
      `从 ${job.arrival} ms 等到 ${job.start} ms 开始，排队 ${job.start-job.arrival} ms。${reason}<br>首词延迟 = ${job.start-job.arrival} + 2 + ⌈${job.prompt} ÷ 64⌉ = ${job.ttft} ms。<br>总延迟 = ${job.ttft} + 5 × (${job.generate} − 1) = ${job.latency} ms。时钟走到 ${job.end} ms 时完成。${job.latency>timeout?'超过':'未超过'} ${timeout} ms 的时限。`;
    $('detailJob').innerHTML=`<b>${job.name}　${job.arrival} ms 到达</b><br>${job.prompt} 个输入 + ${job.generate} 个输出，需 ${job.size} 个位置。${timing}`;
    const latencies=result.jobs.flatMap(row=>row.status==='rejected'?[]:[row.latency]).sort((m,n)=>m-n);
    $('denominator').textContent=`完成 ${result.served} 条，按延迟排序为 ${latencies.join('、')} ms。其中 ${result.late} 条超时，另有 ${result.rejected} 条被拒。`+
      (result.ok===0?'没有按时样本，此栏的 P95 无法定义。':result.late?'若只看按时返回，请求集合就变了，不能据此声称提速。':'没有删去超时样本，两组分位数相同。');
  }
  group('timeline','row',v=>{selected=+v;renderService();});
  $('budget').oninput=$('slots').oninput=$('archive').onchange=$('deadline').onchange=renderService;
  $('resetService').onclick=()=>{
    selected=3;
    $('budget').value='32';
    $('slots').value='2';
    $('archive').value='1024';
    $('deadline').value='40';
    renderService();
  };
  renderService();

  const reports=[
    {text:'甲提供在线试用，展示了一行“读书会改到 → 周五。”。附录只有按时回复请求的 P95，未列出拒收和超时数。',evidence:{answer:'有完整输入和对应的样例输出。'}},
    {text:'乙提供参数文件和本地推理脚本。报告列出四次到达，延迟分别为 24、39、38、50 ms，完成时限 40 ms。未给输出文字、语料或中间检查点。',evidence:{local:'已列出参数文件与可在本机运行的程序。',deadline:'四条都记录了延迟，按时的是前三条，按时率 3/4。'}},
    {text:'丙放出了权重、推理程序、语料与采样记录、训练脚本和每百步保存的检查点。示例写着“读书会改到 → 周五。”。没有服务日志。',evidence:{answer:'给出一组可核查的示例。',local:'权重和推理程序都在清单中。',train:'训练过程的三个部分都有材料可以追查。'}}
  ];
  const claims={
    answer:'需要这条请求对应的输出原文。',
    local:'在线入口或演示不能代替权重和本地推理程序。',
    train:'还要查训练输入、生成检查点的代码和中途保存的状态。',
    deadline:'需要到达总数、时限和按时完成数，或能重算这些量的日志。'
  };
  let report=0;
  const inputs=[...document.querySelectorAll('.tl-claims input')];
  function showReport(index) {
    report=index;
    for (const btn of $('sources').children) press(btn,+btn.dataset.doc===report);
    $('reportText').textContent=reports[report].text;
    for (const input of inputs) input.checked=false;
    $('paperResult').replaceChildren();
  }
  group('sources','doc',v=>showReport(+v));
  $('resetPaper').onclick=()=>showReport(0);
  for (const input of inputs) input.onchange=()=>$('paperResult').replaceChildren();
  $('verifyPaper').onclick=()=>{
    const {evidence}=reports[report];
    const errors=inputs.filter(el=>el.checked!==Boolean(evidence[el.value]));
    const messages=errors.length?errors.map(el=>`<li>${el.checked?'证据不足':'漏选了一项'}。${evidence[el.value]||claims[el.value]}</li>`).join(''):
      Object.values(evidence).map(detail=>`<li>${detail}</li>`).join('');
    $('paperResult').innerHTML=`<b>${errors.length?'再核对 '+errors.length+' 项':'全部符合资料'}</b><ul>${messages}</ul>`;
  };
  showReport(0);
})();
