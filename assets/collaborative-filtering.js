(function(root){
  'use strict';
  const VERSION='qinghe-neighbors-v1',USERS=['U1','U2','U3','U4','U0'],ITEMS=['A','B','C','D','E'];
  const DEFAULT=[[1,1,0,0,0],[1,1,1,0,0],[1,0,0,1,0],[0,1,1,1,0],[0,0,0,0,0]];
  const copy=x=>JSON.parse(JSON.stringify(x));
  function integer(raw,min,max,label){if(!['number','string'].includes(typeof raw)||!/^\d+$/.test(String(raw).trim()))throw Error(`${label}需为 ${min}–${max} 的整数。`);const n=Number(raw);if(!Number.isSafeInteger(n)||n<min||n>max)throw Error(`${label}需为 ${min}–${max} 的整数。`);return n;}
  function matrix(raw=DEFAULT){if(!Array.isArray(raw)||raw.length!==USERS.length||Array.from(raw).some(row=>!Array.isArray(row)||row.length!==ITEMS.length||Array.from(row).some(x=>x!==0&&x!==1)))throw Error('矩阵须为 5×5，单元只能为数值 0 或 1。');return raw.map(row=>row.slice());}
  function config(raw={}){const c={mode:'user',user:'U1',neighbors:2,minCommon:1,normalization:'weighted',seen:true,topK:3,...raw};if(!['user','item'].includes(c.mode)||!USERS.includes(c.user)||!['weighted','sum'].includes(c.normalization)||typeof c.seen!=='boolean')throw Error('请选择公开的模式、用户与分数约定。');c.neighbors=integer(c.neighbors,1,4,'邻居上限 L');c.minCommon=integer(c.minCommon,1,5,'最少共同交互数');c.topK=integer(c.topK,1,5,'返回上限 K');return c;}
  function cosine(a,b){if(!Array.isArray(a)||!Array.isArray(b)||!a.length||a.length!==b.length||Array.from(a).concat(Array.from(b)).some(x=>x!==0&&x!==1))throw Error('余弦输入须为等长非空二元向量。');const products=a.map((x,i)=>x*b[i]),dot=products.reduce((s,x)=>s+x,0),left=a.reduce((s,x)=>s+x*x,0),right=b.reduce((s,x)=>s+x*x,0);return {dot,left,right,normLeft:Math.sqrt(left),normRight:Math.sqrt(right),products,value:left&&right?dot/Math.sqrt(left*right):null};}
  function similarities(input,mode){const data=matrix(input);if(!['user','item'].includes(mode))throw Error('未知相似度轴。');const ids=mode==='user'?USERS:ITEMS,vectors=mode==='user'?data:ITEMS.map((_,i)=>data.map(row=>row[i]));return {ids:ids.slice(),vectors,values:vectors.map(a=>vectors.map(b=>cosine(a,b)))};}
  // Use a transitive 12-decimal sort key so roundoff does not decide mathematical ties.
  const rankKey=x=>Math.round(x*1e12);
  function neighborhood(sim,id,c){const index=sim.ids.indexOf(id);return sim.ids.map((other,j)=>({id:other,...sim.values[index][j]})).filter(x=>x.id!==id&&x.value!==null&&x.value>0&&x.dot>=c.minCommon).sort((a,b)=>rankKey(b.value)-rankKey(a.value)||a.id.localeCompare(b.id,'en')).slice(0,c.neighbors);}
  function run(raw={},input=DEFAULT){
    const c=config(raw),data=matrix(input),userIndex=USERS.indexOf(c.user),history=ITEMS.filter((_,i)=>data[userIndex][i]===1),sim=similarities(data,c.mode);
    const userNeighbors=c.mode==='user'?neighborhood(sim,c.user,c):null;
    const rows=ITEMS.map((id,itemIndex)=>{
      const neighbors=c.mode==='user'?userNeighbors:neighborhood(sim,id,c);
      const terms=neighbors.map(n=>{const observed=c.mode==='user'?data[USERS.indexOf(n.id)][itemIndex]:data[userIndex][ITEMS.indexOf(n.id)];return {neighbor:n.id,similarity:n.value,common:n.dot,observed,contribution:n.value*observed};});
      const numerator=terms.reduce((s,t)=>s+t.contribution,0),denominator=terms.reduce((s,t)=>s+t.similarity,0),score=denominator>0?(c.normalization==='weighted'?numerator/denominator:numerator):null;
      return {id,seen:history.includes(id),terms,numerator,denominator,score,status:score===null?'no_neighbors':numerator===0?'no_support':'supported'};
    });
    const eligible=rows.filter(r=>!c.seen||!r.seen),ranking=eligible.filter(r=>r.status==='supported').sort((a,b)=>rankKey(b.score)-rankKey(a.score)||a.id.localeCompare(b.id,'en')).slice(0,c.topK);
    return {version:VERSION,config:c,matrix:data,history,similarities:sim,userNeighbors,rows,eligible:eligible.map(r=>r.id),ranking,ones:data.flat().reduce((s,x)=>s+x,0),cells:USERS.length*ITEMS.length};
  }
  function compare(raw={},input=DEFAULT){const c=config(raw);return ['user','item'].map(mode=>run({...c,mode},input));}
  function setCell(input,user,item,value){const data=matrix(input);if(!USERS.includes(user)||!ITEMS.includes(item)||(value!==0&&value!==1))throw Error('单元身份或二元值无效。');data[USERS.indexOf(user)][ITEMS.indexOf(item)]=value;return data;}
  const api={VERSION,USERS:USERS.slice(),ITEMS:ITEMS.slice(),DEFAULT:copy(DEFAULT),integer,matrix,config,cosine,similarities,neighborhood,run,compare,setCell};root.CollaborativeFiltering=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;if(typeof document==='undefined')return;
  const $=id=>document.getElementById(id),esc=root.Lesson.escape,fmt=n=>n===null?'未定义':Number(n.toFixed(6)).toString();
  const status={no_neighbors:'无有效邻居：未定义',no_support:'0：无正反馈支持',supported:'有邻居支持'};
  let data=matrix(),stage=0,result=null;
  function table(headers,rows){return '<div class="table-scroll"><table class="cf-table"><thead><tr>'+headers.map(h=>`<th>${esc(h)}</th>`).join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>`<td>${esc(String(x))}</td>`).join('')+'</tr>').join('')+'</tbody></table></div>';}
  function options(){return {mode:$('cfMode').value,user:$('cfUser').value,neighbors:$('cfNeighbors').value,minCommon:$('cfCommon').value,normalization:$('cfNormalization').value,seen:$('cfSeen').checked,topK:$('cfTopK').value};}
  function drawMatrix(){$('cfMatrix').innerHTML='<div class="table-scroll"><table class="cf-matrix"><caption>已知交互矩阵：勾选为 1，未勾选为 0（没有记录正反馈）</caption><thead><tr><th>用户 / 物品</th>'+ITEMS.map(id=>`<th>${id}</th>`).join('')+'</tr></thead><tbody>'+USERS.map((u,ui)=>`<tr><th>${u}${u==='U0'?'（初始新用户）':''}</th>${ITEMS.map((id,ii)=>`<td><label><input type="checkbox" data-user="${u}" data-item="${id}" aria-label="${u} 与 ${id} 的已知交互" ${data[ui][ii]?'checked':''}><span>${data[ui][ii]}</span></label></td>`).join('')}</tr>`).join('')+'</tbody></table></div>';}
  function invalidate(){stage=0;result=null;for(const id of ['cfStats','cfSimilarity','cfCommonTable','cfNeighborTable','cfScores','cfRanking','cfComparison'])$(id).innerHTML='';$('cfMath').textContent='';$('cfBoundary').textContent='';$('cfError').textContent='';render();}
  function drawGraph(row) {
    const active = row && result.config.mode==='item';
    const selected = active ? row.terms.map(term => term.neighbor) : [];
    const tied = new Set();
    if(active && selected.length===result.config.neighbors) {
      const all = neighborhood(result.similarities,row.id,{...result.config,neighbors:ITEMS.length});
      for(const other of all.slice(selected.length)) {
        if(rankKey(other.value)===rankKey(row.terms.at(-1).similarity)) tied.add(other.id);
      }
    }
    const y = index => 22+index*38;
    const edges = [];
    const nodes = [];
    USERS.forEach((user,i)=>{
      nodes.push(`<text x="16" y="${y(i)+5}" fill="${user===$('cfUser').value?'#234ba4':'#52677f'}">${user}</text>`);
      ITEMS.forEach((item,k)=>{
        if(!data[i][k]) return;
        const stroke = selected.includes(item) ? '#188778' : tied.has(item) ? '#b96532' : '#adbfd2';
        edges.push(`<path d="M52 ${y(i)} L247 ${y(k)}" stroke="${stroke}" stroke-width="2" stroke-dasharray="${tied.has(item)?'5 3':'none'}"/>`);
      });
    });
    ITEMS.forEach((item,k)=>{
      const stroke = selected.includes(item) ? '#188778' : tied.has(item) ? '#b96532' : '#adbfd2';
      nodes.push(`<rect x="247" y="${y(k)-14}" width="38" height="28" rx="5" fill="${active && item===row.id?'#edf2ff':'white'}" stroke="${stroke}" stroke-dasharray="${tied.has(item)?'4 2':'none'}"/>
        <text x="266" y="${y(k)+5}" text-anchor="middle" fill="#23364b">${item}</text>`);
    });
    $('cfGraph').innerHTML=`<svg viewBox="0 0 300 198" style="width:100%;max-width:400px" role="img" aria-label="当前用户与图书的交互边">${edges.join('')}${nodes.join('')}</svg>`;
    const columns = $('cfMatrix').querySelectorAll?.('tr');
    columns?.forEach(tr=>ITEMS.forEach((item,k)=>{
      tr.children[k+1].className = selected.includes(item) ? 'cf-selected' : tied.has(item) ? 'cf-tied' : '';
    }));
  }
  function render(){
    drawGraph();
    ['cfStatsPanel','cfSimilarityPanel','cfNeighborPanel','cfScorePanel'].forEach((id,i)=>{$(id).hidden=stage<i+1;});
    let c;try{c=config(options());}catch(e){stage=0;result=null;$('cfStage').textContent='0/4 · 配置无效；旧相似度和推荐已清除。';$('cfError').textContent=e.message;$('cfNext').disabled=true;$('cfCompare').disabled=true;$('cfItem').disabled=true;return;}
    $('cfError').textContent='';$('cfNext').disabled=stage===4;$('cfCompare').disabled=false;$('cfItem').disabled=stage<3;$('cfStage').textContent=`${stage}/4 · ${['编辑矩阵与冻结约定','确认交互与候选','计算共同交互与余弦','截断邻居并追踪贡献','归一化、过滤与推荐'][stage]}`;
    if(!stage)return;
    result=run(c,data);const r=result;
    $('cfStats').innerHTML=`<p>当前矩阵共有 ${r.ones}/${r.cells} 个单元记录了正反馈，密度为 ${fmt(r.ones/r.cells*100)}%。${esc(c.user)} 的已知交互：${r.history.join('、')||'空'}；输出候选：${r.eligible.join('、')||'空'}。相似度计算仍基于完整矩阵，已看过滤只作用于输出列表。</p>`;
    if(stage>=2){const sim=r.similarities;$('cfSimilarity').innerHTML=table(['余弦',...sim.ids],sim.ids.map((id,i)=>[id,...sim.values[i].map(x=>fmt(x.value))]));$('cfCommonTable').innerHTML=table(['共同正反馈数',...sim.ids],sim.ids.map((id,i)=>[id,...sim.values[i].map(x=>x.dot)]));}
    if(stage>=3){detail();}
    if(stage>=4){$('cfScores').innerHTML=table(['物品','加权和','相似度和','最终分数','证据状态','已交互（seen）'],r.rows.map(x=>[x.id,fmt(x.numerator),fmt(x.denominator),fmt(x.score),status[x.status],x.seen?'是':'否']));$('cfRanking').innerHTML=r.ranking.length?'<ol>'+r.ranking.map(x=>`<li><strong>${x.id}</strong><span>${fmt(x.score)}</span></li>`).join('')+'</ol>':'<p>没有有支持的可推荐候选。本章不自动回退、不强行填满 K。</p>';$('cfBoundary').textContent=`最多返回 K = ${c.topK} 项，实际返回 ${r.ranking.length} 项。${c.normalization==='weighted'?'当前分数为相似度权重中的正反馈支持占比。':'当前分数为相似度加权和，可能大于 1。'}两者都不是点击概率。0 分与未定义单独展示，均不填入推荐列表。`;}
  }
  function detail(){if(!result||stage<3)return;const c=result.config,row=result.rows.find(x=>x.id===$('cfItem').value)||result.rows[0];drawGraph(row);$('cfNeighborTable').innerHTML=table([c.mode==='user'?'邻居用户':'邻居物品','共同交互','余弦','目标交互指示','本项贡献','归一化分母'],row.terms.map(t=>[t.neighbor,t.common,fmt(t.similarity),t.observed,fmt(t.contribution),c.normalization==='weighted'?(t.observed?'计入':'无正反馈也计入'):'未归一化']));
    const label=c.mode==='user'?`${c.user} 的 Top-L 用户邻居（所有候选共用）`:`${row.id} 在完整物品图中的 Top-L 邻居（不先筛目标用户已看项）`;
    $('cfMath').textContent=`${label}\n${row.terms.map(t=>`${fmt(t.similarity)} × ${t.observed} = ${fmt(t.contribution)} (${t.neighbor})`).join('\n')||'没有满足条件的邻居。'}\n加权和 = ${fmt(row.numerator)}；相似度和 = ${fmt(row.denominator)}\n${c.normalization==='weighted'?'归一化分数 = 加权和 / 相似度和':'不归一化分数 = 加权和'} = ${fmt(row.score)}\n${status[row.status]}。自邻居已排除；零相似度与未定义项不进入邻域。`;
  }
  $('cfMatrix').addEventListener('change',e=>{const input=e.target;if(!input.dataset.user)return;data=setCell(data,input.dataset.user,input.dataset.item,input.checked?1:0);const span=input.nextElementSibling;if(span)span.textContent=input.checked?'1':'0';invalidate();});
  ['cfMode','cfUser','cfNormalization','cfSeen'].forEach(id=>$(id).addEventListener('change',invalidate));['cfNeighbors','cfCommon','cfTopK'].forEach(id=>$(id).addEventListener('input',invalidate));
  $('cfItem').addEventListener('change',detail);
  $('cfNext').addEventListener('click',()=>{stage=Math.min(4,stage+1);render();});
  $('cfCompare').addEventListener('click',()=>{try{const c=config(options());stage=4;render();const rows=compare(c,data);$('cfComparison').innerHTML=table(['方法（同矩阵与相同参数）','推荐顺序','推荐分数'],rows.map(r=>[r.config.mode==='user'?'UserCF':'ItemCF',r.ranking.map(x=>x.id).join(' → ')||'空',r.ranking.map(x=>fmt(x.score)).join('、')||'无可评分推荐']))+'<p class="small">这是相同条件下的两种邻域机制对照；要比较实际推荐效果，仍需在留出测试标签上按 C.02 协议评估。</p>';}catch(e){invalidate();$('cfError').textContent=e.message;}});
  $('cfCold').addEventListener('click',()=>{const u=$('cfUser').value;for(const id of ITEMS)data=setCell(data,u,id,0);drawMatrix();invalidate();});
  $('cfTie').addEventListener('click',()=>{
    data=matrix();
    $('cfMode').value='item';
    $('cfUser').value='U3';
    $('cfItem').value='D';
    $('cfNeighbors').value='2';
    $('cfCommon').value='1';
    $('cfTopK').value='3';
    $('cfNormalization').value='weighted';
    $('cfSeen').checked=false;
    drawMatrix();
    invalidate();
    stage=3;
    render();
  });
  $('cfReset').addEventListener('click',()=>{data=matrix();$('cfMode').value='user';$('cfUser').value='U1';$('cfNeighbors').value='2';$('cfCommon').value='1';$('cfNormalization').value='weighted';$('cfSeen').checked=true;$('cfTopK').value='3';$('cfItem').value='C';drawMatrix();invalidate();});
  drawMatrix();render();
})(typeof globalThis!=='undefined'?globalThis:window);
