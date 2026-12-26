(function(root){
'use strict';
const PROTOCOL='prefix13-v1', EOS='EOS', VOCAB=['a0','a1','b0','b1',...Array.from({length:8},(_,i)=>'s'+i),EOS];
const BOOKS={'cb-v1':[[[1,2.5],[9,2.5]],[[0,-1],[0,1]]],'cb-v2':[[[9,2.5],[1,2.5]],[[0,-1],[0,1]]]};
const ITEMS=Array.from({length:8},(_,i)=>({id:String.fromCharCode(65+i),x:[i<4?1:9,i%4+1],visible:i+1}));
const NEW_ITEM={id:'N',x:[5,2.5],visible:55};
function clone(x){return JSON.parse(JSON.stringify(x));}
function freeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}
function integer(raw,name,min,max){if((typeof raw!=='number'&&(typeof raw!=='string'||!/^\d+$/.test(raw.trim())))||!Number.isInteger(Number(raw))||Number(raw)<min||Number(raw)>max)throw Error(name+'须为'+min+'–'+max+'的整数');return Number(raw);}
function encode(x,cb='cb-v1'){
 if(!BOOKS[cb]||!Array.isArray(x)||x.length!==2||x.some(v=>typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>20||(v!==0&&Math.abs(v)<1e-6)))throw Error('需要已知码本与有限二维坐标（0或绝对值1e−6–20）');
 let residual=x.slice(),reconstruction=[0,0];const codes=[],trace=[];
 BOOKS[cb].forEach(book=>{const distances=book.map(c=>c.reduce((s,v,d)=>s+(residual[d]-v)**2,0)),index=distances[1]<distances[0]?1:0,word=book[index];trace.push({before:residual.slice(),distances,index,word:word.slice()});codes.push(index);residual=residual.map((v,d)=>v-word[d]);reconstruction=reconstruction.map((v,d)=>v+word[d]);});
 return {codes,key:codes.join(':'),reconstruction,error:residual.reduce((s,v)=>s+v*v,0),trace};
}
function buildMapping(state){
 const rows=state.items.map(item=>({...clone(item),...encode(item.x,state.codebook)})),groups={};
 rows.forEach(r=>(groups[r.key]||(groups[r.key]=[])).push(r.id));Object.values(groups).forEach(g=>g.sort());
 const version='map-'+state.codebook+'-'+state.catalog,manifest={codebook:state.codebook,catalog:state.catalog,mapping:version,protocol:PROTOCOL},trie={};
 rows.forEach(r=>{r.suffix=groups[r.key].indexOf(r.id);if(r.suffix>7)throw Error('预留后缀容量不足');r.tokens=['a'+r.codes[0],'b'+r.codes[1],'s'+r.suffix,EOS];r.uniqueID=state.codebook+'|'+state.catalog+'|'+version+'/'+r.key+'~'+r.suffix;let node=trie;r.tokens.forEach(t=>{node=node[t]||(node[t]={});});});
 return freeze({manifest,rows,groups,trie});
}
function create(){const s={codebook:'cb-v1',catalog:'catalog-v1',revision:1,items:clone(ITEMS),model:{id:'model-v1',codebook:'cb-v1',protocol:PROTOCOL},mapping:null};s.mapping=buildMapping(s);return freeze(s);}
function sameManifest(a,b){return Boolean(a&&b&&['codebook','catalog','mapping','protocol'].every(k=>a[k]===b[k]));}
function indexReason(s){if(!s.mapping||s.mapping.manifest.codebook!==s.codebook||s.mapping.manifest.catalog!==s.catalog)return '索引/映射版本失效：请重建前缀树与映射';return null;}
function modelReason(s){return s.model.codebook!==s.codebook||s.model.protocol!==PROTOCOL?'模型与码本token语义不兼容：重建树不能修复，请载入配套model-v2':null;}
function requireReady(s){const reason=modelReason(s)||indexReason(s);if(reason)throw Error(reason);if(!s.items.length)throw Error('目录为空：没有可生成的物品');}
function addNew(s){if(s.items.some(i=>i.id==='N'))throw Error('N已在目录中，不能重复加入');const n=clone(s);n.items.push(clone(NEW_ITEM));n.revision++;n.catalog='catalog-v'+n.revision;return freeze(n);}
function empty(s){const n=clone(s);n.items=[];n.revision++;n.catalog='catalog-v'+n.revision;return freeze(n);}
function rebuild(s){const n=clone(s);n.mapping=buildMapping(n);return freeze(n);}
function switchCodebook(s){const n=clone(s);n.codebook='cb-v2';return freeze(n);}
function loadPaired(s){const n=clone(s);n.codebook='cb-v2';n.model={id:'model-v2',codebook:'cb-v2',protocol:PROTOCOL};n.mapping=buildMapping(n);return freeze(n);}
function parsePrefix(raw){if(typeof raw!=='string')throw Error('前缀须为token文本');const tokens=raw.trim()?raw.trim().split(/\s+/):[];if(tokens.length>3||tokens.some(t=>!VOCAB.includes(t)||t===EOS))throw Error('前缀最多3个已知token，不含EOS');return tokens;}
function allowed(mapping,tokens){let node=mapping.trie;for(const t of tokens){node=node[t];if(!node)return [];}return Object.keys(node).sort((a,b)=>VOCAB.indexOf(a)-VOCAB.indexOf(b));}
function distribution(model,prefix){
 if(!model||!['model-v1','model-v2'].includes(model.id)||model.protocol!==PROTOCOL||model.codebook!==(model.id==='model-v1'?'cb-v1':'cb-v2'))throw Error('未知或不一致的模型清单');
 const p=prefix.map(t=>model.id==='model-v2'&&/^a[01]$/.test(t)?(t==='a0'?'a1':'a0'):t),out=Object.fromEntries(VOCAB.map(t=>[t,0]));
 let row;
 if(p.length===0)row={a0:.55,a1:.35,EOS:.1};
 else if(p.length===1&&/^a[01]$/.test(p[0]))row=p[0]==='a0'?{b0:.6,b1:.3,EOS:.1}:{b0:.55,b1:.35,EOS:.1};
 else if(p.length===2&&/^a[01]$/.test(p[0])&&/^b[01]$/.test(p[1])){
  const k=p.join(' '),base=k==='a0 b0'?[.25,.20,.10,.4]:k==='a0 b1'?[.8,.1,.01,.04]:k==='a1 b0'?[.6,.2,.01,.14]:[.7,.1,.01,.14];
  row={s0:base[0],s1:base[1],s2:base[2],s3:.01,s4:.01,s5:.01,s6:.01,s7:.01,EOS:base[3]};
 }else if(p.length===3&&/^a[01]$/.test(p[0])&&/^b[01]$/.test(p[1])&&/^s[0-7]$/.test(p[2]))row={EOS:.9,a0:.1};
 else row={EOS:1};
 Object.entries(row).forEach(([t,v])=>{const target=model.id==='model-v2'&&/^a[01]$/.test(t)?(t==='a0'?'a1':'a0'):t;out[target]=v;});return out;
}
function probability(model,tokens){let score=1;tokens.forEach((t,i)=>{score*=distribution(model,tokens.slice(0,i))[t]||0;});return score;}
function compare(a,b){if(a.score!==b.score)return b.score-a.score;for(let i=0;i<Math.min(a.tokens.length,b.tokens.length);i++){const d=VOCAB.indexOf(a.tokens[i])-VOCAB.indexOf(b.tokens[i]);if(d)return d;}return a.tokens.length-b.tokens.length;}
function resolve(s,raw,expected=s.mapping&&s.mapping.manifest){
 if(indexReason(s)||!expected||!sameManifest(expected,s.mapping.manifest))return {status:'stale',items:[]};
 if(typeof raw!=='string'||!/^([01]):([01])(?:~([0-7]))?$/.test(raw.trim()))return {status:'invalid',items:[]};
 const m=raw.trim().match(/^([01]):([01])(?:~([0-7]))?$/),ids=s.mapping.groups[m[1]+':'+m[2]]||[];
 if(m[3]!==undefined)return {status:ids[Number(m[3])]?'unique':'no-mapping',items:ids[Number(m[3])]?[ids[Number(m[3])]]:[]};
 return {status:ids.length>1?'collision':ids.length?'unique':'no-mapping',items:ids.slice()};
}
function tokensItem(s,tokens){
 if(!Array.isArray(tokens)||Array.from(tokens).some(t=>typeof t!=='string'))return {status:'invalid',items:[]};
 if(tokens.length!==4||tokens[3]!==EOS)return {status:'incomplete',items:[]};
 if(!/^a[01]$/.test(tokens[0])||!/^b[01]$/.test(tokens[1])||!/^s[0-7]$/.test(tokens[2]))return {status:'invalid',items:[]};
 return resolve(s,tokens[0].slice(1)+':'+tokens[1].slice(1)+'~'+tokens[2].slice(1));
}
function searchCreate(s,raw={}){
 requireReady(s);const algorithm=raw.algorithm===undefined?'beam':raw.algorithm;if(!['beam','greedy'].includes(algorithm))throw Error('未知搜索算法');
 const requestedWidth=integer(raw.width===undefined?4:raw.width,'beam宽度',1,8),budget=integer(raw.budget===undefined?4:raw.budget,'token预算',1,4),prefix=parsePrefix(raw.prefix===undefined?'':raw.prefix),constrained=raw.constrained===undefined?true:raw.constrained;
 if(typeof constrained!=='boolean')throw Error('约束开关须为布尔值');if(prefix.length&&(!allowed(s.mapping,prefix).length))throw Error('前缀不在当前目录树中');if(prefix.length>=budget)throw Error('token预算必须大于已有前缀长度');
 return freeze({manifest:clone(s.mapping.manifest),model:s.model.id,algorithm,width:algorithm==='greedy'?1:requestedWidth,budget,constrained,start:prefix,depth:prefix.length,beams:[{tokens:prefix,score:probability(s.model,prefix),done:false}],history:[],rows:0,edges:0,done:false,reason:null});
}
function searchStep(s,previous){
 requireReady(s);if(!sameManifest(previous.manifest,s.mapping.manifest)||previous.model!==s.model.id)throw Error('搜索会话版本失效，请重新应用参数');if(previous.done)return previous;
 const next=clone(previous),candidates=[],events=[];
 next.beams.forEach(b=>{if(b.done){candidates.push(b);return;}const probs=distribution(s.model,b.tokens),legal=allowed(s.mapping,b.tokens),choices=next.constrained?legal:VOCAB;
  next.rows++;const row={prefix:b.tokens.slice(),allowed:legal.slice(),probabilities:probs,kept:[]};
  choices.forEach(t=>{if(probs[t]<=0)return;const candidate={tokens:b.tokens.concat(t),score:b.score*probs[t],done:t===EOS};candidates.push(candidate);row.kept.push({token:t,p:probs[t],score:candidate.score});next.edges++;});events.push(row);
 });
 next.beams=candidates.sort(compare).slice(0,next.width);next.depth++;next.history.push({depth:next.depth,events,beams:clone(next.beams)});
 next.done=!next.beams.length||next.beams.every(b=>b.done)||next.depth>=next.budget;next.reason=next.done?(next.beams.every(b=>b.done)?'eos':'token-budget'):null;return freeze(next);
}
function edgeStatus(event,token,beams){
 const legal=event.allowed.includes(token);
 const scored=event.kept.some(k=>k.token===token);
 if(!scored)return event.probabilities[token]>0?'屏蔽':'零概率';
 const path=event.prefix.concat(token).join(' ');
 if(!beams.some(b=>b.tokens.join(' ')===path))return '参与竞争但落选';
 return legal?'保留':'非法但获选';
}
function searchRun(s,session){let p=session;while(!p.done)p=searchStep(s,p);return p;}
function enumerate(s,rawPrefix=''){
 requireReady(s);const prefix=parsePrefix(rawPrefix);if(prefix.length&&!allowed(s.mapping,prefix).length)throw Error('前缀不在当前目录树中');
 const rows=s.mapping.rows.filter(r=>prefix.every((t,i)=>r.tokens[i]===t)).map(r=>({id:r.id,tokens:r.tokens.slice(),score:probability(s.model,r.tokens)})).sort(compare);
 return {rows,mass:rows.reduce((a,r)=>a+r.score,0),work:rows.length*4};
}
const API={PROTOCOL,EOS,VOCAB:freeze(VOCAB),BOOKS:freeze(BOOKS),ITEMS:freeze(ITEMS),NEW_ITEM:freeze(NEW_ITEM),integer,encode,buildMapping,create,indexReason,modelReason,requireReady,addNew,empty,rebuild,switchCodebook,loadPaired,parsePrefix,allowed,distribution,probability,resolve,tokensItem,searchCreate,searchStep,edgeStatus,searchRun,enumerate};root.ValidItemGeneration=API;if(typeof module!=='undefined'&&module.exports)module.exports=API;
if(typeof document==='undefined'||!document.getElementById('vigLab'))return;
const $=id=>document.getElementById(id),fmt=n=>Number(n.toFixed(8)).toString();let state=create(),session=null,vigPlayer=null;
function el(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;}
function svgEl(tag,attrs,text){const n=typeof document.createElementNS==='function'?document.createElementNS('http://www.w3.org/2000/svg',tag):document.createElement(tag);if(attrs)Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,String(v)));if(text!==undefined)n.textContent=text;return n;}
const VIG_STAGES=['ROOT (∅)','第 1 码 (a)','第 2 码 (b)','后缀 / EOS','唯一物品映射'];
function renderAnim(){
 const box=$('vigAnimBox'),strip=$('vigAnimStages'),vis=$('vigAnimVisual');
 if(!box||!strip||!vis)return;
 strip.replaceChildren();
 const activeIdx=!session?-1:session.done?4:Math.min(3,session.depth);
 VIG_STAGES.forEach((label,i)=>{
  const pill=el('span',label);
  pill.className='anim-stage-pill'+(activeIdx===i?' active':activeIdx>i?' done':'');
  pill.setAttribute('role','listitem');strip.append(pill);
 });
 vis.replaceChildren();
 const reason=modelReason(state)||indexReason(state)||(!state.items.length?'目录为空：没有可生成的合法物品路径。':null);
 if(reason){
  const warn=el('p',reason);warn.className='vig-anim-note warn';vis.append(warn);return;
 }
 if(!session){
  const msg=el('p','搜索参数已编辑或尚未应用：点击「应用搜索参数」或「▶ 自动播放演示」即可在当前前缀树上逐 Token 追踪。');
  msg.className='vig-anim-note';vis.append(msg);return;
 }
 const legend=el('div');legend.className='vig-anim-legend';
 [['#188778','青色实线：当前保留的合法 Beam 路径 / 唯一物品'],['#c93b3b','红虚线为屏蔽，红实线为非法但获选'],['#b96532','琥珀虚线为参与后落选'],['#cbd8e4','浅灰：当前目录其余合法路径']].forEach(([color,text])=>{
  const item=el('span'),dot=el('span');dot.className='vig-anim-dot';
  if(dot.style)dot.style.background=color;else dot.setAttribute('style','background:'+color);
  item.append(dot,text);legend.append(item);
 });
 vis.append(legend);
 const leaves=state.mapping.rows.slice().sort((a,b)=>compare({tokens:a.tokens,score:0},{tokens:b.tokens,score:0}));
 const rowStep=leaves.length>1?Math.min(38,Math.floor(300/(leaves.length-1))):40;
 const height=Math.max(220,96+(leaves.length-1)*rowStep);
 const colX=[54,178,312,462,618];
 const nodes=new Map();
 const childrenOf=new Map();
 function ensureNode(tokens,itemId){
  const key=tokens.join(' ');
  if(!nodes.has(key)){
   const depth=tokens.length,parentKey=depth>0?tokens.slice(0,-1).join(' '):null;
   nodes.set(key,{key,tokens:tokens.slice(),token:depth?tokens[depth-1]:'ROOT',depth,x:colX[depth],y:0,parentKey,itemId:itemId||null});
   if(parentKey!==null){if(!childrenOf.has(parentKey))childrenOf.set(parentKey,[]);childrenOf.get(parentKey).push(key);}
  }else if(itemId)nodes.get(key).itemId=itemId;
 }
 ensureNode([],null);
 leaves.forEach((r,idx)=>{
  for(let d=1;d<=r.tokens.length;d++)ensureNode(r.tokens.slice(0,d),d===r.tokens.length?r.id:null);
  nodes.get(r.tokens.join(' ')).y=54+idx*rowStep;
 });
 for(let d=3;d>=0;d--){
  nodes.forEach(node=>{
   if(node.depth!==d)return;
   const kids=childrenOf.get(node.key)||[];
   if(kids.length)node.y=kids.reduce((s,k)=>s+nodes.get(k).y,0)/kids.length;
  });
 }
 const activeNodes=new Set(),activeEdges=new Set(),frontier=new Map(),illegalBeams=[];
 session.beams.forEach(b=>{
  const key=b.tokens.join(' ');
  if(nodes.has(key)){
   activeNodes.add('');
   for(let d=1;d<=b.tokens.length;d++){
    const k=b.tokens.slice(0,d).join(' '),pk=b.tokens.slice(0,d-1).join(' ');
    activeNodes.add(k);activeEdges.add(pk+'->'+k);
   }
   frontier.set(key,{beam:b,item:tokensItem(state,b.tokens)});
  }else{
   illegalBeams.push(b);
   for(let d=1;d<=b.tokens.length;d++){
    const k=b.tokens.slice(0,d).join(' ');
    if(nodes.has(k)){activeNodes.add(k);if(d>1)activeEdges.add(b.tokens.slice(0,d-1).join(' ')+'->'+k);else activeNodes.add('');}
   }
  }
 });
 const scoredEdges=new Set(),prunedIllegal=[];
 let blocked=0;
 session.history.forEach(h=>{
  h.events.forEach(ev=>{
   const pk=ev.prefix.join(' ');
   ev.kept.forEach(k=>{
    const ck=ev.prefix.concat(k.token).join(' ');
    if(nodes.has(ck))scoredEdges.add(pk+'->'+ck);
   });
   if(nodes.has(pk)){
    const bad=VOCAB.filter(t=>ev.probabilities[t]>0&&!ev.allowed.includes(t)).sort((a,b)=>ev.probabilities[b]-ev.probabilities[a]);
    if(bad.length){
     if(session.constrained)blocked+=bad.length;
     const topBad=bad[0],status=edgeStatus(ev,topBad,h.beams);
     prunedIllegal.push({parentKey:pk,token:topBad,prob:ev.probabilities[topBad],status,taken:status==='非法但获选'});
    }
   }
  });
 });
 const wrap=el('div');wrap.className='vig-trie-scroll';wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label','前缀树实时解码轨迹图，可横向滚动');
 const svg=svgEl('svg',{viewBox:`0 0 820 ${height}`,role:'img','aria-label':'前缀树逐Token解码图：青色为合法活跃Beam路径，红色为屏蔽或误选的非法分支'});
 ['ROOT','第 1 码 (a)','第 2 码 (b)','后缀 (s)','EOS → 唯一物品'].forEach((title,i)=>{
  svg.append(svgEl('text',{x:colX[i]+(i===4?36:0),y:22,'text-anchor':'middle',fill:'#5c7288','font-size':'11','font-weight':'600'},title));
 });
 nodes.forEach(node=>{
  if(node.parentKey===null)return;
  const p=nodes.get(node.parentKey),ek=node.parentKey+'->'+node.key;
  const isAct=activeEdges.has(ek),isBeamPruned=!isAct&&scoredEdges.has(ek);
  const stroke=isAct?'#188778':isBeamPruned?'#b96532':'#d4dfe9';
  const width=isAct?'2.8':isBeamPruned?'1.8':'1.2';
  const attrs={x1:p.x+24,y1:p.y,x2:node.x-24,y2:node.y,stroke,'stroke-width':width};
  if(isBeamPruned)attrs['stroke-dasharray']='5 3';
  svg.append(svgEl('line',attrs));
  if(isBeamPruned&&node.depth<=3){
   svg.append(svgEl('text',{x:(p.x+node.x)/2,y:(p.y+node.y)/2-4,'text-anchor':'middle',fill:'#a25426','font-size':'9.5'},'剪枝'));
  }
 });
 const drawnBad=new Set();
 prunedIllegal.forEach(item=>{
  const id=item.parentKey+'|'+item.token;if(drawnBad.has(id))return;drawnBad.add(id);
  const p=nodes.get(item.parentKey);if(!p)return;
  const dir=p.y>height/2?-1:1,tx=Math.min(732,p.x+78),ty=Math.max(38,Math.min(height-18,p.y+dir*20));
  const lost=item.status==='参与竞争但落选';
  const color=lost?'#b96532':'#c93b3b';
  const lineAttrs={x1:p.x+20,y1:p.y,x2:tx-36,y2:ty,stroke:color,'stroke-width':item.taken?'2.8':'1.7'};
  if(!item.taken)lineAttrs['stroke-dasharray']=lost?'7 3':'2 3';
  svg.append(svgEl('line',lineAttrs));
  svg.append(svgEl('rect',{x:tx-36,y:ty-10,width:108,height:20,rx:5,fill:item.taken?'#c93b3b':lost?'#fff2dc':'#fdeeee',stroke:color,'stroke-width':item.taken?'1.8':'1.1'}));
  const labelText=(item.taken?'! 非法':lost?'落选':'× 屏蔽')+' '+item.token+' ('+item.prob.toFixed(2)+')';
  svg.append(svgEl('text',{x:tx+18,y:ty+3.5,'text-anchor':'middle',fill:item.taken?'#fff':'#a92828','font-size':'9.5','font-weight':'600'},labelText));
 });
 nodes.forEach(node=>{
  const isAct=activeNodes.has(node.key),isFront=frontier.has(node.key),isCurrentDepth=isFront&&node.depth===session.depth;
  const w=node.depth===0?46:44,h=22;
  const fill=isFront?'#188778':isAct?'#e6f6f2':'#f8fbfe';
  const stroke=isAct||isFront?'#188778':node.token==='s2'?'#985700':'#c5d4e2';
  const rect=svgEl('rect',{x:node.x-w/2,y:node.y-h/2,width:w,height:h,rx:6,fill,stroke,'stroke-width':isFront?'2.2':'1.3'});
  if(isCurrentDepth)rect.setAttribute('class','anim-pulse');
  svg.append(rect);
  svg.append(svgEl('text',{x:node.x,y:node.y+4,'text-anchor':'middle',fill:isFront?'#fff':isAct?'#115d52':'#546b82','font-size':'11','font-weight':isAct||isFront?'700':'500'},node.token));
  if(isFront&&node.depth<4){
   const sc=fmt(frontier.get(node.key).beam.score);
   svg.append(svgEl('text',{x:node.x,y:node.y-14,'text-anchor':'middle',fill:'#146c60','font-size':'10','font-weight':'700'},'P='+sc));
  }
  if(node.depth===4&&node.itemId){
   const win=frontier.get(node.key);
   const bx=node.x+32,bw=win?144:86;
   svg.append(svgEl('rect',{x:bx,y:node.y-11,width:bw,height:22,rx:11,fill:win?'#188778':'#f1f6fa',stroke:win?'#12695e':'#d0dde8'}));
   svg.append(svgEl('text',{x:bx+bw/2,y:node.y+4,'text-anchor':'middle',fill:win?'#fff':'#60768a','font-size':'11','font-weight':win?'700':'500'},win?`✓ 物品 ${node.itemId} · ${fmt(win.beam.score)}`:`物品 ${node.itemId}`));
  }
 });
 wrap.append(svg);vis.append(wrap);
 const note=el('p');
 const invalidHit=illegalBeams.length>0;
 note.className='vig-anim-note'+(invalidHit?' warn':'');
 if(session.depth===session.start.length){
  note.textContent=`当前停在起点 ${session.start.join(' ')||'ROOT (∅)'}，约束模式：${session.constrained?'启用前缀树掩码':'已关闭约束（允许无效输出）'}，Beam 宽度 ${session.width}。点击「▶ 自动播放演示」或「单步」展开下一层。`;
 }else if(invalidHit){
  const b=illegalBeams[0];
  note.textContent=`警报（关闭约束）：路径 ${b.tokens.join(' ')}（概率 ${fmt(b.score)}）提前触发非法分支，无法唯一映射目录物品！`;
 }else if(session.done){
  const winners=session.beams.map(b=>tokensItem(state,b.tokens)).filter(r=>r.status==='unique').map(r=>r.items[0]);
  note.textContent=winners.length?`解码完成（深度 ${session.depth}/${session.budget}）：保留合法完整物品 ${winners.join('、')}。`:`预算耗尽（深度 ${session.depth}/${session.budget}）：所有路径均未到达合法 EOS，拒绝交付半截 ID。`;
 }else{
  const top=session.beams[0];
  note.textContent=`深度 ${session.depth}/${session.budget}：当前保留 ${session.beams.length} 条合法前缀，领先路径 ${top?top.tokens.join(' ')+' ('+fmt(top.score)+')':'无'}。`;
 }
 if(session.history.length){
  const latest=session.history.at(-1);
  note.textContent+=' 累计屏蔽 '+blocked+' 条正概率边。';
  for(const event of latest.events){
   if(event.probabilities.EOS>0){
    note.textContent+=' '+(event.prefix.join(' ')||'根节点')+' 的 EOS（'+event.probabilities.EOS.toFixed(2)+'）'+edgeStatus(event,'EOS',latest.beams)+'。';
   }
  }
 }
 vis.append(note);
}
function table(caption,heads,rows){const box=el('div');box.className='vig-scroll';box.tabIndex=0;box.setAttribute('role','region');box.setAttribute('aria-label',caption+'，可横向滚动');const t=el('table'),thead=el('thead'),tr=el('tr');t.append(el('caption',caption));heads.forEach(h=>tr.append(el('th',h)));thead.append(tr);t.append(thead);const body=el('tbody');rows.forEach(values=>{const row=el('tr');values.forEach(v=>row.append(el('td',String(v))));body.append(row);});t.append(body);box.append(t);return box;}
function clearSearch(message){if(vigPlayer)vigPlayer.stop();session=null;$('vigResults').replaceChildren();$('vigResults').hidden=true;$('vigStatus').textContent=message||'参数已编辑：旧搜索结果已清除，请应用参数。';$('vigStep').disabled=true;$('vigRun').disabled=true;renderAnim();if(vigPlayer)vigPlayer.sync();}
function error(e){$('vigError').textContent=e?e.message:'';}
function renderState(){
 $('vigVersions').replaceChildren(table('当前版本兼容性清单',['组件','当前版本','状态说明'],[['码本',state.codebook,'冻结的两级码本（不重训）'],['目录',state.catalog,'共 '+state.items.length+' 项；新物品 N '+(state.items.some(i=>i.id==='N')?'已加入':'尚未加入')],['映射 / 前缀树',state.mapping.manifest.mapping,indexReason(state)||'与当前码本、目录一致'],['生成概率表',state.model.id,modelReason(state)||'token 语义兼容（新增物品未重新训练偏好）']]));
 const fresh=!indexReason(state);$('vigCatalog').replaceChildren(table(fresh?'当前目录的完整编码与映射':'旧映射快照（已失效，拒绝用于搜索）',['物品 / 坐标','基础码','后缀 / 完整 token 序列','版本内唯一标识'],state.mapping.rows.map(r=>[r.id+' ['+r.x.join(', ')+']',r.key,'~'+r.suffix+' / '+r.tokens.join(' '),r.uniqueID])));
 if(fresh&&!modelReason(state)){
  const added=state.mapping.rows.find(row=>row.id==='N');
  if(added)$('vigCatalog').append(el('mark','新物品 N 已生成合法路径 '+added.tokens.join(' ')+'，原始路径概率为 '+fmt(probability(state.model,added.tokens))+'。'));
 }
 $('vigLookupResult').textContent='';$('vigProbeResult').replaceChildren();$('vigAdd').disabled=state.items.some(i=>i.id==='N');renderAnim();
}
function renderSearch(){
 const box=$('vigResults');box.hidden=false;box.replaceChildren();const list=session.beams.map(b=>{const item=tokensItem(state,b.tokens);return [b.tokens.join(' ')||'∅',fmt(b.score),b.done?(item.status==='unique'?'唯一物品 '+item.items[0]:'已输出 EOS，但无有效完整映射'):'未结束：不能交付物品'];});
 box.append(table('当前保留路径（累乘原始概率，不做局部重归一）',['token 序列','累计概率','交付状态'],list));
 const exact=enumerate(state,session.start.join(' '));box.append(table('同分数精确枚举参考（独立遍历全部合法叶子）',['物品','完整 token 序列','原始联合概率'],exact.rows.map(r=>[r.id,r.tokens.join(' '),fmt(r.score)])));
 const valid=session.beams.filter(b=>b.done&&tokensItem(state,b.tokens).status==='unique'),reference=exact.rows.slice(0,session.width).map(r=>r.id),returned=valid.map(b=>tokensItem(state,b.tokens).items[0]),matches=session.done&&JSON.stringify(reference)===JSON.stringify(returned);
 box.append(el('p','搜索深度 '+session.depth+'/'+session.budget+'；已计算模型行 '+session.rows+'；已评分候选边 '+session.edges+'。合法完成叶子 '+valid.length+'/'+exact.rows.length+'；精确合法叶子概率总和 '+fmt(exact.mass)+'（枚举参考另需 '+exact.work+' 次条件概率乘法）。'));
 box.append(el('p',session.done?'终止原因：'+(session.reason==='eos'?'保留路径均已遇到 EOS':'token预算耗尽，未完成路径不可交付为物品')+'；当前宽度下的 Top 列表与精确枚举'+(matches?'完全一致。':'不一致（发生了搜索剪枝或无效输出）。'):'搜索进行中，尚未到达终止条件。'));
 if(session.done){
  const target=exact.rows.slice(0,4).map(r=>r.id);
  box.append(el('p','与精确枚举对照 · 榜首 '+(target.length===0?'无合法叶子':returned[0]===target[0]?'一致':'未找回')+' · '+(target.length===4?'前四名及顺序 '+(returned.slice(0,4).join()===target.join()?'一致':'未找齐或顺序不同'):'当前前缀下不足四项')+'。'));
 }
 if(session.history.length){const latest=session.history[session.history.length-1],rows=[];latest.events.forEach(event=>VOCAB.forEach(t=>{if(event.probabilities[t]>0||event.allowed.includes(t))rows.push([event.prefix.join(' ')||'∅',t,fmt(event.probabilities[t]),event.allowed.includes(t)?'合法':'目录不允许',edgeStatus(event,t,latest.beams)]);}));box.append(table('最近一步：各活动前缀的掩码状态',['前缀','候选 token','原始概率 P','前缀树约束','本轮结果'],rows));}
 $('vigStatus').textContent=session.done?'搜索已完成；修改预算、约束或目录后需重新应用参数。':'参数已生效；每次点击“单步”向前生成一个 token。';$('vigStep').disabled=session.done;$('vigRun').disabled=session.done;
 renderAnim();if(vigPlayer)vigPlayer.sync();
}
function settings(){return {algorithm:$('vigAlgorithm').value,width:$('vigWidth').value,budget:$('vigBudget').value,prefix:$('vigPrefix').value,constrained:$('vigConstraint').value==='yes'};}
function apply(){clearSearch();try{session=searchCreate(state,settings());error();renderSearch();}catch(e){error(e);$('vigStatus').textContent='搜索未创建；旧结果已清除。';renderAnim();if(vigPlayer)vigPlayer.sync();}}
function action(fn,message){try{state=fn(state);error();clearSearch(typeof message==='function'?message(state):message);renderState();}catch(e){error(e);}}
function probe(){try{requireReady(state);const prefix=parsePrefix($('vigProbePrefix').value),legal=allowed(state.mapping,prefix);if(!legal.length)throw Error('非法前缀：不在当前目录树中');const probs=distribution(state.model,prefix);$('vigProbeResult').replaceChildren(table('前缀探针：不改变搜索状态',['token','原始概率','下一步许可'],VOCAB.map(t=>[t,fmt(probs[t]),legal.includes(t)?'允许':'屏蔽'])));error();}catch(e){$('vigProbeResult').replaceChildren();error(e);}}
function reset(){state=create();$('vigAlgorithm').value='beam';$('vigWidth').value='4';$('vigBudget').value='4';$('vigConstraint').value='yes';$('vigPrefix').value='';$('vigProbePrefix').value='a0 b0';$('vigCode').value='0:0';clearSearch();renderState();apply();}
['vigAlgorithm','vigWidth','vigBudget','vigConstraint','vigPrefix'].forEach(id=>$(id).addEventListener('input',()=>{clearSearch();error();}));
$('vigApply').addEventListener('click',apply);$('vigStep').addEventListener('click',()=>{try{session=searchStep(state,session);renderSearch();error();}catch(e){clearSearch('搜索失效。');error(e);}});$('vigRun').addEventListener('click',()=>{try{session=searchRun(state,session);renderSearch();error();}catch(e){clearSearch('搜索失效。');error(e);}});
$('vigAdd').addEventListener('click',()=>action(addNew,'N已加入新目录；旧映射与树失效，重建前拒绝搜索。'));$('vigRebuild').addEventListener('click',()=>action(rebuild,'映射与树已重建；请重新应用搜索参数。'));$('vigSwitch').addEventListener('click',()=>action(switchCodebook,s=>modelReason(s)?'一级索引已交换：旧模型语义不兼容，重建树仍不能恢复。':(indexReason(s)?'当前已处于 cb-v2 且模型已配套，但目录变更导致旧树失效，请先重建映射与树。':'当前已处于 cb-v2 且模型已配套，码本与模型仍兼容；请重新应用搜索参数。')));$('vigPaired').addEventListener('click',()=>action(loadPaired,'已载入公开配套cb-v2/model-v2并重建树；这不是自动训练。'));$('vigEmpty').addEventListener('click',()=>action(empty,'目录已清空；旧树失效，重建后也没有合法物品。'));$('vigReset').addEventListener('click',reset);
$('vigFailure').addEventListener('click',()=>{$('vigConstraint').value='no';$('vigAlgorithm').value='greedy';$('vigBudget').value='4';$('vigPrefix').value='';apply();if(session){session=searchRun(state,session);renderSearch();}});
$('vigProbe').addEventListener('click',probe);$('vigProbePrefix').addEventListener('input',()=>{$('vigProbeResult').replaceChildren();});$('vigCode').addEventListener('input',()=>{$('vigLookupResult').textContent='';});
$('vigLookup').addEventListener('click',()=>{const r=resolve(state,$('vigCode').value),labels={stale:'版本失配：旧映射不可使用',invalid:'格式无效：用0:0或0:0~0（两级0/1，后缀0–7）',collision:'基础码一对多，仍需后缀',unique:'唯一映射','no-mapping':'格式合法，但无物品映射'};$('vigLookupResult').textContent=labels[r.status]+(r.items.length?'：'+r.items.join(' / '):'');});reset();
if(globalThis.Lesson&&typeof globalThis.Lesson.attachPlayer==='function'&&$('vigPlayerMount')){
 vigPlayer=globalThis.Lesson.attachPlayer({
  mount:$('vigPlayerMount'),
  label:'前缀树约束解码播放控制',
  total:()=>session?(session.done?Math.max(1,session.depth):session.budget):4,
  current:()=>session?session.depth:0,
  intervalMs:950,
  stopOnContainer:$('vigLab'),
  reset:()=>{apply();},
  step:()=>{
   if(!session)apply();
   if(!session||session.done)return false;
   try{session=searchStep(state,session);renderSearch();error();return !session.done;}
   catch(e){clearSearch('搜索失效。');error(e);return false;}
  },
  describe:(idx)=>{
   if(!session)return '等待应用有效参数与目录版本';
   const stageName=VIG_STAGES[session.done?4:Math.min(3,idx)];
   return `深度 ${session.depth}/${session.budget} · ${stageName}（保留 ${session.beams.length} 条路径）`;
  }
 });
}
})(typeof globalThis!=='undefined'?globalThis:this);
