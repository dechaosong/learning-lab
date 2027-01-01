// Replay the same task and probe splits as E.16, with an independent exact-match grader.
(function(root) {
  'use strict';
  // From the E.16 supervision audit. The questions stay fixed when a user imports a run.
  const questions = {
    "test-00": "Catalog: K70: red; Z70: blue.\nWhat color is K70? Reply with only the lowercase color word.",
    "test-01": "Catalog: Z71: green; K71: blue.\nWhat color is K71? Reply with only the lowercase color word.",
    "test-02": "Catalog: K72: green; Z72: yellow.\nWhat color is K72? Reply with only the lowercase color word.",
    "test-03": "Catalog: Z73: red; K73: yellow.\nWhat color is K73? Reply with only the lowercase color word.",
    "test-04": "Catalog: K74: red; Z74: blue.\nWhat color is K74? Reply with only the lowercase color word.",
    "test-05": "Catalog: Z75: green; K75: blue.\nWhat color is K75? Reply with only the lowercase color word.",
    "test-06": "Catalog: K76: green; Z76: yellow.\nWhat color is K76? Reply with only the lowercase color word.",
    "test-07": "Catalog: Z77: red; K77: yellow.\nWhat color is K77? Reply with only the lowercase color word.",
    "retention-00": "What is 2 + 2? Reply with only the number.",
    "retention-01": "What is the opposite of hot? Reply with only one word.",
    "retention-02": "Complete: Monday, Tuesday, ___. Reply with only the missing word.",
    "retention-03": "What is the capital of France? Reply with only the city name.",
    "retention-04": "How many sides does a triangle have? Reply with only the number.",
    "retention-05": "Write the plural of cat. Reply with only the plural word."
  };
  const labels = {frozen:'原始底座',full:'全参数微调',lora:'LoRA 微调'};
  const modes = Object.keys(labels);
  const splits = {test:8, retention:6};
  const check = (ok,message)=>{if(!ok) throw Error(message);};

  function review(data,reference) {
    const protocol=reference.protocol;
    const imported=data!==reference;
    if(imported) {
      const stages=['audit','baseline',...reference.trials.map(t=>t.directory),'full-evaluation','lora-evaluation'];
      check(data?.complete===true && Array.isArray(data.processes) && data.processes.length===stages.length &&
        stages.every(name=>data.processes.some(p=>p?.name===name && p.exit_code===0)),
        '需要完整运行产生的 report.json，请保留所有训练和评测记录。');
      check(data.protocol?.model===protocol.model && data.protocol.revision===protocol.revision &&
        data.protocol.schema===protocol.schema && data.protocol.steps_per_trial===protocol.steps_per_trial &&
        data.protocol.seed===protocol.seed && data.protocol.batch_size===protocol.batch_size &&
        data.protocol.gradient_accumulation===protocol.gradient_accumulation &&
        data.protocol.generation?.do_sample===false &&
        data.protocol.generation.max_new_tokens===protocol.generation.max_new_tokens,
        '底座、训练预算或解码设置和本课不一致。');
    }
    check(Array.isArray(data.trials) && data.trials.length===4,'需要两种微调方式各两次训练。');
    return modes.map(mode=>{
      let trainable=0,selection=[];
      if (mode!=='frozen') {
        selection=reference.trials.filter(t=>t.mode===mode).map(spec=>{
          const trial=data.trials.find(t=>t.directory===spec.directory);
          check(trial?.mode===mode && trial.lr===spec.lr && trial.steps===spec.steps &&
            trial.seed===spec.seed && trial.trainable_parameters===spec.trainable_parameters,
            '微调参数、学习率或训练预算不匹配。');
          const nll=imported?trial.validation?.nll_per_target_token:trial.validation_nll;
          check(Number.isFinite(nll) && nll>=0,'缺少有效的验证损失。');
          trainable=trial.trainable_parameters;
          return {lr:trial.lr,directory:trial.directory,nll};
        }).sort((a,b)=>a.nll-b.nll || a.lr-b.lr);
        const best=data.selected?.[mode];
        check(best?.directory===selection[0].directory && best.lr===selection[0].lr &&
          best.criterion===selection[0].nll &&
          data.evaluations?.[mode]?.evaluation?.validation?.nll_per_target_token===best.criterion,
          '选中的训练记录或复评结果与最低验证损失不一致。');
      }
      const grades={};
      for(const [split,total] of Object.entries(splits)) {
        const original=reference.evaluations.frozen.evaluation[split].generation;
        const records=data.evaluations?.[mode]?.evaluation?.[split]?.generation;
        check(Array.isArray(records) && records.length===total,'题目数量不符，请勿过滤失败记录。');
        const rows=original.map(({id,answer})=>{
          const row=records.find(item=>item.id===id);
          check(row?.answer===answer && typeof row.response==='string' && row.response.length<2048,
            '题号、标准答案或模型回复有误。');
          return {id,answer,response:row.response,ok:row.response.trim()===answer};
        });
        grades[split]={rows,correct:rows.filter(r=>r.ok).length};
      }
      return {mode,label:labels[mode],trainable,selection,...grades};
    });
  }
  function eligible(row,budget,required) {
    return row.trainable<=budget && row.test.correct===8 && row.retention.correct>=required;
  }
  if(typeof module!=='undefined' && module.exports) {
    module.exports={review,eligible,questions};
    return;
  }
  const $=id=>document.getElementById(id);
  const reference=root.PretrainedAdaptationEvidence;
  let rows=review(reference,reference);
  const make=(tag,text)=>{
    const el=document.createElement(tag);el.textContent=text;return el;
  };
  const split=$('reviewSplit'), task=$('reviewTask');
  function draw() {
    const budget=Number($('reviewBudget').value), required=Number($('reviewMinimum').value);
    const allowed=rows.filter(r=>eligible(r,budget,required));
    $('reviewDecision').textContent=allowed.length?'满足这组条件的方案有 '+allowed.map(r=>r.label).join('、')+
      '。还应换一组未参与决策的问题复验。':'三个方案都不满足条件。保留这个结果，先找出未通过的题目。';
    const index=task.selectedIndex;
    $('reviewQuestion').textContent=questions[task.value];
    $('reviewTarget').textContent='标准答案　'+rows[0][split.value].rows[index].answer;
    $('reviewCards').replaceChildren(...rows.map(r=>{
      const sample=r[split.value].rows[index];
      const card=make('div','');
      card.append(make('strong',r.label),make('small',r.trainable.toLocaleString('en-US')+' 个可训练参数'),
        make('p','颜色题 '+r.test.correct+'/8 · 保留题 '+r.retention.correct+'/6'),
        make('code',JSON.stringify(sample.response)),make('b',sample.ok?'本题通过':'本题未通过'));
      return card;
    }));
    $('reviewSelection').replaceChildren(...rows.slice(1).map(row=>make('li',row.label+' · '+
      row.selection.map(t=>t.lr+' → '+t.nll.toFixed(6)).join('，')+'。选择 '+row.selection[0].lr+'。')));
  }
  function chooseTask() {
    task.replaceChildren(...rows[0][split.value].rows.map(r=>new Option(r.id,r.id)));
    draw();
  }
  split.onchange=chooseTask;
  for (const el of [task,$('reviewBudget'),$('reviewMinimum')]) el.onchange=draw;
  const file=$('reviewFile');
  let version=0;
  file.onchange=async()=>{
    const current=++version;
    const item=file.files[0];
    if (!item) return;
    try {
      check(item.size<=2*1024*1024,'只接受 2 MB 以内的报告。');
      const parsed=JSON.parse(await item.text());
      if (version!==current) return;
      rows=review(parsed,reference);
      $('reviewSource').textContent='当前在重算本机导入的记录。校验只核对字段与选择结果，无法证明文件来源。';
      draw();
    } catch(error) {
      if(version===current) $('reviewSource').textContent='未替换当前记录。'+
        (error instanceof SyntaxError?'文件不是有效 JSON。':error instanceof TypeError?'请检查报告字段。':error.message);
    }
    if(version===current) file.value='';
  };
  $('reviewReset').onclick=()=>{
    version++;rows=review(reference,reference);file.value='';
    $('reviewSource').textContent='正在回放课程内置的 CPU 实测记录。';
    for(const select of [split,$('reviewBudget'),$('reviewMinimum')]) select.selectedIndex=0;
    chooseTask();
  };
  chooseTask();
})(globalThis);
