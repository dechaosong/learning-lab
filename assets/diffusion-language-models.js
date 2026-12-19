(function () {
  'use strict';

  const vocabulary = [['晴', '雨'], ['撑伞', '收伞']];
  const fields = ['天气', '动作'];
  const counts = [[20, 40], [35, 5]];

  // Predict one field using only the visible value in the other field.
  function conditional(position, canvas) {
    const other = canvas[1 - position];
    const weights = [0, 1].map(value => {
      if (position === 0) return other === null ? counts[value][0] + counts[value][1] : counts[value][other];
      return other === null ? counts[0][value] + counts[1][value] : counts[other][value];
    });
    const total = weights[0] + weights[1];
    return weights.map(weight => weight / total);
  }

  function trainingExample(clean, time, draws) {
    if (!(time > 0 && time <= 1)) throw new RangeError('遮挡率须在 (0, 1] 内');
    const input = clean.map((word, i) => draws[i] < time ? null : word);
    const terms = input.map((word, i) => {
      if (word !== null) return null;
      const probability = conditional(i, input)[clean[i]];
      return { probability, loss: -Math.log(probability) / time };
    });
    return { input, terms, loss: terms.reduce((sum, term) => sum + (term ? term.loss : 0), 0) };
  }

  function denoiseStep(canvas, policy) {
    // Every head reads the same frozen input. Write selected proposals together.
    const proposals = canvas.map((word, i) => {
      if (word !== null) return null;
      const distribution = conditional(i, canvas);
      const best = distribution[1] > distribution[0] ? 1 : 0;
      return { best, confidence: distribution[best], distribution };
    });
    const open = [0, 1].filter(i => proposals[i] !== null);
    if (open.length === 0) throw new Error('本轮画布已经完成');
    let selected;
    if (policy === 'parallel') selected = open;
    else if (policy === 'right') selected = [open[open.length - 1]];
    else if (policy === 'confidence') {
      selected = [open.reduce((best, i) => proposals[i].confidence > proposals[best].confidence ? i : best)];
    } else throw new Error('未知的写回规则');
    const after = canvas.map((word, i) => selected.includes(i) ? proposals[i].best : word);
    return { before: canvas.slice(), proposals, selected, after };
  }

  if (typeof module !== 'undefined') module.exports = { conditional, trainingExample, denoiseStep };
  if (typeof document === 'undefined') return;

  const byId = id => document.getElementById(id);
  const wordAt = (i, value) => value === null ? '[MASK]' : vocabulary[i][value];
  const percent = p => (100 * p).toFixed(1).replace(/\.0$/, '') + '%';

  function tile(label, word, explanation, state) {
    const element = document.createElement('div');
    element.className = 'dm-tile';
    element.dataset.state = state;
    for (const [tag, text] of [['small', label], ['strong', word], ['span', explanation]]) {
      const child = document.createElement(tag);
      child.textContent = text;
      element.append(child);
    }
    return element;
  }

  const clean = [0, 1];
  function renderTraining() {
    const time = Number(byId('dmTime').value) / 100;
    const draws = byId('dmDraws').value === 'weather' ? [.22, .72] : [.72, .22];
    const example = trainingExample(clean, time, draws);
    byId('dmTimeLabel').textContent = time.toFixed(1);
    byId('dmDrawSummary').textContent = '固定遮挡抽样数 u = (' + draws.join(', ') + ')。每格在 u < t 时被遮住。';
    byId('dmTrainInput').replaceChildren(...example.input.map((value, i) =>
      tile(fields[i], wordAt(i, value), 'u = ' + draws[i].toFixed(2), value === null ? 'mask' : 'visible')));
    byId('dmTrainTerms').replaceChildren(...example.terms.map((term, i) => term ?
      tile('监督 ' + fields[i], wordAt(i, clean[i]), '正确词概率 ' + percent(term.probability) + ' · 贡献 ' + term.loss.toFixed(3), 'contribution') :
      tile(fields[i], '仅作条件', '这一格贡献 0', 'idle')));
    const n = example.terms.filter(Boolean).length;
    byId('dmTrainReadout').textContent = '本次遮住 ' + n + ' 格，整张卡的加权损失 = ' + example.loss.toFixed(3) + '。' +
      (n === 0 ? '这次抽样恰好没有监督位置。' : n === 1 ? '另一格仍在输入中，提供条件信息。' : '两个位置都只能使用各自的边缘分布。');
  }

  let canvas = [null, null];
  let round = 0;
  let last = null, previous=null;
  function renderDecode() {
    const before = last ? last.before : canvas;
    byId('dmRound').textContent = round ? '第 ' + round + ' 轮' : '初始画布';
    byId('dmDecodeInput').replaceChildren(...before.map((word, i) =>
      tile(fields[i], wordAt(i, word), word === null ? '待预测' : '已写回，作为条件', word === null ? 'mask' : 'visible')));
    byId('dmProposals').replaceChildren(...before.map((word, i) => {
      const proposal = last && last.proposals[i];
      if (!last) return tile(fields[i], '待运行', '点击“运行一轮”', 'idle');
      if (!proposal) return tile(fields[i], '沿用', '这一格已有词', 'idle');
      const chosen = last.selected.includes(i);
      const label = chosen ? '本轮写回' : '候选暂缓';
      return tile(fields[i] + ' · ' + label, wordAt(i, proposal.best),
        '候选概率 ' + percent(proposal.confidence), chosen ? 'contribution' : 'hold');
    }));
    byId('dmDecodeOutput').replaceChildren(...canvas.map((word, i) =>
      tile(fields[i], wordAt(i, word), word === null ? '保留掩码' : '已固定', word === null ? 'mask' : 'visible')));
    byId('dmNext').disabled = canvas.every(word => word !== null);
    let message = '两格共用同一次前向的输入。先猜哪一个候选会写回。';
    if (last) {
      const chosen = last.selected.map(i => wordAt(i, canvas[i])).join('、');
      message = '本轮写回“' + chosen + '”。';
      if (canvas.includes(null)) message += ' 下一轮会用刚写回的词重算剩下那格。';
      else message += ' 最终组合在原卡堆中占 ' + counts[canvas[0]][canvas[1]] + '/100；共走了 ' + round + ' 轮。';
    }
    if (previous) previous.proposals.forEach((p, i) => {
      if (p && !previous.selected.includes(i)) message += ' 上一轮暂缓了“' + wordAt(i, p.best) + '”（' + percent(p.confidence) + '），加入新写回的条件后本轮已重新计算。';
    });
    byId('dmDecodeReadout').textContent = message + '（每格均取条件概率最高的候选词。）';
  }
  function resetDecode() {
    canvas = [null, null];
    round = 0;
    last = null; previous=null;
    renderDecode();
  }

  byId('dmTime').addEventListener('input', renderTraining);
  byId('dmDraws').addEventListener('change', renderTraining);
  byId('dmNext').addEventListener('click', () => {
    previous=last;
    last = denoiseStep(canvas, byId('dmPolicy').value);
    canvas = last.after;
    round++;
    renderDecode();
  });
  byId('dmReset').addEventListener('click', resetDecode);
  byId('dmPolicy').addEventListener('change', resetDecode);
  renderTraining();
  renderDecode();
})();
