(function () {
  'use strict';
  function matrix(m, name) {
    if (!Array.isArray(m) || !m.length || !Array.isArray(m[0]) || !m[0].length) throw new Error(name + ' 必须是非空矩阵。');
    const width = m[0].length;
    if (m.some(row => !Array.isArray(row) || row.length !== width || row.some(v => !Number.isFinite(v)))) throw new Error(name + ' 必须是矩形且全部数值有限。');
    return width;
  }
  function stableSoftmax(logits) {
    if (!Array.isArray(logits) || !logits.length || logits.some(v => !Number.isFinite(v))) throw new Error('Softmax 需要一行有限分数；本实验不接受空行或无穷值。');
    const max = Math.max(...logits);
    const exps = logits.map(v => Math.exp(v - max));
    const sum = exps.reduce((a,b) => a+b,0);
    return exps.map(v => v/sum);
  }
  function attention(Q, K, V, scaled = true) {
    const dk = matrix(Q, 'Q'), kd = matrix(K, 'K'), dv = matrix(V, 'V');
    if (dk !== kd || K.length !== V.length) throw new Error('Q/K 的坐标数必须一致，K/V 的 Token 数必须一致。');
    const raw = Q.map(q => K.map(k => q.reduce((s,x,i) => s+x*k[i],0)));
    if (raw.some(row => row.some(x => !Number.isFinite(x)))) throw new Error('点积溢出，请缩小输入数值。');
    const scores = raw.map(row => row.map(x => x / (scaled ? Math.sqrt(dk) : 1)));
    const weights = scores.map(stableSoftmax);
    const output = weights.map(row => Array.from({length:dv}, (_,d) => row.reduce((s,a,j) => s+a*V[j][d],0)));
    if (output.some(row => row.some(x => !Number.isFinite(x)))) throw new Error('输出超出可表示范围。');
    return {raw, scores, weights, output};
  }
  const api = {stableSoftmax, attention};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;
  const $ = id => document.getElementById(id), fmt = x => Math.abs(x) < 5e-7 ? '0' : x.toFixed(6).replace(/\.?0+$/, '') || '0';
  const vf = v => '[' + v.map(fmt).join(', ') + ']';
  const initial = () => ({Q:[[1,0],[0,1],[1,1]], K:[[1,0],[0,1],[1,1]], V:[[2,0],[0,2],[2,2]]});
  let data = initial(), phase = 0, selectedRow = 0, selectedKey = 0, snapshot = null, player = null;
  const names = ['我', '喜欢', '猫'];
  function pulseEl(el) {
    if (!el || !el.classList) return;
    el.classList.remove('anim-pulse');
    void el.offsetWidth;
    el.classList.add('anim-pulse');
  }
  function updateStagePills() {
    const strip = $('attentionStageStrip');
    if (!strip || typeof strip.querySelectorAll !== 'function') return;
    strip.querySelectorAll('[data-stage-pill]').forEach(pill => {
      const n = Number(pill.dataset.stagePill);
      if (pill.classList) {
        pill.classList.toggle('active', phase > 0 && n === phase);
        pill.classList.toggle('done', phase > 0 && n < phase);
      }
    });
  }
  function highlightInputRows() {
    if (typeof document.querySelectorAll !== 'function') return;
    ['Q', 'K', 'V'].forEach(name => {
      const box = $(name + 'Inputs');
      if (!box || typeof box.querySelectorAll !== 'function') return;
      box.querySelectorAll('tbody tr').forEach((tr, i) => {
        if (!tr.classList) return;
        const active = (name === 'Q' && i === selectedRow) ||
          (name === 'K' && (phase === 1 || i === selectedKey)) ||
          (name === 'V' && phase === 4);
        tr.classList.toggle('selected', active);
      });
    });
  }
  function renderFlowDiagram(result) {
    const svg = $('attentionFlowDiagram');
    if (!svg) return;
    if (phase === 0) { svg.hidden = true; svg.innerHTML = ''; return; }
    svg.hidden = false;
    const shortFmt = x => Math.abs(x) < 5e-4 ? '0' : Number(x.toFixed(2)).toString();
    const shortVec = v => '[' + v.map(shortFmt).join(', ') + ']';
    const stages = [
      { n: 1, x: 8, title: '① Q·Kᵀ 点积', line1: 'q=' + shortVec(data.Q[selectedRow]), line2: 'S=' + shortVec(result.raw[selectedRow]) },
      { n: 2, x: 168, title: '② ÷ √2 缩放', line1: 'd_k = 2', line2: 'L=' + shortVec(result.scores[selectedRow]) },
      { n: 3, x: 328, title: '③ Softmax', line1: '按行和 = 1', line2: 'A=' + shortVec(result.weights[selectedRow]) },
      { n: 4, x: 488, title: '④ 加权求和 V', line1: 'Σ a·V → z' + (selectedRow + 1), line2: shortVec(result.output[selectedRow]) }
    ];
    const parts = ['<title>当前 Query「' + names[selectedRow] + '」的四阶段实时计算流</title>'];
    stages.forEach((st, idx) => {
      const isActive = phase === st.n, isDone = phase > st.n, unlocked = phase >= st.n;
      const fill = isActive ? '#edf2ff' : isDone ? '#eaf6f2' : '#f6f8fc';
      const stroke = isActive ? '#3866d9' : isDone ? '#188778' : '#cbd7e8';
      const titleFill = isActive ? '#264b95' : isDone ? '#176f60' : '#7b8fa6';
      const sw = isActive ? '2.2' : '1.2';
      const dash = unlocked ? '' : ' stroke-dasharray="4 3"';
      parts.push('<rect x="' + st.x + '" y="18" width="144" height="106" rx="10" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '"' + dash + '/>');
      parts.push('<text x="' + (st.x + 12) + '" y="42" font-size="12.5" font-weight="700" fill="' + titleFill + '">' + st.title + '</text>');
      parts.push('<text x="' + (st.x + 12) + '" y="68" font-size="11.5" fill="' + (unlocked ? '#23364b' : '#8a9cb0') + '">' + (unlocked ? st.line1 : '待展开') + '</text>');
      parts.push('<text x="' + (st.x + 12) + '" y="94" font-size="11.5" font-weight="' + (isActive ? '700' : '500') + '" fill="' + (unlocked ? titleFill : '#9aa9bc') + '">' + (unlocked ? st.line2 : '—') + '</text>');
      if (st.n === 3 && unlocked) {
        result.weights[selectedRow].forEach((a, j) => {
          const bw = Math.max(2, Math.round(36 * a));
          parts.push('<rect x="' + (st.x + 12 + j * 42) + '" y="106" width="36" height="8" rx="3" fill="#dce6f7"/><rect x="' + (st.x + 12 + j * 42) + '" y="106" width="' + bw + '" height="8" rx="3" fill="' + (isActive ? '#3866d9' : '#188778') + '"/>');
        });
      }
      if (idx < 3) {
        const ax = st.x + 144, activeArrow = phase > st.n;
        parts.push('<path d="M' + (ax + 2) + ' 71 H' + (ax + 14) + '" stroke="' + (activeArrow ? '#3866d9' : '#b7c6dc') + '" stroke-width="2"/><path d="M' + (ax + 11) + ' 66 L' + (ax + 16) + ' 71 L' + (ax + 11) + ' 76" fill="none" stroke="' + (activeArrow ? '#3866d9' : '#b7c6dc') + '" stroke-width="2"/>');
      }
    });
    svg.innerHTML = parts.join('');
  }
  function createInputs() {
    ['Q','K','V'].forEach(name => {
      $(name + 'Inputs').innerHTML = '<table class="matrix-table attention-input-table"><caption>' + name + ' · 3 × 2</caption><thead><tr><th>Token</th><th>坐标 1</th><th>坐标 2</th></tr></thead><tbody>' + data[name].map((row,i) => '<tr><th scope="row">' + names[i] + '</th>' + row.map((x,j) => '<td><input type="number" min="-1000" max="1000" step="any" value="' + x + '" data-matrix="' + name + '" data-row="' + i + '" data-col="' + j + '" aria-label="' + name + '，' + names[i] + '，坐标 ' + (j+1) + '"></td>').join('') + '</tr>').join('') + '</tbody></table>';
    });
  }
  function readInputs() {
    const candidate = initial();
    for (const input of document.querySelectorAll('[data-matrix]')) {
      const raw = input.value.trim(), val = Number(raw);
      if (!raw || !Number.isFinite(val) || Math.abs(val) > 1000) {
        input.setAttribute('aria-invalid', 'true');
        throw new Error('请填写 −1000 到 1000 的有限坐标；空值不按 0 计算。结果暂不可用。');
      }
      input.removeAttribute('aria-invalid');
      candidate[input.dataset.matrix][Number(input.dataset.row)][Number(input.dataset.col)] = val;
    }
    data = candidate;
  }
  function matrixHTML(m, caption, heat) {
    return '<table class="matrix-table"><caption>' + caption + '</caption><thead><tr><th>Query ↓ / ' + (m[0].length === 3 ? 'Key' : '坐标') + ' →</th>' + m[0].map((_,j) => '<th>' + (m[0].length === 3 ? names[j] : j+1) + '</th>').join('') + '</tr></thead><tbody>' + m.map((row,i) => '<tr class="' + (selectedRow === i ? 'selected' : '') + '"><th scope="row">' + names[i] + '</th>' + row.map((x,j) => '<td ' + (heat ? 'style="background:rgba(56,102,217,' + (0.06+0.45*x) + ')"' : '') + ' class="' + (selectedRow === i && selectedKey === j && m[0].length === 3 ? 'focus-cell' : '') + '">' + fmt(x) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
  }
  function syncSliders() {
    ['qX','qY'].forEach((id,j) => {
      const val = data.Q[selectedRow][j];
      $(id).value = Math.max(-4, Math.min(4, val));
      $(id+'Value').textContent = fmt(val) + (Math.abs(val)>4 ? '（超出滑块范围；可在表格编辑）' : '');
    });
  }
  function render(animate) {
    const blocks = document.querySelectorAll('[data-attn-stage]');
    try { readInputs(); } catch (e) {
      $('attentionError').textContent = e.message;
      blocks.forEach(el => { el.hidden = true; });
      const flowSvg = $('attentionFlowDiagram');
      if (flowSvg) { flowSvg.hidden = true; flowSvg.innerHTML = ''; }
      $('attentionNext').disabled = true; $('attentionAll').disabled = true; $('pinAttention').disabled = true;
      updateStagePills();
      if (player) player.sync();
      return;
    }
    $('attentionError').textContent = '';
    $('attentionNext').disabled = phase >= 4; $('attentionAll').disabled = false; $('pinAttention').disabled = false;
    const result = attention(data.Q,data.K,data.V), plain = attention(data.Q,data.K,data.V,false);
    syncSliders();
    blocks.forEach(el => { el.hidden = Number(el.dataset.attnStage) > phase; });
    updateStagePills();
    highlightInputRows();
    renderFlowDiagram(result);
    const labels = ['0 / 4 · 准备 Q、K、V', '1 / 4 · 两两点积 QKᵀ', '2 / 4 · 除以 √2', '3 / 4 · 每行独立 Softmax', '4 / 4 · 汇总 V，得到 Z'];
    $('attentionStep').textContent = labels[phase] + '；当前追踪 Query「' + names[selectedRow] + '」、Key「' + names[selectedKey] + '」。';
    const q = data.Q[selectedRow], k = data.K[selectedKey];
    $('rawMatrix').innerHTML = matrixHTML(result.raw, 'S = QKᵀ · 3 × 3');
    $('rawDetail').textContent = 'S[' + (selectedRow+1) + ',' + (selectedKey+1) + '] = ' + q[0] + ' × ' + k[0] + ' + ' + q[1] + ' × ' + k[1] + ' = ' + fmt(result.raw[selectedRow][selectedKey]);
    $('scoreMatrix').innerHTML = matrixHTML(result.scores, 'L = S / √2 · 3 × 3');
    $('scaleDetail').textContent = '当前格：' + fmt(result.raw[selectedRow][selectedKey]) + ' / √2 = ' + fmt(result.scores[selectedRow][selectedKey]) + '。分母来自 Key 的 2 个坐标，不是 3 个 Token。';
    $('weightMatrix').innerHTML = matrixHTML(result.weights, 'A = softmax(L)，按行 · 3 × 3', true);
    const row = result.scores[selectedRow], max = Math.max(...row), exps = row.map(x => Math.exp(x-max)), total = exps.reduce((a,b) => a+b,0);
    $('expCompare').innerHTML=`<table class="matrix-table"><caption>Query ${selectedRow+1} · 直接指数与稳定算法</caption><tr><th>来源</th><th>exp(L)</th><th>exp(L−m)</th><th>稳定分母</th><th>权重</th></tr>${row.map((v,i)=>`<tr><td>${i+1}</td><td>${Number.isFinite(Math.exp(v))?Math.exp(v).toExponential(3):'溢出'}</td><td>${fmt(exps[i])}</td><td>${fmt(total)}</td><td>${fmt(result.weights[selectedRow][i])}</td></tr>`).join('')}</table>`;
    $('softmaxDetail').textContent = '选中行 L = ' + vf(row) + '；m = ' + fmt(max) + '；exp(L − m) = ' + vf(exps) + '；分母 Σ exp = ' + fmt(total) + '；每项除分母 → ' + vf(result.weights[selectedRow]);
    $('rowSums').textContent = '三行各自求和：' + result.weights.map(row => row.reduce((a,b) => a+b,0).toFixed(6)).join(' / ') + '。整张矩阵的和为 3，不是 1。';
    $('outputMatrix').innerHTML = matrixHTML(result.output, 'Z = AV · 3 × 2');
    $('valueDetail').textContent = 'z' + (selectedRow+1) + ' = ' + result.weights[selectedRow].map((a,j) => fmt(a) + ' × ' + vf(data.V[j])).join(' + ') + ' = ' + vf(result.output[selectedRow]);
    $('contributionTable').innerHTML = '<table class="matrix-table"><caption>当前 Query 的各项贡献</caption><thead><tr><th>来源</th><th>aᵢⱼ</th><th>aᵢⱼ × Vⱼ[1]</th><th>aᵢⱼ × Vⱼ[2]</th></tr></thead><tbody>' + result.weights[selectedRow].map((a,j) => '<tr><th>' + names[j] + '</th><td>' + fmt(a) + '</td><td>' + fmt(a*data.V[j][0]) + '</td><td>' + fmt(a*data.V[j][1]) + '</td></tr>').join('') + '</tbody></table>';
    $('scaleCompare').textContent = '同一行，不缩放：' + vf(plain.weights[selectedRow]) + '；标准 √2 缩放：' + vf(result.weights[selectedRow]) + '。比较的是相同 Q/K 下的权重。';
    $('snapshotCompare').textContent = snapshot ? '保存的 z' + (selectedRow+1) + ' = ' + vf(snapshot.output[selectedRow]) + '；当前 = ' + vf(result.output[selectedRow]) + '；Δ权重 = ' + vf(result.weights[selectedRow].map((v,i)=>v-snapshot.weights[selectedRow][i])) + '；差值 Δz = ' + vf(result.output[selectedRow].map((x,j) => x-snapshot.output[selectedRow][j])) + '。保存时的 Query：' + vf(snapshot.Q[selectedRow]) + '。' : '尚未保存对照。点击“保存当前输出作对照”，再改一个 Q/K/V 坐标，观察 Δz。';
    const out = result.output[selectedRow];
    $('outputDiagram').innerHTML = '<title>当前 Query 的加权汇总</title><desc>三个来源的注意力权重及输出向量，精确数值同时显示在表格中。</desc>' + result.weights[selectedRow].map((a,j) => '<path d="M118 ' + (40+j*70) + ' L260 110" stroke="#3866d9" stroke-width="' + (1+12*a) + '" opacity=".55"/><rect x="8" y="' + (20+j*70) + '" width="110" height="40" rx="9" fill="#edf2f8"/><text x="20" y="' + (45+j*70) + '">' + names[j] + ' · ' + a.toFixed(3) + '</text>').join('') + '<rect x="260" y="85" width="210" height="55" rx="10" fill="#e5f3ee"/><text x="272" y="108">输出 z' + (selectedRow+1) + '</text><text x="272" y="128" font-size="13">[' + out.map(x=>(Math.abs(x)<5e-4?0:x).toFixed(3)).join(', ') + ']</text>';
    if (animate && phase > 0) {
      const activeBlock = typeof document.querySelector === 'function' ? document.querySelector('[data-attn-stage="' + phase + '"]') : null;
      pulseEl(activeBlock);
      pulseEl($('attentionFlowDiagram'));
      if (phase === 4) pulseEl($('outputDiagram'));
    }
    if (player) player.sync();
  }
  document.querySelectorAll('.attention-editors').forEach(el => el.addEventListener('input', () => render(false)));
  $('queryRow').addEventListener('change', () => { selectedRow = Number($('queryRow').value); render(false); });
  $('keyCol').addEventListener('change', () => { selectedKey = Number($('keyCol').value); render(false); });
  ['qX','qY'].forEach((id,j) => $(id).addEventListener('input', () => {
    document.querySelector('[data-matrix="Q"][data-row="' + selectedRow + '"][data-col="' + j + '"]').value = $(id).value;
    render(false);
  }));
  $('attentionNext').addEventListener('click', () => { if (player) player.stop(); phase = Math.min(4, phase+1); render(true); });
  $('attentionAll').addEventListener('click', () => { if (player) player.stop(); phase = 4; render(true); });
  $('attentionReset').addEventListener('click', () => { if (player) player.stop(); data=initial(); phase=0; selectedRow=0; selectedKey=0; snapshot=null; $('queryRow').value='0'; $('keyCol').value='0'; createInputs(); render(false); });
  $('pinAttention').addEventListener('click', () => {
    if (player) player.stop();
    try { readInputs(); const result=attention(data.Q,data.K,data.V); snapshot={weights:result.weights,output:result.output,Q:data.Q.map(r=>r.slice())}; phase=4; render(true); } catch(e) { $('attentionError').textContent=e.message; }
  });
  $('zeroQuery').addEventListener('click', () => { if (player) player.stop(); data.Q[selectedRow]=[0,0]; createInputs(); phase=4; render(true); });
  $('largeQuery').addEventListener('click', () => { if (player) player.stop(); data.Q[selectedRow]=[1000,0]; createInputs(); phase=4; render(true); });
  $('equalValues').addEventListener('click', () => { if (player) player.stop(); data.V=[[2,-1],[2,-1],[2,-1]]; createInputs(); phase=4; render(true); });
  const hints = {
    'attention-weight-exercise': '本题只有两个 Key：点积 [1, 0] 先除 √2，再对两个指数求和作为分母。',
    'attention-output-exercise': '第一坐标来自 2a₁ + 0a₂。请用 Value 的坐标，不要把 Key 再乘进去。',
    'attention-shape-exercise': '先得到 3 × 4 的 A，再乘 4 × 5 的 V；输出保留 V 的列数。'
  };
  Object.entries(hints).forEach(([id, hint]) => {
    const form = $(id);
    if (!form) return;
    form.addEventListener('submit', () => {
      const input = form.querySelector('input'), feedback = form.querySelector('.feedback');
      if (feedback.dataset.state === 'incorrect' && input.value.trim() && Number.isFinite(Number(input.value))) feedback.textContent += ' ' + hint;
    });
  });
  createInputs();
  const workbench = typeof document.querySelector === 'function' ? document.querySelector('.attention-workbench') : null;
  const toolbar = $('attentionNext') && $('attentionNext').parentNode;
  if (globalThis.Lesson && typeof globalThis.Lesson.attachPlayer === 'function' && toolbar) {
    player = globalThis.Lesson.attachPlayer({
      mount: toolbar,
      insert: 'after',
      label: 'Attention 四阶段自动演示',
      total: 4,
      current: () => phase,
      step: () => {
        if (phase >= 4) return false;
        const prev = phase;
        phase = Math.min(4, phase + 1);
        render(true);
        if ($('attentionError').textContent) { phase = prev; return false; }
        return phase < 4;
      },
      reset: () => {
        phase = 0;
        render(false);
      },
      describe: (idx, max) => {
        const notes = [
          '准备就绪 · 点击播放逐步追踪 Q → K → Softmax → V',
          '① 选定 Query「' + names[selectedRow] + '」与全部 Key 做点积 QKᵀ',
          '② 点积除以 √d_k = √2 缩放打分',
          '③ 按行 Softmax 归一化成和为 1 的权重',
          '④ 权重加权求和 V，得到输出 z' + (selectedRow + 1)
        ];
        return idx + ' / ' + max + ' · ' + (notes[idx] || '');
      },
      intervalMs: 1100,
      stopOnContainer: workbench
    });
  }
  render(false);
})();
