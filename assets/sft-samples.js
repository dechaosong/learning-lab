(function (root) {
  'use strict';
  // Original teaching protocol v1. These IDs are not a real model's vocabulary.
  const specials = ['<BOS>', '<SYS>', '<USR>', '<AST>', '<EOT>', '<EOS>', '<START>', '<S>', '<U>', '<A>', '<TURN>', '<END>'];
  const templates = {
    a: { bos: '<BOS>', system: '<SYS>', user: '<USR>', assistant: '<AST>', eot: '<EOT>', eos: '<EOS>' },
    b: { bos: '<START>', system: '<S>', user: '<U>', assistant: '<A>', eot: '<TURN>', eos: '<END>' }
  };
  const samples = [
    { instruction: '简答', turns: [{ question: '1+1?', answer: '2' }, { question: '再加1?', answer: '3' }] },
    { instruction: '翻译', turns: [{ question: 'cat', answer: '猫' }] },
    { instruction: '', turns: [{ question: '2+2?', answer: '4' }] }
  ];
  const enc = new TextEncoder();
  function requireText(value, name) {
    if (typeof value !== 'string' || !value.trim()) throw new Error(name + '必须是非空文本。');
    for (const char of value) {
      const code = char.codePointAt(0);
      if (code >= 0xD800 && code <= 0xDFFF) throw new Error(name + '含孤立代理码，不能无损 UTF-8 编码。');
    }
    if (specials.some(token => value.includes(token))) throw new Error(name + '含本实验保留控制标记；请改写正文，避免与协议混淆。');
    return value;
  }
  function toMessages(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('原始样本必须是一个对象。');
    if (!Array.isArray(raw.turns) || raw.turns.length < 1 || raw.turns.length > 8) throw new Error('turns 必须有 1–8 轮。');
    if (raw.instruction !== undefined && typeof raw.instruction !== 'string') throw new Error('instruction 必须是文本。');
    const messages = [];
    if (raw.instruction && raw.instruction.trim()) messages.push({ role: 'system', content: requireText(raw.instruction, 'instruction') });
    raw.turns.forEach((turn, i) => {
      if (!turn || typeof turn !== 'object') throw new Error('第 ' + (i + 1) + ' 轮必须是对象。');
      messages.push({ role: 'user', content: requireText(turn.question, 'question') });
      messages.push({ role: 'assistant', content: requireText(turn.answer, 'answer') });
    });
    if (messages.reduce((n, m) => n + enc.encode(m.content).length, 0) > 1200) throw new Error('教学工作台最多支持 1200 个正文 UTF-8 字节，请缩短样本。');
    return messages;
  }
  function roleIssues(messages) {
    const issues = [];
    let expected = 'user';
    messages.forEach((m, i) => {
      if (m.role === 'system' && i === 0) return;
      if (m.role !== expected) issues.push('消息 ' + i + ' 应为 ' + expected + '，实际为 ' + m.role + '（本示例要求严格交替）。');
      expected = expected === 'user' ? 'assistant' : 'user';
    });
    return issues;
  }
  function serialize(messages, templateKey, mode, fault) {
    const t = templates[templateKey];
    if (!t) throw new Error('未知教学模板。');
    if (!['train', 'generate', 'prefill'].includes(mode)) throw new Error('未知用途。');
    const parts = [];
    let offset = 0;
    function add(text, role, kind, message) {
      parts.push({ text, role, kind, message, start: offset, end: offset + text.length });
      offset += text.length;
    }
    add(t.bos, 'protocol', 'bos', -1);
    if (fault === 'bos') add(t.bos, 'protocol', 'duplicate', -1);
    messages.forEach((m, i) => {
      if (!['system', 'user', 'assistant'].includes(m.role)) throw new Error('本示例不支持角色 ' + m.role + '；需要扩展协议，不能静默转成 user。');
      add(t[m.role], m.role, 'header', i);
      add(m.content, m.role, 'content', i);
      if (!(mode === 'prefill' && i === messages.length - 1)) {
        add(t.eot, m.role, 'eot', i);
        if (fault === 'separator' && i === 0) add(t.eot, m.role, 'duplicate', i);
      }
    });
    if (mode === 'train') add(t.eos, 'protocol', 'eos', -1);
    if (mode === 'generate') add(t.assistant, 'assistant', 'generation-header', messages.length);
    return { text: parts.map(p => p.text).join(''), parts };
  }
  function tokenize(text) {
    if (typeof text !== 'string') throw new Error('待编码值必须是文本。');
    const tokens = [];
    let i = 0;
    while (i < text.length) {
      const special = specials.find(s => text.startsWith(s, i));
      if (special) {
        tokens.push({ id: specials.indexOf(special), display: special, start: i, end: i + special.length, special: true });
        i += special.length;
      } else {
        const char = String.fromCodePoint(text.codePointAt(i));
        const cp = char.codePointAt(0);
        if (cp >= 0xD800 && cp <= 0xDFFF) throw new Error('孤立代理码不能无损编码。');
        const bytes = enc.encode(char);
        bytes.forEach((byte, b) => tokens.push({ id: 32 + byte, display: '0x' + byte.toString(16).toUpperCase().padStart(2, '0'), start: i, end: i + char.length, char, byteIndex: b, byteCount: bytes.length, special: false }));
        i += char.length;
      }
    }
    return tokens;
  }
  function decode(ids) {
    let text = '', bytes = [];
    function flush() { if (bytes.length) { text += new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(new Uint8Array(bytes)); bytes = []; } }
    ids.forEach(id => {
      if (!Number.isInteger(id)) throw new Error('Token ID 必须是整数。');
      if (id >= 0 && id < specials.length) { flush(); text += specials[id]; }
      else if (id >= 32 && id <= 287) bytes.push(id - 32);
      else throw new Error('未知 Token ID：' + id + '；拒绝静默替换。');
    });
    flush();
    return text;
  }
  function build(raw, options) {
    const o = Object.assign({ template: 'a', expected: 'a', mode: 'train', fault: 'none', maxTokens: 128 }, options);
    if (!templates[o.expected]) throw new Error('未知期望模板。');
    if (!['none', 'role', 'bos', 'separator', 'truncate'].includes(o.fault)) throw new Error('未知错误注入。');
    if (!Number.isInteger(o.maxTokens) || o.maxTokens < 1 || o.maxTokens > 2000) throw new Error('Token 上限应为 1–2000 的整数。');
    const messages = toMessages(raw);
    if (o.mode === 'generate') messages.pop();
    if (o.mode === 'prefill') messages[messages.length - 1].content = Array.from(messages[messages.length - 1].content)[0];
    let roleFaultSkipped = false;
    if (o.fault === 'role') {
      const target = messages.find(m => m.role === 'assistant');
      if (target) target.role = 'user';
      else roleFaultSkipped = true;
    }
    const issues = roleIssues(messages);
    const ignored = Object.keys(raw).filter(k => !['instruction', 'turns'].includes(k));
    raw.turns.forEach((turn, i) => {
      for (const key of Object.keys(turn)) {
        if (!['question', 'answer'].includes(key)) ignored.push('turns[' + i + '].' + key);
      }
    });
    if (ignored.length) issues.push('映射时忽略字段：' + ignored.join('、') + '。训练前请检查模板是否支持这些字段。');
    if (roleFaultSkipped) issues.push('角色错误未注入：当前输入没有 assistant 消息可改写（单轮生成前缀属于正常情况）。');
    if (o.template !== o.expected) issues.push('模板与期望协议不一致：ID 本身合法，但角色与边界 ID 已不符合约定。');
    if (o.fault === 'bos') issues.push('重复 BOS：模板已添加开头符，模拟后续分词再次添加。');
    if (o.fault === 'separator') issues.push('重复消息结束符：同一条消息被结束两次。');
    if (o.fault === 'role' && !roleFaultSkipped && !messages.some(m => m.role === 'assistant')) issues.push('没有 assistant 正文；请检查用途和角色映射。');
    const serialized = serialize(messages, o.template, o.mode, o.fault);
    const allTokens = tokenize(serialized.text).map((token, index) => {
      const p = serialized.parts.find(part => token.start >= part.start && token.start < part.end);
      return Object.assign({}, token, { index, role: p.role, kind: p.kind, message: p.message, answer: p.role === 'assistant' && p.kind === 'content' });
    });
    let cap = o.maxTokens;
    if (o.fault === 'truncate') {
      const last = allTokens.filter(t => t.answer).at(-1);
      if (last && o.mode !== 'generate') cap = Math.min(cap, last.index);
      else issues.push('生成前缀没有本轮回答，已跳过答案截断。');
    }
    const tokens = allTokens.slice(0, cap);
    const dropped = allTokens.slice(cap);
    if (dropped.length) issues.push('截断删除 ' + dropped.length + ' 个 Token，其中 assistant 正文 ' + dropped.filter(t => t.answer).length + ' 个；结束结构需要重新校验。');
    let decoded;
    try { decoded = decode(tokens.map(t => t.id)); } catch (_) { decoded = '无法无损解码：截断切开了 UTF-8 字符。请恢复完整样本或按完整轮次裁剪。'; issues.push('保留序列包含不完整 UTF-8 字符。'); }
    const answerRanges = [];
    messages.forEach((m, i) => {
      if (m.role !== 'assistant') return;
      const indices = tokens.filter(t => t.message === i && t.answer).map(t => t.index);
      const originalCount = allTokens.filter(t => t.message === i && t.answer).length;
      answerRanges.push({ message: i, start: indices.length ? indices[0] : null, end: indices.length ? indices.at(-1) : null, kept: indices.length, original: originalCount, closed: tokens.some(t => t.message === i && t.kind === 'eot') });
    });
    return { options: o, messages, text: serialized.text, tokens, allTokens, dropped, decoded, issues, answerRanges };
  }
  // Packing is a boundary/visibility demonstration, not a forward pass.
  function pack(sequences, isolated) {
    const tokens = sequences.flatMap((s, sample) => s.tokens.map((t, local) => Object.assign({}, t, { sample, local, position: isolated ? local : 0, supervisionOwner: t.answer || (t.role === 'assistant' && t.kind === 'eot') ? sample : null })));
    tokens.forEach((t, i) => { if (!isolated) t.position = i; });
    const allowed = (q, k) => Number.isInteger(q) && Number.isInteger(k) && q >= 0 && q < tokens.length && k >= 0 && k < tokens.length && k <= q && (!isolated || tokens[q].sample === tokens[k].sample);
    return { tokens, allowed };
  }
  const api = { specials, templates, samples, toMessages, roleIssues, serialize, tokenize, decode, build, pack };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SFTSamples = api;
  if (typeof document === 'undefined') return;
  const $ = id => document.getElementById(id);
  if (!$('sftRaw')) return;
  let result = null, phase = 0, shown = 0, selected = 0;
  const escapeHTML = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function options() { return { template: $('sftTemplate').value, expected: $('sftExpected').value, mode: $('sftMode').value, fault: $('sftFault').value, maxTokens: Number($('sftMax').value) }; }
  function compute() {
    try {
      result = build(JSON.parse($('sftRaw').value), options());
      $('sftError').textContent = '';
    } catch (err) {
      result = null;
      $('sftError').textContent = err instanceof SyntaxError
        ? '原始 JSON 格式无效。请检查双引号、逗号和括号，再点击“应用原始样本”。'
        : err.message;
    }
    render();
  }
  function detail() {
    const t = result && result.tokens[selected];
    if (!t || shown <= selected || phase < 3) { $('sftDetail').textContent = '先推进到 Token 阶段，再点选一格。'; return; }
    $('sftDetail').textContent = '位置 ' + t.index + ' · ID ' + t.id + ' · ' + t.display + ' · 角色 ' + t.role + ' · 消息 ' + (t.message < 0 ? '协议' : t.message) + ' · 类型 ' + t.kind + (t.char ? ' · 来自 ' + JSON.stringify(t.char) + ' 的第 ' + (t.byteIndex + 1) + '/' + t.byteCount + ' 个 UTF-8 字节' : '') + ' · ' + (t.answer ? (result.options.mode === 'train' ? 'assistant 示范正文候选位置' : '历史回答/预填正文，不是本次新生成答案') : t.kind === 'eot' ? '消息结束符；是否监督由训练协议决定' : '非答案正文') + '。';
  }
  function render() {
    $('sftMessages').textContent = result && phase >= 1 ? JSON.stringify(result.messages, null, 2) : '待执行：原始字段 → messages';
    $('sftText').textContent = result && phase >= 2 ? result.text : '待执行：messages → 模板文本';
    $('sftTokenStrip').replaceChildren();
    $('sftRows').replaceChildren();
    $('sftSummary').textContent = result ? '阶段 ' + phase + '/3 · 保留 ' + result.tokens.length + '/' + result.allTokens.length + ' Token · assistant 正文字节 ' + result.tokens.filter(t => t.answer).length + ' · 边界标记 ' + result.tokens.filter(t => t.special).length : '样本无效，请修复。';
    $('sftDiagnostics').textContent = result ? (result.issues.length ? result.issues.join('\n') : '结构检查通过：角色顺序、模板协议与序列长度均符合本示例要求（答案事实是否正确仍需另行核对）。') : '';
    $('sftRanges').textContent = result && phase >= 3 ? result.answerRanges.map(r => '消息 ' + r.message + '：正文 ' + (r.start === null ? '无保留位置' : '[' + r.start + ', ' + r.end + ']') + '，保留 ' + r.kept + '/' + r.original + ' 字节，' + (r.closed ? 'EOT 完整' : '无 EOT（预填时正常，训练时需检查）')).join('\n') : '答案范围将在 Token 阶段显示。';
    $('sftDecoded').textContent = result && phase >= 3 ? result.decoded : '待执行：保留 ID → 解码核对';
    if (result && phase >= 3) {
      const visible = result.tokens.slice(0, shown);
      visible.forEach(t => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'sft-token ' + (t.answer ? 'sft-answer' : t.special ? 'sft-boundary' : 'sft-context');
        button.setAttribute('aria-label', '位置 ' + t.index + '，' + t.display + '，ID ' + t.id + '，' + t.role);
        button.setAttribute('aria-pressed', String(t.index === selected));
        button.textContent = t.index + ' · ' + t.display + ' / ' + t.id;
        button.addEventListener('click', () => { selected = t.index; render(); });
        $('sftTokenStrip').append(button);
      });
      if(shown>=result.tokens.length) for(const t of result.dropped){
        const omitted=document.createElement('span');
        omitted.className='sft-token muted';
        omitted.style.border='1px dashed #8995a5';
        omitted.textContent='已裁 '+t.index+' · '+t.display+' / '+(t.message>=0?'消息 '+t.message:'边界');
        $('sftTokenStrip').append(omitted);
      }
      $('sftRows').innerHTML = visible.map(t => '<tr><td>' + t.index + '</td><td><code>' + escapeHTML(t.display) + '</code></td><td>' + t.id + '</td><td>' + t.role + '</td><td>' + t.message + '</td><td>' + t.kind + '</td><td>' + (t.answer ? 'assistant 正文' : t.kind === 'eot' ? '消息结束' : '—') + '</td></tr>').join('');
    }
    $('sftStep').disabled = !result || (phase >= 3 && shown >= result.tokens.length);
    $('sftAll').disabled = !result;
    detail();
  }
  function restart() {
    const generating = $('sftMode').value === 'generate';
    const truncate = $('sftFault').querySelector('option[value="truncate"]');
    truncate.disabled = generating;
    if (generating && $('sftFault').value === 'truncate') $('sftFault').value='none';
    phase = 0; shown = 0; selected = 0; compute(); }
  $('sftStep').addEventListener('click', () => { if (phase < 3) { phase++; if (phase === 3) shown = 1; } else shown = Math.min(result.tokens.length, shown + 1); selected = Math.max(0, shown - 1); render(); });
  $('sftAll').addEventListener('click', () => { phase = 3; shown = result.tokens.length; render(); });
  $('sftApply').addEventListener('click', restart);
  $('sftReset').addEventListener('click', () => { $('sftSample').value = '0'; $('sftRaw').value = JSON.stringify(samples[0], null, 2); $('sftTemplate').value = 'a'; $('sftExpected').value = 'a'; $('sftMode').value = 'train'; $('sftFault').value = 'none'; $('sftMax').value = '128'; restart(); });
  $('sftByteCut').addEventListener('click', () => {
    $('sftSample').value = '1';
    $('sftRaw').value = JSON.stringify(samples[1], null, 2);
    $('sftTemplate').value = $('sftExpected').value = 'a';
    $('sftMode').value = 'train';
    $('sftFault').value = 'none';
    $('sftMax').value = '16'; // Keep only the first byte of 猫 at position 15.
    restart();
    $('sftAll').click();
  });
  $('sftRepair').addEventListener('click', () => { $('sftFault').value = 'none'; $('sftTemplate').value = $('sftExpected').value; $('sftMax').value = '2000'; restart(); });
  $('sftSample').addEventListener('change', () => { $('sftRaw').value = JSON.stringify(samples[Number($('sftSample').value)], null, 2); restart(); });
  ['sftTemplate', 'sftExpected', 'sftMode', 'sftFault', 'sftMax'].forEach(id => $(id).addEventListener('change', restart));
  function renderPacking() {
    const first = build(samples[2]), second = build({ instruction: '', turns: [{ question: '1+1?', answer: '2' }] });
    const isolated = $('sftPackMode').value === 'isolated';
    const p = pack([first, second], isolated), n = first.tokens.length, q = n + 2;
    $('sftPackSummary').textContent = '独立的两条单轮样本。A：' + n + ' Token；B：' + second.tokens.length + ' Token；总计 ' + p.tokens.length + '。查询位置 q=' + q + '（B 的局部下标 2，即第 3 个 Token）可看见 ' + p.tokens.filter((_, k) => p.allowed(q, k)).length + ' 个位置；其中来自 A 的 ' + p.tokens.filter((t, k) => t.sample === 0 && p.allowed(q, k)).length + ' 个。';
    $('sftPackRows').innerHTML = p.tokens.map((t, k) => '<tr><td>' + k + '</td><td>' + (t.sample ? 'B' : 'A') + '</td><td>' + t.position + '</td><td>' + escapeHTML(t.display) + '</td><td>' + (p.allowed(q, k) ? '可见' : '遮挡') + '</td><td>' + (t.supervisionOwner === null ? '无' : t.supervisionOwner ? 'B' : 'A') + '</td></tr>').join('');
  }
  $('sftPackMode').addEventListener('change', renderPacking);
  $('sftRaw').value = JSON.stringify(samples[0], null, 2);
  restart(); renderPacking();
})(typeof globalThis !== 'undefined' ? globalThis : this);
