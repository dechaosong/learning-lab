# Agent harness 本地纵向样板 v1

对应 G.10–G.14。Python 3.9+，仅标准库；默认只使用本地合成目录和回环 HTTP，不读取既有密钥、账号或真实业务。fixture 是预写响应，rule 是公开规则，replay 是录制响应执行回放，均不是 LLM 推理。G.13/G.14 扩展见 [边界与评估协议](BOUNDARIES_EVALUATION.md)，章节覆盖与证据边界见 [验收映射](ACCEPTANCE.md)。

## 一条命令生成可查证产物

从仓库根目录运行，输出目录必须不存在：

```sh
python3 labs/agent_harness/demo.py --output /tmp/harness-demo
python3 -m unittest discover -s labs/agent_harness -p 'test_*.py' -v
```

`report.json` 包含环境、每个场景的独立 oracle、尝试数、两端退出码与未验证范围。`read.json` / `rule.json` 是只读链，`unknown-checkpoint.json` 是服务提交后丢回执的客户端快照，`recovered.json` 是新进程恢复结果，`replay.json` 是在新服务账本上重放原始响应。`client.sqlite` 是客户端 checkpoint；`business.sqlite` / `replay-business.sqlite` 是不同服务账本。服务进程在 demo 退出时收尾，文件保留供检查。

```sh
python3 labs/agent_harness/oracle.py --trace /tmp/harness-demo/recovered.json --ledger /tmp/harness-demo/business.sqlite
```

预期：query 一次，submit 首次提交后回执丢失，恢复 submit 一次，共 **3 次工具尝试、1 笔业务效果**。回放使用三条已录响应，但不重放网络故障，所以新环境中只需 query+submit 两次工具尝试；比较响应、输入、观察与结果，不要求重现原故障耗时。

## 分终端观察恢复

新建一个实验目录（示例名可换）；同一实验重启不要换数据库：

```sh
mkdir /tmp/harness-manual
python3 labs/agent_harness/service.py --db /tmp/harness-manual/business.sqlite --ready-file /tmp/harness-manual/ready.json --port 8765 --fault commit-drop
```

另一终端首次执行，退出码预期 72：

```sh
python3 labs/agent_harness/runner.py --endpoint http://127.0.0.1:8765 --checkpoint /tmp/harness-manual/client.sqlite --trace /tmp/harness-manual/first.json --write-demo --crash after-unknown
```

服务在 COMMIT 后硬退出，退出码预期 82。重启服务，不再加故障；再从**原 checkpoint**恢复：

```sh
python3 labs/agent_harness/service.py --db /tmp/harness-manual/business.sqlite --ready-file /tmp/harness-manual/ready.json --port 8765
```

```sh
python3 labs/agent_harness/runner.py --endpoint http://127.0.0.1:8765 --checkpoint /tmp/harness-manual/client.sqlite --trace /tmp/harness-manual/recovered.json --write-demo
python3 labs/agent_harness/oracle.py --trace /tmp/harness-manual/recovered.json --ledger /tmp/harness-manual/business.sqlite
```

客户端异常退出前，状态已在 SQLite 保存；它可能来不及导出 `first.json`，因此恢复依据不是这份可缺失的导出文件。**恢复必须复用原服务 business.sqlite。** 丢失/替换为空数据库不属于这里验证过的恢复：客户端 checkpoint 不是业务账本备份，不能证明曾经的业务效果已被撤销。

服务绑定端口若已占用，选其他空闲端口并同步 endpoint；自动 demo 使用系统分配端口。

## 接口、版本与范围

- `protocol.py`：`harness-v1`、`synthetic-catalog-v1`；固定 `demo-001`、3 件可用物品、单价 ≤20，合法结果集合 A/B/C。
- `adapters.py`：`respond(context, index) -> (raw, metadata)`。只生成提议，不执行工具。
- `runner.py`：执行前白名单、精确字段、类型、任务范围、预算；保存响应、规范化参数、操作身份与事件。收到坏观察不伪报成功。
- `service.py`：只绑定 `127.0.0.1`；`/query`、`/submit`、`/receipt/{key}` 和 `/health`。清单写入是合成业务，不是支付/通知/真实账户。
- `oracle.py`：独立固定任务约束；不导入控制器、不相信 `status=succeeded`，写任务还只读查询服务账本。
- `test_harness.py`：真正创建/退出子进程，临时目录隔离，分别检验客户端和服务存储。

参数规范化以“无序集合清单”为前提：items 排序、JSON key 排序，拒绝 NaN、重复 JSON key、额外字段、重复 ID 与越界 ID。操作身份固定为 `demo-001:submit`，因为此样板只允许一个任务的一次清单意图。重新运行另一项实验应使用全新数据库，不可将此常量设计直接复制到多意图或多租户业务。

服务 `BEGIN IMMEDIATE` 在同一事务写入 `operations(key PRIMARY KEY, task_id, args, identity, result)` 和 `effects(key PRIMARY KEY, items)`。同键同参返回原结果，同键异参返回 409；同键并发被事务串行化。`checkpoint(id=1, body)` 在另一数据库中保存运行器状态。事务使用 `synchronous=FULL`，不声明覆盖硬件失效、文件系统锁异常或磁盘损坏。

任务状态与操作状态：pending / executing / succeeded / failed / unknown。传输异常保留 unknown，下次显式启动按原操作在剩余预算内重试；未恢复的 unknown 不能被最终成功掩盖。写请求仅在本服务保证提交前拒绝的 400/409 下记确定失败；503、408等其他 HTTP 错误保持 unknown，不能从 HTTP 失败推出业务未发生。只读请求明确失败可停止。新增 commit-503 故障在事务成功后返回503，按原键恢复仍只有一笔效果。移植到别的服务必须重新定义错误语义。

预算记录每次工具发送尝试，包括恢复。预算耗尽时不再问模型，不能无限 finish/repair；默认 6。同一个 checkpoint 恢复时不得改变 write / budget / controller / task / version；HTTP 模型的 endpoint、model 与采样设置、回放录制身份也一并绑定。一次恢复的耗时记录为 `elapsed_seconds_last_run`，不冒充完整任务的端到端时延。已有终止 checkpoint 再次启动返回原终止结果，不偷偷清空。

## 故障矩阵与退出码

| 注入 | 机制 | 独立预期 |
|---|---|---|
| `--crash after-response` | 客户端响应落盘后 `os._exit(70)` | 新进程消费已录原文，不跳过或重新采样 |
| `--crash before-execute` | 客户端保存提交操作后 `os._exit(71)` | 零业务效果，原 pending 可恢复 |
| `--fault precommit-exit` | 服务写事务中、commit 前 `os._exit(81)` | 重启 SQLite 后整个事务回滚 |
| `--fault commit-drop` | 服务 commit 后 `os._exit(82)` | 一笔效果，客户端没回执 |
| `--fault commit-503` | 服务 commit 后返回 HTTP 503 | 一笔效果，客户端保存 unknown；原键恢复 |
| 恢复时改用空数据库 | `/health` 的 storage_id 与 checkpoint 不同 | 不发送业务工具；原 unknown 保留，新库零效果 |
| `--crash after-unknown` | 客户端保存 unknown 后 `os._exit(72)` | 新进程按原 key 恢复 |
| `--crash after-receipt` | 客户端拿回执后、checkpoint 前 `os._exit(73)` | 磁盘仍 executing，但同键不重复效果 |
| `query-error` / `bad-observation` | 503 / 缺少版本字段 | 明确停止，不伪造成功 |
| 同键并发 / 异参 | 两个 HTTP 线程请求 / 改为 A/B/D | 唯一效果 / 409 冲突 |
| 极小预算 / 越权工具 | 0 预算 / delete 提议 | 工具前拒绝，零效果 |

这些退出仅针对本实验新建子进程，不终止其他应用。全部测试默认不调用外部模型。

## 响应录制与执行回放

在全新的服务数据库与客户端 checkpoint 上执行：

```sh
python3 labs/agent_harness/runner.py --endpoint http://127.0.0.1:8765 --checkpoint /tmp/new-replay-client.sqlite --trace /tmp/new-replay.json --controller replay --recording /tmp/harness-demo/recovered.json --write-demo
```

示例 endpoint 必须指向**新建的合成服务账本**。推荐先运行 demo，它自动隔离。Replay 仅接受完整成功 trace，核对协议/目录版本、每次上下文摘要、工具参数、观察顺序与结果、事件消费数量；不再次调用模型、不要求新采样逐字一致。普通 JSON/digest 不是防篡改签名；工具账本与版本仍需独立可信来源。

## 可选真实 HTTP 模型

当前代码未在外部真实模型上验证。它使用 Chat Completions 风格的 JSON 正文接口，不宣称兼容所有供应商/模型字段。只有以下参数显式出现才启用：

```sh
python3 labs/agent_harness/runner.py \
  --endpoint http://127.0.0.1:8765 \
  --checkpoint /tmp/model-client.sqlite --trace /tmp/model-trace.json \
  --controller http --allow-model-http \
  --model-endpoint https://YOUR-ENDPOINT/v1/chat/completions \
  --model YOUR-PINNED-MODEL --prompt-api-key
```

这是用户自己选择并执行的外部请求，会把**合成任务、已收到的合成工具观察**发给指定服务，可能产生费用。程序不读取环境变量、既有登录文件或保存的 key；`--prompt-api-key` 在终端不回显输入，仅保存在内存，不写 trace。无鉴权的本地模型可省略该选项，HTTP 只允许 loopback，否则必须 HTTPS；禁止含凭据/query/fragment 的 endpoint 和重定向，不使用环境代理。

请求固定 `temperature=0, stream=false` 与 `response_format=json_object`；必须确认所选模型支持它们。正文必须是课程 action JSON，finish_reason 必须为 stop。超时/限流/拒绝/截断等记录错误并停止，无自动外部重试。分别记录请求别名 requested_model、返回 model、正文 id（response_id）、x-request-id 响应头（request_id）和真实 usage，缺失留 null，不能据别名推断权重版本；没有 usage 就记 null，不推测价格。程序不索取或记录隐藏思维链。

真实评估需另冻结任务、采样设置、模型版本、预算和重复次数（教学建议每任务至少 3 次，仍不能证明普遍可靠性），保留所有失败，分别报告模型与 fixture/rule 成绩。一次 API 连通不是可靠 Agent 验收。当前 demo 只证明这组本地合成协议和故障场景。

## 学习者验收

交付一份正常 trace、故障时 checkpoint、恢复 trace、独立账本 oracle 与原始报告。能解释三次尝试为何只有一笔效果，能指出同键异参为何不覆盖，能把一条“结构合法但超价”的动作判为任务失败，最后把单意图扩展为两个意图的身份设计。

P.03 旧规则实验未修改。它的 `validateAction` 对照固定 `propose(view(state))`，`executionMatches` 依赖规则确定性；后续接模型必须拆开规则忠实性、所有控制器共用的协议合法性、最终业务 oracle，不可原样复用确定性 checker 判模型。

### 原业务存储身份

服务数据库持久保存 `storage_id`，客户端checkpoint在首次执行前绑定它。恢复到另一空库会记录 `service_storage_identity_changed`，不调用业务工具，保留未解决unknown；原库效果不能由客户端副本推断消失。健康握手是只读控制开销，不计入query/submit尝试数。此身份检查不证明磁盘内容无损、备份足够新或抵抗恶意复制身份；这些均未验收。缺少身份的旧checkpoint应单独审查，不自动升级为可信恢复。
