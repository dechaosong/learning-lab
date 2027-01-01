'use strict';

// Shared by the in-course simulator and both exported editions. This entire
// function is copied into a standalone file. Only the isolated worker runs code.
function mountModel(root,code,sandbox,advanced=false) {
  root.innerHTML=`<style>
  .lamp,.lamp *{box-sizing:border-box}
  .lamp{border-radius:20px;padding:clamp(12px,3vw,26px);background:white;color:#17263c;font:16px/1.65 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;overflow-wrap:anywhere}
  .lamp h2{font-size:26px;line-height:1.3;margin:0 0 10px}
  .lamp p{margin:10px 0}.lamp small,.lamp summary{color:#465873}
  .lamp .line{display:flex;gap:10px;flex-wrap:wrap;margin:14px 0}
  .lamp label{display:block;flex:1 1 110px;min-width:0;font-size:14px}
  .lamp button,.lamp input,.lamp textarea{font:inherit;font-size:16px;max-width:100%;min-width:0;min-height:46px;padding:9px 12px;border-radius:12px;color:inherit;background:#f5f7fc;border:1px solid #cad4e5}
  .lamp input,.lamp textarea{width:100%;display:block;margin-top:5px;resize:vertical}
  .lamp textarea{line-height:1.6}
  .lamp button,.lamp summary{cursor:pointer;touch-action:manipulation}
  .lamp .primary{background:#1e6095;color:white;border-color:transparent}
  .lamp button:disabled{opacity:.45;cursor:auto}
  .lamp summary{min-height:44px;line-height:1.6;padding:10px 0}
  .lamp details{border-block:1px solid #dfe5ef;background:none;padding:0;margin:10px 0}
  .lamp .result{padding:18px;background:#edf5fe;border-radius:15px}
  .lamp .result b{font-size:23px;display:block}
  .lamp [hidden]{display:none!important}
  .lamp svg{display:block;width:100%;height:110px;margin:10px auto;background:#fff;border-bottom:1px solid #bccce0}
  .lamp .prob{display:grid;align-items:center;grid-template-columns:2.5em minmax(0,1fr) 4.2em;gap:7px;font-size:14px}
  .lamp .prob i{display:block;height:8px;border-radius:4px;background:#216ca6}
  .lamp .prob i.gray{background:#66738a}
  .lamp .warn{color:#9e380f}
  .lamp .prob span:last-child{text-align:right;font-variant-numeric:tabular-nums}
  .lamp :is(button,summary,input,textarea):focus-visible{outline:3px solid #92bffa;outline-offset:2px}
  @media(max-width:520px){.lamp .line label{flex-basis:100%}.lamp .result{padding:12px}}
  </style>
  <section class="lamp">
    <h2>信号灯 · 我的小语言模型</h2>
    <p>输入“红灯”和“绿灯”。最后一个字都一样，哪种模型能根据颜色改变下一个字的概率？</p>
    <div class="line">
      <label>续写前缀<input data-id="prompt" value="红灯"></label>
      <label>本次更新步数<input data-id="steps" value="80" type="number" min="0" max="160"></label>
      <label>温度（0 为贪心）<input data-id="temperature" value="0" type="number" min="0" max="3" step="0.1"></label>
    </div>
    <details>
      <summary>更换语料、学习率和种子</summary>
      <small>每组 1 至 12 句，每行 1 至 6 个字符。两组之间不重复，验证字符均须在训练中出现。改语料或学习率后请从头训练。</small>
      <div class="line">
        <label>训练短句<textarea data-id="train" rows="6">红灯停
绿灯行
红旗停
绿旗行
看红灯停
看绿灯行</textarea></label>
        <label>验证短句<textarea data-id="dev" rows="6">看红旗停
看绿旗行</textarea></label>
      </div>
      <div class="line">
        <label>学习率<input data-id="rate" type="number" min="0" max="0.5" step="any" value="0.4"></label>
        <label>初始化与采样种子<input data-id="seed" type="number" min="0" max="4294967295" value="18"></label>
      </div>
    </details>
    <div class="line"><button data-id="start" class="primary">从头训练并续写</button>
      <button data-id="resume" disabled>接着训练并续写</button></div>
    <small>接着训练会保留权重。把步数改为 0 可只改前缀或采样温度，每次采样都重新使用输入的种子。输入只在本地处理。</small>
    <p role="status" data-id="status">尚未运行。一次更新会读遍全部训练句。</p>
    <div class="result" data-id="result" hidden>
      <small>上一次成功运行</small>
      <b data-id="line"></b>
      <p data-id="trace"></p><p data-id="loss"></p>
      <div data-id="curve"></div>
      <p>这个前缀之后，两个模型下一字的原始概率</p>
      <small>上方蓝条为解码器，下方灰条为 Bigram。每条满格为 100%，含句首 ^ 和句尾 $。生成时排除 ^ 再按温度选字。</small>
      <div data-id="probs"></div>
      <p data-id="speed" hidden></p>
      <button data-id="save">下载恢复文件</button>
      <details data-id="extra" hidden>
        <summary>进阶 · 在副本上微调输出头</summary>
        <small>每次从上次训练结果另取一个副本，沿用那次的词表、前缀和学习率。比较微调前后的整句损失和贪心续写。这个实验不会改变原权重或恢复文件。</small>
        <div class="line">
          <label>新任务（每行一句）<textarea data-id="task" rows="3">红灯红
绿灯绿</textarea></label>
          <label>微调步数<input data-id="extraSteps" type="number" min="0" max="160" value="20"></label>
        </div>
        <button data-id="tune">只微调输出头</button>
        <p data-id="change" role="status"></p>
      </details>
    </div>
    <details><summary>导入恢复文件</summary>
      <small>文件含语料、参数和配置。仅使用自己的文件。导入成功后加载当时的输入和权重，步数先设为 0。</small>
      <label>选择本课程导出的 JSON<input data-id="file" type="file" accept=".json,application/json"></label>
      <button data-id="load">校验并恢复</button>
    </details>
    <small>合成短句实验。结果反映当前训练样本的拟合情况，不能用于真实交通判断。</small>
  </section>`;
  const $=key=>root.querySelector('[data-id="'+key+'"]');
  const fields=['train','dev','prompt','steps','temperature','rate','seed'];
  const read=()=>Object.fromEntries(fields.map(key=>{
    const raw=$(key).value;
    return [key,$(key).type==='number'?(raw===''?null:Number(raw)):raw];
  }));
  let snapshot=null;
  function report(text,bad=false) {
    $('status').textContent=text;
    $('status').classList.toggle('warn',bad);
  }
  function draw(result,input) {
    const {history,before,after,checkpoint,result:g,p,base}=result;
    const words=checkpoint.data.vocab;
    const fmt=x=>x.toFixed(4);
    $('line').textContent=g.text || '（空句）';
    $('trace').textContent='前缀“'+input.prompt+'” → '+g.trace.join(' → ')+'　停止原因 · '+g.stop;
    $('loss').textContent='累计更新 '+checkpoint.step+' 步。本次训练损失 '+fmt(history[0])+' → '+fmt(history.at(-1))+
      '，验证损失 '+fmt(before)+' → '+fmt(after)+'。两组均按目标个数平均，越低越好。';
    $('curve').replaceChildren();
    if (history.length>1) {
      const top=Math.max(0.01,...history);
      const chart=document.createElementNS('http://www.w3.org/2000/svg','svg');
      chart.setAttribute('viewBox','0 0 300 100');
      chart.setAttribute('preserveAspectRatio','none');
      chart.setAttribute('role','img');
      chart.setAttribute('aria-label','本次逐步训练损失，最低 '+fmt(Math.min(...history))+'，最高 '+fmt(Math.max(...history)));
      const line=document.createElementNS(chart.namespaceURI,'polyline');
      line.setAttribute('fill','none');
      line.setAttribute('stroke','#216ca6');
      line.setAttribute('stroke-width','2');
      line.setAttribute('vector-effect','non-scaling-stroke');
      line.setAttribute('points',history.map((v,i)=>[300*i/(history.length-1),97-94*v/top].join(',')).join(' '));
      chart.append(line);
      $('curve').textContent='训练损失 · 本次第 0 至 '+(history.length-1)+' 步，纵轴 0 至 '+fmt(top);
      $('curve').append(chart);
    }
    $('probs').replaceChildren();
    for (const [i,word] of words.entries()) {
      for (const [kind,v] of [['解码器',p[i]],['Bigram',base[i]]]) {
        const row=document.createElement('div');
        row.className='prob';
        const label=document.createElement('span'), bar=document.createElement('i'), percent=document.createElement('span');
        const num=(100*v).toFixed(1)+'%';
        row.setAttribute('aria-label',word+' '+kind+' '+num);
        label.textContent=kind==='解码器'?word:'';
        bar.style.width=num;
        if (kind==='Bigram') bar.className='gray';
        percent.textContent=num;
        row.append(label,bar,percent);
        $('probs').append(row);
      }
    }
    $('speed').hidden=!advanced;
    $('extra').hidden=!advanced;
    $('change').textContent='';
    if (advanced) $('speed').textContent='进阶复核 · 对每个前缀重算需投影 '+result.repeated+' 行 K/V，增量处理共 '+result.incremental+' 行。逐前缀概率最大绝对差 '+result.delta+'。这里只比较投影行数。';
    $('result').hidden=false;
  }
  // These two functions run alongside the student's code inside the worker.
  function compare(output,input) {
    const {net,data}=output.checkpoint;
    const ids=[0,...encode(data.vocab,input.prompt)], next=cached(net);
    const errors=ids.map((id,t)=>{
      const p=next(id), full=forward(net,ids.slice(0,t+1)).at(-1).p;
      return Math.max(...p.map((v,i)=>Math.abs(v-full[i])));
    });
    output.delta=Math.max(...errors);
    output.incremental=ids.length;
    output.repeated=ids.length*(ids.length+1)/2;
  }
  function tune(output,input) {
    const {net,data}=output.checkpoint;
    const docs=lines(input.task).map(row=>[0,...encode(data.vocab,row),1]);
    const measure=()=>[loss(net,docs).toFixed(4),loss(net,data.dev).toFixed(4),
      generate(net,data.vocab,input.prompt,0,input.seed).text];
    const before=measure();
    adapt(net,docs,input.extraSteps,input.rate);
    const after=measure();
    return ['新任务损失','旧验证损失','贪心续写'].map((name,i)=>name+' '+before[i]+' → '+after[i]).join('，')+'。';
  }
  async function execute(mode) {
    const controls=[...root.querySelectorAll('button,input,textarea')];
    controls.forEach(el=>el.disabled=true);
    const notify=mode==='tune' ? text=>{ $('change').textContent=text; } : report;
    notify('正在本机计算…');
    try {
      let config=read(), state=mode==='resume'?snapshot?.state:null;
      if (mode==='tune') {
        state=snapshot.state;
        config={...snapshot.config,steps:0,task:$('task').value,extraSteps:$('extraSteps').valueAsNumber};
      }
      if (mode==='load') {
        const file=$('file').files[0];
        if (!file || file.size>131072) throw Error('请选择不超过 128 KB 的本课 JSON');
        const record=JSON.parse(await file.text());
        if (!record?.state || !fields.every(k=>typeof record.config?.[k]===typeof configExpected[k]))
          throw Error('请用“下载恢复文件”生成的完整 JSON');
        config=Object.fromEntries(fields.map(k=>[k,record.config[k]]));
        config.steps=0;
        state=record.state;
      }
      const data=JSON.stringify(JSON.stringify({...config,state}));
      const probe=mode==='tune'?'output.change=('+tune.toString()+')(output,input);':
        advanced?'('+compare.toString()+')(output,input);':'';
      const result=await sandbox('"use strict";\ntry {\n'+code+'\n;(()=>{const input=JSON.parse('+data+');const output=run(input);'+probe+
        '\npostMessage({ok:true,value:output,text:"ok"})})();} catch(e){postMessage({ok:false,text:String(e.message||e)})}');
      if (!result.ok) throw Error(result.text);
      if (mode==='tune') {notify(result.value.change);return;}
      draw(result.value,config);
      snapshot={config,state:result.value.checkpoint};
      if (mode==='load') for (const key of fields) $(key).value=config[key];
      report(mode==='load'?'已恢复，核对输出后可接着训练。':'已完成，结果如下。');
    } catch (e) {notify('本次没有保存更改。'+e.message,true);}
    finally {
      controls.forEach(el=>el.disabled=false);
      $('resume').disabled=!snapshot;
    }
  }
  const configExpected=read();
  for (const mode of ['start','resume','load']) $(mode).onclick=()=>execute(mode);
  if (advanced) $('tune').onclick=()=>execute('tune');
  $('save').onclick=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(snapshot)],{type:'application/json'}));
    a.download='lamp-step-'+snapshot.state.step+'.json';
    a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  };
}
if (typeof module!=='undefined') module.exports=mountModel;
