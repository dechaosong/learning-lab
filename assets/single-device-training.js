(function () {
  'use strict';
  const result = document.getElementById('memoryResult');
  const evidence = globalThis.TrainingSystemsEvidence;
  function separateIntervals() {
    const [stage, storage, estimate, peak] = result.textContent.split('\n');
    const title = document.createElement('strong');
    title.textContent = stage;
    const values = document.createElement('p');
    values.textContent = storage;
    const comparison = document.createElement('p');
    comparison.textContent = estimate;
    if (document.getElementById('parameterDtype').value === '2') {
      const parameterBytes = evidence.profile.baseline.after_update.parameter_bytes / 2;
      const needle = '"weights":' + parameterBytes;
      const idx = estimate.indexOf(needle);
      if (idx >= 0) {
        const valStart = idx + '"weights":'.length;
        const valEnd = valStart + String(parameterBytes).length;
        const changed = document.createElement('mark');
        changed.textContent = String(parameterBytes);
        comparison.replaceChildren(estimate.slice(0, valStart), changed, estimate.slice(valEnd));
      }
    }
    const interval = document.createElement('div');
    interval.style.border = '2px dashed #50768e';
    interval.style.padding = '1em';
    interval.textContent = '整步采集区间 · 预热并清梯度后 → 前向 → 反向 → 更新结束。' + peak;
    const trials = evidence.benchmark.summary;
    const bmmCount = mode => evidence.profile[mode].top_self_cpu_ops.find(item => item.op === 'aten::bmm').calls;
    const timing = document.createElement('p');
    timing.textContent = '另测 9 次，每次均不启用 profiler。普通前向中位数 ' +
      trials.baseline.median_ns / 1e6 + ' ms，重计算 ' + trials.checkpoint.median_ns / 1e6 +
      ' ms。带 profiler 的一步中，批量矩阵乘法 bmm 分别调用 ' + bmmCount('baseline') +
      ' 和 ' + bmmCount('checkpoint') + ' 次。';
    result.replaceChildren(title, values, comparison, interval, timing);
  }
  // The lesson-wide ledger writes the four lines synchronously before these handlers.
  for (const id of ['memoryNext', 'memoryReset', 'profileMode', 'parameterDtype']) {
    const control = document.getElementById(id);
    control.addEventListener(control.tagName === 'SELECT' ? 'change' : 'click', separateIntervals);
  }
  separateIntervals();
})();
