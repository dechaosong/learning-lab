if(typeof document!=='undefined'){
  OptimizerPanels.mount('adaptive');
  const $=id=>document.getElementById(id);

  function replay(method,beta2){
    $('opDefault').click();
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
