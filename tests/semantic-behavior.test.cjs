'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const A=require('../assets/semantic-behavior.js'),L=require('../assets/lesson.js');let passed=0;
const near=(a,b,eps=1e-12)=>assert(Math.abs(a-b)<=eps,`${a} != ${b}`),test=(name,fn)=>{fn();passed++;console.log('PASS '+name);};
const I=1+1/Math.log2(3),R=1/Math.log2(3)/I,normal=A.run();
test('snapshot identity, fixed request, candidate and independent purchase labels',()=>{
 assert.equal(normal.version,'qinghe-semantic-behavior-v1');assert.equal(normal.request.user,'u0');assert.equal(normal.request.at,40);assert.deepEqual(normal.pool,['B','C','D','E','G','H']);assert.deepEqual(normal.outcome.labels,{C:1,D:1});assert.equal(normal.outcome.end,50);assert(normal.valid);assert.equal(A.ITEMS.length,8);assert.equal(A.SAVES.length,18);assert.equal(normal.fit.n,8);assert.equal(normal.fit.vocabulary.length,15);
 assert.deepEqual(normal.outcome.purchases,[{id:'buyC',item:'C',at:44,visible:44},{id:'buyD',item:'D',at:48,visible:50}]);
});
test('as-of event AND visible times exclude late and future data',()=>{
 const s=normal.snapshot;assert.equal(s.accepted.length,16);assert.deepEqual(s.historyItems,['A','F']);assert.equal(s.audit.find(e=>e.id==='late').included,false);assert.deepEqual(s.audit.find(e=>e.id==='late').reasons,['可见时刻晚于40']);assert.deepEqual(s.audit.find(e=>e.id==='future').reasons,['事件晚于40','可见时刻晚于40']);assert(s.accepted.every(e=>e.at<=40&&e.visible<=40));
 assert.equal(s.matrix.E[0],0);assert.equal(s.matrix.G[0],0);assert.equal(s.matrix.C[0],0);assert.equal(s.matrix.D[0],0);
});
test('independent full binary matrix reference and unique item history',()=>{
 const expected={A:[1,1,1,0,0],B:[0,0,0,1,1],C:[0,1,1,0,0],D:[0,1,1,0,0],E:[0,0,0,1,1],F:[1,1,1,0,0],G:[0,0,0,1,0],H:[0,0,0,0,0]};assert.deepEqual(normal.snapshot.matrix,expected);assert.deepEqual(normal.queries.behavior,[1,1,1,0,0]);assert.equal(normal.snapshot.accepted.filter(e=>e.user==='u0').length,3);assert.equal(normal.snapshot.historyItems.length,2);
 for(const row of normal.rows){const b=expected[row.id],dot=b[0]+b[1]+b[2],nb=Math.sqrt(b.reduce((s,x)=>s+x*x,0)),v=nb?dot/Math.sqrt(3)/nb:null;v===null?assert.equal(row.behavior,null):near(row.behavior,v);}
});
test('independent TF-IDF term counts, DF, IDF, all item vectors and profile',()=>{
 const docs=['星空 入门 散步','星空 理论 推导','观星 轻读 夜行','植物 轻读 漫步','花草 理论 推导','花草 入门 散步','代码 算法 实践','观星 轻读 口袋'].map(s=>s.split(' '));
 const vocabulary=[...new Set(docs.flat())].sort();assert.deepEqual(normal.fit.vocabulary,vocabulary);
 const weights=vocabulary.map(w=>{const df=docs.reduce((s,d)=>s+Number(d.includes(w)),0);return {df,idf:Math.log(9/(1+df))+1};});
 weights.forEach((w,j)=>{assert.equal(normal.fit.df[j],w.df);near(normal.fit.idf[j],w.idf);});
 docs.forEach((d,i)=>{const vector=vocabulary.map((w,j)=>d.reduce((s,t)=>s+Number(w===t),0)*weights[j].idf);vector.forEach((v,j)=>near(normal.itemText[A.ITEMS[i].id].lexical[j],v));});
 vocabulary.forEach((w,j)=>near(normal.queries.lexical[j],((docs[0].includes(w)?1:0)+(docs[5].includes(w)?1:0))/2*weights[j].idf));
 near(normal.rows.find(x=>x.id==='B').lexical,1/Math.sqrt(30));near(normal.rows.find(x=>x.id==='E').lexical,1/Math.sqrt(30));normal.rows.filter(x=>!['B','E'].includes(x.id)).forEach(x=>near(x.lexical,0));
});
test('TF-IDF is frequency based and ignores out-of-vocabulary query terms',()=>{
 const fit=A.fitTfidf(['a a b','b c']);assert.deepEqual(fit.vocabulary,['a','b','c']);assert.deepEqual(fit.df,[1,2,1]);const x=A.tfidf('a a unseen',fit);near(x[0],2*(1+Math.log(3/2)));near(x[1],0);near(x[2],0);assert.deepEqual(A.tokens('  a\n b\t a  '),['a','b','a']);assert.deepEqual(A.tokens(''),[]);
});
test('manual topic encoder averages all tokens, supports declared synonyms only',()=>{
 assert.deepEqual(A.encodeTeacher('星空 入门 散步').vector,[1/3,0,0]);assert.deepEqual(A.encodeTeacher('观星 轻读 夜行').vector,[1/3,0,0]);assert.deepEqual(A.encodeTeacher('代码 算法 实践').vector,[0,0,2/3]);assert.deepEqual(A.encodeTeacher('未知').vector,[0,0,0]);assert.equal(A.encodeTeacher('未知').terms[0].source,'表外词→零');assert.equal(A.encodeTeacher('不 星空').vector[0],.5);near(A.cosine(A.encodeTeacher('不 星空').vector,A.encodeTeacher('星空').vector).value,1);
 assert.deepEqual(normal.queries.teacher,[1/6,1/6,0]);normal.rows.filter(x=>x.id!=='G').forEach(x=>near(x.teacher,1/Math.sqrt(2)));near(normal.rows.find(x=>x.id==='G').teacher,0);
});
test('normal summary claims have real provenance and no inferred future interest',()=>{
 const s=normal.summary;assert.deepEqual(s.vector,[.5,.5,0]);assert.equal(s.text,'星空 花草');s.aggregate.forEach((x,i)=>near(x,i===2?0:5/18));assert.deepEqual(s.evidence.map(e=>e.source),['history:A','history:F','explicit:q0']);assert.deepEqual(s.claims[0].sources,['history:A','explicit:q0']);assert.deepEqual(s.claims[1].sources,['history:F','explicit:q0']);assert(s.evidence.every(e=>e.at<=40&&e.visible<=40));assert(s.valid);assert.deepEqual(s.omitted,[]);
});
test('opposing neighbors: topic-close versus same audience with different words',()=>{
 const b=normal.neighbors.find(x=>x.id==='B'),c=normal.neighbors.find(x=>x.id==='C');near(b.teacher,1);near(b.behavior,0);near(b.lexical,1/3);near(c.lexical,0);near(c.teacher,1);near(c.behavior,Math.sqrt(2/3));assert.equal(normal.neighbors.find(x=>x.id==='H').behavior,null);
});
test('independent default scores, orders and full ablation results',()=>{
 const rows=Object.fromEntries(normal.rows.map(x=>[x.id,x]));near(rows.C.fusion,(1/Math.sqrt(2)+Math.sqrt(2/3))/2);near(rows.D.fusion,rows.C.fusion);near(rows.B.fusion,1/(2*Math.sqrt(2)));near(rows.E.fusion,rows.B.fusion);near(rows.H.fusion,1/Math.sqrt(2));near(rows.G.fusion,0);
 assert.deepEqual(normal.orders,{lexical:['B','E','C','D','G','H'],teacher:['B','C','D','E','H','G'],summary:['B','C','D','E','H','G'],behavior:['C','D','B','E','G','H'],fusion:['C','D','H','B','E','G'],withoutText:['C','D','B','E','G','H'],withoutBehavior:['B','C','D','E','H','G']});
 for(const [key,recall,ndcg]of [['lexical',0,0],['teacher',.5,R],['summary',.5,R],['behavior',1,1],['fusion',1,1],['withoutText',1,1],['withoutBehavior',.5,R]]){const s=normal.scores[key];assert.equal(s.positives,2);near(s.recall,recall);near(s.ndcg,ndcg);near(s.idcg,I);}
});
test('missing behavior stays null, renormalization is explicit and zero weight stays off',()=>{
 const h=normal.rows.find(x=>x.id==='H');assert.equal(h.behavior,null);assert.equal(h.mix.textWeight,1);assert.equal(h.mix.behaviorWeight,0);assert(h.mix.reason.includes('重归一'));
 assert.equal(A.mix(.8,null,0).score,null);near(A.mix(.8,null,.3).score,.8);near(A.mix(null,.7,0).score,.7);assert.equal(A.mix(null,.7,1).score,null);assert.equal(A.mix(null,null,.5).score,null);near(A.mix(0,0,.5).score,0);near(A.mix(.2,.8,.25).score,.65);
});
test('exact ablation endpoints preserve rankings for every text route and history condition',()=>{
 for(const text of ['lexical','teacher','summary'])for(const history of ['known','hidden']){const b=A.run({text,history,alpha:0}),t=A.run({text,history,alpha:1});assert.deepEqual(b.orders.fusion,b.orders.behavior);assert.deepEqual(b.scores.fusion,b.scores.withoutText);assert.deepEqual(t.orders.fusion,t.orders[text]);assert.deepEqual(t.scores.fusion,t.scores.withoutBehavior);assert.equal(b.rows.find(x=>x.id==='H').fusion,null);}
});
test('compressing summary actually loses nature and changes scores and ranking',()=>{
 const r=A.run({summary:'one'});assert(r.valid);assert.deepEqual(r.summary.vector,[1,0,0]);assert.deepEqual(r.summary.omitted,['自然']);assert.deepEqual(r.orders.fusion,['H','C','B','D','E','G']);near(r.rows.find(x=>x.id==='H').fusion,1);near(r.rows.find(x=>x.id==='C').fusion,(1+Math.sqrt(2/3))/2);near(r.scores.fusion.recall,.5);near(r.scores.fusion.ndcg,R);assert.deepEqual(r.snapshot,normal.snapshot);assert.deepEqual(r.orders.behavior,normal.orders.behavior);
});
test('future summary fault changes actual source, vector and ranking but never matrix',()=>{
 const r=A.run({summary:'future'});assert(!r.valid);assert(!r.summary.valid);assert.deepEqual(r.summary.vector,[0,0,1]);assert.equal(r.summary.claims[0].at,45);assert.equal(r.summary.claims[0].visible,46);assert(r.summary.claims[0].sources[0].includes('future'));assert.deepEqual(r.orders.fusion,['G','C','D','B','E','H']);near(r.rows.find(x=>x.id==='G').fusion,.5);near(r.scores.fusion.recall,.5);near(r.scores.fusion.ndcg,R);assert.deepEqual(r.snapshot,normal.snapshot);assert.deepEqual(r.queries.behavior,normal.queries.behavior);assert.deepEqual(r.orders.behavior,normal.orders.behavior);assert.deepEqual(r.orders.lexical,normal.orders.lexical);assert.deepEqual(r.outcome,normal.outcome);
});
test('no-history condition keeps request identity, candidates, explicit input and labels',()=>{
 const r=A.run({history:'hidden'});assert(r.valid);assert.deepEqual(r.request,normal.request);assert.deepEqual(r.outcome,normal.outcome);assert.deepEqual(r.pool,normal.pool);assert.deepEqual(r.queries.behavior,[0,0,0,0,0]);assert.deepEqual(r.summary.evidence.map(x=>x.source),['explicit:q0']);assert.deepEqual(r.summary.vector,[.5,.5,0]);assert(r.rows.every(x=>x.behavior===null));assert(r.rows.every(x=>x.mix.behaviorWeight===0));assert.deepEqual(r.orders.behavior,['B','C','D','E','G','H']);assert.deepEqual(r.orders.fusion,r.orders.summary);assert.equal(r.snapshot.matrix.C[1],1);assert.equal(r.snapshot.matrix.A[0],0);near(r.scores.behavior.recall,.5); // ID fallback hit is scored, never labelled behavior knowledge.
});
test('candidate omission and empty lists preserve complete recall and IDCG denominators',()=>{
 const r=A.run({pool:'missing',k:6});assert(!r.pool.includes('D'));assert.equal(r.pool.length,5);for(const s of Object.values(r.scores)){assert.equal(s.positives,2);near(s.recall,.5);near(s.idcg,I);}near(r.scores.fusion.ndcg,1/I);
 const e=A.run({pool:'empty'});assert.deepEqual(e.pool,[]);for(const s of Object.values(e.scores)){assert.equal(s.positives,2);near(s.recall,0);near(s.dcg,0);near(s.idcg,I);near(s.ndcg,0);assert.deepEqual(s.rows,[]);}
});
test('maturity pauses metrics without changing input representations or rankings',()=>{
 const r=A.run({maturity:'open'});assert.equal(r.outcome.observed,49);assert.equal(r.scores,null);assert(!r.valid);assert.deepEqual(r.snapshot,normal.snapshot);assert.deepEqual(r.rows,normal.rows);assert.deepEqual(r.orders,normal.orders);assert.deepEqual(r.outcome.labels,normal.outcome.labels);
});
test('metric arithmetic uses actual positions, binary labels and non-shrinking ideal list',()=>{
 const s=A.metrics(['B','C','D'],{C:1,D:1},3);near(s.dcg,1/Math.log2(3)+.5);near(s.ndcg,(1/Math.log2(3)+.5)/I);assert.equal(s.positives,2);near(s.recall,1);assert.equal(s.rows.length,3);assert.equal(s.rows[0].contribution,0);assert.equal(A.metrics(['C'],{C:1,D:1},6).positives,2);near(A.metrics(['C'],{C:1,D:1},6).ndcg,1/I);const z=A.metrics(['C'],{},2);assert.equal(z.recall,null);assert.equal(z.ndcg,null);
});
test('cosine terms, zero norm and scale invariance do not fabricate similarity',()=>{
 const s=A.cosine([1,2,0],[2,1,0]);assert.deepEqual(s.products,[2,2,0]);near(s.dot,4);near(s.normA,Math.sqrt(5));near(s.value,.8);near(A.cosine([100,200,0],[.02,.01,0]).value,.8);assert.equal(A.cosine([0,0],[1,0]).value,null);assert.equal(A.cosine([0,0],[0,0]).value,null);near(A.cosine([1e-12,0],[1e-12,0]).value,1);near(A.cosine([1e-200,0],[1e-200,0]).value,1);near(A.cosine([1e6,1e6],[1e6,0]).value,1/Math.sqrt(2));assert.deepEqual(A.average([],3),[0,0,0]);
});
test('input bounds reject malformed configs, vectors and evaluation objects',()=>{
 for(const c of [null,[],false,'x',{alpha:''},{alpha:NaN},{alpha:Infinity},{alpha:-.1},{alpha:1.1},{alpha:true},{k:0},{k:7},{k:2.5},{k:'2e0'},{k:'0x2'},{unknown:1},{text:'x'},{history:'x'},{summary:'x'},{pool:'x'},{maturity:'x'}])assert.throws(()=>A.run(c),JSON.stringify(c));
 for(const v of [[],[NaN],[Infinity],[-1],[1e7],['1']])assert.throws(()=>A.cosine(v,[1]));assert.throws(()=>A.cosine([1],[1,2]));assert.throws(()=>A.average([[1,2]],3));assert.throws(()=>A.average([],0));for(const x of [[],[''],[1]])assert.throws(()=>A.fitTfidf(x));assert.throws(()=>A.tokens(null));assert.throws(()=>A.tokens('a'.repeat(10001)));
 for(const [t,b,a]of [[NaN,0,.5],[0,-1,.5],[2,0,.5],[0,Infinity,.5],[0,0,-.1],[0,0,1.1]])assert.throws(()=>A.mix(t,b,a));
 for(const [order,labels,k]of [[['C','C'],{C:1},2],[['X'],{C:1},2],[['C'],{C:2},2],[['C'],{X:1},2],[['C'],{C:NaN},2],[['C'],{},0],[['C'],{},7]])assert.throws(()=>A.metrics(order,labels,k));
});
test('all supported protocol combinations preserve bounds, candidate identity and ablations',()=>{
 for(const text of ['lexical','teacher','summary'])for(const history of ['known','hidden'])for(const summary of ['all','one','future'])for(const pool of ['full','missing','empty'])for(const alpha of [0,.5,1])for(const k of [1,2,6]){const r=A.run({text,history,summary,pool,alpha,k});for(const order of Object.values(r.orders)){assert.equal(order.length,r.pool.length);assert.deepEqual(order.slice().sort(),r.pool.slice().sort());}for(const s of Object.values(r.scores)){assert.equal(s.positives,2);assert(s.recall>=0&&s.recall<=1);assert(s.ndcg>=0&&s.ndcg<=1+1e-12);}for(const row of r.rows)for(const key of Object.keys(A.METHOD_NAMES))assert(row[key]===null||row[key]>=0&&row[key]<=1);}
});
test('state machine is sequential, bounded and invalidates before even invalid edits',()=>{
 const s=A.makeState();assert.equal(s.stage,0);assert.equal(s.result,null);for(let i=1;i<=5;i++){A.advance(s);assert.equal(s.stage,i);}A.advance(s);assert.equal(s.stage,5);A.configure(s,{alpha:0});assert.equal(s.stage,0);assert.equal(s.result,null);A.advance(s,true);assert.equal(s.stage,5);assert.deepEqual(s.result.orders.fusion,s.result.orders.behavior);assert.throws(()=>A.configure(s,{k:''}));assert.equal(s.stage,0);assert.equal(s.result,null);
});
test('public snapshots and returned objects cannot mutate later runs',()=>{
 assert(Object.isFrozen(A.ITEMS));assert(Object.isFrozen(A.ITEMS[0]));assert(Object.isFrozen(A.TEACHER['星空']));const r=A.run();r.snapshot.matrix.A[0]=999;r.fit.idf[0]=999;r.outcome.labels.C=0;r.summary.claims[0].sources.push('future');r.itemText.A.teacher[0]=999;r.request.pool.length=0;assert.deepEqual(A.run(),normal);
});
const html=fs.readFileSync(path.join(__dirname,'../semantic-behavior.html'),'utf8'),source=fs.readFileSync(path.join(__dirname,'../assets/semantic-behavior.js'),'utf8');
test('HTML lesson contract, unique IDs, eleven exercises, sources and all UI nodes',()=>{
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);assert.equal((html.match(/class="(?:numeric|choice)-exercise quiz"/g)||[]).length,11);for(const m of source.matchAll(/\$\('([^']+)'\)/g))assert(ids.includes(m[1]),m[1]);for(const id of ['sbPanel1','sbPanel2','sbPanel3','sbPanel4','sbPanel5'])assert(ids.includes(id));assert(html.includes('data-chapter="F.03"'));for(const ref of ['embeddings-representation.html','recommendation-baselines.html','collaborative-filtering.html','two-tower-retrieval.html','recommendation-comparison.html'])assert(html.includes(ref));for(const url of ['https://aclanthology.org/D19-1410/','https://arxiv.org/abs/2305.13731','https://arxiv.org/abs/2402.15623','https://arxiv.org/abs/2310.15950'])assert(html.includes(url));for(const m of html.matchAll(/(?:src|href)="(assets\/[^"?]+)(?:\?[^"\s]*)?"/g))assert(fs.existsSync(path.join(__dirname,'..',m[1])),m[1]);for(const bad of ['fetch(','localStorage','Math.random','eval(','setInterval'])assert(!source.includes(bad));
});
test('eight numeric keys match independent references; common lesson rejects blank/wrong/nonfinite',()=>{
 const answers=[...html.matchAll(/class="numeric-exercise quiz"[^>]*data-answer="([^"]+)"/g)].map(m=>Number(m[1])),expected=[(.3*.6)/.3,1+Math.log(3),1/Math.sqrt(30),1,Math.sqrt(2/3),(1/Math.sqrt(2)+Math.sqrt(2/3))/2,1/Math.sqrt(2),R];assert.equal(answers.length,8);answers.forEach((answer,i)=>{near(answer,expected[i]);assert(L.checkNumber(String(expected[i]),answer,1e-6).correct);for(const raw of ['', 'NaN','Infinity',String(answer+1)])assert(!L.checkNumber(raw,answer,1e-6).correct);});assert.deepEqual([...html.matchAll(/class="choice-exercise quiz"[^>]*data-answer="([^"]+)"/g)].map(m=>m[1]),['b','c','a']);
});
test('document guard runs without DOM and skips unrelated documents',()=>{
 const c={};vm.createContext(c);vm.runInContext(source,c);assert.equal(typeof c.SemanticBehavior.run,'function');const d={document:{getElementById:()=>null}};vm.createContext(d);vm.runInContext(source,d);assert.equal(typeof d.SemanticBehavior.run,'function');
});
test('common lesson submits all eleven exercises: correct, wrong and empty states',()=>{
 const forms=[...html.matchAll(/<form class="(numeric|choice)-exercise quiz"([^>]*)>([\s\S]*?)<\/form>/g)].map(m=>{
  const attrs=Object.fromEntries([...m[2].matchAll(/([\w-]+)="([^"]*)"/g)].map(x=>[x[1],x[2]])),out={dataset:{},classList:{toggle(){}},setAttribute(){}},input={value:''};
  return {kind:m[1],id:attrs.id,dataset:{answer:attrs['data-answer'],tolerance:attrs['data-tolerance'],explanation:attrs['data-explanation']},selected:null,input,out,append(help){this.help=help;},listeners:{},addEventListener(type,fn){this.listeners[type]=fn;},querySelector(selector){return selector==='.feedback'?out:selector==='input'?input:selector==='input[type=radio]:checked'?this.selected:null;}};
 });
 const progress={textContent:''},c={URLSearchParams,location:{search:'?preview=1'},addEventListener(){},document:{createElement:tag=>({tag,append(...children){this.children=children;}}),body:{dataset:{chapter:'F.03'}},getElementById:id=>id==='lessonProgress'?progress:null,querySelectorAll:selector=>selector==='.numeric-exercise'?forms.filter(f=>f.kind==='numeric'):selector==='.choice-exercise'?forms.filter(f=>f.kind==='choice'):[]}};vm.createContext(c);vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/lesson.js'),'utf8'),c);
 for(const f of forms){const submit=()=>f.listeners.submit({preventDefault(){}});submit();assert.equal(f.out.dataset.state,'incorrect');assert(f.out.textContent.includes(f.kind==='numeric'?'先填写':'先选择'));if(f.kind==='numeric')f.input.value=String(Number(f.dataset.answer)+1);else f.selected={value:f.dataset.answer==='a'?'b':'a',dataset:{}};submit();assert.equal(f.out.dataset.state,'incorrect');if(f.kind==='numeric')f.input.value=f.dataset.answer;else f.selected={value:f.dataset.answer,dataset:{}};submit();assert.equal(f.out.dataset.state,'correct');}
 assert(progress.textContent.includes('11 项练习已通过'));assert(progress.textContent.includes('尚未标记阅读'));
});
test('DOM transitions: stages, edits, invalids, fault, cold fallback, reset and maturity',()=>{
 const nodes={};for(const m of html.matchAll(/\bid="([^"]+)"/g))nodes[m[1]]={value:'',hidden:false,disabled:false,innerHTML:'',textContent:'',listeners:{},addEventListener(event,fn){this.listeners[event]=fn;}};nodes.sbInspect.value='C';const c={document:{getElementById:id=>nodes[id]||null}};vm.createContext(c);vm.runInContext(source,c);const click=id=>nodes[id].listeners.click(),edit=(id,value,event='input')=>{nodes[id].value=value;nodes[id].listeners[event]();};
 edit('sbHistory','hidden','change');edit('sbSummary','future','change');click('sbRun');
 assert.match(nodes.sbQuery.textContent,/未来记录 G/);assert.doesNotMatch(nodes.sbQuery.textContent,/三条文本路线都只/);
 assert.match(nodes.sbSummaryOutput.textContent,/0, 0, 1/);click('sbReset');
 assert(nodes.sbPanel1.hidden);click('sbNext');assert(!nodes.sbPanel1.hidden);assert(nodes.sbPanel2.hidden);assert(nodes.sbContract.textContent.includes('分母固定2'));click('sbRun');assert(!nodes.sbPanel5.hidden);assert(nodes.sbNext.disabled);assert(nodes.sbMetrics.innerHTML.includes('0.386853'));assert(nodes.sbBars.innerHTML.includes('width:100%'));assert(nodes.sbCalculation.textContent.includes('0.761802'));
 edit('sbInspect','H','change');assert(nodes.sbCalculation.textContent.includes('融合：1×0.707107 = 0.707107'));assert(nodes.sbCalculation.textContent.includes('行为分量缺失，已排除'));assert(nodes.sbCalculation.textContent.includes('行为缺失，文本权重重归一'));assert(!nodes.sbCalculation.textContent.includes('×未定义'));
 edit('sbAlpha','0');assert(nodes.sbPanel5.hidden);assert(nodes.sbStage.textContent.startsWith('0/5'));click('sbRun');assert(nodes.sbScores.innerHTML.includes('未定义'));assert(nodes.sbScores.innerHTML.includes('无可用的正权重分量'));assert(nodes.sbCalculation.textContent.includes('融合：无可用且启用的分量，结果未定义'));assert(nodes.sbCalculation.textContent.includes('文本有效权重为0，未启用'));assert(nodes.sbCalculation.textContent.includes('行为分量缺失，已排除'));assert(!nodes.sbCalculation.textContent.includes('×未定义'));assert(!nodes.sbCalculation.textContent.includes('融合：0'));
 edit('sbInspect','C','change');assert(nodes.sbCalculation.textContent.includes('融合：1×0.816497 = 0.816497'));assert(!nodes.sbCalculation.textContent.includes(' + '));
 edit('sbK','');assert(nodes.sbNext.disabled);assert(nodes.sbRun.disabled);assert(nodes.sbError.textContent.length>0);assert(nodes.sbPanel1.hidden);edit('sbK','2');assert(!nodes.sbNext.disabled);assert(!nodes.sbRun.disabled);click('sbRun');assert(!nodes.sbPanel5.hidden);
 click('sbFuture');assert(nodes.sbContract.textContent.includes('仅作协议诊断'));assert(nodes.sbSummaryOutput.textContent.includes('[0, 0, 1]'));assert(nodes.sbSummaryEvidence.innerHTML.includes('45/46'));assert(nodes.sbCalculation.textContent.includes('0.408248'));
 click('sbCompress');assert(nodes.sbSummaryOutput.textContent.includes('自然'));assert(nodes.sbScores.innerHTML.includes('0.908248'));click('sbCold');assert(nodes.sbBehaviorQuery.textContent.includes('去重历史 空'));assert(nodes.sbSummaryEvidence.innerHTML.includes('explicit:q0'));assert(!nodes.sbSummaryEvidence.innerHTML.includes('history:A'));
 click('sbReset');assert(nodes.sbPanel1.hidden);assert.equal(nodes.sbAlpha.value,.5);assert.equal(nodes.sbHistory.value,'known');edit('sbMaturity','open','change');click('sbRun');assert(nodes.sbMetrics.innerHTML.includes('暂停所有方法评分'));assert.equal(nodes.sbBars.innerHTML,'');assert(!nodes.sbMetrics.innerHTML.includes('NaN'));
 edit('sbPool','empty','change');click('sbRun');assert(nodes.sbCalculation.textContent.includes('空候选'));edit('sbMaturity','mature','change');click('sbRun');assert(nodes.sbMetrics.innerHTML.includes('0/2'));assert(nodes.sbOrders.innerHTML.includes('空'));
});
test('own JS and CSS use exact SHA256-12 resource versions',()=>{
 for(const ext of ['js','css']){const file='assets/semantic-behavior.'+ext,hash=crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,'..',file))).digest('hex').slice(0,12);assert(html.includes(file+'?v='+hash),file+' expected '+hash);}
});
console.log(JSON.stringify({test:'semantic-behavior',passed,exercises:11}));
