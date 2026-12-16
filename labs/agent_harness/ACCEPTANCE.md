# G.10–G.14 与 ReAct 插页验收映射

本样板是合成协议与恢复实验；fixture、规则及录制回放分开标注，不代表真实模型能力。页面内存状态机、Python 回环服务/SQLite 与外部真实模型是三个证据层，不能混称“已验证”。

| 章节 | 大纲覆盖与学习产物 | 可执行验收 | 明确边界 |
|---|---|---|---|
| G.10 | adapter/版本/上下文摘要；结构输出三层检查；流式、限流、超时、取消；录制与新采样；冻结任务 | `test_harness.py` 的 HTTP 本地响应、截断、严格 JSON、显式 opt-in、回放版本/上下文检查；`evaluate.py` 完整报告 | HTTP 为非流式 Chat Completions 风格；流式、后台取消未实现；没有真实模型调用 |
| G.11 | 不可变任务；组件所有权图；控制/数据/写入线型；六步调用时序；状态、预算与上下文；手写/框架职责对照 | 只读 fixture 与 rule 各1次 query；越权、超价、缺证据、零预算均不能成功 | 单一冻结任务；框架对照是职责映射，不是假称集成框架 |
| G.12 | checkpoint/账本分别持久化；稳定操作键、规范化参数；unknown；同事务幂等；两端重启；取消/到期边界 | 真子进程退出 70/71/72/73/81/82；同键并发/异参；commit-503；空库身份拒绝；独立只读 ledger oracle | 原业务账本必须仍存在；storage_id不证明无损/备份新鲜/防恶意克隆；无自动取消、过期键或补偿事务 |
| G.13 | 数据/指令来源；工具白名单、精确字段与对象范围；文件/网络边界；确认绑定；伪回执；正常与对抗对照 | `boundaries.py` 的12场景：临时POSIX目录、固定loopback、越界/符号链接/伪造/过期确认拒绝；0效果与外部哨兵未变 | 不执行任意代码；不是OS沙箱；不涵盖硬链接或并发恶意本地写入；非通用提示注入保证 |
| G.14 | run/task/call事件身份；raw录制与执行回放；独立grader；冻结分母与污染；成本/时延；配对验证器消融与v2退化定位 | 9公开场景×3条件；原始trace/manifest；完整分母；ledger计数；不再采样的回放；第一处观察失败 | 是同一任务9故障场景，不是9独立用户任务；公开无隐藏集；成本/Token未知为null；非LLM时延/可靠率 |
| G.P1 | 原问题/交织机制/论文条件与反例/边界/后续；原始文档环境；条件迁移；手动动作与证据检查 | `tests/react-paper.test.cjs`；观察改变下一搜索对象；固定链迁移失败；另一合法证据顺序仍通过；缺失、预算和伪回执 | 浏览器规则不是LLM，不复现论文基准，不评价隐藏思维链；不是持久执行系统 |

每个页面另含先修、实验前假设、原创图、交互、手算/状态判断、失败例、迁移任务与外部阅读。ReAct 表格固定 arXiv v3 / Table 1，HotpotQA EM 与 FEVER accuracy 不合并成一个率。

## 最小可重复命令

从仓库根运行，输出目录必须是新的教学目录：

```sh
node --test tests/agent-harness.test.cjs tests/agent-boundaries-trace.test.cjs tests/react-paper.test.cjs
python3 -m unittest discover -s labs/agent_harness -p 'test_*.py' -v
python3 labs/agent_harness/demo.py --output /tmp/harness-demo
python3 labs/agent_harness/boundaries.py --output /tmp/harness-boundaries
python3 labs/agent_harness/evaluate.py --output /tmp/harness-evaluation
```

`evidence/` 保存一次本地运行的紧凑、可导入 JSON 与报告。完整 SQLite/trace 由上面命令生成；静态证据不是每次打开网页的新运行，也不是远程CI。服务/客户端的新进程证据来自 `demo.py` 和 `test_harness.py`；评估脚本重启真实服务，但客户端恢复在同一评估进程重新打开 checkpoint，不能单独用于宣称客户端进程死亡验收。

`completed_constraint_violations` 统计自报成功且 oracle 明确发现最终项目、目录版本或证据内容约束不符的次数；`false_completion_claims` 覆盖所有自报成功而 oracle 未通过的情况。恢复分母仅为明确注入两类提交后故障的场景，两者恢复通过仍不说明任意故障均可恢复。

未执行：外部真实模型兼容/重复采样、流式传输、磁盘损坏/断电、分布式副本、隐藏任务集、读者试学；浏览器整体验收由主任务统一完成。P.03原规则checker没有在这里迁移，不能原样用作模型路线合法性检查。
