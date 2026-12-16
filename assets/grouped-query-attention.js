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
function invalid(){C.invalidate(s);$('gqaStatus').textContent='配置已编辑：旧数值已失效。点击下一步或完整运行重新计算。';$('gqaError').textContent='';$('gqaCompare').textContent='';visibility();}
function probeOptions(n){const previous=Number($('gqaToken').value)||0;$('gqaToken').innerHTML=Array.from({length:n},(_,i)=>'<option value="'+i+'">位置 '+i+'</option>').join('');$('gqaToken').value=String(Math.min(previous,n-1));}
function render(){
 visibility();if(!s.result)return;
 const r=s.result,h=Math.min(7,Math.max(0,Number($('gqaHead').value)||0)),t=Math.min(r.input.length-1,Math.max(0,Number($('gqaToken').value)||0)),g=r.map[h],a=r.heads[h],p=C.projectionLedger(r.kvHeads);
 $('gqaStatus').textContent='版本 '+r.version+' · 第 '+s.phase+'/4 阶段 · 位置 '+t+' / Q头 '+h+' → KV头 '+g+' · '+(r.fault==='none'?'正确连续分组':r.fault==='repeat'?'真实故障：交错 repeat':'真实故障：reshape 漏转置');
 $('gqaMapping').innerHTML=r.map.map((g,i)=>'<span class="gqa-route'+(h===i?' selected':'')+'">Q'+i+' → KV'+g+'</span>').join('');
 const original=Math.floor(r.kvHeads/8);
 const sourceTime=Math.floor((r.map[1]*r.input.length+t)/r.kvHeads);
 $('gqaWiring').textContent=`连续分组每 ${8/r.kvHeads} 个 Q 共享一组 K/V。标准 Q1 → KV${original} ｜ 当前 Q1 → KV${r.map[1]}`+
   (r.fault==='reshape'?`。位置 ${t} 实际读取原 KV 时间下标 ${sourceTime}。`:'');
 $('gqaShapes').textContent='Q [1,8,'+r.input.length+',2]；K/V [1,'+r.kvHeads+','+r.input.length+',2]；完整分数形状 [1,8,'+r.input.length+','+r.input.length+']，本核仅存下三角 '+r.scoreElements+' 个分数。输出 ['+r.input.length+',4]。';
 $('gqaProjected').innerHTML=table(['位置','X','Q（当前头）','K（映射KV）','V（映射KV）'],r.input.map((x,i)=>[i,pairs([x]),pairs([r.q[h][i]]),pairs([r.k[g][i]]),pairs([r.v[g][i]])]),'当前头的真实投影；轴故障时这里显示错误重排结果');
 $('gqaExpanded').innerHTML=table(['Query头','映射KV','实际复制的K行','实际复制的V行'],r.map.map((g,i)=>[i,g,pairs([r.expandedK[i][t]]),pairs([r.expandedV[i][t]])]),'当前Token按8个Q头展开的真实复制展示');
 $('gqaWeights').innerHTML=table(['可见位置 j','Q·K / √2','稳定 Softmax','Vj','权重 × Vj'],a.scores[t].map((x,j)=>[j,fmt(x),fmt(a.probabilities[t][j]),pairs([r.v[g][j]]),pairs([r.v[g][j].map(v=>v*a.probabilities[t][j])])]),'因果探针：只读取 j ≤ '+t);
 $('gqaMask').textContent='未来 '+(r.input.length-t-1)+' 个位置被屏蔽，不进入 softmax 分母。可见权重和 = '+fmt(a.probabilities[t].reduce((u,v)=>u+v,0))+'。当前头输出 z = '+pairs([a.output[t]])+'。';
 $('gqaOutput').innerHTML=table(['位置','拼接 8×2 坐标','乘 WO 后 4 维输出'],r.output.map((row,i)=>[i,pairs([r.concat[i]]),pairs([row])]),'拼接与输出投影：每个 Query 头仍有独立输出');
 $('gqaWork').textContent='当前单层前向：'+r.scoreElements+' 个可见QK分数；QK乘法 '+r.work.qkMultiplies+'；AV乘法 '+r.work.avMultiplies+'；Q/K/V/O投影乘法 '+r.work.projectionMultiplies+'。这是逻辑乘法计数，不是FLOPs完整口径或实测耗时。';
 $('gqaProjection').textContent='无 bias：WQ '+p.shapes.q.join('×')+'='+p.q+'；WK/WV 各 '+p.shapes.k.join('×')+'='+p.k+'；WO '+p.shapes.o.join('×')+'='+p.o+'。总参数 '+p.total+'。KV投影来源头 '+r.weights.sourceHeads.join(', ')+'。';
 const bytes=2*r.projectedElements,expanded=2*r.expandedElements;
 $('gqaStorage').textContent='仅按 FP16 载荷计（B=L=1，T='+r.input.length+'，d=2）：共享K/V '+r.projectedElements+' 个元素 = '+bytes+' B；页面为观察实际复制的 expandedK/V '+r.expandedElements+' 个元素 = '+expanded+' B；两者若同时持有则合计 '+(bytes+expanded)+' B。JS实际使用Number及数组对象，这些不是浏览器实测内存。';
 const comparisons=[8,2,1].map(k=>{const o=C.forward(r.input,k,'none'),l=C.projectionLedger(k);return [k===8?'MHA':k===2?'GQA-2':'MQA',o.map.join(','),l.total,2*o.projectedElements+' B',pairs([o.output[t]])];});
 $('gqaModes').innerHTML=table(['结构','正确映射','投影参数','FP16共享KV载荷','同位置输出'],comparisons,'固定输入、Q和WO，按公开选头规则构造三套模型');
 const reference=C.forward(r.input,r.kvHeads,'none');$('gqaCompare').textContent='与当前结构正确实现的输出最大绝对差 = '+fmt(C.maxError(r.output,reference.output))+'。差异只定位实现或结构变化，不是语言质量评分。';
}
function execute(full){try{const cfg=read(),was=s.result;C.advance(s,cfg,full);if(!was)probeOptions(cfg.input.length);$('gqaError').textContent='';render();}catch(e){C.invalidate(s);$('gqaError').textContent=e.message;$('gqaStatus').textContent='未运行：修复输入后重试。';visibility();}}
function reset(){ $('gqaInput').value=JSON.stringify(C.INPUT);$('gqaMode').value='2';$('gqaFault').value='none';$('gqaHead').value='0';C.invalidate(s);probeOptions(4);$('gqaToken').value='1';$('gqaStatus').textContent='默认输入已恢复；四阶段尚未展开。无后台运行任务。';$('gqaError').textContent='';$('gqaCompare').textContent='';visibility();}
function formatMiB(bytes){const mib=Number(bytes)/1048576;if(mib===0)return '0 MiB';if(Number.isInteger(mib))return mib+' MiB';return (mib>=0.01?Number(mib.toFixed(4)):Number(mib.toPrecision(4)))+' MiB';}
function capacity(){try{const values={};for(const name of ['Batch','Layers','Length','Dim','Bytes']){const raw=$('gqa'+name).value.trim();if(!raw)throw new Error('工程账本字段不能为空');if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw))throw new Error('工程账本字段须为有限十进制数');const value=Number(raw);if(!Number.isFinite(value))throw new Error('工程账本字段须为有限数');if(value===0&&/[1-9]/.test(raw.split(/[eE]/)[0]))throw new Error('工程账本非零输入下溢为0，请输入整数');values[name]=value;}if(values.Batch>64||values.Layers>128||values.Length>131072||values.Dim>1024)throw new Error('教学账本上限：B≤64、L≤128、T≤131072、d≤1024');if(![2,4].includes(values.Bytes))throw new Error('每元素字节仅支持2或4');const c={batch:values.Batch,layers:values.Layers,length:values.Length,headDim:values.Dim,bytes:values.Bytes};const rows=[[8,'MHA (Hkv=Hq=8)'],[2,'GQA-2 (Hkv=2)'],[1,'MQA (Hkv=1)']].map(([k,label])=>{const b=C.ledger({...c,kvHeads:k});return [label,b.payload.toString(),formatMiB(b.payload),b.perToken.toString()];});$('gqaLedger').innerHTML=table(['结构（固定 Hq=8）','KV载荷（字节）','MiB（2²⁰ B）','每Token字节'],rows,'工程账本；独立于上方二维教学模型');$('gqaLedgerError').textContent='';}catch(e){$('gqaLedger').innerHTML='';$('gqaLedgerError').textContent=e.message;}}
$('gqaNext').addEventListener('click',()=>execute(false));$('gqaRun').addEventListener('click',()=>execute(true));$('gqaReset').addEventListener('click',reset);
for(const id of ['gqaInput','gqaMode','gqaFault'])for(const event of ['input','change'])$(id).addEventListener(event,invalid);
for(const id of ['gqaHead','gqaToken'])$(id).addEventListener('change',render);
for(const name of ['Batch','Layers','Length','Dim','Bytes'])$('gqa'+name).addEventListener(name==='Bytes'?'change':'input',capacity);
$('gqaLedgerReset').addEventListener('click',()=>{for(const [id,value]of Object.entries({gqaBatch:'1',gqaLayers:'32',gqaLength:'4096',gqaDim:'128',gqaBytes:'2'}))$(id).value=value;capacity();});
reset();capacity();
})(typeof globalThis==='undefined'?this:globalThis);
