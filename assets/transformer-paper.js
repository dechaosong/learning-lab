(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.TransformerPaper=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const keys=[[Math.SQRT2*Math.log(2),0],[0,Math.SQRT2*Math.log(2)],[0,0]];
const fullValues=[[2,0,3],[0,3,0],[4,4,3]];
const queries=[[1,0],[0,1],[1,1]];
function residualExample(secondCoordinate) {
 const input = [1, secondCoordinate], update = [3, 1];
 const sum = input.map((x, i) => x + update[i]);
 const mean = (sum[0] + sum[1]) / 2;
 const centered = sum.map(x => x - mean);
 const variance = (centered[0] ** 2 + centered[1] ** 2) / 2;
 const normalized = centered.map(x => x / Math.sqrt(variance + 0.00001));
 return {input, update, sum, mean, variance, normalized};
}
function attend(q,k,v,allowed){
 if(!allowed.some(Boolean))throw new RangeError('没有可见 key：拒绝全屏蔽行，不能把 NaN 当概率。');
 const scores=k.map((key,i)=>allowed[i]?key.reduce((s,x,j)=>s+x*q[j],0)/Math.sqrt(q.length):-Infinity);
 const m=Math.max(...scores), exps=scores.map(s=>Math.exp(s-m)), total=exps.reduce((s,x)=>s+x,0), weights=exps.map(x=>x/total);
 return {scores,weights,output:v[0].map((_,d)=>weights.reduce((s,w,i)=>s+w*v[i][d],0))};
}
function experiment(type,row,valid,broken,wideValue=false){
 if(!['encoder','self','cross'].includes(type)||!Number.isInteger(row)||row<0||row>2||!Number.isInteger(valid)||valid<0||valid>3)throw new RangeError('Invalid experiment configuration');
 const allowed=keys.map((_,j)=>j<valid&&(type!=='self'||broken||j<=row));
 const valueWidth=wideValue?3:2;
 const values=fullValues.map(v=>v.slice(0,valueWidth));
 const shape=`Q [1,1,3,2] 与 Kᵀ [1,1,2,3] 产生 [1,1,3,3] 的缩放分数，按行 softmax 得 A。V 与 AV 均为 [1,1,3,${valueWidth}]（本例 T=S=3）`;
 return {...attend(queries[row],keys,values,allowed),allowed,q:queries[row],keys,values,source:type==='cross'?'Q：目标侧；K/V：Encoder 输出':'Q/K/V：同一侧序列',shape};
}
function alignment(s){if(!Array.isArray(s)||s.length<2)throw new RangeError('至少两个 token');return {x:s.slice(0,-1),y:s.slice(1),tokens:s.length-1};}
if(typeof document!=='undefined'){
 const $=id=>document.getElementById(id), ids=['paperType','paperRow','paperValid','paperBroken'];
 if ($('paperResidualInput')) {
  const row = values => '[' + values.join(', ') + ']';
  const drawResidual = () => {
   const r = residualExample(Number($('paperResidualInput').value));
   $('paperResidualSum').textContent = row(r.input) + ' + ' + row(r.update) + ' = ' + row(r.sum);
   $('paperResidualStats').textContent = '均值 ' + r.mean + '，方差 ' + r.variance;
   $('paperResidualNorm').textContent = row(r.normalized.map(x => Number(x.toFixed(6))));
  };
  $('paperResidualInput').addEventListener('change', drawResidual);
  drawResidual();
 }
 let stage=0;
 function drawMixture(r){
  const figure=$('paperMix');
  figure.hidden=stage!==3;
  if(figure.hidden)return;
  const rows=$('paperMixRows');
  rows.replaceChildren();
  const scale=Math.max(...r.values.flat());
  r.output.forEach((total,d)=>{
   const row=document.createElement('div');
   const label=document.createElement('span');
   const bar=document.createElement('span');
   const value=document.createElement('span');
   row.className='paper-coordinate';
   label.textContent=`维 ${d+1}`;
   bar.className='paper-contributions';
   const terms=r.weights.map((w,i)=>w*r.values[i][d]);
   for(const [i,term] of terms.entries()){
    const part=document.createElement('span');
    part.className='paper-key-'+i;
    part.style.width=(100*term/scale)+'%';
    bar.append(part);
   }
   value.textContent=total.toFixed(3);
   const description=terms.map((x,i)=>`key ${i} 贡献 ${x.toFixed(3)}`).join('，');
   bar.setAttribute('role','img');
   bar.setAttribute('aria-label',description);
   bar.title=description;
   row.append(label,bar,value);
   rows.append(row);
  });
 }
 function render(){
  const isSelf=$('paperType').value==='self';
  $('paperBroken').disabled=!isSelf;
  if(!isSelf)$('paperBroken').checked=false;
  let failed=false;
  try{const r=experiment($('paperType').value,Number($('paperRow').value),Number($('paperValid').value),$('paperBroken').checked,$('paperWide').checked);
   $('paperStatus').textContent=r.source+'。'+r.shape+'。'+($('paperBroken').checked&&isSelf?'故障：移除 causal mask 会允许读未来。':'正常结构。');
   $('paperResult').textContent=['第1步 Q = '+JSON.stringify(r.q)+'；K = '+JSON.stringify(r.keys)+'；V = '+JSON.stringify(r.values),'第2步 合法 key = '+r.allowed.join(', ')+'；scaled scores = '+r.scores.map(x=>Number.isFinite(x)?x.toFixed(5):'−∞').join(', '),'第3步 softmax weights = '+r.weights.map(x=>x.toFixed(5)).join(', '),'第4步 Σ weight × V = ['+r.output.map(x=>x.toFixed(5)).join(', ')+']'].slice(0,stage+1).join('\n');
   drawMixture(r);
  }catch(e){failed=true;$('paperMix').hidden=true;$('paperStatus').textContent=e.message;$('paperResult').textContent='该配置没有有效注意力分布，请恢复至少一个可见 key。';}
  $('paperNext').disabled=failed||stage===3;
 }
 if($('paperType')){ids.forEach(id=>$(id).addEventListener('change',()=>{stage=0;render();}));$('paperWide').addEventListener('change',render);$('paperNext').addEventListener('click',()=>{stage=Math.min(3,stage+1);render();});$('paperReset').addEventListener('click',()=>{$('paperType').value='cross';$('paperRow').value='0';$('paperValid').value='2';$('paperBroken').checked=false;$('paperWide').checked=false;stage=0;render();});render();}
 if($('shiftMode')){
 const sequence=['<BOS>','step1','0','1','2','<EOS>'];
 function draw(){const a=alignment(sequence), mode=$('shiftMode').value;
  const y=mode==='same'?a.x:mode==='double'?sequence.slice(2).concat(['无标签']):a.y;
  const visWidth=s=>[...String(s)].reduce((w,ch)=>w+(/[\u3000-\u9fff\uff00-\uffef]/.test(ch)?2:1),0);
  const pad=(s,w)=>String(s)+' '.repeat(Math.max(0,w-visWidth(s)));
  const cols=a.x.map((x,i)=>Math.max(visWidth(i),visWidth(x),visWidth(y[i])));
  const row=(label,cells)=>pad(label,8)+cells.map((c,i)=>pad(c,cols[i])).join(' | ');
  $('shiftTable').textContent=[row('位置',a.x.map((_,i)=>i)),row('X',a.x),row('Y',y)].join('\n');
  $('shiftStatus').textContent=mode==='once'?'正确：一次切片完成 shift，CE 不再位移。有效目标 5 个，含 EOS。':mode==='same'?'故障：位置 t 看到了 s[t] 又被要求预测它，可能学到复制输入，不能代表 next-token 训练。':'故障：重复 shift 变成跳两步，末端还缺少标签。禁止悄悄补一个普通 token。';
 }
 $('shiftMode').addEventListener('change',draw);$('shiftReset').addEventListener('click',()=>{$('shiftMode').value='once';draw();});draw();
 }
}
return {attend,experiment,alignment,residualExample};
});
