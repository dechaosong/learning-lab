const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto'),C=require('../assets/convolutional-networks.js');
test('known cross correlation, flipped convolution and padding/stride shapes',()=>{assert.deepEqual(C.conv(C.IMAGE,C.KERNEL).out,[[-3,0,3],[-3,0,3],[-3,0,3]]);const k=C.KERNEL.map(r=>r.slice().reverse()).reverse();assert.deepEqual(C.conv(C.IMAGE,k).out,[[3,0,-3],[3,0,-3],[3,0,-3]]);assert.deepEqual(C.conv(C.IMAGE,C.KERNEL,2,1).shape,[3,3]);const top=C.conv(C.IMAGE,C.KERNEL,1,1).out[0];assert.deepEqual(top,[0,-2,0,2,0]);});
test('every output is independently recovered from its window products and zero padding',()=>{for(const s of [1,2])for(const p of [0,1]){const result=C.conv(C.IMAGE,C.KERNEL,s,p);for(const w of result.windows){assert.equal(w.value,w.terms.reduce((a,t)=>a+t.product,0));assert.equal(result.out[w.y][w.x],w.value);for(const t of w.terms.filter(x=>x.padded))assert.equal(t.input,0);}}});
test('receptive fields, parameter sharing and stride phase counterexample',()=>{assert.deepEqual(C.receptive([{kernel:3,stride:1},{kernel:2,stride:2},{kernel:3,stride:1}]),[{field:3,jump:1},{field:4,jump:2},{field:8,jump:2}]);assert.equal(C.parameters(3,4,3),112);const a=C.conv(C.IMAGE,C.KERNEL,2).out,b=C.conv(C.shift(C.IMAGE,1),C.KERNEL,2).out;assert.notDeepEqual(b,C.shift(a,1));assert.throws(()=>C.conv([[1]],[[1,1],[1,1]]));assert.throws(()=>C.parameters(0,1,3));});
test('dilation expands span without adding sampled positions',()=>{
  assert.deepEqual(C.receptive([{kernel:3,dilation:2,stride:2},{kernel:3,dilation:3,stride:1}]),[{field:5,jump:2},{field:17,jump:2}]);
  for(const dilation of [0,-1,.2])assert.throws(()=>C.receptive([{kernel:3,dilation,stride:1}]));
});
function mount(slug){class E{constructor(tag=''){this.tagName=tag;this.value='';this.checked=false;this.disabled=false;this.attrs={};this.children=[];this.listeners={};this.namespaceURI='http://www.w3.org/2000/svg';}append(...x){this.children.push(...x);}replaceChildren(...x){this.children=x;}setAttribute(k,v){this.attrs[k]=String(v);}set textContent(x){this.text=String(x);this.children=[];}get textContent(){return (this.text||'')+this.children.map(x=>x.textContent).join(' ');}addEventListener(k,f){this.listeners[k]=f;}fire(k){this.listeners[k]?.();}}const html=fs.readFileSync(require.resolve('../'+slug+'.html'),'utf8'),nodes={};for(const [,id]of html.matchAll(/\bid="([^"]+)"/g))nodes[id]=new E();for(const [,id,body]of html.matchAll(/<select[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const option=body.match(/<option(?: value="([^"]+)")?>([^<]+)/);nodes[id].value=option[1]||option[2];}for(const [,attrs]of html.matchAll(/<input([^>]*)>/g)){const id=attrs.match(/id="([^"]+)"/)?.[1];if(id&&nodes[id])nodes[id].value=attrs.match(/value="([^"]+)"/)?.[1]||'';}const ctx={document:{getElementById:id=>nodes[id],createElement:t=>new E(t),createElementNS:(_,t)=>new E(t)}};ctx.globalThis=ctx;vm.runInNewContext(fs.readFileSync(require.resolve('../assets/'+slug+'.js'),'utf8'),ctx);return nodes;}
test('CNN actual UI advances windows, flips kernel, draws padded 7x7 grid, uses thead/th and disables at last window',()=>{const n=mount('convolutional-networks');assert.match(n.cnnStatus.textContent,/输出\(0,0\)=-3/);assert.equal(n.cnnTerms.children[0].children[0].tagName,'thead');assert.equal(n.cnnTerms.children[0].children[0].children[0].children[0].tagName,'th');assert.equal(n.cnnStep.disabled,false);n.cnnStep.fire('click');assert.match(n.cnnStatus.textContent,/输出\(0,1\)=0/);for(let i=0;i<10;i++)n.cnnStep.fire('click');assert.equal(n.cnnStep.disabled,true);n.cnnPad.value='1';n.cnnPad.fire('change');assert.equal(n.cnnStep.disabled,false);const rects=n.cnnDiagram.children[0].children.filter(c=>c.tagName==='rect');assert.equal(rects.length,49);const highlighted=rects.filter(r=>r.attrs.fill==='#ffe2b5'||r.attrs.fill==='#ffe6cc');assert.equal(highlighted.length,9);
assert.equal(highlighted.filter(r=>r.attrs.fill==='#ffe2b5').length,4);
assert.equal(highlighted.filter(r=>r.attrs['stroke-dasharray']==='4 2').length,5);
n.cnnFlip.checked=true;n.cnnFlip.fire('change');assert.match(n.cnnStatus.textContent,/输出\(0,0\)=0/);n.cnnDefault.fire('click');assert.match(n.cnnStatus.textContent,/输出\(0,0\)=-3/);});
test('RNN actual UI formats integer t cleanly, uses thead/th, disables at end and resets complete state',()=>{const n=mount('recurrent-networks');assert.match(n.rnnStatus.textContent,/展示 1\/6 步/);assert.equal(n.rnnStep.disabled,false);assert.equal(n.rnnTable.children[0].children[0].tagName,'thead');assert.equal(n.rnnTable.children[0].children[0].children[0].children[0].tagName,'th');assert.equal(n.rnnTable.children[0].children[1].children[0].children[0].textContent,'1');assert.equal(n.rnnTable.children[0].children[1].children[0].children[1].textContent,'1');n.rnnAll.fire('click');assert.match(n.rnnStatus.textContent,/展示 6\/6 步/);assert.equal(n.rnnStep.disabled,true);n.rnnX.value='1,,2';n.rnnX.fire('input');assert.equal(n.rnnResult.hidden,true);assert.equal(n.rnnStep.disabled,true);n.rnnDefault.fire('click');assert.equal(n.rnnResult.hidden,false);assert.equal(n.rnnStep.disabled,false);assert.match(n.rnnStatus.textContent,/展示 1\/6 步/);});
test('BPTT comparison detaches h1 only and leaves state exploration independent',()=>{
  const n=mount('recurrent-networks');
  assert.equal(n.directCell.textContent,'0.75476');
  assert.equal(n.viaRnn.textContent,'0.14259');
  const initial=n.pathTable.textContent;
  n.detachFirst.checked=true;n.detachFirst.fire('change');
  for(const via of [n.viaRnn,n.viaCell])assert.equal(via.textContent,'0.00000');
  assert.equal(n.directRnn.textContent,'0.52440');
  assert.equal(n.directCell.textContent,'0.75476');
  n.rnnX.value='0,0,0,0,0,0,0';n.rnnX.fire('input');n.rnnAll.fire('click');
  n.rnnW.value='-2';n.rnnW.fire('input');
  assert.match(n.rnnStatus.textContent,/展示 1\/7 步.*-1\.280000e\+2/);
  n.pathsReset.fire('click');assert.equal(n.pathTable.textContent,initial);
  assert.equal(n.rnnW.value,'-2');
});
test('both chapters have valid resources, standalone structure, unique IDs and checked exercise arithmetic',()=>{const expected={'cnn-window':-3,'cnn-shape':4,'cnn-param':112,'cnn-rf':8,'rnn-chain':.0625,'rnn-cell':.7};for(const slug of ['convolutional-networks','recurrent-networks']){const html=fs.readFileSync(require.resolve('../'+slug+'.html'),'utf8'),ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);for(const text of ['lessonNav','chapterPagination','先修','labs/sequence_vision/README.md'])assert.ok(html.includes(text));for(const [,asset,h]of html.matchAll(/(?:src|href)="(assets\/[^"?]+)\?v=([a-f0-9]+)"/g))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(require.resolve('../'+asset))).digest('hex').slice(0,12),h);for(const [,id,a]of html.matchAll(/<form class="numeric-exercise quiz" id="([^"]+)" data-answer="([^"]+)"/g))assert.equal(Number(a),expected[id]);}});
test('CNN player auto-sweeps every 3x3 window, pulses entering cells and lights up active output cell',()=>{const source=fs.readFileSync(require.resolve('../assets/convolutional-networks.js'),'utf8');assert.doesNotMatch(source,/setTimeout|setInterval/);const makeClassList=()=>{const s=new Set();return {add:c=>s.add(c),remove:c=>s.delete(c),toggle:(c,f)=>f?s.add(c):s.delete(c),contains:c=>s.has(c)};};class E{constructor(tag=''){this.tagName=tag;this.value='';this.checked=false;this.disabled=false;this.attrs={};this.children=[];this.listeners={};this.style={};this.classList=makeClassList();this.namespaceURI='http://www.w3.org/2000/svg';}append(...x){this.children.push(...x);}replaceChildren(...x){this.children=x;}setAttribute(k,v){this.attrs[k]=String(v);}set textContent(x){this.text=String(x);this.children=[];}get textContent(){return (this.text||'')+this.children.map(x=>x.textContent).join(' ');}addEventListener(k,f){this.listeners[k]=f;}fire(k){this.listeners[k]?.();}}const html=fs.readFileSync(require.resolve('../convolutional-networks.html'),'utf8'),nodes={};for(const [,id]of html.matchAll(/\bid="([^"]+)"/g))nodes[id]=new E();for(const [,id,body]of html.matchAll(/<select[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const option=body.match(/<option(?: value="([^"]+)")?>([^<]+)/);nodes[id].value=option[1]||option[2];}const lab=new E('div'),bar=new E('div');bar.parentNode=lab;nodes.cnnStep.parentNode=bar;const pills=[1,2,3].map(n=>{const p=new E('span');p.dataset={cnnPill:String(n)};return p;});nodes.cnnStageStrip.querySelectorAll=()=>pills;let attached=null;const ctx={document:{getElementById:id=>nodes[id],createElement:t=>new E(t),createElementNS:(_,t)=>new E(t)},Lesson:{attachPlayer(opts){attached=opts;return {play(){},stop(){},sync(){},isPlaying:()=>false};}}};ctx.globalThis=ctx;vm.runInNewContext(source,ctx);assert.ok(attached,'Lesson.attachPlayer should attach');assert.equal(attached.current(),0);assert.equal(attached.total(),27);
for(let i=0;i<9;i++){
  assert.equal(attached.step(),true);
  assert.match(nodes.cnnStatus.textContent,/=\?/);
  const inputs=nodes.cnnDiagram.children[0].children.filter(c=>c.tagName==='rect'&&c.attrs.class==='anim-pulse');
  assert.equal(inputs.length,i===0?9:i%3===0?7:3);
  if(i>0&&i%3===0){
    const overlap=nodes.cnnDiagram.children[0].children.filter(c=>c.tagName==='rect'&&c.attrs.fill==='#dce8ff');
    assert.deepEqual(overlap.map(c=>[c.attrs.x,c.attrs.y]),[['104',String(12+42*(i/3))],['104',String(12+42*(i/3+1))]]);
  }
  assert.equal(attached.step(),true);
  assert.equal(pills[1].classList.contains('active'),true);
  assert.equal(attached.step(),i!==8);
  assert.equal(attached.current(),3*(i+1));
  assert.ok(nodes.cnnStatus.textContent.includes('输出('+Math.floor(i/3)+','+i%3+')='+[-3,0,3][i%3]));
}
assert.match(nodes.cnnStatus.textContent,/输出\(2,2\)=3/);const svg=nodes.cnnDiagram.children[0];const activeInputRects=svg.children.filter(c=>c.tagName==='rect'&&c.attrs.class==='anim-pulse');assert.equal(activeInputRects.length,0);const outGroup=svg.children.find(c=>c.tagName==='g');assert.ok(outGroup,'output feature map group exists');const activeOutCell=outGroup.children.filter(c=>c.tagName==='rect'&&c.attrs.fill==='#3866d9');assert.equal(activeOutCell.length,1);assert.equal(nodes.cnnOutput.children[0].children[0].children[2].children[2].style.background,'#3866d9');attached.reset();assert.equal(attached.current(),0);assert.match(nodes.cnnStatus.textContent,/输出\(0,0\)=-3/);assert.equal(attached.step(),true);assert.equal(attached.current(),1);
assert.match(nodes.cnnStatus.textContent,/输出\(0,0\)=\?/);
assert.equal(attached.step(),true);
assert.equal(attached.current(),2);
nodes.cnnGuessMode.checked=true;
nodes.cnnGuessMode.fire('change');
nodes.cnnGuess.value='3';
nodes.cnnCheck.fire('click');
assert.match(nodes.cnnFeedback.textContent,/重试/);
nodes.cnnGuess.value='-3';
nodes.cnnCheck.fire('click');
assert.match(nodes.cnnFeedback.textContent,/正确/);});
