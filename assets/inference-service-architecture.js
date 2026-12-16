(function(g){'use strict';
function view(trace,index){const i=Math.max(0,Math.min(trace.events.length-1,Number(index)||0));return {index:i,total:trace.events.length,event:trace.events[i],counts:trace.counts,offered:trace.offered,final_free_blocks:trace.final_free_blocks};}
if(typeof module!=='undefined')module.exports={view};
if(typeof document==='undefined')return;
const data=g.InferenceEvidence,select=document.getElementById('serviceTrace'),slider=document.getElementById('serviceEvent');
function render(){const t=data[select.value];slider.max=t.events.length-1;const v=view(t,slider.value);slider.value=v.index;document.getElementById('serviceTraceOutput').textContent=`已保存真实 CPU trace；事件 ${v.index+1}/${v.total}\n${JSON.stringify(v.event,null,2)}\n整次运行：${JSON.stringify(v.counts)}；offered=${v.offered}；最终空闲块=${v.final_free_blocks}/16`;}
select.addEventListener('change',()=>{slider.value=0;render();});slider.addEventListener('input',render);document.getElementById('serviceNext').addEventListener('click',()=>{slider.value=Number(slider.value)+1;render();});document.getElementById('serviceLast').addEventListener('click',()=>{slider.value=data[select.value].events.length-1;render();});document.getElementById('serviceReset').addEventListener('click',()=>{select.value='normal';slider.value=0;render();});render();
})(typeof globalThis!=='undefined'?globalThis:this);
