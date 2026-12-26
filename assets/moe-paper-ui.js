(function(){
'use strict';
const $=id=>document.getElementById(id);
const controls=['mpK','mpGate','mpNoise','mpOffset','mpBalanceCase','mpTarget'];
const defaults=['1','normalized','0','0','balanced','0'];
const number=value=>Math.abs(value)<1e-12?'0':Number(value.toFixed(6)).toString();
const vector=values=>'['+values.map(number).join(', ')+']';
function routeDiagram(result){
 const ys=[120,240,360];
 const pieces=['<title>当前 token 的专家选择、门值和输出合并</title><defs><marker id="mp-route-arrow" markerUnits="userSpaceOnUse" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="10" markerHeight="10" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#267e8d"/></marker></defs>',
  '<rect class="mp-box" x="15" y="240" width="110" height="62" rx="9"/><text x="70" y="267" text-anchor="middle">一个 token</text><text x="70" y="289" text-anchor="middle">输入 x</text><path class="mp-edge" d="M125 271H164" marker-end="url(#mp-route-arrow)"/><path class="mp-edge" d="M70 240V58H168" marker-end="url(#mp-route-arrow)"/>',
  '<rect class="mp-box" x="170" y="20" width="195" height="76" rx="9"/><text x="267" y="46" text-anchor="middle">Router：打分与选路</text><text x="267" y="72" text-anchor="middle">给定 logits z → 门值 w</text><path class="mp-edge" style="stroke-dasharray:6 4" d="M237 96V238" marker-end="url(#mp-route-arrow)"/><text x="248" y="184">专家索引</text>',
  '<rect class="mp-box" x="170" y="240" width="134" height="62" rx="9"/><text x="237" y="267" text-anchor="middle">分派输入 x</text><text x="237" y="289" text-anchor="middle">只送选中专家</text><path class="mp-edge" style="stroke-dasharray:6 4" d="M365 58V10H705V235" marker-end="url(#mp-route-arrow)"/><text x="597" y="44">输出门值 w</text>'];
 result.experts.forEach((expert,i)=>{
  const selected=result.selected.includes(i),y=ys[i],weight=result.weights[i];
  if(selected) pieces.push(`<path class="mp-edge" d="M304 271C340 271,345 ${y+34},386 ${y+34}" marker-end="url(#mp-route-arrow)"/>`);
  pieces.push(`<g class="${selected?'mp-expert-selected':'mp-expert-idle'}"><rect x="392" y="${y}" width="125" height="68" rx="9"/><text x="454" y="${y+27}" text-anchor="middle">E${i} · ${selected?'选中':'未选中'}</text><text x="454" y="${y+52}" text-anchor="middle">给定 e${i} = ${expert}</text></g>`);
  if(selected) pieces.push(`<path class="mp-edge" style="stroke-width:${2+6*weight}" d="M517 ${y+34}C590 ${y+34},600 275,649 275" marker-end="url(#mp-route-arrow)"/>`);
  pieces.push(`<text x="530" y="${y+28}">w = ${number(weight)}</text><text x="392" y="${y+91}" class="mp-derivative">门控 ∂L/∂z${i} = ${number(result.gradient[i])}</text>`);
 });
 pieces.push(`<rect class="mp-box" x="655" y="240" width="100" height="78" rx="9"/><text x="705" y="267" text-anchor="middle">Σ wᵢeᵢ</text><text x="705" y="295" text-anchor="middle">${number(result.output)}</text><text x="20" y="496">实线为表示 / 输出，虚线为索引 / 门值；本算例固定 eᵢ，仅计算门控和合并。</text>`);
 $('mpRouteDiagram').innerHTML=pieces.join('');
}
function balanceDiagram(balance){
 const pieces=['<title>四个 token 的硬选路，与专家硬负载和平均概率的对照</title><defs><marker id="mp-load-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#267e8d"/></marker></defs>'];
 balance.probabilities.forEach((probabilities,i)=>{
  const y=20+i*80,targetY=balance.selected[i]===0?85:245;
  pieces.push(`<path class="mp-edge" d="M230 ${y+26}C285 ${y+26},278 ${targetY},328 ${targetY}" marker-end="url(#mp-load-arrow)"/>`);
  pieces.push(`<rect class="mp-box" x="15" y="${y}" width="210" height="56" rx="8"/><text x="30" y="${y+23}">token ${i+1} → E${balance.selected[i]}</text><text x="30" y="${y+44}">p = ${vector(probabilities)}</text>`);
 });
 [0,1].forEach(i=>{
  const y=55+i*160;
  pieces.push(`<rect class="mp-box" x="335" y="${y}" width="110" height="60" rx="9"/><text x="390" y="${y+25}" text-anchor="middle">专家 E${i}</text><text x="390" y="${y+48}" text-anchor="middle">${balance.hardCounts[i]} / 4 个 token</text>`);
  pieces.push(`<text x="475" y="${y-7}">硬分配 f${i} = ${number(balance.f[i])}</text><rect class="mp-bar-track" x="475" y="${y+4}" width="250" height="17" rx="3"/><rect class="mp-hard-bar" data-expert="${i}" x="475" y="${y+4}" width="${250*balance.f[i]}" height="17" rx="3"/>`);
  pieces.push(`<text x="475" y="${y+52}">平均概率 P${i} = ${number(balance.P[i])}</text><rect class="mp-bar-track" x="475" y="${y+63}" width="250" height="17" rx="3"/><rect class="mp-soft-bar" data-expert="${i}" x="475" y="${y+63}" width="${250*balance.P[i]}" height="17" rx="3"/>`);
 });
 pieces.push('<text x="475" y="327">条形共享 0–1 刻度；硬分配与软概率分开看</text>');
 $('mpBalanceDiagram').innerHTML=pieces.join('');
}
function table(body,rows){
 body.replaceChildren();
 rows.forEach(values=>{
  const row=document.createElement('tr');
  values.forEach(value=>{
   const cell=document.createElement('td');
   cell.textContent=String(value);row.appendChild(cell);
  });
  body.appendChild(row);
 });
}
let previousWeights=null;
function render(){
 const k=Number($('mpK').value), gateMode=$('mpGate').value;
 const target=Number($('mpTarget').value);
 const result=MoEPaper.analyze({k,gateMode,target,noiseScale:Number($('mpNoise').value),offset:Number($('mpOffset').value)});
 routeDiagram(result);
 const noise=Number($('mpNoise').value);
 const threshold=Math.log(1.5)+Number($('mpOffset').value);
 $('mpThreshold').innerHTML=`<p>${previousWeights?'上次门值 '+vector(previousWeights)+' → ':''}当前 ${vector(result.weights)}</p>`+
 (k===1 && threshold>=0 && threshold<=1?`<svg viewBox="0 0 400 48" role="img" aria-label="虚线为切换阈值，圆点为当前扰动"><path stroke="#8799af" d="M10 16H390"/><path stroke="#ac5822" stroke-dasharray="4 2" d="M${10+380*threshold} 0v30"/><circle cx="${10+380*noise}" cy="16" r="5" fill="#176f60"/><text x="10" y="45">0</text><text x="120" y="45">切换 s ≈ ${threshold.toFixed(4)}</text><text x="380" y="45">1</text></svg>`:'');
 previousWeights=result.weights;
 table($('mpRouteTable'),result.experts.map((expert,index)=>[
  'E'+index,number(result.logits[index]),number(result.noisyLogits[index]),number(result.probabilities[index]),
  result.selected.includes(index)?'选中':'未选中',number(result.weights[index]),number(expert),number(result.weights[index]*expert)
 ]));
 const mode=gateMode==='normalized'
  ?'（选中集合内 Softmax 归一化，对应 2017 稀疏门控形式）'
  :k===1?(Number($('mpNoise').value)===0?'（保留全专家 Softmax 原概率，对应 Switch 的 top-1 门控形式）':'（保留全专家 Softmax 原概率，并叠加固定扰动 sε 观察选路切换）')
  :'（保留全专家 Softmax 的 top-2 选中概率，仅作教学对照）';
 $('mpRouteSummary').textContent='选中 '+result.selected.map(index=>'E'+index).join('、')+
  '；权重和 = '+number(result.weights.reduce((sum,value)=>sum+value,0))+
  '；y = '+number(result.output)+'；L = '+(target?'(y − 1)²/2':'y²/2')+' = '+number(result.loss)+'。'+mode+
  (result.boundaryTie?' 当前恰好位于 top-k 切换边界（并列按专家编号优先），此处局部梯度不适用于跨边界求导。':'');
 $('mpGradient').textContent='∂L/∂z = '+vector(result.gradient)+'\n'+
  (gateMode==='normalized'?'∂y/∂zⱼ = wⱼ(Eⱼ − y)；未选中项梯度为 0。':'∂y/∂zⱼ = pⱼ(𝟙[j∈S]Eⱼ − y)；所有专家均参与 Softmax 分母。')+
  '\n∂L/∂zⱼ = (y − a) · ∂y/∂zⱼ（在当前选路不变且专家输出固定时的局部解析梯度）。';
 const balance=MoEPaper.balanceCase($('mpBalanceCase').value);
 balanceDiagram(balance);
 table($('mpBalanceTable'),balance.probabilities.map((row,index)=>[
  'token '+(index+1),number(row[0]),number(row[1]),'E'+balance.selected[index]
 ]));
 const interpretation={
  balanced:'硬分配完全均衡，f 与 P 均为 [0.5, 0.5]。',
  tied:'概率完全并列时按编号全部选 E0：辅助标量仍等于 1，但硬分配已完全倾斜。',
  collapsed:'所有 token 都强烈偏向 E0：软概率与硬分配同时向 E0 集中。',
  'below-uniform':'辅助标量 0.885 < 1，说明均匀分布的基准值 1 并非该表达式在有限批次下的数学下界。'
 }[$('mpBalanceCase').value];
 $('mpBalanceSummary').textContent='N = 2，T = 4；硬计数 = '+vector(balance.hardCounts)+
  '；f = '+vector(balance.f)+'；P = '+vector(balance.P)+
  '；L_aux/α = N Σᵢ fᵢPᵢ = '+number(balance.scaledLoss)+
  '；硬计数 CV² = '+(balance.cvSquared===null?'未定义':number(balance.cvSquared))+'。'+interpretation+
  ' 此处全概率列和 Σₜ pᵢ(xₜ) = '+vector(balance.importance)+'，与 2017 论文按稀疏门值计算的 importance 并非同一量。';
}
controls.forEach(id=>$(id).addEventListener('change',render));
$('mpReset').addEventListener('click',()=>{
 previousWeights=null;
 controls.forEach((id,index)=>{$(id).value=defaults[index];});render();
});
render();
})();
