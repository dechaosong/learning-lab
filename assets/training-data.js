(function(root){
'use strict';
const sources=['web','book','code'];
const defaultCorpus=`w1|web|2025-01-03|cats|train|猫 坐 在 窗边
w2|web|2025-01-04|dogs|train|狗 跑 向 草地
b1|book|2025-01-05|story|train|故事 从 一个 问题 开始
b2|book|2025-01-06|story|train|故事 从 一个 问题 开始 今天
c1|code|2025-01-07|calc|train|sum = a + b
c2|code|2025-01-08|print|train|print ( sum )
v1|book|2025-02-01|moon|valid|月亮 升起 城市 安静
f1|web|2025-03-01|future|train|新 符号 出现
q1|web|2025-01-09|noise|train|广告`;
const defaults={clean:true,dedup:'exact',isolate:true,cutoff:'2025-01-31',draws:12,weights:{web:2,book:1,code:1}};
function dateValid(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;}
function normalize(text){return text.normalize('NFKC').replace(/\s+/gu,' ').trim();}
function tokenize(text){const s=String(text).trim();return s?s.split(/\s+/u):[];}
function parse(text){if(typeof text!=='string'||text.length>30000)throw Error('语料须为文本，且不超过 30000 字符。');const lines=text.split(/\r?\n/u).filter(l=>l.trim());if(lines.length>80)throw Error('最多允许 80 条记录。');const ids=new Set();return lines.map((line,i)=>{const fields=line.split('|');if(fields.length!==6)throw Error('第 '+(i+1)+' 行必须有 6 列，用 | 分隔。');const [id,source,date,group,split]=fields.slice(0,5).map(x=>x.trim()),body=fields[5];if(!/^[\w-]{1,32}$/.test(id)||ids.has(id))throw Error('第 '+(i+1)+' 行 ID 必须唯一，使用 1–32 位字母、数字、下划线或连字符。');if(!sources.includes(source)||!dateValid(date)||!group||group.length>40||!['train','valid'].includes(split))throw Error('第 '+(i+1)+' 行来源、日期、分组或切分不合法。');if(body.length>600)throw Error('每条正文最多 600 字符。');ids.add(id);return {id,source,date,group,split,text:body};});}
function shingles(text){const t=tokenize(normalize(text));return new Set(t.length<2?t:t.slice(1).map((x,i)=>JSON.stringify([t[i],x])));}
function jaccard(a,b){const A=shingles(a),B=shingles(b);const union=new Set([...A,...B]).size;if(!union)return 0;let intersection=0;for(const x of A)if(B.has(x))intersection++;return intersection/union;}
function same(a,b,mode='near'){const x=normalize(a.text),y=normalize(b.text);return x!==''&&(x===y||(mode==='near'&&jaccard(x,y)>=.6));}
function config(options={}){const c={...defaults,...options,weights:{...defaults.weights,...options.weights}};if(typeof c.clean!=='boolean'||typeof c.isolate!=='boolean'||!['none','exact','near'].includes(c.dedup)||!dateValid(c.cutoff)||!Number.isInteger(c.draws)||c.draws<0||c.draws>200)throw Error('配置不合法：抽取次数须为 0–200 整数，截止日须有效。');for(const s of sources)if(!Number.isFinite(c.weights[s])||c.weights[s]<0||c.weights[s]>100)throw Error('各来源权重须为 0–100 的有限数。');return c;}
function allocate(pool,weights,n){
 const counts=Object.fromEntries(sources.map(s=>[s,0]));
 const active=sources.filter(s=>weights[s]>0&&pool.some(d=>d.source===s));
 if(!active.length)return counts;
 // Align decimal exponents before dividing. Equal remainders stay equal, even for 4/3 and 1/3.
 const parts=active.map(s=>{
   const [mantissa,exp=0]=String(weights[s]).split('e'),[whole,fraction='']=mantissa.split('.');
   return {s,digits:BigInt(whole+fraction),power:Number(exp)-fraction.length};
 });
 const unit=Math.min(...parts.map(p=>p.power));
 const integers=parts.map(p=>p.digits*10n**BigInt(p.power-unit));
 const sum=integers.reduce((a,b)=>a+b);
 let left=n;
 const fractions=active.map((s,i)=>{
   const numerator=BigInt(n)*integers[i];
   counts[s]=Number(numerator/sum);
   left-=counts[s];
   return {s,remainder:numerator%sum};
 });
 fractions.sort((a,b)=>a.remainder===b.remainder?sources.indexOf(a.s)-sources.indexOf(b.s):a.remainder>b.remainder?-1:1);
 for(let i=0;i<left;i++)counts[fractions[i].s]++;
 return counts;
}
function pipeline(text,options={}){const c=config(options),raw=parse(text),removed=[],cleaned=[];for(const d of raw){const row={...d,text:c.clean?normalize(d.text):d.text};if(c.clean&&tokenize(row.text).length<2)removed.push({id:d.id,reason:'清洗：正文少于 2 Token'});else cleaned.push(row);}
 const valid=cleaned.filter(d=>d.split==='valid'),candidates=cleaned.filter(d=>d.split==='train');
 // Group connected components using provenance OR textual resemblance, independent of dedup mode.
 const parent=cleaned.map((_,i)=>i);function find(i){while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;}for(let i=0;i<cleaned.length;i++)for(let j=0;j<i;j++)if(cleaned[i].group===cleaned[j].group||same(cleaned[i],cleaned[j]))parent[find(i)]=find(j);
 const blocked=new Map();cleaned.forEach((d,i)=>{const reasons=blocked.get(find(i))||new Set();if(d.split==='valid')reasons.add('含验证记录');if(d.date>c.cutoff)reasons.add('含截止日之后版本');blocked.set(find(i),reasons);});
 const isolated=candidates.filter(d=>{const reasons=blocked.get(find(cleaned.indexOf(d)));if(c.isolate&&reasons.size){removed.push({id:d.id,reason:'整组隔离：'+[...reasons].join('、')});return false;}return true;});
 const pool=[];for(const d of isolated){const previous=c.dedup==='none'?null:pool.find(p=>same(d,p,c.dedup));if(previous)removed.push({id:d.id,reason:(c.dedup==='exact'?'精确':'近似')+'去重：保留 '+previous.id});else pool.push(d);}
 const quotas=allocate(pool,c.weights,c.draws),sample=[];for(const s of sources){const rows=pool.filter(d=>d.source===s);for(let i=0;i<quotas[s];i++)sample.push(rows[i%rows.length]);}
 const frequencies=new Map();let tokens=0;for(const d of sample)for(const token of tokenize(d.text)){frequencies.set(token,(frequencies.get(token)||0)+1);tokens++;}
 const touched=new Set(sample.map(d=>d.id)),sampleKeys=new Set(sample.map(d=>normalize(d.text))),poolKeys=new Set(pool.map(d=>normalize(d.text)));
 // Preserve provenance components after deduplication removes linking records.
 const componentById=new Map(cleaned.map((d,i)=>[d.id,find(i)])),poolComponents=new Set(pool.map(d=>componentById.get(d.id))),sampleComponents=new Set(sample.map(d=>componentById.get(d.id)));
 const contaminated=valid.filter(v=>poolComponents.has(componentById.get(v.id))),exposed=valid.filter(v=>sampleComponents.has(componentById.get(v.id)));
 const sourceStats=sources.map(s=>({source:s,pool:pool.filter(d=>d.source===s).length,draws:quotas[s],tokens:sample.filter(d=>d.source===s).reduce((sum,d)=>sum+tokenize(d.text).length,0)}));
 return {config:c,raw,cleaned,valid,candidates,isolated,pool,removed,sample,quotas,sourceStats,frequencies:[...frequencies].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])),tokens,uniqueRecords:touched.size,uniqueContents:sampleKeys.size,poolContents:poolKeys.size,coverage:pool.length?touched.size/pool.length:null,contaminated:contaminated.map(d=>d.id),exposed:exposed.map(d=>d.id),contaminationRate:valid.length?contaminated.length/valid.length:null,exposureRate:valid.length?exposed.length/valid.length:null,future:pool.filter(d=>d.date>c.cutoff).map(d=>d.id),audit:sources.flatMap(s=>{const rows=pool.filter(d=>d.source===s);return rows.length?[rows[0],...(rows.length>1?[rows[rows.length-1]]:[])]:[];})};
}
const api={sources,defaultCorpus,defaults,dateValid,normalize,tokenize,parse,shingles,jaccard,same,config,allocate,pipeline};root.TrainingData=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),esc=root.Lesson.escape;let stage=0,pinned=null,run=null;
function percent(x){return x===null?'无分母':(100*x).toFixed(1)+'%';}
function table(headers,rows){return '<table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';}
function readConfig(){function num(id){const v=$(id).value;if(v.trim()==='')throw Error('数值字段不能为空。');return Number(v);}return {clean:$('dataClean').checked,isolate:$('dataIsolate').checked,dedup:$('dataDedup').value,cutoff:$('dataCutoff').value,draws:num('dataDraws'),weights:{web:num('dataWeb'),book:num('dataBook'),code:num('dataCode')}};}
function render(){try{run=pipeline($('dataCorpus').value,readConfig());$('dataError').textContent='';}catch(e){run=null;$('dataError').textContent=e.message;$('dataRows').innerHTML='';$('dataSummary').textContent='输入无效，未生成结果。';$('dataSourceTable').innerHTML='';$('dataTokens').innerHTML='';$('dataAudit').innerHTML='';$('dataRemoved').textContent='';$('dataRisk').textContent='';$('dataTrace').textContent='';$('dataNext').disabled=true;$('dataPin').disabled=true;$('dataProgress').textContent='请修正输入后重新运行。';return;}
 $('dataNext').disabled=stage>=5;$('dataPin').disabled=stage<5;const labels=['原始记录已载入','1 / 5 · 清洗','2 / 5 · 分组、时间与验证隔离','3 / 5 · 去重','4 / 5 · 按来源配比抽取','5 / 5 · 计数与质量抽检'];$('dataProgress').textContent=labels[stage]+'。配置变化会回到原始记录。';
 const rows=stage===0?run.raw:stage===1?run.cleaned:stage===2?run.isolated:stage===3?run.pool:run.sample;
 $('dataRows').innerHTML=table(['记录 ID','来源 / 日期','同源组 / 切分','正文','Token 数'],rows.map(d=>[d.id,d.source+' / '+d.date,d.group+' / '+d.split,d.text,tokenize(d.text).length]));
 $('dataRemoved').textContent=stage>=3?'已移除记录：'+(run.removed.map(x=>x.id+' → '+x.reason).join('；')||'无'):'继续点击“下一步”，查看隔离与去重阶段移除了哪些记录。';
 $('dataSummary').textContent=stage<4?'当前展示 '+rows.length+' 条记录；尚未进入抽取阶段。':'训练池 '+run.pool.length+' 条（'+run.poolContents+' 种规范化正文）；共抽取 '+run.sample.length+' 次，累计读取 '+run.tokens+' 个 Token，覆盖 '+run.uniqueRecords+' 条唯一记录 / '+run.uniqueContents+' 种正文；池内记录覆盖率 '+percent(run.coverage)+'。';
 const totalWeight=Object.values(run.config.weights).reduce((sum,w)=>sum+w,0);
 const effective=run.sourceStats.reduce((sum,s)=>sum+(s.pool?run.config.weights[s.source]:0),0);
 $('dataSourceTable').innerHTML=stage>=4?table(['来源','池中记录','配置权重','原配置份额','有效份额','实际抽取次数','Token 出现次数','Token 份额'],run.sourceStats.map(s=>[s.source,s.pool,run.config.weights[s.source],totalWeight?percent(run.config.weights[s.source]/totalWeight):'—',percent(effective?(s.pool?run.config.weights[s.source]:0)/effective:null),s.draws,s.tokens,percent(run.tokens?s.tokens/run.tokens:null)])):'';
 $('dataTrace').textContent=stage>=4?'实际抽取顺序：'+(run.sample.map(d=>d.id).join(' → ')||'无（预算为 0，或非空来源权重均为 0）。') :'';
 $('dataTokens').innerHTML=stage>=5?run.frequencies.map(([token,count])=>'<span class="token">'+esc(token)+'<small>'+count+' 次</small></span>').join(''):'';
 $('dataRisk').textContent=stage>=5?'验证记录共 '+run.valid.length+' 条；训练池内污染 '+run.contaminated.length+' / '+run.valid.length+'（'+percent(run.contaminationRate)+'）；本轮实际抽取暴露 '+run.exposed.length+' / '+run.valid.length+'（'+percent(run.exposureRate)+'）。受污染验证 ID：'+(run.contaminated.join('、')||'无')+'；超过截止日的训练记录：'+(run.future.join('、')||'无')+'。连通分组在清洗后建立，后续去重不会抹去同源关联。':'';
 if(stage>=1){
   const matches=run.valid.flatMap(v=>run.cleaned.filter(t=>t.split==='train'&&normalize(t.text)===normalize(v.text)).map(t=>v.id+' ↔ '+t.id));
   if(matches.length)$('dataSummary').textContent+=' 正文相同的验证与训练记录：'+matches.join('、');
 }
 $('dataAudit').innerHTML=stage>=5?table(['分层抽检记录','实际正文','人工核查要点'],run.audit.map(d=>[d.source+' / '+d.id,d.text,'正文是否完整？是否误删格式？主题与训练目标是否匹配？'])):'';
 $('dataSnapshot').textContent=pinned?'已保存对照：'+pinned+'。'+(stage>=5?'本轮相对对照的差值：Token '+(run.tokens-JSON.parse($('dataSnapshot').dataset.count).tokens)+'，唯一记录 '+(run.uniqueRecords-JSON.parse($('dataSnapshot').dataset.count).unique)+ '。':'走到第 5 步后将显示与对照的差值。'):'尚未保存对照；完成全部 5 步后可点击“保存本轮对照”留作对比基线。';
}
function reset(){stage=0;pinned=null;$('dataCorpus').value=defaultCorpus;$('dataClean').checked=true;$('dataIsolate').checked=true;$('dataDedup').value='exact';$('dataCutoff').value=defaults.cutoff;$('dataDraws').value=12;$('dataWeb').value=2;$('dataBook').value=1;$('dataCode').value=1;render();}
for(const id of ['dataCorpus','dataClean','dataIsolate','dataDedup','dataCutoff','dataDraws','dataWeb','dataBook','dataCode'])$(id).addEventListener('input',()=>{stage=0;render();});
$('dataNext').addEventListener('click',()=>{stage=Math.min(5,stage+1);render();});$('dataAll').addEventListener('click',()=>{stage=5;render();});$('dataReset').addEventListener('click',reset);
$('dataPin').addEventListener('click',()=>{if(!run||stage<5)return;pinned=run.tokens+' Token 次、'+run.uniqueRecords+' 唯一记录、池内污染 '+percent(run.contaminationRate)+'、实际抽取暴露 '+percent(run.exposureRate);$('dataSnapshot').dataset.count=JSON.stringify({tokens:run.tokens,unique:run.uniqueRecords});render();});
function insert(kind){try{const rows=parse($('dataCorpus').value);let id=kind==='duplicate'?'copy':'leak',suffix=1;while(rows.some(d=>d.id===id+suffix))suffix++;const d=kind==='duplicate'?rows.find(r=>r.split==='train'):rows.find(r=>r.split==='valid');if(!d)throw Error(kind==='duplicate'?'需要至少一条训练记录。':'需要至少一条验证记录。');const row={...d,id:id+suffix,split:'train',date:kind==='leak'?$('dataCutoff').value:d.date,group:kind==='leak'?'renamed-'+suffix:d.group};$('dataCorpus').value+='\n'+[row.id,row.source,row.date,row.group,row.split,row.text].join('|');stage=0;render();}catch(e){$('dataError').textContent=e.message;}}
$('dataDuplicate').addEventListener('click',()=>insert('duplicate'));$('dataLeak').addEventListener('click',()=>insert('leak'));reset();
})(typeof globalThis!=='undefined'?globalThis:this);
