(function(root){
  'use strict';
  const samples=[
    {id:'a1',group:'A',text:'我 喜欢 猫',split:'train'},{id:'a2',group:'A',text:'我 喜欢 猫',split:'train'},
    {id:'b1',group:'B',text:'你 喜欢 狗',split:'train'},{id:'b2',group:'B',text:'你 喜欢 狗',split:'train'},
    {id:'c1',group:'C',text:'他 喜欢 鸟',split:'dev'},{id:'c2',group:'C',text:'他 很 喜欢 鸟',split:'dev'},
    {id:'d1',group:'D',text:'她 喜欢 鱼',split:'test'},{id:'d2',group:'D',text:'她 很 喜欢 鱼',split:'test'}
  ];
  const cases=[
    {id:1,group:'short',a:1,b:1,fa:1,fb:1},{id:2,group:'short',a:1,b:1,fa:1,fb:1},
    {id:3,group:'short',a:0,b:1,fa:1,fb:1},{id:4,group:'short',a:0,b:1,fa:0,fb:1},
    {id:5,group:'long',a:1,b:1,fa:1,fb:1},{id:6,group:'long',a:1,b:1,fa:1,fb:1},
    {id:7,group:'long',a:1,b:0,fa:1,fb:1},{id:8,group:'long',a:0,b:0,fa:1,fb:1}
  ];
  function splitAudit(rows){
    const counts={train:0,dev:0,test:0},groups=new Map();
    rows.forEach(r=>{if(!Object.hasOwn(counts,r.split))throw new Error('未知数据分区');counts[r.split]++;if(!groups.has(r.group))groups.set(r.group,new Set());groups.get(r.group).add(r.split);});
    return {counts,leaks:[...groups].filter(([,s])=>s.size>1).map(([g])=>g),empty:Object.keys(counts).filter(k=>counts[k]===0)};
  }
  function score(rows){
    if(!rows.length)return {n:0,a:null,b:null,fa:null,fb:null,delta:null};
    for(const r of rows)for(const k of ['a','b','fa','fb'])if(r[k]!==0&&r[k]!==1)throw new Error('评分必须为 0 或 1');
    const result={n:rows.length};for(const k of ['a','b','fa','fb'])result[k]=rows.reduce((s,r)=>s+r[k],0)/rows.length;
    result.delta=result.b-result.a;return result;
  }
  function pairedBootstrap(rows,repetitions=2000,seed=42){
    if(!rows.length||!Number.isInteger(repetitions)||repetitions<2||repetitions>10000)throw new Error('需要非空样本和 2–10000 次重采样');
    score(rows);let state=seed>>>0;const values=[];
    const next=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296;};
    for(let k=0;k<repetitions;k++){let sum=0;for(let i=0;i<rows.length;i++){const r=rows[Math.floor(next()*rows.length)];sum+=r.b-r.a;}values.push(sum/rows.length);}
    values.sort((a,b)=>a-b);return {low:values[Math.floor(.025*(values.length-1))],high:values[Math.ceil(.975*(values.length-1))],observed:score(rows).delta};
  }
  function sequenceLoss(sequences){
    const values=sequences.flat();if(!values.length)throw new Error('至少需要一个有效目标');
    if(values.some(p=>typeof p!=='number'||!Number.isFinite(p)||p<0||p>1))throw new Error('概率必须在 0 到 1 之间');
    if(sequences.some(s=>!s.length))throw new Error('示例中的每个样本至少有一个目标');
    const total=values.reduce((s,p)=>s-Math.log(p),0),tokenMean=total/values.length;
    const sampleMean=sequences.reduce((s,row)=>s+row.reduce((t,p)=>t-Math.log(p),0)/row.length,0)/sequences.length;
    return {tokens:values.length,tokenMean,sampleMean,ppl:Math.exp(tokenMean)};
  }
  const candidates=[{id:'v1',dev:6,test:5},{id:'v2',dev:7,test:4},{id:'v3',dev:5,test:7},{id:'v4',dev:4,test:8}];
  const answers=[{id:'A',text:'周五 15:00',correct:true},{id:'B',text:'根据给出的活动安排，经过仔细阅读和分析，可以确定活动开始时间是周五 16:00。',correct:false}];
  function judge(order,mode){
    if(!Array.isArray(order)||order.length!==2||new Set(order.map(a=>a.id)).size!==2)throw new Error('需要两个不同的回答');
    if(mode==='left')return order[0].id;
    if(mode==='long')return [...order].sort((a,b)=>Array.from(b.text).length-Array.from(a.text).length)[0].id;
    if(mode==='reference'){const found=order.find(a=>a.correct);return found?found.id:null;}
    throw new Error('未知裁判规则');
  }
  const api={samples,cases,splitAudit,score,pairedBootstrap,sequenceLoss,candidates,answers,judge};
  root.EvaluationLab=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof document==='undefined')return;
  if(new URLSearchParams(root.location.search).get('preview')==='1'){
    for(const link of document.querySelectorAll('a[data-core-next]')){
      const url=new URL(link.href);
      url.searchParams.set('preview','1');
      link.href=url.href;
    }
  }
  const $=id=>document.getElementById(id),pct=x=>x===null?'无有效样本':`${(x*100).toFixed(1)}%`;
  let split=samples.map(r=>({...r})),rows=cases.map(r=>({...r})),group='all',seenTest=false,contaminated=false,selected='v2',order=[...answers];
  function drawSplit(){
    $('splitRows').innerHTML=split.map((r,i)=>`<tr><td>${r.id}</td><td>${r.group}</td><td>${r.text}</td><td><select aria-label="样本 ${r.id} 的分区" data-split="${i}">${[['train','训练'],['dev','验证'],['test','测试']].map(([v,l])=>`<option value="${v}"${r.split===v?' selected':''}>${l}</option>`).join('')}</select></td></tr>`).join('');
    $('splitRows').querySelectorAll('select').forEach(el=>el.addEventListener('change',()=>{split[Number(el.dataset.split)].split=el.value;splitResult();}));splitResult();
  }
  function splitResult(){const r=splitAudit(split);$('splitResult').textContent=`训练 ${r.counts.train} / 验证 ${r.counts.dev} / 测试 ${r.counts.test}。${r.leaks.length?'跨分区的同源组：'+r.leaks.join('、')+'。先修复再评分。':'已知同源组未跨分区；仍需核对时间边界和未知近重复。'}${r.empty.length?' 空分区：'+r.empty.join('、')+'。':''}`;$('splitResult').dataset.state=r.leaks.length||r.empty.length?'incorrect':'correct';}
  $('splitLeak').addEventListener('click',()=>{split[0].split='test';drawSplit();});$('splitReset').addEventListener('click',()=>{split=samples.map(r=>({...r}));drawSplit();});
  const chosenRows=()=>rows.filter(r=>group==='all'||r.group===group);
  function metrics(){const r=score(chosenRows());$('metricRows').innerHTML=chosenRows().map(row=>`<tr><td>${row.id}</td><td>${row.group==='short'?'短题':'长题'}</td><td>${row.a?'正确':'错误'}</td><td><label><input type="checkbox" data-result="${row.id}"${row.b?' checked':''} aria-label="题 ${row.id} B 是否正确"> ${row.b?'正确':'错误'}</label></td><td>${row.fa?'合规':'不合规'} / ${row.fb?'合规':'不合规'}</td></tr>`).join('');
    $('metricRows').querySelectorAll('input').forEach(el=>el.addEventListener('change',()=>{rows.find(x=>x.id===Number(el.dataset.result)).b=Number(el.checked);
      metrics();
      $('metricRows').querySelector(`[data-result="${el.dataset.result}"]`).focus();}));
    const regions = [['仅 A 对', 1, 0], ['都对', 1, 1], ['仅 B 对', 0, 1], ['都错', 0, 0]];
    $('pairedRegions').innerHTML = regions.map(([label, a, b]) => {
      const ids = chosenRows().filter(row => row.a === a && row.b === b).map(row => row.id);
      return `<div><strong>${label} · ${ids.length} 题</strong><br>题号 ${ids.join('、') || '无'}</div>`;
    }).join('');
    $('metricResult').textContent=`n=${r.n}；A 正确率 ${pct(r.a)}；B 正确率 ${pct(r.b)}；差值 ${(100*r.delta).toFixed(1)} 个百分点。格式合规率 A ${pct(r.fa)} / B ${pct(r.fb)}。`;
    $('metricGroups').textContent=['short','long'].map(g=>{const s=score(rows.filter(r=>r.group===g));return `${g==='short'?'短题':'长题'}：A ${pct(s.a)} → B ${pct(s.b)}`;}).join('；');$('bootstrapResult').textContent=`本次从 ${r.n} 题中配对重采样。点击运行查看差值区间。`;
  }
  $('metricGroup').addEventListener('change',e=>{group=e.target.value;metrics();});$('metricReset').addEventListener('click',()=>{rows=cases.map(r=>({...r}));group='all';$('metricGroup').value=group;metrics();});
  $('bootstrapRun').addEventListener('click',()=>{const r=pairedBootstrap(chosenRows());$('bootstrapResult').textContent=`配对 bootstrap（每轮抽 ${chosenRows().length} 题）：固定种子 42，2000 次；B−A 观察差值 ${(100*r.observed).toFixed(1)} 个百分点；95% 百分位区间 [${(r.low*100).toFixed(1)}, ${(r.high*100).toFixed(1)}] 个百分点。它只反映这组题的重采样，不修复题集偏差或样本依赖。`;});
  function loss(){const p=Number($('probabilityOne').value);$('probabilityValue').textContent=p.toFixed(2);const r=sequenceLoss([[p],[.5,.5,.5]]);$('lossResult').textContent=`样本 1：1 个目标，p=${p.toFixed(2)}；样本 2：3 个目标，各 p=0.5。有效 Token 平均 NLL=${r.tokenMean.toFixed(6)}；PPL=${r.ppl.toFixed(6)}。先逐样本平均再平均=${r.sampleMean.toFixed(6)}（另一种权重）。`;}
  $('probabilityOne').addEventListener('input',loss);
  function selection(){
    $('selectionRows').innerHTML=candidates.map(c=>`<tr><td>${c.id}${c.id===selected?' ← 当前选择':''}</td><td>${c.dev}/8</td><td>${seenTest?c.test+'/8':'最终选择前隐藏'}</td></tr>`).join('');
    $('selectionResult').textContent=contaminated?'你已经看过测试结果后改选模型。这些测试反馈已经参与开发；当前分数不能继续作为独立最终测试。':seenTest?`固定选择 ${selected} 后揭示：测试 ${candidates.find(c=>c.id===selected).test}/8。单次结果会有波动，不能因此宣布一种方法普遍更好。`:'先依据验证集和任务约束选择，再冻结选择并揭示测试。';
    $('selectionResult').dataset.state=contaminated?'incorrect':'';
  }
  $('candidateChoice').addEventListener('change',e=>{if(seenTest&&selected!==e.target.value)contaminated=true;selected=e.target.value;selection();});
  $('revealTest').addEventListener('click',()=>{seenTest=true;selection();});$('selectionReset').addEventListener('click',()=>{seenTest=false;contaminated=false;selected='v2';$('candidateChoice').value=selected;selection();});
  function judging(){const mode=$('judgeMode').value,win=judge(order,mode);$('judgeAnswers').innerHTML=order.map((a,i)=>`<div class="card"><h4>${i===0?'左':'右'}侧 · 回答 ${a.id}</h4><p>${a.text}</p></div>`).join('');$('judgeResult').textContent=`规则选中回答 ${win}。${mode==='left'?'调换顺序后它会改选另一份内容，说明评分依赖展示位置。':mode==='long'?'内容更长的 B 含错误时间；字数不能替代事实支持。':'本题事实与时间格式已人工核对，选择 A；这是预设规则，未调用 LLM，也不是通用语义判卷器。'}`;}
  $('judgeMode').addEventListener('change',judging);$('judgeSwap').addEventListener('click',()=>{order.reverse();judging();});
  drawSplit();metrics();loss();selection();judging();
})(typeof globalThis!=='undefined'?globalThis:this);
