(function(root){'use strict';
function calculate(values,beta){if(!Array.isArray(values)||values.length<1||values.length>100||values.some(x=>!Number.isFinite(x)||Math.abs(x)>1e6)||!Number.isFinite(beta)||beta<0||beta>=1)throw Error('序列1–100项，绝对值≤10⁶的有限数，β∈[0,1)');let m=0,v=0,sum=0;return values.map((x,i)=>{m=beta*m+(1-beta)*x;v=beta*v+(1-beta)*x*x;sum+=x;const t=i+1,weight=-Math.expm1(t*Math.log(beta)),mhat=m/weight,vhat=v/weight;
  const weights=Array.from({length:t},(_,j)=>(1-beta)*beta**(t-j-1));
  const variance=weights.reduce((acc,w,j)=>acc+w/weight*(values[j]-mhat)**2,0);
  return {t,x,m,v,weight,mhat,vhat,variance,rawDifference:vhat-mhat*mhat,mean:sum/t,window:values.slice(Math.max(0,i-2),i+1).reduce((a,b)=>a+b,0)/Math.min(t,3),weights};});}
const api={calculate};root.EMALab=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),P=root.OptimizerPanels;let count=1,total=1;function render(){try{const raw=$('emaValues').value.split(',');if(raw.some(x=>!x.trim()))throw Error('逗号之间不能留空');const allRows=calculate(raw.map(Number),Number($('emaBeta').value||NaN));total=allRows.length;count=Math.max(1,Math.min(count,total));const rows=allRows.slice(0,count);$('emaError').textContent='';$('emaResult').hidden=false;$('emaStep').disabled=count>=total;P.table($('emaTable'),['步数 t','输入 x','累计均值','末 3 项均值','m','权重和','修正 m̂','修正 v̂','加权中心矩','v̂ − m̂²','该步最新项归一化权重'],rows.map(r=>[r.t,r.x,r.mean,r.window,r.m,r.weight,r.mhat,r.vhat,r.variance,r.rawDifference,r.weights.at(-1)/r.weight].map(P.fmt)));P.plot($('emaPlot'),['x','mean','window','m','mhat'].map(k=>({name:({x:'输入',mean:'累计均值',window:'末三项均值',m:'原始 EMA',mhat:'修正 EMA'})[k],points:rows.map(r=>[r.t,r[k]])})),'横轴：步数 t；纵轴：数值','step');const last=rows.at(-1);
  $('emaNormalized').textContent='第 '+last.t+' 步全部归一化权重（旧 → 新）= ['+last.weights.map(w=>P.fmt(w/last.weight)).join(', ')+']。';
  $('emaWeights').textContent='已展示 '+count+'/'+total+' 项；当前原始权重（旧 → 新）= '+last.weights.map(P.fmt).join(', ')+'；权重总和 = '+P.fmt(last.weight)+'；近似记忆尺度 1/(1 − β) = '+P.fmt(1/(1-Number($('emaBeta').value)))+'（非硬截断窗口）。';}catch(e){$('emaError').textContent=e.message;$('emaResult').hidden=true;$('emaStep').disabled=true;}}
$('emaExample').addEventListener('click',()=>{
  $('emaValues').value='2,2,2,8';
  $('emaBeta').value='0.5';
  count=4;
  render();
  $('emaResult').scrollIntoView({block:'nearest'});
});
$('emaStep').addEventListener('click',()=>{if(count<total){count++;render();}});$('emaAll').addEventListener('click',()=>{count=100;render();});$('emaReset').addEventListener('click',()=>{count=1;render();});$('emaDefault').addEventListener('click',()=>{$('emaValues').value='2,2,2,8,8,8,8,8';$('emaBeta').value='.8';count=1;render();});for(const id of ['emaValues','emaBeta'])$(id).addEventListener('input',()=>{count=1;render();});render();
})(typeof globalThis!=='undefined'?globalThis:this);
