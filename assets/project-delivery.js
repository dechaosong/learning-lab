(function(root){'use strict';
 function states(e){return ['synthetic','text'].flatMap(k=>['head-only','full'].map(m=>({task:k,mode:m,...e.results[k][m]})));}
 if(typeof module!=='undefined')module.exports={states};if(typeof document==='undefined')return;
 const select=document.getElementById('pdSelect');if(!select)return;const d=root.ProjectDelivery,summary=document.getElementById('pdSummary'),table=document.getElementById('pdTable'),raw=document.getElementById('pdRaw'),esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),num=x=>Number(x).toFixed(6);
 const grid=(h,rows)=>'<div class="pd-scroll"><table><thead><tr>'+h.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 function render(){let payload;
  if(select.value==='quality'){const rows=states(d.verify);summary.textContent='恢复一致与任务质量分别验收。合成full优于head-only；自然文本full留出NLL更差，保留真实失败。';table.innerHTML=grid(['语料 / 模式','留出目标数','NLL','正确率','真实生成'],rows.map(r=>[r.task+' / '+r.mode,r.validation.tokens,num(r.validation.nll),(100*r.validation.accuracy).toFixed(2)+'%',Array.isArray(r.generated)?r.generated.join(' / '):r.generated]));payload=rows;}
  else if(select.value==='resume'){summary.textContent='文件包内父子进程分别加载后，四路下一步最大差均0。另一个epoch协议真实续5步：目标数20/80/80/20/80，跨尾批、两次洗牌与StepLR。';table.innerHTML=grid(['边界 / 对照','结果'],[['4个checkpoint评价/生成','与原记录相同'],['父子进程各自恢复后更新','最大差0，容差1e−7'],['跨边界五步','最大差0'],['同权重+同batch重置AdamW','参数差 '+num(d.verify.negative_controls.reset_optimizer_same_model_batch_step.parameter_max_abs)],['错误数据身份','加载拒绝'],['移出仓库解压验收','实际成功；已准备虚拟环境解释器']]);payload={results:d.verify.results,negative:d.verify.negative_controls,relocation:d.relocation.portable_check};}
  else if(select.value==='files'){summary.textContent='45份列明文件，原始语料/源码/日志/小模型checkpoint一起交付。校验先于模型加载；SHA检测与清单不一致，但不是来源签名。';table.innerHTML=grid(['工件','字节数','SHA256'],[['压缩包',d.artifact.archive_bytes,d.artifact.archive_sha256],['全部载荷',d.artifact.package_payload_bytes,'逐文件见原始manifest']]);payload={artifact:d.artifact,manifest:d.manifest};}
  else {summary.textContent='E16是单独的预训练适配扩展，P02只核源文件/协议身份并附已有完整证据。本包未带135M权重、未重训。保持集严格分数不能等同保留能力；“2+2”从事实正确退化为2。';table.innerHTML=grid(['方法','任务test严格正确','保持集严格正确','保存/恢复含义'],['frozen','full','lora'].map(m=>{const e=d.adaptation.evaluations[m];return [m,e.evaluation.test.correct+'/8',e.evaluation.retention.correct+'/6',m==='frozen'?'固定底座':'新进程推理重载差0；不等于续训'];}));payload=d.adaptation;}
  raw.textContent=JSON.stringify(payload,null,2);
 }
 select.addEventListener('change',render);document.getElementById('pdReset').addEventListener('click',()=>{select.value='quality';render();});render();
})(typeof window!=='undefined'?window:globalThis);
