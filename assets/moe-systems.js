(function(root){'use strict';function ledger(routes){const remote=routes.filter(x=>x.accepted&&x.source!==x.dest),unique=new Set(remote.map(x=>`${x.token}:${x.dest}`));return {remoteBranches:remote.length,uniqueInputs:unique.size,dispatchPayload:8*remote.length,dispatchMetadata:12*remote.length,combinePayload:8*remote.length,combineMetadata:8*remote.length,total:36*remote.length,deduplicatedInputPayload:8*unique.size};}function combine(packets){const out=Array.from({length:4},()=>[0,0]);for(const p of packets)for(let i=0;i<2;i++)out[p.token][i]+=p.gate*p.expert_output[i];return out;}function parameterLedger(record){
 const count=tensors=>Object.values(tensors).reduce((sum,shape)=>sum+(shape===null?0:shape.reduce((n,d)=>n*d,1)),0);
 const router=count(record.parameter_shapes.router),experts=record.parameter_shapes.experts.map(count),total=router+experts.reduce((a,b)=>a+b,0);
 const perDevice=[0,1].map(device=>router+experts.reduce((sum,n,i)=>sum+(record.placement[i]===device?n:0),0));
 const active=accepted=>record.token_owners.map((_,t)=>router+record.routes.filter(b=>b.token===t&&(!accepted||b.accepted)).reduce((sum,b)=>sum+experts[b.expert],0));
 return {router,experts,total,epPerDevice:perDevice,epTotal:perDevice.reduce((a,b)=>a+b,0),fullPerDevice:[total,total],fullTotal:2*total,selectedPerToken:active(false),executedPerToken:active(true)};
}

function policyDifference(records, layout) {
  const outputs = ['queue', 'drop'].map(policy => {
    const record = records.find(r => r.layout === layout && r.capacity === 2 && r.policy === policy);
    return combine(record.packets);
  });
  const differences = outputs[0].flatMap((row, token) => row.map((value, component) => ({
    token, component, error: Math.abs(value - outputs[1][token][component])
  })));
  return differences.reduce((best, item) => item.error > best.error ? item : best);
}
if(typeof module!=='undefined')module.exports={ledger,combine,parameterLedger,policyDifference};root.MoESystems={ledger,combine,parameterLedger};if(typeof document==='undefined')return;const button=document.getElementById('moeNext');if(!button)return;
const summary = document.getElementById('moeSystemsOutputSummary');
new MutationObserver(() => {
  const note = summary.querySelector('table:last-of-type');
  const reference = summary.querySelector('p');
  if (note && step === 3 && reference) {
    const delta = policyDifference(root.MoESystemsEvidence.cases, document.getElementById('moeLayout').value);
    reference.textContent = `同一接纳规则下，批量和逐条计算的最大差为 ${record.reference_max_error}。同一放置、容量 2，排队与丢弃最大绝对差为 ${delta.error.toFixed(6)}，在 T${delta.token} 的第 ${delta.component + 1} 个分量。`;
  }
}).observe(summary, {childList:true});
let record;
let step=0;function render(){const layout=document.getElementById('moeLayout').value,mode=document.getElementById('moeCapacity').value;const c=root.MoESystemsEvidence.cases.find(x=>x.layout===layout&&x.capacity===(mode==='full'?3:2)&&x.policy===(mode==='drop'?'drop':'queue'));const p=parameterLedger(c);
record = c;
const routes = document.getElementById('moeRoutes');
routes.innerHTML = step === 0 ? '' : '<div class="token-strip">' + c.routes.map(branch => {
  const path = `T${branch.token} → E${branch.expert}`;
  const transport = branch.source === branch.dest ? '本地' : '跨设备';
  const action = branch.accepted ? `门值 ${branch.gate.toFixed(3)}` : '丢弃';
  return `<span class="token">${branch.accepted ? path : '<del>' + path + '</del>'} · ${transport} · ${action}</span>`;
}).join('') + '</div>';

document.getElementById('moeParameterLedger').textContent=`实际 CPU 权重张量：router [2,4] = ${p.router}（无 bias）；各专家 ${p.experts.join(' / ')}；唯一参数 ${p.total}。
假设两设备 EP：每设备 ${p.epPerDevice.join(' / ')}，合计 ${p.epTotal} 个参数槽；完整复制：每设备 ${p.total}，合计 ${p.fullTotal}。
路由选中的每 token 参数：${p.selectedPerToken.join(' / ')}；容量接纳后实际涉及：${p.executedPerToken.join(' / ')}。
设备槽是部署假设，当前 CPU 进程仅保存一份权重，不是驻留内存实测；丢弃超量支路不会删除模型参数。`;
let result={阶段:step,总阶段:3,放置:c.placement,参数账本:p};if(step>=1)result={...result,路由:c.routes,通信账本:ledger(c.routes)};if(step>=2)result={...result,设备负载:c.device_accepted_branches,服务轮数:c.rounds,丢弃支路:c.dropped,专家输出:c.packets};if(step>=3)result={...result,合并输出:combine(c.packets),CPU参考最大差:c.reference_max_error};document.getElementById('moeSystemsOutput').textContent=JSON.stringify(result,null,2);button.disabled=step===3;}button.addEventListener('click',()=>{step++;render();});for(const id of ['moeLayout','moeCapacity'])document.getElementById(id).addEventListener('change',()=>{step=0;render();});document.getElementById('moeReset').addEventListener('click',()=>{step=0;document.getElementById('moeLayout').value='clustered';document.getElementById('moeCapacity').value='full';render();});render();})(globalThis);
