'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');const M=require('../assets/math-notation.js');let n=0;const test=(name,fn)=>{fn();n++;console.log('✓ '+name);};const near=(a,b,t=1e-10)=>assert.ok(Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),a+' != '+b);
test('fixed samples and default expression unfold independently',()=>{assert.deepEqual(M.ROWS,[{id:1,x:1,y:3},{id:2,x:2,y:5},{id:3,x:3,y:7}]);const r=M.regression();assert.deepEqual(r.rows.map(x=>x.prediction),[2,3,4]);assert.deepEqual(r.rows.map(x=>x.square),[1,4,9]);assert.equal(r.sum,14);near(r.mean,14/3);assert(Object.isFrozen(M.ROWS)&&Object.isFrozen(M.ROWS[0]));});
test('441 parameter pairs agree with expanded scalar quadratic',()=>{for(let w=-5;w<=5;w+=.5)for(let b=-5;b<=5;b+=.5){const r=M.regression(w,b),a=w-2,c=b-1;near(r.mean,(14/3)*a*a+4*a*c+c*c);r.rows.forEach((x,i)=>near(x.prediction,w*(i+1)+b));}assert.equal(M.regression(2,1).mean,0);});
test('default chain probability, log and NLL have independent references',()=>{const r=M.sequence();near(r.product,1/80);near(r.logSum,-Math.log(80));near(r.nll,Math.log(80));near(r.mean,Math.log(80)/3);near(r.ppl,80**(1/3));assert.equal(r.count,3);assert.equal(r.zero,false);assert.equal(r.underflow,false);r.rows.forEach(x=>near(Math.exp(x.log),x.p));});
test('repeated chain changes total but preserves per-item mean',()=>{const one=M.sequence(),fifty=M.sequence('.5,.25,.1',50);near(fifty.logSum,one.logSum*50);near(fifty.mean,one.mean);near(fifty.ppl,one.ppl);assert.equal(fifty.count,150);assert(fifty.product>0);});
test('positive underflow is distinct from explicit zero probability',()=>{const r=M.sequence('.5,.25,.1',5000);assert.equal(r.count,15000);assert.equal(r.product,0);assert.equal(r.underflow,true);assert.equal(r.zero,false);assert(Number.isFinite(r.logSum));near(r.logSum,-Math.log(80)*5000);const z=M.sequence('.5,0,.1');assert.equal(z.product,0);assert.equal(z.logSum,-Infinity);assert.equal(z.nll,Infinity);assert.equal(z.mean,Infinity);assert.equal(z.zero,true);assert.equal(z.underflow,false);});
test('subnormal multiplication stagnation is flagged even when nonzero',()=>{const r=M.sequence('.75',5000);assert(r.product>0);assert(r.logSum<Math.log(Number.MIN_VALUE));assert.equal(r.underflow,true);assert.equal(r.zero,false);near(r.logSum,5000*Math.log(.75));near(r.mean,-Math.log(.75));const sub=M.sequence('1e-160',2);assert(sub.product>0);assert.equal(sub.underflow,true);assert.equal(M.sequence('1e-300').underflow,false);});
test('different conditions need no shared normalization and endpoints stay explicit',()=>{assert.deepEqual(M.probabilities('0.5，0.25,0.1'),[.5,.25,.1]);assert.equal(M.sequence('1,1').product,1);near(M.sequence('1,1').nll,0);assert.equal(M.sequence('0').zero,true);const tiny=M.sequence('1e-300',1);near(tiny.logSum,-300*Math.log(10));near(tiny.mean,300*Math.log(10));});
test('invalid and empty inputs reject rather than quietly impute',()=>{for(const v of ['', ' ', 'NaN','Infinity','0x1',null,[],true])assert.throws(()=>M.regression(v,1));for(const v of ['',',','.5,','-0.1','.1,2','NaN','.5  .2','1e-400',Array(21).fill('.5').join(',')])assert.throws(()=>M.sequence(v));for(const r of ['',0,5001,1.5,Infinity,null])assert.throws(()=>M.sequence('.5',r));assert.throws(()=>M.regression(101,0));});
test('CommonJS and browser guard both expose the arithmetic',()=>{const ctx={};vm.runInNewContext(fs.readFileSync(require.resolve('../assets/math-notation.js'),'utf8'),ctx);near(ctx.MathNotation.regression().mean,14/3);assert.equal(ctx.MathNotation.sequence().count,3);});
test('ten public exercises agree with independent mathematical answers',()=>{const html=fs.readFileSync(require.resolve('../math-notation.html'),'utf8');const nums=[...html.matchAll(/class="quiz numeric-exercise"[^>]*data-answer="([^"]+)"/g)].map(m=>+m[1]);const expected=[1*3+1,(4-7)**2,1+4+9,(1+4+9)/3,Math.exp(0),Math.log(1),.5*.25*.1,-Math.log(.5)];assert.equal(nums.length,8);nums.forEach((x,i)=>near(x,expected[i]));assert.match(html,/id="mn-index-ex" data-answer="index"/);assert.match(html,/id="mn-chain-ex" data-answer="conditional"/);const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);assert.equal(ids.length,new Set(ids).size);});
const html=fs.readFileSync(require.resolve('../math-notation.html'),'utf8'),script=fs.readFileSync(require.resolve('../assets/math-notation.js'),'utf8');
// 仅覆盖本章使用的原生接口；实际浏览器布局由主 Agent 统一验收。
function mount(){
 class Element{constructor(tag='div'){this.tagName=tag;this.children=[];this.listeners={};this.value='';this.hidden=false;this.disabled=false;this._text='';}get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}set textContent(value){this._text=String(value);this.children=[];}append(...nodes){this.children.push(...nodes);}replaceChildren(...nodes){this._text='';this.children=nodes;}addEventListener(event,fn){this.listeners[event]=fn;}fire(event){if(event==='click'&&this.disabled)return;this.listeners[event]?.({type:event,target:this,preventDefault(){}});}}
 const nodes={};for(const [,tag,attrs]of html.matchAll(/<([\w-]+)\b([^>]*\bid="[^"]+"[^>]*)>/g)){const id=attrs.match(/\bid="([^"]+)"/)[1],element=new Element(tag);element.value=attrs.match(/\bvalue="([^"]*)"/)?.[1]||'';element.hidden=/(?:^|\s)hidden(?:\s|$)/.test(attrs);nodes[id]=element;}
 for(const [,attrs,body]of html.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/g)){const id=attrs.match(/\bid="([^"]+)"/)?.[1],first=body.match(/<option[^>]*value="([^"]*)"/);if(nodes[id]&&first)nodes[id].value=first[1];}
 const document={getElementById:id=>nodes[id]||null,createElement:tag=>new Element(tag)},context={document};context.globalThis=context;vm.runInNewContext(script,context);return {$:id=>nodes[id]};
}
const allHidden=$=>{for(let i=1;i<=4;i++)assert.equal($('mnPanel'+i).hidden,true);};
test('UI四步仅揭示当前面板，full等于四次单步且末步按钮停用',()=>{
 const a=mount().$,b=mount().$;allHidden(a);assert.match(a('mnStage').textContent,/^0\/4/);
 for(let step=1;step<=4;step++){a('mnNext').fire('click');assert.equal(a('mnError').textContent,'');assert.match(a('mnStage').textContent,new RegExp('^'+step+'/4'));for(let panel=1;panel<=4;panel++)assert.equal(a('mnPanel'+panel).hidden,panel>step);}
 assert.equal(a('mnNext').disabled,true);const final=a('mnStage').textContent;a('mnNext').fire('click');assert.equal(a('mnStage').textContent,final);b('mnRun').fire('click');for(const id of ['mnIndexRead','mnPredictions','mnErrors','mnSum'])assert.equal(a(id).textContent,b(id).textContent);assert.match(a('mnSum').textContent,/1 \+ 4 \+ 9 = 14/);assert.match(a('mnSum').textContent,/4\.666667 本²/);
});
test('UI修改w或b即隐藏旧结果，新值重新展开真实函数',()=>{
 for(const [id,value,expected]of [['mnW','2',0],['mnB','2',5]]){const {$}=mount();$('mnRun').fire('click');$(id).value=value;$(id).fire('input');allHidden($);assert.match($('mnStage').textContent,/^0\/4/);assert.equal($('mnNext').disabled,false);$('mnRun').fire('click');assert.equal($('mnError').textContent,'');assert.match($('mnSum').textContent,new RegExp('= '+expected+'；均值'));}
});
test('UI只换数学下标只刷新对应元素，不改变参数、预测表和总和',()=>{
 const {$}=mount();$('mnRun').fire('click');const sum=$('mnSum').textContent,predictions=$('mnPredictions').textContent,errors=$('mnErrors').textContent;
 $('mnIndex').value='2';$('mnIndex').fire('change');assert.match($('mnIndexRead').textContent,/x_2=2，y_2=5/);assert.match($('mnIndexRead').textContent,/JavaScript数组下标为1/);assert.equal($('mnSum').textContent,sum);assert.equal($('mnPredictions').textContent,predictions);assert.equal($('mnErrors').textContent,errors);assert.match($('mnStage').textContent,/^4\/4/);
});
test('UI非法函数新值拒绝并隐藏面板，恢复函数可重新计算',()=>{
 for(const [id,value]of [['mnW',''],['mnB','NaN'],['mnW','101']]){const {$}=mount();$('mnRun').fire('click');$(id).value=value;$(id).fire('input');$('mnRun').fire('click');allHidden($);assert.ok($('mnError').textContent);assert.match($('mnStage').textContent,/^0\/4/);$('mnReset').fire('click');assert.equal($('mnW').value,'1');assert.equal($('mnB').value,'1');assert.equal($('mnIndex').value,'1');assert.equal($('mnError').textContent,'');allHidden($);$('mnRun').fire('click');assert.match($('mnSum').textContent,/= 14；均值/);}
});
test('UI默认条件链显示独立手算乘积、总量和有效项平均',()=>{
 const {$}=mount();assert.equal($('mnSequenceResult').hidden,true);$('mnSequenceRun').fire('click');assert.equal($('mnSequenceResult').hidden,false);assert.equal($('mnSequenceError').textContent,'');
 assert.match($('mnLogSummary').textContent,/本轮3项 × 1轮 = 3项/);assert.match($('mnLogSummary').textContent,/直接连乘=0\.0125/);assert.match($('mnLogSummary').textContent,/总NLL=4\.382027/);assert.match($('mnLogSummary').textContent,/每项平均NLL=1\.460676/);assert.match($('mnPrecision').textContent,/不是把同一分布的不同类别概率相乘/);
});
test('UI序列概率或重复次数编辑均隐藏旧输出，重算时使用当前值',()=>{
 for(const [id,value,expected]of [['mnProbabilities','.5,.5','本轮2项 × 1轮 = 2项'],['mnRepeat','2','本轮3项 × 2轮 = 6项']]){const {$}=mount();$('mnSequenceRun').fire('click');$(id).value=value;$(id).fire('input');assert.equal($('mnSequenceResult').hidden,true);assert.equal($('mnSequenceError').textContent,'');$('mnSequenceRun').fire('click');assert.equal($('mnSequenceResult').hidden,false);assert.ok($('mnLogSummary').textContent.includes(expected));}
});
test('UI区分5000轮正概率下溢、明确零概率及非零亚正规停滞',()=>{
 const {$}=mount();$('mnUnderflow').fire('click');assert.equal($('mnRepeat').value,'5000');assert.equal($('mnSequenceResult').hidden,false);assert.match($('mnLogSummary').textContent,/15000项/);assert.match($('mnLogSummary').textContent,/直接连乘=0/);assert.match($('mnLogSummary').textContent,/每项平均NLL=1\.460676/);assert.match($('mnPrecision').textContent,/正概率.*下溢或亚正规/);assert.doesNotMatch($('mnLogSummary').textContent,/∞|NaN/);
 $('mnZero').fire('click');assert.equal($('mnRepeat').value,'1');assert.match($('mnLogSummary').textContent,/总NLL=∞/);assert.match($('mnLogSummary').textContent,/Σ ln p=−∞/);assert.match($('mnPrecision').textContent,/实数ln\(0\)无定义/);assert.match($('mnPrecision').textContent,/极限/);
 $('mnProbabilities').value='.75';$('mnProbabilities').fire('input');$('mnRepeat').value='5000';$('mnRepeat').fire('input');$('mnSequenceRun').fire('click');assert.equal($('mnSequenceResult').hidden,false);assert.match($('mnLogSummary').textContent,/本轮1项 × 5000轮 = 5000项/);assert.doesNotMatch($('mnLogSummary').textContent,/直接连乘=0[；\s]/);assert.match($('mnLogSummary').textContent,/总NLL=1438\.410362/);assert.match($('mnLogSummary').textContent,/每项平均NLL=0\.287682/);assert.match($('mnPrecision').textContent,/停在极小非零数/);assert.doesNotMatch($('mnPrecision').textContent,/存在明确的零概率/);
});
test('UI非法序列/重复次数拒绝且不保留显示，reset回默认但不自动计算',()=>{
 for(const [id,value]of [['mnProbabilities',''],['mnProbabilities','.5,'],['mnProbabilities','1.1'],['mnProbabilities','1e-400'],['mnRepeat','0'],['mnRepeat','5001']]){const {$}=mount();$('mnSequenceRun').fire('click');$(id).value=value;$(id).fire('input');$('mnSequenceRun').fire('click');assert.equal($('mnSequenceResult').hidden,true);assert.ok($('mnSequenceError').textContent);$('mnSequenceReset').fire('click');assert.equal($('mnProbabilities').value,'.5,.25,.1');assert.equal($('mnRepeat').value,'1');assert.equal($('mnSequenceError').textContent,'');assert.equal($('mnSequenceResult').hidden,true);$('mnSequenceRun').fire('click');assert.equal($('mnSequenceResult').hidden,false);assert.match($('mnLogSummary').textContent,/直接连乘=0\.0125/);}
});
test('single repeated factor distinguishes a rounded power from stepwise multiplication',()=>{
 const r=M.sequence('.8',5000);
 assert.equal(.8**5000,0);
 assert.equal(r.product,2*Number.MIN_VALUE);
 assert.equal(r.underflow,true);
 near(r.logSum,-1115.7177565710485);
 const {$}=mount();
 $('mnProbabilities').value='.8';$('mnRepeat').value='5000';$('mnSequenceRun').fire('click');
 assert.match($('mnLogSummary').textContent,/幂运算=0；直接连乘=9\.881313e-324；Σ ln p=-1115\.717757/);
});

console.log(n+' math notation core and UI checks passed.');
