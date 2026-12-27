'use strict';

function agentLab(app, data) {
  const $ = id => document.getElementById(id);
  const text = (id, value) => { $(id).textContent = value; };
  const fixed = app.run();
  const goal = {...data.cases.Q01.task.goal, total:null};
  const tasks = Object.values(data.cases).map(c => c.task);
  const outcome = {recommend:'选出两节课', no_feasible:'没有符合要求的组合',
    conflict:'政策相互冲突', insufficient:'潜在合格课程缺少时长'};
  const summary = r => outcome[r.result?.kind] || '未取得结果';
  const names = r => r.result.items.map(v => v.id + ' ' + v.title + '（' + v.duration + ' 分钟）').join('、');
  function path(id, steps) {
    $(id).replaceChildren(...steps.map(([title,value]) => {
      const tile = document.createElement('span'), b = document.createElement('b');
      b.textContent = value; tile.append(title,b); return tile;
    }));
  }
  function bind(ids, action) {
    ids.forEach(id => $(id).addEventListener('change',action));
    action();
  }
  function row(table, columns, cls = '') {
    const tr = $(table).insertRow();
    tr.className = cls;
    columns.forEach(v => { tr.insertCell().textContent = v; });
  }
  bind(['reply'], () => {
    const raw = {catalog:'{"action":"catalog"}', policy:'{"action":"policy"}',
      path:'{"action":"catalog","path":"file"}', write:'{"action":"write"}',
      repeat:'{"action":"write","action":"policy"}', broken:'{"action":"catalog"'}[$('reply').value];
    text('wire',raw);
    let choice;
    try {
      choice = app.choose(() => raw, app.context(goal,{}), ['policy','catalog']);
      text('decisionRead','建议有效，仍需宿主构造参数、核对预算并实际执行。');
    } catch (error) {
      choice = error.message;
      text('decisionRead','已拒绝。任何回复都不能扩大菜单或指定额外参数。');
    }
    path('decision',[['提供的菜单','policy / catalog'],['宿主解析',choice],['工具已执行','0 次']]);
  });
  bind(['memory'], () => {
    const receipts = fixed.ledger.slice(0, Number($('memory').value));
    const seen = Object.fromEntries(receipts.map(r => [r.tool,r]));
    const messages = app.context(goal,seen);
    text('messages',messages.map(m => m.role + '　' + m.content).join('\n'));
    text('kept',receipts.map(r => r.callId + ' · ' + r.tool + ' · ' +
      (r.output.docs || r.output.items).length + ' 条').join('\n') || '暂无原件');
    text('memoryRead',messages.length + ' 条短消息。按本地规则下一步选 ' +
      app.choose(app.rule,messages,['policy','catalog','details','finish']) + '。');
  });
  function showArgs() {
    const seen = $('known').checked ? {catalog:fixed.ledger[1]} : {};
    try {
      text('args', $('tool').value + ' ' + JSON.stringify(app.authorize($('tool').value,goal,seen)));
    } catch (error) { text('args','拒绝 · ' + error.message + '。只能查询未完成且已满足前提的工具。'); }
  }
  bind(['known','tool'],showArgs);
  $('toolReset').onclick = () => { $('known').checked=false; $('tool').value='catalog'; showArgs(); };

  bind(['fault'], () => {
    const id = $('fault').value, r = app.run(id);
    path('repair',[['工具执行',r.ledger.length + ' 次'],['含核验成本',r.points + ' 点'],['独立判定',app.judge(id,r)]]);
    text('repairTrace',r.trace.join('\n'));
  });
  bind(['budget'], () => {
    const value = $('budget').value, total = value === 'each' ? null : Number(value);
    const r = app.run('Q01',{total});
    const picked = r.result.items;
    $('options').replaceChildren();
    for (const c of fixed.ledger[1].output.items) {
      const d = fixed.ledger[2].output.items.find(x => x.id === c.id);
      if (c.publishedAt > 40 || c.knownAt > 40 || d.level > goal.maxLevel || d.duration === null || d.duration > goal.maxMinutes) continue;
      const tag = c.tags.filter(x => goal.preferences.includes(x)).length * 4;
      const level = 2 * (goal.maxLevel - d.level), hot = c.popularity / 10;
      row('options',[c.id + ' · ' + c.title, d.duration, d.creator,
        [tag,level,hot].join(' + ') + ' = ' + (tag+level+hot).toFixed(1)], picked.some(r => r.id === c.id) ? 'hit' : '');
    }
    const minutes = picked.reduce((v,x) => v + x.duration,0);
    text('choice',picked.length ? names(r) + '，共 ' + minutes + ' 分钟。' : '无可行组合。两节最少需要 28 分钟。');
  });

  bind(['citation','forge'], () => {
    const r = app.run(), x = r.result.items[Number($('citation').value)];
    $('refs').replaceChildren();
    for (const e of x.evidence) {
      const broken = $('forge').checked && e.field === 'duration';
      if (broken) e.callId = r.ledger[1].callId;
      row('refs',[e.field,JSON.stringify(e.value),e.callId], broken ? 'cut' : '');
    }
    text('refRead',app.judge('Q01',r) === '交付' ? '通过。两节课的字段均能在实际回执中核实。' :
      '失败。时长数值没变，但目录不提供时长。');
  });

  tasks.forEach(t => $('case').add(new Option(t.id + ' · ' + t.name,t.id)));
  function simulate() {
    const id = $('case').value, task = data.cases[id].task, g = task.goal;
    $('mode').disabled = id !== 'Q01';
    if (id !== 'Q01') $('mode').value = 'rule';
    const replay = $('mode').value === 'replay';
    const r = app.run(id,{model:replay ? app.replay : app.rule});
    text('goal','目标主题 ' + g.topic + '，每节 ≤ ' + g.maxMinutes + ' 分钟，难度 ≤ ' + g.maxLevel +
      '，偏好 ' + (g.preferences.join('、') || '未指定') + '。' + (replay ? '本次只回放四条动作。' : '当前为本地规则，录制仅供 Q01。'));
    path('process',[['工具次数',r.ledger.length + ' / ' + task.maxCalls],['逻辑点数',r.points + ' / ' + task.maxPoints],
      ['任务判定',app.judge(id,r)]]);
    text('trace',(replay ? '录制动作　' + data.responses.slice(1).join(' → ') + '\n' : '') + r.trace.join('\n'));
    text('delivery',summary(r) + (r.result?.items.length ? '　' + names(r) : '。'));
    text('raw', JSON.stringify({ledger:r.ledger, result:r.result},null,2));
  }
  bind(['case','mode'],simulate);
  $('agentReset').onclick = () => { $('case').value='Q01'; $('mode').value='rule'; simulate(); };

  bind(['damage'], () => {
    const r = app.run();
    const change = $('damage').value;
    if (change === 'swap') r.result.items.reverse();
    if (change === 'forged') r.ledger[1].output.items[0].popularity=99;
    if (change === 'ref') r.result.items[0].evidence[2].callId=r.ledger[1].callId;
    if (change === 'stop') r.result=null;
    const why = {none:'任务、顺序和两组证据齐全。',swap:'排序与手算清单不一致。',
      forged:'目录热门数与原始应答不一致。',ref:'时长不在被引用的目录回执中。',stop:'执行过工具仍需提交结果。'};
    text('damageRead',app.judge('Q01',r) + ' · ' + why[change]);
  });
  $('suite').onclick = () => {
    const counts = {'交付':0,'合理拒答':0,'失败':0};
    $('suiteRows').replaceChildren();
    for (const t of tasks) {
      const r = app.run(t.id), grade = app.judge(t.id,r);
      counts[grade]++;
      row('suiteRows',[t.id + ' · ' + t.name,summary(r),r.ledger.length + ' / ' + r.points,grade],grade === '失败' ? 'cut' : '');
    }
    $('suitePanel').hidden = false;
    text('suiteRead',tasks.length + ' 题 · ' + Object.entries(counts).map(([label,n]) => label + ' ' + n).join(' · '));
  };
}
