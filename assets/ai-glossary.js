(function () {
  'use strict';
  const {groups, entries, byId, search} = AiTerms;
  const $ = id => document.getElementById(id);
  const input = $('termSearch'), group = $('termGroup'), list = $('termList');
  const preview = new URLSearchParams(location.search).get('preview') === '1';
  const chapters = new Map([...COURSE.guides, ...COURSE.modules.flatMap(m => m.chapters),
    ...COURSE.mathematicsPages, ...COURSE.projects].map(c => [c.code, c]));
  const savedKey = 'learning-lab-saved-terms-v1';
  const savedOption = new Option('我的收藏', 'saved');
  group.add(new Option('全部分类 · ' + groups.length + ' 类', ''));
  group.add(savedOption);
  for (const g of groups) group.add(new Option(g.title + ' · ' + g.items.length, g.title));

  if (preview) {
    document.querySelectorAll('main a[href*=".html"]').forEach(link => {
      const url = new URL(link.href);
      if (!link.getAttribute('href').startsWith('https://')) {
        url.searchParams.set('preview', '1');
        link.href = url.href;
      }
    });
  }
  const localNote = $('saveNotice').textContent;
  const temporaryNote = preview ? '预览模式下，收藏仅在本页有效。' : '浏览器存储不可用，收藏仅在本页有效。';
  let temporary = preview;
  function readSaved() {
    if (!temporary) {
      try {
        const ids = JSON.parse(localStorage.getItem(savedKey) || '[]');
        return new Set(ids.filter(id => byId.has(id)));
      } catch (_) {
        temporary = true;
      }
    }
    return new Set();
  }
  let saved = readSaved();
  let results = [], selected;
  function updateSaved() {
    savedOption.textContent = '我的收藏 · ' + saved.size;
    const active = saved.has(selected?.id);
    $('saveTerm').textContent = active ? '★ 已收藏' : '☆ 收藏';
    $('saveTerm').setAttribute('aria-pressed', String(active));
    $('saveNotice').textContent = temporary ? temporaryNote : localNote;
  }
  function linkTo(item) {
    const link = document.createElement('a');
    link.href = '#term-' + item.id;
    link.textContent = item.name;
    link.title = item.zh;
    return link;
  }
  function links(container, ids) {
    for (const id of ids) container.append(linkTo(byId.get(id)));
  }
  links($('frequent'), ['llm','agent','skill','cli','gui','tui','mcp','rag']);
  document.querySelectorAll('[data-terms]').forEach(row => links(row, row.dataset.terms.split(' ')));

  function display(item) {
    selected = item;
    updateSaved();
    if (!item) return;
    $('entryGroup').textContent = item.group;
    $('entryEn').textContent = item.name;
    $('entryZh').textContent = item.zh;
    $('entryFull').textContent = item.full;
    $('entryMeaning').textContent = item.definition;
    $('entryExample').textContent = item.example;
    $('entryContrast').textContent = item.distinction;
    $('entryLinks').textContent = '相关';
    links($('entryLinks'), item.related);
    const [code, id] = item.lesson.split('#');
    const next = chapters.get(code);
    $('entryLesson').href = (code === '0.04' ? '' : next.href + (preview ? '?preview=1' : '')) + (id ? '#' + id : '');
    $('entryLesson').textContent = (code === '0.04' ? '本章实验 · 一次查库存，谁做了什么？' : code + ' · ' + next.title) + ' →';

    const last = list.querySelector('[aria-current]');
    if (last) {
      last.removeAttribute('aria-current');
      last.tabIndex = -1;
    }
    const row = list.querySelector('a[href="#term-' + item.id + '"]');
    row.setAttribute('aria-current', 'true');
    row.tabIndex = 0;
    revealRow(row);
  }
  function revealRow(row) {
    if (!row) return;
    const offset = row.offsetTop - list.scrollTop;
    if (offset < 0 || offset + row.offsetHeight > list.clientHeight) {
      list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
    }
  }

  // The side index becomes a shorter list above the entry on narrow screens.
  addEventListener('resize', () => revealRow(list.querySelector('[aria-current]')));

  function filter(preferred, updateHash = true) {
    const favorites = group.value === 'saved';
    results = search(input.value, favorites ? '' : group.value);
    if (favorites) results = results.filter(item => saved.has(item.id));
    $('termCount').textContent = results.length === entries.length
      ? '共 ' + entries.length + ' 条' : '找到 ' + results.length + ' 条';
    $('dictionary').hidden = !results.length;
    $('emptyTerms').hidden = !!results.length;
    if (!results.length) {
      $('emptyText').textContent = favorites && !saved.size
        ? '还没有收藏。打开一个词条，点右上角的“☆ 收藏”即可。'
        : '没有找到匹配的词条。可以换个简称，或清除分类和关键词。';
    }
    const rows = document.createDocumentFragment();
    let lastGroup = '';
    for (const item of results) {
      if (!input.value.trim() && !group.value && lastGroup !== item.group) {
        lastGroup = item.group;
        const heading = document.createElement('div');
        heading.textContent = lastGroup;
        rows.append(heading);
      }
      const link = linkTo(item);
      link.tabIndex = -1;
      const label = document.createElement('span');
      label.textContent = item.zh;
      link.append(label);
      rows.append(link);
    }
    list.replaceChildren(rows);
    list.scrollTop = 0;
    display(results.includes(preferred) ? preferred : results[0]);
    // A bookmark identifies the entry, independent of the search that found it.
    if (updateHash) history.replaceState(null, '', selected ? '#term-' + selected.id : '#lookup');
  }

  function linkedTerm() {
    return location.hash.startsWith('#term-') ? byId.get(location.hash.slice(6)) : undefined;
  }
  function fromHash() {
    const target = linkedTerm();
    if (!target) return;
    if (results.includes(target)) display(target);
    else {
      input.value = group.value = '';
      filter(target, false);
    }
    if ($('lookup').getBoundingClientRect().top < 0) $('lookup').scrollIntoView();
  }
  addEventListener('hashchange', fromHash);
  input.addEventListener('input', () => filter());
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Enter' && selected) $('entryPane').focus();
    if (event.key === 'ArrowDown' && selected) {
      event.preventDefault();
      list.querySelector('[aria-current]').focus();
    }
  });
  list.addEventListener('keydown', event => {
    const step = {ArrowDown:1, ArrowUp:-1}[event.key];
    if (!step) return;
    event.preventDefault();
    const next = results[results.indexOf(selected) + step];
    if (next) {
      display(next);
      history.replaceState(null, '', '#term-' + next.id);
      list.querySelector('[aria-current]').focus({preventScroll:true});
    }
  });
  group.addEventListener('change', () => filter(selected));
  $('resetTerms').addEventListener('click', () => {
    input.value = group.value = '';
    filter();
    input.focus();
  });
  $('saveTerm').addEventListener('click', () => {
    if (!temporary) saved = readSaved();
    if (saved.has(selected.id)) saved.delete(selected.id);
    else saved.add(selected.id);
    if (!temporary) {
      try { localStorage.setItem(savedKey, JSON.stringify([...saved])); }
      catch (_) { temporary = true; }
    }
    if (group.value === 'saved') filter(selected);
    else updateSaved();
  });
  addEventListener('storage', event => {
    if (temporary || (event.key !== savedKey && event.key !== null)) return;
    saved = readSaved();
    if (group.value === 'saved') filter(selected, !!location.hash.startsWith('#term-'));
    else updateSaved();
  });
  filter(linkedTerm(), false);

  const modes = {
    gui: ['青禾书店', '图形界面用输入框和按钮发起查询。'],
    cli: ['命令行', '命令行通过命令和书号参数发起同一请求。'],
    tui: ['库存查询', '文本界面用方向键选择书号，按回车发起查询。']
  };
  $('uiModes').addEventListener('click', event => {
    const mode = event.target.dataset.ui;
    if (!mode) return;
    document.querySelectorAll('[data-ui]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ui === mode)));
    document.querySelectorAll('[data-view]').forEach(view => { view.hidden = view.dataset.view !== mode; });
    $('screen').classList.toggle('console', mode !== 'gui');
    $('surfaceTitle').textContent = modes[mode][0];
    $('uiCaption').textContent = modes[mode][1];
  });
  const stock = {id: 'B07', copies: 3, time: '14:00'};
  function checkStock() {
    const allowed = $('useStock').checked;
    $('stockStep').classList.toggle('stopped', !allowed);
    $('stockTitle').textContent = allowed ? 'Tool 执行查询' : '程序拒绝执行';
    $('stockDetail').textContent = allowed
      ? '工具读取库存表，返回 ' + stock.id + '、可售 ' + stock.copies + ' 本、记录时间 ' + stock.time + '。'
      : '没有读取权限，库存工具未执行。模型的请求无法充当查询结果。';
    $('stockAnswer').textContent = allowed ? '核对书号和时间后，按记录回答。查询不会预留或扣减库存。' : '说明库存未知，请读者提供库存记录或联系书店确认。';
    $('screenResult').textContent = allowed
      ? stock.id + ' · ' + stock.time + ' 可售 ' + stock.copies + ' 本' : 'B07 · 尚未核实库存';
  }
  $('useStock').addEventListener('change', checkStock);
  checkStock();
})();
