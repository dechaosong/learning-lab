if(typeof document!=='undefined'){
  // Restore the complete preset before the panel runs its eight-step failure case.
  document.getElementById('opFailure').addEventListener('click',()=>document.getElementById('opDefault').click());
  OptimizerPanels.mount('momentum');
  const $=id=>document.getElementById(id);
  const {pair,fmt}=OptimizerPanels;

  function showLookahead(){
    const rows=$('opTable').querySelectorAll('tbody tr');
    const nag=Array.from(rows).find(row=>row.cells[0].textContent==='nag');
    if(!nag)return;
    const count=Number(nag.cells[1].textContent);
    const box=$('nagPath');
    box.replaceChildren();
    box.hidden=!count;
    if(!count){
      $('nagPositions').textContent='先单步更新。初速度为零，第一步的求导点与旧位置重合。';
      return;
    }
    // 用有效步数和原始输入重算，避免使用表格中舍入后的坐标。
    const config={
      target:$('opTarget').value, start:[Number($('opX').value),Number($('opY').value)],
      eta:Number($('opEta').value), mu:Number($('opMu').value)
    };
    const {history}=OptimizerCore.trajectory('nag',config,count);
    const {theta,last}=history.at(-1);
    const points=[last.before,last.point,theta];
    const relative=config.target==='circle'?'。相对中心 x = '+points.map(p=>fmt(p[0]-1)).join(' → '):'';
    $('nagPositions').textContent='第 '+count+' 步，旧位置 '+pair(last.before)+' → 求导点 '+
      pair(last.point)+' → 新位置 '+pair(theta)+relative+'。虚线经过空心求导点，实线连接实际参数。';

    const recent=history.slice(-6);
    const all=recent.map(s=>s.theta).concat([last.point]);
    const bounds=[0,1].map(j=>{
      const values=all.map(p=>p[j]);
      return [Math.min(...values),Math.max(...values)];
    });
    const scale=Math.min(...bounds.map(([lo,hi],j)=>(j?142:580)/Math.max(hi-lo,1e-12)));
    const project=point=>point.map((v,j)=>{
      const [lo,hi]=bounds[j];
      const offset=(v-(lo+hi)/2)*scale;
      return j?100-offset:360+offset;
    });
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 720 232');
    svg.setAttribute('role','img');
    svg.setAttribute('aria-label',$('nagPositions').textContent);
    const draw=(tag,attrs,text)=>{
      const el=document.createElementNS(svg.namespaceURI,tag);
      for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
      if(text)el.textContent=text;
      svg.append(el);
    };
    draw('polyline',{points:recent.map(s=>project(s.theta).join(',')).join(' '),
      stroke:'#15806d','stroke-width':3,fill:'none'});
    draw('polyline',{points:points.map(p=>project(p).join(',')).join(' '),
      stroke:'#ab5318','stroke-dasharray':'6 4','stroke-width':2,fill:'none'});
    points.forEach((p,i)=>{
      const [cx,cy]=project(p),color=['#3866d9','#ab5318','#15806d'][i];
      draw('circle',{cx,cy,r:[6,10,4][i],fill:i===1?'none':color,stroke:color,'stroke-width':2});
      draw('text',{x:50+210*i,y:201,fill:color,'font-size':15},['旧位置','求导点（空心）','新位置'][i]);
    });
    draw('text',{x:50,y:224,'font-size':13},'最近最多 5 步 · 横轴 θ₁，纵轴 θ₂，两轴等比例');
    box.append(svg);
  }
  $('nagExample').addEventListener('click',()=>{
    $('opDefault').click();
    $('opTarget').value='circle';
    $('opX').value='3';
    $('opY').value='-1';
    $('opMu').value='0.5';
    $('opEta').value='0.1';
    $('opVectorMethod').value='nag';
    $('opStep').click();
    $('opStep').click();
    $('nagPositions').scrollIntoView({block:'center'});
  });
  if(typeof MutationObserver!=='undefined'){
    new MutationObserver(showLookahead).observe($('opTable'),{childList:true});
    showLookahead();
  }
}
