(function(root){
'use strict';
const VERSION='2025-11-25',copy=x=>JSON.parse(JSON.stringify(x));
const rows=[{id:'A',price:12,available:true},{id:'B',price:18,available:true},{id:'C',price:20,available:true},{id:'D',price:30,available:true},{id:'E',price:10,available:false}];
function oracle(data){return !!data&&data.catalog_version==='synthetic-catalog-v1'&&Array.isArray(data.items)&&data.items.length===3&&['A','B','C'].every((id,i)=>data.items.some(r=>r.id===id&&r.price===[12,18,20][i]&&r.available===true));}
class McpDemo{
 constructor(scenario='normal'){this.scenario=scenario;this.phase=0;this.serverPhase='new';this.status='pending';this.messages=[];this.nextId=1;this.calls=0;this.result=null;this.reason=null;}
 evidence(){
  const index=this.messages.findIndex(row=>row.message.method==='tools/call');
  const reply=index>=0?this.messages[index+1]?.message:null;
  const matched=!!reply&&reply.id===this.messages[index].message.id;
  return {
   reply:reply||null,matched,
   error:matched&&reply.result?.isError?reply.result.content[0].text:this.status==='failed'?this.reason:null,
   data:matched&&this.status==='succeeded'?this.result.structuredContent:null
  };
 }
 handle(m){
  const error=(code,message,id=null)=>({jsonrpc:'2.0',id,error:{code,message}});
  if(!m||typeof m!=='object'||Array.isArray(m)||m.jsonrpc!=='2.0'||typeof m.method!=='string')return error(-32600,'invalid_request',null);
  if(!('id'in m)){if(m.method==='notifications/initialized'&&this.serverPhase==='initializing')this.serverPhase='ready';return null;}
  if(typeof m.id!=='number'&&typeof m.id!=='string')return error(-32600,'invalid_request_id',null);
  const reqError=(code,message)=>error(code,message,m.id);let result;
  if(m.method==='initialize'){this.serverPhase='initializing';result={protocolVersion:this.scenario==='version'?'2024-11-05':VERSION,capabilities:{tools:{}},serverInfo:{name:'browser-teaching-simulation',version:'1'}};}
  else if(this.serverPhase!=='ready')return reqError(-32000,'not_initialized');
  else if(m.method==='tools/list')result={tools:[{name:'catalog_query',inputSchema:{type:'object',properties:{max_price:{type:'integer',const:20}},required:['max_price'],additionalProperties:false},annotations:{readOnlyHint:true}}]};
  else if(m.method==='tools/call'){
   if(!m.params||typeof m.params.name!=='string'||Object.keys(m.params).some(k=>!['name','arguments'].includes(k)))return reqError(-32602,'malformed_tools_call');
   if(m.params.name!=='catalog_query')return reqError(-32602,'unknown_tool');
   const a=Object.hasOwn(m.params,'arguments')?m.params.arguments:{};
   if(!a||typeof a!=='object'||Array.isArray(a))return reqError(-32602,'invalid_arguments');
   if(Object.keys(a).length!==1||!Object.hasOwn(a,'max_price')||!Number.isInteger(a.max_price))result={isError:true,content:[{type:'text',text:'invalid_tool_input'}]};
   else if(a.max_price!==20)result={isError:true,content:[{type:'text',text:'query_scope'}]};
   else {this.calls++;const data={catalog_version:'synthetic-catalog-v1',items:rows.filter(r=>r.available&&r.price<=a.max_price).map(copy)};result=this.scenario==='tool-error'?{isError:true,content:[{type:'text',text:'synthetic_unavailable'}]}:{isError:false,content:[{type:'text',text:JSON.stringify(data)}],structuredContent:data};}
  }else return reqError(-32601,'method_not_found');
  return {jsonrpc:'2.0',id:this.scenario==='wrong-id'&&m.method==='tools/call'?'other-call':m.id,result};
 }
 exchange(method,params,notification=false){
  const message={jsonrpc:'2.0',...(notification?{}:{id:this.nextId++}),method,...(params?{params}:{})};this.messages.push({direction:'→',message:copy(message)});
  const reply=this.handle(message);if(reply){this.messages.push({direction:'←',message:copy(reply)});if(reply.id!==message.id)throw new Error('response_identity_mismatch');if(reply.error)throw new Error('rpc_'+reply.error.code+': '+reply.error.message);return reply.result;}return null;
 }
 step(){if(this.status!=='pending')return;try{
  if(this.phase===0){if(this.scenario==='preinit')this.exchange('tools/list');const r=this.exchange('initialize',{protocolVersion:VERSION,capabilities:{},clientInfo:{name:'browser-host',version:'1'}});if(r.protocolVersion!==VERSION)throw new Error('unsupported_version_disconnect');}
  else if(this.phase===1)this.exchange('notifications/initialized',null,true);
  else if(this.phase===2)this.exchange('tools/list');
  else if(this.phase===3){if(this.scenario==='forbidden')throw new Error('host_tool_not_allowed: delete_ledger');this.result=this.exchange('tools/call',{name:'catalog_query',arguments:this.scenario==='envelope'?[]:{max_price:this.scenario==='type'?'20':this.scenario==='scope'?30:20}});if(this.result.isError)throw new Error('tool_execution_error');}
  else {this.status=oracle(this.result.structuredContent)?'succeeded':'failed';this.reason=this.status==='succeeded'?'independent_oracle_passed':'oracle_rejected';}
  this.phase++;
 }catch(e){this.status='failed';this.reason=e.message;}}
 run(){for(let i=0;i<6&&this.status==='pending';i++)this.step();return this;}
}
const terminal=new Set(['TASK_STATE_COMPLETED','TASK_STATE_FAILED','TASK_STATE_CANCELED','TASK_STATE_REJECTED']);
function cancel(task){if(terminal.has(task.status.state))throw new Error('TaskNotCancelableError');task.status.state='TASK_STATE_CANCELED';}
function validateReference(task,message){if(message.taskId!==task.id)throw new Error('TaskNotFoundError');if(message.contextId!==undefined&&message.contextId!==task.contextId)throw new Error('context_task_mismatch');return task.contextId;}
function checkArtifact(task){const a=task.artifacts?.[0];return task.status.state==='TASK_STATE_COMPLETED'&&a?.artifactId==='artifact-1'&&a.parts?.[0]?.data?.catalog_version==='synthetic-catalog-v1'&&JSON.stringify(a.parts[0].data.items)===JSON.stringify(['A','B','C']);}
class Handoff{
 constructor(scenario='normal'){this.scenario=scenario;this.phase=0;this.events=[];this.status='pending';this.parent={id:'parent-1',contextId:'context-1',status:{state:'TASK_STATE_WORKING'}};this.child=null;this.reason=null;}
 log(kind,data){this.events.push({seq:this.events.length,kind,data:copy(data)});}
 step(){if(this.status!=='pending')return;try{
  if(this.phase===0){const message={messageId:'message-1',contextId:'context-1',role:'ROLE_USER',parts:[{text:'Return the verified synthetic catalog item IDs.'}]};this.log('handoff_message',message);this.child={id:'child-1',contextId:'context-1',status:{state:'TASK_STATE_SUBMITTED'},artifacts:[]};this.log('task_created',this.child);}
  else if(this.phase===1){this.child.status.state='TASK_STATE_WORKING';this.log('task_update',this.child);}
  else if(this.phase===2){
   if(this.scenario==='wrong-context'){const followup={messageId:'message-2',taskId:this.child.id,contextId:'other-context',role:'ROLE_USER',parts:[{text:'Continue'}]};this.log('followup_message',followup);validateReference(this.child,followup);}
   if(this.scenario==='cancel'){this.log('cancel_requested',{id:this.child.id});cancel(this.child);this.log('task_update',this.child);this.parent.status.state='TASK_STATE_CANCELED';this.status='canceled';this.reason='cancellation_observed';}
   else if(this.scenario==='failure'){this.child.status.state='TASK_STATE_FAILED';this.log('task_update',this.child);this.parent.status.state='TASK_STATE_FAILED';this.status='failed';this.reason='child_failed_no_artifact';}
   else {this.child.status.state='TASK_STATE_COMPLETED';this.child.artifacts=[{artifactId:'artifact-1',parts:[{data:{catalog_version:'synthetic-catalog-v1',items:['bad-artifact','cancel-bad-artifact'].includes(this.scenario)?['A','B','D']:['A','B','C']}}]}];this.log('task_update',this.child);}
  }else{
   if(['cancel-race','cancel-bad-artifact'].includes(this.scenario)){this.log('cancel_requested',{id:this.child.id});try{cancel(this.child);}catch(e){this.log('cancel_error',{name:e.message});}}
   const ok=checkArtifact(this.child);this.parent.status.state=ok?'TASK_STATE_COMPLETED':'TASK_STATE_FAILED';this.status=ok?'succeeded':'failed';this.reason=ok?'artifact_independently_verified':'artifact_rejected';this.log('parent_verification',{passed:ok,reason:this.reason});
  }
  this.phase++;
 }catch(e){this.status='failed';this.parent.status.state='TASK_STATE_FAILED';this.reason=e.message;this.log('handoff_rejected',{reason:this.reason});}}
 run(){for(let i=0;i<5&&this.status==='pending';i++)this.step();return this;}
}
const api={VERSION,McpDemo,Handoff,cancel,validateReference,checkArtifact,oracle};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ProtocolLessonCore=api;
})(typeof globalThis!=='undefined'?globalThis:this);
