(function () {
  'use strict';
  // A tile stands for 100 requests. Use integer counts until the last division.
  function cohort(share, rate) {
    if (!Number.isInteger(share) || share<0 || share>100 || share%5 || ![25,35].includes(rate)) {
      throw new RangeError('长问答占比必须是 0 到 100 的 5 的倍数，长问答错误率为 25 或 35。');
    }
    const long = share/5, short = 20-long;
    const errors = short*5 + long*rate;
    return {short, long, rate, errors, percent:errors/20};
  }
  function bridge(share, rate, reverse=false) {
    const first = cohort(20,25);
    const forecast = cohort(share,25);
    const end = cohort(share,rate);
    const middle = reverse ? cohort(20,rate) : forecast;
    const steps = [first,middle,end];
    const changes = [middle.percent-first.percent,end.percent-middle.percent];
    return {steps,forecast,composition:changes[reverse?1:0],within:changes[reverse?0:1]};
  }
  if (typeof module !== 'undefined') module.exports={cohort,bridge};
  if (typeof document==='undefined') return;
  const $ = id=>document.getElementById('shift'+id);
  const choices = [...$('Outcomes').querySelectorAll('button')];
  const share = () => Number($('Share').value);
  function strip(week, data, known) {
    const tile = (kind, rate) => `<i class="${kind}" style="--wrong:${known?rate:0}%"></i>`;
    const text = known
      ? `短错 ${data.short*5} 条，长错 ${data.long*data.rate} 条。合计 ${data.errors}/2,000 = ${data.percent}%。`
      : '标签未到，实测错误率未知。';
    return `<div class="shift-week"><b>${week}</b>　短 ${data.short*100} 条 · 长 ${data.long*100} 条
      <div class="shift-tiles" aria-hidden="true">${tile('short',5).repeat(data.short)}${tile('long',data.rate).repeat(data.long)}</div>
      <small>${text}</small></div>`;
  }
  let rate = null;
  function draw() {
    const reverse = $('Reference').checked;
    const {steps:[first,middle,end],composition,within} = bridge(share(), rate??25, reverse);
    $('Ratio').textContent = share()+'%';
    $('Cohorts').innerHTML = strip('第一周',first,true)+strip('第二周',end,rate!==null);
    choices.forEach(btn=>btn.setAttribute('aria-pressed',String(rate===Number(btn.dataset.reveal))));
    $('Reference').disabled = rate===null;
    if (rate===null) { $('Bridge').replaceChildren(); return; }
    const delta = n => (n>0?'+':'') + n + ' 点';
    const bar = (title,data) => `<div class="shift-bar"><span>${title}</span>
      <div><i style="width:${data.percent/35*100}%"></i></div><b>${data.percent}%</b></div>`;
    $('Bridge').innerHTML = `<p>${end.short?'短问答错误率为 5%。':'短问答没有样本，组内率无法实测。'}本次长问答${end.long?'错误率为 '+rate+'%':'没有样本，组内率无法实测'}。</p>` +
      bar('第一周',first) +
      (reverse && (end.long===0 || end.short===0) ? '<p>交换顺序需要两组本周的错误率。一组没有样本，无法由记录估算。</p>' :
       bar(reverse?'换组内率 '+delta(within):'换构成 '+delta(composition),middle)+
       bar(reverse?'换构成 '+delta(composition):'换组内率 '+delta(within),end)+
       `<p>条带刻度 0–35%。构成变化 ${delta(composition)}，组内变化 ${delta(within)}，合计 <strong>${delta(end.percent-first.percent)}</strong>。${reverse?'中间一步用上周的请求占比，配本周的组内率。':'中间一步正是沿用旧率的预测。'}</p>`);
  }
  function clear() {
    rate=null;
    $('Reference').checked=false;
    $('Outcomes').disabled=true;
    $('Forecast').textContent='先核对一个预测值，再分别揭晓甲、乙。';
    draw();
  }
  function reset(value) {
    $('Share').value=value;
    $('Prediction').value='';
    clear();
  }
  $('Prediction').addEventListener('input',clear);
  $('Share').addEventListener('input',()=>reset(share()));
  $('Reset').addEventListener('click',()=>reset(50));
  $('Same').addEventListener('click',()=>reset(20));
  $('Check').addEventListener('click',()=>{
    const raw = $('Prediction').value.trim().replace(/[％%]$/,'');
    const data=cohort(share(),25);
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw) || Number(raw)>100) {
      $('Forecast').textContent='请填写 0 到 100 之间的百分数。';
      return;
    }
    const prefix=Number(raw)===data.percent?'预测相符。':'再检查两组的分母。';
    $('Forecast').textContent=prefix+`预计短错 ${data.short*5} 条，长错 ${data.long*25} 条，合计 ${data.errors}/2,000 = ${data.percent}%。这仍需新标签来验证。`;
    $('Outcomes').disabled=false;
  });
  choices.forEach(button=>button.addEventListener('click',()=>{ rate=Number(button.dataset.reveal); draw(); }));
  $('Reference').addEventListener('change',draw);
  $('Sample').addEventListener('change',e=>{
    $('Missing').textContent=!e.target.value?'':e.target.value==='new'?
      '对。图文没有旧记录。若这 200 条全部复核后发现错了 40 条，并沿用纯文本旧率，总率估计为 (270 + 40) ÷ 2,000 = 15.5%。':
      '这组可以先用旧率做有条件的估计。找找哪一组连一条旧记录也没有。';
  });
  clear();
})();
