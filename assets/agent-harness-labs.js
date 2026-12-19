(function () {
  'use strict';
  const C = window.AgentHarnessCore;
  const by = id => document.getElementById(id);
  const adapter = by('adapterLab');
  if (adapter) {
    const examples = {
      query: { tool: 'query', arguments: { max_price: 20 } },
      submit: { tool: 'submit', arguments: { items: ['A', 'B', 'C'], catalog_version: 'synthetic-catalog-v1' } },
      forbidden: { tool: 'delete_ledger', arguments: {} },
      finish: { tool: 'finish', arguments: { items: ['A', 'B', 'C'], catalog_version: 'synthetic-catalog-v1' } },
      wrong: { tool: 'finish', arguments: { items: ['A', 'B', 'D'], catalog_version: 'synthetic-catalog-v1' } }
    };
    function reset() { by('responseCase').value = 'query'; by('rawResponse').value = JSON.stringify(examples.query, null, 2); by('responseComplete').checked = true; by('allowWrite').checked = false; by('adapterOutput').textContent = '等待校验；没有任何工具调用。'; }
    by('responseCase').addEventListener('change', () => { by('rawResponse').value = JSON.stringify(examples[by('responseCase').value], null, 2); by('adapterOutput').textContent = '输入已变，旧结果失效。'; });
    ['rawResponse', 'responseComplete', 'allowWrite'].forEach(id => by(id).addEventListener('input', () => { by('adapterOutput').textContent = '输入已变，旧结果失效。'; }));
    by('checkResponse').addEventListener('click', () => {
      const r = C.validate(by('rawResponse').value, by('allowWrite').checked, by('responseComplete').checked);
      by('adapterOutput').textContent = r.ok ? '协议通过；尚未执行工具。' + (r.action.tool === 'finish' ? '\n结果 oracle（假设已获得 A/B/C 证据）：' + C.oracleReason(r.action.arguments.items, ['A', 'B', 'C']) : '\n下一步必须由宿主检查预算、任务状态并持久化操作。') : r.error;
    });
    by('resetAdapter').addEventListener('click', reset); reset();
  }
  const mode = by('loopLab') ? 'loop' : by('durableLab') ? 'durable' : null;
  if (!mode) return;
  let state;
  function render() {
    const ended = mode === 'loop' ? ['succeeded', 'failed'].includes(state.status) : state.phase === 'done';
    const status = ended ? '终止阶段 ' + state.phase + ' · 原因 ' + (state.reason || state.log.at(-1)) : '下一阶段 ' + state.phase;
    by('labStatus').textContent = state.status + ' · ' + status + ' · 工具尝试：' + state.attempts;
    if (mode === 'durable') {
      const retry = {precommit:'首次提交', 'new-key':'换键提交', conflict:'同键异参'};
      by('stepLab').textContent = state.phase === 'retry' ? (retry[state.fault] || '重放原回执') : '单步';
    }
    by('labTrace').textContent = state.log.join('\n') || '先预测结果，再点击单步。';
    by('labEvidence').textContent = mode === 'loop' ? '已收到证据：' + (state.evidence.join(', ') || '无') + '\n终止原因：' + (state.reason || '尚未终止') : '独立服务业务记录（本页内存）：' + JSON.stringify(state.ledger, null, 2) + '\n业务效果数：' + Object.keys(state.ledger).length + '\n客户端保存：' + JSON.stringify(state.saved);
    by('stepLab').disabled = ended;
    by('runLab').disabled = by('stepLab').disabled;
  }
  function reset() { state = mode === 'loop' ? new C.Loop({ fault: by('fault').value, budget: Number(by('budget').value) }) : new C.Durable(by('fault').value); render(); }
  by('stepLab').addEventListener('click', () => { state.step(); render(); });
  by('runLab').addEventListener('click', () => { for (let i = 0; i < 10; i++) state.step(); render(); });
  by('resetLab').addEventListener('click', reset);
  by('fault').addEventListener('change', reset);
  if (by('budget')) by('budget').addEventListener('change', reset);
  reset();
})();
