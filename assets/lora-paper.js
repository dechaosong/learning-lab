(function(root){'use strict';
function hand(mode='standard'){
 if(!['standard','zero','double','wrong-base'].includes(mode))throw Error('未知反例');
 const x=[3,4],w=[1,-1],a=mode==='zero'?[0,0]:[1,2],b=0,scale=1,y=2,eta=.001;
 const loaded=mode==='wrong-base'?[1,1]:w.slice();
 if(loaded.some((v,i)=>v!==w[i]))throw Error('加载前拦截 · 底座权重不一致：拒绝加载适配器，不能只看矩阵形状相同。');
 const z=a.reduce((s,n,i)=>s+n*x[i],0),base=w.reduce((s,n,i)=>s+n*x[i],0);
 const g=base-y,gradB=scale*g*z,gradA=a.map((_,i)=>scale*b*g*x[i]);
 const nextB=b-eta*gradB,delta=a.map(n=>scale*nextB*n),merged=loaded.map((n,i)=>n+delta[i]);
 const expected=base+scale*nextB*z,mergedOutput=merged.reduce((sum,v,i)=>sum+v*x[i],0),actual=mergedOutput+(mode==='double'?scale*nextB*z:0);
 return {x,w,a,b,scale,target:y,eta,z,base,loss:g*g/2,gradA,gradB,nextB,delta,merged,mergedOutput,expected,actual,error:Math.abs(actual-expected)};
}
if(typeof module!=='undefined')module.exports={hand};root.LoRAPaper={hand};
if(typeof document==='undefined'||!document.getElementById('lpNext'))return;
const $=id=>document.getElementById(id);let stage=0;
function render(){try{const r=hand($('lpMode').value);$('lpResult').textContent=[
 '输入 x='+JSON.stringify(r.x)+'；W₀='+JSON.stringify(r.w)+'；A='+JSON.stringify(r.a)+'；B=0；α/r=1',
 '前向：Ax='+r.z+'；W₀x='+r.base+'；目标2；半平方损失='+r.loss,
 '反向：∂L/∂A='+JSON.stringify(r.gradA)+'；∂L/∂B='+r.gradB+'；SGD η=.001 后 B='+r.nextB,
 '合并：Wmerged='+JSON.stringify(r.merged.map(value=>Number(value.toFixed(6))))+'；合并点乘='+r.mergedOutput.toFixed(6)+'；两路绝对差='+Math.abs(r.mergedOutput-r.expected).toExponential(2)+'；正确输出='+r.expected.toFixed(6)+'；当前路径='+r.actual.toFixed(6)+'；若重复应用，多加量='+r.error.toFixed(6)
 ].slice(0,stage+1).join('\n');$('lpNext').disabled=stage===3;}catch(e){$('lpResult').textContent=e.message;$('lpNext').disabled=true;}}
$('lpNext').addEventListener('click',()=>{stage++;render();});$('lpMode').addEventListener('change',()=>{stage=0;render();});$('lpReset').addEventListener('click',()=>{stage=0;$('lpMode').value='standard';render();});
function report(){const row=root.LoRAPaperEvidence.runs.find(x=>x.task===$('lpTask').value&&x.rank===Number($('lpRank').value)&&x.seed===Number($('lpSeed').value));const peers=root.LoRAPaperEvidence.runs.filter(x=>x.task===row.task&&x.rank===row.rank);
 $('lpRuns').textContent=`秩 ${row.rank} · 可训练 ${row.trainable} 项，完整矩阵 ${row.frozen} 项。测试损失 · `+peers.map(x=>`种子 ${x.seed} → ${x.metrics.test.toFixed(6)}`).join(' ｜ ');
 $('lpReport').textContent=JSON.stringify({来源:'本地 CPU 预计算记录（切换选项直接读取对应结果）',任务:row.task,seed:row.seed,rank:row.rank,alpha:row.alpha,scale:row.scale,底座参数:row.frozen,可训练参数:row.trainable,更新次数:row.updates,样本读取:row.sample_reads,损失:row.metrics,合并最大误差:row.merge_max_abs,重载最大误差:row.reload_max_abs,首步梯度:row.first_step,训练轨迹:row.curve},null,2);}
for(const id of ['lpTask','lpRank','lpSeed'])$(id).addEventListener('change',report);render();report();
})(typeof globalThis!=='undefined'?globalThis:this);
