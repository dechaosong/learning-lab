(function(){
  'use strict';
  // The saved run is read from the same offline evidence as the detailed H.06 table.
  function trace(saved, variant) {
    const [first,second]=saved.retrieved_records;
    const retrieved=variant==='missing'?[first]:[first,second];
    const prompt=saved.messages[saved.messages.length-1].content;
    const input=['missing','cut'].includes(variant)?prompt.replace(second+'\n',''):prompt;
    const text=variant==='ok'?'RED BLUE':variant==='format'?first+' '+second:saved.text;
    const colors=['RED','BLUE'];
    const slots=text.split(' ');
    const format=slots.length===2 && slots.every(w=>colors.includes(w));
    const facts=[first,second].map((sentence,i)=>[
      retrieved.includes(sentence),input.includes(sentence),
      text.includes(sentence)||(format && slots[i]===colors[i]), format
    ]);
    const failure=[0,1,2,3].find(i=>facts.some(line=>!line[i]))??4;
    return {facts,failure,score:Number(text==='RED BLUE'),format,
      records:[retrieved.join('\n'),saved.messages[0].content+'\n'+input,text,
        '按顺序，两个大写颜色词之间仅一个空格。内容齐全和格式合规缺一不可。']};
  }
  if (typeof module!=='undefined') module.exports={trace};
  if (typeof document==='undefined') return;
  const $=id=>document.getElementById('ej'+id);
  const pairs=window.EvaluationEvidence.report.matrix.filter(q=>q.task==='pair').map(q=>q.retrieved);
  const names=['取回片段','最终输入','模型回答','格式核对'];
  const visible=new Set();
  const entry=()=>trace(pairs[0],$('Case').value);
  $('Count').textContent=`取自 H.06 检索条件。${pairs.length} 条双证据记录按完整提示去重后有 ${new Set(pairs.map(s=>JSON.stringify(s.messages))).size} 种，按输出去重后有 ${new Set(pairs.map(s=>s.text)).size} 种。这里折叠为一条。重复输入可以检查一致性，不能增加题目覆盖面。`;
  function draw(){
    const result=entry();
    $('Score').textContent=($('Case').value==='saved'?'原始记录':'教学模拟')+' · 严格得分 '+result.score+' / 1';
    const path=$('Path');
    path.replaceChildren();
    names.forEach((name,i)=>{
      const shown=visible.has(i);
      const step=document.createElement('div');
      step.className='ej-stop';
      const button=document.createElement('button');
      button.type='button';
      button.textContent=(i+1)+' · '+name;
      button.setAttribute('aria-expanded',String(shown));
      button.addEventListener('click',()=>{
        if (shown) visible.delete(i); else visible.add(i);
        draw();
        path.querySelectorAll('button')[i].focus({preventScroll:true});
      });
      step.append(button);
      result.facts.forEach((line,j)=>{
        const point=document.createElement('span');
        const label=i===3?'格式':j?'SECOND':'TARGET';
        point.className='ej-point '+(shown?(line[i]?'present':'absent'):'');
        point.textContent=label+' '+(shown?(line[i]?'✓':'×'):'?');
        if(i<3||j===0)step.append(point);
      });
      path.append(step);
    });
    names.forEach((name,i)=>{
      if (!visible.has(i)) return;
      const line=document.createElement('p');
      line.className='ej-record';
      const title=document.createElement('strong');
      title.textContent=(i+1)+' · '+name;
      line.append(title,'\n'+result.records[i]);
      path.append(line);
    });
  }
  function change(){
    visible.clear();
    $('Diagnosis').value='';
    $('Result').textContent='';
    draw();
  }
  $('Case').onchange=change;
  $('Reveal').onclick=()=>{ names.forEach((_,i)=>visible.add(i));draw(); };
  $('Diagnosis').onchange=()=>{
    const choice=$('Diagnosis').value;
    const {failure}=entry();
    const notes=['第二条在取回时已经缺失。先确认索引中有这条记录。','取回有两条，最终输入却少了第二条。先复核拼接后的实际内容。','两条原句都在输入中，回答只说出 TARGET，且格式不符。仅改格式还补不出 SECOND。','回答说出了两项事实，但多了英文句子。严格格式要求恰好两个颜色词。','按序输出 RED BLUE，符合严格要求。'];
    if(!choice){ $('Result').textContent='';return; }
    const need=names.findIndex((_,i)=>i<=failure && !visible.has(i));
    $('Result').textContent=need>=0?'还缺第 '+(need+1)+' 站的记录。先展开核对，再判断。':
      Number(choice)===failure?'判断相符。'+notes[failure]:'请从上游找第一个出现 × 的环节，再核对它的原文。';
  };
  $('Path').addEventListener('click',()=>{ $('Diagnosis').value=''; $('Result').textContent=''; });
  $('Reveal').addEventListener('click',()=>{ $('Diagnosis').value=''; $('Result').textContent=''; });
  function proof(){
    const current=$('Version').value==='2';
    $('Proof').innerHTML=`<p>块内原文　<code>shipping fee is ${current?8:5} yuan for domestic orders under 99 yuan.</code></p>
      <div class="tj-flow"><span>金额 ✓</span><b>引用 ${current?'✓':'×'}</b><strong>${current?'可以交付':'拦截交付'}</strong></div>
      <p>${current?'引用块和当前规则相符。':'虽然金额正确，旧版金额为 5 元，且块版本与所附引文不匹配。'}</p>`;
  }
  $('Version').onchange=proof;
  $('Reset').onclick=()=>{ $('Case').value='saved';$('Version').value='2';change();proof(); };
  change();proof();
})();
