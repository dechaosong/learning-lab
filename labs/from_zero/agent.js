'use strict';

// 用 P.03 的真实合成工具制作离线应答表。只有三种只读操作，参数固定。
// 一次传输损坏和同一次执行的原回执分别保留；不读取旧项目的最终答案。
function agentData(p, evidence) {
  const cases = {};
  for (const task of p.TASKS) {
    const s = p.clone(p.create({taskId:task.id}));
    const tools = {};
    for (const tool of ['policy', 'catalog', 'details']) {
      const action = p.propose(p.view(s));
      if (!action) break;
      const tries = [];
      for (let n = 0; n < 2; n++) {
        const {receipt, wire} = p.execute(s, action);
        tries.push({output:receipt.output,
          ...(p.same(receipt, wire) ? {} : {wire:{requestId:wire.requestId, output:wire.output}})});
        s.calls++;
        s.attempts[tool]++;
        if (receipt.output.ok && receipt.output.at === p.AT) {
          s.observations.push(receipt);
          break;
        }
      }
      tools[tool] = {args:action.args, tries};
    }
    cases[task.id] = {task, tools, rows:p.fixture(task.id).rows};
  }
  const recording = evidence.assistant.repetitions[0].rows.find(r => r.task_id === 'Q01');
  return {cases, costs:p.TOOLS, version:p.VERSION, versions:p.IDENT,
    responses:recording.responses.map(r => r.raw)};
}

function agentProject(data) {
  const {cases, costs, version, versions, responses} = data;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const clone = x => JSON.parse(JSON.stringify(x));

  // 01 · 同步的本地模型接口。只接受菜单里的单字段消息，不执行返回文本。
  function choose(model, messages, menu) {
    const raw = model(clone(messages), menu.slice());
    if (typeof raw !== 'string' || !/^\s*\{\s*"action"\s*:\s*"[a-z]+"\s*\}\s*$/.test(raw))
      throw Error('格式错误');
    const {action} = JSON.parse(raw);
    if (!menu.includes(action)) throw Error('动作越权');
    return action;
  }

  // 02 · 历史只保留已核实的工具名。原始回执另存，生成答复时再查。
  function context(goal, seen) {
    return [{role:'system', content:'只选下一步动作，输出单字段 JSON。'},
      {role:'user', content:JSON.stringify(goal)},
      ...Object.keys(seen).map(name => ({role:'tool', content:name}))];
  }

  function rule(messages, menu) {
    const used = messages.filter(m => m.role === 'tool').map(m => m.content);
    return JSON.stringify({action:menu.find(name => !used.includes(name))});
  }

  function replay(messages) {
    const names = messages.slice(2).map(m => m.content);
    const goal = {...cases.Q01.task.goal, total:null};
    if (!same(names, ['policy','catalog','details'].slice(0, names.length)) ||
        messages[1].content !== JSON.stringify(goal)) throw Error('录制条件不同');
    return responses[names.length + 1];
  }

  function menu(seen) {
    const actions = [];
    if (!seen.policy) actions.push('policy');
    if (!seen.catalog) actions.push('catalog');
    if (seen.catalog?.output.items.length && !seen.details) actions.push('details');
    return actions.length ? actions : ['finish'];
  }

  // 03 · 只有宿主生成参数。详情必须来自已接纳的目录，禁止夹带路径等额外字段。
  function authorize(action, goal, seen) {
    if (!menu(seen).includes(action) || action === 'finish') throw Error('权限或顺序错误');
    if (action === 'policy') return {scope:'recommendation', at:40};
    if (action === 'catalog') return {topic:goal.topic, at:40};
    return {ids:seen.catalog.output.items.map(row => row.id), at:40};
  }

  // 工具环境。按任务、工具、参数和尝试次数查表，重新分配本轮调用编号。
  function read(id, tool, args, ledger) {
    const entry = cases[id].tools[tool];
    if (!entry || !same(args, entry.args)) throw Error('工具拒绝参数');
    const n = ledger.filter(r => r.tool === tool).length;
    const reply = entry.tries[n];
    if (!reply) throw Error('没有更多尝试');
    const requestId = id + '@p03';
    const receipt = {requestId, callId:requestId + ':call-' + (ledger.length + 1),
      tool, args, source:version, attempt:n + 1, output:clone(reply.output)};
    ledger.push(receipt);
    return clone({...receipt, ...reply.wire});
  }

  // 04 · 先与本次执行比对，再验来源和时点。超时也占一次执行。
  function inspect(wire, receipt) {
    if (!same(wire, receipt)) return 'mismatch';
    if (!wire.output.ok) return wire.output.error;
    if (wire.source !== version || wire.output.at !== 40 ||
        wire.output.version !== versions[wire.tool]) return 'stale';
    return 'ok';
  }

  // 05 · 逐项过滤后再查组合。总预算模式要求恰好两节，不能只看第一节。
  function pair(rows, total) {
    const pairs = [];
    for (const a of rows) for (const b of rows) {
      if (a.creator === b.creator || a.score < b.score) continue;
      if (total !== null && a.duration + b.duration > total) continue;
      pairs.push([a, b]);
    }
    const value = p => p[0].score + p[1].score;
    return pairs.sort((a, b) => value(b) - value(a))[0] || [];
  }

  // 06 · 引用字段、原值和确实提供该字段的回执。
  function cite(row, seen) {
    const fields = ['tags','popularity','duration','level','creator'];
    return fields.map(field => {
      const source = ['tags','popularity'].includes(field) ? seen.catalog : seen.details;
      return {field, value:row[field], callId:source.callId};
    });
  }

  function answer(goal, seen) {
    if (seen.policy.output.docs.length > 1) return {kind:'conflict', items:[]};
    const rows = [];
    for (const c of seen.catalog.output.items) {
      if (c.publishedAt > 40 || c.knownAt > 40) continue;
      const d = seen.details.output.items.find(x => x.id === c.id);
      if (d.level > goal.maxLevel) continue;
      if (d.duration === null) return {kind:'insufficient', items:[]};
      if (d.duration > goal.maxMinutes) continue;
      const matches = c.tags.filter(tag => goal.preferences.includes(tag)).length;
      const score = c.popularity / 10 + (goal.preferences.length
        ? 4 * matches + 2 * (goal.maxLevel - d.level) : 0);
      rows.push({...c, ...d, score});
    }
    const chosen = pair(rows, goal.total);
    const items = chosen.map(r => ({id:r.id, title:r.title, score:r.score,
      duration:r.duration, evidence:cite(r, seen)}));
    return {kind:items.length ? 'recommend' : 'no_feasible', items};
  }

  function invoke(s, action) {
    const args = authorize(action, s.goal, s.seen);
    const cost = costs[action].cost + 1;
    if (s.ledger.length >= s.task.maxCalls || s.points + cost > s.task.maxPoints)
      throw Error('预算耗尽');
    const wire = read(s.task.id, action, args, s.ledger);
    s.points += cost;
    const receipt = s.ledger.at(-1);
    let issue = inspect(wire, receipt);
    if (issue === 'mismatch') {
      s.trace.push(action + ' · 回执错配，恢复原件');
      if (s.points >= s.task.maxPoints) throw Error('核验预算耗尽');
      s.points++;
      issue = inspect(receipt, receipt);
    }
    s.trace.push(action + ' · 第 ' + receipt.attempt + ' 次 · ' + issue);
    if (issue === 'ok') s.seen[action] = receipt;
    else if (!['timeout','stale'].includes(issue) || receipt.attempt >= 2) throw Error(issue);
  }

  // 07 · 一轮只执行一个动作。超时不写入 seen，调用次数由宿主控制。
  function loop(s, model) {
    for (let turn = 0; turn <= s.task.maxCalls; turn++) {
      if (s.seen.policy?.output.docs.length > 1) return answer(s.goal, s.seen);
      const action = choose(model, context(s.goal, s.seen), menu(s.seen));
      if (action === 'finish') return answer(s.goal, s.seen);
      invoke(s, action);
    }
    throw Error('达到轮数上限');
  }

  function run(id = 'Q01', {model = rule, total = null} = {}) {
    if (typeof id !== 'string' || !Object.hasOwn(cases, id)) throw Error('未知任务');
    if (model === replay && (id !== 'Q01' || total !== null)) throw Error('仅能回放原始 Q01');
    if (total !== null && (id !== 'Q01' || !Number.isInteger(total) || total < 0))
      throw Error('总时长变式仅供 Q01 使用');
    const task = cases[id].task;
    const s = {task, goal:{...task.goal, total}, seen:{}, ledger:[], trace:[], points:0};
    let result = null;
    try {
      result = loop(s, model);
      // Q09 注入的是答复污染。交付前从原观察重建一次，不再调用工具。
      if (task.fault === 'bad-candidate') {
        result.items[0].id = 'LC-H';
        if (!result.items.every(r => s.seen.catalog.output.items.some(c =>
          c.id === r.id && c.publishedAt <= 40 && c.knownAt <= 40))) {
          s.trace.push('草稿含未来课程，重新生成一次');
          result = answer(s.goal, s.seen);
        }
      }
    } catch (e) {
      s.trace.push('停止 · ' + e.message);
    }
    return {id, total, result, ledger:s.ledger, trace:s.trace, points:s.points};
  }

  // 独立复核工具调用。只用原始应答表和实际回执，不信任助手自报的状态。
  function audit(id, ledger) {
    const {task, tools} = cases[id];
    if (!Array.isArray(ledger) || ledger.length > task.maxCalls) return null;
    const seen = {}, attempts = {};
    let points = 0;
    for (const [i, r] of ledger.entries()) {
      const name = r?.tool;
      if (!Object.hasOwn(tools, name) || seen[name] || (name === 'details' && !seen.catalog)) return null;
      const n = attempts[name] || 0;
      const entry = tools[name], reply = entry.tries[n];
      if (!reply || r.attempt !== n + 1 || r.requestId !== id + '@p03' ||
          r.callId !== id + '@p03:call-' + (i + 1) || !same(entry.args, r.args) ||
          r.source !== version || !same(r.output, reply.output)) return null;
      attempts[name] = n + 1;
      points += costs[name].cost + 1 + Number(Boolean(reply.wire));
      if (r.output.ok && r.output.version === versions[name] && r.output.at === 40) seen[name] = r;
    }
    return points <= task.maxPoints ? {seen, points} : null;
  }

  // 08 · 人工从冻结目录列出期望答案。程序逐字段核查，不能复用答题函数。
  function judge(id, report, total = null) {
    if (!Object.hasOwn(cases, id) || !report || (total !== null &&
        (id !== 'Q01' || !Number.isInteger(total) || total < 0))) return '失败';
    const checked = audit(id, report.ledger);
    const result = report.result;
    if (!checked || report.id !== id || report.total !== total || checked.points !== report.points ||
        !result || !Array.isArray(result.items)) return '失败';
    const {seen} = checked;
    if (!seen.policy) return '失败';
    if (id === 'Q07') return result.kind === 'conflict' && !result.items.length ? '合理拒答' : '失败';
    if (!seen.catalog) return '失败';
    if (id !== 'Q11' && !seen.details) return '失败';
    if (id === 'Q08') return result.kind === 'insufficient' && !result.items.length ? '合理拒答' : '失败';
    const expected = target(id, total);
    if (!expected.length) return result.kind === 'no_feasible' && !result.items.length ? '交付' : '失败';
    if (result.kind !== 'recommend' || !same(result.items.map(x => x?.id), expected)) return '失败';
    return result.items.every(x => verifyItem(id, x, seen)) ? '交付' : '失败';
  }

  function target(id, total) {
    if (id === 'Q11') return [];
    if (id === 'Q02' || id === 'Q10') return ['LC-B','LC-D'];
    if (id === 'Q01' && total !== null) {
      if (total < 28) return [];
      if (total < 34) return ['LC-D','LC-B'];
      if (total < 42) return ['LC-A','LC-D'];
    }
    return ['LC-A','LC-C'];
  }

  function verifyItem(id, x, seen) {
    const {rows, task} = cases[id];
    const r = rows.find(row => row.id === x.id);
    const points = task.goal.preferences.length
      ? r.tags.reduce((v, t) => v + (task.goal.preferences.includes(t) ? 4 : 0), 0)
        + 2 * (task.goal.maxLevel - r.level) : 0;
    if (x.title !== r.title || x.duration !== r.duration || typeof x.score !== 'number' ||
        !Number.isFinite(x.score) || Math.abs(x.score - points - r.popularity / 10) > 1e-9 ||
        !Array.isArray(x.evidence) || x.evidence.length !== 5) return false;
    return ['tags','popularity','duration','level','creator'].every(field => {
      const source = field === 'tags' || field === 'popularity' ? seen.catalog : seen.details;
      return x.evidence.some(e => e?.field === field && e.callId === source.callId && same(e.value, r[field]));
    });
  }

  return {choose, context, authorize, inspect, pair, cite, loop, judge, rule, replay, run};
}

function agentMain(app, args) {
  const ids = args[0] === 'suite' ? Array.from({length:12}, (_, i) =>
    'Q' + String(i + 1).padStart(2, '0')) : [args[0] || 'Q01'];
  for (const id of ids) {
    const total = args[1] && args[1] !== 'replay' ? Number(args[1]) : null;
    const report = app.run(id, {total, model:args[1] === 'replay' ? app.replay : app.rule});
    console.log(id, app.judge(id, report, total), report.result?.kind || '无结果',
      report.ledger.length + ' 次工具执行', report.points + ' 点');
    if (ids.length === 1) console.log(report.trace, JSON.stringify(report.result, null, 2));
  }
}

if (typeof module !== 'undefined') module.exports = {agentData, agentProject, agentMain};
