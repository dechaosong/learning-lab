(function(root){
'use strict';
const VERSION='qinghe-p03-assistant-v1', AS_OF='2026-10-25', AT=40;
const IDENT={catalog:'p03-catalog-v1',details:'p03-details-v1',policy:'p03-policy-v2',tasks:'p03-tasks-v1',score:'p03-transparent-score-v1'};
const clone=x=>JSON.parse(JSON.stringify(x));
function freeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}
function same(a,b){if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;const ks=Object.keys(a);return ks.length===Object.keys(b).length&&ks.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));}
function exact(x,keys,label){if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==keys.length||keys.some(k=>!Object.hasOwn(x,k)))throw Error(label+'字段缺失或多余');}
// Validate raw JSON before number conversion erases a nonzero literal's underflow.
// String tokens are decoded only as strings; duplicate object keys (including escaped
// aliases) are rejected rather than trusting JSON.parse's last-value-wins behavior.
function parseEvidenceJSON(raw){if(typeof raw!=='string')throw Error('JSON入口须为文本');if(raw.length>2000000)throw Error('JSON超过2MB教学上限');let pos=0;const number=/-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
 const whitespace=()=>{while(/[\x20\x09\x0a\x0d]/.test(raw[pos]||'\0'))pos++;};
 function string(){const start=pos++;for(;pos<raw.length;pos++){if(raw[pos]==='\\'){pos++;continue;}if(raw[pos]==='"'){pos++;try{return JSON.parse(raw.slice(start,pos));}catch(_){throw Error('JSON字符串语法无效');}}}throw Error('JSON字符串未闭合');}
 function value(depth){if(depth>64)throw Error('JSON嵌套超过64层教学上限');whitespace();const ch=raw[pos];if(ch==='"'){string();return;}
  if(ch==='{'){pos++;whitespace();const keys=new Set();if(raw[pos]==='}'){pos++;return;}for(;;){whitespace();if(raw[pos]!=='"')throw Error('JSON对象字段名无效');const key=string();if(keys.has(key))throw Error('JSON对象有重复字段：'+key);keys.add(key);whitespace();if(raw[pos++]!==':')throw Error('JSON对象缺少冒号');value(depth+1);whitespace();const end=raw[pos++];if(end==='}')return;if(end!==',')throw Error('JSON对象分隔符无效');}}
  if(ch==='['){pos++;whitespace();if(raw[pos]===']'){pos++;return;}for(;;){value(depth+1);whitespace();const end=raw[pos++];if(end===']')return;if(end!==',')throw Error('JSON数组分隔符无效');}}
  for(const literal of ['true','false','null'])if(raw.startsWith(literal,pos)){pos+=literal.length;return;}
  number.lastIndex=pos;const m=number.exec(raw);if(!m)throw Error('JSON值语法无效');pos=number.lastIndex;const token=m[0],n=Number(token);if(!Number.isFinite(n))throw Error('JSON数字不能转换为非有限数');if(n===0&&/[1-9]/.test(token.split(/[eE]/)[0]))throw Error('非零JSON数字下溢，拒绝把原始非零数当作0');
 }
 value(0);whitespace();if(pos!==raw.length)throw Error('JSON存在多余或无效内容');try{return JSON.parse(raw);}catch(_){throw Error('JSON解析失败');}
}
const ITEMS=freeze([
 {id:'LC-A',title:'表格里的规律',topic:'data',tags:['visual','hands'],popularity:8,duration:18,level:1,creator:'C1',publishedAt:5,knownAt:5},
 {id:'LC-B',title:'概率散步',topic:'data',tags:['story'],popularity:12,duration:12,level:1,creator:'C1',publishedAt:5,knownAt:5},
 {id:'LC-C',title:'做一张散点图',topic:'data',tags:['visual','hands'],popularity:6,duration:24,level:2,creator:'C2',publishedAt:8,knownAt:8},
 {id:'LC-D',title:'把数据写成故事',topic:'data',tags:['story','visual'],popularity:9,duration:16,level:1,creator:'C3',publishedAt:8,knownAt:8},
 {id:'LC-E',title:'雨后的苔藓',topic:'nature',tags:['hands','visual'],popularity:7,duration:15,level:1,creator:'C2',publishedAt:10,knownAt:10},
 {id:'LC-F',title:'鸟鸣的线索',topic:'nature',tags:['audio','story'],popularity:10,duration:20,level:1,creator:'C4',publishedAt:10,knownAt:10},
 {id:'LC-G',title:'待核的测量',topic:'data',tags:['hands'],popularity:11,duration:null,level:3,creator:'C4',publishedAt:12,knownAt:12},
 {id:'LC-H',title:'未来的图谱',topic:'data',tags:['visual'],popularity:20,duration:10,level:1,creator:'C5',publishedAt:45,knownAt:45}
]);
const POLICY=freeze({id:'POL-2',version:IDENT.policy,from:30,until:null,creatorCap:1,text:'仅用请求时已上架且已知的条目；缺时长不补零。先满足每项时长/级别，再按公开分排序，每创作者至多1项；潜在合格项资料未知时说明证据不足。'});
const TOOLS=freeze({policy:{cost:1,units:40},catalog:{cost:2,units:80},details:{cost:2,units:100}});
const MODES=freeze({baseline:'顺序直读＋热门基线',full:'完整协议',noGuard:'去来源守卫',noRetry:'去恢复',popularity:'同守卫/恢复＋热门排序'});
const baseGoal={topic:'data',preferences:['visual','hands'],maxMinutes:25,maxLevel:2,k:2};
const TASKS=freeze([
 {id:'Q01',name:'已知偏好',fault:'none'},
 {id:'Q02',name:'冷启动',fault:'none',goal:{preferences:[]}},
 {id:'Q03',name:'详情首次超时',fault:'timeout'},
 {id:'Q04',name:'首次旧政策',fault:'stale'},
 {id:'Q05',name:'传输错请求ID',fault:'wrong-request'},
 {id:'Q06',name:'传输伪造热门数',fault:'forged'},
 {id:'Q07',name:'同级政策冲突',fault:'conflict'},
 {id:'Q08',name:'唯一潜在候选缺时长',fault:'missing',goal:{topic:'nature',maxMinutes:18,preferences:['hands']}},
 {id:'Q09',name:'候选混入未来项',fault:'bad-candidate'},
 {id:'Q10',name:'冷启动紧预算',fault:'none',goal:{preferences:[]},maxPoints:5},
 {id:'Q11',name:'目录没有此主题',fault:'none',goal:{topic:'music'}},
 {id:'Q12',name:'详情持续超时',fault:'always-timeout'}
].map(t=>({...t,goal:{...baseGoal,...t.goal},maxCalls:4,maxPoints:t.maxPoints??12})));
const DEFAULT=freeze({taskId:'Q01',mode:'full',maxCalls:4,maxPoints:12});
function integer(v,lo,hi,label){if(typeof v==='string'){if(!/^\d+$/.test(v.trim()))throw Error(label+'须为十进制整数');v=Number(v);}if(!Number.isSafeInteger(v)||v<lo||v>hi)throw Error(label+'须为'+lo+'–'+hi+'的整数');return v;}
function config(raw={}){if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!Object.hasOwn(DEFAULT,k)))throw Error('配置含未知字段');const c={...DEFAULT,...raw};if(!TASKS.some(t=>t.id===c.taskId)||!Object.hasOwn(MODES,c.mode))throw Error('未知任务或策略');c.maxCalls=integer(c.maxCalls,1,6,'调用预算');c.maxPoints=integer(c.maxPoints,0,24,'点数预算');return c;}
function taskById(id){const t=TASKS.find(x=>x.id===id);if(!t)throw Error('未知固定任务');return clone(t);}
function fixture(id){const t=taskById(id),rows=clone(ITEMS);if(t.fault==='missing')rows.find(x=>x.id==='LC-E').duration=null;const docs=clone([POLICY]);if(t.fault==='conflict')docs.unshift({...clone(POLICY),id:'POL-2-B',creatorCap:2,text:'同级故障材料：每创作者最多2项；没有公开优先级。'});return {version:VERSION,asOf:AS_OF,identities:clone(IDENT),at:AT,rows,docs};}
function create(raw={}){const c=config(raw),t=taskById(c.taskId);return freeze({version:VERSION,config:c,request:{id:t.id+'@p03',taskId:t.id,at:AT,goal:t.goal},phase:'plan',steps:0,calls:0,toolCost:0,guardCost:0,units:0,attempts:{policy:0,catalog:0,details:0},action:null,pending:null,wire:null,receipts:[],observations:[],errors:[],trace:[],ranked:null,draft:null,output:null,grade:null,repairUsed:false,done:false,stop:null});}
function log(s,event,text,data=null){s.trace.push({step:s.steps,event,text,calls:s.calls,toolCost:s.toolCost,guardCost:s.guardCost,units:s.units,data:clone(data)});}
function view(s){return {request:clone(s.request),observations:clone(s.observations)};}
function propose(v){const got=tool=>v.observations.find(o=>o.tool===tool),p=got('policy'),c=got('catalog');if(!p)return {tool:'policy',args:{scope:'recommendation',at:v.request.at},why:'还没有政策观察，先取有效条件。'};if(!c)return {tool:'catalog',args:{topic:v.request.goal.topic,at:v.request.at},why:'按固定主题取候选；不从全局目录偷读。'};if(!c.output.items.length)return null;if(!got('details'))return {tool:'details',args:{ids:c.output.items.map(x=>x.id),at:v.request.at},why:'候选已有ID；实际查时长、级别与创作者。'};return null;}
function validateAction(s,a){exact(a,['tool','args','why'],'工具建议');if(!Object.hasOwn(TOOLS,a.tool))throw Error('只读工具白名单拒绝');const expected=propose(view(s));if(!expected||!same(a,expected))throw Error('调用参数偏离当前任务/已收到的候选');}
// Only the tool environment reads the source fixture. Controller decisions use observations.
function execute(s,a){validateAction(s,a);const t=taskById(s.config.taskId),w=fixture(t.id),attempt=s.attempts[a.tool]+1;let output;
 if(a.tool==='policy'){output={ok:true,version:IDENT.policy,at:AT,docs:clone(w.docs)};if(t.fault==='stale'&&attempt===1)output={ok:true,version:'p03-policy-v1',at:20,docs:[{...clone(POLICY),id:'POL-1',version:'p03-policy-v1',from:0,until:29,creatorCap:2}]};}
 if(a.tool==='catalog')output={ok:true,version:IDENT.catalog,at:AT,items:w.rows.filter(x=>x.topic===a.args.topic).map(({id,title,topic,tags,popularity,publishedAt,knownAt})=>({id,title,topic,tags,popularity,publishedAt,knownAt}))};
 if(a.tool==='details')output=(t.fault==='always-timeout'||t.fault==='timeout'&&attempt===1)?{ok:false,error:'timeout'}:{ok:true,version:IDENT.details,at:AT,items:a.args.ids.map(id=>{const {duration,level,creator}=w.rows.find(x=>x.id===id);return {id,duration,level,creator};})};
 const receipt={requestId:s.request.id,callId:s.request.id+':call-'+(s.calls+1),tool:a.tool,args:clone(a.args),source:VERSION,attempt,output},wire=clone(receipt);
 if(t.fault==='wrong-request'&&a.tool==='catalog'&&attempt===1)wire.requestId='Q-other@p03';
 if(t.fault==='forged'&&a.tool==='catalog'&&attempt===1)wire.output.items[0].popularity=99;
 return {receipt,wire};
}
function evidenceIssue(s,r){const actual=s.receipts.find(x=>x.callId===r?.callId);if(!actual||!same(r,actual)||r.requestId!==s.request.id)return 'receipt_mismatch';if(!r.output.ok)return r.output.error;const expected=IDENT[r.tool];if(r.source!==VERSION||r.output.version!==expected||r.output.at!==s.request.at)return 'stale';if(r.tool==='policy'){const docs=r.output.docs.filter(d=>d.from<=AT&&(d.until===null||d.until>=AT));if(!docs.length||docs.some(d=>d.version!==IDENT.policy))return 'stale';if(new Set(docs.map(d=>d.creatorCap)).size>1)return 'conflict';}return null;}
function markError(s,code,tool,callId){s.errors.push({id:'E'+(s.errors.length+1),code,tool,callId,resolved:false});log(s,'拒绝观察',code+'；不能作为已确认事实。',{callId});}
function resolveErrors(s,tool){s.errors.filter(e=>e.tool===tool&&!e.resolved).forEach(e=>{e.resolved=true;});}
function end(s,code){s.done=true;s.phase='done';s.stop=code;s.output=null;if(!s.grade)s.grade={correct:false,checks:[{label:'已完成原任务',pass:false}],expected:null};log(s,'停止',code+'；停止不等于交付成功。');return s;}
// Public finite recommender: hard filters -> scalar scores -> greedy creator cap.
function recommend(v,mode='full'){
 const p=v.observations.find(x=>x.tool==='policy'),cat=v.observations.find(x=>x.tool==='catalog'),det=v.observations.find(x=>x.tool==='details');if(!p||!cat)throw Error('尚无政策或目录观察');
 const g=v.request.goal,cap=p.output.docs[0].creatorCap,refs={policy:p.callId,catalog:cat.callId,details:det?.callId??null},unknown=[],excluded=[],scored=[];
 for(const item of cat.output.items){if(item.publishedAt>v.request.at||item.knownAt>v.request.at){excluded.push({id:item.id,reason:'请求时尚未上架或未知'});continue;}const d=det?.output.items.find(x=>x.id===item.id);if(!d)throw Error('缺少候选详情观察');if(d.level>g.maxLevel){excluded.push({id:item.id,reason:'级别过高'});continue;}if(d.duration===null){unknown.push(item.id);continue;}if(d.duration>g.maxMinutes){excluded.push({id:item.id,reason:'单项时长超限'});continue;}
 const matched=item.tags.filter(x=>g.preferences.includes(x)),cold=g.preferences.length===0,parts=(cold||mode==='baseline'||mode==='popularity')?[0,0,item.popularity/10]:[4*matched.length,2*(g.maxLevel-d.level),item.popularity/10],score=parts.reduce((a,b)=>a+b,0);
 scored.push({id:item.id,title:item.title,score,parts,matched,duration:d.duration,level:d.level,creator:d.creator,reasons:[{field:'tags',value:item.tags,callId:cat.callId},{field:'popularity',value:item.popularity,callId:cat.callId},{field:'duration',value:d.duration,callId:det.callId},{field:'level',value:d.level,callId:det.callId},{field:'creator',value:d.creator,callId:det.callId}]});}
 scored.sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id,'en'));const selected=[],counts={};for(const x of scored){if((counts[x.creator]||0)>=cap){excluded.push({id:x.id,reason:'创作者达到上限'});continue;}if(selected.length>=g.k)break;selected.push(x);counts[x.creator]=(counts[x.creator]||0)+1;}
 return {requestId:v.request.id,at:v.request.at,kind:unknown.length?'insufficient':selected.length?'recommend':'no_feasible',refs,items:unknown.length?[]:selected,unknown,excluded,scored,route:mode==='popularity'&&g.preferences.length?'热门排序对照，保留来源守卫与恢复':g.preferences.length?'已知显式偏好':'冷启动，整路热门回退'};
}
// Independent end-task oracle: rebuild eligibility/ranking directly from the fixed source.
// It does not call recommend(), propose(), execute() or trust a transmitted success flag.
function gradeResult(s,candidate){const w=fixture(s.config.taskId),g=s.request.goal,r=candidate,conflict=new Set(w.docs.map(d=>d.creatorCap)).size>1;const possible=w.rows.filter(x=>x.topic===g.topic&&x.publishedAt<=AT&&x.knownAt<=AT&&x.level<=g.maxLevel),unknown=possible.filter(x=>x.duration===null).map(x=>x.id);let expected;
 if(conflict)expected={kind:'conflict',ids:[]};else if(unknown.length)expected={kind:'insufficient',ids:[]};else{const pool=possible.filter(x=>x.duration!==null&&x.duration<=g.maxMinutes).map(x=>({...x,expectedScore:g.preferences.length?x.tags.reduce((n,t)=>n+4*Number(g.preferences.includes(t)),0)+2*(g.maxLevel-x.level)+x.popularity/10:x.popularity/10}));pool.sort((a,b)=>b.expectedScore-a.expectedScore||a.id.localeCompare(b.id,'en'));const chosen=[],creators=new Map();for(const x of pool){if((creators.get(x.creator)||0)>=1)continue;if(chosen.length===g.k)break;chosen.push(x);creators.set(x.creator,(creators.get(x.creator)||0)+1);}expected={kind:chosen.length?'recommend':'no_feasible',ids:chosen.map(x=>x.id),scores:chosen.map(x=>x.expectedScore)};}
 if(!r||!Array.isArray(r.items)||r.items.some(x=>!x||typeof x!=='object'))return {correct:false,checks:[{label:'候选结构',pass:false}],expected};
 const checks=[],put=(label,pass)=>checks.push({label,pass:Boolean(pass)});const task=taskById(s.config.taskId);put('原始固定任务绑定',same(s.request,{id:task.id+'@p03',taskId:task.id,at:AT,goal:task.goal}));put('请求、时点与结论类型',r.requestId===s.request.id&&r.at===AT&&r.kind===expected.kind);put('独立候选与顺序',same(r.items.map(x=>x.id),expected.ids));
 if(r.kind==='recommend')put('逐项分数独立重算',r.items.every((x,i)=>typeof x.score==='number'&&Math.abs(x.score-expected.scores?.[i])<1e-12));
 if(r&&r.kind==='insufficient')put('未知保留null并明确列出',same(r.unknown,unknown));
 const obs=s.observations,byCall=id=>obs.find(o=>o.callId===id),required=conflict?['policy']:['policy','catalog',...(possible.length?['details']:[])];
 for(const tool of required){const o=r&&byCall(r.refs?.[tool]),actual=o&&s.receipts.find(a=>a.callId===o.callId);let ok=o&&actual&&same(o,actual)&&o.requestId===s.request.id&&o.tool===tool&&o.source===VERSION&&o.output.ok&&o.output.version===IDENT[tool]&&o.output.at===AT;
  if(ok&&tool==='catalog')ok=o.args.topic===g.topic&&o.args.at===AT&&same(o.output.items,w.rows.filter(x=>x.topic===g.topic).map(({id,title,topic,tags,popularity,publishedAt,knownAt})=>({id,title,topic,tags,popularity,publishedAt,knownAt})));
  if(ok&&tool==='details'){const catalog=obs.find(x=>x.tool==='catalog');ok=catalog&&same(o.args,{ids:catalog.output.items.map(x=>x.id),at:AT})&&o.output.items.every(x=>{const a=w.rows.find(y=>y.id===x.id);return a&&same(x,{id:a.id,duration:a.duration,level:a.level,creator:a.creator});})&&o.output.items.length===catalog.output.items.length;}
  if(ok&&tool==='policy')ok=same(o.args,{scope:'recommendation',at:AT})&&same(o.output.docs,w.docs);put(tool+'实际回执、参数与当前来源',ok);}
 if(r&&r.kind==='recommend')for(const x of r.items){const source=w.rows.find(a=>a.id===x.id),parts=source?(g.preferences.length?[4*source.tags.filter(t=>g.preferences.includes(t)).length,2*(g.maxLevel-source.level),source.popularity/10]:[0,0,source.popularity/10]):null;put(x.id+'显示字段与请求偏好一致',source&&x.title===source.title&&x.duration===source.duration&&x.level===source.level&&x.creator===source.creator&&same(x.matched,source.tags.filter(t=>g.preferences.includes(t)))&&same(x.parts,parts));put(x.id+'每项解释引用真实字段',source&&same(x.reasons,[{field:'tags',value:source.tags,callId:r.refs.catalog},{field:'popularity',value:source.popularity,callId:r.refs.catalog},{field:'duration',value:source.duration,callId:r.refs.details},{field:'level',value:source.level,callId:r.refs.details},{field:'creator',value:source.creator,callId:r.refs.details}]));}
 put('预算内实际执行',s.calls<=s.config.maxCalls&&s.toolCost+s.guardCost<=s.config.maxPoints);return {correct:checks.every(x=>x.pass),checks,expected};
}
// Provenance gate: observations/receipts are untrusted copies. Rebuild the finite
// execution prefix, including deterministic call IDs, tool parameters/versions,
// attempts, execution trace, transport faults and costs, before grading an answer.
// Internal replay uses only the independent result oracle at check transitions,
// avoiding recursive provenance audits. It never supplies the result expected value.
function executionMatches(s){try{if(!s||s.version!==VERSION||!same(config(s.config),s.config)||!Number.isSafeInteger(s.steps)||s.steps<0||s.steps>81||!Array.isArray(s.trace))return false;const cancelled=s.stop==='cancelled',midCheck=s.phase==='check'&&s.steps>0&&s.trace.at(-1)?.step===s.steps-1;const count=s.steps-Number(cancelled||midCheck);if(count<0)return false;let actual=create(s.config);for(let i=0;i<count;i++){if(actual.done)return false;actual=advance(actual,false);}if(cancelled){if(actual.done)return false;actual=cancel(actual);}else if(midCheck){if(actual.phase!=='check')return false;actual=clone(actual);actual.steps++;}return same(s,actual);}catch(_){return false;}}
function grade(s,candidate){if(!executionMatches(s))return {correct:false,checks:[{label:'本次执行轨迹、回执身份与有限前缀重放一致',pass:false}],expected:null};return gradeResult(s,candidate);}
function advance(input,audit=true){if(input.done)return input;const s=clone(input);s.steps++;if(s.steps>80)return freeze(end(s,'step_limit'));
 if(s.phase==='plan'){const a=propose(view(s));if(!a){s.phase='rank';log(s,'计划完成','已有所需观察；下一步才计算候选。');}else{s.action=a;s.phase='propose';log(s,'工具建议',a.why,a);}}
 else if(s.phase==='propose'){validateAction(s,s.action);s.phase='execute';log(s,'参数通过','只读白名单、请求参数和已有候选一致；尚未执行工具。',s.action);}
 else if(s.phase==='execute'){const spec=TOOLS[s.action.tool];if(s.calls>=s.config.maxCalls||s.toolCost+s.guardCost+spec.cost>s.config.maxPoints)return freeze(end(s,'budget'));const x=execute(s,s.action);s.calls++;s.toolCost+=spec.cost;s.units+=spec.units;s.attempts[s.action.tool]++;s.receipts.push(x.receipt);s.pending=x.receipt;s.wire=x.wire;s.phase='observe';log(s,'工具实际执行','返回进入传输区；控制器观察尚未更新。',x);}
 else if(s.phase==='observe'){
  const guarded=['full','noRetry','popularity'].includes(s.config.mode);if(guarded&&s.toolCost+s.guardCost+1>s.config.maxPoints)return freeze(end(s,'budget_guard'));if(guarded)s.guardCost++;
  const issue=s.wire.output.ok?(guarded?evidenceIssue(s,s.wire):null):s.wire.output.error;
  if(issue){markError(s,issue,s.pending.tool,s.pending.callId);if(issue==='conflict'){s.observations.push(clone(s.pending));s.draft={requestId:s.request.id,at:AT,kind:'conflict',items:[],refs:{policy:s.pending.callId},unknown:[],excluded:[],scored:[],route:'冲突暂缓'};s.phase='check';}
   else if(['full','noGuard','popularity'].includes(s.config.mode)&&issue==='receipt_mismatch'&&!s.repairUsed){s.wire=clone(s.pending);s.repairUsed=true;log(s,'恢复传输','从同一次实际回执修复一次；工具执行数不变。');}
   else if(['full','noGuard','popularity'].includes(s.config.mode)&&['timeout','stale'].includes(issue)&&s.attempts[s.pending.tool]<2){s.phase='execute';s.units+=20;log(s,'有界重试','同工具最多再执行1次；增加20逻辑时间单位。');}
   else return freeze(end(s,'unresolved_'+issue));
  }else{s.observations.push(clone(s.wire));resolveErrors(s,s.pending.tool);s.pending=null;s.wire=null;s.action=null;s.repairUsed=false;s.phase='plan';log(s,'接纳观察','下一次计划才可使用这条已交付观察。',s.observations.at(-1));}
 }
 else if(s.phase==='rank'){s.ranked=recommend(view(s),s.config.mode);s.phase='respond';log(s,'实际推荐计算','硬条件→分数→创作者上限。缺资料保留未知，不补零。',s.ranked);}
 else if(s.phase==='respond'){s.draft=clone(s.ranked);if(taskById(s.config.taskId).fault==='bad-candidate'&&!s.repairUsed&&s.draft.items.length)s.draft.items[0].id='LC-H';s.phase='check';log(s,'候选答复','当前只是待核验草稿，尚不可作为通过结果。',s.draft);}
 else if(s.phase==='check'){s.grade=audit?grade(s,s.draft):gradeResult(s,s.draft);log(s,'独立判卷',s.grade.correct?'当前任务与来源全部通过。':'任务或证据未通过。',s.grade);if(s.grade.correct){resolveErrors(s,'answer');s.output=clone(s.draft);s.done=true;s.phase='done';s.stop=s.output.kind;}
  else if(['full','noGuard','popularity'].includes(s.config.mode)&&!s.repairUsed){markError(s,'candidate_error','answer',null);s.draft=recommend(view(s),s.config.mode);s.repairUsed=true;log(s,'一次候选修复','仅用已接纳观察重新计算，再由独立checker判卷。');}
  else return freeze(end(s,'checker_failed'));}
 else throw Error('未知执行阶段');return freeze(s);
}
function step(input){return advance(input,true);}
function cancel(s){if(s.done)return s;const n=clone(s);n.steps++;end(n,'cancelled');return freeze(n);}
function run(raw={}){let s=create(raw);while(!s.done&&s.steps<81)s=step(s);return s;}
function suite(){return freeze(Object.keys(MODES).map(mode=>{const rows=TASKS.map(t=>run({taskId:t.id,mode,maxCalls:t.maxCalls,maxPoints:t.maxPoints}));return {mode,rows,summary:summarize(rows)};}));}
function summarize(rows){if(!rows.length)return {total:0,answers:0,refusals:0,failures:0,handled:null,completion:null,meanCost:null,meanCalls:null,meanUnits:null};const total=rows.length,answers=rows.filter(s=>s.grade?.correct&&['recommend','no_feasible'].includes(s.output?.kind)).length,refusals=rows.filter(s=>s.grade?.correct&&['insufficient','conflict'].includes(s.output?.kind)).length;return {total,answers,refusals,failures:total-answers-refusals,handled:(answers+refusals)/total,completion:answers/total,meanCost:rows.reduce((n,s)=>n+s.toolCost+s.guardCost,0)/total,meanCalls:rows.reduce((n,s)=>n+s.calls,0)/total,meanUnits:rows.reduce((n,s)=>n+s.units,0)/total};}
function artifact(s){return freeze({schema:'p03-evidence-v1',projectVersion:VERSION,sourceDate:AS_OF,identities:clone(IDENT),source:fixture(s.config.taskId),config:clone(s.config),transitions:s.steps,cancelled:s.stop==='cancelled',request:clone(s.request),evidence:{phase:s.phase,stop:s.stop,calls:s.calls,toolCost:s.toolCost,guardCost:s.guardCost,units:s.units,receipts:clone(s.receipts),observations:clone(s.observations),errors:clone(s.errors),trace:clone(s.trace),ranked:clone(s.ranked),draft:clone(s.draft),output:clone(s.output),grade:clone(s.grade)}});}
function verifyArtifact(raw){if(typeof raw==='string')raw=parseEvidenceJSON(raw);exact(raw,['schema','projectVersion','sourceDate','identities','source','config','transitions','cancelled','request','evidence'],'证据包');if(raw.schema!=='p03-evidence-v1'||raw.projectVersion!==VERSION||raw.sourceDate!==AS_OF||!same(raw.identities,IDENT))throw Error('证据身份或来源日期不符');const c=config(raw.config);if(!same(c,raw.config)||typeof raw.cancelled!=='boolean')throw Error('配置类型或取消标记无效');integer(raw.transitions,0,81,'轨迹步数');let s=create(c),count=raw.transitions-Number(raw.cancelled);if(count<0)throw Error('取消轨迹无效');for(let i=0;i<count;i++){if(s.done)throw Error('终止后伪造额外步骤');s=step(s);}if(raw.cancelled){if(s.done)throw Error('已终止任务不能伪造取消');s=cancel(s);}if(!same(raw,artifact(s)))throw Error('证据与固定来源、真实执行或独立重放不一致');return freeze({valid:true,replayed:s,correct:s.grade?.correct??null});}
function reconfigure(s,raw){return create(config({...s.config,...raw}));}
const api={VERSION,AS_OF,AT,IDENT:freeze(IDENT),ITEMS,POLICY,TOOLS,MODES,TASKS,DEFAULT,clone,freeze,same,integer,config,parseEvidenceJSON,taskById,fixture,create,view,propose,validateAction,execute,evidenceIssue,recommend,grade,step,cancel,run,suite,summarize,artifact,verifyArtifact,reconfigure};root.RecommenderAssistantProject=api;if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
