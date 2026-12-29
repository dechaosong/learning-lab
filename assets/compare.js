// A prediction is a rehearsal, separate from the fixed, graded problems below it.
((root) => {
  'use strict';
  const fmt = n => String(Number(n.toFixed(3)));
  // [control name, minimum, maximum, initial, step, first label, second label,
  //  unit, shared axis maximum, function returning two readings and the arithmetic]
  const comparisons = {
    '0.01': ['新预测值',3,11,9,1,'原预测的平方误差','新预测的平方误差','',16,
      n => [4,(n-7)**2, '原来 (5 − 7)² = 4，现在 ('+n+' − 7)² = '+(n-7)**2+'。']],
    'A.06': ['误报条数 FP',0,9,3,1,'召回率','精确率','%',100,
      n => [75,300/(3+n),'召回率为 3 / (3 + 1)。精确率为 3 / (3 + '+n+')。只有后一个分母跟着误报数变化。']],
    'B.04': ['参数 a',0,6,2,1,'只算一条乘法路径','全部路径的梯度','',13,
      n => [n+1,2*n+1,'单边只得 '+n+' + 1。两条乘法边各贡献 '+n+'，加法再贡献 1，所以 df/da = '+(2*n+1)+'。']],
    'C.02': ['进入候选池的相关项',1,4,2,1,'只按池内正例算','按全部正例算','%',100,
      n => [100*Math.min(n,3)/n,25*Math.min(n,3),'最多命中 min(3, '+n+') = '+Math.min(n,3)+' 条。两个分母分别是 '+n+' 和 4。']],
    'D.05': ['第二项分数减第一项',-3,3,1,1,'等权平均','注意力输出','',8,
      n => {
        const w = 1/(1 + Math.exp(-n));
        return [5,2+6*w,'第二项权重为 1 / (1 + exp(−('+n+'))) ≈ '+fmt(w)+'。输出为 2 × (1 − w) + 8 × w。'];
      }],
    'E.01': ['每篇代码的 Token 数',10,90,70,10,'代码篇数占比','代码 Token 占比','%',100,
      n => [50,100*n/(50+n),'代码贡献 '+(2*n)+' 个 Token，网页贡献 100 个。按篇数是 2 / 4，按 Token 数是 '+(2*n)+' / '+(100+2*n)+'。']],
    'F.04': ['候选 C 的新位置',1,6,5,1,'原位置第 3 位','换序后的分数',' 分',17,
      n => [13,7+2*(6-n),'原分 7 + 2 × (6 − 3) = 13。换序后 7 + 2 × (6 − '+n+') = '+(19-2*n)+'。']],
    'G.16': ['同一回执再次送达的次数',0,5,2,1,'按里程碑 ID 去重','每次都追加记录',' 条',6,
      n => [1,1+n,'总共收到 1 + '+n+' 次成功回执，唯一的提交 ID 仍只有 1 个。']],
    'G.17': ['按置信度从高到低接纳前几条',4,8,6,1,'全接纳的风险','当前接纳风险','%',100,
      n => {
        const errors = [0,0,0,1,0,1,0,1].slice(0,n).reduce((a,b) => a+b,0);
        return [37.5,100*errors/n,'全接纳错 3 / 8。当前覆盖率 '+n+' / 8 = '+fmt(n/8*100)+'%，接纳风险为 '+errors+' / '+n+'。'];
      }],
    'G.P1': ['环境中改过答案的题数',0,8,4,1,'沿用旧答案的命中数','查证后命中数',' 题',8,
      n => [8-n,6,'旧答案在未改动的 '+(8-n)+' 题上仍有效。查证路线能读取 6 条可靠观测，其余 2 题停止并计入总题数。']],
    'H.P1': ['草稿分给 A 的额外概率（百分点）',0,60,40,10,'目标分布给 A 的概率','拒绝后按原分布重抽','%',100,
      n => [20,20+0.2*n,'草稿分布为 ('+(20+n)+'%, '+(50-n/2)+'%, '+(30-n/2)+'%)。只有 A 有多余质量，共 '+n+'%。错误补抽多给 A '+n+'% × 20% = '+fmt(n*.2)+' 个百分点。']],
    'I.06': ['重计算省下的激活（MiB）',0,80,60,10,'原整步峰值','优化后整步峰值',' MiB',140,
      n => [140,Math.max(140-n,100),'原峰值 max(140, 100) = 140。现在前向占用 '+(140-n)+'，整步峰值为 max('+(140-n)+', 100)。']],
    'I.08': ['均匀分片的进程数',1,8,4,1,'每进程持久状态','同时收集一层时',' MiB',174,
      n => [168/n,168/n+6,'持久状态为 168 / '+n+' = '+168/n+' MiB。若持久分片仍在，额外缓冲还要再加 6 MiB。']],
    'I.10': ['接纳后中途取消的请求数',0,6,1,1,'只在接纳请求中算','在所有提交中算','%',100,
      n => [100*(6-n)/6,100*(6-n)/8,'结束时完成 '+(6-n)+' 条。前者分母是 6 条接纳请求，后者分母是 8 条提交请求。']],
    'I.11': ['第 3 个 token 发出时刻（ms）',8,20,16,1,'首词延迟','平均输出间隔',' ms',8,
      n => [4,(n-4)/2,'首词延迟为 4 − 0。两个间隔为 7 − 4 = 3 和 '+n+' − 7 = '+(n-7)+' ms，均值为 ('+n+' − 4) / 2。']],
    'I.12': ['已经写入的位置数',1,16,9,1,'有效数据','按整块分配',' B',4096,
      n => [n*256,Math.ceil(n/4)*1024,'有效数据占 '+n+' × 256 B。按 4 个位置一块向上取整，需要 '+Math.ceil(n/4)+' 块，暂空 '+(Math.ceil(n/4)*4-n)+' 个位置。']],
    'M.02': ['向量 b 的正缩放倍数',1,6,3,1,'缩放前的余弦','缩放后的余弦','',1,
      n => [.6,.6,'点积从 3 变成 '+(3*n)+'，长度乘积从 5 变成 '+(5*n)+'。比值 '+(3*n)+' / '+(5*n)+' 与 3 / 5 一样。']],
    'P.01': ['第 3 条正反馈到达时刻',21,38,31,1,'只看发生时间','同时检查可见时间',' 条',3,
      n => [3,n<=30?3:2,'事件时刻 19 在截止前。到达时刻 '+n+(n<=30?' ≤ 30，训练时已知，可以计入。':' > 30，训练时尚不可见，不能计入。')]]
  };
  if (typeof module !== 'undefined') module.exports = comparisons;
  if (!root.document) return;
  const host = document.querySelector('.compare-lab');
  if (!host) return;
  const [variable,min,max,start,step,left,right,unit,ceiling,calculate] = comparisons[document.body.dataset.chapter];
  const element = (name, text, cls) => {
    const el = document.createElement(name);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };
  const label = element('label',variable);
  const value = element('output');
  const input = element('input');
  Object.assign(input,{type:'range',min,max,step,value:start,id:'compare-input'});
  label.htmlFor = input.id;
  value.setAttribute('for',input.id);
  label.append(value);
  const options = element('div','','compare-choices');
  options.setAttribute('role','group');
  const question = '先猜一猜，后者比前者怎样？';
  options.setAttribute('aria-label',question);
  const status = element('p','','compare-status');
  status.setAttribute('role','status');
  const plot = element('div','','compare-plot');
  const reason = element('p');
  const hints = element('span','','compare-hint');
  const reset = element('button','重置');
  reset.type = 'button';
  const request = element('p',left+' 和 '+right+'，后者比前者怎样？');
  const bars = [left,right].map(title => {
    const row = element('div','','compare-row');
    const number = element('strong');
    const meter = element('div','','compare-track');
    const fill = element('i');
    meter.setAttribute('aria-hidden','true');
    meter.append(fill);
    row.append(element('span',title),number,meter);
    plot.append(row);
    return {number,fill};
  });
  plot.append(reason);
  function draw(guess) {
    const [a,b,note] = calculate(Number(input.value));
    const direction = Math.sign(b-a);
    const result = ['更小','相同','更大'][direction+1];
    status.textContent = (guess === null ? '现在' : guess === direction ? '猜对了，' : '再看一次，') +
      (direction===0?'两个结果相同。':right+'的数值'+result+'。');
    [a,b].forEach((reading,i) => {
      bars[i].number.textContent = fmt(reading)+unit;
      bars[i].fill.style.width = 100*reading/ceiling+'%';
    });
    reason.textContent = note;
    hints.textContent = '两条横条都从 0 开始，满格代表 '+ceiling+unit+'。拖动可继续对照。';
    plot.hidden = false;
  }
  for (const [i,name] of ['更小','相同','更大'].entries()) {
    const pick = element('button',name);
    pick.type='button';
    pick.addEventListener('click',()=>draw(i-1));
    options.append(pick);
  }
  function restart() {
    input.value = start;
    value.textContent = input.value;
    status.textContent = '';
    hints.textContent = '先做预测，选择后显示算式。本实验不计分。';
    plot.hidden = true;
  }
  input.addEventListener('input',()=>{
    value.textContent = input.value;
    if (!plot.hidden) draw(null);
  });
  reset.addEventListener('click', restart);
  const footer = element('div','','compare-foot');
  footer.append(hints,reset);
  host.append(label,input,request,options,status,plot,footer);
  restart();
})(globalThis);
