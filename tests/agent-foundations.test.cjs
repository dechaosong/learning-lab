const test=require('node:test'),assert=require('node:assert/strict');
const app=require('../assets/agent-foundations-application.js');
test('editable text is parsed, not replaced with fixture annotations',()=>{
 assert.equal(app.propose('QH02 3本').candidate.total_fen,13800);
 assert.equal(app.propose('QH02 2本').candidate.total_fen,9200);
 assert.equal(app.propose('QH02 三本').candidate.status,'need_info');
 assert.equal(app.propose('QH02 3册').parsed.quantity,null);
 assert.equal(app.propose('QH02 3本').execution_count,0);
});
test('whole quantity tokens are checked before integer range and pricing',()=>{
 for(const token of ['2.5','-1','1e3','1e+3','+2','- 1','1/2','1,000','0x2','２3','٣','2．5','－1','＋2','－ 1','2，5','2， 5','2, 5','2 . 5','2／5','2 5']){
  assert.throws(()=>app.propose('请报价 QH02 '+token+' 本，只算书款。'),/数量写法不支持/,token);
 }
 for(const token of ['0','11','1000000000000000000000000000000000000000']){
  assert.throws(()=>app.propose('QH02 '+token+'本'),/数量超出范围/,token);
 }
 for(const [token,value] of [['1',1],['10',10],['03',3]])assert.equal(app.parse('请买'+token+'本 QH02').quantity,value);
 assert.equal(app.parse('QH02，3本').quantity,3);assert.equal(app.parse('QH02, 3本').quantity,3);
 for(const token of ['.5','．5','abc2'])assert.equal(app.propose('QH02 '+token+'本').candidate.status,'need_info');
});
const rag=require('../assets/agent-foundations-rag.js');
const tools=require('../assets/agent-foundations-tools.js');
const workflow=require('../assets/agent-foundations-workflow.js');
const memory=require('../assets/agent-foundations-memory.js'),memoryData=require('../assets/agent-foundations-memory-data.js');
test('educational BPE uses actual merge IDs and cross-language independent expected counts',()=>{
 assert.deepEqual(memory.encode('aaaa',[[97,97],[256,256]]),[257]);
 for(const [mode,count,ok] of [['recent',221,false],['retrieval',238,true],['summary',125,true]]){
  const r=memory.assemble(mode,260,memoryData);assert.equal(r.input_tokens_education,count);assert.equal(r.constraints_retained,ok);
 }
 assert.equal(memory.assemble('omit_shipping',260,memoryData).constraints_retained,false);
 assert.equal(memory.assemble('stale_budget',260,memoryData).constraints_retained,false);
 assert.throws(()=>memory.assemble('recent','',memoryData));
 assert.throws(()=>memory.assemble('recent','Infinity',memoryData));
 for(const strategy of ['recent','retrieval','summary','omit_shipping','stale_budget']){
  assert.throws(()=>memory.assemble(strategy,'1',memoryData),/空消息/);
  assert.equal(memory.assemble(strategy,'2',memoryData).input_tokens_education,2);
 }
});
test('visible request and quote coverage govern the decision independently of constraint retention',()=>{
 const absent=memory.assemble('summary',90,memoryData),empty=memory.assemble('retrieval',200,memoryData);
 assert.equal(absent.constraints_retained,true);assert.equal(empty.constraints_retained,true);
 assert.deepEqual(absent.answer,{status:'need_info',missing:['current_request']});
 assert.deepEqual(empty.selected_ids,['m1','m2','m5','m8']);assert.equal(empty.input_tokens_education,195);
 assert.deepEqual(empty.answer,{status:'need_info',missing:['quote_A','quote_B']});
 assert.equal(memory.assemble('summary',125,memoryData).answer.total_fen,3300);
 const low=memoryData.messages.map(m=>({...m,content:m.content.replace('3500','3200')}));
 assert.deepEqual(memory.answerFromVisible(low.filter(m=>m.id!=='m6')),{status:'need_info',missing:['quote_B']});
 assert.deepEqual(memory.answerFromVisible(low),{status:'no_feasible'});
});
test('decision exercise enforces budget before proposing another actual call',()=>{
 assert.equal(workflow.decide('stockout','1').next,'quote B');
 assert.equal(workflow.decide('stockout','0').next,'stop');
 assert.equal(workflow.decide('timeout','1').next,'retry quote A once');
 assert.throws(()=>workflow.decide('timeout',''));
 assert.throws(()=>workflow.decide('timeout','1e2'));
});
test('receipt binding rejects shuffled IDs and changed arguments, accepts reversed delivery',()=>{
 assert.equal(tools.check('reverse').accepted_count,2);
 assert.equal(tools.check('swapped').accepted_count,0);
 assert.equal(tools.check('tampered').accepted_count,1);
 assert.equal(tools.check('tampered').batch_observations,0);
});
test('fusion is rank-based and reranking never invents missing evidence',()=>{
 assert.ok(Math.abs(rag.fusion(['a','b'],['b','a'])[0][1]-(1/61+1/62))<1e-12);
 assert.equal(rag.inspect('missing').can_answer,false);
 assert.equal(rag.inspect('present').can_answer,true);
 assert.deepEqual(rag.inspect('present').reading,{top1:false,top2_all:true,top2_rerank_read1:true});
 assert.deepEqual(rag.inspect('missing').reading,{top1:false,top2_all:false,top2_rerank_read1:false});
 assert.deepEqual(new Set(rag.inspect('missing').initial),new Set(rag.inspect('missing').reranked));
});
test('ambiguous or unsupported text cannot silently select another task',()=>{
 assert.throws(()=>app.parse('QH01 QH02 2本'));
 assert.throws(()=>app.parse('QH01 2本和3本'));
 assert.equal(app.parse('AQH02 2本').book_id,'UNKNOWN');
 assert.equal(app.parse('QH02A 2本').book_id,'UNKNOWN');
 assert.equal(app.parse('QH02a 2本').book_id,'UNKNOWN');
 assert.equal(app.parse('QH023 2本').book_id,'UNKNOWN');
});

test('a recognized numeric suffix cannot authorize a partial quote',()=>{
 for(const text of ['QH02 三本，另加 2 本','QH02 2本再加一册','QH02 2本含运费']){
  assert.equal(app.propose(text).candidate.status,'need_info');
  assert.equal(app.propose(text).candidate.total_fen,null);
 }
});

test('the request can be displaced while every constraint survives',()=>{
 for(const [budget,count,present] of [[90,86,false],[125,125,true]]){
  const result=memory.assemble('summary',budget,memoryData);
  assert.deepEqual([result.input_tokens_education,result.request_present,result.constraints_retained],[count,present,true]);
 }
});
