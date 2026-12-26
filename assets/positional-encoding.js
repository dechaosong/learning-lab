(function(root){
  'use strict';
  function rotate(vector, angle) {
    if(!Array.isArray(vector)||vector.length!==2||vector.some(x=>!Number.isFinite(x))||!Number.isFinite(angle)) throw new RangeError('A finite 2D vector and angle are required.');
    const [x,y]=vector,c=Math.cos(angle),s=Math.sin(angle);return [x*c-y*s,x*s+y*c];
  }
  function dot(a,b){return a[0]*b[0]+a[1]*b[1];}
  function norm(a){return Math.hypot(...a);}
  function ropePair(q,k,m,n,frequency){
    if(![m,n,frequency].every(Number.isFinite))throw new RangeError('Positions and frequency must be finite.');
    const qr=rotate(q,m*frequency),kr=rotate(k,n*frequency);
    return {q:qr,k:kr,score:dot(qr,kr),relative:dot(q,rotate(k,(n-m)*frequency)),qNorm:norm(qr),kNorm:norm(kr)};
  }
  function sinusoidal(position,d){
    if(!Number.isFinite(position)||!Number.isInteger(d)||d<2||d%2)throw new RangeError('Use a finite position and positive even width.');
    return Array.from({length:d},(_,j)=>{const a=position/10000**(2*Math.floor(j/2)/d);return j%2?Math.cos(a):Math.sin(a);});
  }
  const api={rotate,dot,norm,ropePair,sinusoidal};
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.PositionMath=api;
  if(typeof document==='undefined')return;
  const $=id=>document.getElementById(id);if(!$('ropeLab'))return;
  let step=0,previousK=null;const q=[1,0],k=[1,1];
  const f=x=>Math.abs(x)<0.00005?'0.0000':x.toFixed(4),vec=a=>'['+a.map(f).join(', ')+']';
  function arrow(v,color,label,dashed,dx=7,dy=-8){const x=150+v[0]*65,y=150-v[1]*65;return `<line x1="150" y1="150" x2="${x}" y2="${y}" stroke="${color}" stroke-width="${dashed?2:4}" ${dashed?'stroke-dasharray="5 4"':''}/><circle cx="${x}" cy="${y}" r="4" fill="${color}"/><text x="${x+dx}" y="${y+dy}" fill="${color}" font-size="13">${label}</text>`;}
  const closeVec=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<0.08;
  function render(){
    const m=Number($('ropeM').value),n=Number($('ropeN').value),frequency=Number($('ropeFrequency').value),r=ropePair(q,k,m,n,frequency),shifted=ropePair(q,k,m+3,n+3,frequency);
    $('ropeMValue').textContent=m;$('ropeNValue').textContent=n;
    $('ropeStepLabel').textContent=['0 / 3 · 先观察未经旋转的 q / k','1 / 3 · 将 q 逆时针旋转 mω','2 / 3 · 将 k 逆时针旋转 nω','3 / 3 · 对比点积与共同平移结果'][step];
    $('ropeNext').disabled=step===3;$('ropeShift').disabled=m>=20||n>=20;
    const qShow=step>=1?r.q:q,kShow=step>=2?r.k:k;
    const qSame=closeVec(qShow,q),kSame=closeVec(kShow,k),qkSame=closeVec(qShow,kShow);
    $('ropePlot').innerHTML=`<title>二维 Q 与 K 旋转图，圆点表示向量端点</title><circle cx="150" cy="150" r="65" fill="none" stroke="#d6e0ef"/><circle cx="150" cy="150" r="91.92" fill="none" stroke="#e3e9f3"/><path d="M15 150H285 M150 15V285" stroke="#b6c7dd"/><text x="275" y="169">x</text><text x="159" y="23">y</text>${arrow(q,'#9aafdb','q₀',true,7,qSame?16:-8)}${arrow(k,'#95bcb2','k₀',true,7,kSame?16:-8)}${arrow(qShow,'#3866d9',step>=1?'Q':'q',false,7,-10)}${arrow(kShow,'#188778',step>=2?'K':'k',false,qkSame?-22:7,-10)}`;
    if(step>=2){
      const projection=qShow.map(v=>v*r.score);
      $('ropePlot').innerHTML+=`<path d="M${150+kShow[0]*65} ${150-kShow[1]*65} L${150+projection[0]*65} ${150-projection[1]*65} L150 150" fill="none" stroke="#a95220" stroke-width="2" stroke-dasharray="4 3"/>`;
      if(previousK)$('ropePlot').innerHTML+=`<circle cx="${150+previousK[0]*65}" cy="${150-previousK[1]*65}" r="7" stroke="#a95220" fill="none"/>`;
      previousK=kShow;
    }else previousK=null;
    $('ropeVectors').innerHTML=`<tr><th>Q</th><td>${vec(qShow)}</td><td>${f(norm(qShow))}</td><td>${step>=1?f(m*frequency):'尚未旋转'}</td></tr><tr><th>K</th><td>${vec(kShow)}</td><td>${f(norm(kShow))}</td><td>${step>=2?f(n*frequency):'尚未旋转'}</td></tr>`;
    $('ropeResult').hidden=step<3;
    $('ropeScore').textContent=f(r.score);$('ropeRelative').textContent=f(r.relative);$('ropeShiftScore').textContent=f(shifted.score);$('ropeDelta').textContent=(Math.abs(r.score-shifted.score)).toExponential(2);
    $('ropeAngles').textContent=`相对位移 n − m = ${n-m}；相对旋转 = ${f((n-m)*frequency)} rad。` + (n>m ? "此处只算点积，因果掩码会挡住这个未来 Key。" : "此 Key 不晚于 Query，符合因果顺序。");
    const p=sinusoidal(m,4);$('positionCompare').textContent=`对比加法编码：位置 m = ${m} 的 4 维正弦向量 p = ${vec(p)}；若词向量 e = [1, 0, 1, 0]，则相加输入 e + p = ${vec(p.map((v,i)=>v+(i%2===0?1:0)))}。这种加法发生在输入端，而上图的 RoPE 旋转发生在投影后的 Q / K 上。`;
  }
  ['ropeM','ropeN','ropeFrequency'].forEach(id=>$(id).addEventListener('input',()=>{step=3;render();}));
  $('ropeNext').addEventListener('click',()=>{step=Math.min(3,step+1);render();});
  $('ropeAll').addEventListener('click',()=>{step=3;render();});
  $('ropeShift').addEventListener('click',()=>{$('ropeM').value=Number($('ropeM').value)+1;$('ropeN').value=Number($('ropeN').value)+1;step=3;render();});
  $('ropeReset').addEventListener('click',()=>{$('ropeM').value=0;$('ropeN').value=1;$('ropeFrequency').value=String(Math.PI/2);step=0;render();});render();
})(typeof globalThis!=='undefined'?globalThis:this);
