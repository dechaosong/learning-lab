(function(root){
'use strict';
const C=root.GroupedAttentionCore;
if(typeof document==='undefined')return;
const $=id=>document.getElementById(id);if(!$('gqaLab'))return;
const s=C.createState(),esc=root.Lesson.escape,fmt=x=>Number(x.toFixed(6)).toString();
function table(headers,rows,caption){return '<div class="table-scroll" tabindex="0" role="region" aria-label="'+esc(caption)+'"><table class="matrix-table"><caption>'+esc(caption)+'</caption><thead><tr>'+headers.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';}
function pairs(rows){return rows.map(r=>'['+r.map(fmt).join(', ')+']').join(' · ');}
function read(){return {input:C.parseInput($('gqaInput').value),kvHeads:Number($('gqaMode').value),fault:$('gqaFault').value};}
function visibility(){for(let i=1;i<=4;i++)$('gqaStage'+i).hidden=!s.result||s.phase<i;$('gqaNext').disabled=s.phase===4;}
function invalid(){C.invalidate(s);$('gqaStatus').textContent='配置已修改，旧结果已失效。请点击“下一步”或“完整运行”重新计算。';$('gqaError').textContent='';$('gqaCompare').textContent='';visibility();}
function probeOptions(n){const previous=Number($('gqaToken').value)||0;$('gqaToken').innerHTML=Array.from({length:n},(_,i)=>'<option value="'+i+'">位置 '+i+'</option>').join('');$('gqaToken').value=String(Math.min(previous,n-1));}
function render(){
 visibility();if(!s.result)return;
 const r=s.result,h=Math.min(7,Math.max(0,Number($('gqaHead').value)||0)),t=Math.min(r.input.length-1,Math.max(0,Number($('gqaToken').value)||0)),g=r.map[h],a=r.heads[h],p=C.projectionLedger(r.kvHeads);
 $('gqaStatus').textContent='第 '+s.phase+'/4 阶段 · 位置 '+t+' / Q头 '+h+' → KV头 '+g+' · '+(r.fault==='none'?'正确连续分组':r.fault==='repeat'?'故障路径：交错 repeat':'故障路径：reshape 漏转置');
 $('gqaMapping').innerHTML=r.map.map((g,i)=>'<span class="gqa-route'+(h===i?' selected':'')+'">Q'+i+' → KV'+g+'</span>').join('');
 const original=Math.floor((h*r.kvHeads)/8);
 const sourceTimeKV=Math.floor((g*r.input.length+t)/r.kvHeads);
 const sourceTimeQ=Math.floor((h*r.input.length+t)/8);
 $('gqaWiring').textContent=`连续分组下，每 ${8/r.kvHeads} 个 Q 头共享 1 组 K/V。标准 Q${h} → KV${original} ｜ 当前 Q${h} → KV${g}`+
   (r.fault==='reshape'?`。由于未转置，位置 ${t} 上 Q${h} 实际错读了原 Q 时间下标 ${sourceTimeQ}、原 KV${g} 时间下标 ${sourceTimeKV}。`:'');
 $('gqaShapes').textContent='张量形状：Q [1, 8, '+r.input.length+', 2]；K/V [1, '+r.kvHeads+', '+r.input.length+', 2]；完整分数矩阵 [1, 8, '+r.input.length+', '+r.input.length+']，因果下三角共 '+r.scoreElements+' 个有效分数；输出 ['+r.input.length+', 4]。';
 $('gqaProjected').innerHTML=table(['位置','输入 X','Q（当前头）','K（对应 KV）','V（对应 KV）'],r.input.map((x,i)=>[i,pairs([x]),pairs([r.q[h][i]]),pairs([r.k[g][i]]),pairs([r.v[g][i]])]),'当前头的投影数值（若开启轴故障，这里显示错误重排后的结果）');
 $('gqaExpanded').innerHTML=table(['Query 头','对应 KV','实际复制的K行','实际复制的 V 行'],r.map.map((g,i)=>[i,g,pairs([r.expandedK[i][t]]),pairs([r.expandedV[i][t]])]),'当前位置按 8 个 Q 头展开后的复制对照');
 $('gqaWeights').innerHTML=table(['可见位置 j','Q·K / √2','Softmax 权重','Vj','权重 × Vj'],a.scores[t].map((x,j)=>[j,fmt(x),fmt(a.probabilities[t][j]),pairs([r.v[g][j]]),pairs([r.v[g][j].map(v=>v*a.probabilities[t][j])])]),'因果注意力明细：仅可见 j ≤ '+t);
 $('gqaMask').textContent='后面 '+(r.input.length-t-1)+' 个未来位置被遮蔽，不参与 Softmax 归一化。可见位置权重之和 = '+fmt(a.probabilities[t].reduce((u,v)=>u+v,0))+'；当前头输出 z = '+pairs([a.output[t]])+'。';
 $('gqaOutput').innerHTML=table(['位置','拼接后的 8×2 向量','乘以 WO 后的 4 维输出'],r.output.map((row,i)=>[i,pairs([r.concat[i]]),pairs([row])]),'拼接 8 个头并投影回 4 维输出');
 $('gqaWork').textContent='当前单层前向计算量：'+r.scoreElements+' 个可见QK分数；QK 点积乘法 '+r.work.qkMultiplies+' 次；AV 加权乘法 '+r.work.avMultiplies+' 次；Q/K/V/O 投影乘法 '+r.work.projectionMultiplies+' 次（纯逻辑乘法计数，不含硬件并行开销）。';
 $('gqaProjection').textContent='无偏置投影参数：WQ '+p.shapes.q.join('×')+' = '+p.q+'；WK、WV 各 '+p.shapes.k.join('×')+' = '+p.k+'；WO '+p.shapes.o.join('×')+' = '+p.o+'；合计 '+p.total+' 个参数。当前 KV 权重取自参数池编号 '+r.weights.sourceHeads.join(', ')+'。';
 const bytes=2*r.projectedElements,expanded=2*r.expandedElements;
 $('gqaStorage').textContent='按 FP16（每元素 2 B）折算（B = 1，L = 1，T = '+r.input.length+'，d = 2）：共享 K/V 共 '+r.projectedElements+' 个元素 = '+bytes+' B；若像本页演示那样显式复制成 8 份（expandedK/V），会额外占 '+r.expandedElements+' 个元素 = '+expanded+' B，两者同时保留则合计 '+(bytes+expanded)+' B。';
 const comparisons=[8,2,1].map(k=>{const o=C.forward(r.input,k,'none'),l=C.projectionLedger(k);return [k===8?'MHA':k===2?'GQA-2':'MQA',o.map.join(', '),l.total,2*o.projectedElements+' B',pairs([o.output[t]])];});
 $('gqaModes').innerHTML=table(['结构','正确分组映射','投影参数','FP16 共享 KV 字节','同位置输出'],comparisons,'同一输入下三种 KV 结构的参数、缓存与输出对照');
 const reference=C.forward(r.input,r.kvHeads,'none');$('gqaCompare').textContent='与当前结构正确实现的最大输出绝对误差 = '+fmt(C.maxError(r.output,reference.output))+'（误差用于定位实现偏差，而非语言质量评分）。';
}
function execute(full){try{const cfg=read(),was=s.result;C.advance(s,cfg,full);if(!was)probeOptions(cfg.input.length);$('gqaError').textContent='';render();}catch(e){C.invalidate(s);$('gqaError').textContent=e.message;$('gqaStatus').textContent='未能运行：请修正输入格式后重试。';visibility();}}
function reset(){ $('gqaInput').value=JSON.stringify(C.INPUT);$('gqaMode').value='2';$('gqaFault').value='none';$('gqaHead').value='0';C.invalidate(s);probeOptions(4);$('gqaToken').value='1';$('gqaStatus').textContent='已恢复默认输入，四阶段尚未展开。点击“下一步”逐步查看计算过程。';$('gqaError').textContent='';$('gqaCompare').textContent='';visibility();}
function formatMiB(bytes){const mib=Number(bytes)/1048576;if(mib===0)return '0 MiB';if(Number.isInteger(mib))return mib+' MiB';return (mib>=0.01?Number(mib.toFixed(4)):Number(mib.toPrecision(4)))+' MiB';}
function capacity(){try{const values={};for(const name of ['Batch','Layers','Length','Dim','Bytes']){const raw=$('gqa'+name).value.trim();if(!raw)throw new Error('容量计算器的输入不能为空');if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw))throw new Error('请输入有效的十进制数字');const value=Number(raw);if(!Number.isFinite(value))throw new Error('请输入有限数值');if(value===0&&/[1-9]/.test(raw.split(/[eE]/)[0]))throw new Error('非零输入下溢为 0，请输入有效整数');values[name]=value;}if(values.Batch>64||values.Layers>128||values.Length>131072||values.Dim>1024)throw new Error('输入超出计算器范围：B ≤ 64、L ≤ 128、T ≤ 131072、d ≤ 1024');if(![2,4].includes(values.Bytes))throw new Error('每元素字节数仅支持 2 或 4');const c={batch:values.Batch,layers:values.Layers,length:values.Length,headDim:values.Dim,bytes:values.Bytes};const rows=[[8,'MHA (Hkv=Hq=8)'],[2,'GQA-2 (Hkv=2)'],[1,'MQA (Hkv=1)']].map(([k,label])=>{const b=C.ledger({...c,kvHeads:k});return [label,b.payload.toString(),formatMiB(b.payload),b.perToken.toString()];});$('gqaLedger').innerHTML=table(['结构（固定 Hq = 8）','KV 缓存字节数','换算为 MiB（2²⁰ B）','单 token 字节数'],rows,'KV Cache 理论占用计算（独立于上方 d = 2 示例）');$('gqaLedgerError').textContent='';}catch(e){$('gqaLedger').innerHTML='';$('gqaLedgerError').textContent=e.message;}}
$('gqaNext').addEventListener('click',()=>execute(false));$('gqaRun').addEventListener('click',()=>execute(true));$('gqaReset').addEventListener('click',reset);
for(const id of ['gqaInput','gqaMode','gqaFault'])for(const event of ['input','change'])$(id).addEventListener(event,invalid);
for(const id of ['gqaHead','gqaToken'])$(id).addEventListener('change',render);
for(const name of ['Batch','Layers','Length','Dim','Bytes'])$('gqa'+name).addEventListener(name==='Bytes'?'change':'input',capacity);
$('gqaLedgerReset').addEventListener('click',()=>{for(const [id,value]of Object.entries({gqaBatch:'1',gqaLayers:'32',gqaLength:'4096',gqaDim:'128',gqaBytes:'2'}))$(id).value=value;capacity();});
reset();capacity();
})(typeof globalThis==='undefined'?this:globalThis);
