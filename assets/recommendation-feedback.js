(function(root){
  'use strict';
  const copy=x=>JSON.parse(JSON.stringify(x));
  function freeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}
  const ITEMS=freeze({A:{title:'图解星空',category:'科学'},B:{title:'身边的数学',category:'科学'},C:{title:'沿河散步',category:'旅行'},D:{title:'颜色笔记',category:'艺术'}});
  const REQUESTS=freeze([{id:'R1',user:'U1',time:0,scores:{A:9,B:8,C:7}},{id:'R2',user:'U2',time:10,scores:{B:8,C:7,D:6}},{id:'R3',user:'U1',time:20,scores:{A:9,B:8,D:7}}]);
  const EVENTS=freeze([
    {id:'E1',type:'exposure',request:'R1',user:'U1',item:'A',time:1},
    {id:'E2',type:'exposure',request:'R1',user:'U1',item:'C',time:1},
    {id:'K1',type:'click',request:'R1',user:'U1',item:'A',time:3,exposure:'E1'},
    {id:'V1',type:'consume',request:'R1',user:'U1',item:'A',time:9,exposure:'E1',seconds:70},
    {id:'S1',type:'rating',request:'R1',user:'U1',item:'A',time:10,exposure:'E1',stars:5},
    {id:'E3',type:'exposure',request:'R2',user:'U2',item:'B',time:11},
    {id:'E4',type:'exposure',request:'R2',user:'U2',item:'C',time:11},
    {id:'K2',type:'click',request:'R2',user:'U2',item:'B',time:13,exposure:'E3'},
    {id:'K3',type:'click',request:'R2',user:'U2',item:'C',time:18,exposure:'E4'},
    {id:'V2',type:'consume',request:'R2',user:'U2',item:'C',time:20,exposure:'E4',seconds:20},
    {id:'E5',type:'exposure',request:'R3',user:'U1',item:'A',time:21},
    {id:'E6',type:'exposure',request:'R3',user:'U1',item:'D',time:21},
    {id:'V3',type:'consume',request:'R2',user:'U2',item:'B',time:23,exposure:'E3',seconds:90},
    {id:'K4',type:'click',request:'R3',user:'U1',item:'A',time:23,exposure:'E5'},
    {id:'S2',type:'rating',request:'R3',user:'U1',item:'D',time:24,exposure:'E6',stars:1},
    {id:'K5',type:'click',request:'R3',user:'U1',item:'D',time:25,exposure:'E6'},
    {id:'V4',type:'consume',request:'R3',user:'U1',item:'D',time:28,exposure:'E6',seconds:65}
  ]);
  const TASKS=freeze({click:{name:'5 分钟内点击',window:5},consume:{name:'15 分钟内有效消费',window:15}});
  function integer(value,min,max){if(typeof value!=='number'&&typeof value!=='string')throw Error('截止时间须为 0–60 的整数。');const s=String(value).trim();if(!/^\d+$/.test(s)||!Number.isSafeInteger(Number(s))||Number(s)<min||Number(s)>max)throw Error('截止时间须为 0–60 的整数。');return Number(s);}
  function config(raw={}){if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('配置无效。');const c={cutoff:26,task:'consume',scenario:'clean',...raw};c.cutoff=integer(c.cutoff,0,60);if(!Object.hasOwn(TASKS,c.task)||!['clean','duplicate','missing','binding','conflict'].includes(c.scenario))throw Error('任务或日志场景无效。');return c;}
  function pipeline(request){const recalled=Object.keys(request.scores),ranked=recalled.slice().sort((a,b)=>request.scores[b]-request.scores[a]||a.localeCompare(b)),seen=new Set(),reranked=[];for(const item of ranked){if(!seen.has(ITEMS[item].category)&&reranked.length<2){seen.add(ITEMS[item].category);reranked.push(item);}}return {request:request.id,user:request.user,time:request.time,recalled,ranked,reranked,scores:copy(request.scores)};}
  function fixture(scenario='clean'){config({scenario});const events=copy(EVENTS);if(scenario==='duplicate')events.push(copy(EVENTS[0]),copy(EVENTS[7]));if(scenario==='missing')return events.filter(e=>e.id!=='E3');if(scenario==='binding')events.push({id:'BAD',type:'click',request:'R2',user:'U2',item:'B',time:14,exposure:'E1'});if(scenario==='conflict')events.push({...copy(EVENTS[5]),item:'C'});return events;}
  function validateEvent(e){
    if(!e||typeof e!=='object'||!['exposure','click','consume','rating'].includes(e.type)||!['id','request','user','item'].every(k=>typeof e[k]==='string'&&e[k].length>0&&e[k].length<80)||!Number.isSafeInteger(e.time)||e.time<0||e.time>60)throw Error('日志字段或时间无效。');
    if(e.type!=='exposure'&&(typeof e.exposure!=='string'||!e.exposure))throw Error('反馈必须携带曝光 ID。');
    if(e.type==='consume'&&(!Number.isSafeInteger(e.seconds)||e.seconds<0||e.seconds>3600))throw Error('消费时长无效。');
    if(e.type==='rating'&&(!Number.isInteger(e.stars)||e.stars<1||e.stars>5))throw Error('评分须为 1–5。');
  }
  function signature(e){return JSON.stringify(Object.keys(e).sort().map(k=>[k,e[k]]));}
  function analyze(raw={},input){
    const c=config(raw),events=input===undefined?fixture(c.scenario):copy(input);if(!Array.isArray(events)||events.length>1000)throw Error('日志须为有限数组。');events.forEach(validateEvent);
    const visible=events.filter(e=>e.time<=c.cutoff),groups=new Map(),issues=[];visible.forEach(e=>{if(!groups.has(e.id))groups.set(e.id,[]);groups.get(e.id).push(e);});
    let duplicates=0;const unique=[];
    for(const [id,group] of groups){if(new Set(group.map(signature)).size>1){issues.push({id,reason:'同一事件 ID 内容冲突：整组隔离'});continue;}duplicates+=group.length-1;unique.push(group[0]);}
    unique.sort((a,b)=>a.time-b.time||a.id.localeCompare(b.id));
    const chains=REQUESTS.filter(r=>r.time<=c.cutoff).map(pipeline),exposures=[],exposureMap=new Map(),pairs=new Set();
    for(const e of unique.filter(e=>e.type==='exposure')){const chain=chains.find(r=>r.request===e.request),key=e.request+'/'+e.item;
      if(!chain||chain.user!==e.user||e.time<chain.time||!chain.reranked.includes(e.item)){issues.push({id:e.id,reason:'曝光与请求、用户、重排结果或时间不匹配'});continue;}
      if(pairs.has(key)){issues.push({id:e.id,reason:'本章每条请求、每件物品只允许一次曝光；额外曝光已隔离'});continue;}
      pairs.add(key);exposures.push(e);exposureMap.set(e.id,e);
    }
    const feedback=[];
    for(const e of unique.filter(e=>e.type!=='exposure')){const x=exposureMap.get(e.exposure);
      if(!x||['request','user','item'].some(k=>x[k]!==e[k])||e.time<x.time){issues.push({id:e.id,reason:'找不到匹配曝光，或请求/用户/物品/时间错位'});continue;}feedback.push(e);
    }
    const window=TASKS[c.task].window;
    const samples=exposures.map(x=>{const bound=feedback.filter(e=>e.exposure===x.id),deadline=x.time+window,mature=c.cutoff>=deadline,relevant=bound.filter(e=>e.type===c.task),hits=relevant.filter(e=>e.time<=deadline&&(c.task!=='consume'||e.seconds>=60)),positive=hits.length>0;
      return {exposure:x.id,request:x.request,user:x.user,item:x.item,start:x.time,deadline,mature,observedPositive:positive,label:mature?(positive?1:0):null,hits:hits.map(e=>e.id),outside:relevant.filter(e=>e.time>deadline).map(e=>e.id),ratings:bound.filter(e=>e.type==='rating').map(e=>({id:e.id,stars:e.stars})),feedback:bound};});
    const matured=samples.filter(s=>s.mature),positives=matured.filter(s=>s.label===1).length,recallCount=chains.reduce((s,r)=>s+r.recalled.length,0),observed=samples.filter(s=>s.observedPositive).length;
    return {config:c,chains,visible,unique,feedback,issues,samples,summary:{requests:chains.length,users:new Set(chains.map(r=>r.user)).size,recalled:recallCount,reranked:chains.reduce((s,r)=>s+r.reranked.length,0),raw:visible.length,unique:unique.length,duplicates,exposures:samples.length,mature:matured.length,positive:positives,negative:matured.length-positives,pending:samples.length-matured.length,noExposure:recallCount-samples.length,rate:matured.length?positives/matured.length:null,observedPositive:observed,prematureRate:samples.length?observed/samples.length:null,allCandidateRate:recallCount?observed/recallCount:null}};
  }
  const STREAM_NOW=18;
  const STREAM_WINDOWS=freeze({short:{name:'实时短窗（5 分钟）',minutes:5},long:{name:'成熟长窗（16 分钟）',minutes:16}});
  const STREAM_EVENTS=freeze([
    {id:'e1',type:'exposure',session:'S1',user:'U9',item:'M',time:0,desc:'首次曝光（位置 #1）'},
    {id:'c1',type:'click',session:'S1',user:'U9',item:'M',time:2,exposure:'e1',desc:'点击进入详情页'},
    {id:'v1',type:'convert',session:'S1',user:'U9',item:'M',time:6,exposure:'e1',desc:'后续完读/转化（距 e1 6 分、距 c1 4 分）'},
    {id:'e2',type:'exposure',session:'S2',user:'U9',item:'M',time:12,desc:'新会话重复曝光（本次未点击）'},
    {id:'v2',type:'convert',session:'S1',user:'U9',item:'M',time:15,exposure:'e1',desc:'S1 较晚发生的转化（距 e1 15 分、距 e2 仅 3 分）'}
  ]);
  function analyzeStream(raw={}){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('流式归因配置无效。');
    const origin=raw.origin===undefined?'exposure':raw.origin;
    const windowMode=raw.windowMode===undefined?'short':raw.windowMode;
    const crossSessionBug=raw.crossSessionBug===undefined?false:raw.crossSessionBug;
    const skipMask=raw.skipMask===undefined?false:raw.skipMask;
    if(typeof skipMask!=='boolean')throw Error('跳过掩码须为布尔值。');
    if(!['exposure','click'].includes(origin))throw Error('归因起点须为 exposure 或 click。');
    if(!Object.hasOwn(STREAM_WINDOWS,windowMode))throw Error('流式窗口须为 short 或 long。');
    if(typeof crossSessionBug!=='boolean')throw Error('跨会话错连开关须为布尔值。');
    const win=STREAM_WINDOWS[windowMode].minutes;
    const exposures=STREAM_EVENTS.filter(e=>e.type==='exposure');
    const clicks=STREAM_EVENTS.filter(e=>e.type==='click');
    const converts=STREAM_EVENTS.filter(e=>e.type==='convert');
    const attrMap=new Map(exposures.map(x=>[x.id,[]]));
    for(const v of converts){
      let target=v.exposure;
      let misattributed=false;
      if(crossSessionBug){
        const prior=exposures.filter(x=>x.user===v.user&&x.item===v.item&&x.time<=v.time);
        const latest=prior[prior.length-1];
        if(latest){
          misattributed=latest.id!==v.exposure;
          target=latest.id;
        }
      }
      attrMap.get(target).push({id:v.id,time:v.time,trueExposure:v.exposure,misattributed});
    }
    const samples=exposures.map(exp=>{
      const click=clicks.find(c=>c.exposure===exp.id)||null;
      const bound=attrMap.get(exp.id);
      const startTime=origin==='click'?(click?click.time:null):exp.time;
      const endTime=startTime===null?null:startTime+win;
      const mature=endTime!==null&&STREAM_NOW>=endTime;
      const inWindow=startTime===null?[]:bound.filter(v=>v.time>=startTime&&v.time<=endTime);
      const lateMissed=startTime===null?[]:bound.filter(v=>v.time>endTime);
      const hasMisattributed=bound.some(v=>v.misattributed);
      const missingClick=origin==='click'&&!click;
      const bypassed=skipMask&&(missingClick||!mature);
      const used=bypassed&&missingClick
        ? bound.filter(v=>v.time>=exp.time&&v.time<=exp.time+win)
        : inWindow;
      let entersTraining=false,label='ignore',anomalous=false,reason='';
      if(bypassed){
        entersTraining=true;
        label=used.length?1:0;
        anomalous=true;
        reason=missingClick
          ? `故障：无点击却改用曝光窗口 [${exp.time}, ${exp.time+win}] 提前进入训练。`
          : '故障：观察窗口尚未闭合就进入训练。';
        if(hasMisattributed)reason+='错误接收 S1 的 v2。';
      }else if(missingClick){
        reason='无点击，条件标签不可观测。即使有错挂的转化也跳过损失。';
      }else if(!mature){
        reason=`窗口 [${startTime}, ${endTime}] 在 T=${STREAM_NOW} 尚未闭合，等待成熟。`;
      }else{
        entersTraining=true;
        if(inWindow.length>0){
          label=1;
          anomalous=inWindow.some(v=>v.misattributed);
          reason=anomalous
            ?'故障：未点击曝光错连 S1 较晚发生的转化 '+inWindow.map(v=>v.id).join('、')+'，产生跨会话假正例'
            :'窗口 ['+startTime+', '+endTime+'] 已闭合，命中 '+inWindow.map(v=>v.id).join('、')+' → 正例 1';
        }else{
          label=0;
          reason=lateMissed.length>0
            ?'窗口 ['+startTime+', '+endTime+'] 已闭合但 '+lateMissed.map(v=>v.id).join('、')+' 落在窗外 → 本窗口标签 0'
            :'窗口 ['+startTime+', '+endTime+'] 已闭合且无归属转化 → 成熟负例 0';
        }
      }
      return {
        exposure:exp.id,session:exp.session,time:exp.time,clicked:Boolean(click),clickId:click?click.id:null,clickTime:click?click.time:null,
        startTime,endTime,mature,entersTraining,label,anomalous,hasMisattributed,
        bound:bound.map(v=>v.misattributed?v.id+'（错连自 '+v.trueExposure+'）':v.id),
        bypassed,hits:used.map(v=>v.id),
        lateMissed:lateMissed.map(v=>v.id),reason
      };
    });
    const entered=samples.filter(s=>s.entersTraining);
    const positive=entered.filter(s=>s.label===1).length;
    const negative=entered.filter(s=>s.label===0).length;
    const masked=samples.filter(s=>s.label==='ignore').length;
    const outsideWindow=samples.filter(s=>s.label===0&&s.lateMissed.length>0).length;
    const misattributedCount=samples.filter(s=>s.hasMisattributed).length;
    return {
      now:STREAM_NOW,
      config:{origin,windowMode,windowMinutes:win,crossSessionBug,skipMask},
      events:copy(STREAM_EVENTS),
      samples,
      summary:{totalExposures:samples.length,entered:entered.length,positive,negative,masked,outsideWindow,misattributedCount}
    };
  }
  const api={ITEMS,REQUESTS,EVENTS,TASKS,STREAM_NOW,STREAM_WINDOWS,STREAM_EVENTS,config,integer,pipeline,fixture,analyze,analyzeStream};
  if(typeof module==='object'&&module.exports)module.exports=api;root.RecommendationFeedback=api;
  if(typeof document==='undefined')return;
  const $=id=>document.getElementById(id),percent=n=>n===null?'未定义':(100*n).toFixed(1)+'%';let stage=0,result=null;
  function table(id,rows){const out=$(id);out.replaceChildren();for(const row of rows){const tr=document.createElement('tr');for(const value of row){const td=document.createElement('td');td.textContent=String(value);tr.appendChild(td);}out.appendChild(tr);}}
  function read(){return {cutoff:$('rfCutoff').value,task:$('rfTask').value,scenario:$('rfScenario').value};}
  function invalidate(){stage=0;result=null;['rfChainPanel','rfEventsPanel','rfSamplesPanel','rfComparePanel'].forEach(id=>$(id).hidden=true);$('rfStage').textContent='准备：按当前截止时间重新组装日志';$('rfError').textContent='';$('rfNext').disabled=false;}
  function render(){const r=result,s=r.summary;const labels=['准备','1 / 4 · 请求 → 召回 → 排序 → 重排','2 / 4 · 截止可见日志：去重与绑定','3 / 4 · 按曝光窗口产生标签','4 / 4 · 核对分母与错误对照'];$('rfStage').textContent=labels[stage];$('rfNext').disabled=stage===4;
    ['rfChainPanel','rfEventsPanel','rfSamplesPanel','rfComparePanel'].forEach((id,i)=>$(id).hidden=stage<i+1);
    if(stage>=1){table('rfChainRows',r.chains.map(x=>[x.request+' / '+x.user,x.time,x.recalled.join('、'),x.ranked.map(k=>k+'('+x.scores[k]+')').join(' → '),x.reranked.join(' → ')]));$('rfCounts').textContent=s.requests+' 次请求 / '+s.users+' 位用户 / '+s.recalled+' 个请求-候选对 / '+s.reranked+' 个重排位置。当前任务：'+TASKS[r.config.task].name+'；截止 '+r.config.cutoff+' 分钟。';}
    if(stage>=2){table('rfEventRows',r.visible.map(e=>[e.id,e.type,e.time,e.request+'/'+e.user+'/'+e.item,e.exposure||'—',e.seconds!==undefined?e.seconds+' 秒':e.stars!==undefined?e.stars+' 星':'—']));$('rfDiagnostics').textContent='可见原始事件 '+s.raw+' 条；相同 ID 同内容重复 '+s.duplicates+' 条；去重并隔离 ID 冲突后 '+s.unique+' 条；有效曝光 '+s.exposures+' 次。\n'+(r.issues.map(e=>e.id+'：'+e.reason).join('\n')||'没有绑定或 ID 冲突。');}
    if(stage>=3){table('rfSampleRows',r.samples.map(x=>[x.exposure+' / '+x.request+'/'+x.item,x.start+' → '+x.deadline,x.mature?'已成熟':'等待窗口',x.hits.join('、')||'无',x.outside.join('、')||'无',x.label===null?'未知':x.label,x.ratings.map(e=>e.stars+' 星').join('、')||'未评分']));$('rfSampleSummary').textContent='成熟 '+s.mature+' = 正例 '+s.positive+' + 负例 '+s.negative+'；等待 '+s.pending+'；无有效曝光记录的请求-候选对 '+s.noExposure+'。正例占比 '+s.positive+'/'+s.mature+' = '+percent(s.rate)+'（仅成熟曝光）。';}
    if(stage>=4){table('rfComparisonRows',[['正确方式：只用成熟曝光',s.positive,s.mature,percent(s.rate)],['错误：窗口未满也标 0',s.observedPositive,s.exposures,percent(s.prematureRate)],['错误：所有召回候选都标 0/1',s.observedPositive,s.recalled,percent(s.allCandidateRate)]]);$('rfComparisonNote').textContent='两种错误做法把当前已看到的正反馈记为 1，其余一律补 0，把等待中的曝光甚至未曝光的候选都算进了分母。分母和样本成熟度都不一致，绝不能把占比变化当成模型效果差异。当前已隔离日志异常 '+r.issues.length+' 条；存在缺损时，即使观察窗口走完也不能断定日志完整。';}}
  function run(all){try{result=analyze(read());stage=all?4:Math.min(4,stage+1);render();$('rfError').textContent='';}catch(e){invalidate();$('rfError').textContent=e.message;}}
  $('rfNext').addEventListener('click',()=>run(false));$('rfRun').addEventListener('click',()=>run(true));$('rfCompare').addEventListener('click',()=>run(true));
  $('rfReset').addEventListener('click',()=>{$('rfCutoff').value='26';$('rfTask').value='consume';$('rfScenario').value='clean';invalidate();});
  $('rfMature').addEventListener('click',()=>{$('rfCutoff').value='40';invalidate();run(true);});
  $('rfCutoff').addEventListener('input',invalidate);['rfTask','rfScenario','rfCutoff'].forEach(id=>$(id).addEventListener('change',invalidate));
  $('rfSnapshot').textContent=JSON.stringify({version:'qinghe-feedback-v1',items:ITEMS,requests:REQUESTS,events:EVENTS},null,2);invalidate();
  function renderStream(){
    const origin=$('rfAttrOrigin').value||'exposure';
    const windowMode=$('rfStreamWindow').value||'short';
    const crossSessionBug=Boolean($('rfCrossBug').checked);
    const skipMask=$('rfSkipMask').checked;
    const r=analyzeStream({origin,windowMode,crossSessionBug,skipMask});
    const windows=$('rfWindows');
    windows.replaceChildren();
    for(const sample of r.samples){
      const row=document.createElement('div');
      row.className='rf-win';
      const label=document.createElement('span');
      label.textContent=sample.exposure+(sample.startTime===null?' 无点击起点':` [${sample.startTime}, ${sample.endTime}]`);
      row.appendChild(label);
      const track=document.createElement('div');
      track.className='rf-win-track';
      for(let time=0;time<=28;time++){
        const tick=document.createElement('span');
        if(sample.startTime!==null && time>=sample.startTime && time<=sample.endTime)tick.className='rf-inside';
        if([0,2,6,12,15,18,28].includes(time))tick.textContent=String(time);
        if(time===r.now)tick.className+=' rf-now';
        track.appendChild(tick);
      }
      row.appendChild(track);
      windows.appendChild(row);
    }
    const strip=$('rfStreamTimeline');
    strip.replaceChildren();
    for(const ev of r.events){
      const card=document.createElement('div');
      const isBugEv=crossSessionBug&&ev.id==='v2';
      card.className='rf-ev-card '+(isBugEv?'rf-ev-bug':ev.type==='exposure'?'rf-ev-exp':ev.type==='click'?'rf-ev-clk':'rf-ev-conv');
      const head=document.createElement('span');
      head.className='rf-ev-head';
      head.textContent=ev.id+' · t='+ev.time+' ('+ev.session+')';
      const meta=document.createElement('span');
      meta.className='rf-ev-meta';
      meta.textContent=isBugEv?'[错连到 e2] '+ev.desc:ev.desc;
      card.appendChild(head);card.appendChild(meta);strip.appendChild(card);
    }
    const tbody=$('rfStreamRows');
    tbody.replaceChildren();
    for(const s of r.samples){
      const tr=document.createElement('tr');
      if(s.anomalous)tr.className='rf-row-alert';
      else if(s.label==='ignore')tr.className='rf-row-mask';
      const winText=s.startTime===null?(s.bypassed?'无点击，误用曝光起点':'无点击起点（条件屏蔽）'):(origin==='click'?'点击 t=':'曝光 t=')+s.startTime+' → ['+s.startTime+', '+s.endTime+']'+(s.mature?'（已闭合）':'（未闭合）');
      const labelText=s.label==='ignore'?'ignore（掩码）':s.label===1?(s.anomalous?'1（错连假正例！）':'正例 1'):s.bypassed?'0（错误进入训练）':'负例 0';
      const cells=[s.exposure+' (t='+s.time+')',s.session+' / '+(s.clicked?'已点击 '+s.clickId+'@'+s.clickTime:'未点击'),winText,s.bound.join('、')||'无',s.entersTraining?'进入训练':'不进入训练（跳过损失）',labelText,s.reason];
      for(const val of cells){const td=document.createElement('td');td.textContent=String(val);tr.appendChild(td);}
      tbody.appendChild(tr);
    }
    const m=r.summary;
    $('rfStreamSummary').textContent='当前 T='+r.now+'｜归因起点：'+(origin==='click'?'点击起算（条件转化）':'曝光起算（曝光后转化）')+'｜窗口：'+STREAM_WINDOWS[windowMode].name+'｜进入训练 '+m.entered+'/'+m.totalExposures+' 条（正例 '+m.positive+'、负例 '+m.negative+'、ignore 掩码 '+m.masked+'）。';
    const second=r.samples[1];
    if(m.outsideWindow)$('rfStreamSummary').textContent+=' e1 曝光起算 5 分钟内无转化，16 分钟内有转化。';
    if(m.misattributedCount)$('rfStreamSummary').textContent+=second.entersTraining
      ? ' 跨会话错连污染了训练标签，v2 被挂到 e2。'
      : ' v2 错挂 e2，掩码拦截，e2 仍为 ignore。';
    if(second.bypassed)$('rfStreamSummary').textContent+=' e2 跳过检查，原本应为 ignore。';
  }
  ['rfAttrOrigin','rfStreamWindow','rfCrossBug','rfSkipMask'].forEach(id=>$(id).addEventListener('change',renderStream));
  $('rfStreamReset').addEventListener('click',()=>{$('rfAttrOrigin').value='exposure';$('rfStreamWindow').value='short';$('rfCrossBug').checked=false;$('rfSkipMask').checked=false;renderStream();});
  $('rfDetectiveBtn').addEventListener('click',()=>{const box=$('rfDetectiveReveal');box.hidden=!box.hidden;$('rfDetectiveBtn').textContent=box.hidden?'揭晓排查线索':'收起排查线索';});
  renderStream();
})(typeof globalThis!=='undefined'?globalThis:this);
