'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const A=require('../assets/multi-agent-collaboration.js');
const clone=x=>JSON.parse(JSON.stringify(x));
test('公开固定任务独立手算：两本含运费 6200 分',()=>{
 const s=A.run();assert.equal(s.output.total,2800*2+600);assert.equal(s.output.kind,'quote');assert.equal(s.grade.success,true);assert.equal(s.task.budget,7000);
});
test('正常三模式同一任务通过，工具数与工具费一致',()=>{
 const rows=A.compare();assert.deepEqual(rows.map(r=>[r.calls,r.toolCost,r.success]),[[3,4,true],[3,4,true],[3,4,true]]);
 assert.deepEqual(rows.map(r=>r.totalCost),[4,4,8]);assert.deepEqual(rows.map(r=>r.logicalMs),[240,140,180]);
});
test('1/2/3 槽独立时间线参考；并发工作流不需要多个角色',()=>{
 const expected={1:[240,240,290],2:[240,140,180],3:[240,100,130]};
 for(const slots of [1,2,3])assert.deepEqual(A.compare({slots}).map(r=>r.logicalMs),expected[slots]);
});
test('多角色默认节点真实调度区间',()=>{
 const s=A.run();assert.deepEqual(s.nodes.map(n=>[n.field,n.start,n.end]),[['price',20,120],['stock',20,100],['shipping',110,170]]);
 assert.deepEqual(s.messages.map(m=>m.deliveredAt),[110,130,180]);
});
test('工具已返回、结果仍在收件箱时不能读取共享结果',()=>{
 let s=A.initial();s=A.advance(s);s=A.advance(s);s=A.advance(s);
 assert.equal(s.phase,'deliver');assert.equal(s.inbox.records[0].field,'stock');assert.equal(s.receipts.length,1);assert.deepEqual(s.shared,{});assert.equal(s.output,null);
 const next=A.advance(s);assert.equal(next.shared.stock.value,5);assert.deepEqual(s.shared,{});assert.equal(next.inbox,null);
});
test('纯合成器不借用环境补齐缺失字段',()=>{
 assert.deepEqual(A.synthesize(A.initial().task,{}),{kind:'unknown',missing:['price','stock','shipping']});
 const s=A.run();const shared=clone(s.shared);delete shared.stock;assert.deepEqual(A.synthesize(s.task,shared),{kind:'unknown',missing:['stock']});
});
test('重复分工关闭修复：三模式都缺库存，没有硬编码成功',()=>{
 for(const mode of Object.keys(A.MODES)){const s=A.run({mode,fault:'duplicate',guard:false});assert.deepEqual(s.output,{kind:'unknown',missing:['stock']});assert.equal(s.grade.success,false);assert.equal(A.metrics(s).duplicates,1);assert.equal(s.toolCost,2+2+1);assert.equal(s.calls,3);}
});
test('补派库存只按缺字段，实际增加调用与费用',()=>{
 const rows=A.compare({fault:'duplicate',guard:true});assert.deepEqual(rows.map(r=>r.calls),[4,4,4]);assert.deepEqual(rows.map(r=>r.toolCost),[6,6,6]);assert.deepEqual(rows.map(r=>r.totalCost),[6,6,12]);assert.deepEqual(rows.map(r=>r.logicalMs),[340,240,310]);assert.ok(rows.every(r=>r.success));
});
test('重复工作用完三次调用后不能靠新角色绕过上限',()=>{
 for(const mode of Object.keys(A.MODES)){const s=A.run({mode,fault:'duplicate',guard:true,maxCalls:3});assert.equal(s.calls,3);assert.equal(s.grade.success,false);assert.equal(s.output.kind,'unknown');assert.equal(s.repairUsed,false);}
});
test('旧版本后到会真实覆盖，独立终局拒绝错误 5600',()=>{
 for(const mode of Object.keys(A.MODES)){const s=A.run({mode,fault:'stale',guard:false});assert.equal(s.shared.shipping.revision,1);assert.equal(s.output.total,5600);assert.equal(s.grade.success,false);assert.equal(s.grade.expectedTotal,6200);assert.ok(s.grade.checks.some(([name,ok])=>name==='查运费来源'&&!ok));}
});
test('版本守卫拒绝旧重放，不追加工具调用或隐藏费用',()=>{
 for(const mode of Object.keys(A.MODES)){const s=A.run({mode,fault:'stale'});assert.equal(s.shared.shipping.revision,2);assert.equal(s.rejected.length,1);assert.equal(s.rejected[0].value,0);assert.equal(s.output.total,6200);assert.equal(s.calls,3);assert.equal(s.grade.success,true);assert.equal(s.messages.length,3);assert.equal(s.receipts.length,4);}
});
test('merge 保持输入不变并只看传入版本',()=>{
 const old={field:'shipping',revision:2,value:600};const state={shipping:old};const r=A.merge(state,{field:'shipping',revision:1,value:0},true);assert.equal(r.accepted,false);assert.deepEqual(state,{shipping:old});assert.notEqual(r.shared,state);
});
test('恰好预算边界与不可行结论按原任务判卷',()=>{
 assert.equal(A.run({budget:6200}).output.kind,'quote');const s=A.run({budget:6199});assert.equal(s.output.kind,'no_feasible');assert.equal(s.grade.success,true);
 assert.equal(A.run({quantity:4,budget:11800}).output.total,2800*4+600);assert.equal(A.run({quantity:4,budget:11800}).grade.success,true);
});
test('单独跨过库存 5 本的边界，充足预算下仍须区分可行与不可行',()=>{
 for(const mode of Object.keys(A.MODES)){
  for(const [quantity,total,kind] of [[5,14600,'quote'],[6,17400,'no_feasible']]){
   const s=A.run({mode,quantity,budget:20000});
   assert.equal(s.output.total,total);assert.equal(s.output.kind,kind);assert.equal(s.grade.success,true);
   assert.equal(A.grade(s.task,{...s.output,kind:kind==='quote'?'no_feasible':'quote'},s.receipts).success,false);
  }
 }
});
test('判卷拒绝金额、书号、数量、引用和来源参数错配',()=>{
 const s=A.run();for(const changed of [{total:5600},{bookId:'OTHER'},{quantity:1},{kind:'no_feasible'},{refs:{...s.output.refs,shipping:s.output.refs.price}}])assert.equal(A.grade(s.task,{...s.output,...changed},s.receipts).success,false);
 for(const field of ['args','revision','origin','value']){const records=clone(s.receipts),r=records.find(x=>x.field==='shipping');if(field==='args')r.args={region:'elsewhere'};else if(field==='revision')r.revision=1;else if(field==='origin')r.origin='other';else r.value=0;assert.equal(A.grade(s.task,s.output,records).success,false);}
 assert.equal(A.grade(s.task,s.output,[]).success,false);assert.equal(A.grade(s.task,null,s.receipts).success,false);
});
test('所有终局成绩来自独立金额/证据计算而非模式名',()=>{
 for(const mode of Object.keys(A.MODES))for(const fault of ['none','duplicate','stale'])for(const guard of [false,true])for(const maxCalls of [1,2,3,4,6]){
  const s=A.run({mode,fault,guard,maxCalls});assert.ok(s.calls<=maxCalls);assert.equal(s.calls,s.nodes.filter(n=>n.callId).length);assert.equal(s.toolCost,s.nodes.filter(n=>n.callId).reduce((sum,n)=>sum+({price:2,stock:1,shipping:1}[n.field]),0));
  const complete=s.output.kind!=='unknown',hasCorrectFee=fault!=='stale'||guard;assert.equal(s.grade.success,complete&&hasCorrectFee);
  assert.equal(s.phase,'done');assert.ok(s.log.every((e,i)=>!i||e.at>=s.log[i-1].at));
 }
});
test('工具并发区间不超过槽位；任务完成后不重复计费',()=>{
 for(const mode of Object.keys(A.MODES))for(const slots of [1,2,3]){const s=A.run({mode,slots,fault:'duplicate'});const events=s.nodes.filter(n=>n.callId).flatMap(n=>[[n.start,1],[n.end,-1]]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);let active=0;for(const [time,delta]of events){active+=delta;assert.ok(active<=(mode==='single'?1:slots),String(time));}assert.deepEqual(A.advance(s),s);}
});
test('输入拒绝空、NaN、无穷、负数、非整数、越界与未知模式',()=>{
 for(const field of ['quantity','budget','slots','maxCalls'])for(const value of ['', ' ',NaN,Infinity,-1,1.5,'1e2',null,{}])assert.throws(()=>A.config({[field]:value}));
 for(const options of [{quantity:7},{budget:50001},{slots:4},{maxCalls:7},{mode:'toString'},{fault:'random'},{guard:'true'}])assert.throws(()=>A.config(options));
 assert.equal(A.config({quantity:' 2 '}).quantity,2);
});
test('初始状态、独立对照与 API 导出不共享可变环境',()=>{
 const a=A.run(),b=A.run();assert.deepEqual(a,b);a.shared.price.value=1;assert.equal(b.shared.price.value,2800);A.WORLD.price=1;assert.equal(A.run().output.total,6200);A.WORLD.price=2800;
 const frozen=clone(A.initial());A.advance(frozen);assert.deepEqual(frozen,A.initial());
});
test('八道练习独立验算，章节身份与脚本契约',()=>{
 const html=fs.readFileSync(require.resolve('../multi-agent-collaboration.html'),'utf8');assert.match(html,/data-chapter="G.09"/);assert.equal((html.match(/class="(?:numeric|choice)-exercise"/g)||[]).length,8);
 const values=[...html.matchAll(/class="numeric-exercise"[^>]*data-answer="([^"]+)"/g)].map(m=>Number(m[1]));assert.deepEqual(values,[2800*2+600,Math.max(100,80+60),2+1+1+1+3,20+80+10+60+10,2+2+1+1]);
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
});
test('UI 编辑和无效输入清除账本、终局、对照，恢复默认可继续',()=>{
 const elements=new Map(),defaults={mcMode:'multi',mcFault:'none',mcQuantity:'2',mcBudget:'7000',mcSlots:'2',mcLimit:'4'};
 function el(id){if(!elements.has(id))elements.set(id,{value:defaults[id]||'',checked:id==='mcGuard',textContent:'',innerHTML:'',disabled:false,events:{},addEventListener(type,fn){this.events[type]=fn;},reset(){for(const [k,v]of Object.entries(defaults))el(k).value=v;el('mcGuard').checked=true;}});return elements.get(id);}
 const ctx={document:{getElementById:el},Lesson:{escape:s=>String(s).replace(/</g,'&lt;')}};vm.createContext(ctx);vm.runInContext(fs.readFileSync(require.resolve('../assets/multi-agent-collaboration.js'),'utf8'),ctx);
 el('mcRun').events.click();el('mcCompare').events.click();assert.match(el('mcOutcome').textContent,/通过/);assert.match(el('mcCompareResult').innerHTML,/<table>/);
 el('mcBudget').value='';el('mcConfig').events.input();assert.equal(el('mcCompareResult').innerHTML,'');assert.equal(el('mcNodes').innerHTML,'');assert.equal(el('mcOutcome').textContent,'尚未核验。');assert.equal(el('mcStep').disabled,true);assert.equal(el('mcCompare').disabled,true);
 el('mcConfig').events.submit({preventDefault(){}});assert.match(el('mcError').textContent,/预算/);assert.equal(el('mcShared').textContent,'尚无本轮共享状态。');
 el('mcReset').events.click();assert.equal(el('mcStep').disabled,false);assert.equal(el('mcError').textContent,'');el('mcStep').events.click();assert.match(el('mcNodes').innerHTML,/查单价/);
});
