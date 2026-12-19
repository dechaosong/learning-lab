(function(root){
'use strict';
const programs=[
 {id:'unit-gift',label:'a × b + a',run:(a,b)=>a*b+a},
 {id:'add',label:'a + b',run:(a,b)=>a+b},
 {id:'no-gift',label:'a × b',run:(a,b)=>a*b},
 {id:'per-box',label:'a × b + b',run:(a,b)=>a*b+b},
 {id:'per-order',label:'a × b + 1',run:(a,b)=>a*b+1}
];
const tasks=[
 {id:'A',a:4,b:3,rule:'box'},
 {id:'B',a:7,b:2,rule:'box'},
 {id:'C',a:1,b:5,rule:'box'},
 {id:'D',a:4,b:3,rule:'order'}
];
function validateTask(t){if(!t||![t.a,t.b].every(x=>Number.isInteger(x)&&x>=0&&x<=100)||!['box','order'].includes(t.rule))throw Error('任务需含 0–100 整数 a/b 和合法赠送规则');}
function answer(t){validateTask(t);return t.a*t.b+(t.rule==='box'?t.b:1);}
function question(t){validateTask(t);return '每盒 '+t.a+' 颗，购买 '+t.b+' 盒；'+(t.rule==='box'?'每购买一盒赠送一颗。':'每单固定赠送一颗（包括零盒的形式边界）。')+'总共几颗？';}
function examples(mode){if(!['none','one','two','conflict'].includes(mode))throw Error('未知示例模式');return mode==='none'?[]:mode==='one'?[{a:2,b:2,y:6}]:mode==='two'?[{a:2,b:2,y:6},{a:3,b:2,y:8}]:[{a:2,b:2,y:6},{a:2,b:2,y:7}];}
function consistent(sample){return programs.filter(p=>sample.every(e=>p.run(e.a,e.b)===e.y));}
function verify(value,t,kind='exact'){validateTask(t);if(!Number.isFinite(value)||!Number.isInteger(value))return false;if(kind==='exact')return value===answer(t);if(kind==='parity')return ((value%2)+2)%2===answer(t)%2;throw Error('未知验证器');}
function serialize(messages,withRoles=true){if(!Array.isArray(messages)||messages.some(m=>!['system','user','assistant'].includes(m.role)||typeof m.content!=='string'))throw Error('非法教学消息');return withRoles?messages.map(m=>'⟦'+m.role+'⟧\n'+JSON.stringify(m.content)+'\n⟦/message⟧').join('\n')+'\n⟦assistant⟧':messages.map(m=>m.content).join('\n');}
function prompt(t,mode,exampleMode,parts){const messages=[{role:'system',content:'教学装盒算术：根据当前题面的赠送规则计算，只输出整数。'}];if(mode==='few')for(const e of examples(exampleMode)){messages.push({role:'user',content:question({...e,rule:'box'})},{role:'assistant',content:String(e.y)});}let text=question(t);if(mode==='split')text+=' 拆成购买量与赠送量：购买量用 '+(parts.product==='multiply'?'a×b':'a+b')+'，赠送量用 '+parts.gift+'，最后相加。';if(mode==='verified')text+=' 按公开候选顺序尝试，由外部验证器决定是否接受。';messages.push({role:'user',content:text});return messages;}
function solve(t,options={}){
 validateTask(t);const mode=options.mode||'zero',exampleMode=options.examples||'two',budget=options.budget===undefined?4:options.budget,verifier=options.verifier||'exact',parts={product:options.product||'multiply',gift:options.gift||'b'};
 if(!['zero','few','split','verified'].includes(mode)||!Number.isInteger(budget)||budget<1||budget>5||!['exact','parity'].includes(verifier)||!['multiply','add'].includes(parts.product)||!['a','b','1','0'].includes(parts.gift))throw Error('实验配置不合法');
 const messages=prompt(t,mode,exampleMode,parts),events=[{type:'input',title:'输入就绪',text:'消息 '+messages.length+' 条；本次只是构造输入，没有更新任何权重。'}];let pool=programs,result=null,candidates=0,checks=0,exampleChecks=0,accepted=false;
 if(mode==='few'){const ex=examples(exampleMode);pool=programs.filter(p=>ex.every(e=>{exampleChecks++;return p.run(e.a,e.b)===e.y;}));events.push({type:'filter',title:'按示例筛选公开候选',text:ex.length+' 个示例，经 '+exampleChecks+' 次候选—示例核对，留下 '+pool.length+' 个候选：'+(pool.map(p=>p.label).join('；')||'无。示例冲突或候选库不覆盖')+'。同分按固定顺序。'});}
 if(mode==='split'){
  const product=parts.product==='multiply'?t.a*t.b:t.a+t.b,gift=parts.gift==='a'?t.a:parts.gift==='b'?t.b:Number(parts.gift);
  events.push({type:'part',title:'子问题 1：购买量',text:t.a+(parts.product==='multiply'?' × ':' + ')+t.b+' = '+product},{type:'part',title:'子问题 2：赠送量',text:'按你选择的 '+parts.gift+'，赠送量 = '+gift});
  result=product+gift;candidates=1;events.push({type:'candidate',title:'合并候选答案',text:product+' + '+gift+' = '+result,value:result});
 }else{
  const limit=mode==='verified'?budget:Math.min(1,pool.length);
  for(let i=0;i<limit;i++){const p=pool[i],value=p.run(t.a,t.b);candidates++;events.push({type:'candidate',title:'尝试 '+candidates+'：'+p.label,text:'代入 a = '+t.a+'、b = '+t.b+'，算得候选值 '+value+'。',value,program:p.id});
   if(mode!=='verified'){result=value;break;}
   checks++;const pass=verify(value,t,verifier);events.push({type:'check',title:'验证 '+checks+'：'+(pass?'通过':'拒绝'),text:(verifier==='exact'?'按完整算术规则核验':'弱检查（仅比对奇偶性）')+'，候选 '+value+'（对照：奇偶'+(verify(value,t,'parity')?'一致':'不一致')+' / 完整规则'+(verify(value,t,'exact')?'正确':'错误')+'）'+(pass?' —— 已接受。':' —— 未通过，若仍有预算则继续尝试。'),value,passed:pass});
   if(pass){result=value;accepted=true;break;}
  }
 }
 const truth=answer(t),correct=result!==null&&result===truth;
 events.push({type:'final',title:result===null?'本次未作答':'提交候选并独立记分',text:(result===null?'候选不足、冲突或预算内均未通过。':'提交 '+result+'；'+(correct?'符合':'不符合')+'完整题面规则。')+'参考计算为 '+t.a+' × '+t.b+' + '+(t.rule==='box'?t.b:1)+' = '+truth+'。'});
 return {mode,messages,events,result,truth,correct,accepted,candidates,checks,exampleChecks,remaining:pool.map(p=>p.id),weightsUpdated:0};
}
function atLeastOne(p,k){
 if(!Number.isFinite(p)||p<0||p>1||!Number.isInteger(k)||k<0)throw Error('需 p∈[0,1] 与非负整数 k');
 if(k===0||p===0)return 0;
 return -Math.expm1(k*Math.log1p(-p));
}
const api={programs,tasks,answer,question,examples,consistent,verify,serialize,solve,atLeastOne};root.ContextInstructions=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),esc=root.Lesson.escape,names={zero:'零示例候选',few:'加示例筛选',split:'拆解计算',verified:'尝试 + 验证'};let cursor=0,pinned=null,comparison=false;
function config(){return {mode:$('contextMode').value,examples:$('contextExamples').value,budget:Number($('contextBudget').value),verifier:$('contextVerifier').value,product:$('contextProduct').value,gift:$('contextGift').value};}
function current(){return tasks[Number($('contextTask').value)];}
function grid(headers,rows){return '<table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';}
function render(){const c=config(),t=current(),run=solve(t,c);cursor=Math.min(cursor,run.events.length);$('contextQuestion').textContent=question(t);$('contextMessages').textContent=JSON.stringify(run.messages,null,2);$('contextSerialized').textContent=serialize(run.messages,!$('contextFlatten').checked);
 $('contextTemplateNote').textContent=$('contextFlatten').checked?'角色边界已隐藏，下方只剩下拼接后的纯文本。工作台仍依据上方配置执行算术演示，不受此显示开关影响。':'这里的 ⟦role⟧ 是便于阅读的教学记法，正文以 JSON 字符串标出换行与引号边界，各家真实模型的控制符需以各自模板为准。';
 $('contextEvents').innerHTML=run.events.slice(0,cursor).map(e=>'<li class="context-event '+e.type+'"><h4>'+esc(e.title)+'</h4><p>'+esc(e.text)+(e.type==='candidate'&&$('contextVerbose').checked?' '+esc('我们已经仔细审题并反复核对，下面的数值看起来十分合理，可以放心地直接采用。——注意：这段加长的修辞并未改变任何计算。'):'')+'</p></li>').join('');
 const visible=run.events.slice(0,cursor),count=visible.filter(e=>e.type==='candidate').length,checks=visible.filter(e=>e.type==='check').length;
 $('contextProgress').textContent='已展开 '+cursor+' / '+run.events.length+' 步；生成候选 '+count+' 次；外部验证 '+checks+' 次；示例核对 '+(visible.some(e=>e.type==='filter')?run.exampleChecks:0)+' 次；权重更新 0 次。';
 $('contextNext').disabled=cursor===run.events.length;$('contextPin').disabled=cursor<run.events.length;
 $('contextVerdict').textContent=cursor===run.events.length?'最终答案：'+(run.result===null?'未作答':run.result)+'；完整规则核对：'+(run.correct?'正确':'未通过')+'（生成候选 '+run.candidates+' 次，验证 '+run.checks+' 次，示例核对 '+run.exampleChecks+' 次）。':'点击“下一步”逐步推进到答案提交与核验。';
 $('contextSnapshot').textContent=pinned?'已保存对照：题目 '+pinned.task+'，'+pinned.mode+'，结果 '+pinned.answer+'，候选 '+pinned.candidates+' 次，验证 '+pinned.checks+' 次。':'尚未保存对照。完成一轮后可点击“保存本轮对照”，再切换示例或验证器对比。';
 $('contextExampleNote').textContent='当前示例组：'+(examples(c.examples).map(e=>'('+e.a+', '+e.b+') → '+e.y).join('；')||'无')+'（仅“加示例筛选”模式会把它们加入输入并筛选候选）。';
 $('contextComparison').hidden=!comparison;
 if(comparison){const rows=Object.keys(names).map(mode=>{const runs=tasks.map(t=>solve(t,{...c,mode}));return [names[mode],...runs.map(r=>r.result===null?'未作答':r.result+(r.correct?' ✓':' ✕')),runs.filter(r=>r.correct).length+'/4',runs.filter(r=>r.result!==null).length+'/4',runs.reduce((s,r)=>s+r.candidates,0),runs.reduce((s,r)=>s+r.checks,0),runs.reduce((s,r)=>s+r.exampleChecks,0)];});$('contextComparison').innerHTML=grid(['模式','A / 15','B / 16','C / 10','D / 13','正确题数','作答题数','候选次数','验证次数','示例核对'],rows);}
}
function change(){cursor=0;comparison=false;render();}
['contextMode','contextExamples','contextBudget','contextVerifier','contextProduct','contextGift','contextTask'].forEach(id=>$(id).addEventListener('change',change));
['contextFlatten','contextVerbose'].forEach(id=>$(id).addEventListener('change',render));
$('contextNext').addEventListener('click',()=>{cursor++;render();});$('contextAll').addEventListener('click',()=>{cursor=solve(current(),config()).events.length;render();});
$('contextCompare').addEventListener('click',()=>{comparison=true;render();});$('contextPin').addEventListener('click',()=>{const run=solve(current(),config());pinned={task:current().id,mode:names[run.mode],answer:run.result===null?'未作答':run.result,candidates:run.candidates,checks:run.checks};render();});
$('contextReset').addEventListener('click',()=>{$('contextMode').value='zero';$('contextExamples').value='two';$('contextBudget').value='4';$('contextVerifier').value='exact';$('contextProduct').value='multiply';$('contextGift').value='b';$('contextTask').value='0';$('contextFlatten').checked=false;$('contextVerbose').checked=false;pinned=null;change();});render();
})(typeof globalThis!=='undefined'?globalThis:window);
