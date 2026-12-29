'use strict';

// A small, visible UI adapter shared by the embedded tryout and the exported HTML.
// User functions always run in a fresh sandbox. Only structured data goes into the view.
function mountProduct(root,name,code,sandbox,standalone=false) {
  const station=name==='station', key='ll-product-v1-'+name+'-'+location.pathname;
  const app=root.shadowRoot || root.attachShadow({mode:'open'});
  const get=id=>app.getElementById(id);
  const esc=x=>String(x).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const format=x=>x===null?'—':Number(x).toFixed(4);
  const dump=obj=>JSON.stringify(obj,null,2);
  const table=(head,rows)=>' <div class="scroll" tabindex="0"><table><thead><tr>'+head.map(h=>'<th>'+esc(h)+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const form=station ? `<label>听众<input id="user" list="accounts" value="U1" maxlength="30"></label><datalist id="accounts"></datalist>
    <label>每路取几期<select id="width"><option>1</option><option>2</option><option selected>4</option><option>8</option><option>12</option></select></label>
    <label>重复主题扣分<select id="penalty"><option>0</option><option selected>0.08</option><option>0.4</option><option>1</option></select></label>
    <button type="submit" class="go">换一屏</button>` :
    `<label class="grow">需求或追问<input id="ask" autocomplete="off" value="帮我选两节数据课，每节不超过25分钟，喜欢图解和实操"></label>
    <button class="go" type="submit">发送</button>
    <div class="line"><button data-prompt="总共只有30分钟" type="button">总共 30 分钟</button><button type="button" data-prompt="摄影课，每节20分钟">换摄影课</button>
    <button type="button" id="forget">清除记忆</button><label><input type="checkbox" id="follow" checked> 追问沿用上次目标</label></div>
    <label>工具异常<select id="fault"><option value="">无</option><option value="once">首次超时</option><option value="always">持续超时</option><option value="mismatch">回执错配</option></select></label>
    <label>执行预算<select id="limit"><option selected>3</option><option>2</option><option>1</option><option>0</option></select></label>`;
  app.innerHTML=`<style>
    :host{display:block;min-width:0;font:15px/1.7 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;color:#203952}
    *{box-sizing:border-box}main{background:white;border:1px solid #d0ddec;border-radius:15px;overflow:hidden}
    header{padding:20px 25px;background:${station?'#154751':'#233f69'};color:white;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
    h2{font:600 23px/1.4 "Songti SC",serif;margin:0}h3{font-size:16px;line-height:1.5;margin:5px 0 8px}
    main>div{padding:20px 24px}p,h3,b,label,small,button,summary{overflow-wrap:anywhere}p{margin:8px 0}
    small{display:block;color:#506b83;font-size:13px}header span{font-size:12px;color:#e1f5ff}
    input,button,select,textarea{font:inherit;font-size:16px;line-height:1.5;color:inherit;max-width:100%;min-width:0;background:white;padding:10px 12px;border:1px solid #848995;border-radius:12px;min-height:46px;touch-action:manipulation}
    :is(input,button,select,textarea,summary):focus-visible{outline:3px solid #005dcb;outline-offset:2px}
    label:has(input[type=checkbox]){display:flex;align-items:center;gap:9px;min-height:44px;cursor:pointer}
    input[type=checkbox]{width:21px;height:21px;min-height:21px;margin:0;padding:0;flex:none;accent-color:#005dcb;cursor:pointer}
    @media(forced-colors:none){
      input[type=checkbox]{appearance:none;display:grid;place-items:center;border-radius:6px}
      input[type=checkbox]:checked{background:#005dcb;border-color:#005dcb}
      input[type=checkbox]:checked::before{content:"";width:10px;height:5px;transform:translateY(-1px) rotate(-45deg);border:solid white;border-width:0 0 2.5px 2.5px}
    }
    #ask{width:100%}#user{width:118px}input:not([type=checkbox]),select{display:block;margin-top:3px}
    button{cursor:pointer;min-width:44px;font-size:15px;border-radius:24px}button:hover{background:#eef5ff}button.go{background:#005dcb;color:white;border-color:#005dcb}button:disabled{opacity:.65}
    label{display:block;min-width:0;max-width:100%;color:#405c78;font-size:14px}form,.line{display:flex;align-items:flex-end;flex-wrap:wrap;gap:10px}
    .line{width:100%;align-items:center;margin:8px 0}.grow{flex:1 0 min(280px,100%);min-width:0}
    #status{font-size:13px;min-height:1.5em;color:#9f461e;margin:6px 0}
    .shelf{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(195px,100%),1fr));gap:12px;margin:12px 0}
    article{background:#f3f7fe;padding:16px;border-radius:10px;min-width:0;border:1px solid #dee8f6}
    article:nth-child(2){background:#eff9f6;border-color:#d1eee6}article:nth-child(3){background:#fcf7ef;border-color:#efe5cf}
    article button{margin-top:12px}b{color:#126959}summary{font-weight:600;font-size:14px;cursor:pointer}
    details{border-top:1px solid #e1e8f0;padding:14px 0 8px;margin-top:12px}
    pre,textarea{display:block;white-space:pre-wrap;overflow-wrap:anywhere;width:100%;font:13px/1.6 ui-monospace,monospace;padding:12px;background:#f6f9fd;max-height:350px;overflow:auto}
    textarea{font-size:16px;min-height:210px;margin:10px 0} .scroll{overflow:auto;margin:10px 0;max-height:330px}
    table{width:100%;border-collapse:collapse;white-space:nowrap;font-size:13px;font-variant-numeric:tabular-nums}
    th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #e4ebf4}th{background:#edf4fa}
    .trace{margin:10px 0;border-left:2px solid #b6cbed;padding-left:12px}.trace p{font-size:14px}
    @media(max-width:510px){main>div,header{padding:15px}.grow{flex-basis:100%}article{padding:13px}}
  </style>
  <main><header><h2>${station?'声间 · 个人电台':'两节课 · 选课助手'}</h2><span>${station?'阅读节目短文 · 记录反馈':'本地分类器 · 只读工具'}</span></header>
  <div><form id="controls">${form}</form><p role="status" id="status"></p><div id="display"></div>
  <details id="dataset"><summary>更换数据与导出</summary>
    <p>${station?'保留 items 目录和 events 曝光数组。at 是结算轮次，y 为 0 或 1。新节目可以没有曝光。':'修改课程数组，可添加新主题。每行包含 id、title、topic、minutes、author、tags 和 heat。时长未知填 null。'}</p>
    <small>仅在本机处理。先导出现有数据备份，修改后点“试用数据”。校验成功才会替换当前数据。</small>
    <div class="line"><button id="export">导出 JSON</button><label>打开 JSON 文件 <input type="file" id="upload" accept=".json,application/json"></label></div>
    <textarea spellcheck="false" id="json" aria-label="编辑项目数据"></textarea>
    <div class="line"><button id="apply" class="go">试用数据</button><button id="reset">填入初始示例</button></div>
    <small role="status" id="notice"></small>
  </details>
  <small id="persist">${standalone?'此应用只在本机运行。保存后，下次打开会尝试恢复数据。':'课程内试用，重新加载会清空本次试跑。可导出 JSON 或下载应用。'}</small>
  ${standalone?'<div class="line"><button id="save">保存到本浏览器</button><button id="clear">清除已存副本</button></div>':''}
  </div></main>`;

  let current=null, previous=null, busy=false, chosen=[], edited=false;
  const showError=msg=>{get('status').textContent=msg;get('notice').textContent=msg;};
  async function compute(input) {
    const src='"use strict";\ntry {\n'+code+'\n;postMessage({ok:true,text:"",value:run(JSON.parse('+
      JSON.stringify(JSON.stringify(input))+'))});\n} catch(e){postMessage({ok:false,text:String(e.message||e)})}';
    const r=await sandbox(src);
    if (!r.ok) throw Error(r.text);
    return r.value;
  }
  function radio(r) {
    const {feed,pool,weights,receipt,report}=r;
    const all=report.rows;
    const mean=f=>all.length?format(all.reduce((s,a)=>s+f(a),0)/all.length):'无可比请求';
    const scoreTable=table(['节目','来源','特征向量','原始分','入选分'], pool.map(p=>[
      p.id,p.sources.join('、'),p.x.map(format).join(' · '),format(p.score),
      feed.some(f=>f.id===p.id)?format(feed.find(f=>f.id===p.id).value):'—']));
    const reportTable=table(['指标','热门','排序后','重排后'],['recall','ndcg'].map((k,i)=>[
      i?'NDCG@3':'Recall@3',...['hot','ranked','final'].map(stage=>mean(x=>x[stage][k]))]));
    return `<small>${esc(receipt.user)} · 第 ${esc(receipt.at)} 轮 · ${r.cold?'新听众，按热门分入选':!r.n?'排序尚未训练，使用热门分':'用历史点击排序'} · ${esc(r.data.events.length)} 条曝光</small>
      <div class="shelf">${feed.map((x,i)=>`<article><small>0${i+1}　${esc(x.id)} / ${esc(x.topic)}</small>
        <h3>${esc(x.title)}</h3><small>${esc(x.sources.join('、'))} · ${format(x.score)}</small>
        <button data-index="${i}">打开节目</button><p hidden>${esc(x.text)}</p></article>`).join('')}</div>
      <div class="line"><button class="go" id="next">结算这一屏并重新训练</button><small id="clicks">未打开的节目记 0</small></div>
      <small>结算沿用本屏的听众和参数。直接换一屏会放弃未结算的点选。</small>
      <details><summary>为什么是这几期？查分数和训练记录</summary>
        <p>${esc(r.n)} 行排序样本 · 权重 ${esc(weights.map(format).join(' / '))}</p>
        <small>四列依次为常数项、协同向量分、听众的主题点击率、节目热门分。重复主题扣分只影响入选分。</small>
        ${scoreTable}<small>最后 6 条已结算的事件</small>
        ${table(['轮次','听众','节目','点击'],r.data.events.slice(-6).map(e=>[e.at,e.user,e.id,e.y]))}
      </details>
      <details open><summary>留出第 ${esc(report.at)} 轮 · 覆盖率 ${mean(x=>x.covered)}</summary>
        <small>固定在该轮之前重训 · 比较 ${all.length} 人 · 无正例 ${esc(report.empty)} 人 · 曝光不全 ${esc(report.partial)} 人</small>
        ${reportTable}<details><summary>逐个听众核对</summary>
        ${table(['听众','正例','候选覆盖','最终召回','NDCG'],all.map(x=>[x.user,x.truth.join('、'),format(x.covered),format(x.final.recall),format(x.final.ndcg)]))}</details>
      </details>`;
  }
  function mentor(r) {
    const {goal,result,trace,ledger,spent}=r.report;
    const names={ask:'请求澄清',search:'检索目录',read:'读取详情',finish:'提交答案'};
    const line=goal.issue || [goal.topic,goal.each!==null?'每节 ≤ '+goal.each+' 分钟':'',
      goal.total!==null?'合计 ≤ '+goal.total+' 分钟':'',goal.tags.join('、')].filter(Boolean).join(' · ');
    const cards=result.items.map(x=>`<article><small>${esc(x.id)} · ${esc(x.author)} · ${esc(x.minutes)} 分钟</small>
      <h3>${esc(x.title)}</h3><p>${esc(x.tags.join('、'))}　${esc(x.score)} 分</p>
      <small>标签、热门数见 #${esc(x.source[0])}，作者、时长见 #${esc(x.source[1])}</small></article>`).join('');
    const steps=trace.map(s=>{
      let action;
      try { action=JSON.parse(s.raw).action; } catch { action=''; }
      return `<div class="trace"><p>${esc(s.turn)}　${esc(names[action]||s.raw)}　${esc(s.status || '')}</p>
        <small>${esc(s.x.join(' '))}　${esc(Object.entries(s.scores||{}).map(([k,v])=>names[k]+' '+(100*v).toFixed(1)+'%').join('　'))}</small></div>`;
    }).join('');
    return `<small id="goal">${esc(line)}</small><h3><b>${esc(r.grade)}</b> · ${esc(result.why || '共 '+result.minutes+' 分钟')} · 执行 ${esc(spent)} 次</h3>
      <div class="shelf">${cards}</div>
      <details open><summary>逐轮查看决策与工具结果</summary>${steps}
      <small>每轮显示状态向量和动作分布。分数只用于挑选动作，能否交付由独立检查决定。</small></details>
      <details><summary>核对目标、原回执和引用</summary><pre>${esc(dump({goal,ledger,result}))}</pre></details>`;
  }
  function inputs() {
    if (station) return {user:get('user').value.trim(),width:Number(get('width').value),penalty:Number(get('penalty').value)};
    return {text:get('ask').value,previous:get('follow').checked?previous:null,
      fault:get('fault').value,limit:Number(get('limit').value)};
  }
  async function submit(extra={}) {
    if (busy) return;
    busy=true;
    showError('正在本机计算…');
    app.querySelectorAll('button,select,input,textarea').forEach(el=>el.disabled=true);
    try {
      const input={data:current?.data,...inputs(),...extra};
      const r=await compute(input);
      const out=station?radio(r):mentor(r);
      current=r;
      get('display').innerHTML=out;
      if (station) {
        chosen=[];
        get('user').value=input.user;
        get('width').value=input.width;
        get('penalty').value=input.penalty;
        get('accounts').replaceChildren(...[...new Set(r.data.events.map(e=>e.user))].map(v=>new Option(v,v)));
        for (const button of app.querySelectorAll('[data-index]')) button.onclick=()=>{
          const id=r.feed[Number(button.dataset.index)].id;
          if (!chosen.includes(id)) chosen.push(id);
          button.textContent='已打开';
          button.nextElementSibling.hidden=false;
          get('clicks').textContent='已点选 '+chosen.join('、')+'，结算后写入记录';
        };
        get('next').onclick=()=>submit({...input,data:r.data,receipt:r.receipt,clicked:chosen});
      } else {
        if (Object.hasOwn(extra,'data')) previous=null;
        if (!r.report.goal.issue && r.grade==='交付') previous=r.report.goal;
      }
      if (!edited || Object.hasOwn(extra,'data')) {get('json').value=dump(r.data);edited=false;}
      showError('');
      get('notice').textContent=edited?'编辑区仍是草稿，试用前请检查有没有新反馈。':'';
    } catch(e) {showError('未替换原数据 · '+e.message);}
    finally {
      busy=false;
      app.querySelectorAll('button,select,input,textarea').forEach(el=>el.disabled=false);
    }
  }
  get('controls').onsubmit=e=>{e.preventDefault();submit();};
  if (!station) {
    for (const btn of app.querySelectorAll('[data-prompt]')) btn.onclick=()=>{
      get('ask').value=btn.dataset.prompt;submit();
    };
    get('forget').onclick=()=>{previous=null;get('status').textContent='已清除上次目标，下一次请写出主题。';};
  }
  get('json').oninput=()=>{edited=true;};
  get('upload').onchange=async e=>{
    const file=e.target.files[0];
    if (file) {get('json').value=await file.text();edited=true;}
  };
  get('apply').onclick=()=>{
    try { submit({data:JSON.parse(get('json').value),previous:null}); }
    catch(e) {showError('JSON 格式错误 · '+e.message);}
  };
  get('reset').onclick=async()=>{
    try { get('json').value=dump((await compute({})).data); edited=true; get('notice').textContent='已填入示例，点“试用数据”后生效。'; }
    catch(e) {showError(e.message);}
  };
  get('export').onclick=()=>{
    if (!current) return;
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([dump(current.data)],{type:'application/json'}));
    link.download=name+'-data.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
  };
  let restored={};
  if (standalone) {
    get('save').onclick=()=>{
      if (!current) return;
      try {
        localStorage.setItem(key,dump({data:current.data}));
        get('persist').textContent='已保存当前数据。未结算的点选、对话和编辑区草稿不保存。';
      } catch {get('persist').textContent='浏览器无法保存，请导出 JSON。';}
    };
    get('clear').onclick=()=>{
      try {localStorage.removeItem(key);get('persist').textContent='已删除浏览器副本，当前页面仍可操作。';}
      catch {get('persist').textContent='无法访问本地存储。';}
    };
    try {restored=JSON.parse(localStorage.getItem(key)) || {};}
    catch {get('persist').textContent='无法读取本地副本，先用示例启动。';}
  }
  submit(restored);
}

if (typeof module!=='undefined') module.exports=mountProduct;
