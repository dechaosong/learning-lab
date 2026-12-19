(function(g){'use strict';
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function cards(items){return '<div class="result-cards">'+items.map(([k,v])=>`<div><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('')+'</div>';}
function table(headers,rows){return '<div class="result-table"><table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';}
function evolution(r){return cards([['当前可见连接',r.pairs+' 对'],['末位置读取',r.lastKeys.join('、')],['序列长度',r.mask.length]])+table(['缓存假设','状态载荷 / B'],Object.entries(r.stateBytes).map(([k,v])=>[({mha:'MHA',gqa:'GQA',mqa:'MQA',latentPlusRotary:'潜在状态 + 位置分量',windowGQA:'窗口 GQA',recurrentToy:'定长递推状态'})[k],v]))+'<p>更少连接会改变信息可见性，更少状态也不自动保证同等质量。图和统计表对应当前长度，模型设计仍需独立评估。</p>';}
function moe(r){return cards([['阶段',['专家放置','分发 dispatch','专家计算 compute','加权合并 combine'][r.阶段]],['专家归属设备',r.放置.join('、')],['远端支路',r.通信账本?.remoteBranches??'下一步查看']])+ (r.通信账本?table(['通信项目','字节'],[['输入载荷',r.通信账本.dispatchPayload],['分发元数据',r.通信账本.dispatchMetadata],['返回载荷',r.通信账本.combinePayload],['返回元数据',r.通信账本.combineMetadata],['合计',r.通信账本.total]]):'<p>先固定专家归属，再看 token 路由；设备编号为本地逻辑放置。</p>')+(r.设备负载?cards([['两设备支路负载',r.设备负载.join(' / ')],['服务轮数',r.服务轮数],['丢弃支路',r.丢弃支路]]):'')+(r.合并输出?table(['token','合并向量'],r.合并输出.map((v,i)=>[i,v.map(x=>x.toFixed(6)).join(', ')]))+'<p>与完整 CPU 参考最大差：'+esc(r.CPU参考最大差)+'。丢弃支路会改变输出；排队会增加轮次。</p>':'<p>下一步展示真实记录中的计算与合并结果（逻辑验证，非网络计时）。</p>');}
function multi(r){return '<ol class="result-flow"><li>输入 '+esc(r.inputHWC.join(' × '))+'</li><li>中心裁剪 → 336 × 336</li><li>24 × 24 patch → 576 个视觉位置</li><li>去除 CLS / 投影 → 576 × 4096</li><li>'+esc(r.textPositions)+' 个文本 + 576 个视觉 → '+esc(r.mergedPositions)+' LLM位置</li></ol>'+cards([['上下文上限',r.contextLimit],['是否容纳',r.fitsContext?'可以':'超出：不能直接送入模型'],['裁剪起点 y, x',r.cropOriginYX.join(', ')]])+table(['模块','可训练参数','状态'],[['视觉编码器',r.trainable.vision,'冻结'],['连接器（projector）',r.trainable.projector,'可训练'],['语言模型',r.trainable.language,r.trainable.language?'可训练':'冻结']])+'<p>切换阶段只重算规划中的冻结标记，此路径依据公开配置与合成图像演示，未加载预训练权重。</p>';}
const phases={ready_before_forward:['前向前','权重保持分片；Adam 状态已由预热初始化。'],inside_layer0_forward:['第 1 层计算中','第 1 层参数已聚集，其他层仍分片。'],inside_layer2_forward:['第 2 层计算中','第 1 层已重新分片，第 2 层参数正在使用。'],after_forward_reshard:['前向结束','reshard_after_forward = true，完整参数释放回分片形态。'],after_backward_reduce_scatter:['反向结束','梯度完成 Reduce-Scatter；再次聚集与释放发生在反向内部。'],after_optimizer:['更新结束','AdamW 更新本地参数分片，等待下一次前向。']};
function shard(r){const phase=phases[r.phase]||[r.phase,'按当前阶段记录核对张量状态。'];return '<h4>'+esc(phase[0])+' · 阶段 '+esc(r.阶段)+' / '+esc(r.总阶段)+'</h4>'+cards([['参数 / B',r.parameter_storage_bytes],['梯度 / B',r.gradient_storage_bytes],['优化器 / B',r.optimizer_storage_bytes],['当前可见合计 / B',r.tracked_persistent_storage_bytes],['整步 CPU 追踪峰值 / B',r.整步CPU追踪峰值]])+'<p>'+esc(phase[1])+' 当前表按模型暴露的张量计数，不包含内部保留分片或临时缓冲，不能与整步追踪峰值混为一谈。</p>';}
function estimate(r){return table(['理想持久内存估算（FP32）','字节'],Object.entries(r.仅FP32持久P_G_m_v估算))+'<p>'+esc(r.不含)+'</p>';}
function parallel(r){
  const plan=r.PP理想日程, output=r.TP手算;
  const ticks=Array.from({length:plan.makespan},(_,tick)=>tick);
  const rows=[0,1].map(stage=>{
    const events=plan.events.filter(e=>e.stage===stage);
    const cells=ticks.map(tick=>{
      const event=events.find(e=>e.start===tick);
      return event?`<td class="slot-${event.kind}">${event.kind}${event.microbatch}</td>`:'<td class="slot-idle">空</td>';
    }).join('');
    return `<tr><th scope="row">阶段 ${stage}</th>${cells}</tr>`;
  }).join('');
  return cards([['TP 输出',output.output.join(', ')],['正确参考',output.correctOutput.join(', ')],
    ['PP 总时长',plan.makespan+' u'],['理想利用率',(100*plan.utilization).toFixed(1)+'%'],['全局 batch',plan.globalBatch]])+
    '<p>'+ (output.output.every((x,i)=>x===output.correctOutput[i])?'两个 TP 分片的部分输出相加。':'漏掉第二个 TP 分片的贡献，结果只剩 [1, 2]。')+'</p>'+
    '<div class="result-table pipeline-schedule" tabindex="0" role="region" aria-label="理想流水线时间表，可横向滚动"><table>'+
    '<caption>每格 1 u。F 为前向，B 为反向，数字对应同一微批。</caption><thead><tr><th scope="col">时刻</th>'+
    ticks.map(tick=>`<th scope="col">${tick}</th>`).join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>'+
    `<p>沿 F0 从阶段 0 读到阶段 1，再沿 B0 返回。两阶段共 ${2*plan.makespan} 个格，计算占 ${plan.busyDeviceUnits} 格，空闲 ${plan.idleDeviceUnits} 格。这里设通信时间为零。</p>`;
}
function serviceBlocks(events,index){
  const owners=Array(16).fill(null);
  const released=[];
  for(let i=0;i<=index;i++){
    const e=events[i];
    if(e.event==='admit')for(const block of e.reserved_blocks)owners[block]=e.request;
    if(e.event==='release'){
      owners.forEach((owner,block)=>{
        if(owner===e.request){
          owners[block]=null;
          if(i===index)released.push(block);
        }
      });
    }
  }
  return {owners,released};
}
function serviceSummary(trace,index){
  const e=trace.events[index],blocks=serviceBlocks(trace.events,index);
  const names={enqueue:'进入等待队列',admit:'准入并预留块',execute_start:'开始处理',token:'发出 token',release:'结束请求',reject:'入口拒绝',shutdown:'服务结束'};
  const states={completed:'完成',cancelled:'取消',unfinished:'截止时未完成'};
  let detail='';
  switch(e.event){
    case 'enqueue': detail=`提示有 ${e.prompt_tokens} 个 token，计划最多生成 ${e.max_new} 个。此刻请求还在队列里。`;break;
    case 'admit': detail='本次分配的块号为 '+e.reserved_blocks.join('、')+'。预留决定容量，实际 K/V 随前向写入。';break;
    case 'execute_start':
      detail=e.prefix_hit?'命中完整提示缓存，直接取出保存的 logits 和 KV 来选首 token，跳过本次提示前向。':
        e.phase==='prefill'?'执行整段提示的前向，末位置 logits 用于选择首 token。':
        trace.incremental_kv?'只输入上一枚新 token，用已有 KV 计算下一份 logits。':'重新计算完整前缀，取得下一份 logits。';
      break;
    case 'token': {
      const emitted=trace.requests.find(request=>request.id===e.request).token_times_ns[e.generated-1];
      detail=`第 ${e.generated} 个 token 的发射时刻为 ${(emitted/1e6).toFixed(6)} ms，自身缓存 ${e.cache_tokens} 个位置。此刻所有活跃请求合计保留 ${e.live_kv_bytes} B KV，前缀缓存另计 ${e.prefix_kv_bytes} B 逻辑载荷。`;
      break;
    }
    case 'release':
      detail=states[e.status]+'。'+(blocks.released.length?'本事件归还块 '+blocks.released.join('、')+'。':'该请求一直在排队，结束时没有预留块需要归还。');break;
    case 'reject': detail='请求未进入执行。记录的原因：'+e.reason;break;
    case 'shutdown': detail='服务关闭，独立保存的前缀缓存条目数为 '+e.prefix_entries+'。';break;
  }
  const free=blocks.owners.filter(owner=>owner===null).length;
  const slots=blocks.owners.map((owner,id)=>{
    const mark=owner===null?'':owner===e.request?' current-owner':' occupied';
    return `<li class="pool-slot${mark}"><span>块 ${id}</span><strong>${esc(owner??'空闲')}</strong></li>`;
  }).join('');
  return cards([['当前事件',names[e.event]],['请求',e.request??'全部'],['事件记录时刻',(e.time_ns/1e6).toFixed(6)+' ms'],
    ['此刻空闲块',free+'/16']])+'<ol class="service-pool" aria-label="当前事件后的逻辑块归属">'+slots+'</ol><p>'+esc(detail)+'</p>'+
    table(['整次运行结果','请求数'],[['提交',trace.offered],['完成',trace.counts.completed],['取消',trace.counts.cancelled],
      ['拒绝',trace.counts.rejected],['未完成',trace.counts.unfinished]]);
}
if(typeof module!=='undefined')module.exports={cards,table,evolution,moe,multi,shard,estimate,parallel,serviceBlocks,serviceSummary};
if(typeof document==='undefined')return;
const mappings={evolutionOutput:evolution,moeSystemsOutput:moe,multiArchitectureOutput:multi,shardOutput:shard,shardEstimate:estimate,parallelOutput:parallel};
for(const [id,fn] of Object.entries(mappings)){const raw=document.getElementById(id);if(!raw)continue;const summary=document.getElementById(id+'Summary');function render(){try{summary.innerHTML=fn(JSON.parse(raw.textContent));}catch(e){summary.textContent=raw.textContent;}}new MutationObserver(render).observe(raw,{childList:true,characterData:true,subtree:true});render();}
function service(){
  const raw=document.getElementById('serviceTraceOutput');
  if(!raw)return;
  function render(){
    const trace=g.InferenceEvidence[document.getElementById('serviceTrace').value];
    const index=Number(document.getElementById('serviceEvent').value);
    document.getElementById('serviceSummary').innerHTML=serviceSummary(trace,index);
  }
  new MutationObserver(render).observe(raw,{childList:true});render();
}
function perf(){const raw=document.getElementById('perfOutput');if(!raw)return;function render(){const r=g.InferenceEvidence.summaries.find(x=>x.slots===Number(document.getElementById('perfSlots').value)&&x.incremental_kv===(document.getElementById('perfCache').value==='true'));document.getElementById('perfSummary').innerHTML=cards([['完成 token/s',r.median_completed_tokens_per_s.toFixed(1)],['TTFT 均值中位数',(r.median_run_mean_ttft_ns/1e6).toFixed(3)+' ms'],['E2E 均值中位数',(r.median_run_mean_e2e_ns/1e6).toFixed(3)+' ms'],['TPOT 均值中位数',(r.median_run_mean_tpot_ns/1e6).toFixed(3)+' ms']])+table(['重复','完整窗口 / ms'],r.duration_ns_all.map((n,i)=>[i+1,(n/1e6).toFixed(4)]))+`<p>每次 6 / 6 完成、共 36 token；${r.slots} 个活跃槽仍逐请求执行。调用后保留的活跃 KV 峰值${r.max_observed_live_kv_bytes} B；重算模式 0 B 不表示没有临时 KV 或激活。</p>`;}
new MutationObserver(render).observe(raw,{childList:true});render();}
function cap(){const raw=document.getElementById('capBudgetOutput');if(!raw)return;function render(){const n=Number(document.getElementById('capBlocks').value),kv=n*1024,total=41344+kv;document.getElementById('capSummary').innerHTML=cards([['容量',n+' 块 / '+4*n+' 槽'],['逻辑 KV',kv+' B'],['权重 + 预留 KV',total+' B'],['64 KiB 预算',total<=65536?'满足':'超出']])+'<p>'+(n===16?'当前为有实测证据的 16 块配置。':'这是容量反事实假设：没有运行此配置，延迟与质量实测不随滑块改变。')+' 未计入激活、临时张量与进程开销。</p>';}
new MutationObserver(render).observe(raw,{childList:true});render();}service();perf();cap();
})(typeof globalThis!=='undefined'?globalThis:this);
