(function(root){
  'use strict';
  function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
  const AS_OF='2026-10-23';
  const DOCS=freeze([
    {id:'SH1',title:'配送规则 · 旧版',topic:'shipping',version:'v1',from:'2025-01-01',until:'2026-09-30',text:'同城普通现货订单未满99元时，运费为12元。同城普通现货订单满99元时，免运费。同城普通现货订单付款后，3个工作日内发货。'},
    {id:'SH2',title:'配送规则 · 当前版',topic:'shipping',version:'v2',from:'2026-10-01',until:null,text:'同城普通现货订单未满99元时，运费为8元。同城普通现货订单满99元时，免运费。同城普通现货订单付款后，2个工作日内发货。'},
    {id:'RT2',title:'纸质书售后规则',topic:'returns',version:'v2',from:'2026-10-01',until:null,text:'普通纸质书未拆封且保留凭证，签收后7天内可申请退货。已拆封的普通纸质书不适用无理由退货；印刷质量问题须另行核查。'},
    {id:'PK1',title:'礼盒包装说明',topic:'packaging',version:'v1',from:'2026-10-01',until:null,text:'礼盒包装不改变配送规则。包装服务费为5元；配送运费按订单金额计算。礼盒与普通包装都不能保护书籍免于所有运输损伤。'},
    {id:'EV1',title:'配送主题读书会',topic:'events',version:'v1',from:'2026-10-01',until:null,text:'配送主题读书会讨论同城物流与普通订单的运输故事。本活动不发布运费规则，不受理发货和退货申请。'}
  ]);
  const CASES=freeze({
    fee:{title:'未满门槛的运费',question:'同城普通现货订单未满99元时，运费多少？',topic:'shipping',query:'同城 普通 现货 订单 未满 99 元 运费',doc:'SH2',statement:'同城普通现货订单未满99元时，运费为8元。',value:8,unit:'元',pattern:'同城普通现货订单未满99元时，运费为(\\d+)元。',loose:'运费为(\\d+)元',phrase:n=>'同城普通现货订单未满99元时，运费为'+n+'元。',conflict:10},
    dispatch:{title:'现货发货时限',question:'同城普通现货订单付款后，几个工作日内发货？',topic:'shipping',query:'同城 普通 现货 订单 付款 工作日 发货',doc:'SH2',statement:'同城普通现货订单付款后，2个工作日内发货。',value:2,unit:'个工作日',pattern:'同城普通现货订单付款后，(\\d+)个工作日内发货。',loose:'(\\d+)个工作日内发货',phrase:n=>'同城普通现货订单付款后，'+n+'个工作日内发货。',conflict:4},
    returns:{title:'未拆封退货期限',question:'普通纸质书未拆封且保留凭证，签收后几天内可申请退货？',topic:'returns',query:'普通 纸质书 未拆封 凭证 签收 申请 退货',doc:'RT2',statement:'普通纸质书未拆封且保留凭证，签收后7天内可申请退货。',value:7,unit:'天',pattern:'普通纸质书未拆封且保留凭证，签收后(\\d+)天内可申请退货。',loose:'签收后(\\d+)天内可申请退货',phrase:n=>'普通纸质书未拆封且保留凭证，签收后'+n+'天内可申请退货。',conflict:14}
  });
  const LEXICON=freeze(['同城','普通','现货','订单','未满','免运费','运费','付款','工作日','发货','纸质书','未拆封','拆封','保留','凭证','签收','申请','退货','印刷','质量','问题','无理由','适用','核查','礼盒','包装','配送','规则','服务费','金额','运输','损伤','读书会','讨论','物流','故事','活动','发布','受理']);
  const DEFAULT=freeze({caseId:'fee',query:CASES.fee.query,size:100,overlap:0,topK:1,rerank:true,hideCurrent:false,loose:false,wrongCite:false});
  function integer(value,min,max,label){if(!['string','number'].includes(typeof value)||typeof value==='string'&&(!value.trim()||!/^\d+$/.test(value.trim())))throw Error(label+'必须是整数。');const n=typeof value==='number'?value:Number(value);if(!Number.isInteger(n)||n<min||n>max)throw Error(label+'需在 '+min+'–'+max+' 之间。');return n;}
  function config(raw={}){const c={...DEFAULT,...raw};if(!Object.hasOwn(CASES,c.caseId))throw Error('未知的核对任务。');if(typeof c.query!=='string'||!c.query.trim()||Array.from(c.query).length>160)throw Error('检索词不能为空，且最多 160 个字符。');c.size=integer(c.size,8,160,'块长');c.overlap=integer(c.overlap,0,c.size-1,'重叠长度');c.topK=integer(c.topK,1,4,'Top-k');for(const k of ['rerank','hideCurrent','loose','wrongCite'])if(typeof c[k]!=='boolean')throw Error('开关参数无效。');return c;}
  function tokenize(text){
    if(typeof text!=='string')throw Error('待分词内容必须是文本。');
    const s=text.toLowerCase(),terms=[],lex=LEXICON.slice().sort((a,b)=>b.length-a.length);
    for(let i=0;i<s.length;){const rest=s.slice(i),word=lex.find(w=>rest.startsWith(w));if(word){terms.push(word);i+=word.length;continue;}const number=rest.match(/^\d+(?:\.\d+)?|^[a-z]+/);if(number){terms.push(number[0]);i+=number[0].length;continue;}const ch=String.fromCodePoint(s.codePointAt(i));if(/[\p{L}\p{N}]/u.test(ch))terms.push(ch);i+=ch.length;}
    return terms;
  }
  function counts(terms){const result=Object.create(null);for(const term of terms)result[term]=(result[term]||0)+1;return result;}
  function parseComponent(raw){if(typeof raw!=='string'||!raw.trim()||!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(raw.trim()))throw Error('请填写四个有限十进制分量。');const value=Number(raw);if(!Number.isFinite(value)||value!==0&&(Math.abs(value)<1e-6||Math.abs(value)>1000)||value===0&&/[1-9]/.test(raw.trim().split(/e/i)[0]))throw Error('分量允许 0；非零分量绝对值需在 0.000001–1000 之间，过小数值不能当作 0。');return value;}
  function vectorMath(a,b){if(!Array.isArray(a)||!Array.isArray(b)||!a.length||a.length!==b.length||[...a,...b].some(x=>typeof x!=='number'||!Number.isFinite(x)||Math.abs(x)>1000||x!==0&&Math.abs(x)<1e-6))throw Error('向量需同维、非空；分量允许 0，非零分量的绝对值需在 0.000001–1000 之间，避免本教学计算发生下溢。');const products=a.map((x,i)=>x*b[i]),dot=products.reduce((s,x)=>s+x,0),normA=Math.hypot(...a),normB=Math.hypot(...b);return {products,dot,normA,normB,cosine:normA&&normB?dot/normA/normB:null};}
  function similarity(query,text){const q=counts(tokenize(query)),d=counts(tokenize(text)),terms=[...new Set([...Object.keys(q),...Object.keys(d)])].sort();if(!terms.length)return {terms:[],q:[],d:[],products:[],dot:0,normA:0,normB:0,cosine:null};const a=terms.map(t=>q[t]||0),b=terms.map(t=>d[t]||0);return {terms,q:a,d:b,...vectorMath(a,b)};}
  function chunks(documents,size=100,overlap=0){size=integer(size,8,160,'块长');overlap=integer(overlap,0,size-1,'重叠长度');if(!Array.isArray(documents))throw Error('文档库必须是数组。');const result=[];for(const d of documents){if(!d||typeof d.id!=='string'||typeof d.text!=='string')throw Error('文档缺少 ID 或正文。');const chars=Array.from(d.text);for(let start=0;start<chars.length;start+=size-overlap){const end=Math.min(start+size,chars.length);result.push({...d,docId:d.id,id:d.id+'@'+start+'-'+end,start,end,text:chars.slice(start,end).join('')});if(end===chars.length)break;}}return result;}
  function active(doc){return doc.from<=AS_OF&&(!doc.until||doc.until>=AS_OF);}
  // Candidate scores use only query text, observable document metadata and topic.
  // Gold source IDs, annotated answers and evidence spans never enter this function.
  function retrieve(query,pool,topic,topK=1,rerank=true){
    if(typeof query!=='string'||!query.trim()||Array.from(query).length>160)throw Error('检索词无效。');topK=integer(topK,1,4,'Top-k');if(typeof rerank!=='boolean')throw Error('重排开关无效。');
    const initial=pool.map(chunk=>{const math=similarity(query,chunk.text);return {chunk,math,score:math.cosine===null?0:math.cosine};}).filter(r=>r.score>0).sort((a,b)=>b.score-a.score||a.chunk.id.localeCompare(b.chunk.id));
    const candidates=initial.slice(0,4).map((r,i)=>({...r,initialRank:i+1,freshBonus:rerank&&active(r.chunk)?.2:0,topicBonus:rerank&&r.chunk.topic===topic?.1:0}));
    candidates.forEach(r=>{r.finalScore=r.score+r.freshBonus+r.topicBonus;});
    const ranked=candidates.slice().sort((a,b)=>b.finalScore-a.finalScore||a.initialRank-b.initialRank);
    return {initial,candidates,ranked,selected:ranked.slice(0,topK)};
  }
  function whole(doc){return chunks([doc],160,0)[0];}
  function extract(c,evidence,loose=false){const pattern=new RegExp(loose?c.loose:c.pattern.replace(/。$/,''));return evidence.flatMap(chunk=>{const match=chunk.text.match(pattern);return match?[{value:Number(match[1]),chunk}]:[];});}
  function answer(c,evidence,options={}){
    const matches=extract(c,evidence,Boolean(options.loose));
    if(!matches.length)return {value:null,text:'证据不足：没有可摘取的'+(options.loose?'答案短语':'完整条件与答案')+'。',cites:[],reason:'missing'};
    const latest=matches.reduce((s,r)=>r.chunk.from>s?r.chunk.from:s,''),chosen=matches.filter(r=>r.chunk.from===latest),values=[...new Set(chosen.map(r=>r.value))];
    if(values.length!==1)return {value:null,text:'同级证据冲突：'+values.join(' / ')+c.unit+'；没有公开优先级，暂缓回答。',cites:chosen.map(r=>r.chunk.id),reason:'conflict'};
    const cites=options.wrongCite?[whole(DOCS.find(d=>d.id==='PK1')).id]:[chosen[0].chunk.id];
    return {value:values[0],text:c.phrase(values[0]),cites,reason:options.loose?'loose':'extracted'};
  }
  function evaluate(c,evidence,result){
    const relevant=evidence.some(chunk=>chunk.docId===c.doc&&active(chunk)&&chunk.text.includes(c.statement.replace(/。$/,'')));
    const matched=extract(c,evidence),current=matched.filter(r=>active(r.chunk)),conflicting=new Set(current.map(r=>r.value)).size>1;
    const supported=result.value===null?null:Number(!conflicting&&result.value===c.value&&current.some(r=>r.value===result.value));
    const cited=result.value===null?null:(result.cites.length?result.cites.filter(id=>matched.some(r=>r.chunk.id===id&&r.value===result.value)).length/result.cites.length:0);
    return {recall:Number(relevant),supported,cited,conflicting};
  }
  function run(raw={}){
    const cfg=config(raw),c=CASES[cfg.caseId],visible=DOCS.filter(d=>!(cfg.hideCurrent&&d.id===c.doc)),pool=chunks(visible,cfg.size,cfg.overlap),retrieval=retrieve(cfg.query,pool,c.topic,cfg.topK,cfg.rerank);
    const correct=whole(DOCS.find(d=>d.id===c.doc)),conflict={...correct,id:'CONFLICT-'+cfg.caseId+'@0',docId:'CONFLICT-'+cfg.caseId,title:'同级冲突条款（故障材料）',text:c.phrase(c.conflict)};
    const modes=[['none','无检索',[]],['actual','实际检索',retrieval.selected.map(r=>r.chunk)],['oracle','人工正确证据',[correct]],['conflict','同级冲突证据',[correct,conflict]]].map(([id,title,evidence])=>{const result=answer(c,evidence,cfg);return {id,title,evidence,result,metrics:evaluate(c,evidence,result)};});
    return {cfg,task:c,pool,retrieval,modes};
  }
  const api={AS_OF,DOCS,CASES,LEXICON,DEFAULT,integer,config,tokenize,counts,parseComponent,vectorMath,similarity,chunks,active,retrieve,extract,answer,evaluate,run};
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.RAGLab=api;
  if(typeof document==='undefined')return;
  const $=id=>document.getElementById(id),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let stage=0,output=null,selected='',vectorStage=0;
  const stageNames=['准备：检查任务与输入','切块：保留来源与字符位置','初检：词频余弦选前 4 块','重排：公开加分后取 Top-k','回答：四种证据条件与独立核验'];
  function read(){return {caseId:$('ragCase').value,query:$('ragQuery').value,size:$('ragSize').value,overlap:$('ragOverlap').value,topK:$('ragTopK').value,rerank:$('ragRerank').checked,hideCurrent:$('ragHideCurrent').checked,loose:$('ragLoose').checked,wrongCite:$('ragWrongCite').checked};}
  function safe(action){try{action();$('ragError').textContent='';}catch(e){$('ragError').textContent=e.message;}}
  function changed(){stage=0;output=null;selected='';$('ragChunkPanel').hidden=true;$('ragScorePanel').hidden=true;$('ragRerankPanel').hidden=true;$('ragComparePanel').hidden=true;$('ragNext').disabled=false;$('ragStage').textContent=stageNames[0]+'；参数已改变，请重新单步。';$('ragTask').textContent=CASES[$('ragCase').value].question;$('ragError').textContent='';}
  function setControls(c){$('ragCase').value=c.caseId;$('ragQuery').value=c.query;for(const [id,key] of [['ragSize','size'],['ragOverlap','overlap'],['ragTopK','topK']])$(id).value=c[key];for(const [id,key] of [['ragRerank','rerank'],['ragHideCurrent','hideCurrent'],['ragLoose','loose'],['ragWrongCite','wrongCite']])$(id).checked=c[key];changed();}
  const presets={normal:DEFAULT,stale:{...DEFAULT,hideCurrent:true},broken:{...DEFAULT,size:16,topK:4},miss:{...DEFAULT,query:'礼盒 包装 服务费',topK:1},citation:{...DEFAULT,wrongCite:true},loose:{...DEFAULT,size:15,topK:4,loose:true}};
  function renderChunks(){
    $('ragChunkCount').textContent=output.pool.length+' 个块；大小按 Unicode 字符计，不是模型 Token；坐标为 [起点, 终点)。';
    $('ragChunks').innerHTML=output.pool.map(ch=>'<article class="rag-chunk"><div class="rag-chunk-meta"><code>'+esc(ch.id)+'</code><span>'+esc(ch.title)+' · '+esc(ch.from)+' · '+(active(ch)?'当前有效':'已过期')+'</span></div><p>'+esc(ch.text)+'</p></article>').join('');
  }
  function highlightChunk(){
    for(const id of ['ragScoreRows','ragRankRows','ragComparisons']){
      $(id).querySelectorAll('[data-fragment]').forEach(node=>{
        node.classList.toggle('rag-active-fragment',node.dataset.fragment===selected);
      });
    }
    $('ragScoreRows').querySelectorAll('[data-chunk]').forEach(button=>{
      button.setAttribute('aria-pressed',String(button.dataset.chunk===selected));
    });
    if(stage===4){
      const match=output.retrieval.ranked.findIndex(item=>item.chunk.id===selected);
      $('ragTracking').textContent=selected
        ? `跟踪 ${selected} · ${match<0?'未入前四':'重排第 '+(match+1)+' 名'}。高亮表示该格使用了同一个片段。`
        : '本轮无可跟踪的正分片段。';
    }
  }
  function renderScores(){
    const rows=output.retrieval.initial;
    $('ragScoreRows').innerHTML=rows.slice(0,8).map((r,i)=>'<tr data-fragment="'+esc(r.chunk.id)+'"><td>'+(i+1)+'</td><td><button type="button" class="btn rag-inspect" data-chunk="'+esc(r.chunk.id)+'">'+esc(r.chunk.id)+'</button></td><td>'+r.math.dot+'</td><td>'+r.math.normA.toFixed(4)+' × '+r.math.normB.toFixed(4)+'</td><td>'+r.score.toFixed(6)+'</td><td>'+(i<4?'进入候选池':'未入前 4')+'</td></tr>').join('');
    $('ragNoResults').hidden=rows.length!==0;
    $('ragScoreRows').querySelectorAll('button[data-chunk]').forEach(button=>button.addEventListener('click',()=>{selected=button.dataset.chunk;renderTermMath();highlightChunk();}));
    if(!selected&&rows.length)selected=rows[0].chunk.id;renderTermMath();
  }
  function renderTermMath(){const row=output.retrieval.initial.find(r=>r.chunk.id===selected);if(!row){$('ragTermMath').textContent='没有词项重合；不补入零分候选。';return;}const m=row.math;$('ragTermMath').innerHTML='<h4>展开 '+esc(row.chunk.id)+' 的计算</h4><p class="small">每一行是一个词项；正文顺序不进入词袋。包括只在一侧出现的词，它们也计入范数。</p><div class="table-scroll rag-math-scroll"><table><thead><tr><th>词项</th><th>查询 TF</th><th>片段 TF</th><th>乘积</th></tr></thead><tbody>'+m.terms.map((t,i)=>'<tr><td>'+esc(t)+'</td><td>'+m.q[i]+'</td><td>'+m.d[i]+'</td><td>'+m.products[i]+'</td></tr>').join('')+'</tbody></table></div><p class="equation">点积 = '+m.dot+'；‖q‖ = '+m.normA.toFixed(6)+'；‖d‖ = '+m.normB.toFixed(6)+'；余弦 = '+m.cosine.toFixed(6)+'</p>';}
  function renderRanking(){const r=output.retrieval;$('ragRankRows').innerHTML=r.ranked.map((row,i)=>'<tr data-fragment="'+esc(row.chunk.id)+'"><td>'+(i+1)+'</td><td>'+esc(row.chunk.id)+'</td><td>'+row.score.toFixed(4)+'</td><td>'+row.freshBonus.toFixed(1)+'</td><td>'+row.topicBonus.toFixed(1)+'</td><td>'+row.finalScore.toFixed(4)+'</td><td>'+(i<output.cfg.topK?'送入上下文':'未送入')+'</td></tr>').join('');$('ragSelected').textContent='实际上下文：'+(r.selected.map(x=>x.chunk.id).join('、')||'空')+'。重排只改已有候选顺序，不补入遗漏块。';}
  function metric(value){return value===null?'未定义（未作答）':Math.round(value*100)+'%';}
  function renderComparison(){
    const anchor=(mode,id)=>'rag-evidence-'+mode+'-'+id.replace(/[^a-zA-Z0-9-]/g,'-');
    $('ragComparisons').innerHTML=output.modes.map(m=>'<article class="rag-result"><h4>'+esc(m.title)+'</h4><div class="rag-tracked">'+m.evidence.map(e=>'<code data-fragment="'+esc(e.id)+'">'+esc(e.id)+'</code>').join(' ')+'</div><p class="rag-answer">'+esc(m.result.text)+'</p><p class="small">引用：'+(m.result.cites.length?m.result.cites.map(id=>{const target=m.evidence.some(e=>e.id===id)?anchor(m.id,id):'rag-source-PK1';return '<a class="rag-citation" href="#'+esc(target)+'"><code>'+esc(id)+'</code></a>';}).join(' '):'无')+'</p><dl class="rag-metrics"><div><dt>完整证据召回</dt><dd>'+metric(m.metrics.recall)+'</dd></div><div><dt>当前条款支持</dt><dd>'+metric(m.metrics.supported)+'</dd></div><div><dt>引用支持匹配</dt><dd>'+metric(m.metrics.cited)+'</dd></div></dl><details><summary>实际给摘取器的 '+m.evidence.length+' 段证据</summary>'+(m.evidence.length?m.evidence.map(e=>'<p id="'+esc(anchor(m.id,e.id))+'"><code>'+esc(e.id)+'</code> · '+esc(e.from)+' · '+(active(e)?'当前有效':'已过期')+'<br>'+esc(e.text)+'</p>').join(''):'<p>空上下文；本页摘取器不会依赖模型记忆作答。</p>')+'</details></article>').join('');
    $('ragComparisons').querySelectorAll('.rag-citation').forEach(link=>link.addEventListener('click',()=>{const target=document.getElementById(link.getAttribute('href').slice(1)),details=target&&target.closest('details');if(details)details.open=true;}));
  }
  function render(){
    $('ragStage').textContent=stageNames[stage];$('ragNext').disabled=stage===4;
    for(const [id,threshold] of [['ragChunkPanel',1],['ragScorePanel',2],['ragRerankPanel',3],['ragComparePanel',4]])$(id).hidden=stage<threshold;
    if(stage>=1)renderChunks();if(stage>=2)renderScores();if(stage>=3)renderRanking();if(stage>=4)renderComparison();
    if(stage>=2)highlightChunk();
  }
  $('ragNext').addEventListener('click',()=>safe(()=>{if(!output)output=run(read());stage=Math.min(4,stage+1);render();}));
  $('ragRun').addEventListener('click',()=>safe(()=>{output=run(read());stage=4;render();}));
  $('ragReset').addEventListener('click',()=>{$('ragPreset').value='normal';setControls(DEFAULT);});
  $('ragPreset').addEventListener('change',()=>setControls(presets[$('ragPreset').value]));
  $('ragCase').addEventListener('change',()=>{$('ragQuery').value=CASES[$('ragCase').value].query;$('ragPreset').value='normal';changed();});
  ['ragQuery','ragSize','ragOverlap','ragTopK'].forEach(id=>$(id).addEventListener('input',changed));
  ['ragRerank','ragHideCurrent','ragLoose','ragWrongCite'].forEach(id=>$(id).addEventListener('change',changed));
  function readVector(){const values=['ragQ1','ragQ2','ragD1','ragD2'].map(id=>parseComponent($(id).value));return vectorMath(values.slice(0,2),values.slice(2));}
  function renderVector(){try{const m=readVector(),format=x=>x!==0&&Math.abs(x)<1e-5?x.toExponential(6):x.toFixed(6),parts=['先逐项相乘，再求和。','逐项乘积 = ['+m.products.join(', ')+']；点积 = '+m.dot+'。','‖q‖ = '+format(m.normA)+'；‖d‖ = '+format(m.normB)+'。','余弦 = '+(m.cosine===null?'未定义：零向量没有方向。':format(m.cosine))+'；未归一化点积 = '+m.dot+'。'];$('ragVectorResult').textContent=parts.slice(0,vectorStage+1).join(' ');$('ragVectorError').textContent='';$('ragVectorNext').disabled=vectorStage===3;}catch(e){vectorStage=0;$('ragVectorResult').textContent='修复输入后再单步。';$('ragVectorError').textContent=e.message;$('ragVectorNext').disabled=false;}}
  $('ragVectorNext').addEventListener('click',()=>{try{readVector();vectorStage=Math.min(3,vectorStage+1);}catch(_){vectorStage=0;}renderVector();});
  $('ragVectorReset').addEventListener('click',()=>{['ragQ1','ragQ2','ragD1','ragD2'].forEach((id,i)=>$(id).value=[1,2,2,1][i]);vectorStage=0;renderVector();});
  ['ragQ1','ragQ2','ragD1','ragD2'].forEach(id=>$(id).addEventListener('input',()=>{vectorStage=0;renderVector();}));
  $('ragSources').innerHTML=DOCS.map(d=>'<tr id="rag-source-'+esc(d.id)+'"><td><code>'+esc(d.id)+'</code><br>'+esc(d.title)+'</td><td>'+esc(d.from)+' 至 '+esc(d.until||'未设结束日')+'</td><td>'+esc(d.text)+'</td></tr>').join('');
  setControls(DEFAULT);renderVector();
})(typeof globalThis!=='undefined'?globalThis:this);
