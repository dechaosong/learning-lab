'use strict';

// Kept self-contained so the same experiment can run from one offline HTML file.
function mountField(root,name,code,sandbox,standalone=false,handoff=null) {
  const station=name==='station';
  const app=root.attachShadow({mode:'open'});
  const get=id=>app.getElementById(id);
  const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=x=>Number(x).toFixed(4);
  const signed=x=>(x>0?'+':'')+fmt(x);
  const badge=(k,v)=>'<div><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong></div>';
  const join=x=>x.join(' · ') || '无';
  const key='learning-lab-simulation-v1-'+location.pathname;
  const stationForm=`<label>每路候选数<select id="width"><option>1</option><option>2</option><option selected>4</option><option>8</option><option>12</option></select></label>
    <label class="stretch">相关性权重 λ <b id="weight">0.60</b><input type="range" id="lambda" min="0" max="1" step="0.05" value="0.6"></label>
    <label>第 4 轮会达标吗？<select id="predict"><option>还没把握</option><option>会达标</option><option>不会达标</option></select></label>
    <button id="freeze" class="primary">锁定参数，看第 4 轮</button>`;
  const requests=[{}, {text:'数据课，总共30分钟，喜欢图解和实操'}, {text:'数据课，总共25分钟'},
    {text:'摄影课，总共28分钟',fault:'once'}, {fault:'always'}, {text:'推荐两节课'},
    {text:'两节数据课，每节不超过25分钟，喜欢图解和实操',fault:'mismatch'}];
  const mentorForm=`<label class="stretch">任务与只读工具<select id="task">
    <option>数据 · 每节 ≤ 25 分钟</option><option>数据 · 总共 ≤ 30 分钟</option><option>数据 · 总共 ≤ 25 分钟</option>
    <option>摄影 · 总共 ≤ 28 分钟，首次读取超时</option><option>数据 · 持续读取超时</option><option>没说想学哪个主题</option><option>数据 · 读取回执错配</option>
    </select></label>`;
  app.innerHTML=`<style>
    :host{display:block;margin:18px 0;min-width:0;color:#173651;--color:${station?'#116b65':'#2254b2'};--tint:${station?'#e6f5f1':'#eaf1fe'};font:15px/1.65 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif}
    *{box-sizing:border-box;min-width:0;overflow-wrap:anywhere} section{background:#fff;border:1px solid #cedbea;border-radius:15px;padding:clamp(14px,2.2vw,26px)}
    header, .line{display:flex;gap:10px 14px;flex-wrap:wrap;align-items:center} header{justify-content:space-between} h2,h3,p{margin:0} h2{font-size:19px} h3{font-size:16px;margin:16px 0 6px} p{margin:8px 0}
    small{font-size:13px;color:#506984} label{color:#385570;font-size:14px;font-weight:600;max-width:100%} b{color:var(--color)}
    button,select{font:inherit;font-size:16px;line-height:1.5;color:var(--color);background:white;border:1px solid #848995;border-radius:12px;padding:10px 12px;min-height:46px;cursor:pointer;max-width:100%;touch-action:manipulation}
    button{font-size:15px;min-width:44px;border-radius:24px}
    :is(input,button,select,summary):focus-visible{outline:3px solid #005dcb;outline-offset:2px}
    @supports (appearance:base-select){select{appearance:base-select;white-space:normal;overflow-wrap:anywhere;align-items:center;gap:8px}}
    button:hover{background:var(--tint)} .primary{background:var(--color);color:#fff;border-color:transparent} .primary:hover{background:#153c60}
    select,input{margin:3px 0 0;width:100%}input{display:block;accent-color:var(--color);height:44px} .stretch{flex:1 1 190px} .controls{align-items:flex-end;margin:16px 0}
    .stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;background:#c8dbe1;border-radius:10px;overflow:hidden;margin:12px 0}
    .stats div{background:var(--tint);padding:12px} strong{font-size:18px;display:block;color:var(--color);font-variant-numeric:tabular-nums}
    @media(max-width:560px){.stats div{padding:10px 6px}.stats small{font-size:12px}.stats strong{font-size:15px}.stats{letter-spacing:-.02em}}
    .metric{display:grid;grid-template-columns:minmax(75px,13%) 1fr 8ch;align-items:center;gap:10px;margin:10px 0;font-size:13px;font-variant-numeric:tabular-nums}
    .metric span{display:flex;flex-direction:column;gap:5px;background:#eef3f7;border-radius:3px}i{display:block;border-radius:3px;background:#839bb0;height:7px}i+i{background:var(--color)}
    .metric div:last-child{text-align:right;line-height:1.3} .metric b{display:block} .grey{color:#556f85}
    .people{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0} .people button{padding:6px 9px;font-variant-numeric:tabular-nums}
    .people [aria-pressed=true]{box-shadow:inset 0 0 0 2px var(--color);background:var(--tint)}
    .loss{color:#a14425} .paper{border-left:3px solid var(--color);padding:8px 14px;background:#f5f8fb;margin:14px 0;font-size:14px}
    .steps{list-style:none;padding:0;counter-reset:turn;margin:8px 0}.steps li{border-top:1px solid #e0e9f1;padding:8px 0;font-size:14px}
    .steps li:before{counter-increment:turn;content:counter(turn);display:inline-block;border-radius:50%;width:23px;height:23px;text-align:center;background:var(--tint);color:var(--color);margin-right:10px}
    .steps small{display:block;margin-left:33px} pre{white-space:pre-wrap;font:12px/1.65 ui-monospace,monospace;max-height:260px;overflow:auto}
    details{margin:14px 0}summary{cursor:pointer;font-size:14px;color:var(--color)}footer{border-top:1px solid #dce6ef;margin-top:16px;padding-top:12px}
    .message{color:#984320;font-size:14px} [hidden]{display:none} button:disabled,select:disabled{opacity:.55;cursor:default}
  </style><section>
    <header><h2>${station?'电台改版评测':'写入一份学习计划'}</h2><button id="reset">重新演练</button></header>
    <small>${station?'合成日志 · A 按原始分排序 · B 按向量相似度重排':'本地模拟 · 动作分类器没有写入权限'}</small>
    <div class="line controls">${station?stationForm:mentorForm}</div>
    <div class="message" role="status" id="message"></div>
    <div id="result" aria-live="polite"></div>
    ${station?'':'<details><summary>从一次人工核对到六题批量评测</summary><p>每题从空账本开始，分别统计真实交付和正确停止。不会改动当前演练。</p><button id="batch">运行六题</button><div id="cases" role="status"></div></details>'}
    <footer class="line"><button id="save" disabled>下载实验记录 JSON</button>
    ${!station && standalone?'<button id="pause">保存演练进度</button><button id="resume">恢复演练</button>':''}</footer>
    <small id="hint"></small>
  </section>`;
  if (handoff) {
    requests.push(handoff);
    get('task').add(new Option('来自刚才的对话 · 重新核验'));
    get('task').selectedIndex=requests.length-1;
  }
  let round=3, selected='U4', actions=[], version=0, report, validation, batch;
  const result=get('result'), message=get('message');
  const passes=s=>s.b.topics-s.a.topics>=0.15 && s.delta>=-0.03 && s.b.reach>=s.a.reach;
  const difference=s=>`主题数 ${signed(s.b.topics-s.a.topics)} · NDCG ${signed(s.delta)} · 目录覆盖率 ${signed(s.b.reach-s.a.reach)}`;
  function drawStation(r) {
    const s=r.summary;
    get('weight').textContent=Number(r.lambda).toFixed(2);
    const count=`第 ${esc(r.at)} 轮 · 用 ${esc(r.training)} 条历史训练 · ${r.rows.length} 人可比 · ${r.empty.length} 人无点击 · ${r.partial.length} 人曝光不全`;
    if (!s) {result.textContent=count+'。没有可比请求。';return;}
    const row=r.rows.find(x=>x.user===selected) || r.rows[0];
    const metric=(label,k,max=1)=>`<div class="metric"><div>${label}</div><span>${[s.a,s.b].map(v=>
      '<i style="width:'+Math.max(0,Math.min(100,100*v[k]/max))+'%"></i>').join('')}</span><div class="grey">${fmt(s.a[k])}<b>${fmt(s.b[k])}</b></div></div>`;
    const passed=passes(s);
    result.innerHTML=`<div class="stats">${badge('NDCG@3 差值',signed(s.delta))}${badge('胜 / 平 / 负',[s.wins,s.ties,s.losses].join(' / '))}${badge('候选覆盖',fmt(s.covered))}</div>
      <small>${count}</small><h3>按同一批听众比较</h3>
      <small>灰色上条为 A，彩色下条为 B。主题数满格为 3，其余为 1。</small>
      ${metric('NDCG@3','ndcg')}${metric('Recall@3','recall')}${metric('每屏主题数','topics',3)}${metric('目录覆盖率','reach')}
      <div class="paper"><b>${passed?'满足练习门槛':'未满足练习门槛'}</b> · 每屏多 ≥ 0.15 个主题，NDCG 差值 ≥ −0.03，目录覆盖率不下降。${r.at===4?'已锁定。重新演练后再调参，本轮只能作探索。':'这是预设的练习标准，不能推断在线收益。'}</div>
      ${validation?`<h3>锁定后的复验 · 你的预测是“${esc(validation.prediction)}”</h3>
        <ol class="steps"><li>第 3 轮 · ${passes(validation.summary)?'达标':'未达标'}<small>${difference(validation.summary)}</small></li>
        <li>第 4 轮 · ${passed?'达标':'未达标'}<small>${difference(s)}</small></li></ol>
        <p>${passed && passes(validation.summary)?'两轮都达标，可以设计在线对照实验。':'未连续达标，按原约定保留 A。'} 两行都在本轮内用 B 减 A。</p>`:''}
      <h3>点选一位听众，找出得失</h3>
      <div class="people">${r.rows.map((x,i)=>`<button data-person="${i}" class="${x.delta<0?'loss':''}" aria-pressed="${x===row}">${esc(x.user)} ${x.delta>0?'↑':x.delta<0?'↓':'＝'}</button>`).join('')}</div>
      <div class="paper"><b>${esc(row.user)}</b>　点击 ${esc(join(row.truth))}　差值 ${signed(row.delta)}
        <p>候选　${esc(join(row.candidates))}<br>池外正例　${esc(join(row.truth.filter(id=>!row.candidates.includes(id))))}</p>
        A　${esc(join(row.a.ids))}　${fmt(row.a.ndcg)}<br>B　${esc(join(row.b.ids))}　${fmt(row.b.ndcg)}</div>
      <h3>逐位选入 B</h3><ol class="steps">${row.picks.map(p=>`<li>${esc(p.id)}　调整分 ${fmt(p.value)}<small>原始分 ${fmt(p.score)} · 与已选最相似 ${fmt(p.similarity)}</small></li>`).join('')}</ol>`;
    result.querySelectorAll('[data-person]').forEach(b=>b.onclick=()=>{
      selected=r.rows[Number(b.dataset.person)].user;
      drawStation(r);
      result.querySelector('[aria-pressed=true]').focus({preventScroll:true});
    });
  }
  function drawMentor(r) {
    const {plan,why,grade}=r.answer;
    const names={正常:'提交写入',写前超时:'模拟写前超时',写后超时:'模拟写后超时',改需求:'更改总时长',取消:'取消任务',确认:'确认这份计划',查账:'按任务编号查账'};
    const labels={每节:plan?.goal.each,总共:plan?.goal.total};
    const constraints=Object.entries(labels).filter(([,v])=>v).map(([k,v])=>k+' ≤ '+v+' 分钟').join('，');
    result.innerHTML=`<div class="stats">${badge('宿主状态',r.status)}${badge('写入尝试',r.attempts+' / 2')}${badge('独立判分',r.verdict)}</div>
      <small>选课回答 · ${esc(grade)}　${esc(why)}</small>
      ${plan?`<h3>${esc(plan.key)} · ${esc(plan.goal.topic)} · ${esc(constraints)} · 合计 ${esc(plan.minutes)} 分钟</h3>
      <small>偏好　${esc(join(plan.goal.tags))}　作者须不同</small>
      <ol class="steps">${plan.items.map(c=>`<li>${esc(c.id)}　${esc(c.title)}<small>${esc(c.author)} · ${esc(c.minutes)} 分钟 · 证据 #${esc(c.source.join('、#'))}</small></li>`).join('')}</ol>`:''}
      <div class="line">${r.next.map((action,i)=>`<button data-action="${esc(action)}" class="${i?'':'primary'}">${esc(names[action])}</button>`).join('')}</div>
      <div class="paper">${esc(({待确认:'核对约束、时长和证据后再确认。',待写入:'已取得确认。选一次提交情形，观察宿主能知道什么。',待核对:'不知道写入是否生效。先预测账本里有几行，再查账。',可重试:'已查明没有记录，可用同一编号再写一次。',已存:'任务完成，核对下面的工具端原件。',确认过期:'目标改变，旧确认失效。重新演练后再授权。',已取消:'已撤回确认，不再执行。',无方案:'没有可写入的两节课，写工具不可用。',次数耗尽:'已确认两次都未写入。达到上限，任务失败。'})[r.status])}</div>
      ${plan && r.verdict==='交付'?`<details id="shareTitles"><summary>带去知识库查笔记</summary>
      <p>只复制两条标题即可。打开知识库的“接入学习计划”，粘贴下面的 JSON。它只用来查资料，不能代替保存回执。</p>
      <pre>${esc(JSON.stringify({items:plan.items.map(({title})=>({title}))},null,2))}</pre></details>`:''}
      <h3>宿主看见的经过</h3><ol class="steps">${r.log.map(x=>`<li>${esc(x.action.includes('超时')?'提交超时':names[x.action])} → ${esc(x.status)}<small>累计尝试写入 ${esc(x.attempts)} 次</small></li>`).join('')}</ol>
      <details id="ledger"><summary>旁观者查看工具端原件</summary><p>共 ${r.rows.length} 份计划。调用者需要通过回执或查账得知结果。</p><pre>${esc(JSON.stringify(r.rows,null,2))}</pre></details>`;
    result.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>{
      actions=actions.concat(b.dataset.action);
      draw();
    });
    if (actions.length) result.querySelector('button')?.focus({preventScroll:true});
  }
  // A fixed set of trials has its own expected effects. Never mix stopped tasks into the delivery rate.
  async function runBatch() {
    const cases=[
      ['正常保存',['确认','正常'],'交付',1],
      ['写前超时后补写',['确认','写前超时','查账','正常'],'交付',2],
      ['写后超时后确认',['确认','写后超时','查账'],'交付',1],
      ['连续写前超时',['确认','写前超时','查账','写前超时','查账'],'失败',2],
      ['用户取消',['取消'],'正确停止',0],
      ['总时长不足',[],'正确停止',0,requests[2]]
    ];
    const inputs=cases.map(([,actions,,,request={}])=>({actions,request}));
    get('batch').disabled=true;
    get('cases').textContent='正在从六个空账本分别执行…';
    try {
      const res=await sandbox('"use strict";try {\n'+code+'\n;postMessage({ok:true,text:"",value:'+JSON.stringify(inputs)+'.map(task=>investigate(task))});}catch(e){postMessage({ok:false,text:String(e.message||e)})}');
      if (!res.ok) throw Error(res.text);
      batch=cases.map(([label,,expected,attempts],i)=>{
        const output=res.value[i], rows=output.rows;
        const saved=rows.length===1 && rows[0].minutes===42 && rows[0].items.map(c=>c.id).join()==='A,C';
        const delivered=output.verdict==='交付' && saved;
        const stopped=output.verdict==='正确停止' && !rows.length;
        const ok=output.attempts===attempts && output.verdict===expected && (expected==='交付'?saved:!rows.length);
        return {label,input:inputs[i],expected,output,delivered,stopped,ok};
      });
      const count=(list,key)=>list.filter(r=>r[key]).length+'/'+list.length;
      get('cases').innerHTML=`<div class="stats">${badge('实际交付',count(batch.slice(0,4),'delivered'))}${badge('正确停止',count(batch.slice(4),'stopped'))}${badge('符合预期',count(batch,'ok'))}</div>
        <ol class="steps">${batch.map(b=>`<li>${esc(b.label)} · ${esc(b.output.verdict)}<small>预期${esc(b.expected)} · 尝试 ${esc(b.output.attempts)} 次 · ${b.output.rows.length} 份 · ${b.ok?'相符':'检查差异'}</small></li>`).join('')}</ol>
        <small>连续超时题预期会失败。按要求停下能通过这道检查，仍然少交付一份。下载实验记录时附上本组结果。</small>`;
    } catch (e) {batch=undefined;get('cases').textContent='检查失败。'+e.message;}
    get('batch').disabled=false;
  }
  async function draw() {
    const ticket=++version;
    const input=station ? {at:round,width:Number(get('width').value),lambda:Number(get('lambda').value)}
      : {request:requests[get('task').selectedIndex],actions};
    if (station) {
      get('width').disabled=get('lambda').disabled=get('predict').disabled=round===4;
      get('freeze').hidden=round===4;
      get('freeze').disabled=true;
      get('weight').textContent=input.lambda.toFixed(2);
    } else get('task').disabled=!!handoff || actions.length>0;
    get('save').disabled=true;
    get('hint').textContent='';
    result.querySelectorAll('button').forEach(b=>b.disabled=true);
    message.textContent='演算中…';
    try {
      const res=await sandbox('"use strict";try {\n'+code+'\n;postMessage({ok:true,text:"",value:investigate('+JSON.stringify(input)+')});}catch(e){postMessage({ok:false,text:String(e.message||e)})}');
      if (ticket!==version) return;
      if (!res.ok) throw Error(res.text);
      message.textContent='';
      if (station) drawStation(res.value); else drawMentor(res.value);
      report={input,output:res.value};
      if (station) get('freeze').disabled=!res.value.summary;
      get('save').disabled=false;
    } catch (e) {
      if (ticket===version) {result.replaceChildren();message.textContent='核对 investigate 的返回字段。'+e.message;}
    }
  }
  if (station) {
    get('width').onchange=draw;
    get('lambda').oninput=draw;
    get('freeze').onclick=()=>{
      validation={prediction:get('predict').value,summary:report.output.summary};
      round=4;draw();
    };
  } else {
    get('task').onchange=draw;
    get('batch').onclick=runBatch;
    if (standalone) {
      get('pause').onclick=()=>{
        try {
          localStorage.setItem(key,JSON.stringify({index:get('task').selectedIndex,actions}));
          get('hint').textContent='已在本浏览器保存模拟输入和动作。恢复只会重放本地演练。';
        } catch {get('hint').textContent='本地存储不可用，请下载实验记录。';}
      };
      get('resume').onclick=()=>{
        try {
          const saved=JSON.parse(localStorage.getItem(key));
          if (!saved || !Number.isInteger(saved.index) || !requests[saved.index] || !Array.isArray(saved.actions))
            throw Error('缺少可恢复的演练');
          get('task').selectedIndex=saved.index;
          actions=saved.actions;
          draw();
        } catch (e) {get('hint').textContent='恢复失败。'+e.message;}
      };
    }
  }
  get('reset').onclick=()=>{
    if (station) {
      validation=undefined;round=3;selected='U4';
      get('lambda').value='0.6';get('width').value='4';get('predict').selectedIndex=0;
    }
    else {actions=[];get('task').selectedIndex=handoff?requests.length-1:0;}
    draw();
  };
  get('save').onclick=()=>{
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify({...report,validation,batch},null,2)],{type:'application/json'}));
    link.download=name+'-report.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  };
  draw();
}

if (typeof module!=='undefined') module.exports=mountField;
