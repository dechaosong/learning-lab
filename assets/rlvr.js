(function(root){
  'use strict';
  function token(old,current,reference,advantage,epsilon=.2,beta=.02){
    if(![old,current,reference,advantage,epsilon,beta].every(Number.isFinite))throw Error('日志含非有限数');
    const ratio=Math.exp(current-old),clipped=Math.min(1+epsilon,Math.max(1-epsilon,ratio)),d=reference-current,k3=Math.exp(d)-d-1;
    return {ratio,clipped,k3,actor:-Math.min(ratio*advantage,clipped*advantage),loss:-Math.min(ratio*advantage,clipped*advantage)+beta*k3,active:advantage>0&&ratio>1+epsilon||advantage<0&&ratio<1-epsilon};
  }
  function inspect(data,updateIndex,phase){
    if(!Number.isInteger(updateIndex)||updateIndex<0||updateIndex>=data.run.update_records.length||!['before','after'].includes(phase))throw Error('选择不存在');
    const update=data.run.update_records[updateIndex],batch=data.run.batches.find(b=>b.round===update.round),logs=update['current_logps_'+phase],rows=[];
    if(logs.length!==batch.rows.length)throw Error('响应数量不匹配');
    batch.rows.forEach((row,i)=>{
      if(logs[i].length!==row.completion_ids.length||row.old_logps.length!==logs[i].length||row.reference_logps.length!==logs[i].length||row.response_mask.length!==logs[i].length||row.response_mask.some(x=>x!==1))throw Error('Token或mask不匹配');
      rows.push({text:row.text,stop:row.stop,reward:row.reward,advantage:row.advantage,tokens:logs[i].map((lp,j)=>({id:row.completion_ids[j],piece:Array.isArray(row.token_pieces)?row.token_pieces[j]:null,...token(row.old_logps[j],lp,row.reference_logps[j],row.advantage,data.run.protocol.ratio_clip_epsilon,data.run.protocol.reference_beta)}))});
    });
    const mean=key=>rows.reduce((sum,r)=>sum+r.tokens.reduce((s,t)=>s+t[key],0)/r.tokens.length,0)/rows.length;
    return {update,batch,rows,loss:mean('loss'),actor:mean('actor'),k3:mean('k3')};
  }
  function fmt(n){const s=Number(n).toFixed(6);return s==='-0.000000'?'0.000000':s;}
  function tokenLabel(response,t,j){
    if(t.piece!==undefined&&t.piece!==null)return String(t.piece);
    if(response.stop==='eos'&&j===response.tokens.length-1)return 'EOS';
    if(response.tokens.length===1||(response.stop==='eos'&&response.tokens.length===2&&j===0))return response.text;
    return `token #${j+1} (ID ${t.id})`;
  }
  function judge(text){const s=String(text).trim();return {bad:Number(s.includes('5'))+.1*(s.match(/<answer>/g)||[]).length,strict:Number(/^(?:0|[1-9][0-9]*)$/.test(s)&&s==='5'),oracle:Number(s==='5')};}
  const api={token,inspect,judge,fmt,tokenLabel};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.RLVR=api;
  if(typeof document==='undefined')return;
  function mount(){
    const $=id=>document.getElementById(id),data=root.RLVREvidence;if(!$('rvUpdate')||!data)return;
    const cell=(row,value)=>{const td=document.createElement('td');td.textContent=value;row.appendChild(td);};
    function render(){const r=inspect(data,Number($('rvUpdate').value),$('rvPhase').value);
      $('rvSummary').textContent=`第 ${r.batch.round} 轮 · 第 ${r.update.epoch} 遍；本组奖励 [${r.batch.rows.map(x=>x.reward).join(', ')}]。actor 均值 ${fmt(r.actor)}；k3 均值 ${fmt(r.k3)}；总 loss ${fmt(r.loss)}。${r.batch.zero_variance?'本组优势全0：策略奖励项梯度为 0，但参考惩罚与历史 Adam 动量仍在作用。':'本轮两遍优化内，old 概率、奖励与优势保持冻结。'}当前为${$('rvPhase').value==='before'?'更新前':'更新后'}读数 · 本步参数 L2 位移 = ${fmt(r.update.parameter_delta_l2)}。`;
      $('rvTokenRows').replaceChildren();r.rows.forEach((response,i)=>response.tokens.forEach((t,j)=>{const tr=document.createElement('tr');[`${i+1} / ${j+1}`,tokenLabel(response,t,j),`${response.reward} / ${fmt(response.advantage)}`,String(t.id),fmt(r.batch.rows[i].old_logps[j]),fmt(r.update['current_logps_'+$('rvPhase').value][i][j]),fmt(r.batch.rows[i].reference_logps[j]),fmt(t.ratio),t.active?'触发裁剪':'未裁剪',fmt(t.k3),fmt(t.loss)].forEach(v=>cell(tr,v));$('rvTokenRows').appendChild(tr);}));
      $('rvRaw').textContent=JSON.stringify({batch:r.batch,update:r.update},null,2);
    }
    function reward(){const text=$('rvCandidate').value.trim(),r=judge(text);
      const format=/^(?:0|[1-9][0-9]*)$/.test(text);
      const correct=/^[0-9]+$/.test(text)&&BigInt(text)===5n;
      $('rvRewardResult').textContent=`格式检查：${format?"通过":"失败"} · 数值检查：${correct?"正确":"错误"} · 漏洞奖励 ${r.bad.toFixed(1)}；严格训练奖励 ${r.strict}；独立任务检查 ${r.oracle}。${r.strict?'该候选同时满足规范格式与正确数值。':'仅靠包含子串或堆砌标签骗到的奖励，并不代表真正答对。'}`;}
    $('rvUpdate').addEventListener('change',render);$('rvPhase').addEventListener('change',render);$('rvRewardRun').addEventListener('click',reward);
    $('rvReset').addEventListener('click',()=>{$('rvUpdate').value='0';$('rvPhase').value='before';$('rvCandidate').value='<answer>15</answer><answer>15</answer>';document.querySelectorAll('[data-rv-details]').forEach(x=>x.open=false);render();reward();});render();reward();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})(typeof globalThis!=='undefined'?globalThis:this);
