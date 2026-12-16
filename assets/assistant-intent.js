(function () {
  'use strict';
  const labels = ['personalized', 'cold', 'nature', 'music'];
  const repeat = document.getElementById('cpActualRepeat');
  const task = document.getElementById('cpActualTask');
  const tbody = document.getElementById('intentCells');
  const expected = {Q02:'cold', Q10:'cold', Q08:'nature', Q11:'music'};
  function renderIntent() {
    const rows = window.CapstoneEvidence.assistant.repetitions[Number(repeat.value)].rows;
    const matrix = labels.map(() => labels.map(() => 0));
    let selected;
    for (const row of rows) {
      const actual = labels.indexOf(expected[row.task_id] || 'personalized');
      const predicted = labels.indexOf(JSON.parse(row.responses[0].raw).goal);
      matrix[actual][predicted]++;
      if (row.task_id === task.value) selected = {actual, predicted};
    }
    tbody.replaceChildren();
    matrix.forEach((counts, i) => {
      const tr = tbody.insertRow();
      tr.insertCell().textContent = labels[i];
      counts.forEach((n, j) => {
        const cell = tr.insertCell();
        const active = selected.actual === i && selected.predicted === j;
        const value = document.createElement(active ? 'mark' : 'span');
        value.textContent = active ? n + ' ← ' + task.value : n;
        cell.append(value);
      });
    });
    document.getElementById('intentStage').textContent =
      task.value + ' · 真实 ' + labels[selected.actual] + ' → 首次预测 ' + labels[selected.predicted] +
      (task.value === 'Q09' ? '。首次列表 H、C 被拒绝，重建后 A、C 通过。' : '。');
  }
  repeat.addEventListener('change', renderIntent);
  task.addEventListener('change', renderIntent);
  renderIntent();
})();
