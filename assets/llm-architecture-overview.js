(function (root) {
  'use strict';
  function inventory(mode, batch, tokens, bytes) {
    if (!['train', 'infer'].includes(mode)) throw new Error('请选择训练或推理。');
    if (!Number.isInteger(batch) || batch < 1 || batch > 32 || !Number.isInteger(tokens) || tokens < 0 || tokens > 32 || ![4,8].includes(bytes)) {
      throw new Error('batch 须为 1–32 整数，缓存长度为 0–32 整数，元素字节数取 4 或 8。');
    }
    const weights = 212 * bytes;
    const gradients = mode === 'train' ? 212 * bytes : 0;
    const moments = mode === 'train' ? 2 * 212 * bytes : 0;
    const cacheElements = mode === 'infer' ? 2 * batch * 1 * tokens * 1 * 4 : 0;
    const cache = cacheElements * bytes;
    return {weights, gradients, moments, cacheElements, cache,
      accountedBytes: weights + gradients + moments + cache,
      excluded: ['activations', 'temporary buffers', 'allocator overhead', 'runtime objects']};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = {inventory};
  root.ArchitectureOverview = {inventory};
  if (typeof document === 'undefined') return;
  const ids = ['archMode','archBatch','archTokens','archBytes'];
  const read = id => document.getElementById(id);
  let example = false;
  function render() {
    try {
      const training = read('archMode').value === 'train';
      read('archTokens').disabled = training;
      const length = training ? 0 : read('archTokens').valueAsNumber;
      const r = inventory(read('archMode').value, read('archBatch').valueAsNumber, length, Number(read('archBytes').value));
      const labels = {weights:'参数',gradients:'梯度',moments:'AdamW 一、二阶矩',cache:'KV cache'};
      read('archRows').replaceChildren(...Object.entries(labels).map(([key,label]) => {
        const row = document.createElement('tr');
        const name = document.createElement('th'), value = document.createElement('td');
        name.scope='row';name.textContent=label;value.textContent=r[key]+' bytes';
        row.append(name,value);return row;
      }));
      read('archResult').textContent=`已计入项合计 ${r.accountedBytes} bytes（不含激活与运行时开销）；KV 元素共 ${r.cacheElements} 个。`;
      if (example && !training) {
        const positionBytes = 8 * Number(read('archBytes').value);
        read('archResult').textContent += ` 按图有效 3 + 5 = 8 个位置，占 ${8 * positionBytes} B；若按规则张量补齐到 2 × 5 = 10 个位置，则需 ${r.cache} B，多分配 ${2 * positionBytes} B。`;
      }
      read('archPhase').textContent=training
        ? '训练视角：按稳态 AdamW 统计参数、梯度与一、二阶矩（不包含推理阶段的 KV Cache）。'
        : '推理视角：权重只读，无梯度与优化器状态。T 表示当前已缓存的 token 数，会随生成过程持续增长。';
    } catch(error) { read('archRows').replaceChildren();read('archResult').textContent=error.message;read('archPhase').textContent='未计算；请修正输入。'; }
  }
  ids.forEach(id => read(id).addEventListener('input', () => {
    if (id === 'archBatch' || id === 'archTokens') example = false;
    render();
  }));
  read('archExample').addEventListener('click', () => {
    example = true;
    read('archMode').value = 'infer';
    read('archBatch').value = '2';
    read('archTokens').value = '5';
    read('archBytes').value = '4';
    render();
  });
  read('archReset').addEventListener('click',()=>{example=false;read('archMode').value='train';read('archBatch').value='1';read('archTokens').value='4';read('archBytes').value='4';render();});
  render();
})(typeof globalThis !== 'undefined' ? globalThis : window);
