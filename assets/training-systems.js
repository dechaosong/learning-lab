(function(root){'use strict';
const evidence=typeof module==='object'&&module.exports?require('./training-systems-evidence.js'):root.TrainingSystemsEvidence;
function memoryEstimate(p=69248,n=25,parameterBytes=4,gradients=true,adam=true){
 if(![p,n,parameterBytes].every(x=>Number.isSafeInteger(x)&&x>0))throw new RangeError('计数与元素字节必须为正整数');
 const weights=p*parameterBytes,grad=gradients?p*4:0,state=adam?2*p*4+4*n:0;
 if(!Number.isSafeInteger(weights+grad+state))throw new RangeError('超出安全计数范围');
 return {weights,grad,state,total:weights+grad+state};
}
function gradientExample(unequal=false,weighted=true){
 const targets=unequal?[[1],[3,5,7]]:[[1,3],[5,7]],counts=targets.map(x=>x.length),N=counts.reduce((s,x)=>s+x,0),local=targets.map(row=>row.reduce((s,y)=>s-2*y,0)/row.length);
 const averaged=local.reduce((s,g,i)=>s+g*(weighted?counts[i]/N:1/2),0),global=targets.flat().reduce((s,y)=>s-2*y,0)/N;
 return {targets,counts,local,averaged,global,error:Math.abs(averaged-global)};
}
if(typeof module==='object'&&module.exports)module.exports={memoryEstimate,gradientExample,evidence};
if(typeof document!=='undefined'){
 const $=id=>document.getElementById(id);
 if($('memoryNext')){let stage=0;const keys=['initial_before_first_update','ready_after_warmup_zero_grad','after_backward','after_update'],names=['首次更新前','一次预热并清空梯度后','被测步反向后','被测步更新后'];
  function render(){const mode=$('profileMode').value,actual=evidence.profile[mode][keys[stage]],b=Number($('parameterDtype').value),estimate=memoryEstimate(69248,25,b,stage>=2,stage>=1);
   $('memoryResult').textContent=names[stage]+'\n实际 CPU float32 唯一 storage：参数 '+actual.parameter_bytes+'；梯度 '+actual.gradient_bytes+'；AdamW tensor '+actual.optimizer_tensor_bytes+'；合计 '+actual.tracked_persistent_total_bytes+' bytes。\n独立静态估算：'+JSON.stringify(estimate)+' bytes。'+(b===4?'（对应实测 dtype 假设）':'（反事实假设：仅把参数设为 2 字节，梯度与 AdamW 仍按 4 字节估算；没有实测该精度配方，也未计入 master weights）')+'\n'+mode+' profiler追踪CPU峰值 '+evidence.profile[mode].profiler_tracked_cpu_peak_bytes+' bytes（不同于 CUDA allocated/reserved 或进程 RSS）。';$('memoryNext').disabled=stage===3;}
  $('memoryNext').addEventListener('click',()=>{stage=Math.min(3,stage+1);render();});['profileMode','parameterDtype'].forEach(id=>$(id).addEventListener('change',render));$('memoryReset').addEventListener('click',()=>{stage=0;$('profileMode').value='baseline';$('parameterDtype').value='4';render();});render();
 }
 if($('ddpSplit')){
  function render(){const r=gradientExample($('ddpSplit').value==='unequal',$('ddpWeight').value==='tokens');$('ddpResult').textContent='独立手算：w = 0，loss = (w − y)²。目标 '+JSON.stringify(r.targets)+'\n各 rank 目标数 '+r.counts.join(' / ')+'；本地平均梯度 '+r.local.join(' / ')+'\n当前归约结果 '+r.averaged+'；真正全局目标梯度 '+r.global+'；误差 '+r.error+'。'+(r.error?'即使每个 rank 收到同一个梯度，优化的目标仍可能错了。':'在当前目标与分母设定下等价。')+'\n浏览器交互区按精确公式即时演示；真实双进程 CPU 实测见下方报告。';const key=$('ddpTail').value;const epoch=Number($('ddpEpoch').value);$('samplerResult').textContent=JSON.stringify(evidence.tokens.sampler[key][epoch],null,2);}
  ['ddpSplit','ddpWeight','ddpTail','ddpEpoch'].forEach(id=>$(id).addEventListener('change',render));$('ddpReset').addEventListener('click',()=>{$('ddpSplit').value='equal';$('ddpWeight').value='tokens';$('ddpTail').value='drop_last_false';$('ddpEpoch').value='0';render();});render();
 }
}
})(typeof globalThis!=='undefined'?globalThis:this);
