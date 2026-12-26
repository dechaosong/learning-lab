const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {ledger,snapshot}=require('../assets/model-config-architecture.js');
test('browser snapshot exactly matches pinned local config and provenance hash',()=>{const raw=fs.readFileSync(path.join(__dirname,'../labs/model_config/config.json'));assert.deepEqual(snapshot.config,JSON.parse(raw));assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),snapshot.provenance.local_config_sha256);assert.match(snapshot.provenance.revision,/^[a-f0-9]{40}$/);});
test('independent fixed official parameter reference and KV arithmetic',()=>{const r=ledger();assert.equal(r.total,494032768);assert.equal(r.perLayer,14912384);assert.equal(r.cacheBytes,'1572864');assert.equal(r.d,64);assert.equal(r.group,7);assert.deepEqual(r.q,[1,14,128,64]);assert.deepEqual(r.kv,[1,2,128,64]);});
test('tying removes exactly one V by D parameter matrix; batch changes no weights',()=>{const r=ledger(),u=ledger({...snapshot.config,tie_word_embeddings:false});assert.equal(u.total-r.total,151936*896);assert.equal(ledger(undefined,{batch:2}).total,r.total);assert.equal(BigInt(ledger(undefined,{batch:2}).cacheBytes),2n*BigInt(r.cacheBytes));});
test('MHA cache ratio is query heads over KV heads, not parameter ratio',()=>{const r=ledger(),m=ledger({...snapshot.config,num_key_value_heads:14});assert.equal(BigInt(m.cacheBytes),7n*BigInt(r.cacheBytes));assert.notEqual(m.total,7*r.total);});
test('invalid shapes and unsafe counts fail before displaying a number',()=>{assert.throws(()=>ledger({...snapshot.config,num_key_value_heads:3}),RangeError);assert.throws(()=>ledger(undefined,{tokens:0}),RangeError);assert.throws(()=>ledger(undefined,{tokens:32769}),RangeError);assert.throws(()=>ledger(undefined,{batch:NaN}),RangeError);});
test('B=2, T=16 MQA changes only K/V projections and halves cache',()=>{
  const options={batch:2,tokens:16};
  const base=ledger(snapshot.config,options),mqa=ledger({...snapshot.config,num_key_value_heads:1},options);
  assert.equal(base.cacheBytes,'393216');
  assert.equal(mqa.cacheBytes,'196608');
  assert.deepEqual(mqa.kv,[2,1,16,64]);
  assert.equal(mqa.total,491277184);
  assert.equal(base.total-mqa.total,24*2*(896+1)*64);
});
