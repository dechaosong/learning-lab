'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const D=require('../assets/training-data.js'),Lesson=require('../assets/lesson.js');
const base=D.pipeline(D.defaultCorpus),initial=JSON.stringify(D.defaults);
for(const w of [1,0.1,1e-8,Number.MIN_VALUE]){
 const weights={web:4*w,book:w,code:w};
 assert.deepEqual(D.pipeline(D.defaultCorpus,{weights,draws:2}).quotas,{web:2,book:0,code:0});
}
assert.deepEqual(D.allocate(base.pool,{web:3.9999999999999996,book:1,code:1},2),{web:1,book:1,code:0});
assert.equal(base.raw.length,9);assert.equal(base.cleaned.length,8);
assert.deepEqual(base.pool.map(d=>d.id),['w1','w2','b1','b2','c1','c2']);
assert.deepEqual(base.sample.map(d=>d.id),['w1','w2','w1','w2','w1','w2','b1','b2','b1','c1','c2','c1']);
assert.equal(base.tokens,54);assert.equal(base.uniqueRecords,6);assert.equal(base.uniqueContents,6);assert.equal(base.coverage,1);
assert.deepEqual(base.sourceStats.map(s=>[s.draws,s.tokens]),[[6,24],[3,16],[3,14]]);
assert.deepEqual(base.contaminated,[]);assert.equal(base.contaminationRate,0);
assert.equal(new Map(base.frequencies).get('sum'),3);assert.equal(new Map(base.frequencies).get('今天'),1);
assert.equal(D.pipeline(D.defaultCorpus,{draws:24}).tokens,108);
assert.equal(D.pipeline(D.defaultCorpus,{draws:24}).uniqueRecords,6);
const near=D.pipeline(D.defaultCorpus,{dedup:'near'});assert.equal(near.tokens,53);assert.equal(near.pool.length,5);assert.ok(near.removed.some(d=>d.id==='b2'));
// Independent multiset reference: concatenate literal expected sampled strings, count all whitespace words.
const reference=['猫 坐 在 窗边','狗 跑 向 草地','猫 坐 在 窗边','狗 跑 向 草地','猫 坐 在 窗边','狗 跑 向 草地','故事 从 一个 问题 开始','故事 从 一个 问题 开始 今天','故事 从 一个 问题 开始','sum = a + b','print ( sum )','sum = a + b'];
const counts={};for(const sentence of reference)for(const word of sentence.split(' '))counts[word]=(counts[word]||0)+1;
assert.deepEqual(Object.fromEntries(base.frequencies),counts);
assert.equal(D.jaccard('甲 乙 丙 丁','甲 乙 丙 戊'),.5);assert.equal(D.jaccard('故事 从 一个 问题 开始','故事 从 一个 问题 开始 今天'),.8);
assert.equal(D.jaccard('a a a','a a'),1);assert.equal(D.jaccard('',''),0);assert.equal(D.jaccard('a','a'),1);assert.equal(D.jaccard('a','b'),0);
assert.equal(D.normalize(' Ａ　b\n c '),'A b c');assert.deepEqual(D.tokenize('猫坐在窗边'),['猫坐在窗边']);assert.deepEqual(D.tokenize(' \t\n '),[]);
assert.equal(D.same({text:'A B'},{text:'a b'},'exact'),false);
const duplicate=D.defaultCorpus+'\ncopy1|web|2025-01-03|cats|train|猫 坐 在 窗边';
assert.equal(D.pipeline(duplicate).pool.length,6);
const repeated=D.pipeline(duplicate,{dedup:'none'});assert.equal(repeated.pool.length,7);assert.equal(repeated.tokens,54);assert.equal(repeated.uniqueRecords,7);assert.equal(repeated.uniqueContents,6);
const leak=D.defaultCorpus+'\nleak1|book|2025-01-31|changed|train|月亮 升起 城市 安静';
assert.equal(D.pipeline(leak).pool.length,6);assert.equal(D.pipeline(leak).contaminationRate,0);
const dirty=D.pipeline(leak,{isolate:false});assert.deepEqual(dirty.contaminated,['v1']);assert.equal(dirty.contaminationRate,1);assert.deepEqual(dirty.exposed,['v1']);assert.deepEqual(dirty.future,['f1']);
assert.equal(D.pipeline(leak,{isolate:false,draws:0}).contaminationRate,1);assert.equal(D.pipeline(leak,{isolate:false,draws:0}).exposureRate,0);
const group='a|web|2025-01-01|family|train|old independent\nb|book|2025-02-01|family|valid|new different';
assert.equal(D.pipeline(group).pool.length,0);assert.equal(D.pipeline(group,{isolate:false}).contaminationRate,1);
// Removing a duplicate bridge must not erase the surviving record's validation provenance.
const bridge='a|web|2025-01-01|A|train|old words\nb|book|2025-01-01|B|train|old words\nv|book|2025-01-01|B|valid|new distinct';
for(const dedup of ['none','exact','near']){
 const r=D.pipeline(bridge,{isolate:false,dedup});
 assert.deepEqual(r.contaminated,['v']);assert.deepEqual(r.exposed,['v']);
 assert.equal(r.contaminationRate,1);assert.equal(r.exposureRate,1);
 assert.equal(D.pipeline(bridge,{isolate:true,dedup}).pool.length,0);
 const zero=D.pipeline(bridge,{isolate:false,dedup,draws:0});
 assert.equal(zero.contaminationRate,1);assert.equal(zero.exposureRate,0);
}
assert.deepEqual(D.pipeline(bridge,{isolate:false,dedup:'exact'}).pool.map(d=>d.id),['a']);
const future='a|web|2025-01-01|family|train|old independent\nb|book|2025-02-01|family|train|new different';
assert.equal(D.pipeline(future).pool.length,0);assert.equal(D.pipeline(future,{cutoff:'2025-02-01'}).pool.length,2);
// Transitive isolation: a~b, b~c, a!~c, so validation c must still exclude a.
const chain='a|web|2025-01-01|a|train|a b c d e f\nb|web|2025-01-01|b|train|b c d e f g\nc|web|2025-01-01|c|valid|c d e f g h';
assert.equal(D.jaccard('a b c d e','b c d e f'),.6); // At threshold, inclusive.
assert.ok(D.jaccard('a b c d e f','b c d e f g')>=.6);
assert.ok(D.jaccard('b c d e f g','c d e f g h')>=.6);
assert.ok(D.jaccard('a b c d e f','c d e f g h')<.6);
assert.equal(D.pipeline(chain).pool.length,0);
const greedy=chain.replace('|valid|','|train|');
assert.equal(D.pipeline(greedy,{dedup:'near'}).pool.length,2);
const order=greedy.split('\n');
assert.equal(D.pipeline([order[1],order[0],order[2]].join('\n'),{dedup:'near'}).pool.length,1);
const empty=D.pipeline('');assert.equal(empty.tokens,0);assert.equal(empty.coverage,null);assert.equal(empty.contaminationRate,null);
assert.equal(D.pipeline('x|web|2025-01-01|x|train|').pool.length,0);
const noClean=D.pipeline('x|web|2025-01-01|x|train|',{clean:false});assert.equal(noClean.pool.length,1);assert.equal(noClean.tokens,0);
const spacedBody='  Ａ   b\t  ',spaced=' x | web | 2025-01-01 | g | train |'+spacedBody;
assert.equal(D.parse(spaced)[0].text,spacedBody);assert.equal(D.parse(spaced)[0].id,'x');
assert.equal(D.pipeline(spaced,{clean:false}).pool[0].text,spacedBody);
assert.equal(D.pipeline(spaced,{clean:true}).pool[0].text,'A b');
assert.equal(D.pipeline(spaced,{clean:true}).raw[0].text,spacedBody);
assert.equal(D.pipeline('x|web|2025-01-01|g|train|   ',{clean:false}).pool[0].text,'   ');
assert.equal(D.pipeline('x|web|2025-01-01|g|train|   ',{clean:true}).pool.length,0);
assert.throws(()=>D.parse('x|web|2025-01-01|g|train|'+' '.repeat(601)),/600/);
assert.equal(D.pipeline(D.defaultCorpus,{clean:false}).pool.length,7);
for(const draws of [0,1,2,5,12,199,200])for(const weights of [{web:2,book:1,code:1},{web:0,book:0,code:0},{web:1,book:0,code:0},{web:.1,book:.7,code:.2}]){
 const r=D.pipeline(D.defaultCorpus,{draws,weights});const total=Object.values(weights).reduce((a,b)=>a+b,0);
 assert.equal(r.sample.length,total?draws:0);
 assert.equal(r.tokens,r.sample.reduce((n,d)=>n+d.text.trim().split(/\s+/).length,0));
 assert.equal(r.tokens,r.frequencies.reduce((n,p)=>n+p[1],0));
 for(const s of D.sources)if(!weights[s])assert.equal(r.quotas[s],0);
}
assert.deepEqual(D.pipeline(D.defaultCorpus,{draws:5}).quotas,{web:3,book:1,code:1});
assert.deepEqual(D.pipeline(D.defaultCorpus,{draws:2,weights:{web:1,book:1,code:1}}).quotas,{web:1,book:1,code:0});
assert.deepEqual(D.pipeline('a|book|2025-01-01|a|train|two tokens',{weights:{web:100,book:1,code:100}}).quotas,{web:0,book:12,code:0});
for(const bad of [{draws:-1},{draws:201},{draws:1.2},{draws:NaN},{weights:{web:Infinity}},{weights:{book:-1}},{weights:{code:101}},{dedup:'bad'},{clean:'true'},{isolate:null},{cutoff:'2025-02-30'}])assert.throws(()=>D.pipeline(D.defaultCorpus,bad));
for(const bad of ['a|web|2025-01-01|a|train','a|unknown|2025-01-01|a|train|x y','a|web|2025-02-29|a|train|x y','a|web|2025-01-01||train|x y','a|web|2025-01-01|a|test|x y','a|web|2025-01-01|a|train|x y\na|web|2025-01-01|a|train|x y'])assert.throws(()=>D.parse(bad));
assert.equal(D.dateValid('2024-02-29'),true);assert.equal(D.dateValid('2025-02-29'),false);
assert.throws(()=>D.parse('x'.repeat(30001)));assert.throws(()=>D.parse(Array.from({length:81},(_,i)=>'x'+i+'|web|2025-01-01|x|train|a b').join('\n')));
assert.equal(JSON.stringify(D.defaults),initial);
for(const answer of [20,3,.5,.75]){for(const bad of ['', ' ', 'abc','Infinity'])assert.equal(Lesson.checkNumber(bad,answer).correct,false);assert.equal(Lesson.checkNumber(String(answer),answer).correct,true);assert.equal(Lesson.checkNumber(String(answer+1),answer).correct,false);}
const html=fs.readFileSync(path.join(__dirname,'../training-data.html'),'utf8'),js=fs.readFileSync(path.join(__dirname,'../assets/training-data.js'),'utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
for(const m of html.matchAll(/\bfor="([^"]+)"/g))assert.ok(ids.includes(m[1]),m[1]);
for(const m of js.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),m[1]);
assert.equal((html.match(/class="(?:numeric|choice)-exercise"/g)||[]).length,6);
for(const m of html.matchAll(/(?:href|src)="([^"#]+)"/g))if(!m[1].includes(':'))assert.ok(fs.existsSync(path.join(__dirname,'..',m[1].split(/[?#]/)[0])),m[1]);
console.log('training-data: independent counts, exact/near dedup, group/time/validation isolation, weighted allocation, zero/empty/invalid input, six exercises and local links passed');
console.log(JSON.stringify({defaultTokens:base.tokens,defaultUnique:base.uniqueRecords,nearTokens:near.tokens,leakRate:dirty.contaminationRate,sourceTokenCounts:base.sourceStats.map(s=>s.tokens)}));
