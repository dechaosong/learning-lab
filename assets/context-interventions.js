(function (root) {
  'use strict';
  const paths = typeof module !== 'undefined' ? require('./reasoning-paths-core.js') : root.ReasoningPaths;
  const drafts = paths.run('wide', 'diverse').candidates;

  function countVotes(n, last) {
    const candidates = drafts.slice(0, n).map((c, i) => i === 5 ? { answer: last } : c);
    const counts = new Map();
    for (const {answer} of candidates) counts.set(answer, (counts.get(answer) || 0) + 1);
    const winner = paths.select(candidates, 'vote');
    const tie = [...counts.values()].filter(v => v === counts.get(winner)).length > 1;
    return { counts, winner, tie };
  }

  // Name embeddings feed two independent paths to a two-logit readout.
  function forward(names, source, site) {
    const h = names.map(name => name === '小林' ? 1 : -1);
    if (source) h[site] = source.h[site];
    const score = 2 * h[0] - h[2];
    const logits = [score, -score];
    return { h, logits, diff: logits[0] - logits[1] };
  }

  const clean = forward(['小林', '小周', '小周']);
  function patch(site) {
    if (![0, 1, 2, null].includes(site)) throw RangeError('请选择一个名字位置或保留交换句');
    const swapped = ['小周', '小林', '小林'];
    return forward(swapped, site === null ? null : clean, site);
  }
  if (typeof module !== 'undefined') module.exports = { countVotes, clean, patch };
  if (typeof document === 'undefined') return;

  const $ = id => document.getElementById(id);
  let votes = 0;
  function tally() {
    const last = Number($('voteLast').value);
    const { counts, winner, tie } = countVotes(votes, last);
    $('voteNext').disabled = votes === drafts.length;
    $('voteNext').draggable = votes < drafts.length;
    $('voteNext').textContent = votes === drafts.length ? '已投完' :
      '第 ' + (votes + 1) + ' 票 · ' + (votes === 5 ? last : drafts[votes].answer);
    $('voteBox').innerHTML = [16, 15, 12].map(answer => {
      const n = counts.get(answer) || 0;
      return '<div><strong>' + answer + '</strong> <span aria-hidden="true">' + '●'.repeat(n) + '</span> ' + n + ' 票</div>';
    }).join('');
    $('voteResult').textContent = votes + ' / 6 票。' + (votes ?
      (tie ? '最高票并列，按首次出现顺序选 ' : votes === 6 ? '最高票选 ' : '暂时领先的是 ') +
      winner + '。' + (votes === 6 ? '最高票占 3/6，恰好一半。' : '') : '从第一条终稿开始。');
  }
  function cast() {
    if (votes < drafts.length) { votes++; tally(); }
  }
  $('voteNext').addEventListener('click', cast);
  $('voteNext').addEventListener('dragstart', e => e.dataTransfer.setData('text/plain', 'vote-' + votes));
  $('voteBox').addEventListener('dragover', e => e.preventDefault());
  $('voteBox').addEventListener('drop', e => {
    e.preventDefault();
    if (e.dataTransfer.getData('text/plain') === 'vote-' + votes) cast();
  });
  $('voteLast').addEventListener('change', tally);
  $('voteReset').addEventListener('click', () => { votes = 0; $('voteLast').value = '12'; tally(); });
  tally();

  function render(site) {
    const base = patch(null), current = patch(site);
    const labels = ['首个名字', '第二个名字（路径外）', '递书人'];
    document.querySelectorAll('[data-patch]').forEach(b => {
      b.setAttribute('aria-pressed', String(site === Number(b.dataset.patch)));
    });
    $('patchTable').innerHTML = [clean, base, current].map((x, i) =>
      '<tr><th scope="row">' + ['原句', '交换句', '当前实验'][i] + '</th>' +
      x.h.map((v,j) => '<td>' + (i === 2 && j === site ? '<mark>' + v + '</mark>' : v) + '</td>').join('') +
      '<td>' + x.logits[0] + '</td><td>' + x.logits[1] + '</td><td><strong>' + x.diff + '</strong></td></tr>'
    ).join('');
    $('patchResult').textContent = (site === null ? '尚未替换。' :
      '只替换' + labels[site] + '的激活，' + base.h[site] + ' → ' + current.h[site] + '。') +
      '当前分数差 ' + current.diff + '，相对交换句变化 ' + (current.diff - base.diff) +
      '。' + (site === 1 ? '激活确实改变，但读出不使用这一项。' :
        site === 0 ? '偏好翻转，仍未恢复原句的分数差。' :
        site === 2 ? '差值回升，却还偏向小周。' : '预测哪处能使差值变正，再点选位置。');
  }
  document.querySelectorAll('[data-patch]').forEach(b => b.addEventListener('click', () => render(Number(b.dataset.patch))));
  $('patchReset').addEventListener('click', () => render(null));
  render(null);
})(globalThis);
