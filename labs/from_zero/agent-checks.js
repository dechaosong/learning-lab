'use strict';

function agentLessons() {
  return [
    ['choose', `const raw = model(messages, menu);
// 先验格式，再从 JSON 取 action、查白名单
return raw;`,
      (a,d,check) => {
        const menu = ['policy','catalog'];
        let calls = 0;
        const action = a.choose(() => { calls++; return '{"action":"catalog"}'; }, [], menu);
        check(calls === 1 && action === 'catalog', '只调用一次，取 JSON 内的动作名 catalog');
        for (const bad of ['{"action":"write"}','{"action":"policy","path":"/"}','{"action":"x","action":"policy"}','hello']) {
          let refused = false;
          try { a.choose(() => bad, [], menu); } catch { refused = true; }
          check(refused, '非法输出应抛错，检查 ' + bad);
        }
        return '读出 catalog · 4 条越权或格式错误的输出均被拦下';
      }],
    ['context', `const messages = [{role:'system', content:'只选工具'}];
// 加入用户目标和已核实的工具名
return messages;`,
      (a,d,check) => {
        const goal = d.cases.Q01.task.goal;
        const m = a.context(goal, {policy:{text:'不要把整份资料塞进消息'}, catalog:{}});
        check(m.map(x => x.role).join() === 'system,user,tool,tool', '角色顺序应为 system → user → tool → tool');
        check(m[1].content === JSON.stringify(goal), '不要丢掉目标里的时长和偏好');
        check(m.slice(2).map(x => x.content).join() === 'policy,catalog', '只保留已接纳的工具名');
        return '4 条消息 · 下一步查 details';
      }],
    ['authorize', `// 用 menu(seen) 和 goal 检查操作，宿主自行填参数
return {at:40};`,
      (a,d,check) => {
        const g = d.cases.Q01.task.goal;
        check(a.authorize('policy',g,{}).scope === 'recommendation', '政策范围应为 recommendation');
        check(a.authorize('catalog',g,{}).topic === 'data', '目录只能查目标主题');
        const seen = {catalog:{output:{items:[{id:'LC-C'}]}}};
        const args = a.authorize('details',g,seen);
        check(args.at === 40 && args.ids.join() === 'LC-C', '只把已见到的 ID 交给详情工具');
        for (const name of ['write','details','finish']) {
          let refused = false;
          try { a.authorize(name,g,{}); } catch { refused = true; }
          check(refused, '不能在第一轮执行 ' + name);
        }
        return '主题 data · at = 40 · 未查目录时拒绝详情';
      }],
    ['inspect', `// 先比较整个回执，再检查 output、version 和 versions[wire.tool]
return 'ok';`,
      (a,d,check) => {
        const r = {requestId:'Q01', callId:'c1', tool:'catalog', source:d.version,
          output:{ok:true, at:40, version:d.versions.catalog}};
        check(a.inspect({...r}, r) === 'ok', '内容相同的副本应通过');
        check(a.inspect({...r, callId:'c2'},r) === 'mismatch', '调用号错配，不能接纳');
        for (const [output,issue] of [[{ok:false,error:'timeout'},'timeout'],
          [{...r.output, at:20},'stale'], [{...r.output,version:'old'},'stale']]) {
          const wrong = {...r, output};
          check(a.inspect(wrong,wrong) === issue, '应报告 ' + issue);
        }
        return '同次回执可用 · 错配、超时、过期分别识别';
      }],
    ['pair', `const pairs = [];
// 只选不同创作者的两节，再比较总分
return [];`,
      (a,d,check) => {
        const rows = [['A',18,10.8,1],['B',12,3.2,1],['C',24,8.6,2],['D',16,6.9,3]]
          .map(([id,duration,score,creator]) => ({id,duration,score,creator}));
        const ids = total => a.pair(rows,total).map(r => r.id).join('');
        check(ids(null) === 'AC', '没有总时长限制时，应取分数最高的 A、C');
        check(ids(25) === '', '总共 25 分钟时没有一对合格');
        check(ids(30) === 'DB', '30 分钟内 A、B 同创作者，改选 D 和 B');
        check(ids(34) === 'AD', '时长恰好等于预算也符合要求');
        return '每节 25 分钟 → A、C · 总共 25 → 无解 · 总共 30 → D、B';
      }],
    ['cite', `const fields = ['tags','popularity','duration','level','creator'];
// 每个字段返回 {field, value, callId}
return [];`,
      (a,d,check) => {
        const seen = {catalog:{callId:'目录-2'},details:{callId:'详情-4'}};
        const r = d.cases.Q01.rows[0];
        const refs = a.cite(r,seen);
        check(refs.length === 5, '必须包含五个字段');
        for (const f of ['tags','popularity','duration','level','creator']) {
          const e = refs.find(x => x.field === f);
          check(e && JSON.stringify(e.value) === JSON.stringify(r[f]), f + ' 需要保留原值');
          check(e.callId === (['tags','popularity'].includes(f) ? '目录-2' : '详情-4'), f + ' 引用了错误回执');
        }
        return 'A 课的 5 个字段均可追溯 · 时长 18 来自详情';
      }],
    ['loop', `// 每轮用 context、menu 和 choose 做决定，invoke(s, action) 执行
// 已有冲突或选择 finish 时返回 answer(s.goal, s.seen)
throw Error('还没执行工具');`,
      (a,d,check) => {
        for (const [id,n,kind] of [['Q01',3,'recommend'],['Q03',4,'recommend'],['Q05',3,'recommend'],
          ['Q07',1,'conflict'],['Q10',2,undefined],['Q11',2,'no_feasible'],['Q12',4,undefined]]) {
          const r = a.run(id);
          check(r.ledger.length === n && r.result?.kind === kind, id + ' 预期执行 ' + n + ' 次，实际轨迹 ' + r.trace.join(' / '));
        }
        const r = a.run('Q01',{model:a.replay});
        check(r.result?.items.map(x => x.id).join() === 'LC-A,LC-C', '回放应使用传入的控制器，交付 A、C');
        check(!a.run('Q01',{model:() => '{"action":"write"}'}).ledger.length, '越权动作不得进入工具环境');
        return '首次超时共执行 4 次 · 错配 3 次 · 持续超时无交付';
      }],
    ['judge', `const checked = audit(id, report.ledger);
// 检查任务、预算、结论和引用，再返回三类判定之一
return '失败';`,
      (a,d,check) => {
        for (const id of Object.keys(d.cases)) {
          const expected = ['Q07','Q08'].includes(id) ? '合理拒答' : ['Q10','Q12'].includes(id) ? '失败' : '交付';
          check(a.judge(id,a.run(id)) === expected, id + ' 应归为' + expected);
        }
        const r = a.run();
        r.result.items[0].evidence[2].callId = '其他请求';
        check(a.judge('Q01',r) === '失败', '引用错配必须扣分');
        const other = a.run();
        other.ledger[1].output.items[0].popularity = 99;
        check(a.judge('Q01',other) === '失败', '助手和回执不能互相证明');
        check(a.judge('Q01',a.run('Q01',{total:25}),25) === '交付', '有证据的无可行组合答复属于交付');
        return '12 题 · 交付 8 · 合理拒答 2 · 失败 2 · 两份篡改均未通过';
      }]
  ];
}

if (typeof module !== 'undefined') module.exports = agentLessons;
