(function(g){'use strict';
const SLICE_OPTIONS={
item:{all:'全部目标',no_train_positive:'无训练正反馈物品',warm:'有训练正反馈物品',long_tail_warm:'有行为长尾',controlled_text_missing:'人工表示缺失物品'},
user:{has_train_history:'有训练历史用户',no_train_history:'无训练历史用户'}
};
function slice(data,name,dimension='item'){
if(!Object.hasOwn(SLICE_OPTIONS,dimension)||!Object.hasOwn(SLICE_OPTIONS[dimension],name))throw Error('Unknown evaluation slice or dimension');
const source=dimension==='item'?data.test:data.test_user_slices;
if(!source||!source.popularity||!Object.hasOwn(source.popularity,name))throw Error('Missing saved evaluation slice');
return Object.entries(source).map(([method,rows])=>{if(!Object.hasOwn(rows,name))throw Error('Missing saved method slice');return {method,...rows[name]};});
}
function comparison(data,name,dimension='item'){
const records=slice(data,name,dimension),baseline=records.find(x=>x.method==='popularity');
const delta=(value,reference)=>value===null||reference===null?null:value-reference;
return records.map(x=>({...x,delta_macro_recall:delta(x.macro_recall,baseline.macro_recall),delta_macro_ndcg:delta(x.macro_ndcg,baseline.macro_ndcg)}));
}
function order(data,index){if(!Number.isInteger(index)||!data.scored[index])throw Error('Unknown order');return data.scored[index];}
if(typeof module!=='undefined')module.exports={slice,comparison,order};if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),all=g.TextRecommendationEvidence;if(!$('trSummary'))return;
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),fmt=x=>x===null?'无分母':x.toFixed(6);
const names={popularity:'热门',item_cf:'ItemCF',text:'真实文本表示',fusion:'验证选择融合',text_masked:'人工表示缺失',mf_seed11:'MF seed11',mf_seed22:'MF seed22',mf_seed33:'MF seed33'};
const signed=x=>x===null?'无分母':(x>0?'+':'')+x.toFixed(6);
function syncSlices(){if(!$('trDimension'))return;const dimension=$('trDimension').value;$('trSlice').replaceChildren(...Object.entries(SLICE_OPTIONS[dimension]).map(([value,label])=>{const option=document.createElement('option');option.value=value;option.textContent=label;return option;}));}
function render(){let records;
if($('trSlice')){const d=all.encoding,dimension=$('trDimension')?$('trDimension').value:'item',selected=$('trSlice').value;records=comparison(d,selected,dimension);const r=records.find(x=>x.method==='popularity'),text=records.find(x=>x.method==='text');
$('trSummary').textContent=`Top-${r.k}；本切片共${r.queries_total}个用户：${r.queries_with_positives}个有测试正例、${r.queries_without_positives}个无测试正例（无本次评分分母）；完整正例分母${r.positive_denominator}。`+(dimension==='item'?'全部候选仍来自同一386物品目录；物品切片只改变评价正例，不删除其他推荐项后重排。':'按训练历史选择用户，每个选中用户仍评价全部目录内测试正例；候选目录与排名不变。');
$('trRows').innerHTML=records.map(x=>`<tr><td>${names[x.method]}${x.method==='popularity'?'（基线）':''}</td><td>${x.queries_with_positives}</td><td>${fmt(x.micro_recall)}</td><td>${fmt(x.macro_recall)}</td><td>${signed(x.delta_macro_recall)}</td><td>${fmt(x.macro_ndcg)}</td><td>${signed(x.delta_macro_ndcg)}</td><td>${x.hits}/${x.positive_denominator}</td></tr>`).join('');
if($('trInterpretation'))$('trInterpretation').textContent=dimension==='item'?'宏平均只对有本切片正例的用户求平均；物品切片可能重叠，不能相加还原总体。Δ均为当前方法减同切片热门基线，负值保留，不据测试重新选择融合权重。':selected==='no_train_history'?`这${r.queries_total}个用户没有训练正反馈，其中${r.queries_with_positives}个有测试正例。按原实验协议，所有方法在空历史时统一回退到热门，所以相对热门的差值均为0；这不能证明各方法的个性化能力相同。`:`${r.queries_total}个用户有训练历史，但只有${r.queries_with_positives}个有测试正例并进入宏平均。真实文本Recall=${fmt(text.macro_recall)}，热门=${fmt(r.macro_recall)}，差值${signed(text.delta_macro_recall)}；有画像时文本仍弱于热门。总体还混入${d.test_user_slices.popularity.no_train_history.queries_with_positives}个有测试正例的热门回退用户，不能把总体成绩归因于文本个性化能力；这里只支持本子集的观察。`;
}
else{const d=all.rerank,index=Number($('trOrder').value),mode=$('trMode').value,r=order(d,index);records=mode==='score'?r:d.free.filter(x=>x.request_id===r.request_id);$('trSummary').textContent=mode==='score'?`输入首项 ${r.input_order[0]} → 输出首项 ${r.ranking[0]}。顺序${r.input_order.join('→')}；真实logit排序${r.ranking.join('→')}。允许ID的原始概率质量${r.allowed_mass.toFixed(6)}；NDCG@2=${r.audit.ranking_score.toFixed(6)}。合法ID由宿主程序保证，没有生成解释。`:`顺序${r.input_order.join('→')}；3个固定采样seed，严格JSON有效${records.filter(x=>x.audit.valid).length}/3。保留完整原文，未裁剪、修复或重试。`;
$('trRows').innerHTML=mode==='score'?r.allowed_ids.map((id,i)=>`<tr><td>${id}</td><td>${r.logps[i].toFixed(6)}</td><td>${r.conditional_probs[i].toFixed(6)}</td></tr>`).join(''):records.map(x=>`<tr><td>${x.seed}</td><td>${x.stop==='eos'?'EOS':'达到上限'}</td><td>${x.output_ids.length}</td><td>${x.raw_output.trimStart().startsWith('{')?'核对解析结果':'开头为 '+esc(x.raw_output.trimStart()[0])+'，应为 {'}</td><td>${esc(x.raw_output)}</td><td>${esc(x.audit.errors.join(', '))}</td></tr>`).join('');
$('trHeaders').innerHTML=(mode==='score'?['候选ID','原始log概率','六候选内归一概率']:['seed','停止原因','实际 Token 数','首处违规','完整原始响应','校验结果']).map(x=>'<th>'+x+'</th>').join('');}
$('trRaw').textContent=JSON.stringify(records,null,2);}
for(const id of ['trSlice','trOrder','trMode'])if($(id))$(id).addEventListener('change',render);if($('trDimension'))$('trDimension').addEventListener('change',()=>{syncSlices();render();});$('trReset').addEventListener('click',()=>{if($('trDimension')){$('trDimension').selectedIndex=0;syncSlices();}for(const id of ['trSlice','trOrder','trMode'])if($(id))$(id).selectedIndex=0;render();});syncSlices();render();
})(typeof globalThis!=='undefined'?globalThis:this);
