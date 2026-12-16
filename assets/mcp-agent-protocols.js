(function(){'use strict';const C=window.ProtocolLessonCore,by=id=>document.getElementById(id);let mcp,a2a;
function renderMcp(){by('protocolStatus').textContent=`${mcp.status} · 服务阶段 ${mcp.serverPhase} · 工具执行 ${mcp.calls} · ${mcp.reason||'尚未结束'}`;by('protocolWire').textContent=mcp.messages.map(x=>x.direction+' '+JSON.stringify(x.message)).join('\n')||'等待第一条消息；网页中模拟stdio消息，不会启动本地进程。';
 const {reply,matched,error,data}=mcp.evidence();
 by('protocolReply').textContent=reply?JSON.stringify(reply,null,2):'尚无调用响应';
 by('protocolError').textContent=error||'无';
 by('protocolResult').textContent=data?JSON.stringify(data,null,2):'暂无可用目录证据';
 by('protocolSummary').textContent=`${mcp.messages.length} 条消息 · 调用响应 ${reply?'已收到':'无'} · ID ${reply?(matched?'匹配':'不匹配'):'待核对'} · 查询执行 ${mcp.calls} 次 · 可用证据 ${data?'有':'无'}`;
 by('protocolStep').disabled=mcp.status!=='pending';by('protocolRun').disabled=mcp.status!=='pending';}
function resetMcp(){mcp=new C.McpDemo(by('protocolCase').value);renderMcp();}
by('protocolCase').addEventListener('change',resetMcp);by('protocolStep').addEventListener('click',()=>{mcp.step();renderMcp();});by('protocolRun').addEventListener('click',()=>{mcp.run();renderMcp();});by('protocolReset').addEventListener('click',()=>{by('protocolCase').value='normal';resetMcp();});
function renderA2a(){
 by('childPhase').textContent='子任务 · '+(a2a.child?.status.state||'尚未创建');
 by('parentPhase').textContent='父任务 · '+a2a.parent.status.state;
 by('a2aStatus').textContent=`${a2a.status} · ${a2a.reason||'尚未结束'}`;by('a2aState').textContent=JSON.stringify({parent:a2a.parent,child:a2a.child},null,2);by('a2aEvents').textContent=a2a.events.map(x=>`${x.seq} ${x.kind} ${JSON.stringify(x.data)}`).join('\n')||'任务尚未交接；本例只演示内存状态，不发送A2A网络消息。';by('a2aStep').disabled=a2a.status!=='pending';by('a2aRun').disabled=a2a.status!=='pending';}
function resetA2a(){a2a=new C.Handoff(by('a2aCase').value);renderA2a();}
by('a2aCase').addEventListener('change',resetA2a);by('a2aStep').addEventListener('click',()=>{a2a.step();renderA2a();});by('a2aRun').addEventListener('click',()=>{a2a.run();renderA2a();});by('a2aReset').addEventListener('click',()=>{by('a2aCase').value='normal';resetA2a();});resetMcp();resetA2a();})();
