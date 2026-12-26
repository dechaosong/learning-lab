(function () {
  'use strict';
  function overflow(counts, capacity) {
    const drops = counts.map(n => Math.max(0, n - capacity));
    return { drops, total: drops.reduce((a, b) => a + b, 0) };
  }
  if (typeof module !== 'undefined') module.exports = { overflow };
  if (typeof document === 'undefined') return;
  const $ = id => document.getElementById(id);
  function render() {
    const capacity = Number($('routerCapacity').value);
    const actual = InferenceFoundationsEvidence.main.router.runs[Number($('ifSelect').value)].final.pre_capacity_load;
    $('routerDrops').innerHTML = [actual, [5, 6, 5]].map(counts => {
      const { drops, total } = overflow(counts, capacity);
      return '<tr><th scope="row">[' + counts.join(', ') + ']</th>' +
        counts.map((n, i) => '<td>' + (n - drops[i]) + ' / ' + drops[i] + '</td>').join('') +
        '<td>' + total + '</td></tr>';
    }).join('');
    $('routerLimit').textContent = capacity === 3 ?
      '16 条请求只有 9 个名额。即使均衡，也至少丢 7 条，单看总丢弃数分不出两种负载。' :
      '18 个名额足够容纳 16 条请求。但 E1 收到 8 条，超出 2 条，其他专家的空位不能代用。';
  }
  $('routerCapacity').addEventListener('change', render);
  $('ifSelect').addEventListener('change', render);
  $('ifReset').addEventListener('click', () => { $('routerCapacity').value = '3'; render(); });
  render();
})();
