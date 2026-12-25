(function (root) {
  'use strict';
  function shape(a, name) {
    if (!Array.isArray(a) || !a.length || !Array.isArray(a[0]) || !a[0].length || a.some(r => !Array.isArray(r) || r.length !== a[0].length || r.some(v => !Number.isFinite(v)))) throw new Error(name + ' 必须是非空、等宽、有限数值矩阵');
    return [a.length, a[0].length];
  }
  function multiply(a, b) {
    const [rows, width] = shape(a, '左矩阵'), [inner, cols] = shape(b, '右矩阵');
    if (width !== inner) throw new Error('矩阵相乘的内侧维数不一致');
    const out = Array.from({length:rows}, (_, i) => Array.from({length:cols}, (_, j) => a[i].reduce((sum, x, k) => sum + x * b[k][j], 0)));
    shape(out, '计算结果'); return out;
  }
  function attention(q, k, v) {
    const [, d] = shape(q, 'Q'), [nk, kd] = shape(k, 'K'), [nv] = shape(v, 'V');
    if (d !== kd || nk !== nv) throw new Error('Q/K 坐标数或 K/V 长度不匹配');
    const scores = q.map(row => k.map(key => row.reduce((s, x, j) => s + x * key[j], 0) / Math.sqrt(d)));
    shape(scores, '分数');
    const weights = scores.map(row => { const m = Math.max(...row), e = row.map(x => Math.exp(x - m)), s = e.reduce((a,b) => a+b,0); return e.map(x => x/s); });
    return {scores, weights, output:multiply(weights,v)};
  }
  function multiHead(queryInput, memoryInput, heads, wo) {
    shape(queryInput, '查询序列'); shape(memoryInput, '来源序列');
    if (!Array.isArray(heads) || !heads.length) throw new Error('至少需要一个头');
    const results = heads.map(h => { const q = multiply(queryInput,h.wq), k = multiply(memoryInput,h.wk), v = multiply(memoryInput,h.wv); return {q,k,v,...attention(q,k,v)}; });
    const concat = queryInput.map((_, i) => results.flatMap(h => h.output[i]));
    return {heads:results, concat, output:multiply(concat,wo)};
  }
  function batchedMultiHead(queries, memories, heads, wo) {
    if (!Array.isArray(queries) || !queries.length || !Array.isArray(memories) || queries.length !== memories.length) throw new Error('Batch 必须非空且一一配对');
    return queries.map((q,b) => multiHead(q,memories[b],heads,wo));
  }
  function fixture(mode = 'self', scale = 1, duplicate = false) {
    const x = [[1,1],[1,0],[0,1]], y = [[1,0],[0,1]];
    const first = {wq:[[1],[0]],wk:[[1],[0]],wv:[[2],[0]]};
    const second = duplicate ? {wq:[[1],[0]],wk:[[1],[0]],wv:[[2],[0]]} : {wq:[[0],[1]],wk:[[0],[scale]],wv:[[0],[2]]};
    return {queryInput:mode === 'cross' ? y : x, memoryInput:mode === 'reverse' ? y : x, heads:[first,second], wo:[[1,1],[1,-1]]};
  }
  const api = {shape,multiply,attention,multiHead,batchedMultiHead,fixture};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MultiHeadLab = api;
  if (typeof document === 'undefined') return;
  const $ = id => document.getElementById(id);
  if (!$('mhaMode')) return;
  let step = 0, saved = null;
  const fmt = x => Math.abs(x) < 0.0000005 ? '0' : Number(x.toFixed(6)).toString();
  function table(a, name, heat = false) {
    return '<table class="matrix-table"><caption>' + name + ' · ' + a.length + ' × ' + a[0].length + '</caption><thead><tr><th scope="col">行 / 列</th>' + a[0].map((_,j) => '<th scope="col">' + (j+1) + '</th>').join('') + '</tr></thead><tbody>' + a.map((r,i) => '<tr><th scope="row">' + (i+1) + '</th>' + r.map(x => '<td' + (heat ? ' style="background:rgba(56,102,217,' + (0.04+0.34*x) + ')"' : '') + '>' + fmt(x) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
  }
  function render() {
    const f = fixture($('mhaMode').value,Number($('mhaScale').value),$('mhaDuplicate').checked);
    const r = multiHead(f.queryInput,f.memoryInput,f.heads,f.wo), nq = f.queryInput.length, nk = f.memoryInput.length;
    const modeLabels = { self: '自注意力（X → X）', cross: '交叉注意力（Y → X）', reverse: '交叉注意力反向（X → Y）' };
    $('mhaScaleValue').textContent = $('mhaDuplicate').checked ? '复制中，滑块停用' : $('mhaScale').value;
    const rowSel = $('mhaRow');
    const prevRow = Math.min(nq - 1, Math.max(0, Number(rowSel.value) || 0));
    if (rowSel.options && rowSel.options.length !== nq) {
      rowSel.innerHTML = Array.from({length: nq}, (_, i) => '<option value="' + i + '">第 ' + (i + 1) + ' 行</option>').join('');
    }
    rowSel.value = String(prevRow);
    const query = prevRow;
    $('mhaProducts').innerHTML = r.heads.map((h, i) => `<p><mark>头 ${i + 1} · 第 ${query + 1} 行</mark> ${h.weights[query].map((w, j) => fmt(w) + ' × ' + fmt(h.v[j][0])).join(' + ')} → 拼接坐标 ${i + 1} = ${fmt(h.output[query][0])}</p>`).join('');
    $('mhaScale').disabled = $('mhaDuplicate').checked;
    $('mhaInputs').innerHTML = '<div class="table-scroll">' + table(f.queryInput, 'Xq：产生 Q') + '</div><div class="table-scroll">' + table(f.memoryInput, 'Xkv：产生 K / V') + '</div>';
    $('mhaShape').textContent = 'B = 1，H = 2，Tq = ' + nq + '，Tk = ' + nk + '，dk = dv = 1 → 权重 A: [1, 2, ' + nq + ', ' + nk + '] → 输出: [1, ' + nq + ', 2]';
    $('mhaParameters').innerHTML = f.heads.map((h, i) => '<div class="card"><h4>头 ' + (i + 1) + ' 的参数</h4>' + ['wq', 'wk', 'wv'].map(k => '<p class="equation">' + k.toUpperCase() + ' = [' + h[k].map(r => r[0]).join('; ') + ']（2 × 1）</p>').join('') + '</div>').join('');
    $('mhaProjections').innerHTML = r.heads.map((h, i) => '<div class="head-panel"><h4>头 ' + (i + 1) + '</h4>' + ['q', 'k', 'v'].map(k => '<div class="table-scroll">' + table(h[k], k.toUpperCase()) + '</div>').join('') + '</div>').join('');
    $('mhaWeights').innerHTML = r.heads.map((h, i) => '<div class="head-panel"><h4>头 ' + (i + 1) + '</h4><div class="table-scroll">' + table(h.scores, 'QKᵀ / √1') + '</div><div class="table-scroll">' + table(h.weights, 'A：沿 Key 轴归一化', true) + '</div><p class="small">各行权重之和：' + h.weights.map(row => fmt(row.reduce((s, x) => s + x, 0))).join(' / ') + '</p></div>').join('');
    $('mhaHeadOutputs').innerHTML = r.heads.map((h, i) => '<div class="table-scroll">' + table(h.output, '头 ' + (i + 1) + '：AV') + '</div>').join('');
    $('mhaFinal').innerHTML = '<div class="table-scroll">' + table(r.concat, '按同一 Query 拼接') + '</div><div class="table-scroll">' + table(f.wo, 'WO：混合头坐标') + '</div><div class="table-scroll">' + table(r.output, '最终输出') + '</div>';
    const a = r.heads[0].output[query][0], b = r.heads[1].output[query][0];
    $('mhaDetail').textContent = '第 ' + (query + 1) + ' 行：[' + fmt(a) + ', ' + fmt(b) + '] × WO = [' + fmt(a + b) + ', ' + fmt(a - b) + ']。拼接保留两个独立坐标，输出投影 WO 才做加减混合。';
    $('mhaCompare').textContent = !saved ? '可先点击“保存当前输出作对照”，再调整头 2 参数或切换来源模式进行对比。' : saved.output.length !== nq ? '已保存结果的 Query 数为 ' + saved.output.length + '，当前为 ' + nq + '；序列长度不同，无法逐行对比。' : '与已保存结果相比，每行输出的最大绝对差：' + r.output.map((row, i) => fmt(Math.max(...row.map((v, j) => Math.abs(v - saved.output[i][j]))))).join(' / ');
    if (saved) $('mhaCompare').textContent = '对照基准（' + (modeLabels[saved.source] || saved.source) + '，头 2 缩放 s = ' + saved.scale + '）：' + $('mhaCompare').textContent;
    document.querySelectorAll('[data-mha-step]').forEach(el => { el.hidden = Number(el.dataset.mhaStep) > step; });
    $('mhaStep').textContent = '已展开 ' + step + ' / 4 步：' + ['先查看输入与参数', '投影得到各头 Q / K / V', '各头独立打分与归一化', '各头按权重汇总 Value', '特征拼接并做输出投影'][step];
    $('mhaNext').disabled = step === 4;
    return r;
  }
  $('mhaRow').addEventListener('change',render);
  $('mhaMode').addEventListener('change',render); $('mhaScale').addEventListener('input',render); $('mhaDuplicate').addEventListener('change',render);
  $('mhaNext').addEventListener('click',() => { step = Math.min(4,step+1); render(); });
  $('mhaAll').addEventListener('click',() => { step=4; render(); });
  $('mhaSave').addEventListener('click',() => { step=4; saved={output:render().output,source:$('mhaMode').value,scale:$('mhaScaleValue').textContent}; render(); });
  $('mhaReset').addEventListener('click',() => { step=0;saved=null;$('mhaRow').value='0';$('mhaMode').value='self';$('mhaScale').value='1';$('mhaDuplicate').checked=false;render(); });
  render();
})(typeof globalThis !== 'undefined' ? globalThis : this);
