(function(root){
  'use strict';
  const VALUES=['RED','BLUE','GREEN','YELLOW','UNKNOWN'];
  const NAMES={constant_unknown:'恒答 UNKNOWN',record_rule:'固定语法规则',original:'本轮原始字母编码',permuted:'预定置换',direct:'直接颜色文本'};
  const METHODS=Object.keys(NAMES);
  function probabilities(scores){
    const e=scores.map(x=>Math.exp(x-Math.max(...scores))),z=e.reduce((a,b)=>a+b,0);
    return e.map(x=>x/z);
  }
  function audit(expected,answer){
    const keys=Object.keys(expected),emitted=keys.filter(k=>Object.hasOwn(answer,k)),correct=emitted.filter(k=>answer[k]===expected[k]).length;
    return {requested:keys.length,emitted:emitted.length,correct_fields:correct,
      field_accuracy:keys.length?correct/keys.length:null,emitted_precision:emitted.length?correct/emitted.length:null,
      completeness:keys.length?emitted.length/keys.length:null,
      format_valid:Object.keys(answer).every(k=>keys.includes(k)&&VALUES.includes(answer[k])),
      all_facts_correct:Object.keys(answer).length===keys.length&&keys.every(k=>answer[k]===expected[k])};
  }
  function totals(rows){
    return {cases:rows.length,correct_cases:rows.filter(r=>r.audit.all_facts_correct).length,
      requested_fields:rows.reduce((n,r)=>n+r.audit.requested,0),correct_fields:rows.reduce((n,r)=>n+r.audit.correct_fields,0),
      emitted_fields:rows.reduce((n,r)=>n+r.audit.emitted,0)};
  }
  const api={probabilities,audit,totals};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.EvaluationEncoding=api;
  if(!root.document||!root.document.getElementById('enc3Lab'))return;
  const data=root.EvaluationEncodingEvidence;
  if(!data)return;
  const el=id=>root.document.getElementById(id),esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pct=x=>(100*x).toFixed(1)+'%',num=x=>Number(x).toFixed(5);
  const table=(head,rows)=>'<table><thead><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  const split=el('enc3Split'),choice=el('enc3Case'),field=el('enc3Field'),method=el('enc3Method');
  function cases(){
    const rows=data.results[split.value].original;
    choice.innerHTML=rows.map((r,i)=>'<option value="'+i+'">'+esc(r.id)+' · '+r.record_count+'条</option>').join('');
    choice.value='0';fields();
  }
  function fields(){
    const row=data.results[split.value].original[Number(choice.value)];
    field.innerHTML=row.requested_keys.map(k=>'<option value="'+esc(k)+'">'+esc(k)+'</option>').join('');
    field.value=row.requested_keys[0];render();
  }
  function render(){
    const current=data.results[split.value],index=Number(choice.value),row=current.original[index],key=field.value;
    const selected=current[method.value][index].fields.find(f=>f.key===key),sums=data.summary[split.value];
    el('enc3Summary').innerHTML='<p><strong>'+esc(split.value)+'：12题、16个所需字段，全部作答；没有阈值或赢家选择。</strong>浏览器只读存档，切换方案只改变查看的原始评分。</p>'+table(
      ['方案','整题正确','字段正确 / 所需','完整性','整题事实错误率（100%覆盖）','批前向 / 候选序列','非padding输入Token'],
      METHODS.map(m=>{const s=sums[m];return [NAMES[m],s.correct_cases+'/'+s.cases,s.correct_fields+'/'+s.requested_fields,s.emitted_fields+'/'+s.requested_fields,pct(s.case_risk),s.model_forward_batches+' / '+s.candidate_sequences,s.prompt_tokens_repeated_across_candidates+s.candidate_tokens_including_eos];}));
    el('enc3Comparison').innerHTML=table(['同一题 / 当前对象','当前字段预测','整题正确','字段正确 / 所需','当前字段条件分数'],METHODS.map(m=>{
      const r=current[m][index],f=r.fields&&r.fields.find(x=>x.key===key);
      return [NAMES[m],esc(r.answer[key]),r.audit.all_facts_correct?'是':'否',r.audit.correct_fields+'/'+r.audit.requested,f?num(f.confidence):'无模型分数'];
    }))+'<p>参考事实：<strong>'+esc(key)+' = '+esc(row.expected[key])+'</strong>。所有方案的字段齐全和合法值由宿主保证。</p>';
    const pair=data.paired[split.value];
    el('enc3Paired').innerHTML=table(['预定配对（左 vs 右）','双方正确字段','仅左正确','仅右正确','双方错误','预测不同字段'],Object.entries(pair).map(([name,p])=>{
      const [left,right]=name.split('_vs_'),v=p.fields;
      return [NAMES[left]+' vs '+NAMES[right],v.both_correct,v.left_only,v.right_only,v.both_wrong,v.disagreements];
    }))+'<p>每行前四格合计16字段；双方都错也可能给出不同答案。一次置换只描述这组映射敏感性，不隔离所有标签或位置原因。</p>';
    el('enc3Candidates').innerHTML=table(['语义值','实际候选文本','完整Token数（含EOS）','序列logprob总和','五候选条件分数'],selected.candidates.map((c,i)=>[esc(c.value),esc(c.output),c.token_ids.length,num(c.sequence_logprob),num(selected.conditional_probabilities[i])]))+
      '<p>当前字段：1次批前向、5候选；prompt '+selected.prompt_tokens+' Token，重复prompt '+selected.prompt_tokens*5+'，实际非padding输入 '+selected.nonpadding_input_tokens+'，padding槽 '+(selected.padded_input_slots-selected.nonpadding_input_tokens)+'（总槽 '+selected.padded_input_slots+'）。</p>';
    el('enc3Tokens').innerHTML=table(['候选','Token / ID','目标位置','使用logit位置','raw target logit','logsumexp','logprob','EOS'],selected.candidates.flatMap(c=>c.tokens.map(t=>[
      esc(c.output),esc(t.token_piece)+' / '+t.token_id,t.target_position,t.logit_position,num(t.raw_target_logit),num(t.logsumexp),num(t.logprob),t.is_eos?'是':'否'])));
    el('enc3Record').textContent=row.records.join('\n')+'\n\n所需字段：'+row.requested_keys.join(', ')+'\n参考答案：'+JSON.stringify(row.expected);
    el('enc3Prompt').textContent=JSON.stringify({scheme:method.value,messages:selected.messages,prompt_tokens:selected.prompt_tokens,prompt_ids:selected.prompt_ids},null,2);
  }
  split.value='validation';method.value='original';
  split.addEventListener('change',cases);choice.addEventListener('change',fields);
  field.addEventListener('change',render);method.addEventListener('change',render);
  el('enc3Reset').addEventListener('click',()=>{split.value='validation';method.value='original';cases();});
  cases();
})(typeof globalThis!=='undefined'?globalThis:this);
