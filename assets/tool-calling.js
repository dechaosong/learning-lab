(function (root) {
  'use strict';
  const CATALOG = Object.freeze({ B01: Object.freeze({ bookId: 'B01', title: '花园观察笔记', price: 19, stock: 12 }), B02: Object.freeze({ bookId: 'B02', title: '城市散步地图', price: 29, stock: 5 }) });
  const PHASES = ['用户提出需求', 'assistant 提出查询调用', '参数与调用 ID 已校验', '程序已执行，等待回填', 'tool results 已关联核验', 'assistant 提出后续报价调用', '报价参数已校验', '报价程序已执行，等待回填', '下一轮回复已形成'];
  const SCHEMAS = {
    lookup_book: { type: 'object', properties: { bookId: { type: 'string', enum: ['B01', 'B02'] } }, required: ['bookId'], additionalProperties: false },
    quote: { type: 'object', properties: { bookId: { type: 'string', enum: ['B01', 'B02'] }, quantity: { type: 'integer', minimum: 1, maximum: 20 } }, required: ['bookId', 'quantity'], additionalProperties: false }
  };
  const clone = x => JSON.parse(JSON.stringify(x));
  const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  function fail(message) { throw new Error(message); }
  function exactKeys(x, keys, label) {
    if (!object(x) || Object.keys(x).length !== keys.length || keys.some(k => !Object.prototype.hasOwnProperty.call(x, k))) fail(label + ' 字段缺失、多余或不是对象。');
  }
  function parseQuantity(raw) {
    if (typeof raw !== 'string' && typeof raw !== 'number') fail('数量须为 1–20 的整数。');
    if (String(raw).trim() === '' || !/^\d+$/.test(String(raw).trim())) fail('数量须为 1–20 的整数，不能为空。');
    const n = Number(raw);
    if (!Number.isSafeInteger(n) || n < 1 || n > 20) fail('数量须为 1–20 的整数。');
    return n;
  }
  function validateArgs(name, args) {
    if (!Object.prototype.hasOwnProperty.call(SCHEMAS, name)) fail('未知工具：' + String(name));
    exactKeys(args, name === 'lookup_book' ? ['bookId'] : ['bookId', 'quantity'], name + ' 参数');
    if (typeof args.bookId !== 'string' || !Object.prototype.hasOwnProperty.call(CATALOG, args.bookId)) fail('bookId 必须是 B01 或 B02 字符串。');
    if (name === 'quote' && (typeof args.quantity !== 'number' || !Number.isSafeInteger(args.quantity) || args.quantity < 1 || args.quantity > 20)) fail('quantity 必须是数值整数 1–20；字符串 "7" 不合格。');
    return true;
  }
  function validateCalls(calls, state, kind) {
    if (!Array.isArray(calls) || calls.length !== (kind === 'lookup_book' ? 2 : 1)) fail('此阶段调用数量不符合任务。');
    const ids = new Set();
    const books = new Set();
    calls.forEach(c => {
      exactKeys(c, ['id', 'name', 'arguments'], '调用');
      if (typeof c.id !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(c.id)) fail('调用 ID 须为非空的简短字母数字标识。');
      if (ids.has(c.id) || state.executed.some(e => e.call.id === c.id)) fail('重复调用 ID 被拒绝；不会重复执行。');
      ids.add(c.id);
      validateArgs(c.name, c.arguments);
      if (c.name !== kind) fail('此阶段仅允许 ' + kind + '，依赖调用须等待上一轮结果。');
      books.add(c.arguments.bookId);
      if (kind === 'quote' && (c.arguments.bookId !== state.selected || c.arguments.quantity !== state.quantity)) fail('报价参数与当前用户需求/已选择书籍不一致。');
    });
    if (kind === 'lookup_book' && books.size !== 2) fail('本任务须分别查询 B01 与 B02，不能重复查询一本。');
    return true;
  }
  function executeTool(name, args) {
    validateArgs(name, args);
    const book = CATALOG[args.bookId];
    if (name === 'lookup_book') return { ...book };
    if (args.quantity > book.stock) return { ok: false, code: 'INSUFFICIENT_STOCK', bookId: args.bookId, available: book.stock };
    return { ok: true, bookId: args.bookId, quantity: args.quantity, unitPrice: book.price, subtotal: book.price * args.quantity, shipping: 8, total: book.price * args.quantity + 8, currency: 'CNY' };
  }
  function executeBatch(calls, state, kind) {
    validateCalls(calls, state, kind);
    return calls.map(call => ({ call: clone(call), result: { requestId: state.requestId, callId: call.id, name: call.name, output: executeTool(call.name, call.arguments) } }));
  }
  function equal(a, b) {
    if (typeof a !== typeof b) return false;
    if (object(a) && object(b)) return Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => Object.prototype.hasOwnProperty.call(b, k) && equal(a[k], b[k]));
    return a === b;
  }
  function validateResults(results, pending, requestId) {
    if (!Array.isArray(results) || results.length !== pending.length) fail('结果数量不匹配；不能漏掉或多回填调用。');
    const seen = new Set();
    results.forEach(r => {
      exactKeys(r, ['requestId', 'callId', 'name', 'output'], '结果信封');
      if (r.requestId !== requestId) fail('结果不属于当前 requestId。');
      if (typeof r.callId !== 'string' || seen.has(r.callId)) fail('重复或非字符串结果 callId 被拒绝。');
      seen.add(r.callId);
      const expected = pending.find(p => p.call.id === r.callId);
      if (!expected) fail('找不到对应调用 ID：' + String(r.callId));
      if (r.name !== expected.call.name) fail('结果工具名与调用不一致。');
      // Compare against the locally executed receipt, including keys, types and values.
      if (!equal(r.output, expected.result.output)) fail('结果字段、类型或值与本次程序执行回执不一致。');
    });
    return clone(results);
  }
  function initial(rawQuantity = 7, requestId = 'request-1') {
    return { requestId, quantity: parseQuantity(rawQuantity), phase: 0, calls: [], pending: [], executed: [], accepted: [], proposedCount: 0, selected: null, final: '', error: '', log: [{ role: 'user', text: '比较 B01 和 B02，选库存足够且单价较低的一本，买 ' + parseQuantity(rawQuantity) + ' 册，含运费多少钱？只报价，不下单。' }] };
  }
  function parseInput(raw, fallback) { if (raw === undefined) return fallback; if (typeof raw !== 'string') return raw; if (!raw.trim()) fail('输入不能为空，请填写 JSON。'); try { return JSON.parse(raw); } catch (_) { fail('JSON 解析失败，检查引号与逗号。'); } }
  function injectCalls(calls, fault) {
    const c = clone(calls);
    if (fault === 'missing-arg') delete c[0].arguments.bookId;
    if (fault === 'arg-type') c[0].arguments.bookId = 1;
    if (fault === 'unknown-tool') c[0].name = 'purchase_book';
    if (fault === 'duplicate-call') c[1].id = c[0].id;
    return c;
  }
  function injectResults(results, fault, reverse) {
    const r = clone(results);
    if (fault === 'wrong-id') r[0].callId = 'call-unrelated';
    if (fault === 'duplicate-result' && r.length > 1) r[1].callId = r[0].callId;
    if (fault === 'wrong-request') r[0].requestId = 'request-other';
    if (fault === 'missing-result') delete r[0].output.stock;
    if (fault === 'result-type') r[0].output.price = String(r[0].output.price);
    if (fault === 'wrong-result') r[0].output.price = 1;
    return reverse ? r.reverse() : r;
  }
  function step(state, options = {}) {
    const next = clone(state);
    next.error = '';
    try {
      if (state.phase === 0) {
        next.calls = injectCalls([{ id: 'call-lookup-1', name: 'lookup_book', arguments: { bookId: 'B01' } }, { id: 'call-lookup-2', name: 'lookup_book', arguments: { bookId: 'B02' } }], options.fault);
        next.proposedCount += next.calls.length;
        next.log.push({ role: 'assistant · 固定规则', text: JSON.stringify(next.calls, null, 2) });
      } else if (state.phase === 1 || state.phase === 5) {
        const calls = parseInput(options.calls, state.calls);
        validateCalls(calls, state, state.phase === 1 ? 'lookup_book' : 'quote');
        next.calls = clone(calls);
        next.log.push({ role: '应用程序 · 校验', text: '工具白名单、字段/类型/范围、ID 唯一性与任务归属通过；尚未执行此批工具。\n' + JSON.stringify(next.calls, null, 2) });
      } else if (state.phase === 2 || state.phase === 6) {
        const receipts = executeBatch(state.calls, state, state.phase === 2 ? 'lookup_book' : 'quote');
        next.pending = receipts;
        next.executed.push(...receipts);
        next.transport = state.phase === 2 ? injectResults(receipts.map(r => r.result), options.fault, options.reverse) : receipts.map(r => r.result);
        next.log.push({ role: '应用程序 · 实际执行', text: JSON.stringify(receipts.map(r => r.result), null, 2) });
      } else if (state.phase === 3 || state.phase === 7) {
        const results = validateResults(parseInput(options.results, state.transport), state.pending, state.requestId);
        next.accepted.push(...results);
        next.log.push({ role: 'tool · 已核验回填', text: JSON.stringify(results, null, 2) });
        if (state.phase === 7) {
          const output = results[0].output;
          next.final = output.ok ? CATALOG[output.bookId].title + '，' + output.quantity + ' 册 × ' + output.unitPrice + ' 元 + 每单运费 ' + output.shipping + ' 元 = ' + output.total + ' 元。仅报价，未扣库存、未下单。' : '库存不足，本轮不生成可购买报价。';
          next.log.push({ role: 'assistant · 固定句式', text: next.final });
        }
      } else if (state.phase === 4) {
        const candidates = state.accepted.filter(r => r.name === 'lookup_book' && r.output.stock >= state.quantity).map(r => r.output).sort((a, b) => a.price - b.price || a.bookId.localeCompare(b.bookId));
        if (!candidates.length) {
          next.phase = 8;
          next.final = '两本书的库存都不足 ' + state.quantity + ' 册；不发出报价调用。请调整数量后重置。';
          next.log.push({ role: 'assistant · 固定规则', text: next.final });
          return next;
        }
        next.selected = candidates[0].bookId;
        next.calls = [{ id: 'call-quote-1', name: 'quote', arguments: { bookId: next.selected, quantity: state.quantity } }];
        next.proposedCount++;
        next.log.push({ role: 'assistant · 固定规则', text: '先读已核验查询结果，再选择库存足够且便宜的书。\n' + JSON.stringify(next.calls, null, 2) });
      } else return next;
      next.phase++;
      return next;
    } catch (error) {
      // Rejected edits must not commit calls/results, advance phases, or repeat tools.
      return { ...clone(state), error: error.message };
    }
  }
  function run(rawQuantity = 7, options = {}) {
    let state = initial(rawQuantity);
    for (let i = 0; i < 9 && state.phase < 8; i++) { state = step(state, options); if (state.error) break; }
    return state;
  }
  const api = { CATALOG, SCHEMAS, PHASES, parseQuantity, validateArgs, validateCalls, executeTool, executeBatch, validateResults, initial, step, run, injectCalls, injectResults };
  root.ToolCalling = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;
  const $ = id => document.getElementById(id);
  if (!$('tcLab')) return;
  let serial = 1, state = initial(7), comparison = false;
  function render(syncInputs = true) {
    $('tcStage').textContent = '步骤 ' + state.phase + '/8 · ' + PHASES[state.phase];
    $('tcCount').textContent = '建议调用 ' + state.proposedCount + ' 次 · 工具实际执行 ' + state.executed.length + ' 次 · 核验通过结果 ' + state.accepted.length + ' 条';
    $('tcBinding').replaceChildren(...state.executed.map(({call}) => {
      const item = document.createElement('span');
      const result = state.accepted.find(r => r.callId === call.id);
      const order = result ? state.accepted.indexOf(result) + 1 : null;
      item.textContent = call.id + ' · 已执行 ' + call.name + (result ? ' → 接纳顺序 ' + order : ' · 待整批核验');
      item.style.color = result ? '#187b70' : '#975528';
      return item;
    }));
    $('tcError').textContent = state.error || (state.phase === 8 ? '本轮结束。可重置或查看正常对照。' : '先预测下一步，再点击单步推进。');
    $('tcError').dataset.state = state.error ? 'incorrect' : 'correct';
    if (syncInputs) {
      $('tcCalls').value = JSON.stringify(state.calls, null, 2);
      $('tcResults').value = JSON.stringify(state.transport || [], null, 2);
    }
    $('tcCalls').disabled = ![1, 5].includes(state.phase);
    $('tcResults').disabled = ![3, 7].includes(state.phase);
    $('tcNext').disabled = state.phase === 8;
    $('tcRun').disabled = state.phase === 8;
    $('tcRepair').disabled = ![3, 7].includes(state.phase);
    $('tcFinal').textContent = state.final || '尚未形成下一轮最终回复。';
    $('tcTranscript').replaceChildren();
    state.log.forEach(entry => { const card = document.createElement('div'); card.className = 'tc-message'; const title = document.createElement('strong'); title.textContent = entry.role; const content = document.createElement('pre'); content.textContent = entry.text; card.append(title, content); $('tcTranscript').append(card); });
    $('tcComparePanel').hidden = !comparison;
    if (comparison) { const baseline = run(state.quantity, { reverse: $('tcReverse').checked }); $('tcComparePanel').textContent = '同数量的正常对照（独立执行，不计入上方本轮计数）：建议 ' + baseline.proposedCount + ' / 实际执行 ' + baseline.executed.length + ' / 接纳结果 ' + baseline.accepted.length + '。\n' + baseline.final + '\n当前本轮：步骤 ' + state.phase + '；' + (state.error || state.final || '尚在推进。'); }
  }
  function advance() {
    const prevPhase = state.phase;
    const options = { fault: $('tcFault').value, reverse: $('tcReverse').checked };
    if ([1, 5].includes(state.phase)) options.calls = $('tcCalls').value;
    if ([3, 7].includes(state.phase)) options.results = $('tcResults').value;
    state = step(state, options);
    render(!state.error && state.phase !== prevPhase);
  }
  function reset() {
    try { const fresh = initial($('tcQuantity').value, 'request-' + (serial + 1)); serial++; state = fresh; comparison = false; render(); }
    catch (error) { $('tcError').textContent = error.message + ' 现有步骤和执行回执保留。'; $('tcError').dataset.state = 'incorrect'; }
  }
  $('tcNext').addEventListener('click', advance);
  $('tcRun').addEventListener('click', () => { for (let i = 0; i < 9 && state.phase < 8; i++) { advance(); if (state.error) break; } });
  $('tcReset').addEventListener('click', reset);
  $('tcFault').addEventListener('change', reset);
  $('tcReverse').addEventListener('change', reset);
  $('tcCompare').addEventListener('click', () => { comparison = !comparison; render(false); });
  $('tcRepair').addEventListener('click', () => { if ([3, 7].includes(state.phase)) { $('tcResults').value = JSON.stringify(state.pending.map(p => p.result).reverse(), null, 2); $('tcError').textContent = '已把本轮实际回执按逆序填入编辑框；仍需单步核验。没有再次执行工具。'; } });
  render();
})(typeof globalThis !== 'undefined' ? globalThis : window);
