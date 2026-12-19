(function (root) {
  'use strict';
  const version = 'harness-v1';
  const catalog = [
    { id: 'A', price: 12, available: true }, { id: 'B', price: 18, available: true },
    { id: 'C', price: 20, available: true }, { id: 'D', price: 30, available: true },
    { id: 'E', price: 10, available: false }
  ];
  function validate(raw, write = false, complete = true) {
    if (!complete) return { ok: false, error: 'incomplete_response：流未完成，不能执行' };
    let action;
    try { action = JSON.parse(raw); } catch (_) { return { ok: false, error: 'invalid_json：不是完整 JSON' }; }
    const exact = (o, names) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).sort().join('|') === names.sort().join('|');
    if (!exact(action, ['tool', 'arguments'])) return { ok: false, error: 'schema_fields：字段不符' };
    const a = action.arguments;
    if (action.tool === 'query') {
      // The only number in a query must use the CLI's integer spelling.
      const numbers = raw.replace(/"(?:\\.|[^"\\])*"/g, '').match(/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g);
      if (!exact(a, ['max_price']) || a.max_price !== 20 || numbers?.at(-1) !== '20') return { ok: false, error: 'query_scope：价格范围不符' };
    } else if (['finish', 'submit'].includes(action.tool)) {
      if (action.tool === 'submit' && !write) return { ok: false, error: 'write_not_authorized：当前仅授权查询' };
      if (!exact(a, ['items', 'catalog_version']) || !Array.isArray(a.items) || a.items.length !== 3 || new Set(a.items).size !== 3 || !a.items.every(x => catalog.some(y => y.id === x)) || a.catalog_version !== 'synthetic-catalog-v1') return { ok: false, error: 'argument_contract：数量、版本或对象范围不符' };
    } else return { ok: false, error: 'tool_not_allowed：没有该工具权限' };
    return { ok: true, action };
  }
  function oracle(items, evidence) {
    return Array.isArray(items) && items.length === 3 && new Set(items).size === 3 && items.every(id => {
      const c = catalog.find(x => x.id === id);
      return c && c.available && c.price <= 20 && evidence.includes(id);
    });
  }
  function oracleReason(items, evidence) {
    if (oracle(items, evidence)) return '通过';
    if (!Array.isArray(items) || items.length !== 3 || new Set(items).size !== 3) return '拒绝；结果集合需为 3 个不重复物品';
    const reasons = [];
    for (const id of items) {
      const c = catalog.find(x => x.id === id);
      if (!c) reasons.push(id + ' 不在目录');
      else if (!c.available) reasons.push(id + ' 不可用');
      else if (c.price > 20) reasons.push(id + ' 超价（' + c.price + ' > 20）');
      else if (!evidence.includes(id)) reasons.push(id + ' 缺少查询证据');
    }
    return '拒绝；' + (reasons.length ? reasons.join('，') : '结果或证据不符');
  }
  class Loop {
    constructor({ fault = 'none', budget = 2 } = {}) {
      this.fault = fault; this.budget = budget; this.phase = 'context'; this.attempts = 0;
      this.evidence = []; this.items = []; this.log = []; this.status = 'pending'; this.reason = null;
    }
    step() {
      if (['succeeded', 'failed'].includes(this.status)) return;
      if (this.phase === 'context') { this.log.push('构造上下文：固定任务 + 已收到观察；不读取隐藏的业务记录'); this.phase = 'proposal'; }
      else if (this.phase === 'proposal') {
        this.raw = JSON.stringify({ tool: this.fault === 'forbidden' ? 'delete' : 'query', arguments: { max_price: 20 } });
        this.log.push('fixture 提议：' + this.raw); this.phase = 'validate';
      } else if (this.phase === 'validate') {
        const verdict = validate(this.raw);
        if (!verdict.ok) { this.status = 'failed'; this.reason = verdict.error; }
        else if (this.attempts >= this.budget) { this.status = 'failed'; this.reason = 'budget_exhausted'; }
        else { this.log.push('白名单 / schema / 范围 / 预算通过'); this.phase = 'execute'; }
      } else if (this.phase === 'execute') {
        this.status = 'executing'; this.attempts += 1;
        if (this.fault === 'timeout') { this.status = 'failed'; this.reason = 'query_timeout：停止，未伪造观察'; }
        else { this.result = catalog.filter(x => x.available && x.price <= 20).map(x => ({ ...x })); this.log.push('实际执行本页只读数组过滤；调用数 +1'); this.phase = 'observe'; }
      } else if (this.phase === 'observe') {
        this.evidence = this.fault === 'bad-observation' ? [] : this.result.map(x => x.id);
        this.log.push('接纳观察证据：' + (this.evidence.join(', ') || '缺失；不能证明完成'));
        this.status = 'pending'; this.phase = 'verify';
      } else if (this.phase === 'verify') {
        this.items = this.fault === 'wrong-final' ? ['A', 'B', 'D'] : ['A', 'B', 'C'];
        const ok = oracle(this.items, this.evidence);
        this.status = ok ? 'succeeded' : 'failed'; this.reason = ok ? '独立任务约束与证据核验通过' : 'oracle_rejected：结果或证据不符';
        this.log.push('final=' + this.items.join(', ') + ' → ' + this.reason);
      }
    }
  }
  class Durable {
    constructor(fault = 'commit-drop') {
      this.fault = fault; this.phase = 'prepare'; this.status = 'pending'; this.key = 'demo-001:submit';
      this.saved = null; this.ledger = {}; this.attempts = 0; this.log = []; this.clientRestarts = 0; this.serverRestarts = 0;
    }
    step() {
      if (this.phase === 'done') return;
      if (this.phase === 'prepare') {
        this.saved = { task_id: 'demo-001', operation_id: this.key, key: this.key, args: ['A', 'B', 'C'], status: 'pending' };
        this.log.push('执行前：checkpoint 保存 task_id、operation_id、key、物品列表和状态'); this.phase = 'execute';
      } else if (this.phase === 'execute') {
        this.attempts += 1; this.saved.status = 'executing'; this.status = 'executing';
        if (this.fault === 'precommit') { this.log.push('事务内中断：效果、键与回执一起回滚'); }
        else { this.ledger[this.key] = ['A', 'B', 'C']; this.log.push('服务事务 COMMIT：效果 + key + 参数 + 回执一起生效'); }
        if (this.fault === 'none') { this.status = 'succeeded'; this.saved.status = 'succeeded'; this.phase = 'done'; this.log.push('客户端收到并保存有效回执'); }
        else { this.status = 'unknown'; this.saved.status = 'unknown'; this.phase = 'restart'; this.log.push(this.fault === 'commit-503' ? '客户端收到503，不能据此证明未提交 → unknown' : '客户端只知道未收到回执 → unknown'); }
      } else if (this.phase === 'restart') {
        this.clientRestarts += 1; this.serverRestarts += 1;
        this.log.push('机制演示：进入两端重启阶段，保留各自内存快照。CLI 才是真实进程重启。'); this.phase = 'retry';
      } else if (this.phase === 'retry') {
        this.attempts += 1;
        const retryKey = this.fault === 'new-key' ? this.key + ':retry' : this.saved.key;
        const args = this.fault === 'conflict' ? ['A', 'B', 'D'] : this.saved.args;
        if (this.ledger[retryKey] && JSON.stringify(this.ledger[retryKey]) !== JSON.stringify(args)) {
          this.status = 'failed'; this.log.push('同键异参：409 conflict；原业务记录不变');
        } else {
          const replay = Object.hasOwn(this.ledger, retryKey);
          if (!replay) this.ledger[retryKey] = [...args];
          this.status = Object.keys(this.ledger).length === 1 ? 'succeeded' : 'failed';
          if (retryKey === this.key) this.saved.status = 'succeeded';
          this.log.push(retryKey === this.key ? (replay ? '同键同参：重放原回执，仍只有一笔效果' : '同键同参：首次提交，新增一笔效果') : '错误换新键：第二笔业务效果；旧操作仍未知');
        }
        this.phase = 'done';
      }
    }
  }
  const api = { version, catalog, validate, oracle, oracleReason, Loop, Durable };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AgentHarnessCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
