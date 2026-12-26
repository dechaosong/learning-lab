const test=require('node:test'),assert=require('node:assert/strict');
const c=require('../assets/transformer-paper.js');
test('paper drawing exercise uses one query per shifted target',()=>{
  const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../transformer-paper.html'),'utf8');
  const example=html.match(/源长 S = (\d+)、目标输入长 T = (\d+)、头数 H = (\d+).*?目标序列 <code>\[([^\]]+)\].*?交叉注意力打分形状应为 <code>\[B, ([\d, ]+)\]/);
  assert.ok(example);
  const [,s,t,h,sequence,shape]=example, shifted=c.alignment(sequence.split(', '));
  assert.deepEqual(shifted,{x:['BOS','A','B'],y:['A','B','EOS'],tokens:3});
  assert.equal(Number(t),shifted.tokens);
  assert.deepEqual(shape.split(', ').map(Number),[Number(h),shifted.tokens,Number(s)]);
});
test('independent two-key pencil result: 2/3,1/3 and [4/3,1]',()=>{const r=c.experiment('cross',0,2,false);assert.ok(Math.abs(r.weights[0]-2/3)<1e-14);assert.ok(Math.abs(r.weights[1]-1/3)<1e-14);assert.equal(r.weights[2],0);assert.ok(Math.abs(r.output[0]-4/3)<1e-14);assert.equal(r.output[1],1);});
test('changing only the value width preserves scores and appends a weighted output',()=>{
  const narrow=c.experiment('cross',0,2,false);
  const wide=c.experiment('cross',0,2,false,true);
  assert.deepEqual(wide.weights,narrow.weights);
  assert.deepEqual(wide.scores,narrow.scores);
  assert.deepEqual(wide.output.slice(0,2),narrow.output);
  assert.deepEqual(wide.values.map(v=>v[2]),[3,0,3]);
  assert.equal(wide.output[2],2);
});
test('causal first row must read only itself, negative control leaks',()=>{assert.deepEqual(c.experiment('self',0,3,false).weights,[1,0,0]);assert.ok(c.experiment('self',0,3,true).weights[2]>0);});
test('padding excludes keys; cross attention may read future source positions',()=>{assert.equal(c.experiment('cross',0,2,false).weights[2],0);assert.ok(c.experiment('cross',0,3,false).weights[2]>0);});
test('all masked rows fail explicitly; probabilities sum to one',()=>{assert.throws(()=>c.experiment('cross',0,0,false),RangeError);for(const t of ['self','encoder','cross'])for(let i=0;i<3;i++){const r=c.experiment(t,i,3,false);assert.ok(Math.abs(r.weights.reduce((s,x)=>s+x,0)-1)<1e-14);}});
test('shift once, includes EOS and excludes nonexistent next target',()=>{assert.deepEqual(c.alignment([0,3,2,1]),{x:[0,3,2],y:[3,2,1],tokens:3});assert.throws(()=>c.alignment([0]),RangeError);});
test('residual bypass is added before per-token LayerNorm, including a constant row',()=>{
  const reference = 1 / Math.sqrt(1.00001);
  const first = c.residualExample(5);
  assert.deepEqual(first.sum,[4,6]);
  assert.equal(first.mean,5);
  assert.equal(first.variance,1);
  assert.deepEqual(first.normalized,[-reference,reference]);
  assert.deepEqual(c.residualExample(1).normalized,[reference,-reference]);
  const flat = c.residualExample(3);
  assert.deepEqual(flat.sum,[4,4]);
  assert.equal(flat.variance,0);
  assert.deepEqual(flat.normalized,[0,0]);
});

test('UI disables broken-mask checkbox outside self-attention, disables next on error, and aligns shiftTable columns',()=>{
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
  const script=fs.readFileSync(path.join(__dirname,'../assets/transformer-paper.js'),'utf8');
  const mk=id=>{const el=new EventTarget();Object.assign(el,{id,value:'',checked:false,disabled:false,hidden:false,textContent:'',replaceChildren(){},append(){},setAttribute(){},style:{}});return el;};
  const ids=['paperType','paperRow','paperValid','paperBroken','paperWide','paperNext','paperReset','paperStatus','paperResult','paperMix','paperMixRows','shiftMode','shiftReset','shiftTable','shiftStatus'];
  const nodes=Object.fromEntries(ids.map(id=>[id,mk(id)]));
  nodes.paperType.value='cross';nodes.paperRow.value='0';nodes.paperValid.value='2';nodes.shiftMode.value='once';
  const ctx={document:{getElementById:id=>nodes[id]||null,createElement:()=>mk('el')}};ctx.globalThis=ctx;
  vm.runInNewContext(script,ctx);
  assert.equal(nodes.paperBroken.disabled,true);
  assert.equal(nodes.paperNext.disabled,false);
  nodes.paperType.value='self';nodes.paperType.dispatchEvent(new Event('change'));
  assert.equal(nodes.paperBroken.disabled,false);
  nodes.paperBroken.checked=true;nodes.paperBroken.dispatchEvent(new Event('change'));
  nodes.paperType.value='encoder';nodes.paperType.dispatchEvent(new Event('change'));
  assert.equal(nodes.paperBroken.disabled,true);
  assert.equal(nodes.paperBroken.checked,false);
  nodes.paperValid.value='0';nodes.paperValid.dispatchEvent(new Event('change'));
  assert.equal(nodes.paperNext.disabled,true);
  for(const mode of ['once','same','double']){
    nodes.shiftMode.value=mode;nodes.shiftMode.dispatchEvent(new Event('change'));
    const lines=nodes.shiftTable.textContent.split('\n');
    assert.equal(lines.length,3);
    const visWidth=s=>[...s].reduce((w,ch)=>w+(/[\u3000-\u9fff\uff00-\uffef]/.test(ch)?2:1),0);
    const pipeCols=line=>[...line].reduce((acc,ch,idx)=>{if(ch==='|')acc.push(visWidth(line.slice(0,idx)));return acc;},[]);
    assert.deepEqual(pipeCols(lines[0]),pipeCols(lines[1]));
    assert.deepEqual(pipeCols(lines[1]),pipeCols(lines[2]));
  }
});
