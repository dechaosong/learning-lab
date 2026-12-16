(function(){
'use strict';
const C=window.ReactPaperCore,by=id=>document.getElementById(id);let session;
function render(){
 by('reactStatus').textContent=`状态 ${session.status} · 下一阶段 ${session.phase} · 工具调用 ${session.env.calls}/${session.budget} · 提议 ${session.decisions}`;
 by('reactContext').textContent=JSON.stringify(session.view(),null,2);
 by('reactTrace').textContent=session.events.map(e=>e.event==='proposal'?`${e.seq} 提议 ${JSON.stringify(e.action)}；可见 ${e.visibleCalls.join(',')||'无工具观察'}`:e.event==='observe'?`${e.seq} 观察 ${JSON.stringify(e.receipt)}`:e.event==='execute'?`${e.seq} 执行 ${e.callId} ${JSON.stringify(e.action)}`:`${e.seq} ${e.event} ${JSON.stringify(e.verdict||e.reason)}`).join('\n')||'尚未调用工具；环境事实没有自动放进控制器上下文。';
 by('reactVerdict').textContent=session.verdict?JSON.stringify(session.verdict,null,2):'独立检查器尚未判卷；不使用控制器自报成功。';
 by('reactStep').disabled=session.status!=='pending';by('reactRun').disabled=session.status!=='pending';by('reactManual').disabled=session.status!=='pending'||session.phase!=='proposal';
}
function reset(){session=new C.Session({mode:by('reactMode').value,variant:by('reactVariant').value,fault:by('reactFault').value,budget:Number(by('reactBudget').value)});render();by('reactCompareResult').textContent='配置已更新；此前对照结果失效。';}
['reactMode','reactVariant','reactFault','reactBudget'].forEach(id=>by(id).addEventListener('change',reset));
by('reactStep').addEventListener('click',()=>{session.step();render();});by('reactRun').addEventListener('click',()=>{session.run();render();});
by('reactManual').addEventListener('click',()=>{try{const action=JSON.parse(by('reactAction').value);C.validate(action);session.step(action);render();}catch(e){by('reactStatus').textContent='动作被拒绝：'+e.message+'；没有执行工具。';}});
by('reactReset').addEventListener('click',()=>{by('reactMode').value='observe';by('reactVariant').value='original';by('reactFault').value='none';by('reactBudget').value='6';by('reactAction').value='{"tool":"search","argument":"青港馆"}';reset();});
by('reactCompare').addEventListener('click',()=>{const options={variant:by('reactVariant').value,fault:by('reactFault').value,budget:Number(by('reactBudget').value)};const results=['answer-only','fixed','observe'].map(mode=>{const s=new C.Session({...options,mode}).run();return {mode,status:s.status,calls:s.env.calls,answer:s.verdict?.answer||null,oracle:s.verdict};});by('reactCompareResult').textContent=JSON.stringify(results,null,2);});
by('reactExport').addEventListener('click',()=>{const payload={schema:'react-original-trace-v1',controller:'public-rule-'+session.mode,environment:session.env.version,status:session.status,toolCalls:session.env.calls,observations:session.observations,events:session.events,verdict:session.verdict,scope:'Original synthetic browser execution; no LLM or paper benchmark reproduction'};const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='react-original-trace.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
reset();
})();
