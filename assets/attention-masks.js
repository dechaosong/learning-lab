(function (root) {
  'use strict';
  function matrix(a, name) {
    if (!Array.isArray(a) || !a.length || !Array.isArray(a[0]) || !a[0].length || a.some(row => !Array.isArray(row) || row.length !== a[0].length || row.some(x => !Number.isFinite(x)))) throw new Error(name + ' 必须是非空、等宽、有限数值矩阵');
  }
  function visibility(rows, cols, mode) {
    if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 1 || cols < 1 || !['causal','bidirectional'].includes(mode)) throw new Error('无效的 Mask 尺寸或模式');
    return Array.from({length:rows}, (_,i) => Array.from({length:cols}, (_,j) => mode === 'bidirectional' || j <= i));
  }
  function maskedAttention(q, k, v, visible, keyValid, queryValid) {
    matrix(q,'Q');matrix(k,'K');matrix(v,'V');
    const nq=q.length,nk=k.length,d=q[0].length,dv=v[0].length;
    if (k[0].length !== d || v.length !== nk) throw new Error('Q/K 坐标或 K/V 行数不匹配');
    if (!Array.isArray(visible) || visible.length !== nq || visible.some(r => !Array.isArray(r) || r.length !== nk || r.some(x => typeof x !== 'boolean'))) throw new Error('Mask 必须是 Tq × Tk 的布尔矩阵');
    keyValid = keyValid === undefined ? Array(nk).fill(true) : keyValid;
    queryValid = queryValid === undefined ? Array(nq).fill(true) : queryValid;
    if (!Array.isArray(keyValid) || keyValid.length !== nk || keyValid.some(x => typeof x !== 'boolean') || !Array.isArray(queryValid) || queryValid.length !== nq || queryValid.some(x => typeof x !== 'boolean')) throw new Error('有效位置标记长度或类型不匹配');
    const scores=q.map(row => k.map(key => row.reduce((s,x,j) => s+x*key[j],0)/Math.sqrt(d)));
    matrix(scores,'分数');
    const effective=visible.map((row,i) => row.map((on,j) => on && keyValid[j] && queryValid[i]));
    const validRows=effective.map(row => row.some(Boolean));
    const weights=scores.map((row,i) => {
      if (!validRows[i]) return Array(nk).fill(0);
      const max=Math.max(...row.filter((_,j) => effective[i][j]));
      const e=row.map((x,j) => effective[i][j] ? Math.exp(x-max) : 0), sum=e.reduce((s,x) => s+x,0);
      return e.map(x => x/sum);
    });
    const output=weights.map(row => Array.from({length:dv},(_,j) => row.reduce((s,w,t) => s+w*v[t][j],0)));
    matrix(output,'输出');
    return {scores,effective,validRows,weights,output};
  }
  function maskedMeanLoss(losses, mask) {
    if (!Array.isArray(losses) || !Array.isArray(mask) || losses.length !== mask.length || losses.some(x => !Number.isFinite(x) || x < 0) || mask.some(x => typeof x !== 'boolean')) throw new Error('损失和监督标记不匹配');
    const count=mask.filter(Boolean).length;
    return {count,mean:count ? losses.reduce((s,x,i) => s+(mask[i] ? x : 0),0)/count : null};
  }
  function tokenFixture(changed=false) {
    const x=[[1,0],[0,1],[1,1],changed ? [3,-2] : [-1,1]];
    return {q:x.map(r=>r.slice()),k:x.map(r=>r.slice()),v:x.map(r=>r.map(v=>2*v))};
  }
  function supervision(pad) {
    const sequence = pad ? [0,1,3,9,9] : [0,1,2,3,9];
    const targets = sequence.slice(1);
    return {inputs:sequence.slice(0,-1), targets, keep:targets.map(t => t !== 9)};
  }
  const api={visibility,maskedAttention,maskedMeanLoss,tokenFixture,supervision};
  root.MaskLab=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof document==='undefined')return;
  const $=id=>document.getElementById(id);if(!$('maskGrid'))return;
  let mask=visibility(4,4,'causal'),step=0,checkedLoss=false,changed=false,player=null;
  const losses=[0.2,0.8,0.4,1.2],fmt=x=>Math.abs(x)<0.0000005?'0':Number(x.toFixed(6)).toString();
  function pulseEl(el){
    if(!el||!el.classList)return;
    el.classList.remove('anim-pulse');
    void el.offsetWidth;
    el.classList.add('anim-pulse');
  }
  function updateMaskPills(){
    const strip=$('maskStageStrip');
    if(!strip||typeof strip.querySelectorAll!=='function')return;
    strip.querySelectorAll('[data-mask-pill]').forEach(pill=>{
      const n=Number(pill.dataset.maskPill);
      if(pill.classList){
        pill.classList.toggle('active',step>0&&n===step);
        pill.classList.toggle('done',n<step);
      }
    });
  }
  function table(a,name,mode=false,effective=null,validRows=null) {
    return '<table class="matrix-table"><caption>'+name+'</caption><thead><tr><th scope="col">Query / 坐标或 Key</th>'+a[0].map((_,j)=>'<th scope="col">'+(j+1)+'</th>').join('')+'</tr></thead><tbody>'+a.map((row,i)=>'<tr><th scope="row">'+(i+1)+'</th>'+row.map((x,j)=>{
      let style='',cls='';
      const allowed=effective?effective[i][j]:true;
      if(mode==='raw'&&effective){
        style=allowed?'background:rgba(56,102,217,0.07);color:#23364b':'background:#fbf4f4;color:#9a7b7e;border:1px dashed #dfc2c5';
      }else if(mode==='masked'&&effective){
        style=allowed?'background:#eef4ff;color:#234ba4;font-weight:600':'background:#fdecec;color:#a33e35;font-weight:700;border:1px dashed #dfa29e';
        cls=allowed?'mask-cell-open':'mask-cell-blocked';
      }else if((mode===true||mode==='weights')&&typeof x==='number'){
        style=effective&&!allowed?'background:#f3f5f8;color:#8c98a8;border:1px dashed #cfd8e3':'background:rgba(56,102,217,'+(0.06+0.36*x)+');color:#1c3664;font-weight:600';
        cls=effective&&!allowed?'mask-cell-zero':'mask-cell-active';
      }else if(mode==='output'&&validRows&&!validRows[i]){
        style='background:#fff5e9;color:#8a5a2b';
      }
      return '<td'+(cls?' class="'+cls+'"':'')+(style?' style="'+style+'"':'')+'>'+(typeof x==='number'?fmt(x):x)+'</td>';
    }).join('')+'</tr>').join('')+'</tbody></table>';
  }
  function render(animate=false) {
    const pad=$('maskPadding').checked,clear=pad&&$('maskClearQuery').checked;
    const keyValid=[true,true,true,!pad],queryValid=[true,true,true,!clear];
    const f=tokenFixture(changed),base=tokenFixture(false);
    const r=maskedAttention(f.q,f.k,f.v,mask,keyValid,queryValid),b=maskedAttention(base.q,base.k,base.v,mask,keyValid,queryValid);
    $('maskClearQuery').disabled=!pad;
    $('maskTokenState').textContent='第 4 行输入 = ['+f.q[3].join(', ')+']；Q = K = X，V = 2X。'+(pad?'第 4 列作为 padding Key 已被强制屏蔽。':'当前 4 个位置均为有效 Token。');
    $('maskInput').innerHTML=table(f.q,'当前输入 X · 4 × 2');
    $('maskGrid').innerHTML='<table class="matrix-table"><caption>可见性网格：行是 Query，列是 Key。蓝色 1 表示允许，灰色 0 表示屏蔽；点击可切换。</caption><thead><tr><th scope="col">Q ↓ / K →</th>'+[1,2,3,4].map(j=>'<th scope="col">'+j+(j===4&&pad?' PAD':'')+'</th>').join('')+'</tr></thead><tbody>'+mask.map((row,i)=>'<tr><th scope="row">'+(i+1)+(i===3&&clear?' 无效':'')+'</th>'+row.map((on,j)=>{const forced=!keyValid[j]||!queryValid[i],enabled=r.effective[i][j];return '<td><button type="button" class="mask-cell" id="maskCell-'+i+'-'+j+'" data-row="'+i+'" data-col="'+j+'" aria-pressed="'+enabled+'" aria-label="Query '+(i+1)+' 读取 Key '+(j+1)+'：'+(enabled?'可见':'屏蔽')+(forced?'，由 padding 策略强制':'，点击切换')+'"'+(forced?' disabled':'')+'>'+(enabled?'1':'0')+'</button></td>';}).join('')+'</tr>').join('')+'</tbody></table>';
    $('maskScores').innerHTML=table(r.scores,'原始缩放分数 QKᵀ / √2（虚框格将在下一步屏蔽）','raw',r.effective);
    $('maskAfter').innerHTML=table(r.scores.map((row,i)=>row.map((x,j)=>r.effective[i][j]?x:'−∞')),'Softmax 前屏蔽（−∞ 屏蔽，蓝格保留）','masked',r.effective);
    $('maskWeights').innerHTML=table(r.weights,'屏蔽后权重 A（屏蔽格严格归零）','weights',r.effective);
    $('maskOutput').innerHTML=table(r.output,'输出 Z = AV','output',null,r.validRows);
    $('maskRows').textContent=r.weights.map((row,i)=>'第 '+(i+1)+' 行：权重和 = '+fmt(row.reduce((s,x)=>s+x,0))+(r.validRows[i]?'（有效）':'（无可见来源，跳过 Softmax 并置零占位）')).join('；');
    const deltas=r.output.map((row,i)=>Math.max(...row.map((x,j)=>Math.abs(x-b.output[i][j]))));
    $('maskCompare').textContent=(changed?'已将第 4 个 Token 从 [−1, 1] 改为 [3, −2]。':'尚未改动第 4 个 Token。')+'在同一 Mask 下，相对原输入每行输出的最大绝对差：['+deltas.map(fmt).join(', ')+']。前 3 行'+(deltas.slice(0,3).every(x=>x<1e-12)?'完全未变化。':'发生了变化，请检查网格是否允许它们读取第 4 列。');
    $('maskFuture').textContent=changed?'恢复第 4 个 Token':'改变第 4 个 Token（未来）';
    $('maskStep').textContent='已展开 '+step+' / 3 步：'+['先编辑可见性网格','计算缩放点积','施加屏蔽并按行归一化','汇总 Value 并与原输入对照'][step];
    if(typeof document.querySelectorAll==='function'){
      document.querySelectorAll('[data-mask-step]').forEach(el=>{el.hidden=Number(el.dataset.maskStep)>step;});
    }
    $('maskNext').disabled=step===3;
    $('maskLossPanel').hidden=step<3;
    const lossMask=losses.map((_,i)=>$('lossKeep'+i).checked),l=maskedMeanLoss(losses,lossMask);
    $('maskLoss').textContent=l.count?'计入 '+l.count+' 个监督位置，平均 NLL = '+fmt(l.mean)+' nat。':'没有选中任何监督位置：平均损失未定义，应跳过更新，不能当作 loss = 0。';
    const {inputs,targets,keep}=supervision(pad);
    const row=(title,ids)=>'<tr><th scope="row">'+title+'</th>'+ids.map(id=>'<td>'+id+'</td>').join('')+'</tr>';
    $('maskAlignment').innerHTML=row('输入 X',inputs)+row('移位目标 Y',targets);
    const errors=keep.flatMap((on,i)=>on===lossMask[i]?[]:[i+1]);
    $('maskLossWarning').textContent=!checkedLoss ? '尚未检查。请保留所有真实目标，包括 EOS。'
      : errors.length ? '请再看第 '+errors.join('、')+' 行的目标。只跳过目标 ID 为 9 的行。'
      : '选择正确。第 '+keep.flatMap((on,i)=>on?[]:[i+1]).join('、')+' 行预测 PAD，保留 '+l.count+' 项。';
    losses.forEach((_,i)=>{
      const inp=$('lossKeep'+i),lbl=inp&&inp.parentNode;
      if(lbl&&lbl.style){
        const warn=checkedLoss&&keep[i]!==lossMask[i];
        lbl.style.borderColor=warn?'#d68452':lossMask[i]?'#7e9edc':'#d5dce6';
        lbl.style.background=warn?'#fff4ea':lossMask[i]?'#edf3ff':'#f4f6f9';
        lbl.style.color=lossMask[i]?'#23364b':'#7e8fa3';
      }
    });
    updateMaskPills();
    if(animate&&step>0){
      if(step===1)pulseEl($('maskScores'));
      else if(step===2){pulseEl($('maskAfter'));pulseEl($('maskWeights'));}
      else pulseEl($('maskOutput'));
    }
    if(player)player.sync();
  }
  $('maskGrid').addEventListener('click',e=>{const btn=e.target&&typeof e.target.closest==='function'?e.target.closest('button[data-row]'):null;if(!btn||btn.disabled)return;if(player)player.stop();const i=Number(btn.dataset.row),j=Number(btn.dataset.col);mask[i][j]=!mask[i][j];$('maskMode').value='custom';render(false);const cell=$('maskCell-'+i+'-'+j);if(cell&&typeof cell.focus==='function')cell.focus();});
  $('maskMode').addEventListener('change',()=>{if(player)player.stop();if($('maskMode').value!=='custom')mask=visibility(4,4,$('maskMode').value);render(false);});
  $('maskPadding').addEventListener('change',()=>{if(player)player.stop();checkedLoss=false;render(false);});
  $('maskCheckLoss').addEventListener('click',()=>{checkedLoss=true;render(false);});
  $('maskClearQuery').addEventListener('change',()=>{if(player)player.stop();render(false);});
  $('maskFuture').addEventListener('click',()=>{if(player)player.stop();changed=!changed;step=3;render(true);});
  $('maskEmptyRow').addEventListener('click',()=>{if(player)player.stop();mask[0]=Array(4).fill(false);$('maskMode').value='custom';step=3;render(true);});
  $('maskRepair').addEventListener('click',()=>{if(player)player.stop();mask=visibility(4,4,'causal');$('maskMode').value='causal';render(true);});
  $('maskNext').addEventListener('click',()=>{if(player)player.stop();step=Math.min(3,step+1);render(true);});
  $('maskAll').addEventListener('click',()=>{if(player)player.stop();step=3;render(true);});
  $('maskReset').addEventListener('click',()=>{if(player)player.stop();step=0;checkedLoss=false;changed=false;mask=visibility(4,4,'causal');$('maskMode').value='causal';$('maskPadding').checked=false;$('maskClearQuery').checked=true;losses.forEach((_,i)=>{$('lossKeep'+i).checked=true;});render(false);});
  losses.forEach((_,i)=>$('lossKeep'+i).addEventListener('change',()=>{if(player)player.stop();checkedLoss=false;render(false);}));
  const maskToolbar=$('maskNext')&&$('maskNext').parentNode;
  const maskLab=typeof document.querySelector==='function'?document.querySelector('.mask-lab'):null;
  if(globalThis.Lesson&&typeof globalThis.Lesson.attachPlayer==='function'&&maskToolbar){
    player=globalThis.Lesson.attachPlayer({
      mount:maskToolbar,
      insert:'after',
      label:'Mask 三步计算演示',
      total:3,
      current:()=>step,
      step:()=>{
        if(step>=3)return false;
        step++;
        render(true);
        return step<3;
      },
      reset:()=>{
        step=0;checkedLoss=false;render(false);
      },
      describe:(idx,max)=>{
        const notes=[
          '准备就绪 · 打分 → 屏蔽和归一化 → 汇总 V',
          '① 原始打分 · 全部 Query–Key 先算缩放点积 QKᵀ / √2',
          '② 屏蔽后做 Softmax，屏蔽格的权重为 0',
          '③ 汇总 V 并比较输出。接下来请独立完成 Loss Mask 练习'
        ];
        return idx+' / '+max+' · '+(notes[idx]||'');
      },
      intervalMs:1150,
      stopOnContainer:maskLab
    });
  }
  render(false);
})(typeof globalThis!=='undefined'?globalThis:this);
