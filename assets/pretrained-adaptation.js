(function (root) {
  'use strict';
  function audit(tokens, prefix, mode) {
    if (!['normal', 'prompt', 'stop', 'shift'].includes(mode)) throw new Error('Unknown audit mode');
    const selected = tokens.filter(t => t.position > 0 && (mode === 'prompt' || t.supervised)
      && (mode !== 'stop' || t.position === prefix));
    const losses = selected.map(t => mode === 'shift' ? t.wrong_shift_nll : t.nll);
    if (!losses.length || losses.some(x => !Number.isFinite(x))) throw new Error('Invalid recorded token loss');
    return {count: selected.length, mean: losses.reduce((a, b) => a + b, 0) / losses.length,
      first: selected[0].position, predictor: selected[0].position - (mode === 'shift' ? 2 : 1), selected};
  }
  function choose(trials, mode) {
    return trials.filter(t => t.mode === mode).sort((a, b) => a.validation_nll - b.validation_nll || a.lr - b.lr)[0];
  }
  // Cross the factors independently so the order cannot predict the question.
  function pairedCases() {
    const colors = ['red', 'blue', 'green', 'yellow'], pairs = [];
    for (const k of colors) for (const z of colors) if (k !== z) {
      for (const reversed of [false, true]) for (const id of [91, 38]) {
        const facts = [['K' + id, k], ['Z' + id, z]];
        if (reversed) facts.reverse();
        const key = facts.map(row => row[1]).join(' ');
        const guess = facts[['red blue', 'green yellow'].includes(key) ? 0 : 1][1];
        pairs.push({facts: facts.map(row => row.join(': ')).join('; '), id, k, z, guess});
      }
    }
    return pairs;
  }
  const api = {audit, choose, pairedCases};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PretrainedAdaptation = api;
  if (typeof document === 'undefined') return;
  const data = root.PretrainedAdaptationEvidence;
  const $ = id => document.getElementById(id);
  const cell = (tag, text) => { const e = document.createElement(tag); e.textContent = String(text); return e; };
  function tableRows(id, rows) {
    const tbody = $(id); tbody.replaceChildren();
    rows.forEach(values => { const tr = document.createElement('tr'); values.forEach(v => tr.append(cell('td', v))); tbody.append(tr); });
  }
  const explanations = {
    normal: '只监督答案、消息结束符与换行：57 个输入位置产生 3 个有效目标，第一位答案由位置 53 的 logit 预测。',
    prompt: '把提示词也纳入监督后，有效目标数变成 56。模型会被要求复述 system/user 提示文本，这相当于改变了训练目标。',
    stop: '只保留颜色词本身，有效目标数降为 1，不再监督消息结束符。这里仅基于已有前向损失重新计算均值。',
    shift: '正确对应是 53 → 54，多右移一位会误用 52 → 54；虽然张量形状兼容且分母同样是 3，却在用错位前缀算损失。'
  };
  function renderAudit() {
    const mode = $('paAuditMode').value, result = audit(data.audit.tokens, data.audit.prefix_length, mode);
    $('paTargetCount').textContent = result.count;
    $('paAuditNll').textContent = result.mean.toFixed(6);
    $('paPredictor').textContent = result.predictor + ' → ' + result.first;
    $('paAuditExplanation').textContent = explanations[mode];
    tableRows('paTokenRows', result.selected.map(t => [t.position, t.id, t.piece,
      t.position - (mode === 'shift' ? 2 : 1), (mode === 'shift' ? t.wrong_shift_nll : t.nll).toFixed(6)]));
  }
  function renderScores() {
    const split = $('paSplit').value, names = {frozen: '冻结基线', full: '全参数 SFT', lora: 'LoRA-SFT'};
    tableRows('paScoreRows', ['frozen', 'full', 'lora'].map(mode => {
      const score = data.evaluations[mode].evaluation[split];
      const trial = mode === 'frozen' ? null : choose(data.trials, mode);
      return [names[mode], score.correct + ' / ' + score.total, score.nll_per_target_token.toFixed(6),
        trial ? trial.trainable_parameters.toLocaleString('en-US') : '0',
        trial ? (trial.peak_process_rss_bytes / 1024 ** 3).toFixed(3) + ' GiB' : '未单列测量'];
    }));
    const mode = $('paModel').value, score = data.evaluations[mode].evaluation[split];
    $('paResponseTitle').textContent = names[mode] + ' · ' + (split === 'test' ? '8 条窄任务测试集' : '6 条通用能力保留探针');
    tableRows('paAligned',score.generation.map(r=>[r.id,...Object.keys(names).map(key=>{
      const item=data.evaluations[key].evaluation[split].generation.find(x=>x.id===r.id);
      return item.response+' · '+(item.stopped_with_eos?'EOS':'达到上限');
    })]));
    tableRows('paResponseRows', score.generation.map(r => [r.id, r.answer, r.response,
      r.exact ? '匹配' : '未匹配', r.stopped_with_eos ? 'EOS' : '达到 8 token 上限']));
    $('paScoreExplanation').textContent = split === 'test'
      ? '该集合检验同一合成模板下的 8 个新物品编号；因为训练、验证和测试共享颜色词与句式，这只衡量窄任务上的适配效果。'
      : '未严格匹配不代表事实答错。例如冻结基线回答“2 + 2 is 4.”，事实正确却因多余文字被严格规则判错；而两种微调模型都只输出“2”，格式简短却答错了事实。请对照完整回答判断退化。';
  }
  const pairs = pairedCases();
  function renderPair() {
    const p = pairs[Number($('paPair').value) - 1];
    $('paFacts').textContent = 'Catalog: ' + p.facts + '.';
    tableRows('paProbeResults', ['k','z'].map(key => [
      'What color is ' + key.toUpperCase() + p.id + '?', p[key], p.guess, p.guess === p[key] ? '命中' : '失败'
    ]));
  }
  $('paPair').addEventListener('input', renderPair);
  renderPair();
  $('paAuditMode').addEventListener('change', renderAudit);
  ['paSplit', 'paModel'].forEach(id => $(id).addEventListener('change', renderScores));
  $('paReset').addEventListener('click', () => {
    $('paPair').value = '1'; renderPair(); $('paAuditMode').value = 'normal'; $('paSplit').value = 'test'; $('paModel').value = 'frozen'; renderAudit(); renderScores();
  });
  renderAudit(); renderScores();
})(typeof globalThis !== 'undefined' ? globalThis : this);
