(function (root) {
  'use strict';

  const sequence = typeof module !== 'undefined' && module.exports
    ? require('./sequence-recommendation.js') : root.SequenceLab;
  const vectors = Object.fromEntries(sequence.ITEMS.map(book => [book.id, book.vector]));
  const percent = value => (100 * value).toFixed(1) + '%';
  const points = value => (100 * value).toFixed(1) + ' 个百分点';
  const vector = row => '[' + row.map(x => Number(x.toFixed(4))).join(', ') + ']';

  function sample(mode) {
    const [hard, easy] = {ninth:[9,9], third:[3,3], hard:[2,18]}[mode];
    const hardCount = 18 / hard;
    const easyCount = 72 / easy;
    const kept = hardCount + easyCount;
    return {hard, easy, hardCount, easyCount, kept, raw:10 / (10 + kept),
      corrected:10 / (10 + hardCount * hard + easyCount * easy)};
  }

  // Both predictions use the same snapshot. Only the history table and scalar
  // coefficient are trainable. The E target vector stays fixed.
  function update(second, frozen) {
    const histories = [['A','B','C'], [second,'B',null]];
    function forward(table, weight) {
      return histories.map(history => {
        const ids = history.filter(Boolean);
        const mean = [0,1].map(j => ids.reduce((sum,id) => sum + table[id][j], 0) / ids.length);
        const similarity = sequence.dot(mean, vectors.E);
        const score = weight * similarity;
        return {ids, mean, similarity, score, loss:(score - 1) ** 2 / 2};
      });
    }
    const before = forward(vectors, 1);
    const contributions = before.map(row => vectors.E.map(x => (row.score - 1) * x / (before.length * row.ids.length)));
    const gradient = Object.fromEntries(Object.keys(vectors).map(id => [id,[0,0]]));
    before.forEach((row,i) => {
      for (const id of row.ids) {
        for (const j of [0,1]) gradient[id][j] += contributions[i][j];
      }
    });
    const table = {};
    for (const [id, row] of Object.entries(vectors)) {
      table[id] = row.map((v,j) => frozen ? v : v - 0.3 * gradient[id][j]);
    }
    const weightGradient = before.reduce((sum,row) => sum + (row.score - 1) * row.similarity, 0) / before.length;
    const weight = 1 - 0.3 * weightGradient;
    const after = forward(table, weight);
    const loss = rows => (rows[0].loss + rows[1].loss) / 2;
    return {histories, before, contributions, gradient, table, weightGradient, weight,
      initialLoss:loss(before), updatedLoss:loss(after)};
  }

  function decision(baseline, chance) {
    // Compare integer hundredths of a percentage point, including ties.
    const first = (80 - baseline) * 100;
    const second = 1500;
    const wait = chance * 20;
    let action = '等待晚间机会';
    if (Math.max(first,second) > wait) {
      action = first === second ? '现在发给甲或乙都可以' : first > second ? '现在发给甲' : '现在发给乙';
    }
    return {first:first / 10000, second:second / 10000, wait:wait / 10000, action};
  }

  const codebooks = {
    old: {'0-1':['D'], '0-2':['E']},
    new: {'0-1':['D'], '0-2':['N'], '1-1':['E']},
    collision: {'0-1':['D'], '0-2':['E','N']}
  };
  const catalogs = {old:['D','E'], new:['D','E','N'], removed:['D','N']};
  function decode(model, book, live) {
    const predictions = model === 'old' ? ['0-2','0-1'] : ['1-1','0-2'];
    const map = codebooks[book];
    const rows = ['E','N'].map((target,i) => {
      const code = predictions[i];
      const available = (map[code] || []).filter(id => catalogs[live].includes(id));
      const legal = Object.hasOwn(map,code);
      const unique = available.length === 1;
      return {target,code,legal,available,unique,hit:unique && available[0] === target};
    });
    return {rows, map, onShelf:catalogs[live], cold:rows.some(row => row.unique && row.available[0] === 'N')};
  }

  function checkAnswer(full, reply) {
    const pool = full ? ['D','E'] : ['D'];
    const ids = {ok:['E','D'],repeat:['E','E'],other:['D'],invent:['E','D']}[reply];
    const valid = ids.length === pool.length && pool.every(id => ids.includes(id));
    return {ids, valid, hit:ids[0] === 'E', validHit:valid && ids[0] === 'E', inList:ids.includes('E'),
      grounded:reply !== 'invent', reason:reply === 'invent' ? 'E 获得文学大奖' : 'E 是故事类'};
  }

  // Convolve the empirical distribution of single-request differences n times.
  function pairedInterval(differences) {
    const n = differences.length;
    let probabilities = new Map([[0,1]]);
    for (let i=0; i<n; i++) {
      const next = new Map();
      for (const [sum,p] of probabilities) {
        for (const d of differences) next.set(sum+d,(next.get(sum+d) || 0) + p / n);
      }
      probabilities = next;
    }
    function quantile(q) {
      let cumulative = 0;
      for (const [sum,p] of [...probabilities].sort((a,b) => a[0] - b[0])) {
        cumulative += p;
        if (cumulative >= q) return sum / n;
      }
    }
    return [quantile(0.025), quantile(0.975)];
  }

  function compare(factor) {
    const baseline = [1,1,0,1,0,0,1,0,1,0,1,0];
    const variant = {
      code:   [1,0,1,1,1,0,1,0,1,1,1,0],
      search: [1,1,1,0,0,1,0,0,1,0,1,0],
      loss:   [1,0,0,1,1,0,0,0,1,0,0,1]
    }[factor];
    const differences = variant.map((v,i) => v - baseline[i]);
    const hits = row => row.reduce((a,b) => a + b,0);
    const delta = hits(differences) / differences.length;
    return {baseline, variant, differences, delta, interval:pairedInterval(differences),
      controlHits:hits(baseline), variantHits:hits(variant)};
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {sample, update, decision, decode, checkAnswer, compare, pairedInterval};
  }
  if (typeof document === 'undefined') return;
  const $ = id => document.getElementById(id);
  function lab(id, render) {
    const form = $(id).querySelector('form');
    const draw = () => render(form.elements);
    form.addEventListener('input', draw);
    form.addEventListener('reset', () => requestAnimationFrame(draw));
    draw();
  }

  lab('sample', controls => {
    const time = controls.clock.value;
    $('eventState').textContent = time === '10:05'
      ? '五分钟窗口已结束，记录收齐。D 未点击，E 点击。未展示的书没有这次曝光标签。'
      : time === '10:02' ? '点击尚未发生。D 和 E 都待定。' : '点击已经发生，日志还未收齐。只看当前入库记录，D 和 E 都待定。';
    const r = sample(controls.sampling.value);
    $('sampleResult').innerHTML = `<p>抽到难例 ${r.hardCount} 条、普通负例 ${r.easyCount} 条。样本点击率为 10 / ${10+r.kept} = <strong>${percent(r.raw)}</strong>。</p>
      <p>按抽样概率还原，10 / (10 + ${r.hardCount} × ${r.hard} + ${r.easyCount} × ${r.easy}) = <strong>${percent(r.corrected)}</strong>。</p>` +
      (r.hard === r.easy ? '试试多抽难例，看看统一乘 9 会发生什么。'
        : `把所有负例都乘 9 会得到 ${percent(10/(10+9*r.kept))}，因为两组的抽样概率不同。`);
  });

  let snapshot;
  lab('update', controls => {
    snapshot = update(controls.second.value,controls.frozen.checked);
    const r = snapshot;
    $('lookup').innerHTML = `<p><b>书号 [2,3] → 查表 [2,3,2] → 遮住补齐位，求均值 [2,2]</b></p>` +
      r.histories.map((row,i) => `<p>${row.map(id=>id || '补齐').join('、')} → ${row.map(id => id ? vector(vectors[id]) : '跳过').join(' ')} → ${vector(r.before[i].mean)}，得分 ${r.before[i].score.toFixed(4)}</p>`).join('');
    $('stepResult').textContent = `更新前损失 ${r.initialLoss.toFixed(6)}。C 出现 ${r.histories.flat().filter(id=>id==='C').length} 次，${controls.frozen.checked ? "已冻结书表，先猜哪些参数还会变。" : "先猜这一步会修改哪些参数。"}`;
    $('takeStep').disabled = false;
  });
  $('takeStep').addEventListener('click', () => {
    const r = snapshot;
    const paths = r.before.map((row,i) => row.ids.includes('C') ? vector(r.contributions[i]) : '[0, 0]');
    const frozen = $('update').querySelector('[name=frozen]').checked;
    $('stepResult').innerHTML = `<p>对 C 的两份导数为 ${paths.join(' + ')} = ${vector(r.gradient.C)}。${frozen?'书表冻结，只用这些数解释变化方向。':'按行先加再更新。'} C 从 [1, 1] 变为 <strong>${vector(r.table.C)}</strong>。</p>
      <p>w 的梯度为 ${r.weightGradient.toFixed(5)}，w 从 1 变为 ${r.weight.toFixed(5)}。固定这两条输入，损失从 ${r.initialLoss.toFixed(6)} 变为 <strong>${r.updatedLoss.toFixed(6)}</strong>。</p>`;
    $('takeStep').disabled = true;
  });

  lab('increment', controls => {
    const {baseline, chance} = controls;
    const r = decision(Number(baseline.value),Number(chance.value));
    $('incrementResult').innerHTML = `<p>按发后的访问概率会选甲。改看增量，甲为 80% − ${baseline.value}% = ${points(r.first)}，乙为 30% − 15% = ${points(r.second)}。</p>
      <p>等待的期望增量为 ${chance.value}% × 0.20 = ${points(r.wait)}。<strong>${r.action}</strong>。本例现在与等待同分时选等。</p>`;
  });

  lab('catalog', controls => {
    const r = decode(controls.model.value,controls.codebook.value,controls.live.value);
    $('codeMap').textContent = '码本 ' + Object.entries(r.map).map(([key,list])=>key+' → '+list.join('/')).join('，') +
      '。在架 ' + r.onShelf.join('、') + '。';
    const count = key => r.rows.filter(row=>row[key]).length + '/2';
    $('mapResult').innerHTML = r.rows.map(row => `<p>目标 ${row.target}，生成 ${row.code} → ${row.legal?'每步合法':'路径缺失'} → ${row.available.join('、') || '无可售书'}。${row.hit?'命中':row.unique?'送错书':'无法唯一交付'}。</p>`).join('') +
      `<p><strong>全路径合法 ${count('legal')}，唯一可售 ${count('unique')}，命中 ${count('hit')}。</strong>两次结果中是否出现唯一映射的新书 N？${r.cold?'是':'否'}。</p>`;
  });

  lab('answer', controls => {
    const full = controls.pool.selectedIndex === 0;
    const a = checkAnswer(full,controls.reply.value);
    $('answerResult').innerHTML = `<p>排序和理由　${a.ids.join(' → ')}。${a.reason}。</p><p>结构化输出　<code>${JSON.stringify({ids:a.ids})}</code></p>
      <p>原始首位是 E　${a.hit?'是':'否'}　｜　有效榜首命中 E　${a.validHit?'是':'否'}　｜　候选完整无重复　${a.valid?'是':'否'}　｜　理由有资料支持　${a.grounded?'是':'否'}　｜　解释对象在榜　${a.inList?'是':'否'}</p>
      <strong>${full ? '能解析书号后，还要逐项检查内容。' : '重排只能使用 D。若要找回 E，须重新召回，或允许生成端查询含 E 的全目录。'}</strong>`;
    const retry = controls.retry.value;
    const count = retry === 'new' ? 2 : 1;
    $('receiptResult').textContent = `服务端有 ${count} 笔记录，库存 30 → ${30-2*count}。` +
      (retry === 'unknown' ? '客户端只有超时，交付待核验。' : count === 1 ? '客户端核到原请求，恰好预留两本。' : '同一个意图执行了两次，多扣了两本。');
  });

  lab('compare', controls => {
    const guess = controls.guess.value;
    if (!guess) {
      $('comparison').textContent = '本轮换'+controls.factor.selectedOptions[0].textContent+'。选好预测再看对照。每格是一位读者，1 表示找对了，0 表示找错了。';
      return;
    }
    const r = compare(controls.factor.value);
    const lost = r.differences.flatMap((d,i) => d<0 ? [i+1] : []);
    $('comparison').innerHTML = `<p>${Number(guess)===Math.sign(r.delta)?'预测相符。':'和预测不同。'}每列对应同一条请求，1 为命中，0 为未命中。</p>
      <div class="paired">${r.baseline.map((b,i) => `<div><small>${i+1}</small><span>${b}</span><b>${r.variant[i]}</b></div>`).join('')}</div>
      <p>上排原方案 ${r.controlHits}/12，下排新方案 ${r.variantHits}/12。原来命中、后来漏掉的请求为第 ${lost.join('、')} 条。</p>
      <p><strong>差值 ${points(r.delta)}</strong>，配对重采样的 95% 百分位区间从 ${points(r.interval[0])} 到 ${points(r.interval[1])}。区间包含零，这组数据还难以判断总体方向。</p>`;
  });
})(globalThis);
