'use strict';

// A small, visible UI adapter shared by the embedded tryout and the exported HTML.
// User functions always run in a fresh sandbox. Only structured data goes into the view.
function mountProduct(root,name,code,sandbox,standalone=false,planner=null) {
  const station=name==='station', key='ll-product-v1-'+name+'-'+location.pathname;
  const app=root.shadowRoot || root.attachShadow({mode:'open'});
  const get=id=>app.getElementById(id);
  // A changed request always ends the previous local trial and its consent.
  function stagePlan(request) {
    if (!planner) return;
    const {stage,mount}=planner;
    const host=stage.querySelector('#planRun');
    stage.hidden=!request;
    host.replaceChildren();
    if (!request) return;
    const trial=document.createElement('div');
    host.append(trial);
    mount(trial,name,planner.code || code,sandbox,false,request);
    stage.focus({preventScroll:true});
    stage.scrollIntoView({block:'start'});
  }
  const esc=x=>String(x).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const format=x=>x===null?'—':Number(x).toFixed(4);
  const dump=obj=>JSON.stringify(obj,null,2);
  const table=(head,rows)=>' <div class="scroll" tabindex="0"><table><thead><tr>'+head.map(h=>'<th>'+esc(h)+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const form=station ? `<label>听众<input id="user" list="accounts" value="U1" maxlength="30"></label><datalist id="accounts"></datalist>
    <label>每路取几期<select id="width"><option>1</option><option>2</option><option selected>4</option><option>8</option><option>12</option></select></label>
    <label>重复主题扣分<select id="penalty"><option>0</option><option selected>0.08</option><option>0.4</option><option>1</option></select></label>
    <button type="submit" class="go">换一屏</button>` :
    `<label class="grow">需求或追问<textarea id="ask" rows="2" autocomplete="off">帮我选两节数据课，每节不超过25分钟，喜欢图解和实操</textarea></label>
    <button class="go" type="submit">发送</button>
    <div class="line"><button data-prompt="总共只有25分钟" type="button">总共 25 分钟</button><button data-prompt="总共只有30分钟" type="button">总共 30 分钟</button><button type="button" data-prompt="摄影课，每节20分钟">换摄影课</button>
    <button type="button" id="forget">清除本轮记忆</button><label><input type="checkbox" id="follow" checked> 追问沿用上次目标</label></div>
    <details id="preferences"><summary>偏好记忆 · 只保存我选的学习方式</summary>
      <p>最多保留一项偏好。下次需要时点“带入需求”，发送前可以修改。不会保存时长、聊天内容、授权或工具回执。</p>
      <div class="line"><label>学习方式<select id="style"><option>图解</option><option>实操</option><option>故事</option></select></label>
        <button type="button" id="remember">记住偏好</button><button type="button" id="recall">带入需求</button><button type="button" id="erase">忘记偏好</button></div>
      <small role="status" id="memory"></small>
    </details>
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
    #ask{width:100%;min-height:70px;resize:vertical;line-height:1.5;background:white;margin:3px 0 0;font-family:inherit;padding:10px 12px}#user{width:118px}input:not([type=checkbox]),select{display:block;margin-top:3px}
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
    details#preferences{width:100%;margin:0}summary{min-height:44px;line-height:1.6;padding:10px 0}
    .receipt{background:#edf6f6;border-radius:12px;padding:14px;margin:12px 0;overflow-wrap:anywhere}
    #track{max-width:100%}#comparison{color:#26596b}#timeline{border:0;margin:4px 0}
    #lookup{display:grid;grid-template-columns:minmax(0,1fr);gap:4px}#lookup b{font-variant-numeric:tabular-nums}
    .trace{margin:10px 0;border-left:2px solid #b6cbed;padding-left:12px}.trace p{font-size:14px}
    @media(max-width:510px){main>div,header{padding:15px}.grow{flex-basis:100%}article{padding:13px}}
  </style>
  <main><header><h2>${station?'声间 · 个人电台':'两节课 · 学习计划助手'}</h2><span>${station?'阅读节目短文 · 记录反馈':'本地动作模型 · 查课与制订计划'}</span></header>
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
  function radio(r,prior) {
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
      ${prior?`<div class="receipt" id="feedbackReceipt"><b>第 ${esc(prior.receipt.at)} 轮已结算</b>
        <p>节目单　${esc(prior.receipt.ids.join('、'))} → ${esc(receipt.ids.join('、'))}</p>
        <p>训练样本　${prior.n} → ${r.n} 行。点击与未点击都进入下一轮训练。</p>
        ${table(['节目','点击','原始分（前）','原始分（后）'],prior.feed.map(f=>{
          const after=pool.find(p=>p.id===f.id);
          return [f.id,Number(chosen.includes(f.id)),format(f.score),after?format(after.score):'未召回'];
        }))}
        <small>展示的是两次实际排序的分数。样本、特征和权重一起变化，不能由此断定点击的因果效果。</small></div>`:''}
      <details id="timeline" open><summary>追踪一期节目 · 从候选到上榜</summary>
        <label>选一档节目<select id="track">${r.data.items.map((item,i)=>`<option value="${i}">${esc(item.id)} · ${esc(item.title)}</option>`).join('')}</select></label>
        <div class="receipt" id="lookup" aria-live="polite"></div>
        <button id="expand">只把召回范围扩大到全部节目</button>
        <p id="comparison" role="status"></p>
        <small>对照只重算当前请求，不换屏、不记曝光。原始分在去重后的候选内排序，最后才对重复主题扣分。</small>
      </details>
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
  function followItem(r,input) {
    const track=get('track'), lookup=get('lookup'), compare=get('comparison');
    const rank=(list,id)=>list.findIndex(item=>item.id===id)+1;
    const selected=()=>r.data.items[Number(track.value)].id;
    const render=()=>{
      const id=selected(), item=r.pool.find(item=>item.id===id), position=rank(r.feed,id);
      compare.textContent='';
      if (!item) {
        lookup.textContent=id+' 没被任何一路召回。即使去掉全部主题扣分，它也进不了这一屏。';
        return;
      }
      const before=rank(r.pool,id);
      const destination=position?'最终第 '+position+' 名，入选分 '+format(r.feed[position-1].value):
        before<=3?'原本在前三，重排后落榜':'排在前三之外，重排后仍未入选';
      lookup.innerHTML=`<b>${esc(id)} · ${esc(item.sources.join('、'))}召回</b>
        <span>原始第 ${before} / ${r.pool.length} 名 · ${format(item.score)}</span>
        <span>${destination}</span>`;
      if (!r.cold && r.n) {
        const terms=r.weights.map((w,i)=>w*item.x[i]);
        const note=document.createElement('small');
        note.textContent='常数、协同、主题、热门四项贡献依次为 '+terms.map(format).join('、')+
          '。总和 '+format(terms.reduce((a,b)=>a+b,0))+' 经 sigmoid 得原始分。';
        lookup.append(note);
      }
    };
    track.onchange=render;
    get('expand').onclick=async()=>{
      const id=selected();
      compare.textContent='使用同一份历史重算…';
      try {
        const all=await compute({user:r.receipt.user,data:r.data,width:r.data.items.length,penalty:input.penalty});
        if (id!==selected()) return;
        const pos=rank(all.feed,id), raw=rank(all.pool,id);
        compare.textContent='召回范围覆盖全部 '+all.pool.length+' 期。'+id+' 的原始名次为 '+raw+
          '，'+(pos?'最终第 '+pos+' 名。':'已在候选中，但仍未上榜。')+' 对照节目单为 '+all.receipt.ids.join('、')+'。';
      } catch(error) { compare.textContent=error.message; }
    };
    render();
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
    const label=r.grade==='交付'?(result.kind==='none'?'已核实无解，计划正确停止':'选课答复交付'):r.grade;
    return `<small id="goal">${esc(line)}</small><h3><b>${esc(label)}</b> · ${esc(result.why || '共 '+result.minutes+' 分钟')} · 执行 ${esc(spent)} 次</h3>
      <div class="shelf">${cards}</div>
      ${planner && r.grade==='交付' && result.kind==='pair' ? '<button id="stagePlan" class="go">核对这份计划并演练保存</button><small>下一步重新核对当前请求。只有确认后才能写入模拟账本。</small>' : ''}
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
    stagePlan(null);
    busy=true;
    showError('正在本机计算…');
    app.querySelectorAll('button,select,input,textarea').forEach(el=>el.disabled=true);
    try {
      const input={data:current?.data,...inputs(),...extra};
      const r=await compute(input);
      const out=station?radio(r,extra.receipt && current):mentor(r);
      current=r;
      get('display').innerHTML=out;
      if (station) {
        followItem(r,input);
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
        if (get('stagePlan')) get('stagePlan').onclick=()=>{
          stagePlan({...input,data:r.data});
          get('stagePlan').disabled=true;
        };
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
    const preview=new URLSearchParams(location.search).get('preview')==='1';
    get('ask').onkeydown=event=>{
      if (event.key==='Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        submit();
      }
    };
    const prefKey=key+'-preference';
    const memory=get('memory'), style=get('style');
    let preference='';
    function showPreference(){
      memory.textContent=(preference?'已记住“'+preference+'”。':'还没有保存偏好。')+
        (preview?'预览时仅本页有效。':'只有主动带入时才会影响需求。');
    }
    if (!preview) {
      try {
        const stored=localStorage.getItem(prefKey);
        if ([...style.options].some(x=>x.value===stored)) preference=style.value=stored;
      } catch { memory.textContent='无法读取本地偏好。'; }
    }
    if (!memory.textContent) showPreference();
    function setPreference(value) {
      try {
        if (!preview) {
          if (value) localStorage.setItem(prefKey,value);
          else localStorage.removeItem(prefKey);
        }
        preference=value;
        showPreference();
      } catch { memory.textContent='操作未完成，请检查浏览器是否允许本地存储。'; }
    }
    get('remember').onclick=()=>setPreference(style.value);
    get('erase').onclick=()=>setPreference('');
    function resetProposal() {
      stagePlan(null);
      if (get('stagePlan')) get('stagePlan').hidden=true;
    }
    for (const id of ['ask','follow','fault','limit']) get(id).addEventListener('input',resetProposal);
    get('recall').onclick=()=>{
      if (!preference) { memory.textContent='请先记住一种学习方式。'; return; }
      if (/实操|图解|故事/.test(get('ask').value)) {
        memory.textContent='这次已明确偏好，保留你的原话。若要用旧偏好，请先删掉本轮的偏好。';return;
      }
      get('ask').value+='，喜欢'+preference;
      memory.textContent='已带入“'+preference+'”，请核对后发送。';
      resetProposal();
    };
    for (const btn of app.querySelectorAll('[data-prompt]')) btn.onclick=()=>{
      get('ask').value=btn.dataset.prompt;submit();
    };
    get('forget').onclick=()=>{resetProposal();previous=null;get('status').textContent='已清除上次目标，下一次请写出主题。已存学习方式可单独删除。';};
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
