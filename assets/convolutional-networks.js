(function(root){'use strict';
const IMAGE=[[0,0,1,0,0],[0,0,1,0,0],[0,0,1,0,0],[0,0,1,0,0],[0,0,1,0,0]],KERNEL=[[1,0,-1],[1,0,-1],[1,0,-1]];
function conv(image,kernel,stride=1,padding=0){const h=image.length,w=image[0]?.length,k=kernel.length;if(!h||!w||!k||image.some(r=>r.length!==w||r.some(x=>!Number.isFinite(x)))||kernel.some(r=>r.length!==k||r.some(x=>!Number.isFinite(x)))||![1,2].includes(stride)||![0,1].includes(padding))throw Error('矩阵需有限、规则；stride=1/2，padding=0/1');const oh=Math.floor((h+2*padding-k)/stride)+1,ow=Math.floor((w+2*padding-k)/stride)+1;if(oh<1||ow<1)throw Error('卷积核超过填充后输入');const out=[],windows=[];for(let y=0;y<oh;y++){const row=[];for(let x=0;x<ow;x++){let value=0,terms=[];for(let i=0;i<k;i++)for(let j=0;j<k;j++){const iy=y*stride+i-padding,ix=x*stride+j-padding,a=image[iy]?.[ix]??0;value+=a*kernel[i][j];terms.push({iy,ix,input:a,weight:kernel[i][j],product:a*kernel[i][j],padded:iy<0||ix<0||iy>=h||ix>=w});}row.push(value);windows.push({y,x,value,terms});}out.push(row);}return {out,windows,shape:[oh,ow]};}
function receptive(layers){let field=1,jump=1;return layers.map(({kernel,stride,dilation=1})=>{if(!Number.isInteger(kernel)||kernel<1||!Number.isInteger(stride)||stride<1||!Number.isInteger(dilation)||dilation<1)throw Error('核、步长与空洞率需正整数');field+=dilation*(kernel-1)*jump;jump*=stride;return {field,jump};});}
function shift(image,dx){return image.map(row=>row.map((_,x)=>row[x-dx]??0));}
function parameters(cin,cout,k,bias=true){if([cin,cout,k].some(x=>!Number.isInteger(x)||x<1))throw Error('正整数维度');return cout*(cin*k*k+(bias?1:0));}
const api={IMAGE,KERNEL,conv,receptive,shift,parameters};root.CNNLab=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;if(typeof document==='undefined')return;
const $=id=>document.getElementById(id);let index=0,totalWindows=1,lastWindow={y:0,x:0,value:-3},player=null,phase=3,started=false;
function pulseEl(el){if(!el||!el.classList)return;el.classList.remove('anim-pulse');void el.offsetWidth;el.classList.add('anim-pulse');}
function table(id,rows,heads,highlight){const t=document.createElement('table');t.className='matrix-table';if(heads){const thead=document.createElement('thead'),hr=document.createElement('tr');for(const h of heads){const th=document.createElement('th');th.setAttribute('scope','col');th.textContent=String(h);hr.append(th);}thead.append(hr);t.append(thead);}const tbody=document.createElement('tbody');rows.forEach((row,ry)=>{const tr=document.createElement('tr');row.forEach((value,rx)=>{const td=document.createElement('td');td.textContent=String(value);const mark=highlight&&highlight(ry,rx);if(mark){td.className=mark.cls||'active';if(td.style&&mark.bg){td.style.background=mark.bg;if(mark.color)td.style.color=mark.color;if(mark.weight)td.style.fontWeight=mark.weight;}}tr.append(td);});tbody.append(tr);});t.append(tbody);$(id).replaceChildren(t);}
function updatePills(window){const strip=$('cnnStageStrip');if(!strip||typeof strip.querySelectorAll!=='function')return;const pills=strip.querySelectorAll('[data-cnn-pill]');pills.forEach(pill=>{const n=Number(pill.dataset.cnnPill);if(pill.classList){pill.classList.toggle('done',n<phase);pill.classList.toggle('active',n===phase);}if(n===1)pill.textContent=`① 定位 3×3 窗口 (${window.y},${window.x})`;if(n===2)pill.textContent=`② 展开九格乘积`;if(n===3)pill.textContent=`③ 求和写入 (${window.y},${window.x}) · ${index+1}/${totalWindows}`;});}
function render(animate=false){const stride=Number($('cnnStride').value),pad=Number($('cnnPad').value),flip=$('cnnFlip').checked,k=flip?KERNEL.map(r=>r.slice().reverse()).reverse():KERNEL;const image=$('cnnImage').value==='line'?IMAGE:IMAGE.map((r,y)=>r.map((_,x)=>y===2?1:0)),r=conv(image,k,stride,pad);totalWindows=r.windows.length;index=Math.max(0,Math.min(index,totalWindows-1));$('cnnStep').disabled=index>=totalWindows-1;const window=r.windows[index],shifted=conv(shift(image,1),k,stride,pad);lastWindow=window;
  const answer=phase===3?window.value:'?';
  const previous=r.windows[index-1];
  const incoming=(row,col)=>!previous?.terms.some(t=>t.iy===row&&t.ix===col);
  const mark=(row,col)=>window.terms.some(t=>t.iy===row&&t.ix===col)?
    {cls:'active',bg:incoming(row,col)?'#ffe2b5':'#dce8ff',color:'#1c3e82',weight:'700'}:null;
  const visible=out=>out.map((row,i)=>row.map((value,j)=>{
    const offset=i*row.length+j;
    if(offset>index)return '·';
    return offset===index&&phase<3?'?':value;
  }));
  $('cnnPart').disabled=phase===3;
  $('cnnGuess').disabled=$('cnnCheck').disabled=!$('cnnGuessMode').checked||phase===3;
  table('cnnInput',image,null,mark);
  table('cnnMoved',shift(image,1),null,mark);
  table('cnnKernel',k);table('cnnOutput',visible(r.out),null,(ry,rx)=>ry===window.y&&rx===window.x?{cls:animate?'active anim-pulse':'active',bg:'#3866d9',color:'#ffffff',weight:'700'}:(ry*r.shape[1]+rx<index?{cls:'done',bg:'#eaf6f2',color:'#176f60'}:null));table('cnnShift',visible(shifted.out),null,(i,j)=>i===window.y&&j===window.x?{bg:'#dce8ff'}:null);table('cnnTerms',window.terms.map(t=>[`(${t.iy}, ${t.ix})`,t.input,t.weight,phase>=2?t.product:'?',t.padded?'补 0':'原图']),['输入坐标 (y, x)','像素值','核权重','乘积','来源'],(_,j)=>phase===2&&j===3?{bg:'#ffedca',color:'#633515'}:null);$('cnnStatus').textContent=`输出形状 [1, 1, ${r.shape[0]}, ${r.shape[1]}]；当前窗口 ${index+1}/${r.windows.length}，输出(${window.y},${window.x})=${answer}（单窗 9 次乘法）。${stride===2?'步长为 2，跳过了起始列 '+[1,3].filter(x=>x<5+2*pad-3).map(x=>x-pad).join('、')+'。':''}${flip?'卷积核已 180° 翻转（数学卷积）。':'卷积核未翻转（框架互相关）。'}`;
const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 600 245');svg.setAttribute('role','img');svg.setAttribute('aria-label',pad?'当前输出窗口在补0后的7乘7输入上的局部连接':'当前输出窗口在5乘5输入上的局部连接');const stepPx=pad?32:42,cellPx=pad?29:38,ox=pad?16:20,oy=pad?10:12,tyOff=pad?20:25,txOff=pad?10:14;for(let gy=-pad;gy<5+pad;gy++)for(let gx=-pad;gx<5+pad;gx++){const padded=gy<0||gx<0||gy>=5||gx>=5,selected=window.terms.some(t=>t.iy===gy&&t.ix===gx),cx=ox+stepPx*(gx+pad),cy=oy+stepPx*(gy+pad);const rect=document.createElementNS(svg.namespaceURI,'rect');const attrs={x:cx,y:cy,width:cellPx,height:cellPx,fill:padded?(selected?'#ffe6cc':'#f8f9fb'):(selected?'#dce8ff':'#f2f5fa'),stroke:padded?(selected?'#c77a2b':'#b7c2d0'):(selected?'#3866d9':'#9cacc2')};if(selected){attrs['stroke-width']='2.2';if(incoming(gy,gx)){if(!padded)attrs.fill='#ffe2b5';if(animate&&phase===1)attrs.class='anim-pulse';}}if(padded)attrs['stroke-dasharray']='4 2';Object.entries(attrs).forEach(([k,v])=>rect.setAttribute(k,String(v)));svg.append(rect);const text=document.createElementNS(svg.namespaceURI,'text');text.setAttribute('x',String(cx+txOff));text.setAttribute('y',String(cy+tyOff));if(selected)text.setAttribute('font-weight','700');if(padded)text.setAttribute('fill',selected?'#8a4f16':'#8c98a8');text.textContent=String(padded?0:image[gy][gx]);svg.append(text);}const text=document.createElementNS(svg.namespaceURI,'text');text.setAttribute('x','272');text.setAttribute('y','32');text.setAttribute('font-weight','700');text.setAttribute('fill','#23364b');text.textContent=`共享核 → 输出(${window.y},${window.x})=${answer}`;svg.append(text);const outGroup=document.createElementNS(svg.namespaceURI,'g');const [oh,ow]=r.shape,oStep=oh>3?34:44,oCell=oh>3?30:40,oStartX=330,oStartY=52;const winRightX=ox+stepPx*(window.x*stride+3),winMidY=oy+stepPx*(window.y*stride+1.5);const targetX=oStartX+oStep*window.x,targetY=oStartY+oStep*window.y+oCell/2;const arrow=document.createElementNS(svg.namespaceURI,'path');arrow.setAttribute('d',`M ${winRightX} ${winMidY} C ${(winRightX+targetX)/2} ${winMidY}, ${(winRightX+targetX)/2} ${targetY}, ${targetX-4} ${targetY}`);arrow.setAttribute('fill','none');arrow.setAttribute('stroke','#3866d9');arrow.setAttribute('stroke-width','2');arrow.setAttribute('stroke-dasharray','4 2');outGroup.append(arrow);for(let ry=0;ry<oh;ry++)for(let rx=0;rx<ow;rx++){const cellIdx=ry*ow+rx,isCur=ry===window.y&&rx===window.x,isDone=cellIdx<index;const gx=oStartX+oStep*rx,gy=oStartY+oStep*ry;const oRect=document.createElementNS(svg.namespaceURI,'rect');oRect.setAttribute('x',String(gx));oRect.setAttribute('y',String(gy));oRect.setAttribute('width',String(oCell));oRect.setAttribute('height',String(oCell));oRect.setAttribute('rx','5');oRect.setAttribute('fill',isCur?'#3866d9':isDone?'#eaf6f2':'#f6f8fc');oRect.setAttribute('stroke',isCur?'#1f47a8':isDone?'#88c9ba':'#cbd7e8');oRect.setAttribute('stroke-width',isCur?'2.2':'1.2');if(!isCur&&!isDone)oRect.setAttribute('stroke-dasharray','3 2');if(isCur&&animate)oRect.setAttribute('class','anim-pulse');outGroup.append(oRect);const oTxt=document.createElementNS(svg.namespaceURI,'text');oTxt.setAttribute('x',String(gx+oCell/2));oTxt.setAttribute('y',String(gy+oCell/2+5));oTxt.setAttribute('text-anchor','middle');oTxt.setAttribute('font-size',oh>3?'12':'14');oTxt.setAttribute('font-weight',isCur?'700':'500');oTxt.setAttribute('fill',isCur?'#ffffff':isDone?'#176f60':'#8b9cb0');oTxt.textContent=String(isCur?answer:isDone?r.out[ry][rx]:'·');outGroup.append(oTxt);}svg.append(outGroup);if(pad){const note=document.createElementNS(svg.namespaceURI,'text');note.setAttribute('x','272');note.setAttribute('y','235');note.setAttribute('font-size','12.5');note.setAttribute('fill','#6d7c8f');note.textContent='虚线外圈为 padding = 1 补 0，窗口共覆盖 9 格';svg.append(note);}$('cnnDiagram').replaceChildren(svg);updatePills(window);if(animate&&phase===2)pulseEl($('cnnTerms'));if(player)player.sync();}
function selectWindow(next){
  if(player)player.stop();
  started=false;
  index=next;
  phase=$('cnnGuessMode').checked?1:3;
  $('cnnFeedback').textContent='';
  $('cnnGuess').value='';
  render(true);
}
$('cnnStep').addEventListener('click',()=>selectWindow(Math.min(index+1,totalWindows-1)));
$('cnnPart').addEventListener('click',()=>{
  if(player)player.stop();
  started=true;
  phase=Math.min(3,phase+1);
  render(true);
});
$('cnnCheck').addEventListener('click',()=>{
  if(player)player.stop();
  const raw=$('cnnGuess').value.trim();
  if(!raw||!Number.isFinite(Number(raw))){
    $('cnnFeedback').textContent='请先填写一个有限数值。';
    return;
  }
  const correct=Number(raw)===lastWindow.value;
  $('cnnFeedback').textContent=correct?'正确。九项之和为 '+lastWindow.value:'再核对下方乘积的符号，逐行相加后重试。';
  phase=correct?3:2;
  started=true;
  render(true);
});
$('cnnReset').addEventListener('click',()=>selectWindow(0));
$('cnnDefault').addEventListener('click',()=>{
  $('cnnStride').value='1';
  $('cnnPad').value='0';
  $('cnnImage').value='line';
  $('cnnFlip').checked=$('cnnGuessMode').checked=false;
  selectWindow(0);
});
for(const id of ['cnnStride','cnnPad','cnnImage','cnnFlip','cnnGuessMode']){
  $(id).addEventListener('change',()=>selectWindow(0));
}
const cnnToolbar=$('cnnStep')&&$('cnnStep').parentNode,cnnLab=cnnToolbar&&cnnToolbar.parentNode;
if(globalThis.Lesson&&typeof globalThis.Lesson.attachPlayer==='function'&&cnnToolbar){
  player=globalThis.Lesson.attachPlayer({
    mount:cnnToolbar,
    insert:'after',
    label:'3×3 卷积核自动滑动演示',
    total:()=>3*totalWindows,
    current:()=>3*index+(started?phase:0),
    step:()=>{
      if(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
        index=totalWindows-1;
        $('cnnFeedback').textContent='';
        $('cnnGuess').value='';
        started=true;
        phase=3;
        render(false);
        return false;
      }
      if(!started||phase===3){
        if(started&&index===totalWindows-1)return false;
        if(started)index++;
        started=true;
        phase=1;
        $('cnnFeedback').textContent='';
        $('cnnGuess').value='';
      }else phase++;
      render(true);
      return index<totalWindows-1||phase<3;
    },
    reset:()=>selectWindow(0),
    describe:()=>`窗口 ${index+1} / ${totalWindows} · ${['定位','九项相乘','求和'][phase-1]} (${lastWindow.y},${lastWindow.x})${phase===3?' = '+lastWindow.value:''}`,
    intervalMs:360,
    stopOnContainer:cnnLab
  });
}
render(false);
})(typeof globalThis!=='undefined'?globalThis:this);
