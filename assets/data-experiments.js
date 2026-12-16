(function(root){
  'use strict';
  if(typeof document==='undefined')return;
  const C=root.DataExperimentsCore,$=id=>document.getElementById(id);
  if(!C||!$('deDataset'))return;
  const state={assignments:{...C.DEFAULT_ASSIGNMENTS},stage:0,result:null,everTest:false,exploratory:false,testPick:false};
  const names={train:'训练',validation:'验证',test:'测试'};
  const fmt=x=>Number(x.toFixed(6)).toString();
  const element=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);return e;};
  function table(holder,headers,rows){const t=element('table');t.className='matrix-table';const h=element('thead'),tr=element('tr');headers.forEach(v=>{const th=element('th',v);th.setAttribute('scope','col');tr.append(th);});h.append(tr);const b=element('tbody');rows.forEach(row=>{const tr=element('tr');row.forEach(v=>tr.append(element('td',v)));b.append(tr);});t.append(h,b);$(holder).replaceChildren(t);}
  function audit(){const out=$('deAudit');out.replaceChildren();if(state.result){const d=state.result.diagnostics;d.violations.forEach(t=>{const p=element('p','协议违规：'+t);p.className='de-error';out.append(p);});d.warnings.filter(t=>!d.violations.some(v=>v.includes(t))).forEach(t=>out.append(element('p',t)));}if(state.exploratory)out.append(element('p','已看过测试结果后改变配置或按测试分选择：后续结果属于探索。恢复默认也不会创造新的独立测试证据。'));out.append(element('p','所有样本与标签均为公开教学数据。面板隐藏只是展示顺序，不提供真实盲测或数据隔离。'));}
  function invalidate(message){if(state.everTest)state.exploratory=true;state.stage=0;state.result=null;state.testPick=false;for(let i=1;i<=4;i++)$('dePanel'+i).hidden=true;$('deError').textContent='';$('deStage').textContent=message||'0/4 · 先固定切分与fit范围。';$('deNext').disabled=false;$('deReveal').disabled=true;$('deTestPick').disabled=true;audit();}
  function updateBuckets(){for(const split of Object.keys(names))$('de'+split[0].toUpperCase()+split.slice(1)+'Ids').textContent=C.ROWS.filter(r=>state.assignments[r.id]===split).map(r=>r.id).join('、')||'空集合';}
  function assign(id,split){if(!Object.hasOwn(state.assignments,id)||!Object.hasOwn(names,split))return;state.assignments[id]=split;const select=$('deSplit-'+id);if(select)select.value=split;updateBuckets();invalidate('样本分配已改变；旧结果隐藏，请重新拟合。');}
  // Explicit pointer handle also works where HTML drag-and-drop is unavailable.
  function pointerHandle(row,id){const grip=element('button','⠿');grip.type='button';grip.className='de-grip';grip.setAttribute('aria-label','拖动'+id+'；键盘请使用本行集合选择');grip.title='拖动到上方集合区；键盘可用本行下拉框';let drag=null;
    const finish=event=>{if(!drag)return;const moved=drag.moved;drag=null;document.querySelectorAll('[data-de-split]').forEach(zone=>{zone.classList.remove('de-over');if(moved&&event.type==='pointerup'){const b=zone.getBoundingClientRect();if(event.clientX>=b.left&&event.clientX<=b.right&&event.clientY>=b.top&&event.clientY<=b.bottom)assign(id,zone.dataset.deSplit);}});row.classList.remove('de-dragging');};
    grip.addEventListener('pointerdown',event=>{if(event.button!==0)return;event.preventDefault();drag={x:event.clientX,y:event.clientY,moved:false};grip.setPointerCapture(event.pointerId);});
    grip.addEventListener('pointermove',event=>{if(!drag)return;if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>6)drag.moved=true;if(!drag.moved)return;row.classList.add('de-dragging');document.querySelectorAll('[data-de-split]').forEach(zone=>{const b=zone.getBoundingClientRect();zone.classList.toggle('de-over',event.clientX>=b.left&&event.clientX<=b.right&&event.clientY>=b.top&&event.clientY<=b.bottom);});});
    grip.addEventListener('pointerup',finish);grip.addEventListener('pointercancel',finish);return grip;
  }
  function dataset(){const t=element('table');t.className='matrix-table';const head=element('thead'),h=element('tr');['样本 / 实体','时点','x需求指数','y销量（公开）','分配到'].forEach(v=>h.append(element('th',v)));head.append(h);const body=element('tbody');C.ROWS.forEach(r=>{const tr=element('tr');tr.draggable=true;tr.dataset.row=r.id;tr.title='拖动'+r.id+'到上方集合区；也可用行内下拉框';tr.addEventListener('dragstart',e=>{e.dataTransfer.setData('text/plain',r.id);e.dataTransfer.effectAllowed='move';});const first=element('td');first.append(pointerHandle(tr,r.id),element('span',r.id+' / '+r.entity));tr.append(first);[r.time,r.x===null?'缺失':r.x,r.y].forEach(v=>tr.append(element('td',v)));const cell=element('td'),select=element('select');select.id='deSplit-'+r.id;select.setAttribute('aria-label',r.id+'分配集合');Object.entries(names).forEach(([value,name])=>{const o=element('option',name);o.value=value;select.append(o);});select.value=state.assignments[r.id];select.addEventListener('change',()=>assign(r.id,select.value));cell.append(select);tr.append(cell);body.append(tr);});t.append(head,body);$('deDataset').replaceChildren(t);updateBuckets();}
  document.querySelectorAll('[data-de-split]').forEach(zone=>{zone.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='move';zone.classList.add('de-over');});zone.addEventListener('dragleave',()=>zone.classList.remove('de-over'));zone.addEventListener('drop',e=>{e.preventDefault();zone.classList.remove('de-over');assign(e.dataTransfer.getData('text/plain'),zone.dataset.deSplit);});});
  function bars(r){const out=$('deValidationBars');out.replaceChildren();const values=[{name:'训练均值基线',value:r.baseline.validation.mse},...r.candidates.map(c=>({name:'λ='+c.lambda,value:c.validation.mse}))],max=Math.max(...values.map(x=>x.value),1e-12);out.append(element('p','验证MSE（本²）：同一组刻度，越小仅表示本批验证误差越小。'));values.forEach(x=>{const row=element('div');row.className='de-bar';const track=element('div');track.className='de-track';const bar=element('i');bar.style.width=100*x.value/max+'%';track.append(bar);row.append(element('span',x.name),track,element('b',fmt(x.value)));out.append(row);});}
  function render(){const r=state.result;if(!r)return;for(let i=1;i<=4;i++)$('dePanel'+i).hidden=i>state.stage;$('deStage').textContent=state.stage+'/4 · '+['','拟合预处理','训练与验证候选','按验证固定λ','检查教学留出'][state.stage];$('deNext').disabled=state.stage>=4;$('deReveal').disabled=state.stage<3||state.stage>=4;$('deTestPick').disabled=state.stage<4;
    const p=r.preprocessor;$('dePreprocess').textContent='fit行：'+p.fitIds.join('、')+'；已观测x数='+p.observedCount+'，μ='+fmt(p.mean)+'，填补后总体方差='+fmt(p.variance)+'，σ='+fmt(p.scale)+(p.zeroVariance?'（零方差，缩放占位1）':'')+'。验证/测试仍使用这一组数值。';table('deTransformed',['样本','当前集合','原x','填补x̃','标准化z'],r.rows.map(row=>[row.id,names[row.split],row.x===null?'缺失':row.x,fmt(row.imputedX),fmt(row.z)]));
    $('deBaseline').textContent='训练均值='+fmt(r.baseline.mean)+'；训练MSE='+fmt(r.baseline.train.mse)+'，验证MSE='+fmt(r.baseline.validation.mse)+'。候选权重只用训练标签拟合，测试列尚不参与选择。';table('deModels',['λ','w','b','Σ(z−z̄)²','训练MSE','验证MSE'],r.candidates.map(c=>[c.lambda,fmt(c.w),fmt(c.b),fmt(c.sumSquaredZ),fmt(c.train.mse),fmt(c.validation.mse)]));bars(r);$('deSelection').textContent='仅比较验证MSE，固定λ='+r.selectedLambda+'；验证MSE='+fmt(r.selected.validation.mse)+'。并列按12位MSE键后λ升序。接下来只检查这个固定模型，不按测试结果换方案。';
    if(state.stage>=4){const m=r.selected;$('deTestSummary').textContent='固定λ='+m.lambda+'的教学测试MSE='+fmt(m.test.mse)+'；训练均值基线测试MSE='+fmt(r.baseline.test.mse)+'。相同'+m.test.predictions.length+'条测试样本；结果没有自动证明未来泛化。';table('deTestRows',['样本','标签y','固定模型预测','平方误差'],m.test.predictions.map(x=>[x.id,x.y,fmt(x.prediction),fmt(x.squaredError)]));}
    $('deTestMisuse').hidden=!state.testPick;if(state.testPick){const ordered=r.candidates.slice().sort((a,b)=>Math.round(a.test.mse*1e12)-Math.round(b.test.mse*1e12)||a.lambda-b.lambda);$('deTestMisuse').replaceChildren(element('p','错误示例：看过全部候选测试分以后改选λ='+ordered[0].lambda+'，其测试MSE='+fmt(ordered[0].test.mse)+'。这份测试已经参与选择；更小的数值不能继续称为独立最终评估。'));const div=element('div');div.className='table-scroll';div.id='deTestAll';$('deTestMisuse').append(div);table('deTestAll',['λ','测试MSE（已参与选择）'],r.candidates.map(c=>[c.lambda,fmt(c.test.mse)]));}audit();
  }
  function calculate(target){try{const r=C.analyze({assignments:{...state.assignments},scope:$('deScope').value,protocol:$('deProtocol').value});state.result=r;state.stage=target;if(target>=4)state.everTest=true;$('deError').textContent='';render();}catch(error){invalidate('计算被拒绝；修正输入后再运行。');$('deError').textContent=error.message;}}
  function mountFoldExperiment() {
    const folds=['A','B','C'];
    const rounded=value=>Number(value.toFixed(3));
    const results=Object.fromEntries(folds.map(fold=>[fold,C.nestedFold(fold)]));
    const predictions=folds.flatMap(fold=>results[fold].evaluation.predictions);
    const mse=predictions.reduce((sum,row)=>sum+row.squaredError,0)/predictions.length;
    $('deFoldAggregate').textContent='三个外层模型分别在其余两折上完成选参与重拟合。各折平方误差和 '+folds.map(key=>key+'='+rounded(results[key].evaluation.predictions.reduce((s,x)=>s+x.squaredError,0))).join('，')+'。合并 '+predictions.length+' 条外层预测的平方误差再除以 '+predictions.length+'，逐行 MSE 约为 '+rounded(mse)+'。这里每条记录权重相同，记录较多的实体权重更大。最终部署可以在全部开发数据上重新做内层选参并拟合。';
    let innerIndex=0;
    function renderFold() {
      const outer=$('deOuterFold').value;
      const result=results[outer], inner=result.inner[innerIndex];
      const cards=folds.map(fold=>{
        const card=element('div');
        const role=fold===outer?'outer':fold===inner.trainFold?'train':'validation';
        card.dataset.role=role;
        const names={outer:'外层留出',train:'内层训练',validation:'内层验证'};
        const rows=C.ROWS.filter(row=>C.ENTITY_FOLDS[row.entity]===fold);
        card.append(element('strong','折 '+fold+' · '+names[role]),
          element('span',rows.length+' 行 · '+new Set(rows.map(r=>r.entity)).size+' 家门店 · '+[...new Set(rows.map(row=>row.entity))].join('、')),
          element('span',rows.map(row=>row.id).join('、')));
        return card;
      });
      $('deFoldMap').replaceChildren(...cards);
      $('deTimeline').replaceChildren(...C.ROWS.map(row=>{
        const fold=C.ENTITY_FOLDS[row.entity];
        const mark=element('div',row.id+' · '+row.entity+' · '+fold);
        mark.dataset.role=cards[folds.indexOf(fold)].dataset.role;
        return mark;
      }));
      $('deFoldFit').textContent='本次在折 '+inner.trainFold+' 上拟合，训练 x 的已观测均值为 '+fmt(inner.preprocessing.mean)+'。把这个均值和尺度带到折 '+inner.validationFold+'，为其中 '+inner.count+' 条记录做验证。比如 λ=0 在本次验证的 MSE 约为 '+rounded(inner.candidates[0].mse)+'。';
      $('deFoldScores').textContent=result.scores.map((candidate,i)=>{
        const parts=result.inner.map(f=>f.count+'×'+rounded(f.candidates[i].mse));
        return 'λ='+candidate.lambda+' 的逐行 MSE=('+parts.join(' + ')+')/'+result.inner.reduce((s,f)=>s+f.count,0)+' ≈ '+rounded(candidate.mse);
      }).join('，')+'。';
      $('deFoldSelect').textContent='合并两折的验证预测，按每行的平方误差求平均。λ='+result.selected.lambda+' 的逐行 MSE 最小，约为 '+rounded(result.selected.mse)+'。交换图中的角色会切换当前查看的那次拟合，两折合并后的选择相同。';
      const pairs=result.evaluation.predictions.map(row=>row.id+' → '+rounded(row.prediction)).join('，');
      $('deFoldReport').textContent='固定 λ='+result.selected.lambda+'，用 '+result.preprocessing.fitIds.join('、')+' 重新拟合，新的 x 均值为 '+fmt(result.preprocessing.mean)+'。对折 '+outer+' 的预测约为 '+pairs+'，外层 MSE 约为 '+rounded(result.evaluation.mse)+'。';
    }
    const reveal=$('deFoldReveal'),report=$('deFoldReport');
    function showReport(visible) {
      report.hidden=!visible;
      reveal.setAttribute('aria-expanded',String(visible));
      reveal.textContent=visible?'收起本轮外层预测':'重拟合，查看本轮外层预测';
    }
    $('deOuterFold').addEventListener('change',()=>{innerIndex=0;showReport(false);renderFold();});
    $('deSwapFold').addEventListener('click',()=>{innerIndex=1-innerIndex;renderFold();});
    reveal.addEventListener('click',()=>showReport(report.hidden));
    renderFold();
  }
  mountFoldExperiment();
  $('deNext').addEventListener('click',()=>calculate(Math.min(4,state.stage+1)));$('deRun').addEventListener('click',()=>calculate(3));$('deReveal').addEventListener('click',()=>{if(state.stage>=3)calculate(4);});$('deTestPick').addEventListener('click',()=>{if(state.stage<4||!state.result)return;state.testPick=true;state.exploratory=true;render();});['deScope','deProtocol'].forEach(id=>$(id).addEventListener('change',()=>invalidate('设置已改变，旧结果隐藏；请重新计算。')));$('deLeak').addEventListener('click',()=>{$('deScope').value='all';invalidate('已注入全量fit。运行后检查哪些行参与预处理；不以分数升降定义泄漏。');});$('deReset').addEventListener('click',()=>{state.assignments={...C.DEFAULT_ASSIGNMENTS};$('deScope').value='train';$('deProtocol').value='time';dataset();invalidate(state.everTest?'配置恢复默认；你已看过的测试信息仍然已知。':'0/4 · 已恢复默认切分。');});dataset();invalidate();
})(typeof globalThis!=='undefined'?globalThis:this);
