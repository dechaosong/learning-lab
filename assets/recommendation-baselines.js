(function(root){
  'use strict';
  function freeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}
  const TIME=10,VERSION='qinghe-baselines-v1',DIMENSIONS=freeze(['科普','故事','户外']);
  const ITEMS=freeze([
    {id:'A',title:'微观世界',availableAt:0,vector:[1,0,0]},
    {id:'B',title:'街角故事',availableAt:0,vector:[0,1,0]},
    {id:'C',title:'科学家的故事',availableAt:0,vector:[1,1,0]},
    {id:'D',title:'山间路线',availableAt:0,vector:[0,0,1]},
    {id:'E',title:'野外观察笔记',availableAt:0,vector:[1,0,1]},
    {id:'F',title:'新书：科学故事集',availableAt:9,vector:[2,1,0]},
    {id:'Z',title:'待补标签的书',availableAt:0,vector:[0,0,0]},
    {id:'X',title:'未来上架的书',availableAt:11,vector:[1,1,1]}
  ]);
  const rows=[
    ['u1','A',1],['u4','A',2],['u5','A',3],['u6','A',4],['u7','A',5],['u1','A',6],
    ['u2','B',7],['u4','B',7],['u5','B',8],['u6','B',9],['u7','B',9],
    ['u1','C',6],['u2','C',3],['u8','C',8],['u9','C',2],
    ['u3','D',5],['u4','D',3],['u8','D',7],['u3','E',9],['u9','E',4],['u0','Z',4],
    ['u5','D',1],['u6','D',2],['u7','D',4],['u9','D',6],
    ['u1','D',10],['u2','A',11],['u1','E',8,11],['u1','X',11]
  ];
  const EVENTS=freeze(rows.map((r,i)=>({id:'e'+String(i+1).padStart(2,'0'),user:r[0],item:r[1],time:r[2],knownAt:r[3]===undefined?r[2]:r[3],type:'click'})));
  const USERS=freeze({u1:'小林：科普与故事',u2:'小周：故事为主',u3:'小许：户外为主',u0:'小顾：仅有零标签历史',new:'新用户：暂无历史'});
  const DEFAULT=freeze({user:'u1',window:3,topK:3,filterSeen:true,profileMode:'history',preferences:[1,0,0],availability:'normal'});
  const clone=x=>JSON.parse(JSON.stringify(x));
  function integer(raw,min,max,name){if(!['string','number'].includes(typeof raw)||!/^\d+$/.test(String(raw).trim()))throw Error(name+'须为 '+min+'–'+max+' 的整数。');const n=Number(raw);if(!Number.isSafeInteger(n)||n<min||n>max)throw Error(name+'须为 '+min+'–'+max+' 的整数。');return n;}
  function vector(v){if(!Array.isArray(v)||v.length!==3||v.some(x=>typeof x!=='number'||!Number.isInteger(x)||x<0||x>5))throw Error('物品/显式偏好向量须为三个 0–5 整数。');return v.slice();}
  function config(raw={}){const c={...DEFAULT,...raw};if(!Object.hasOwn(USERS,c.user))throw Error('未知用户。');c.window=integer(c.window,1,10,'近期窗口');c.topK=integer(c.topK,1,7,'Top-k');if(typeof c.filterSeen!=='boolean')throw Error('seen 过滤开关无效。');if(!['history','explicit'].includes(c.profileMode)||!['normal','none'].includes(c.availability))throw Error('画像模式或可用候选设置无效。');c.preferences=vector(c.preferences);return c;}
  function cosine(a,b){if(!Array.isArray(a)||!Array.isArray(b)||a.length!==3||b.length!==3||[...a,...b].some(x=>typeof x!=='number'||!Number.isFinite(x)||x<0||x>5||(x!==0&&x<1e-6)))throw Error('余弦只接受本页三维非负向量，非零分量范围 1e-6–5。');const products=a.map((x,i)=>x*b[i]),dot=products.reduce((s,x)=>s+x,0),normA=Math.hypot(...a),normB=Math.hypot(...b);return {products,dot,normA,normB,score:normA&&normB?Math.min(1,Math.max(0,dot/normA/normB)):null};}
  function validateData(items,events){if(!Array.isArray(items)||!Array.isArray(events))throw Error('数据应为数组。');const itemIds=new Set(),eventIds=new Set();for(const item of items){if(!item||typeof item.id!=='string'||!item.id||itemIds.has(item.id)||typeof item.title!=='string'||!Number.isSafeInteger(item.availableAt)||item.availableAt<0)throw Error('物品身份、上架时间或标题无效。');vector(item.vector);itemIds.add(item.id);}for(const e of events){const item=e&&items.find(i=>i.id===e.item);if(!e||typeof e.id!=='string'||!e.id||eventIds.has(e.id)||typeof e.user!=='string'||!e.user||!item||e.type!=='click'||!Number.isSafeInteger(e.time)||e.time<0||!Number.isSafeInteger(e.knownAt)||e.knownAt<e.time||item.availableAt>e.time)throw Error('行为身份、类型或时间不合法。');eventIds.add(e.id);}return true;}
  function observed(items=ITEMS,events=EVENTS){validateData(items,events);const available=items.filter(i=>i.availableAt<=TIME);const audit=events.map(e=>{const reasons=[];if(e.time>=TIME)reasons.push('事件发生时间不早于 T');if(e.knownAt>TIME)reasons.push('截至 T 尚未到达系统');if(!available.some(i=>i.id===e.item))reasons.push('物品在 T 尚未上架');return {event:clone(e),included:reasons.length===0,reasons};});return {items:available.map(clone),events:audit.filter(x=>x.included).map(x=>x.event),audit};}
  function profile(user,known,items,mode='history',preferences=[1,0,0]){const events=known.filter(e=>e.user===user),ids=[...new Set(events.map(e=>e.item))].sort(),history=ids.map(id=>items.find(i=>i.id===id)).filter(Boolean);let values;if(mode==='explicit')values=vector(preferences);else if(mode==='history')values=history.length?[0,1,2].map(k=>history.reduce((sum,i)=>sum+i.vector[k],0)/history.length):[0,0,0];else throw Error('画像模式无效。');const norm=Math.hypot(...values),reason=norm?'':mode==='history'&&!history.length?'没有已知交互历史':'画像为零向量，没有可比较方向';return {events:events.map(clone),seen:ids,history:history.map(clone),sum:[0,1,2].map(k=>history.reduce((s,i)=>s+i.vector[k],0)),vector:values,norm,reason,mode};}
  function rank(rows,field,topK){return rows.filter(r=>r.eligible&&r[field]!==null).slice().sort((a,b)=>b[field]-a[field]||(a.id<b.id?-1:a.id>b.id?1:0)).slice(0,topK);}
  function run(raw={},data={items:ITEMS,events:EVENTS}){
    const cfg=config(raw),past=observed(data.items,data.events),p=profile(cfg.user,past.events,past.items,cfg.profileMode,cfg.preferences),lower=TIME-cfg.window;
    const rows=past.items.map(item=>{const all=past.events.filter(e=>e.item===item.id),recent=all.filter(e=>e.time>=lower),seen=p.seen.includes(item.id),eligible=cfg.availability==='normal'&&!(cfg.filterSeen&&seen),math=cosine(p.vector,item.vector);return {...clone(item),allCount:all.length,recentCount:recent.length,allEvents:all.map(e=>e.id),recentEvents:recent.map(e=>e.id),seen,eligible,excluded:cfg.availability==='none'?'模拟全部下架':cfg.filterSeen&&seen?'已交互 seen 过滤':'',math,contentScore:math.score};});
    const all=rank(rows,'allCount',cfg.topK),recent=rank(rows,'recentCount',cfg.topK),fallback=p.norm===0,content=fallback?rank(rows,'recentCount',cfg.topK):rank(rows,'contentScore',cfg.topK);
    return {cfg,time:TIME,lower,past,profile:p,rows,candidateCount:rows.filter(r=>r.eligible).length,scorableCount:rows.filter(r=>r.eligible&&r.contentScore!==null).length,lists:{all,recent,content},fallback,fallbackReason:fallback?p.reason+'；整路回退到近期热门，同分按 ID。':'',version:VERSION};
  }
  const api={TIME,VERSION,DIMENSIONS,ITEMS,EVENTS,USERS,DEFAULT,integer,vector,config,cosine,validateData,observed,profile,rank,run};root.RecommendationBaselines=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof document==='undefined')return;const $=id=>document.getElementById(id);if(!$('rbLab'))return;let stage=0,result=null;
  function el(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);return n;}
  function table(target,headers,rows){target.replaceChildren();const t=el('table');t.className='rb-table';const head=el('thead'),hr=el('tr');headers.forEach(h=>hr.append(el('th',h)));head.append(hr);t.append(head);const body=el('tbody');rows.forEach(row=>{const tr=el('tr');row.forEach((v,index)=>{
      const cell=el('td');
      if(target===$('rbScores') && index===0){
        const button=el('button',v);
        button.type='button';
        button.className='btn';
        button.addEventListener('click',()=>{
          $('rbItem').value=v;
          detail();
        });
        cell.append(button);
      }else if(target===$('rbScores') && index===6 && v.score!==null){
        const meter=el('meter');
        meter.min=0;
        meter.max=1;
        meter.value=v.score;
        meter.title='余弦 '+fmt(v.score);
        cell.append(meter,el('span',' '+fmt(v.score)));
      }else{
        cell.textContent=target===$('rbScores') && index===6 ? (v.normB===0?'缺属性':'画像无方向') : String(v);
      }
      tr.append(cell);
    });body.append(tr);});t.append(body);target.append(t);}
  function read(){return {user:$('rbUser').value,window:$('rbWindow').value,topK:$('rbTopK').value,filterSeen:$('rbSeen').checked,profileMode:$('rbMode').value,preferences:$('rbMode').value==='explicit'?['rbScience','rbStory','rbOutdoor'].map(id=>integer($(id).value,0,5,'显式偏好')):DEFAULT.preferences.slice(),availability:$('rbAvailability').value};}
  function clear(){stage=0;result=null;for(const id of ['rbHistoryPanel','rbCountsPanel','rbProfilePanel','rbScoresPanel'])$(id).hidden=true;$('rbStage').textContent='0/4 · 输入已改变，旧结果失效。';$('rbNext').disabled=false;$('rbError').textContent='';$('rbItem').disabled=true;for(const id of ['rbScience','rbStory','rbOutdoor'])$(id).disabled=$('rbMode').value!=='explicit';}
  function safe(fn){try{fn();$('rbError').textContent='';}catch(e){clear();$('rbError').textContent=e.message;}}
  const fmt=x=>x===null?'未定义':Number(x.toFixed(6)).toString();
  function detail(){if(!result)return;const row=result.rows.find(r=>r.id===$('rbItem').value);if(!row)return;const m=row.math;$('rbMath').textContent='用户画像 ['+result.profile.vector.map(fmt).join(', ')+']\n物品 '+row.id+' 属性 ['+row.vector.join(', ')+']\n逐项乘积 ['+m.products.map(fmt).join(', ')+']，点积 '+fmt(m.dot)+'\n范数 '+fmt(m.normA)+' × '+fmt(m.normB)+'；余弦 '+fmt(m.score)+'\n上架时刻 '+row.availableAt+'，全期计数 '+row.allCount+'，近期计数 '+row.recentCount+'；'+(row.eligible?'在共同候选池内':row.excluded)+(m.score===null?'。零向量没有方向，未定义不能写成 0。':'。余弦是属性匹配分，不是真实喜欢概率。');}
  function render(){
    $('rbStage').textContent=stage+'/4 · '+['准备','截止时间与共同候选池','全期 / 近期计数','用户画像与已知偏好','三基线排序与逐项分数'][stage];$('rbNext').disabled=stage===4;
    [['rbHistoryPanel',1],['rbCountsPanel',2],['rbProfilePanel',3],['rbScoresPanel',4]].forEach(([id,n])=>$(id).hidden=stage<n);
    if(stage>=1){$('rbCutoff').textContent='观察时刻 T = 10。全期 [0,10)，近期 ['+result.lower+',10)。记录须早于 10 发生，最迟于 10 到达系统；当前可用 '+result.past.events.length+' 条 / 原始 '+result.past.audit.length+' 条。共同候选 '+result.candidateCount+' 个。';table($('rbAudit'),['记录','用户 / 物品','发生 / 到达时刻','是否采用'],result.past.audit.map(x=>[x.event.id,x.event.user+' / '+x.event.item,x.event.time+' / '+x.event.knownAt,x.included?'采用':x.reasons.join('；')]));$('rbEligibility').textContent=result.rows.map(r=>r.id+': '+(r.eligible?'可推荐':r.excluded)).join('；')+'。X 在第 11 天才上架，不进入候选池。';}
    if(stage>=2)table($('rbCounts'),['物品','全期点击','全期事件 ID','近期点击','近期事件 ID'],result.rows.map(r=>[r.id+' '+r.title,r.allCount,r.allEvents.join(', ')||'无',r.recentCount,r.recentEvents.join(', ')||'无']));
    if(stage>=3){$('rbProfileText').textContent='本用户已知行为 '+result.profile.events.length+' 条；去重交互物品 '+(result.profile.seen.join(', ')||'无')+'。历史向量之和 ['+result.profile.sum.join(', ')+']。'+(result.cfg.profileMode==='history'?(result.profile.history.length?'按去重物品数 '+result.profile.history.length+' 求平均':'历史为空，没有可求均值的向量；零向量仅作回退占位，不是空集均值'):'本次采用用户明确填写的三个权重')+(result.cfg.profileMode==='history'&&!result.profile.history.length?'，回退占位向量 = [':'，画像 = [')+result.profile.vector.map(fmt).join(', ')+']；范数='+fmt(result.profile.norm)+'。'+(result.fallbackReason||'画像非零，可执行内容余弦。');table($('rbProfileItems'),['画像历史','科普','故事','户外'],result.profile.history.map(i=>[i.id,i.vector[0],i.vector[1],i.vector[2]]));$('rbBars').replaceChildren();result.profile.vector.forEach((v,i)=>{const bar=el('div');bar.className='rb-bar';bar.append(el('span',DIMENSIONS[i]+' '+fmt(v)));const track=el('div');track.className='rb-bar-track';const fill=el('i');fill.style.width=(v/5*100)+'%';track.append(fill);bar.append(track);$('rbBars').append(bar);});}
    if(stage>=4){$('rbRankings').replaceChildren();for(const [key,title] of [['all','全期热门'],['recent','近期热门'],['content','内容画像']]){const card=el('article');card.className='rb-ranking';card.append(el('h4',title+' · '+result.lists[key].length+' 本'));if(key==='content')card.append(el('p',result.fallback?result.fallbackReason:'按余弦排序；缺属性物品无分，不补成 0。'));const list=el('ol');for(const row of result.lists[key]){const score=key==='all'?row.allCount:key==='recent'||result.fallback?row.recentCount:row.contentScore;list.append(el('li',row.id+' '+row.title+' · '+(key==='content'&&!result.fallback?'余弦 ':'点击 ')+fmt(score)));}card.append(list);if(!result.lists[key].length)card.append(el('p','没有可推荐项，直接返回空列表，不强行补造候选。'));$('rbRankings').append(card);}table($('rbScores'),['物品','共同候选','全期 / 近期','向量','点积','范数乘积','余弦'],result.rows.map(r=>[r.id,r.eligible?'是':r.excluded,r.allCount+' / '+r.recentCount,'['+r.vector.join(', ')+']',fmt(r.math.dot),fmt(r.math.normA*r.math.normB),r.math]));const previous=$('rbItem').value;$('rbItem').replaceChildren();result.rows.forEach(r=>{const o=el('option',r.id+' '+r.title);o.value=r.id;$('rbItem').append(o);});$('rbItem').value=result.rows.some(r=>r.id===previous)?previous:(result.rows.some(r=>r.id==='F')?'F':result.rows[0]?.id||'');$('rbItem').disabled=!result.rows.length;detail();$('rbBoundary').textContent='共同候选 '+result.candidateCount+'；在当前画像下内容余弦有定义的候选 '+result.scorableCount+'。'+(result.fallback?'内容路线实际使用明确回退，不把点击数标成余弦。':'余弦 = 0 表示当前坐标无重合，不代表用户不喜欢；余弦未定义的候选不参加内容排序。')+' 三条路线只展示生成的推荐列表，不涉及未来留出标签的离线打分。';}
  }
  function reset(){for(const [id,v] of Object.entries({rbUser:'u1',rbWindow:'3',rbTopK:'3',rbMode:'history',rbScience:'1',rbStory:'0',rbOutdoor:'0',rbAvailability:'normal'}))$(id).value=v;$('rbSeen').checked=true;clear();}
  $('rbNext').addEventListener('click',()=>safe(()=>{if(!result)result=run(read());stage=Math.min(4,stage+1);render();}));$('rbCompare').addEventListener('click',()=>safe(()=>{result=run(read());stage=4;render();}));$('rbReset').addEventListener('click',reset);
  for(const id of ['rbUser','rbMode','rbAvailability','rbSeen'])$(id).addEventListener('change',clear);for(const id of ['rbWindow','rbTopK','rbScience','rbStory','rbOutdoor'])$(id).addEventListener('input',clear);$('rbItem').addEventListener('change',detail);
  table($('rbCatalog'),['书号 / 书名','上架时刻','科普','故事','户外'],ITEMS.map(i=>[i.id+' '+i.title,i.availableAt,...i.vector]));reset();
})(typeof globalThis!=='undefined'?globalThis:window);
