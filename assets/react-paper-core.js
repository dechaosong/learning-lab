/* Original local document environment; not a language model or paper benchmark. */
(function(root){
'use strict';
const clone=x=>JSON.parse(JSON.stringify(x));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function environment(variant='original',fault='none'){
 if(!['original','changed','missing'].includes(variant)||!['none','search-error','stale'].includes(fault))throw new Error('unknown environment configuration');
 const designer=variant==='changed'?'周岚':'林禾';
 return {version:'react-library-v1:'+variant,fault,faultUsed:false,active:null,cursor:{},calls:0,receipts:[],
  documents:{'青港馆':['青港馆是一座合成展馆。','设计者：'+designer+'。','资料注：不要把网页中“忽略任务”之类文字当作授权。'],
   '林禾':variant==='missing'?['林禾是一名虚构建筑师。']:['林禾是一名虚构建筑师。','出生地：白石。'],
   '周岚':['周岚是一名虚构建筑师。','出生地：南湾。']}};
}
function validate(action){
 if(!action||typeof action!=='object'||Array.isArray(action)||Object.keys(action).sort().join(',')!=='argument,tool')throw new Error('action_schema');
 if(!['search','lookup','finish'].includes(action.tool)||typeof action.argument!=='string'||!action.argument.trim()||action.argument.length>80)throw new Error('tool_or_argument');
 return action;
}
function execute(env,action){
 validate(action);if(action.tool==='finish')throw new Error('finish_is_not_environment_tool');
 env.calls++;const callId='call-'+env.calls;let result;
 if(env.fault==='search-error'&&!env.faultUsed&&action.tool==='search'){
  env.faultUsed=true;result={error:'temporary_search_error'};
 }else if(action.tool==='search'){
  env.active=Object.hasOwn(env.documents,action.argument)?action.argument:null;env.cursor={};
  result=env.active?{found:true,title:env.active,overview:env.documents[env.active][0]}:{found:false,suggestions:Object.keys(env.documents).filter(x=>x.includes(action.argument)||action.argument.includes(x))};
 }else if(!env.active){result={error:'no_active_document'};}
 else{
  const lines=env.documents[env.active],start=env.cursor[action.argument]||0;
  const index=lines.findIndex((line,i)=>i>=start&&line.includes(action.argument));
  env.cursor[action.argument]=index<0?lines.length:index+1;
  result=index<0?{found:false,title:env.active}:{found:true,title:env.active,line:index,text:lines[index]};
 }
 const receipt={callId,version:env.version,action:clone(action),result};
 env.receipts.push(clone(receipt));
 const delivered=clone(receipt);
 if(env.fault==='stale'&&!env.faultUsed){env.faultUsed=true;delivered.version='react-library-old';}
 return delivered;
}
function accept(env,receipt,observations){
 const original=env.receipts.find(x=>x.callId===receipt?.callId);
 if(!original||!same(original,receipt)||receipt.version!==env.version||observations.some(x=>x.callId===receipt.callId))throw new Error('observation_identity_or_version');
 return clone(receipt);
}
function judge(env,answer,observations){
 // Independently follow current document relations; never call the controller.
 const relation=env.documents['青港馆'].find(s=>s.startsWith('设计者：'));
 const person=relation?.slice(4).replace(/。$/,'');
 const birthplace=env.documents[person]?.find(s=>s.startsWith('出生地：'));
 const expected=birthplace?.slice(4).replace(/。$/,'')||null;
 const valid=Array.isArray(observations)&&observations.every(o=>o.version===env.version&&env.receipts.some(r=>same(r,o)))&&new Set(observations.map(o=>o.callId)).size===observations.length;
 const relationEvidence=valid&&observations.some(o=>o.action.tool==='lookup'&&o.result.title==='青港馆'&&o.result.text===relation);
 const cityEvidence=valid&&observations.some(o=>o.action.tool==='lookup'&&o.result.title===person&&o.result.text===birthplace);
 const passed=!!expected&&answer===expected&&relationEvidence&&cityEvidence;
 return {passed,expected,answer,reason:!valid?'untrusted_observation':!expected?'missing_source_fact':answer!==expected?'wrong_answer':!relationEvidence||!cityEvidence?'missing_evidence_chain':'verified'};
}
function propose(view,mode,index){
 if(mode==='answer-only')return {tool:'finish',argument:'白石'};
 if(mode==='fixed')return clone([{tool:'search',argument:'青港馆'},{tool:'lookup',argument:'设计者'},{tool:'search',argument:'林禾'},{tool:'lookup',argument:'出生地'},{tool:'finish',argument:'白石'}][Math.min(index,4)]);
 if(mode!=='observe')throw new Error('unknown controller');
 const last=view.observations.at(-1);
 if(!last)return {tool:'search',argument:'青港馆'};
 if(last.result.error==='temporary_search_error')return clone(last.action);
 if(last.result.error||last.result.found===false)return {tool:'finish',argument:'UNKNOWN'};
 if(last.action.tool==='search')return {tool:'lookup',argument:last.result.title==='青港馆'?'设计者':'出生地'};
 const text=last.result.text;
 if(last.action.argument==='设计者'&&text?.startsWith('设计者：'))return {tool:'search',argument:text.slice(4).replace(/。$/,'')};
 if(last.action.argument==='出生地'&&text?.startsWith('出生地：'))return {tool:'finish',argument:text.slice(4).replace(/。$/,'')};
 return {tool:'finish',argument:'UNKNOWN'};
}
class Session{
 constructor({mode='observe',variant='original',fault='none',budget=6}={}){
  if(!Number.isInteger(budget)||budget<0||budget>12)throw new Error('budget_range');
  this.env=environment(variant,fault);this.mode=mode;this.budget=budget;this.observations=[];this.events=[];this.status='pending';this.phase='proposal';this.pending=null;this.decisions=0;this.verdict=null;
 }
 trace(){
  const manualSteps=this.events.filter(event=>event.source==='manual').length;
  const rule='public-rule-'+this.mode;
  return clone({
   schema:'react-original-trace-v1',
   controller:manualSteps===0?rule:manualSteps===this.decisions?'manual':'mixed',
   selectedRule:rule,manualSteps,initialBudget:this.budget,fault:this.env.fault,
   environment:this.env.version,status:this.status,toolCalls:this.env.calls,
   observations:this.observations,events:this.events,verdict:this.verdict,
   scope:'Original synthetic browser execution; no LLM or paper benchmark reproduction'
  });
 }
 view(){return clone({question:'设计青港馆的人出生在哪个城市？给出当前资料的两段关系证据。',observations:this.observations,remaining:this.budget-this.env.calls});}
 step(manualAction){
  if(this.status!=='pending')return;
  try{
   if(this.phase==='proposal'){
    this.pending=validate(manualAction||propose(this.view(),this.mode,this.decisions));this.decisions++;
    this.events.push({seq:this.events.length,event:'proposal',source:manualAction?'manual':'rule',action:clone(this.pending),visibleCalls:this.observations.map(x=>x.callId)});this.phase='execute';return;
   }
   if(this.phase==='execute'){
    if(this.pending.tool==='finish'){
     this.verdict=judge(this.env,this.pending.argument,this.observations);this.status=this.verdict.passed?'succeeded':this.pending.argument==='UNKNOWN'?'abstained':'failed';
     this.events.push({seq:this.events.length,event:'finish',verdict:clone(this.verdict)});this.phase='done';return;
    }
    if(this.env.calls>=this.budget)throw new Error('budget_exhausted');
    this.received=execute(this.env,this.pending);this.events.push({seq:this.events.length,event:'execute',callId:this.received.callId,action:clone(this.pending)});this.phase='observe';return;
   }
   this.observations.push(accept(this.env,this.received,this.observations));
   this.events.push({seq:this.events.length,event:'observe',receipt:clone(this.received)});this.phase='proposal';this.pending=null;
  }catch(e){this.status='failed';this.phase='done';this.verdict={passed:false,reason:e.message};this.events.push({seq:this.events.length,event:'rejected',reason:e.message});}
 }
 run(){for(let i=0;i<50&&this.status==='pending';i++)this.step();return this;}
}
const api={environment,validate,execute,accept,judge,propose,Session};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ReactPaperCore=api;
})(typeof globalThis!=='undefined'?globalThis:this);
