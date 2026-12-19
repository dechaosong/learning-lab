(function(root){'use strict';
const VALUES=['RED','BLUE','GREEN','YELLOW','UNKNOWN'];
function audit(expected,answer){const keys=Object.keys(expected),emitted=keys.filter(k=>Object.hasOwn(answer,k)),correct=emitted.filter(k=>answer[k]===expected[k]).length;return {requested:keys.length,emitted_requested:emitted.length,correct_fields:correct,field_accuracy:emitted.length?correct/emitted.length:null,completeness:emitted.length/keys.length,format_valid:Object.keys(answer).every(k=>keys.includes(k)&&VALUES.includes(answer[k])),all_facts_correct:Object.keys(answer).length===keys.length&&correct===keys.length};}
function selective(rows,threshold){const accepted=rows.filter(r=>r.confidence>=threshold),wrong=accepted.filter(r=>!r.audit.all_facts_correct).length;return {total:rows.length,accepted:accepted.length,accepted_errors:wrong,coverage:accepted.length/rows.length,risk:accepted.length?wrong/accepted.length:null};}
function scenario(row,mode){const answer={...row.answer};if(mode==='omit')delete answer[row.requested_keys.at(-1)];else if(mode!=='recorded')throw Error('unknown display scenario');return {answer,audit:audit(row.expected,answer)};}
const api={audit,selective,scenario};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.EvaluationSelectiveV2=api;
if(typeof document==='undefined'||!document.getElementById('ev2Lab'))return;
const data=root.EvaluationSelectiveV2Evidence,$=id=>document.getElementById(id),locked=data.threshold_decision.threshold;
const escape=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const percent=x=>x===null?'未定义':(x*100).toFixed(1)+'%';
const rows=()=>data[$('ev2Split').value];
function options(){ $('ev2Case').innerHTML=rows().map((r,i)=>'<option value="'+i+'">'+escape(r.id)+'</option>').join('');$('ev2Case').value='0';}
function render(){const split=$('ev2Split').value;if(split==='test')$('ev2Threshold').value=String(locked);$('ev2Threshold').disabled=split==='test';const threshold=Number($('ev2Threshold').value),r=rows()[Number($('ev2Case').value)],s=selective(rows(),threshold),v=scenario(r,$('ev2Scenario').value),a=v.audit;
$('ev2Summary').innerHTML='<p><strong>'+escape(split)+' · '+s.accepted+'/'+s.total+' 作答，覆盖 '+percent(s.coverage)+'，作答错误 '+s.accepted_errors+'，风险 '+percent(s.risk)+'</strong></p><p>阈值 '+threshold+'；运行前锁定选择为 '+locked+'。'+(split==='test'?'测试按已锁定阈值显示，不能在此选阈值。':'验证集滑动只作已见数据探索，不重写原报告。')+'</p><p>当前任务整题分数 min = '+r.confidence.toFixed(4)+'，'+(r.confidence>=threshold?'接受作答':'阈值拒答')+'；所需字段 '+r.fields.length+' 个，对应 '+r.fields.length+' 次真实前向、'+r.fields.reduce((n,f)=>n+f.prompt_tokens,0)+' 个 prompt Token 读取。</p><p>三种指标：已输出字段事实正确率 '+percent(a.field_accuracy)+'；字段完整性 '+percent(a.completeness)+'；合法标签 '+(a.format_valid?'是':'否')+'；整题事实齐全正确 '+(a.all_facts_correct?'是':'否')+'。</p><p>'+($('ev2Scenario').value==='recorded'?'当前展示真实评分经宿主组装的结果。':'当前只改展示对象来练习分母；没有重跑模型，原记录保持不变。')+'</p>';
$('ev2Facts').innerHTML='<table class="matrix-table"><thead><tr><th>所需对象</th><th>独立答案</th><th>当前输出</th><th>真实五候选分数</th></tr></thead><tbody>'+r.fields.map(f=>'<tr><td>'+escape(f.key)+'</td><td>'+escape(r.expected[f.key])+'</td><td>'+escape(v.answer[f.key]===undefined?'未输出':v.answer[f.key])+'</td><td>'+f.candidate_probabilities.map((p,i)=>VALUES[i]+': '+p.toFixed(3)).join(' / ')+'</td></tr>').join('')+'</tbody></table>';
$('ev2Raw').textContent=JSON.stringify(r,null,2);$('ev2Record').textContent=r.records.join('\n');
}
$('ev2Threshold').innerHTML=data.locked.protocol.thresholds.map(t=>'<option value="'+t+'">'+t+'</option>').join('');$('ev2Threshold').value=String(locked);options();
$('ev2Split').addEventListener('change',()=>{options();$('ev2Scenario').value='recorded';$('ev2Threshold').value=String(locked);render();});
for(const id of ['ev2Case','ev2Threshold','ev2Scenario'])$(id).addEventListener('change',render);
$('ev2Reset').addEventListener('click',()=>{$('ev2Split').value='validation';$('ev2Threshold').value=String(locked);$('ev2Scenario').value='recorded';options();render();});render();
})(typeof globalThis==='undefined'?this:globalThis);
