(function (root) {
  'use strict';
  if (typeof document === 'undefined') return;
  const R = root.ReasoningPaths, $ = id => document.getElementById(id);
  if (!$('rp-induction-graph')) return;
  const esc = root.Lesson.escape;
  const marker = '<defs><marker id="rp-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="#3265b4"/></marker><marker id="rp-arrow-green" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="#247f69"/></marker></defs>';
  function renderInduction() {
    const r = R.induction($('rp-query').value, $('rp-break').checked), match = r.matches[0];
    let s = '<svg viewBox="0 0 740 300" role="img" aria-labelledby="rp-induction-title rp-induction-desc"><title id="rp-induction-title">前项匹配与后项读取的两步归纳路径</title><desc id="rp-induction-desc">' + esc(r.output ? '当前查询 ' + r.query + ' 匹配位置 ' + (match + 1) + ' 保存的前项标签，读取 ' + r.output : '没有前项标签与当前查询匹配，示意算法不输出') + '</desc>' + marker;
    s += '<text x="22" y="28" class="rp-strong">① 写入前项　② query 匹配前项，读取后项</text>';
    r.tokens.forEach((token, i) => {
      const x = 30 + i * 140;
      s += '<rect x="' + x + '" y="49" width="110" height="49" rx="8" class="' + (i === 4 || i === match ? 'rp-visited' : 'rp-pending') + '"/><text x="' + (x + 55) + '" y="80" text-anchor="middle" class="rp-strong">' + esc(token) + (i === 4 ? ' · query' : '') + '</text><text x="' + (x + 55) + '" y="124" text-anchor="middle" class="rp-small">前项：' + esc(r.previous[i] || '无') + '</text>';
      if (i && i < 4) s += '<path d="M' + (x - 34) + ' 99 Q' + (x - 15) + ' 126 ' + (x + 12) + ' 120" fill="none" stroke="#3265b4" stroke-width="2" marker-end="url(#rp-arrow)"/>';
    });
    if (r.output) {
      const x = 85 + match * 140, xBlue = x + 22, xGreen = x - 22;
      const blueLabelX = Math.min(585, Math.round((xBlue + 645) / 2));
      const greenLabel = match >= 3
        ? '<text x="' + (xGreen - 12) + '" y="257" text-anchor="end" class="rp-small">从匹配位置读取 token 内容</text>'
        : '<text x="' + Math.round((xGreen + 570) / 2) + '" y="245" text-anchor="middle" class="rp-small">从匹配位置读取 token 内容</text>';
      s += '<path d="M645 100V196H' + xBlue + 'V135" fill="none" stroke="#3265b4" stroke-width="3" marker-end="url(#rp-arrow)"/><text x="' + blueLabelX + '" y="214" text-anchor="middle" class="rp-small">query = ' + esc(r.query) + '，匹配的是前项标签</text><path d="M' + xGreen + ' 100V253H570" fill="none" stroke="#247f69" stroke-width="3" marker-end="url(#rp-arrow-green)"/><rect x="572" y="228" width="135" height="48" rx="8" class="rp-revised"/><text x="639" y="258" text-anchor="middle" class="rp-strong">读取 value：' + esc(r.output) + '</text>' + greenLabel;
    } else s += '<rect x="30" y="208" width="675" height="62" rx="8" class="rp-pending"/><text x="367" y="246" text-anchor="middle">重复匹配已断开：本示意不提供下一 token</text>';
    if (r.output) {
      const labelX = 85 + match * 140;
      s += '<rect x="' + (labelX - 38) + '" y="108" width="76" height="23" fill="white"/><text x="' + labelX + '" y="124" text-anchor="middle" class="rp-small">前项：' + esc(r.previous[match]) + '</text>';
    }
    $('rp-induction-graph').innerHTML = s + '</svg>';
    $('rp-induction-result').textContent = r.output ? '当前位置是 ' + r.query + '。位置 ' + (match + 1) + ' 保存了前项 ' + r.query + '，于是从该位置读出 ' + r.output + '。输出来自匹配后的读取，不是直接复制当前 query。' : '没有可匹配的前项标签；本算法返回“无匹配”。真实模型仍可能根据其他电路或统计规律预测，不能由此声称它一定不会回答。';
  }
  let cursor = 0;
  function current() { return R.run($('rp-plan').value, $('rp-fixture').value, $('rp-scorer').value); }
  function renderBudget() {
    const r = current(), visible = r.events.slice(0, cursor), finished = cursor >= r.events.length;
    const selectedId = r.plan.selector === 'score'
      ? r.candidates.reduce((a, b) => b.score > a.score ? b : a).id : null;
    const reached = (id, kind) => visible.some(e => e.id === id && e.kind === kind);
    const cost = visible.reduce((sum, e) => sum + e.cost, 0);
    let s = '<svg viewBox="0 0 820 540" role="img" aria-labelledby="rp-tree-title rp-tree-desc"><title id="rp-tree-title">固定候选路径、修订与答案聚合</title><desc id="rp-tree-desc">蓝色表示已经生成，绿色表示已修订，虚线表示未访问。当前已花费 ' + cost + ' 单位。' + (finished ? '最终选择 ' + r.selected : '尚未完成选择') + '。</desc><text x="135" y="24" class="rp-strong">初稿 · 每条 2 单位</text><text x="373" y="24" class="rp-strong">修订 · 每条 2 单位</text><text x="586" y="24" class="rp-strong">终稿 / 评分</text><circle cx="48" cy="225" r="33" fill="#f0f4fa" stroke="#72839a"/><text x="48" y="222" text-anchor="middle">同一</text><text x="48" y="241" text-anchor="middle">题目</text>';
    r.order.forEach((id, row) => {
      const p = R.paths[id], y = 44 + row * 65, generated = reached(id, 'generate'), revised = reached(id, 'revise'), scored = reached(id, 'score');
      const final = revised ? p.revision : p;
      s += '<path d="M81 225L117 ' + (y + 24) + '" fill="none" stroke="' + (generated ? '#3a6cc7' : '#bdc5d0') + '"' + (generated ? '' : ' stroke-dasharray="4 4"') + '/><rect x="118" y="' + y + '" width="223" height="49" rx="7" class="' + (generated ? 'rp-visited' : 'rp-pending') + '"/><text x="129" y="' + (y + 19) + '" class="rp-small">' + (row + 1) + ' · ' + esc(p.label) + '</text><text x="129" y="' + (y + 39) + '" class="rp-strong">' + esc(p.expression) + ' = ' + p.answer + '</text>';
      if (r.plan.revise) {
        s += '<path d="M341 ' + (y + 24) + 'H363" stroke="' + (revised ? '#247f69' : '#bdc5d0') + '"/><rect x="363" y="' + y + '" width="178" height="49" rx="7" class="' + (revised ? 'rp-revised' : 'rp-pending') + '"/><text x="373" y="' + (y + 19) + '" class="rp-small">' + esc(p.revision.note) + '</text><text x="373" y="' + (y + 39) + '">' + esc(p.revision.expression) + ' = ' + p.revision.answer + '</text>';
      } else s += '<path d="M341 ' + (y + 24) + 'H541" stroke="' + (generated ? '#3a6cc7' : '#bdc5d0') + '"' + (generated ? '' : ' stroke-dasharray="4 4"') + '/><text x="439" y="' + (y + 17) + '" text-anchor="middle" class="rp-small">本方案不修订</text>';
      const eligible = generated && (!r.plan.revise || revised) && (r.plan.selector !== 'score' || scored);
      const selectedPath = r.plan.selector === 'score' ? id === selectedId : final.answer === r.selected;
      s += '<path d="M541 ' + (y + 24) + 'H561" stroke="#bdc5d0"/><rect data-path="' + id + '" x="562" y="' + y + '" width="143" height="49" rx="7" class="' + (finished && eligible && selectedPath ? 'rp-selected' : eligible ? 'rp-visited' : 'rp-pending') + '"/><text x="633" y="' + (y + 20) + '" text-anchor="middle">' + (eligible ? '答案 ' + final.answer : '尚未访问完') + '</text><text x="633" y="' + (y + 39) + '" text-anchor="middle" class="rp-small">' + (scored ? '评分 ' + r.candidates.find(c => c.id === id).score.toFixed(2) + ' · +1' : eligible ? '参与答案聚合' : '不参与选择') + '</text>';
      if (eligible) s += '<path d="M705 ' + (y + 24) + 'L764 450" stroke="#8297b6" fill="none"/>';
    });
    s += '<rect x="118" y="450" width="675" height="72" rx="9" class="rp-visited"/><text x="134" y="474" class="rp-strong">' + (finished ? (r.plan.selector === 'vote' ? '按最终答案聚合 → ' + r.selected : '按终稿评分选最高 → ' + r.selected) : '沿路径逐步消耗预算，再执行选择') + '</text>';
    const counts = new Map();
    if (finished) for (const c of r.candidates) counts.set(c.answer, (counts.get(c.answer) || 0) + 1);
    s += '<text x="134" y="500">' + esc(finished ? [...counts].map(([answer, count]) => answer + '：' + count + ' 条').join('　 /　 ') + (r.plan.selector === 'score' ? '；按单条评分取最高分，不按答案合并。' : '；路径文字不同也按答案归组。') : '虚线候选完全公开，但未访问的路径不进入投票或评分选择。') + '</text></svg>';
    $('rp-tree').innerHTML = s;
    $('rp-next').disabled = finished;
    $('rp-scorer').disabled = r.plan.selector !== 'score';
    $('rp-progress').textContent = '已执行 ' + Math.min(cursor, r.events.length) + ' / ' + r.events.length + ' 步；已花费 ' + cost + ' / 12 单位；本方案完成需 ' + r.cost + '，当前剩余预算 ' + (12 - cost) + '。' + (visible.length ? '最近一步：' + visible[visible.length - 1].text + '。' : '点击“下一步”观察访问路径。');
    if (finished) {
      const evaluation = R.judge(r.candidates, r.selected, 15);
      $('rp-result').textContent = '系统选择 ' + r.selected + '，独立算术判卷：' + (evaluation.selectedCorrect ? '正确' : '错误') + '。终稿候选中至少一条正确：' + (evaluation.oracleHit ? '是（本题 oracle 命中 = 1）' : '否（本题 oracle 命中 = 0）') + '。参考值 15 只用于这一步判卷，不参与投票、评分或修订。';
    } else $('rp-result').textContent = '当前未提交最终答案。生成器、修订结果和评分均来自公开固定样例；没有调用模型，也没有在选择时读取参考答案。';
  }
  ['rp-query', 'rp-break'].forEach(id => $(id).addEventListener('change', renderInduction));
  ['rp-plan', 'rp-fixture', 'rp-scorer'].forEach(id => $(id).addEventListener('change', () => { cursor = 0; renderBudget(); }));
  $('rp-next').addEventListener('click', () => { cursor++; renderBudget(); });
  $('rp-all').addEventListener('click', () => { cursor = current().events.length; renderBudget(); });
  $('rp-reset').addEventListener('click', () => { $('rp-plan').value = 'wide'; $('rp-fixture').value = 'diverse'; $('rp-scorer').value = 'misled'; cursor = 0; renderBudget(); });
  $('rp-fixture-details').innerHTML = Object.entries(R.paths).map(([id, p]) => '<li><strong>' + esc(id + ' · ' + p.label) + '</strong>：' + esc(p.expression) + ' = ' + p.answer + '；修订为 ' + esc(p.revision.expression) + ' = ' + p.revision.answer + '（' + esc(p.revision.note) + '）。初稿评分 [误导 / 较有用] = ' + p.scores.join(' / ') + '；修订评分 = ' + p.revision.scores.join(' / ') + '。</li>').join('');
  renderInduction(); renderBudget();
})(typeof globalThis !== 'undefined' ? globalThis : window);
