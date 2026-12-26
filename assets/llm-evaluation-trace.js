(function () {
  'use strict';

  const id = key => document.getElementById(key);
  let openedTest = false;
  id('openDev').addEventListener('click', () => {
    id('paperResult').textContent = '甲卷上 A 对 5/8，B 对 6/8。还要核对长题的失分。' +
      (openedTest ? '乙卷已参与选方案，需要另留新题。' : '乙卷仍封存，等方案定型后再验收。');
  });
  id('openHoldout').addEventListener('click', () => {
    openedTest = true;
    id('paperResult').textContent = '乙卷上 A 对 6/8，B 对 4/8。你已在选方案时看过验收结果，不能再把乙卷当独立测试。';
  });
  id('resetPapers').addEventListener('click', () => {
    openedTest = false;
    id('paperResult').textContent = '两份都未打开。重做仅用于练习，真实验收仍须保留访问历史。';
  });

  const votes = ['红','蓝','蓝','红','蓝'].map((color, i) => {
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.addEventListener('change', tally);
    label.append(box, '第 ' + (i + 1) + ' 次 · ' + color + (color === '红' ? ' ✓' : ' ×'));
    id('evalVotes').append(label);
    return {color, box};
  });
  function tally() {
    const chosen = votes.filter(v => v.box.checked);
    const correct = chosen.filter(v => v.color === '红').length;
    id('voteResult').textContent = chosen.length !== 3 ? '已选 ' + chosen.length + ' 次，请正好选 3 次。' :
      '答对 ' + correct + '/3，至少一次命中' + (correct ? '达成' : '未达成') +
      '，多数票选' + (correct >= 2 ? '红（正确）' : '蓝（错误）') + '。';
  }
  function resetVotes() {
    votes.forEach((v, i) => { v.box.checked = i < 3; });
    tally();
  }
  id('voteReset').addEventListener('click', resetVotes);
  resetVotes();

  const {report, diagnostic} = window.EvaluationEvidence;
  const cases = report.matrix.map(row => {
    const result = row.retrieved;
    const claims = diagnostic.matrix.find(d => d.id === row.id).modes.retrieved.recognized_claims;
    const keys = row.query_keys;
    const colors = row.answer.split(' ');
    const hits = keys.filter(key => result.retrieved_records.some(s => s.startsWith('Item ' + key + ' is ')));
    const correct = keys.filter((key, i) => claims.some(([k,c]) => k === key && c === colors[i]));
    const words = result.text.split(' ');
    const format = words.length === keys.length && words.every(w => ['RED','BLUE','GREEN','YELLOW'].includes(w));
    return {row, result, hits, correct, format};
  });
  const select = id('traceCase');
  function show() {
    const {row, result, correct, format} = cases.find(c => c.row.id === select.value);
    id('traceRecords').textContent = result.retrieved_records.join(' ');
    id('tracePrompt').textContent = result.messages.map(m => m.role + ' · ' + m.content).join('\n');
    id('traceIds').textContent = result.prompt_ids.join(', ');
    id('traceOutput').textContent = result.text;
    id('traceGrade').textContent = '目标 ' + row.answer + '。正确覆盖 ' + (correct.join('、') || '无') +
      '，格式' + (format ? '通过' : '不符') + '，严格得分 ' + Number(result.correct) + '。';
  }
  function refresh() {
    const filter = id('epSelect').value;
    const rows = cases.filter(c => filter === 'all' || [c.row.position,c.row.task].includes(filter));
    const unique = new Set(rows.map(c => JSON.stringify(c.result.prompt_ids)));
    id('traceCount').textContent = '检索后不同输入 ' + unique.size + ' 份（按词元 ID 去重），共 ' + rows.length + ' 个条件。';
    select.replaceChildren();
    const body = id('traceRows');
    body.replaceChildren();
    for (const {row,result,hits,correct,format} of rows) {
      select.add(new Option(row.id, row.id));
      const count = '/' + row.query_keys.length;
      const line = body.insertRow();
      for (const value of [row.id, hits.length + count, correct.length + count, format ? '通过' : '不符', Number(result.correct)]) {
        line.insertCell().textContent = value;
      }
    }
    select.value = (rows.find(c => c.row.task === 'pair') || rows[0]).row.id;
    show();
  }
  select.addEventListener('change', show);
  id('epSelect').addEventListener('change', refresh);
  id('epReset').addEventListener('click', refresh);
  refresh();
})();
