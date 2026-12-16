'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const M=require('../assets/batch-tensors.js'),Lesson=require('../assets/lesson.js');
let checks=0;function test(name,fn){fn();checks++;console.log('✓ '+name);}
const near=(a,b,t=1e-10)=>assert.ok(Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),`${a} != ${b}`);
const clone=x=>JSON.parse(JSON.stringify(x));
// Independent scalar network: no production parser, matrix multiply, reduction or derivative.
function scalar(q){
  const rows=q.x.map((x,i)=>{const a=x[0]*q.w[0][0]+x[1]*q.w[1][0]+q.b[0][0],b=x[0]*q.w[0][1]+x[1]*q.w[1][1]+q.b[0][1],h1=a<0?0:a,h2=b<0?0:b,o=h1*q.v[0][0]+h2*q.v[1][0]+q.c,e=o-q.y[i][0];return {a,b,h1,h2,o,e,loss:e*e/2};});
  let total=0;for(const row of rows)total+=row.loss;
  return {rows,loss:total/(q.reduction==='mean'?q.x.length:1)};
}
const numeric={x:[[1,2],[-1,1],[2,0]],w:[[1,-1],[.5,1]],b:[[.5,-.5]],v:[[2],[-1]],c:.25,y:[[2],[-1],[3]],reduction:'mean'};
test('default P,Z,H and all three scalar outputs match independent expanded arithmetic',()=>{
  const r=M.forward(M.DEFAULTS),ref=scalar(numeric);
  assert.deepEqual(r.p,[[1*1+2*.5,1*-1+2*1],[-1*1+1*.5,-1*-1+1*1],[2*1+0*.5,2*-1+0*1]]);
  assert.deepEqual(r.z,[[2.5,.5],[0,1.5],[2.5,-2.5]]);assert.deepEqual(r.h,[[2.5,.5],[0,1.5],[2.5,0]]);
  assert.deepEqual(r.prediction,[[4.75],[-1.25],[5.25]]);assert.deepEqual(r.residual,[[2.75],[-.25],[2.25]]);assert.deepEqual(r.losses,[[3.78125],[.03125],[2.53125]]);
  ref.rows.forEach((row,i)=>near(r.prediction[i][0],row.o));near(r.loss,ref.loss);near(r.total,6.34375);near(r.mean,203/96);
});
test('100 networks for every batch size1–6 match scalar reference and do not mutate inputs',()=>{
  for(let B=1;B<=6;B++)for(let n=0;n<100;n++){
    const q={x:Array.from({length:B},(_,i)=>[(n%7-3)/2+i/3,((n+2*i)%9-4)/4]),w:[[.35+(n%5)/7,-.45],[-.25,.65]],b:[[.17,-.21]],v:[[.7],[-.8]],c:.13,y:Array.from({length:B},(_,i)=>[(i-n%3)/4]),reduction:n%2?'mean':'sum'};
    const before=clone(q),ref=scalar(q),r=M.forward(q);near(r.loss,ref.loss);for(let i=0;i<B;i++){near(r.z[i][0],ref.rows[i].a);near(r.z[i][1],ref.rows[i].b);near(r.h[i][0],ref.rows[i].h1);near(r.h[i][1],ref.rows[i].h2);near(r.prediction[i][0],ref.rows[i].o);near(r.losses[i][0],ref.rows[i].loss);}assert.deepEqual(q,before);
  }
});
test('row permutation only permutes forward and preserves aggregated objective and gradients',()=>{
  const a=M.forward(numeric),q=clone(numeric);q.x=[q.x[2],q.x[0],q.x[1]];q.y=[q.y[2],q.y[0],q.y[1]];const b=M.forward(q);
  assert.deepEqual(b.prediction,[a.prediction[2],a.prediction[0],a.prediction[1]]);near(a.loss,b.loss);for(const k of ['w','b','v'])a.gradient[k].flat().forEach((v,i)=>near(v,b.gradient[k].flat()[i]));near(a.gradient.c,b.gradient.c);
  q.x[0]=[-3,4];const c=M.forward(q);assert.equal(c.prediction[1][0],b.prediction[1][0]);assert.equal(c.prediction[2][0],b.prediction[2][0]);
});
test('explicit default gradient checks every shared parameter including ReLU zero convention',()=>{
  const r=M.forward(numeric);assert.equal(r.z[1][0],0);assert.equal(r.hiddenDelta[1][0],0);
  [[29/6,-1],[11/3,-7/4]].forEach((row,i)=>row.forEach((v,j)=>near(r.gradient.w[i][j],v)));
  [10/3,-5/6].forEach((v,i)=>near(r.gradient.b[i],v));near(r.gradient.v[0][0],25/6);near(r.gradient.v[1][0],1/3);near(r.gradient.c,19/12);
});
test('all nine parameter gradients agree with independent objective finite differences away from kinks',()=>{
  for(const reduction of ['mean','sum'])for(const B of [1,2,3,6]){
    const q={x:Array.from({length:B},(_,i)=>[.2+i*.13,-.35+i*.08]),w:[[.7,-.4],[.2,.5]],b:[[.3,.27]],v:[[.8],[-.65]],c:.11,y:Array.from({length:B},(_,i)=>[.2-i*.14]),reduction};
    const r=M.forward(q),h=1e-5;assert(r.z.flat().every(x=>Math.abs(x)>100*h));
    const addresses=[['w',0,0],['w',0,1],['w',1,0],['w',1,1],['b',0,0],['b',0,1],['v',0,0],['v',1,0],['c']];
    for(const [key,i,j]of addresses){const up=clone(q),down=clone(q);if(key==='c'){up.c+=h;down.c-=h;}else{up[key][i][j]+=h;down[key][i][j]-=h;}const fd=(scalar(up).loss-scalar(down).loss)/(2*h),g=key==='c'?r.gradient.c:key==='b'?r.gradient.b[j]:r.gradient[key][i][j];near(g,fd,2e-8);}
  }
});
test('mean/sum change loss and every gradient by B but preserve all forward matrices',()=>{
  const a=M.forward(numeric),b=M.forward({...numeric,reduction:'sum'});for(const key of ['p','z','h','prediction','losses'])assert.deepEqual(a[key],b[key]);near(b.loss,a.loss*3);
  for(const key of ['w','b','v'])a.gradient[key].flat().forEach((v,i)=>near(b.gradient[key].flat()[i],3*v));near(b.gradient.c,3*a.gradient.c);
});
test('duplicating whole batch preserves mean and doubles sum; uneven batches require weighted mean',()=>{
  for(const reduction of ['mean','sum']){const q={...numeric,reduction},a=M.forward(q),b=M.forward({...q,x:[...q.x,...q.x],y:[...q.y,...q.y]});const factor=reduction==='mean'?1:2;near(b.loss,a.loss*factor);for(const key of ['w','b','v'])a.gradient[key].flat().forEach((v,i)=>near(b.gradient[key].flat()[i],v*factor));near(b.gradient.c,a.gradient.c*factor);}
  const two=M.forward({...numeric,x:numeric.x.slice(0,2),y:numeric.y.slice(0,2)}),one=M.forward({...numeric,x:numeric.x.slice(2),y:numeric.y.slice(2)});near((2*two.loss+one.loss)/3,M.forward(numeric).loss);assert.notEqual((two.loss+one.loss)/2,M.forward(numeric).loss);
});
test('parser accepts zeros, negative numbers, decimals, scientific notation and separators',()=>{
  assert.deepEqual(M.parse('1，2; -1 1\n2,0'),numeric.x);assert.deepEqual(M.parse('-0, +0\n.5, 1e-3'),[[0,0],[.5,.001]]);assert.equal(M.number('-1000'),-1000);assert.equal(M.number('1e-6'),.000001);assert.equal(Object.is(M.number('-0'),-0),false);
});
test('empty, missing, ragged, nonfinite, boolean, underflow and out-of-range values reject',()=>{
  for(const raw of ['',' ','1,,2','1,2,','1,2\n3','1,2\n\n3,4','NaN','Infinity','1e309','1e-400','1e-7','1001','0x10'])assert.throws(()=>M.parse(raw),raw);
  for(const raw of [undefined,null,true,{},NaN,Infinity,-1001])assert.throws(()=>M.number(raw));
  for(const x of [[],[[]],[[null]],[[false]],[[1],[2,3]],Array(7).fill([1,2])])assert.throws(()=>M.matrix(x));
});
test('network shape contracts reject batch/feature/weight/bias/target mismatches before computing',()=>{
  for(const patch of [{x:[[1,2,3]]},{w:[[1,2],[3,4],[5,6]]},{b:[[.5],[-.5]]},{v:[[2,-1]]},{y:[[2,-1,3]]},{y:[[2],[-1]]},{reduction:'median'},{c:''}])assert.throws(()=>M.forward({...numeric,...patch}));
  const q=clone(numeric);q.y=[];assert.throws(()=>M.forward(q),/不能为空/);assert.deepEqual(numeric,clone(numeric));
});
test('all-zero and negative-only hidden networks retain valid zero gradients',()=>{
  const q={x:[[0,0],[0,0]],w:[[0,0],[0,0]],b:[[0,0]],v:[[0],[0]],c:0,y:[[0],[0]],reduction:'mean'},r=M.forward(q);
  assert.equal(r.loss,0);assert.deepEqual(r.prediction,[[0],[0]]);assert(r.hiddenDelta.flat().every(x=>x===0));assert(r.gradient.w.flat().every(x=>x===0));assert(r.gradient.b.every(x=>x===0));assert.equal(r.gradient.c,0);
  q.b=[[-1,-2]];q.y=[[1],[1]];const d=M.forward(q);assert.deepEqual(d.h,[[0,0],[0,0]]);assert(d.gradient.w.flat().every(x=>x===0));assert(d.gradient.v.flat().every(x=>x===0));assert.equal(d.gradient.c,-1);
});
test('maximum accepted values remain finite throughout forward and diagnostic reductions',()=>{
  const q={x:Array(6).fill([1000,1000]),w:[[1000,1000],[1000,1000]],b:[[1000,1000]],v:[[1000],[1000]],c:1000,y:Array(6).fill([-1000]),reduction:'sum'},r=M.forward(q);
  assert(Number.isFinite(r.loss));for(const key of ['w','b','v'])assert(r.gradient[key].flat().every(Number.isFinite));const d=M.diagnose(r,'axis-keep');assert(d.data.flat().every(x=>x===0));
});
test('broadcast rule handles rank, leading singleton, scalar and incompatible axes',()=>{
  assert.deepEqual(M.broadcastShape([3,2],[2]),[3,2]);assert.deepEqual(M.broadcastShape([2,2],[2,1]),[2,2]);assert.deepEqual(M.broadcastShape([3,1],[3]),[3,3]);assert.deepEqual(M.broadcastShape([2,4,3],[3]),[2,4,3]);assert.deepEqual(M.broadcastShape([],[]),[]);
  assert.throws(()=>M.broadcastShape([3,2],[2,1]),/广播失败/);for(const s of [[0],[-1],[1.5],[NaN]])assert.throws(()=>M.broadcastShape([2],s));
});
test('axis reductions are verified against independent scalar sums with and without keepdims',()=>{
  const a=[[2.5,.5],[0,1.5],[2.5,0]];
  for(const op of ['mean','sum']){const den0=op==='mean'?3:1,den1=op==='mean'?2:1;for(const keep of [false,true]){const r=M.reduction(a,0,op,keep),s=M.reduction(a,1,op,keep);assert.deepEqual(r.values,[(2.5+0+2.5)/den0,(.5+1.5+0)/den0]);assert.deepEqual(s.values,[(2.5+.5)/den1,(0+1.5)/den1,(2.5+0)/den1]);assert.deepEqual(r.shape,keep?[1,2]:[2]);assert.deepEqual(s.shape,keep?[3,1]:[3]);}}
  for(const a of [[],[[]],[[1],[1,2]],[[NaN]],[[Infinity]]])assert.throws(()=>M.reduction(a,0,'mean',true));assert.throws(()=>M.reduction([[1]],2,'mean',true));assert.throws(()=>M.reduction([[1]],0,'median',true));assert.throws(()=>M.reduction([[1]],0,'mean','true'));assert.throws(()=>M.reduction([[1e308,1e308]],1,'sum',true),/有限/);
});
test('bias column rejects B3, silently changes B2 semantics, and expands B1 into fictitious rows',()=>{
  const r=M.forward(numeric);assert.throws(()=>M.diagnose(r,'bias-column'),/广播失败/);assert.deepEqual(M.diagnose(r,'bias-row').data,r.z);
  const two=M.forward({...numeric,x:numeric.x.slice(0,2),y:numeric.y.slice(0,2)}),wrong=M.diagnose(two,'bias-column');assert.deepEqual(wrong.shape,[2,2]);assert.deepEqual(wrong.data,[[2.5,1.5],[-1,1.5]]);assert.notDeepEqual(wrong.data,two.z);assert.equal(wrong.correct,false);
  const one=M.diagnose(M.forward({...numeric,x:[[1,2]],y:[[2]]}),'bias-column');assert.deepEqual(one.shape,[2,2]);assert.deepEqual(one.data,[[2.5,1.5],[1.5,.5]]);
});
test('flat targets produce actual all-pairs loss with only the diagonal belonging to task',()=>{
  for(const reduction of ['mean','sum']){const r=M.forward({...numeric,reduction}),d=M.diagnose(r,'target-flat');assert.deepEqual(d.shape,[3,3]);assert.deepEqual(d.data,[[3.78125,16.53125,1.53125],[5.28125,.03125,9.03125],[5.28125,19.53125,2.53125]]);let total=0;for(const p of [4.75,-1.25,5.25])for(const y of [2,-1,3])total+=(p-y)*(p-y)/2;near(d.loss,total/(reduction==='mean'?9:1));r.losses.forEach((row,i)=>assert.equal(d.data[i][i],row[0]));assert.equal(d.correct,false);}
  const one=M.forward({...numeric,x:[[1,2]],y:[[2]]});near(M.diagnose(one,'target-flat').loss,one.loss);assert.equal(M.diagnose(one,'target-flat').correct,true);
});
test('axis drop rejects B3 but silently subtracts wrong statistics at B2; keepdims repairs it',()=>{
  const r=M.forward(numeric);assert.throws(()=>M.diagnose(r,'axis-flat'),/广播失败/);assert.deepEqual(M.diagnose(r,'axis-keep').data,[[1,-1],[-.75,.75],[1.25,-1.25]]);
  const two=M.forward({...numeric,x:numeric.x.slice(0,2),y:numeric.y.slice(0,2)});assert.deepEqual(M.diagnose(two,'axis-flat').data,[[1,-.25],[-1.5,.75]]);assert.equal(M.diagnose(two,'axis-flat').correct,false);assert.deepEqual(M.diagnose(two,'axis-keep').data,[[1,-1],[-.75,.75]]);
  const one=M.forward({...numeric,x:[[1,2]],y:[[2]]});assert.deepEqual(M.diagnose(one,'axis-flat').data,M.diagnose(one,'axis-keep').data);assert.throws(()=>M.diagnose(one,'unknown'));
});
const html=fs.readFileSync(path.join(__dirname,'../batch-tensors.html'),'utf8'),script=fs.readFileSync(path.join(__dirname,'../assets/batch-tensors.js'),'utf8');
// Minimal native-DOM contract fixture. It executes production event handlers and renderer.
// It does not claim layout, accessibility-tree or real browser coverage.
function mount(){
  class Element{
    constructor(tag='div'){this.tagName=tag;this.children=[];this.value='';this.hidden=false;this.disabled=false;this.className='';this.listeners={};this._text='';}
    set textContent(s){this._text=String(s);this.children=[];} get textContent(){return this._text+this.children.map(x=>x.textContent).join('');}
    append(...children){this.children.push(...children);} replaceChildren(...children){this._text='';this.children=[...children];}
    addEventListener(type,fn){this.listeners[type]=fn;}setAttribute(key,value){this[key]=value;}
    fire(type){assert(this.listeners[type],`missing ${type} handler`);if(type==='click'&&this.disabled)return;this.listeners[type]({target:this,preventDefault(){}});}
  }
  const nodes={};for(const [,tag,attrs]of html.matchAll(/<([\w-]+)\b([^>]*\bid="[^"]+"[^>]*)>/g)){const id=attrs.match(/\bid="([^"]+)"/)[1],e=new Element(tag);e.value=attrs.match(/\bvalue="([^"]*)"/)?.[1]||'';e.hidden=/(?:^|\s)hidden(?:\s|$)/.test(attrs);e.disabled=/(?:^|\s)disabled(?:\s|$)/.test(attrs);nodes[id]=e;}
  for(const [,id,body]of html.matchAll(/<textarea[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/textarea>/g))nodes[id].value=body;
  for(const [,attrs,body]of html.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/g)){const id=attrs.match(/id="([^"]+)"/)?.[1];if(nodes[id])nodes[id].value=body.match(/<option[^>]*value="([^"]*)"/)?.[1]||'';}
  const document={getElementById:id=>nodes[id]||null,createElement:tag=>new Element(tag)};vm.runInNewContext(script,{document});return id=>nodes[id];
}
const descendants=e=>[e,...e.children.flatMap(descendants)];
const cellRows=e=>e.children[0].children.find(e=>e.tagName==='tbody').children.map(row=>row.children.map(cell=>cell.textContent));
test('DOM next reveals exactly one stage and full matches repeated next including computed cells',()=>{
  const a=mount(),b=mount();assert(a('btResults').hidden);assert(a('btFaultRun').disabled);
  for(let n=1;n<=5;n++){a('btNext').fire('click');assert.equal(a('btError').textContent,'');assert.match(a('btStatus').textContent,new RegExp('^'+n+'/5'));for(let k=1;k<=5;k++)assert.equal(a('btStage'+k).hidden,n<k);assert.equal(a('btFaultRun').disabled,n<5);}
  assert(a('btNext').disabled);b('btRun').fire('click');for(const id of ['btPGrid','btZGrid','btHGrid','btOutputs','btLosses','btGradW','btGradientRows','btGradientNote'])assert.equal(a(id).textContent,b(id).textContent);
  assert.deepEqual(cellRows(a('btPGrid')),[['1','2','1'],['2','-0.5','2'],['3','2','-2']]);assert.deepEqual(cellRows(a('btOutputs')).map(row=>row[2]),['4.75','-1.25','5.25']);
  assert.match(a('btReductionReadout').textContent,/2\.11458333/);assert.match(a('btGradientRows').textContent,/1\.58333333/);
});
test('DOM sample and hidden selection highlight matching row/column and scalar trace',()=>{
  const $=mount();$('btRun').fire('click');$('btSample').value='1';$('btSample').fire('change');$('btHidden').value='1';$('btHidden').fire('change');
  assert.match($('btDot').textContent,/P\[2,2\].*= 2/);assert.match($('btSingleHidden').textContent,/= 1\.5/);assert.match($('btSingleOutput').textContent,/= -1\.25/);
  assert.equal(descendants($('btXGrid')).filter(e=>e.className==='bt-row').length,2);assert.equal(descendants($('btWGrid')).filter(e=>e.className==='bt-col').length,2);const cells=descendants($('btPGrid')).filter(e=>e.className==='bt-active');assert.equal(cells.length,1);assert.equal(cells[0].textContent,'2');assert.equal($('btStage5').hidden,false);
});
test('DOM every model/reduction edit immediately invalidates results, gradients and diagnostics',()=>{
  for(const id of ['btX','btW','btB','btV','btC','btY','btReduction']){const $=mount();$('btRun').fire('click');$('btFaultRun').fire('click');assert.equal($('btFaultResult').hidden,false);$(id).fire(id==='btReduction'?'change':'input');assert($('btResults').hidden);assert($('btFaultResult').hidden);assert($('btFaultRun').disabled);assert.match($('btStatus').textContent,/^0\/5/);assert.equal($('btNext').disabled,false);for(let n=1;n<=5;n++)assert($('btStage'+n).hidden);}
});
test('DOM bad input cannot expose stale output and correction requires a fresh calculation',()=>{
  for(const raw of ['','NaN','1,2\n3','1,,2','1e-400,2','1001,2']){const $=mount();$('btRun').fire('click');$('btX').value=raw;$('btX').fire('input');$('btRun').fire('click');assert($('btResults').hidden);assert($('btFaultResult').hidden);assert($('btError').textContent);$('btX').value=M.DEFAULTS.x;$('btX').fire('input');assert($('btResults').hidden);$('btNext').fire('click');assert.equal($('btError').textContent,'');assert.equal($('btStage1').hidden,false);assert.equal($('btStage2').hidden,true);}
});
test('DOM sum recomputation keeps forward equal and changes gradients from same new state',()=>{
  const $=mount();$('btRun').fire('click');const before=$('btPGrid').textContent;
  const caption=()=>$('btGradientRows').children[0].children.find(e=>e.tagName==='caption').textContent;
  assert.match(caption(),/mean的δ已包含1\/B，不得再次平均/);assert.doesNotMatch(caption(),/sum的δ/);
  $('btReduction').value='sum';$('btReduction').fire('change');assert($('btResults').hidden);$('btRun').fire('click');
  assert.equal($('btPGrid').textContent,before);assert.match($('btReductionReadout').textContent,/L_sum = 6\.34375/);assert.match($('btGradientRows').textContent,/4\.75/);assert.match($('btGradientNote').textContent,/当前归约为sum/);
  assert.match(caption(),/sum的δ未除以B，共享贡献直接求和/);assert.doesNotMatch(caption(),/mean的δ|已包含1\/B/);
  $('btReduction').value='mean';$('btReduction').fire('change');assert($('btResults').hidden);$('btRun').fire('click');
  assert.match(caption(),/mean的δ已包含1\/B，不得再次平均/);assert.doesNotMatch(caption(),/sum的δ/);assert.match($('btReductionReadout').textContent,/L_mean = 2\.11458333/);assert.match($('btGradientRows').textContent,/1\.58333333/);
});
test('DOM fault switch clears old fault; invalid shape gives no result; two-row case reports wrong semantics',()=>{
  const $=mount();$('btRun').fire('click');$('btFaultRun').fire('click');assert.equal($('btFaultResult').hidden,false);
  for(const mode of ['bias-column','axis-flat']){$('btFaultMode').value=mode;$('btFaultMode').fire('change');assert($('btFaultResult').hidden);$('btFaultRun').fire('click');assert($('btFaultResult').hidden);assert.match($('btFaultError').textContent,/广播失败/);}
  $('btTwo').fire('click');assert($('btResults').hidden);$('btRun').fire('click');assert.equal($('btSample').children.length,2);$('btFaultMode').value='bias-column';$('btFaultMode').fire('change');$('btFaultRun').fire('click');assert.equal($('btFaultError').textContent,'');assert.equal($('btFaultResult').hidden,false);assert.match($('btFaultMessage').textContent,/语义错误/);assert.deepEqual(cellRows($('btFaultGrid')),[['1','2.5','1.5'],['2','-1','1.5']]);
  $('btFaultMode').value='axis-flat';$('btFaultMode').fire('change');$('btFaultRun').fire('click');assert.match($('btFaultMessage').textContent,/样本统计量当成了列统计量/);$('btFaultMode').value='axis-keep';$('btFaultMode').fire('change');$('btFaultRun').fire('click');assert.deepEqual(cellRows($('btFaultGrid')),[['1','1','-1'],['2','-0.75','0.75']]);
});
test('DOM flat labels show every cross-sample pair and independently expected wrong mean',()=>{
  const $=mount();$('btRun').fire('click');$('btFaultMode').value='target-flat';$('btFaultMode').fire('change');$('btFaultRun').fire('click');assert.match($('btFaultMessage').textContent,/7\.05902778/);assert.match($('btFaultMessage').textContent,/2\.11458333/);assert.equal(cellRows($('btFaultGrid')).length,3);assert.deepEqual(cellRows($('btFaultGrid'))[0],['1','3.78125','16.53125','1.53125']);
});
test('DOM zero preset calculates zeros, reset restores defaults without exposing old results',()=>{
  const $=mount();$('btZero').fire('click');$('btRun').fire('click');assert.equal($('btError').textContent,'');assert.match($('btReductionReadout').textContent,/L_mean = 0/);assert(cellRows($('btOutputs')).every(row=>row[2]==='0'));assert.doesNotMatch($('btGradientRows').textContent,/NaN|Infinity/);$('btReset').fire('click');assert.equal($('btX').value,M.DEFAULTS.x);assert.equal($('btY').value,M.DEFAULTS.y);assert.equal($('btC').value,'0.25');assert($('btResults').hidden);assert($('btFaultResult').hidden);assert($('btFaultRun').disabled);$('btRun').fire('click');assert.match($('btReductionReadout').textContent,/2\.11458333/);
});
test('ten quiz contracts use independently known answers and common number grader rejects empty/nonfinite/wrong',()=>{
  const expected={1:3*2,2:2*2+2+2+1,3:-1+.5,4:0*2+1.5*-1+.25,5:(-.25)**2/2,6:(3.78125+.03125+2.53125)/3,7:11/12-1/12+3/4,9:3*3};
  for(const [id,answer]of Object.entries(expected)){const attrs=html.match(new RegExp('<form[^>]*id="bt-q'+id+'"[^>]*>'))[0],actual=Number(attrs.match(/data-answer="([^"]+)"/)[1]);near(actual,answer);assert.equal(Lesson.checkNumber(String(answer),actual,1e-5,0).correct,true);for(const raw of ['',' ','NaN','Infinity',String(answer+1)])assert.equal(Lesson.checkNumber(raw,actual,1e-5,0).correct,false);}
  for(const [q,answer]of [[8,'row'],[10,'weighted']])assert.match(html,new RegExp('id="bt-q'+q+'" data-answer="'+answer+'"'));
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);assert.equal((html.match(/class="quiz /g)||[]).length,10);
});
console.log(`${checks} batch tensors core and event-driven DOM checks passed; browser layout is not covered.`);
