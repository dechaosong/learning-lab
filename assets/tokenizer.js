(function () {
  'use strict';

  const SPECIAL = ['<PAD>', '<BOS>', '<EOS>', '<UNK>'];
  const PRESETS = {
    basic: 'abab abab',
    shared: '我 喜欢 猫\n我 喜欢 狗\n你 喜欢 猫',
    unicode: '你好 你好\n🙂 🙂\n你好🙂',
    overlap: 'aaaa',
    words: 'low low lower\nnew newer newest'
  };

  function codePoints(text) {
    if (typeof text !== 'string') throw new TypeError('输入必须是文本。');
    const chars = Array.from(text);
    if (chars.some(c => c.codePointAt(0) >= 0xD800 && c.codePointAt(0) <= 0xDFFF)) {
      throw new Error('文本含未配对的 UTF-16 代理码元；请修复原文后重试，不会自动替换或丢弃。');
    }
    return chars;
  }

  function buildModel(corpus) {
    const chars = codePoints(corpus);
    const vocab = SPECIAL.map((text, id) => ({ id, text, kind: 'special' }));
    const alphabet = new Map();
    chars.forEach(char => {
      if (!alphabet.has(char)) {
        const id = vocab.length;
        alphabet.set(char, id);
        vocab.push({ id, text: char, kind: 'character' });
      }
    });
    return { corpus, alphabet, vocab, merges: [], tokens: chars.map(c => alphabet.get(c)), initialCount: chars.length };
  }

  function pairStats(tokens) {
    const counts = new Map();
    for (let i = 0; i + 1 < tokens.length; i++) {
      const left = tokens[i], right = tokens[i + 1], key = left + ',' + right;
      if (!counts.has(key)) counts.set(key, { left, right, count: 0, key });
      counts.get(key).count++;
    }
    return Array.from(counts.values()).sort((a, b) => b.count - a.count || a.left - b.left || a.right - b.right);
  }

  function replacePair(tokens, left, right, id) {
    const output = [];
    let replacements = 0;
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i] === left && tokens[i + 1] === right) {
        output.push(id);
        replacements++;
        i++;
      } else output.push(tokens[i]);
    }
    return { tokens: output, replacements };
  }

  // Returns a new state. Existing IDs and merge ranks never change.
  function mergeStep(model, selectedKey) {
    const pairs = pairStats(model.tokens);
    if (!pairs.length) return model;
    const pair = selectedKey === undefined ? pairs[0] : pairs.find(p => p.key === selectedKey);
    if (!pair) throw new Error('这对 Token 已不相邻，请重新选择。');
    const id = model.vocab.length;
    const result = replacePair(model.tokens, pair.left, pair.right, id);
    const rule = { ...pair, id, rank: model.merges.length, replacements: result.replacements, canonical: pair.key === pairs[0].key };
    return {
      ...model,
      vocab: model.vocab.concat({ id, text: model.vocab[pair.left].text + model.vocab[pair.right].text, kind: 'merge' }),
      merges: model.merges.concat(rule),
      tokens: result.tokens
    };
  }

  function encode(model, text, specials = false) {
    const chars = codePoints(text);
    const unknown = Array.from(new Set(chars.filter(c => !model.alphabet.has(c))));
    if (unknown.length) throw new Error('词表未覆盖：' + unknown.map(c => JSON.stringify(c)).join('、') + '。编码已停止；把这些字符加入训练语料并重置，或换用支持字节回退的分词器。原文仍保留。');
    let ids = chars.map(c => model.alphabet.get(c));
    // Apply the earliest learned available rule, not the longest visible piece.
    const ranks = new Map(model.merges.map(m => [m.key, m]));
    while (ids.length > 1) {
      let earliest;
      for (const pair of pairStats(ids)) {
        const candidate = ranks.get(pair.key);
        if (candidate && (!earliest || candidate.rank < earliest.rank)) earliest = candidate;
      }
      if (!earliest) break;
      ids = replacePair(ids, earliest.left, earliest.right, earliest.id).tokens;
    }
    return specials ? [1, ...ids, 2] : ids;
  }

  function decode(model, ids, skipSpecial = true) {
    if (!Array.isArray(ids)) throw new TypeError('ID 必须是数组。');
    return ids.map(id => {
      if (!Number.isInteger(id) || id < 0 || id >= model.vocab.length) throw new Error('无效词表 ID：' + String(id));
      const entry = model.vocab[id];
      return skipSpecial && entry.kind === 'special' ? '' : entry.text;
    }).join('');
  }

  function parseIds(raw) {
    if (!raw.trim()) return [];
    const fields = raw.trim().split(/[\s,，]+/);
    if (fields.some(f => !/^\d+$/.test(f))) throw new Error('请输入用空格或逗号分隔的非负整数 ID。');
    const ids = fields.map(Number);
    if (ids.some(id => !Number.isSafeInteger(id))) throw new Error('ID 超出安全整数范围。');
    return ids;
  }

  function truncate(ids, budget) {
    if (!Number.isInteger(budget) || budget < 0) throw new Error('Token 预算必须是非负整数。');
    return { kept: ids.slice(0, budget), dropped: ids.slice(budget) };
  }

  function textMetrics(text) {
    const chars = codePoints(text);
    return { codePoints: chars.length, utf16: text.length, utf8: new TextEncoder().encode(text).length };
  }

  function mismatchedModel(model) {
    if (model.vocab.length < 6) throw new Error('需要至少两个基础字符才能交换 ID。');
    const vocab = model.vocab.map(v => ({ ...v }));
    [vocab[4].text, vocab[5].text] = [vocab[5].text, vocab[4].text];
    return { ...model, vocab };
  }

  const API = { buildModel, pairStats, replacePair, mergeStep, encode, decode, parseIds, truncate, textMetrics, mismatchedModel, PRESETS };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (typeof document === 'undefined') return;
  const $ = id => document.getElementById(id);
  if (!$('bpeCorpus')) return;

  let model = buildModel(PRESETS.basic), timer = null, autoSteps = 0;
  let lastIds = [], encodingValid = true, pendingCorpus = false;
  function visible(text) { return text.replace(/ /g, '␠').replace(/\n/g, '↵').replace(/\t/g, '⇥').replace(/\r/g, '␍'); }
  function make(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function showFeedback(id, text, error = false) {
    $(id).textContent = text;
    $(id).classList.toggle('is-error', error);
  }
  function tokenStrip(target, ids) {
    target.replaceChildren();
    if (!ids.length) { target.append(make('span', '（空序列）', 'muted')); return; }
    ids.forEach(id => {
      const item = make('span', undefined, 'token bpe-token');
      item.append(make('strong', visible(model.vocab[id].text)), make('small', '#' + id));
      item.title = 'ID ' + id + '，文本 ' + JSON.stringify(model.vocab[id].text);
      if (model.vocab[id].kind === 'special') item.classList.add('bpe-special');
      target.append(item);
    });
  }
  function stop() {
    if (timer !== null) window.clearInterval(timer);
    timer = null;
    $('bpeAuto').textContent = '自动最多 6 步';
  }
  function updateBudget() {
    $('bpeBudgetValue').textContent = $('bpeBudget').value;
    if (!encodingValid) {
      $('bpeTruncatedTokens').replaceChildren();
      $('bpeTruncatedText').textContent = '编码未完成，不能截断。';
      $('bpeTruncateNote').textContent = '';
      return;
    }
    const result = truncate(lastIds, Number($('bpeBudget').value));
    tokenStrip($('bpeTruncatedTokens'), result.kept);
    $('bpeTruncatedText').textContent = decode(model, result.kept) || '（空文本）';
    $('bpeTruncateNote').textContent = result.dropped.length
      ? '保留 ' + result.kept.length + ' 个，丢弃 ' + result.dropped.length + ' 个 Token。' + (lastIds.includes(2) && !result.kept.includes(2) ? ' EOS 已被截掉。' : '') + ' 这是从右侧截断，不是摘要。'
      : '预算足够，未截断。BOS/EOS 如启用，也占用预算。';
  }
  function updateEncoding() {
    const input = $('bpeInput').value;
    $('bpeMetrics').textContent = '等待文本计数。';
    try {
      const metrics = textMetrics(input);
      $('bpeMetrics').textContent = metrics.codePoints + ' 个 Unicode 码点 · ' + metrics.utf8 + ' 个 UTF-8 字节 · ' + metrics.utf16 + ' 个 UTF-16 码元';
      lastIds = encode(model, input, $('bpeSpecial').checked);
      encodingValid = true;
      tokenStrip($('bpeEncoded'), lastIds);
      $('bpeIds').textContent = '[' + lastIds.join(', ') + ']';
      $('bpeDecoded').textContent = decode(model, lastIds) || '（空文本）';
      $('bpeTokenCount').textContent = lastIds.length + ' 个 Token' + ($('bpeSpecial').checked ? '（含 2 个特殊 Token）' : '');
      showFeedback('bpeEncodeStatus', '✓ 用同一词表解码后与原文逐字一致；未做大小写转换或空白清理。');
    } catch (error) {
      encodingValid = false;
      lastIds = [];
      $('bpeEncoded').replaceChildren();
      $('bpeIds').textContent = '编码失败；没有生成不完整的 ID 序列。';
      $('bpeDecoded').textContent = '—';
      $('bpeTokenCount').textContent = '未得到 Token 数';
      showFeedback('bpeEncodeStatus', error.message, true);
    }
    $('bpeLoadIds').disabled = !encodingValid;
    updateBudget();
  }
  function render() {
    const pairs = pairStats(model.tokens);
    $('bpeRound').textContent = '第 ' + model.merges.length + ' 轮';
    $('bpeTrainingCount').textContent = model.initialCount + ' → ' + model.tokens.length + ' 个训练 Token';
    $('bpeVocabCount').textContent = model.vocab.length + ' 个词表条目（含 4 个预留）';
    tokenStrip($('bpeTrainingTokens'), model.tokens);
    $('bpePairSelect').replaceChildren();
    const tbody = $('bpePairs');
    tbody.replaceChildren();
    pairs.forEach((pair, index) => {
      const label = visible(model.vocab[pair.left].text) + ' + ' + visible(model.vocab[pair.right].text);
      const option = make('option', label + ' · 次数 ' + pair.count + (index === 0 ? ' · 标准下一步' : ''));
      option.value = pair.key;
      $('bpePairSelect').append(option);
      const row = make('tr');
      const actual = replacePair(model.tokens, pair.left, pair.right, model.vocab.length).replacements;
      [label, pair.left + ', ' + pair.right, String(pair.count), String(actual), index === 0 ? '最高频；并列按 ID' : ''].forEach(value => row.append(make('td', value)));
      tbody.append(row);
    });
    if (!pairs.length) {
      const row = make('tr'), cell = make('td', '没有可合并的相邻对。');
      cell.colSpan = 5; row.append(cell); tbody.append(row);
    }
    $('bpeStep').disabled = !pairs.length || pendingCorpus || model.merges.length >= 40;
    $('bpeAuto').disabled = $('bpeStep').disabled;
    $('bpePairSelect').disabled = $('bpeStep').disabled;
    $('bpeRules').replaceChildren();
    model.merges.forEach(rule => {
      $('bpeRules').append(make('li', '#' + rule.left + ' + #' + rule.right + ' → #' + rule.id + ' 「' + visible(model.vocab[rule.id].text) + '」；统计 ' + rule.count + ' 次 / 替换 ' + rule.replacements + ' 次' + (rule.canonical ? '' : ' · 手动分支')));
    });
    if (!model.merges.length) $('bpeRules').append(make('li', '尚无合并规则；所有普通 Token 都是一个码点。'));
    const vocabBody = $('bpeVocab');
    vocabBody.replaceChildren();
    model.vocab.forEach(entry => {
      const row = make('tr');
      [String(entry.id), visible(entry.text), entry.kind === 'special' ? '预留控制符' : entry.kind === 'character' ? '基础字符' : '合并片段'].forEach(value => row.append(make('td', value)));
      vocabBody.append(row);
    });
    updateEncoding();
  }
  function reset(useDefault) {
    stop();
    if (useDefault) {
      $('bpeCorpus').value = PRESETS.basic;
      $('bpeInput').value = PRESETS.basic;
      $('bpePreset').value = 'basic';
      $('bpeSpecial').checked = false;
      $('bpeBudget').value = '4';
    }
    try {
      if (codePoints($('bpeCorpus').value).length > 600) throw new Error('教学语料最多 600 个码点；请手动缩短，系统不会静默截断。');
      model = buildModel($('bpeCorpus').value);
      $('bpeBefore').replaceChildren();
      pendingCorpus = false;
      $('bpeManualIds').value = '';
      $('bpeManualOutput').textContent = '可载入编码结果，再尝试改一个 ID。';
      $('bpeMismatchOutput').textContent = '点击按钮，查看基础字符 a、b 的 ID 交换会发生什么。';
      showFeedback('bpeStatus', '已从当前语料建立基础词表；合并轮次归零。空语料也允许，但只能编码空文本。');
      render();
    } catch (error) { showFeedback('bpeStatus', error.message, true); }
  }
  function step(auto = false) {
    if (pendingCorpus || model.merges.length >= 40) { stop(); return; }
    const next = mergeStep(model, auto ? undefined : $('bpePairSelect').value);
    if (next === model) { stop(); return; }
    const rule = next.merges.at(-1);
    let available = 0;
    const starts = model.tokens.map((id,i) => {
      const match = id === rule.left && model.tokens[i+1] === rule.right;
      const used = match && i >= available;
      if (used) available = i + 2;
      return {id,match,used};
    });
    const board = make('table',undefined,'matrix-table');
    for (const [title,cell] of [
      ['合并前', (s,i) => (i+1)+' · '+visible(model.vocab[s.id].text)],
      ['相邻起点 × '+rule.count, s => s.match?'━━':''],
      ['实际替换 × '+rule.replacements, s => s.used?'━━':'']
    ]) {
      const row=make('tr');
      row.append(make('th',title));
      starts.forEach((s,i)=>row.append(make('td',cell(s,i))));
      board.append(row);
    }
    $('bpeBefore').replaceChildren(board);
    model = next;
    const last = model.merges[model.merges.length - 1];
    showFeedback('bpeStatus', '已合并「' + visible(model.vocab[last.id].text) + '」：相邻统计 ' + last.count + ' 次，实际替换 ' + last.replacements + ' 次。' + (last.canonical ? '符合本课标准 BPE 选择规则。' : '你选择了手动分支；结果仍可编码解码，但不属于本课最高频训练路径。'));
    render();
    if (!pairStats(model.tokens).length || model.merges.length >= 40) stop();
  }
  $('bpeCorpus').value = PRESETS.basic;
  $('bpeInput').value = PRESETS.basic;
  $('bpeCorpus').addEventListener('input', () => {
    stop(); pendingCorpus = true;
    showFeedback('bpeStatus', '语料已编辑。点击“从当前语料重建”后生效；当前表格仍是上一次训练的结果。');
    render();
  });
  $('bpePreset').addEventListener('change', () => {
    $('bpeCorpus').value = PRESETS[$('bpePreset').value];
    $('bpeInput').value = $('bpeCorpus').value;
    reset(false);
  });
  $('bpeRebuild').addEventListener('click', () => reset(false));
  $('bpeReset').addEventListener('click', () => reset(true));
  $('bpeStep').addEventListener('click', () => { stop(); step(); });
  $('bpeAuto').addEventListener('click', () => {
    if (timer !== null) { stop(); return; }
    autoSteps = 0;
    const prefersReduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finishAuto = () => {
      stop();
      const exhausted = $('bpeAuto').disabled;
      showFeedback('bpeStatus', exhausted
        ? '本次自动合并已完成 ' + autoSteps + ' 步，当前已无更多可合并对（或已达 40 轮上限）。'
        : '本次自动合并已完成 ' + autoSteps + ' 步，现已暂停。可以继续手动检查，或再次播放。');
    };
    const advance = () => {
      const before = model.merges.length;
      step(true);
      if (model.merges.length === before) { stop(); return false; }
      autoSteps++;
      if (autoSteps >= 6 || $('bpeAuto').disabled) { finishAuto(); return false; }
      return true;
    };
    if (prefersReduced) {
      while (advance()) {}
      return;
    }
    $('bpeAuto').textContent = '暂停自动合并';
    if (advance()) {
      timer = window.setInterval(() => { advance(); }, 850);
    }
  });
  $('bpePairSelect').addEventListener('change', stop);
  $('bpeInput').addEventListener('input', updateEncoding);
  $('bpeSpecial').addEventListener('change', updateEncoding);
  $('bpeBudget').addEventListener('input', updateBudget);
  $('bpeLoadIds').addEventListener('click', () => { $('bpeManualIds').value = lastIds.join(' '); $('bpeManualOutput').textContent = '已载入当前编码。点击“解码这些 ID”执行。'; });
  $('bpeDecodeForm').addEventListener('submit', event => {
    event.preventDefault();
    try {
      const ids = parseIds($('bpeManualIds').value);
      const text = decode(model, ids, $('bpeSkipSpecial').checked);
      showFeedback('bpeManualOutput', text || '（空文本）');
    } catch (error) { showFeedback('bpeManualOutput', error.message, true); }
  });
  $('bpeMismatch').addEventListener('click', () => {
    const correct = buildModel('ab');
    const wrong = mismatchedModel(correct);
    const ids = encode(correct, 'abba');
    $('bpeMismatchOutput').textContent = '输入 abba → ID [' + ids.join(', ') + ']。正确词表：4=a，5=b → ' + decode(correct, ids) + '；错误词表：4=b，5=a → ' + decode(wrong, ids) + '。数组长度、ID 范围都正确，但含义已改变。此对照使用独立固定词表，不修改上面的训练。';
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('pagehide', stop);
  // Shared checks reject empty/non-numeric input; add chapter-specific guidance for wrong finite answers.
  [['bpe-ex-count', 3, '第二轮结束应保留 abab、空格、abab。若得到 2，检查是否遗漏空格；若得到 5，检查是否只做了一轮。'],
    ['bpe-ex-overlap', 2, '相邻位置可以重叠计数，但同一个 a 不能在一轮里被替换两次。按位置 (1,2)、(3,4) 划分，第 5 个留下。']]
    .forEach(([id, answer, hint]) => {
      $(id).addEventListener('submit', () => {
        const raw = $(id).querySelector('input').value.trim();
        if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) && Number.isFinite(Number(raw)) && Number(raw) !== answer) {
          $(id).querySelector('.feedback').textContent = '还没有对上。' + hint;
        }
      });
    });
  render();
})();
