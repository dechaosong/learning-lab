(function(root){
  'use strict';
  function boot(env){
    const A=env.TinyLanguageProject,d=env.document,$=id=>d.getElementById(id),esc=env.Lesson.escape;
    const c=A.controller();let dirty=false,metrics=null,baseline=null,message='独立初始化完成。',generation=null,resume=null,diagnostic=null,task=null;
    const fmt=x=>x===null?'未定义':Number(x).toFixed(6);
    const table=(heads,rows)=>'<table><thead><tr>'+heads.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
    const fields=['Seed','Rate','Momentum','Warmup','Clip','Batch'];
    function read(){return A.config({seed:A.decimal($('p02Seed').value,'种子'),rate:A.decimal($('p02Rate').value,'学习率'),momentum:A.decimal($('p02Momentum').value,'动量'),warmup:A.decimal($('p02Warmup').value,'warmup'),clip:A.decimal($('p02Clip').value,'裁剪阈值'),batchSize:A.decimal($('p02Batch').value,'batch')});}
    function write(cfg){const keys=['seed','rate','momentum','warmup','clip','batchSize'];fields.forEach((k,i)=>$('p02'+k).value=String(cfg[keys[i]]));}
    function clearDerived(){generation=resume=diagnostic=task=null;for(const id of ['Generation','GenerationTrace','Resume','ResumeRows','Diagnostic','Task','TaskLoRA','Report'])$('p02'+id).textContent='';$('p02ReportText').value='';}
    function refresh(newOrigin=false){metrics=c.metrics();if(newOrigin)baseline={step:metrics.step,train:metrics.train.loss,holdout:metrics.holdout.loss};}
    function plot(){const pts=[baseline,...c.history()].filter(Boolean);if(!pts.length)return '';
      const x0=pts[0].step,x1=Math.max(x0+1,pts.at(-1).step),y1=Math.max(2,...pts.flatMap(p=>[p.train,p.holdout]))*1.05;
      const px=p=>((p.step-x0)/(x1-x0)*550+60).toFixed(2),py=(p,key)=>(235-p[key]/y1*190).toFixed(2);
      const line=key=>pts.map(p=>px(p)+','+py(p,key)).join(' ');
      const dots=pts.length===1?'<circle cx="'+px(pts[0])+'" cy="'+py(pts[0],'train')+'" r="4.5" fill="#236bb5"/><circle cx="'+px(pts[0])+'" cy="'+py(pts[0],'holdout')+'" r="4.5" fill="#198d81"/>':'';
      return '<svg viewBox="0 0 660 290" role="img" aria-label="当前记录的真实训练和固定留出 NLL 曲线，横轴为已完成更新步数，纵轴为每个有效 Token 的平均负对数似然"><path d="M60 35V235H620" fill="none" stroke="#8ba2b6"/><text x="15" y="25">NLL</text><text x="16" y="49">'+fmt(y1)+'</text><text x="32" y="240">0</text><polyline points="'+line('train')+'" fill="none" stroke="#236bb5" stroke-width="3"/><polyline points="'+line('holdout')+'" fill="none" stroke="#198d81" stroke-width="3"/>'+dots+'<text x="60" y="260">'+x0+'</text><text x="565" y="260">'+x1+' 步</text><text x="180" y="284">蓝：训练 20 目标 · 绿：公开留出 10 目标</text></svg>';
    }
    function alignment(){const id=Number($('p02Doc').value),s=A.TRAIN[id];$('p02Alignment').innerHTML=table(['位置 t','输入 ID / Token','可见前缀','标签 ID / Token','因果掩码（从列 0 起）'],A.alignment(s).map(r=>[r.t,r.input+' / '+A.TOKENS[r.input],A.decode(r.prefix),r.target+' / '+A.TOKENS[r.target],r.mask.map(v=>v?1:0).join(' ')]));}
    function render(){const s=c.state(),l=c.ledger(),remaining=A.LIMIT.sessionUpdates-l.gradientAttempts;
      $('p02Status').textContent=dirty?'配置已修改，旧结果已隐藏；请重新冻结配置或导入有效 checkpoint。':message+' 当前步数 step = '+s.step+'，下一批文档为 T'+A.plan(s).indices.map(i=>i+1).join(' / T')+'。';
      $('p02Budget').textContent='本页会话累计梯度尝试 '+l.gradientAttempts+'/240（主训练 '+l.mainUpdates+'，独立探针 '+l.probeUpdates+'）；已生成新 Token '+l.newTokens+'/240。重置或恢复不返还额度。';
      $('p02Active').textContent='当前生效配置：'+JSON.stringify(s.config)+'；语料版本 p02-short-docs-v1，词表版本 p02-six-token-space-v1。';
      $('p02Results').hidden=dirty;
      for(const [id,n]of [['Step',1],['Ten',10],['Sixty',60]])$('p02'+id).disabled=dirty||s.step+n>120||n>remaining;
      for(const id of ['Evaluate','Save','Download','Export'])$('p02'+id).disabled=dirty;
      for(const id of ['Generate','GenerateOne'])$('p02'+id).disabled=dirty||l.newTokens>=240;
      $('p02Compare').disabled=dirty||s.step>=120||remaining<4;$('p02Diagnose').disabled=dirty||remaining<2;$('p02TaskCompare').disabled=dirty||remaining<12||l.newTokens+12>240;
      if(!dirty&&metrics){$('p02Metrics').innerHTML=table(['评测对象','有效目标 Token 数','平均 NLL（nat）','困惑度 PPL = exp(NLL)'],[['训练集（全部 6 篇）',metrics.train.count,fmt(metrics.train.loss),fmt(metrics.train.ppl)],['固定公开留出集（3 篇）',metrics.holdout.count,fmt(metrics.holdout.loss),fmt(metrics.holdout.ppl)],['Bigram 基线（仅用训练计数）',metrics.bigram.count,fmt(metrics.bigram.loss),fmt(metrics.bigram.ppl)]]);
        $('p02Curve').innerHTML=plot();$('p02History').innerHTML=table(['step','本批训练文档','有效目标数','学习率 η','梯度范数','本批更新前','本批更新后','全训练集','固定留出集'],c.history().map(r=>[r.step,r.indices.map(i=>'T'+(i+1)).join(' / '),r.targets,fmt(r.rate),fmt(r.norm),fmt(r.before),fmt(r.after),fmt(r.train),fmt(r.holdout)]));
        $('p02LossRows').innerHTML=table(['留出文档','位置','输入','标签','目标词概率 p','负对数似然 −ln p'],metrics.holdout.rows.map(r=>['V'+(r.sample+1),r.position,A.TOKENS[r.input],A.TOKENS[r.target],fmt(r.probability),fmt(r.nll)]));}
      if(generation){$('p02Generation').textContent='当前 step '+generation.step+'：'+A.decode(generation.ids)+'；停止原因 = '+generation.stop+'；新Token='+generation.trace.length+'；最终随机状态 = '+generation.rngState+'。';
        $('p02GenerationTrace').innerHTML=table(['步','当前前缀','6 项 logit（按 ID 序）','采样概率 q（按 ID 序）','随机数 u','选中词'],generation.trace.map((r,i)=>[i+1,A.decode(r.prefix),r.logits.map(fmt).join(' / '),r.policy.map(fmt).join(' / '),r.u===null?'greedy 不消耗':r.u.toFixed(10),A.TOKENS[r.id]]));}
      if(resume){
        const batch=indices=>indices.map(i=>'T'+(i+1)).join(' / ');
        const sameBatch=batch(resume.indices), start=resume.fromStep, rate=resume.rate;
        $('p02Resume').textContent='连续与完整恢复的完整状态相同='+resume.fullStateEqual+'。四路各在副本上更新一步，主训练状态不变。对照第一、三路可单独检查动量影响。';
        $('p02ResumeRows').innerHTML=table(['路径','更新前步数','下一批','本步学习率','动量','采样器','与连续训练最大权重差'],[
          ['连续训练',start,sameBatch,rate,'保留','沿用',0],
          ['完整恢复',start,sameBatch,rate,'恢复','恢复',resume.restoredMaxError],
          ['只清动量',start,sameBatch,rate,'清零','沿用',resume.resetMomentumMaxError],
          ['仅权重',0,batch(resume.weightsOnlyIndices),resume.weightsOnlyRate,'清零','重置',resume.weightsOnlyMaxError]
        ]);
      }
      if(diagnostic)$('p02Diagnostic').innerHTML=table(['独立诊断（不改主状态）','实际 NLL','含义说明'],[['正常下一词预测（本批）',fmt(diagnostic.correct),diagnostic.correctCount+' 个有效目标'],['重复 shift（更新前 → 更新后）',fmt(diagnostic.doubleShift)+' → '+fmt(diagnostic.doubleShiftAfter),diagnostic.doubleShiftCount+' 个目标；即使下降也在学错误标签'],['关闭因果遮罩（可见未来词）',fmt(diagnostic.futureVisible),'只做前向，不能比较下降速度'],['留出集原值 → 用留出集偷训 1 步',fmt(diagnostic.cleanHoldout)+' → '+fmt(diagnostic.pollutedHoldout),'数据污染后不再构成独立评测'],['正常 Bigram → 混入留出集计数',fmt(diagnostic.validBaseline)+' → '+fmt(diagnostic.pollutedBaseline),'数据泄漏诊断，不能作为主基线']]);
      if(task){$('p02Task').innerHTML=table(['独立微调方案','可训练参数','步数','任务留出 NLL（仅监督回答）','旧留出 NLL','两条 greedy 输出（含停止原因）','精确匹配 / 2'],[['当前底座',0,0,fmt(task.before.task),fmt(task.before.old),'未生成','—'],...task.results.map(r=>[r.scope==='full'?'全量微调（212 参数）':'LoRA（冻结底座 212，只训 A / B）',r.parameters,r.steps,fmt(r.task),fmt(r.old),r.generations.map(g=>A.decode(g.actual)+' ['+g.stop+']').join('；'),r.exactMatches+'/2'])]);
        const l=task.results.find(r=>r.scope==='lora'),a=l.adapterState;$('p02TaskLoRA').innerHTML=table(['LoRA 参数与检查项（列向量约定）','实际值'],[['W0、A、B 形状','6×4 冻结；1×4 可训练；6×1 可训练'],['rank / alpha / scale','1 / 1 / 1'],['初始 A',A.makeLoRA(a.baseModel,a.config.clip).A[0].map(fmt).join(' / ')],['最终 A',a.A[0].map(fmt).join(' / ')],['初始 B','0 / 0 / 0 / 0 / 0 / 0'],['最终 B',a.B.flat().map(fmt).join(' / ')],['底座权重检查',A.canonical(a.baseModel)===A.canonical(c.state().model)?'212项全部冻结，逐值一致':'请核对来源状态'],['初始评测一致检查',task.results.every(r=>r.initialEvaluation.task===task.before.task&&r.initialEvaluation.old===task.before.old)?'是；B = 0 使 LoRA 初始增量为 0':'请核对初始参数']])+table(['LoRA 步数','更新前任务训练 NLL','更新后任务训练 NLL','∥dA∥','∥dB∥','A/B联合梯度范数','裁剪系数'],l.history.map(r=>[r.step,fmt(r.before),fmt(r.after),r.dANorm.toExponential(6),r.dBNorm.toExponential(6),r.norm.toExponential(6),fmt(r.clipScale)]));}
    }
    function act(fn){$('p02Error').textContent='';try{fn();}catch(e){$('p02Error').textContent=e.message;if(!dirty&&metrics&&metrics.step!==c.state().step)refresh();}render();}
    function needsActive(){if(dirty)throw Error('配置未冻结。');}
    fields.forEach(k=>$('p02'+k).addEventListener('input',()=>{dirty=true;clearDerived();$('p02Error').textContent='';render();}));
    $('p02Batch').addEventListener('change',()=>{dirty=true;clearDerived();render();});
    $('p02Apply').addEventListener('click',()=>act(()=>{const cfg=read();c.reset(cfg);dirty=false;clearDerived();refresh(true);message='新配置已冻结并重新初始化。';}));
    $('p02Reset').addEventListener('click',()=>act(()=>{c.reset();write(A.DEFAULT);dirty=false;clearDerived();refresh(true);message='已恢复默认配置，会话累计预算继续保留。';}));
    for(const [id,n]of [['Step',1],['Ten',10],['Sixty',60]])$('p02'+id).addEventListener('click',()=>act(()=>{needsActive();clearDerived();c.advance(n);refresh();message='已完成 '+n+' 次同步更新。';}));
    $('p02Evaluate').addEventListener('click',()=>act(()=>{needsActive();refresh();message='已完成前向评估（未更新参数）。';}));
    $('p02Doc').addEventListener('change',alignment);
    $('p02Save').addEventListener('click',()=>act(()=>{needsActive();$('p02Checkpoint').value=c.save();$('p02CheckpointNote').textContent='已导出当前完整更新边界的 checkpoint，可选中复制或点击下方按钮下载。';}));
    $('p02Load').addEventListener('click',()=>act(()=>{c.load($('p02Checkpoint').value);write(c.state().config);dirty=false;clearDerived();refresh(true);message='完整恢复成功，曲线从当前导入步重新记录。';$('p02CheckpointNote').textContent='导入已通过结构、版本、数值安全域与采样一致性校验。';}));
    $('p02Checkpoint').addEventListener('input',()=>{$('p02CheckpointNote').textContent='文本已修改，尚未校验或导入；当前有效训练状态保持不变。';});
    $('p02Compare').addEventListener('click',()=>act(()=>{needsActive();resume=c.compare();}));
    function gen(max){needsActive();const cfg={temperature:A.decimal($('p02Temperature').value,'温度'),topK:A.decimal($('p02TopK').value,'Top-k'),seed:A.decimal($('p02GenerationSeed').value,'生成种子'),maxNew:max??A.decimal($('p02MaxNew').value,'生成预算')};generation=c.generate($('p02Prompt').value.split(',').map(Number),cfg);}
    function clearGeneration(){generation=null;$('p02Generation').textContent='';$('p02GenerationTrace').innerHTML='';}
    $('p02Generate').addEventListener('click',()=>act(()=>{clearGeneration();gen();}));$('p02GenerateOne').addEventListener('click',()=>act(()=>{clearGeneration();gen(1);}));
    for(const id of ['Prompt','Temperature','TopK','GenerationSeed','MaxNew'])for(const ev of ['input','change'])$('p02'+id).addEventListener(ev,()=>{generation=null;$('p02Generation').textContent='采样配置已编辑，旧轨迹失效。';$('p02GenerationTrace').innerHTML='';});
    $('p02Diagnose').addEventListener('click',()=>act(()=>{needsActive();diagnostic=c.diagnose();}));
    $('p02TaskCompare').addEventListener('click',()=>act(()=>{needsActive();task=c.task();}));
    $('p02Export').addEventListener('click',()=>act(()=>{needsActive();$('p02ReportText').value=JSON.stringify(c.report(),null,2);$('p02Report').textContent='当前实验报告已生成，请另存后再继续。每类观察只含最近一次，常规监控计数不含诊断、微调和报告重算。';}));
    $('p02Download').addEventListener('click',()=>act(()=>{needsActive();const text=c.save(),blob=new env.Blob([text],{type:'application/json'}),url=env.URL.createObjectURL(blob),a=d.createElement('a');const revoke=()=>env.URL.revokeObjectURL(url);try{a.href=url;a.download='p02-step-'+c.state().step+'.json';a.click();}finally{if(typeof env.setTimeout==='function')env.setTimeout(revoke,1000);else setTimeout(revoke,1000);}$('p02CheckpointNote').textContent='已请求浏览器本地下载；请以浏览器下载结果为准。';}));
    $('p02Reflection').addEventListener('click',()=>{const text=$('p02ReflectionText').value.trim();$('p02ReflectionFeedback').textContent=text?'已留下解释。请展开自检逐项核对；开放题不自动判定掌握。':'先写下你的解释，再对照自检。';});
    $('p02Corpus').innerHTML=table(['分区 / 编号','正文','完整 Token ID','有效目标数'],[...A.TRAIN.map((s,i)=>['训练 T'+(i+1),A.decode(s.slice(1,-1)),s.join(' / '),s.length-1]),...A.HOLDOUT.map((s,i)=>['留出 V'+(i+1),A.decode(s.slice(1,-1)),s.join(' / '),s.length-1])]);
    write(A.DEFAULT);refresh(true);alignment();render();
    return {state:c.state,ledger:c.ledger,report:c.report};
  }
  if(typeof module==='object'&&module.exports)module.exports={boot};else boot(root);
})(typeof globalThis!=='undefined'?globalThis:this);
