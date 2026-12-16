'use strict';
const test=require('node:test'),assert=require('node:assert/strict');const core=require('../assets/text-recommendation.js');require('../assets/text-recommendation-evidence.js');const d=globalThis.TextRecommendationEvidence;
const fs=require('node:fs'),path=require('node:path');
test('browser encoding evidence is the unchanged saved aggregate report',()=>{const saved=JSON.parse(fs.readFileSync(path.join(__dirname,'../labs/text_recommendation/evidence/report.json'),'utf8'));assert.deepEqual(d.encoding,saved);});
test('full and cold-target denominators stay visible alongside a worse text result',()=>{const all=core.slice(d.encoding,'all');assert.equal(all.length,8);assert.equal(all[0].queries_with_positives,43);assert.equal(all[0].queries_without_positives,77);assert.equal(all[0].positive_denominator,953);assert(all[0].macro_recall>all[2].macro_recall);const cold=core.slice(d.encoding,'no_train_positive');assert.equal(cold[0].positive_denominator,160);assert.equal(cold[2].hits,3);assert.throws(()=>core.slice(d.encoding,'unknown'));});
test('saved user slices retain all users, empty denominators and weighted aggregate identity',()=>{
const withHistory=core.slice(d.encoding,'has_train_history','user'),withoutHistory=core.slice(d.encoding,'no_train_history','user'),all=core.slice(d.encoding,'all');
assert.equal(withHistory.length,8);assert.equal(withoutHistory.length,8);
for(const aggregate of all){const a=withHistory.find(x=>x.method===aggregate.method),b=withoutHistory.find(x=>x.method===aggregate.method);
assert.deepEqual([a.queries_total,a.queries_with_positives,a.queries_without_positives,a.positive_denominator],[28,10,18,128]);
assert.deepEqual([b.queries_total,b.queries_with_positives,b.queries_without_positives,b.positive_denominator],[92,33,59,825]);
for(const key of ['queries_total','queries_with_positives','queries_without_positives','positive_denominator','hits'])assert.equal(a[key]+b[key],aggregate[key]);
for(const key of ['macro_recall','macro_ndcg'])assert(Math.abs((a[key]*10+b[key]*33)/43-aggregate[key])<1e-12);
assert(Math.abs((a.hits+b.hits)/(a.positive_denominator+b.positive_denominator)-aggregate.micro_recall)<1e-12);
}
});
test('real history comparison preserves the worse text result and cold-user popular fallback',()=>{
const original=JSON.stringify(d.encoding),warm=core.comparison(d.encoding,'has_train_history','user'),cold=core.comparison(d.encoding,'no_train_history','user');
const text=warm.find(x=>x.method==='text'),popular=warm.find(x=>x.method==='popularity');
assert.equal(text.macro_recall,.03693853427895981);assert.equal(popular.macro_recall,.0934853857726198);
assert(Math.abs(text.delta_macro_recall-(-.05654685149365999))<1e-12);assert(text.delta_macro_ndcg<0);
const fallback=d.encoding.test_user_slices.popularity.no_train_history;
for(const row of cold){assert.equal(row.delta_macro_recall,0);assert.equal(row.delta_macro_ndcg,0);assert.deepEqual(d.encoding.test_user_slices[row.method].no_train_history,fallback);}
assert.equal(JSON.stringify(d.encoding),original);
});
test('evaluation dimensions cannot fabricate a user by item intersection and null stays undefined',()=>{
assert.throws(()=>core.slice(d.encoding,'no_train_positive','user'));
assert.throws(()=>core.slice(d.encoding,'has_train_history','item'));
assert.throws(()=>core.slice(d.encoding,'all','user-item'));
const missing={test:{popularity:{all:{macro_recall:null,macro_ndcg:null}},text:{all:{macro_recall:null,macro_ndcg:null}}}};
for(const row of core.comparison(missing,'all')){assert.equal(row.delta_macro_recall,null);assert.equal(row.delta_macro_ndcg,null);}
});
test('real LLM position changes remain distinct from host guaranteed validity',()=>{const a=core.order(d.rerank,0),b=core.order(d.rerank,3);assert.equal(a.ranking[0],'B');assert.equal(b.ranking[0],'H');assert(a.allowed_mass<1);assert(Math.abs(a.conditional_probs.reduce((s,x)=>s+x,0)-1)<1e-12);assert.equal(d.rerank.summary.free_json.valid,0);assert.equal(d.rerank.summary.free_json.runs,12);assert.equal(a.audit.fact_rate,null);assert.throws(()=>core.order(d.rerank,9));});
test('F.09 and F.10 pages honestly document cold-item 0.0 artifact and 96-token truncation split',()=>{
 const f09=fs.readFileSync(path.join(__dirname,'../text-recommendation-lab.html'),'utf8');
 const f10=fs.readFileSync(path.join(__dirname,'../llm-reranking-lab.html'),'utf8');
 const runPy=fs.readFileSync(path.join(__dirname,'../labs/text_recommendation/run.py'),'utf8');
 assert.match(f09,/冷物品 0\.0 分假象/);assert.match(f09,/-inf/);
 assert.match(f10,/9\/12/);assert.match(f10,/max_new_tokens=96/);assert.match(f10,/3\/12/);
 assert.match(runPy,/scores\[:,~train\.any\(0\)\]=-np\.inf/);
 assert.match(runPy,/rebuilt\[:,item_counts==0\]=-np\.inf/);
});
