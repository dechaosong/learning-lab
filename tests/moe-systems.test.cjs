const test=require('node:test'),assert=require('node:assert/strict'),{ledger,combine,parameterLedger}=require('../assets/moe-systems.js'),{cases}=require('../assets/moe-systems-ledger-v2.js');
const fs=require('node:fs'),crypto=require('node:crypto');
test('张量形状账本不计不存在的bias，部署复制与实际CPU分开',()=>{
 for(const c of cases){
  const p=parameterLedger(c);
  assert.equal(c.parameter_shapes.router.bias,null);
  assert.deepEqual([p.router,p.total,p.epTotal,p.fullTotal],[8,76,84,152]);
  assert.deepEqual(p.experts,[17,17,17,17]);assert.deepEqual(p.epPerDevice,[42,42]);
  assert.deepEqual(p.selectedPerToken,[42,42,42,42]);
  assert.deepEqual(p.executedPerToken,c.policy==='drop'?[42,42,25,25]:[42,42,42,42]);
  assert.equal(c.logical_parameters.total,p.total);assert.equal(c.physical_parameter_slots.EP_two_devices_router_replicated,p.epTotal);
  assert.deepEqual(c.active_parameters.executed_per_token,p.executedPerToken);
 }
});
test('新六场景与原实验非参数结果逐项相同，原快照保持',()=>{
 const old=require('../assets/moe-systems-evidence.js');
 const bytes=fs.readFileSync(require.resolve('../assets/moe-systems-evidence.js'));
 assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),'45bfffaf544944cbfb3289aa53c53015fdd16fe50434ec4796d727560ea566fb');
 assert.deepEqual({cases},JSON.parse(fs.readFileSync(require.resolve('../labs/architecture_variants/evidence/moe-ledger-v2.json'))));
 assert.equal(cases.length,old.cases.length);
 for(let i=0;i<cases.length;i++)for(const [key,value] of Object.entries(old.cases[i]))if(!['logical_parameters','physical_parameter_slots','torch'].includes(key))assert.deepEqual(cases[i][key],value,key);
});
test('参数题与当前模型一致，旧92答案不会继续通过',()=>{
 const html=fs.readFileSync(require.resolve('../moe-systems.html'),'utf8'),form=html.match(/<form[^>]*id="moes-q2"[^>]*>/)[0];
 const answer=Number(form.match(/data-answer="([^"]+)"/)[1]);assert.equal(answer,84);
 const {checkNumber}=require('../assets/lesson.js');assert.equal(checkNumber('84',answer).correct,true);assert.equal(checkNumber('92',answer).correct,false);
 assert.match(html,/src="assets\/moe-systems-ledger-v2.js/);assert.doesNotMatch(html,/src="assets\/moe-systems-evidence.js/);
 assert.match(html,/没有\s*bias/);assert.match(html,/两设备部署的参数槽/);assert.match(html,/当前\s*CPU\s*脚本只创建一份\s*76\s*个权重元素/);
});
test('两放置同输出，重复发送与元数据独立核对',()=>{assert.deepEqual(combine(cases[0].packets),combine(cases[3].packets));assert.deepEqual(ledger(cases[0].routes),{remoteBranches:6,uniqueInputs:4,dispatchPayload:48,dispatchMetadata:72,combinePayload:48,combineMetadata:48,total:216,deduplicatedInputPayload:32});assert.equal(ledger(cases[3].routes).total,144);});
test('每token gate归一；拥塞掉支路不重新归一',()=>{for(const c of cases){for(let t=0;t<4;t++)assert.ok(Math.abs(c.routes.filter(b=>b.token===t).reduce((s,b)=>s+b.gate,0)-1)<1e-15);assert.equal(ledger(c.routes).total,c.traffic.total_bytes);}assert.notDeepEqual(combine(cases[2].packets),combine(cases[0].packets));});
test('合并独立手算',()=>{assert.deepEqual(combine([{token:2,gate:.25,expert_output:[4,8]},{token:2,gate:.75,expert_output:[0,4]}]),[[0,0],[0,0],[1,5],[0,0]]);});

test('同接纳规则参考吻合仍可有不同策略输出', () => {
  const {policyDifference} = require('../assets/moe-systems.js');
  const diff = policyDifference(cases, 'clustered');
  assert.equal(diff.token, 3);
  assert.equal(diff.component, 1);
  assert.ok(Math.abs(diff.error - 0.6528521442426766) < 1e-12);
});
