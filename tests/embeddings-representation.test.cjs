'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const M=require('../assets/embeddings-representation.js'),Lesson=require('../assets/lesson.js');
const clone=x=>JSON.parse(JSON.stringify(x)),near=(a,b,t=1e-9)=>assert.ok(Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),`${a} != ${b}`);
let checks=0;function test(name,fn){fn();checks++;console.log('✓ '+name);}
// Independent direct two-candidate softmax reference. Moderate values avoid overflow;
// this reference does not call production dot, softplus, report or gradients.
function reference(e,rows,c={tau:.5,lambda:.02}) {
  const losses=rows.map(([a,p,n])=>{const positive=e[a][0]*e[p][0]+e[a][1]*e[p][1],negative=e[a][0]*e[n][0]+e[a][1]*e[n][1];return -Math.log(Math.exp(positive/c.tau)/(Math.exp(positive/c.tau)+Math.exp(negative/c.tau)));});
  return losses.reduce((a,b)=>a+b,0)/rows.length+c.lambda*e.reduce((s,r)=>s+r[0]*r[0]+r[1]*r[1],0)/32;
}
const R=[[0,2,1],[2,4,3],[4,6,5],[6,0,7],[1,3,0],[3,5,2],[5,7,4],[7,1,6]],V=[[0,4,3],[4,0,7],[2,6,5],[6,2,1],[1,5,4],[5,1,0],[3,7,6],[7,3,2]];
test('公开数据身份、8×2参数及训练/留出无向正边独立检查',()=>{
  assert.deepEqual(M.TRAIN,R);assert.deepEqual(M.HOLDOUT,V);assert.equal(M.INITIAL.flat().length,16);assert.equal(M.ITEMS.length,8);
  const edge=([a,p])=>[a,p].sort().join('-'),train=new Set(R.map(edge));assert.equal(train.size,8);for(const t of V)assert(!train.has(edge(t)));
  for(const rows of [R,V])for(const [a,p,n]of rows){assert.equal(a%2,p%2);assert.notEqual(a%2,n%2);assert.equal(new Set([a,p,n]).size,3);}
  assert(Object.isFrozen(M.INITIAL)&&Object.isFrozen(M.INITIAL[0])&&Object.isFrozen(M.ITEMS[0]));
});
test('点积、范数归一余弦、距离与零向量分开；极小非零向量保留方向',()=>{
  near(M.dot([1,2],[2,4]),10);near(M.cosine([1,2],[2,4]),1);near(M.distance([1,2],[2,4]),Math.sqrt(5));
  assert.equal(M.cosine([0,0],[1,2]),null);assert.equal(M.cosine([0,0],[0,0]),null);near(M.dot([0,0],[1,2]),0);
  near(M.cosine([1e-100,0],[1e-100,0]),1);near(M.cosine([1,0],[-1,0]),-1);near(M.cosine([1,0],[0,1]),0);
  assert.throws(()=>M.dot([1],[2,3]));assert.throws(()=>M.cosine([NaN,0],[1,1]));
});
test('默认目标由独立二候选softmax复算；T1分数、概率及单条损失一致',()=>{
  const x=M.gradients(M.INITIAL),r=x.pairs[0];near(x.loss,reference(M.INITIAL,R));near(x.loss,2.011616637146472);near(x.data,2.006916637146472);near(x.regularization,.0047);
  near(r.positive,-.09);near(r.negative,.92);near(r.gap,-1.01);near(r.z,2.02);near(r.probability,1/(1+Math.exp(2.02)));near(r.loss,-Math.log(r.probability));
  near(M.report(M.INITIAL,V).mean,reference(M.INITIAL,V,{tau:.5,lambda:0}));assert.equal(M.report(M.INITIAL,V).wins,2);
});
test('独立N1手算梯度与同步更新包含a/p/n全部三行，空余行不更新',()=>{
  const e=M.INITIAL.map(()=>[0,0]);e[0]=[1,0];e[1]=[1,0];e[2]=[0,1];const c={eta:.1,tau:1,lambda:0},q=1/(1+Math.E),g=M.gradients(e,c,[[0,1,2]]);
  near(g.loss,Math.log(1+1/Math.E));near(g.gradient[0][0],-q);near(g.gradient[0][1],q);near(g.gradient[1][0],-q);near(g.gradient[1][1],0);near(g.gradient[2][0],q);near(g.gradient[2][1],0);assert(g.gradient.slice(3).flat().every(x=>x===0));
  near(e[1][0]-.1*g.gradient[1][0],1.0268941421369995);
});
test('三元组重复和乱序保持mean；同一行角色贡献累加，正则分母固定16',()=>{
  const a=M.gradients(M.INITIAL,{lambda:0}),b=M.gradients(M.INITIAL,{lambda:0},[...R,...R]),c=M.gradients(M.INITIAL,{lambda:0},[...R].reverse()),reg=M.gradients(M.INITIAL,{lambda:.8});
  near(a.loss,b.loss);for(let i=0;i<8;i++)for(let j=0;j<2;j++){near(a.gradient[i][j],b.gradient[i][j]);near(a.gradient[i][j],c.gradient[i][j]);near(reg.gradient[i][j]-a.gradient[i][j],.8*M.INITIAL[i][j]/16);}
  const sum=M.INITIAL.map(()=>[0,0]);for(const r of R){const g=M.gradients(M.INITIAL,{lambda:0},[r]).gradient;g.forEach((row,i)=>row.forEach((v,j)=>sum[i][j]+=v/8));}sum.forEach((r,i)=>r.forEach((v,j)=>near(v,a.gradient[i][j])));
});
test('80组参数/温度/正则上全部16个解析梯度通过独立目标中心差分',()=>{
  const h=1e-5;for(let k=0;k<80;k++){const e=Array.from({length:8},(_,i)=>[Math.sin(k*.13+i)*.8,Math.cos(k*.17-i)*.9]),c={tau:.2+(k%9)*.18,lambda:(k%5)*.05};
    const g=M.gradients(e,c).gradient;for(let i=0;i<8;i++)for(let j=0;j<2;j++){const hi=clone(e),lo=clone(e);hi[i][j]+=h;lo[i][j]-=h;near(g[i][j],(reference(hi,R,c)-reference(lo,R,c))/(2*h),2e-8);}}
});
test('生产数值前向差分是独立路径，并核对交换正负故障的梯度',()=>{
  for(const fault of ['none','swapped']){const c={tau:.7,lambda:.1,fault},a=M.gradients(M.INITIAL,c).gradient,b=M.finiteDifference(M.INITIAL,c);a.forEach((r,i)=>r.forEach((v,j)=>near(v,b[i][j],2e-8)));}
  const c={tau:.5,lambda:.02},a=M.finiteDifference(M.INITIAL,c);a.flat().forEach(Number.isFinite);assert.throws(()=>M.finiteDifference(M.INITIAL,c,0));
});
test('真实第1步用独立差分参考同步改16参数，留出不参与梯度',()=>{
  const s=M.initialize(),before=clone(s.model),h=1e-5,expected=before.map((r,i)=>r.map((v,j)=>{const hi=clone(before),lo=clone(before);hi[i][j]+=h;lo[i][j]-=h;return v-.6*(reference(hi,R)-reference(lo,R))/(2*h);}));M.advance(s);
  s.model.forEach((r,i)=>r.forEach((v,j)=>near(v,expected[i][j],2e-8)));assert.deepEqual(s.last.before,before);assert.deepEqual(s.last.after,s.model);near(s.history.at(-1).objective.loss,1.3184126656323427);near(s.history.at(-1).holdout.mean,.9969714900752122);assert.equal(s.steps,1);assert.deepEqual(M.INITIAL, before);
});
test('50步与1+49步相同，起点对照不变；公开留出从2/8到8/8且邻居实际改变',()=>{
  const s=M.initialize(),t=M.initialize(),init=clone(s.initial);M.advance(s,50);M.advance(t,1);M.advance(t,49);assert.deepEqual(s.model,t.model);assert.deepEqual(s.initial,init);assert.equal(s.steps,50);
  near(s.history.at(-1).objective.loss,.011993896194402921);near(s.history.at(-1).holdout.mean,.005331883170284442);assert.equal(s.history.at(-1).holdout.wins,8);assert.equal(s.history.at(-1).holdout.total,8);assert.deepEqual(M.neighbors(M.INITIAL,0).slice(0,1).map(r=>r.id),['B']);assert.deepEqual(M.neighbors(s.model,0).slice(0,3).map(r=>r.id),['E','C','G']);
});
test('全零坍缩真实梯度与完整更新不变，8条全并列，余弦全未定义',()=>{
  const z=M.INITIAL.map(()=>[0,0]),s=M.initialize(z);assert(M.gradients(z).gradient.flat().every(x=>x===0));M.advance(s,1);assert.deepEqual(s.model,z);near(s.history.at(-1).objective.loss,Math.log(2));assert.equal(s.history.at(-1).holdout.wins,0);assert.equal(s.history.at(-1).holdout.ties,8);assert(M.neighbors(z,0,'cosine').every(r=>r.score===null));
});
test('真实错标签优化下降，而正确标签审计与固定留出受损',()=>{
  const s=M.initialize(M.INITIAL,{fault:'swapped'}),start=s.history[0];M.advance(s,50);const r=s.history.at(-1);assert(r.objective.loss<start.objective.loss);near(r.objective.loss,.021377285102832294);near(r.train.mean,4.629954563101124);near(r.holdout.mean,2.660999298113131);assert(r.train.mean>start.train.mean);assert(r.holdout.mean>start.holdout.mean);assert.equal(r.train.wins,0);
});
test('尺度反例实际改变分数排序；统一放大降低无正则损失但不增加角度信息',()=>{
  const r=M.scaleExample();near(r.rows[0].dot,.8);near(r.rows[1].dot,2);assert(r.rows[0].cosine>r.rows[1].cosine);near(r.rows[1].cosine,2/Math.sqrt(13));near(r.before,Math.log1p(Math.exp(-1)));near(r.after,Math.log1p(Math.exp(-4)));assert(r.after<r.before);
  const a=[1,0],b=[.8,.6],twice=b.map(v=>2*v);near(M.cosine(a,b),M.cosine(a,twice));near(M.dot(a,twice),2*M.dot(a,b));
});
test('统一旋转保留所有两两点积/余弦/距离及训练目标；平移不保点积',()=>{
  const r=M.rotationCheck(M.INITIAL);near(r.before,r.after);near(r.maxDotError,0);for(let i=0;i<8;i++)for(let j=0;j<8;j++){near(M.cosine(M.INITIAL[i],M.INITIAL[j]),M.cosine(r.rotated[i],r.rotated[j]));near(M.distance(M.INITIAL[i],M.INITIAL[j]),M.distance(r.rotated[i],r.rotated[j]));}
  assert.notEqual(M.dot([1,0],[0,1]),M.dot([2,1],[1,2]));
});
test('邻居排除自身、固定7候选、按ID解并列并把未定义余弦放后；观察不改模型',()=>{
  const e=M.INITIAL.map(()=>[1,0]),before=clone(e);e[2]=[0,0];assert.deepEqual(M.neighbors(e,0,'cosine').map(r=>r.id),['B','D','E','F','G','H','C']);const n=M.neighbors(before,7,'dot');assert.equal(n.length,7);assert(!n.some(r=>r.id==='H'));assert.deepEqual(n.map(r=>r.id),['A','B','C','D','E','F','G']);assert.deepEqual(before,M.INITIAL.map(()=>[1,0]));assert.throws(()=>M.neighbors(e,8));assert.throws(()=>M.neighbors(e,0,'l2'));
});
test('输入拒绝空值、非数、下溢、非法shape/三元组与越界；合法零/负/小数/科学计数',()=>{
  for(const x of ['', ' ', 'NaN','Infinity','1e309','1e-400','0x10',true,null,{},[]])assert.throws(()=>M.number(x,'x',-20,20));for(const x of [21,-21])assert.throws(()=>M.number(x,'x',-20,20));
  near(M.number('-0','x',-20,20),0);near(M.number('1e-5','x',-20,20),.00001);near(M.number('-.5','x',-20,20),-.5);
  for(const m of [[],[[]],M.INITIAL.slice(0,7),[...M.INITIAL.slice(0,7),[1]],M.INITIAL.map(()=>[null,0])])assert.throws(()=>M.initialize(m));assert.throws(()=>M.initialize(M.INITIAL.map(()=>[1e-101,0])));assert.throws(()=>M.initialize(M.INITIAL.map(()=>[20.1,0])));
  for(const c of [{eta:0},{tau:0},{lambda:-1},{fault:'bad'},{extra:1}])assert.throws(()=>M.config(c));
  for(const r of [[],[[0,0,1]],[[0,1,8]],[[0,1]],[[0,1,2.5]]])assert.throws(()=>M.gradients(M.INITIAL,{},r));
  assert.equal(M.initialize(M.INITIAL.map(()=>[1e-100,0])).steps,0);
});
test('极端分数稳定计算不产生exp溢出，步数预算原子拒绝并保留完整参数',()=>{
  const e=M.INITIAL.map((_,i)=>i%2?[20,20]:[-20,-20]),r=M.gradients(e,{tau:.1});assert(Number.isFinite(r.loss));assert(r.gradient.flat().every(Number.isFinite));assert(Number.isFinite(M.softplus(100000)));near(M.softplus(-100000),0);
  const s=M.initialize();for(let i=0;i<10;i++)M.advance(s,100);assert.equal(s.steps,1000);const before=clone(s);assert.throws(()=>M.advance(s,1),/1000/);assert.deepEqual(s,before);assert.throws(()=>M.advance(s,101));assert.throws(()=>M.advance(s,0));
});
test('数值候选超过安全范围时不部分写回模型、last或history',()=>{
  const e=M.INITIAL.map((_,i)=>i%2?[20,20]:[-20,-20]),s=M.initialize(e,{eta:2,tau:.1,lambda:0,fault:'swapped'}),before=clone(s);M.advance(s,1);assert.equal(s.steps,0);assert.deepEqual(s.model,before.model);assert.equal(s.last,null);assert.equal(s.history.length,1);assert.match(s.failure,/拒绝候选更新/);
});
test('真实实验状态：编辑立即失效、失败应用保护有效模型、恢复与快照隔离',()=>{
  const e=M.createExperiment();e.step(1);const saved=e.snapshot();e.invalidate();assert.equal(e.snapshot().ready,false);assert.throws(()=>e.step());assert.throws(()=>e.check());assert.throws(()=>e.apply(M.INITIAL,{tau:0}));assert.deepEqual(e.snapshot().model,saved.model);assert.equal(e.snapshot().ready,false);e.restore();assert.equal(e.snapshot().steps,1);e.step();assert.equal(e.snapshot().steps,2);
  const out=e.snapshot();out.model[0][0]=100;assert.notEqual(e.snapshot().model[0][0],100);e.apply(M.INITIAL,M.DEFAULTS);assert.equal(e.snapshot().steps,0);
});
const html=fs.readFileSync(path.join(__dirname,'../embeddings-representation.html'),'utf8'),source=fs.readFileSync(path.join(__dirname,'../assets/embeddings-representation.js'),'utf8');
function harness(){const nodes={};class E{constructor(tag='div'){this.tagName=tag;this.children=[];this.attrs={};this.listeners={};this.value='';this.hidden=false;this.disabled=false;this._text='';}set id(v){this._id=v;nodes[v]=this;}get id(){return this._id;}set textContent(x){this._text=String(x);this.children=[];}get textContent(){return this._text+this.children.map(x=>x.textContent).join(' ');}append(...c){this.children.push(...c);}replaceChildren(...c){this.children=c;this._text='';}setAttribute(k,v){this.attrs[k]=String(v);}addEventListener(k,fn){(this.listeners[k]??=[]).push(fn);}fire(k,extra={}){if(this.disabled&&k==='click')return;for(const fn of this.listeners[k]||[])fn({target:this,preventDefault(){},...extra});}querySelectorAll(tag){const out=[];const walk=e=>{for(const c of e.children){if(c.tagName===tag)out.push(c);walk(c);}};walk(this);return out;}focus(){this.focused=true;}}
  for(const [,tag,attrs,id]of html.matchAll(/<([\w-]+)\b([^>]*\bid="([^"]+)"[^>]*)>/g)){const e=new E(tag);e.id=id;e.value=(attrs.match(/value="([^"]*)"/)||[])[1]||'';e.hidden=/\bhidden(?:\s|$)/.test(attrs);}
  for(const [,attrs,body]of html.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/g)){const id=attrs.match(/id="([^"]+)"/)[1],v=(body.match(/<option\b[^>]*value="([^"]+)"/)||[])[1];if(v!==undefined)nodes[id].value=v;}
  const c={document:{getElementById:id=>{assert(nodes[id],'missing UI ID '+id);return nodes[id];},createElement:t=>new E(t),createElementNS:(_,t)=>new E(t)}};c.globalThis=c;vm.runInNewContext(source,c);return {n:nodes,api:c.EmbeddingLab,click:id=>nodes[id].fire('click'),change(id,v,event='input'){nodes[id].value=String(v);nodes[id].fire(event);}};
}
test('真实UI四阶段仅揭示不训练；1步与50步真实改表，记录和留出绑定',()=>{
  const h=harness(),n=h.n;assert.equal(n.emResults.hidden,false);assert.equal(n.emStages.hidden,true);for(let i=1;i<=4;i++){h.click('emNext');for(let j=1;j<=4;j++)assert.equal(n['emS'+j].hidden,j>i);}assert.match(n.emScores.textContent,/s\+=-0.09.*s−=0.92.*gap=-1.01/);assert.match(n.emStatus.textContent,/第 0\/1000/);h.click('emStep');assert.match(n.emStatus.textContent,/第 1\/1000/);near(Number(n.em_A_0.value),.6077275255765285);assert.match(n.emMetrics.textContent,/1.3184127/);assert.equal(n.emHoldout.children[0].children[1].children.length,8);h.click('emReset');h.click('emMany');assert.match(n.emStatus.textContent,/第 50\/1000/);assert.match(n.emMetrics.textContent,/严格胜出 8\/8/);
});
test('真实UI编辑/非法应用隐藏全部旧结果并禁训练，撤销草稿保留有效模型和步数',()=>{
  const h=harness(),n=h.n;h.click('emStep');const saved=n.em_A_0.value;h.click('emCheck');assert(n.emCheckResult.children.length);h.change('em_A_0','');assert.equal(n.emResults.hidden,true);assert.equal(n.emStep.disabled,true);assert.equal(n.emCheckResult.children.length,0);h.click('emApply');assert.match(n.emError.textContent,/不能为空/);assert.equal(n.emResults.hidden,true);h.click('emRestore');assert.equal(n.em_A_0.value,saved);assert.match(n.emStatus.textContent,/第 1\/1000/);assert.equal(n.emResults.hidden,false);
  h.change('emTau','0');h.click('emApply');assert.equal(n.emResults.hidden,true);assert.match(n.emError.textContent,/范围/);h.click('emReset');assert.equal(n.emError.textContent,'');
});
test('真实UI全零/错标签/尺度/旋转均实际计算，重置清除诊断',()=>{
  const h=harness(),n=h.n;h.click('emCollapse');assert.match(n.emStatus.textContent,/第 1\/1000/);assert.match(n.emMetrics.textContent,/并列 8\/8/);h.change('emMetric','cosine','change');assert.match(n.emNeighbors.textContent,/未定义/);h.click('emSwap');assert.match(n.emMetrics.textContent,/4.6299546/);assert.match(n.emStatus.textContent,/第 50\/1000/);h.click('emScale');assert.match(n.emDiagnostic.textContent,/0.3132617.*0.0181499/);h.click('emRotate');assert.match(n.emDiagnostic.textContent,/点积最大差 0/);h.click('emReset');assert.equal(n.emDiagnostic.textContent,'');
});
test('真实UI圆点方向键移动重新计算且不计梯度更新，观察分数切换保留训练状态',()=>{
  const h=harness(),n=h.n;h.click('emStep');const old=Number(n.em_A_0.value),orthogonal=Number(n.em_A_1.value);h.change('emMetric','cosine','change');assert.match(n.emStatus.textContent,/第 1\/1000/);n.emMap.querySelectorAll('circle')[0].fire('keydown',{key:'ArrowRight',shiftKey:false});assert.equal(Number(n.em_A_0.value),old+.1);assert.equal(Number(n.em_A_1.value),orthogonal);assert.match(n.emStatus.textContent,/第 0\/1000/);assert.equal(n.emResults.hidden,false);assert(n.emMap.querySelectorAll('circle')[0].focused);
});
test('二维图等比例呈现正交向量，点选 C 核对三条共享梯度路径',()=>{
  const h=harness(),n=h.n;
  for(const [id,x] of [['A_0',1],['A_1',1],['C_0',1],['C_1',-1]])h.change('em_'+id,String(x));
  h.click('emApply');
  n.emPeer.value='2';
  n.emPeer.fire('change');
  const points=n.emMap.querySelectorAll('circle');
  const x=Number(points[0].attrs.cx)-300;
  const y=Number(points[0].attrs.cy)-202;
  near(x,-y);
  near(Number(points[2].attrs.cy)-202,x);
  assert.match(n.emAngle.textContent,/夹角 90°/);
  points[2].fire('click');
  assert.match(n.emGradientNote.textContent,/T1正例.*T2锚点.*T6负例/);
});
test('真实UI键盘移动只改目标轴，不量化合法极小正交坐标或训练后精度',()=>{
  const h=harness(),n=h.n;h.change('em_A_0','.9');h.change('em_A_1','1e-100');h.click('emApply');n.emMap.querySelectorAll('circle')[0].fire('keydown',{key:'ArrowRight',shiftKey:false});assert.equal(Number(n.em_A_0.value),1);assert.equal(Number(n.em_A_1.value),1e-100);
  h.click('emReset');h.click('emMany');const x=Number(n.em_C_0.value),y=Number(n.em_C_1.value);n.emMap.querySelectorAll('circle')[2].fire('keydown',{key:'ArrowUp',shiftKey:true});assert.equal(Number(n.em_C_0.value),x);assert.equal(Number(n.em_C_1.value),y+.5);assert.equal(n.emResults.hidden,false);
});
test('10道练习答案、空/非法/错误数值、唯一IDs、链接和本地脚本契约',()=>{
  const expected=[-1,10,1,'undefined',-1.01,Math.log1p(Math.exp(-1)),1+.1/(1+Math.E),.2,'invariant','limited'],forms=[...html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)];assert.equal(forms.length,10);forms.forEach(([,a],i)=>{const answer=a.match(/data-answer="([^"]+)"/)[1];if(typeof expected[i]==='number'){near(Number(answer),expected[i]);assert(Lesson.checkNumber(String(expected[i]),Number(answer),1e-5,0).correct);for(const bad of ['', 'NaN', 'Infinity',String(expected[i]+.5)])assert(!Lesson.checkNumber(bad,Number(answer),1e-5,0).correct);}else assert.equal(answer,expected[i]);});
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);assert.equal(ids.length,new Set(ids).size);for(const [,id]of html.matchAll(/<label\b[^>]*for="([^"]+)"/g))assert(ids.includes(id),id);for(const [,href]of html.matchAll(/href="([^"#?]+\.html)(?:#[^"]*)?"/g))if(!href.startsWith('https://'))assert(fs.existsSync(path.join(__dirname,'..',href)),href);
  assert.match(html,/data-chapter="B\.09"/);assert.match(html,/curriculum\.js\?v=[0-9a-f]{12}/);assert.match(html,/lesson\.js\?v=[0-9a-f]{12}/);assert.doesNotMatch(source,/fetch\(|localStorage|sessionStorage|Math\.random|setTimeout|setInterval/);assert(html.indexOf('assets/curriculum.js')<html.indexOf('assets/lesson.js'));assert(html.indexOf('assets/lesson.js')<html.indexOf('assets/embeddings-representation.js'));
});
console.log(checks+' embedding representation checks passed.');
