if(typeof document!=='undefined'){
  // Restore the complete preset before the panel runs its eight-step failure case.
  document.getElementById('opFailure').addEventListener('click',()=>document.getElementById('opDefault').click());
  OptimizerPanels.mount('adaptive');
  const $=id=>document.getElementById(id);

  function showAdamState(){
    const m=Number($('aoMoment').value),skip=$('aoData').value==='none';
    const start=OptimizerCore.initial([2,0]);
    start.t=$('aoLostStep').checked?0:2;
    start.m[0]=m;
    start.v[0]=1;
    const cfg={eta:.1,decay:.2,beta1:.9,beta2:.999,eps:1e-8};
    const {fmt,table}=OptimizerPanels;
    const rows=[['adam','Adam'],['adam-l2','Adam + L2'],['adamw','AdamW']].map(([method,name])=>{
      const next=OptimizerCore.step(method,start,skip?null:[0,0],cfg);
      const adaptive=skip?0:-cfg.eta*next.last.direction[0];
      const decay=!skip&&method==='adamw'?-cfg.eta*cfg.decay*start.theta[0]:0;
      return [name,start.t+' → '+next.t,skip?'跳过':fmt(next.last.g[0]),
        fmt(next.m[0]),fmt(next.v[0]),fmt(adaptive),fmt(decay),fmt(next.theta[0])];
    });
    table($('aoStateTable'),['方法','t → t′','q','m′','v′','自适应位移','独立衰减位移','θ′'],rows);
    $('aoStateNote').textContent=skip?'None 跳过整项，计数和两个矩都保持起始值。':
      m===0?'看 AdamW 一行。v′ 仍为 0.999，但 m′ 为零，只有 −0.04 的衰减位移。':
      'm′ 仍非零。AdamW 在 Adam 的自适应位移之外，另扣 0.04。';
  }
  for(const id of ['aoMoment','aoData','aoLostStep'])$(id).addEventListener('change',showAdamState);
  $('aoStateReset').addEventListener('click',()=>{
    $('aoMoment').value='0';$('aoData').value='zero';$('aoLostStep').checked=false;
    showAdamState();
  });
  showAdamState();

  function replay(method,beta2){
    $('opDefault').click();
    $('opEta').value='0.1';
    $('opSource').value='three';
    $('opBeta2').value=String(beta2);
    $('opVectorMethod').value=method;
    for(let step=0;step<3;step++)$('opStep').click();
    $('opTable').scrollIntoView({block:'center'});
  }
  $('aoRms').addEventListener('click',()=>replay('rmsprop',.9));
  $('aoAdam').addEventListener('click',()=>replay('adam',.99));

  function showGradientInputs(){
    const history=$('opHistory').querySelector('table');
    const latest=$('opTable').querySelector('table');
    const header=latest.tHead.rows[0];
    const dataColumn=Array.from(header.cells).findIndex(cell=>cell.textContent==='数据梯度');
    const gColumn=Array.from(history.tHead.rows[0].cells).find(cell=>cell.textContent==='g');
    if(!gColumn||dataColumn<0)return;
    gColumn.textContent='g（实际用于更新，None 沿用上次显示）';
    const gradients=new Map();
    for(const row of history.tBodies[0].rows){
      gradients.set(row.cells[0].textContent,row.cells[gColumn.cellIndex].textContent);
    }
    const th=document.createElement('th');
    th.scope='col';
    th.textContent='实际梯度 g（Adam+L2 含惩罚项）';
    header.cells[dataColumn].after(th);
    for(const row of latest.tBodies[0].rows){
      const method=row.cells[0].textContent;
      const td=document.createElement('td');
      td.textContent=gradients.get(method);
      row.cells[dataColumn].after(td);
      if(method===$('opVectorMethod').value){
        const skipped=row.lastElementChild.textContent.includes('None');
        $('aoVectorTitle').textContent=method+(skipped?' · None，显示上次有效更新':' · 向量对照')+
          '（有效更新 '+row.cells[1].textContent+' 次）';
      }
    }
  }
  if(typeof MutationObserver!=='undefined'){
    new MutationObserver(showGradientInputs).observe($('opHistory'),{childList:true});
    showGradientInputs();
  }
}
