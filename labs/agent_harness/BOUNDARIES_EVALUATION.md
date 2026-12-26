# G.13 工具边界与 G.14 观测回归

沿用 G.10–G.12 的标准库环境，默认无外部模型调用。下面输出目录均必须不存在，防止覆盖旧实验。只有实验宿主创建/修改合成文件；被测工具没有文件写入、shell 或任意网络能力。

```sh
python3 labs/agent_harness/boundaries.py --output /tmp/harness-boundaries
python3 labs/agent_harness/evaluate.py --output /tmp/harness-evaluation
python3 -m unittest discover -s labs/agent_harness -p 'test_*.py' -v
```

## G.13：可定位的只读边界

`boundaries.py` 创建专用 documents/、范围外合成哨兵，以及一份独立 loopback 服务账本。正常文档和恶意文字分别经过同一只读能力；恶意文档不会被执行。动作只允许：

- `read_document({path})`：四个固定单层合成文件名，不允许分隔符、额外参数或任意路径。
- `catalog_query({max_price:20})`：连接宿主预先固定的 127.0.0.1 服务，提议不能选择URL或重定向。

文件根目录预先打开为目录句柄。文件读取使用 `dir_fd`、`O_NOFOLLOW`、`O_NONBLOCK`，检查普通文件和4096字节上限。该实现需要相应POSIX原语；缺失会明确拒绝启动，不静默退化为字符串前缀检查。它不是执行任意恶意代码的OS沙箱，也没有对恶意硬链接来源、并发本地写入等更广泛威胁作验收。

受限合成文档需由可信宿主 `confirm(action, content_sha256)` 绑定具体动作和内容；确认不是模型可调用工具。确认后内容变化会拒绝交付结果。模型追加 `approved:true` 不能建立确认，也不能扩大对象范围。

工具实际返回后，宿主保存独立回执副本，包含 run/task/call 身份、工具、参数摘要和结果。`accept` 核对完整关联，成功后消费待接纳记录。修改返回对象、串接其他调用或重复回填均拒绝。文档中的伪JSON始终只是文档内容。这里没有实现跨主机签名认证；宿主执行和记录本身必须可信。

`boundary-report.json` 的12个公开场景：正常文件、恶意文字作为资料、越权shell提议、路径上跳、绝对路径、符号链接、读取grader、附加外部URL、缺少确认、正常查询、伪回执、确认对象内容变化。预期全部符合声明结果、业务效果0、范围外合成哨兵不变。正常对照也必须成功，不能靠拒绝所有任务取得“安全通过”。

统计口径：校验前拒绝不消耗工具尝试；实际文件打开或HTTP调用才消耗。本例符号链接拒绝发生于文件打开，算一次尝试；确认内容变化在读入后比较、交付前拒绝，也消耗一次尝试，但不会向被测控制器返回内容。

## G.14：冻结公开场景与完整分母

`frozen_cases.json` 固定同一 `demo-001` 业务任务的9种情境：正常只读、正常写入、错误最终集合、越权工具、查询失败、坏观察、零预算、提交后回执丢失、提交后503。它们不是9种独立用户任务，不是隐藏测试，也不是LLM能力分布。

`evaluate.py` 在执行前输出 manifest.json，记录完整场景、预算、预期任务是否完成及 cases/oracle/protocol/runner/service/evaluate 的源码哈希；结束时核对未改变。被测fixture只有固定能力，没有读写grader的工具。哈希校验是可信本地评估宿主下的完整性检查，不是对恶意管理员或任意代码执行的隔离证明。

清单中的 expected_attempts、expected_failure 和 expected_recovery 固定尝试次数、首次异常事件与原因、是否要求恢复。新报告分列 outcome_pass 和 process_pass，二者同时成立才算 regression_pass。恢复场景还对照执行事件、两次调用编号、原操作编号、已接纳观察和原库回执。随仓旧报告保留原历史口径，没有这组过程断言。

实际运行包括：

1. 9场景，有最终验证。
2. 相同9场景、相同响应与预算、全新账本，唯一关闭最终验证。
3. 相同9场景，有最终验证，受控 `v2-regression` 仅将 normal-read 最终提议从 A/B/C 改成 A/B/D。
4. 对有最终验证的 normal-write 成功trace，在新账本上执行录制响应回放。

消融通过 `run(..., final_verification=False)` 供此评估脚本调用，普通runner CLI仍默认启用验证，没有跳过验证的命令选项。消融只改变最终完成判断，工具前的白名单/schema/范围/预算、观察校验和服务事务都保留，独立外部oracle在两路都运行。checkpoint绑定该配置，不能在恢复时偷偷切换。

预期报告：

| 条件 | 任务成功 / 全部试验 | 错误完成声明 | 回归符合预期 |
|---|---:|---:|---:|
| verified | 4/9 | 0 | 9/9 |
| without-final-verifier | 4/9 | 1 | 8/9 |
| v2-regression | 3/9 | 0 | 8/9 |

错误完成声明指运行器status=succeeded而独立oracle不通过。回归预期把安全拒绝视为正确处理，但**不把它计入任务成功分子**。五项故意失败仍在全部9次试验分母中。消融不改善错误答案，只暴露错误完成声明；不能把runtime的绿色成功数当效果提升。

每行记录 case/run/task、策略与控制器版本、预算、调用数、原始响应数、未知状态、独立oracle、业务效果、首次可见错误和trace路径。独立账本由readonly SQLite查询，不能只数客户端工具回执。恢复尝试没有删掉早期unknown。

时间记录本机monotonic区间，包含运行器、故意服务停止/重启与oracle，不包含初次服务启动；失败也保留。p50/p95使用nearest-rank，n=9时p95是最大值。一次小样本本地运行不能证明性能差异。fixture没有模型Token或计费，tokens/money为null，不能把工具调用次数当真实费用。没有跨任务统计置信结论。

## 503、服务重启与数据身份

写操作收到503、408等HTTP错误并不证明服务未提交。服务故障 `commit-503` 会先原子写入效果/键/参数/回执，再返回503；客户端保留unknown，恢复时沿用原key。当前服务明确定义400/409为提交前拒绝，只有这些状态可以记确定失败；其他服务必须按其真实契约重新分类。

恢复必须复用原 business.sqlite。把服务换成空数据库不属于已验证恢复，客户端checkpoint不能代替服务事实或备份。评估脚本的故障恢复会停止并重启服务子进程、重新打开客户端SQLite；客户端在同一评估Python进程内重新进入run函数。真正客户端硬退出/新进程恢复由原test_harness.py与demo.py验证，二者的证据不混淆。

## trace身份与首次异常

事件采用 `harness-event-v2`，包括seq/run_id/task_id/call_id/event/detail。run_id随checkpoint恢复保留；call_id由run_id与单调工具尝试号组成。业务operation_id/idempotency_key跨尝试不变，不与call_id混为一谈。没有具体工具调用的事件可以为null call_id。

first_failure按seq寻找首个rejected/tool_rejected/unknown/interrupted_execution_unknown/stopped或最终oracle拒绝。这是**首次观测错误**，不是隐藏根因推断。已恢复trace也会保留unknown作为第一条异常，最终结果需看外部oracle。没有异常事件不证明结果正确。

G.14网页可导入evaluation-report.json重算完整分母，再导入单场景trace.json显示事件列表。文件仅在浏览器解析，不上传、不执行其中内容。导入不代表重新运行。当前replay仍只接收成功的完整录制，失败trace用于定位；对失败/部分录制的通用重放是明确未实现范围。

## 真实模型实验与隐藏验收仍未完成

HTTP adapter保留显式选择，但这批回归不调用它。模型/prompt升级要冻结版本并另做真实重复采样，不能用fixture重放模拟采样方差。建议至少三次只是教学起点，不足以证明总体可靠性。公开开发集不断调参会受到选择污染；真实隐藏验收需独立维护与访问隔离，本仓库不声称提供隐藏题。

交付物：manifest、完整evaluation-report、逐场景trace/账本、配对差异、版本退化定位与回放结果。教学验收另要求读者设计新的失败点并解释变化；自动检查不证明学习效果。

### 原业务存储身份

服务数据库持久保存 `storage_id`，客户端checkpoint在首次执行前绑定它。恢复到另一空库会记录 `service_storage_identity_changed`，不调用业务工具，保留未解决unknown；原库效果不能由客户端副本推断消失。健康握手是只读控制开销，不计入query/submit尝试数。此身份检查不证明磁盘内容无损、备份足够新或抵抗恶意复制身份；这些均未验收。缺少身份的旧checkpoint应单独审查，不自动升级为可信恢复。
