(function (g) {
  'use strict';

  function view(trace, index) {
    const i = Math.max(0, Math.min(trace.events.length - 1, Number(index) || 0));
    return {
      index: i,
      total: trace.events.length,
      event: trace.events[i],
      counts: trace.counts,
      offered: trace.offered,
      final_free_blocks: trace.final_free_blocks
    };
  }

  if (typeof module !== 'undefined') module.exports = { view };
  if (typeof document === 'undefined') return;

  const data = g.InferenceEvidence;
  const select = document.getElementById('serviceTrace');
  const slider = document.getElementById('serviceEvent');
  const firstHit = data.lifecycle.events.findIndex(e => e.event === 'token' && e.request === 'R1' && e.generated === 1);

  document.getElementById('serviceHit').addEventListener('click', () => {
    select.value = 'lifecycle';
    slider.max = data.lifecycle.events.length - 1;
    slider.value = firstHit;
    render();
  });

  function showReferences(trace, index) {
    const panel = document.getElementById('serviceSharing');
    panel.textContent = '';
    if (trace === data.lifecycle && index === firstHit) {
      const event = trace.events[index];
      const pool = event.prefix_kv_bytes;
      panel.innerHTML = `<div class="note"><strong>同一提示词，三处引用</strong>
        <p>R0 → 原始 KV（${pool} B）</p>
        <p>R1 → <mark>克隆 KV（${pool} B）</mark> ← 前缀缓存池</p>
        <p>① 按引用累加，活跃请求加前缀池为 ${event.live_kv_bytes} + ${pool} = ${event.live_kv_bytes + pool} B。② 对克隆去重，逻辑 KV 为 ${2 * pool} B。</p>
        <p>③ 按底层存储去重，R0 的 K、V 视图共用 ${3 * pool / 2} B 的 QKV，克隆的 K 和 V 各 ${pool / 2} B，合计 <strong>${5 * pool / 2} B</strong>。这是按实现复算的 storage 字节，三项都不含 logits 和运行时开销。</p></div>`;
    }
    if (trace === data.cutoff) {
      const released = trace.events.slice(0, index + 1).filter(e => e.event === 'release');
      panel.innerHTML = '<p>达到调度上限后逐项归还预留块，仍在排队的请求直接退出队列。</p>' +
        released.map(e => {
          const admission = trace.events.find(x => x.event === 'admit' && x.request === e.request);
          const blocks = admission?.reserved_blocks || [];
          return `<span class="token">${e.request} 归还 ${blocks.length} 块 ${blocks.map(b => '▣' + b).join(' ')}</span>`;
        }).join('');
    }
  }

  function render() {
    const t = data[select.value];
    slider.max = t.events.length - 1;
    const v = view(t, slider.value);
    slider.value = v.index;
    const nextBtn = document.getElementById('serviceNext');
    if (nextBtn) nextBtn.disabled = v.index >= v.total - 1;
    showReferences(t, v.index);
    document.getElementById('serviceTraceOutput').textContent =
      `已保存的真实 CPU 执行记录；事件 ${v.index + 1}/${v.total}\n` +
      `${JSON.stringify(v.event, null, 2)}\n` +
      `整次运行：${JSON.stringify(v.counts)}；offered=${v.offered}；最终空闲块=${v.final_free_blocks}/16`;
  }

  select.addEventListener('change', () => { slider.value = 0; render(); });
  slider.addEventListener('input', render);
  document.getElementById('serviceNext').addEventListener('click', () => {
    slider.value = Number(slider.value) + 1;
    render();
  });
  document.getElementById('serviceLast').addEventListener('click', () => {
    slider.value = data[select.value].events.length - 1;
    render();
  });
  document.getElementById('serviceReset').addEventListener('click', () => {
    select.value = 'normal';
    slider.value = 0;
    render();
  });

  render();
})(typeof globalThis !== 'undefined' ? globalThis : this);
