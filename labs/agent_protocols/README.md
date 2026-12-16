# G.15：固定版本协议的本地只读往返

范围：MCP **2025-11-25** 的有限 stdio 教学子集。Python 3.9+、标准库；客户端启动自己的真实子进程，不使用网络、模型或既有凭据。A2A 文档固定 **1.0.0**，协议主次版本为 **1.0**；本目录没有 A2A wire server，网页仅有独立内存交接状态模型。

## 运行

从仓库根目录执行，输出目录必须不存在：

```sh
python3 labs/agent_protocols/demo.py --output /tmp/protocol-demo
python3 -m unittest discover -s labs/agent_protocols -p 'test_*.py' -v
node --test tests/mcp-agent-protocols.test.cjs
```

`report.json` 是五个真实本地进程场景的汇总；`normal-trace.json`、`tool-error-trace.json`、`wrong-id-trace.json`、`delay-trace.json`、`version-trace.json` 保存实际发送/接收对象。正常路径3请求+3响应+1通知=7条消息，1次工具执行，独立oracle通过。版本不匹配时服务返回其支持版本，客户端不支持就关闭，不发送 initialized 或工具调用。

`evidence/` 为一次已经运行的紧凑快照，不是新打开页面时重跑。报告给源码SHA-256，没有本机绝对路径依赖。完整测试还覆盖未初始化/未通知initialized时请求、通知无响应、重复ID、bool非法ID、严格JSON、宿主/服务分别拒绝参数与工具、错误响应ID。

## 方法、能力和边界

| 项目 | 实现 |
|---|---|
| 传输 | 子进程stdin/stdout，UTF-8，每行一个JSON-RPC对象；不混日志 |
| 初始化 | initialize → 版本/能力响应 → notifications/initialized |
| 能力 | 服务tools={}；客户端capabilities={} |
| 基本方法 | ping；tools/list单页；tools/call仅catalog_query |
| 输入 | max_price必须整数20，无额外字段；宿主与服务都检查 |
| 结果 | content文本与structuredContent一致；isError明确工具失败 |
| 身份 | 每会话唯一整数请求ID，服务也接受字符串ID；响应必须同类型同ID |
| 错误 | −32600/−32601/−32602协议错误；输入范围或工具执行失败为isError；−32000初始化状态是本应用约定 |
| 超时 | 发送取消通知（initialize除外），不再接纳本次结果；关闭stdin，必要时终止自己的子进程 |
| 来源 | bridge只读导入agent_harness/protocol.py的任务与query，不导入写业务服务 |

正常宿主入口拦截未发现工具与越界参数，测试刻意直接发坏 tools/call 验证服务也拒绝。服务不信任客户端已校验。readOnlyHint是说明，真正只读来自没有写工具的执行实现；服务元数据不能单独证明安全。

这个客户端只接受固定工具描述/schema，并非通用JSON Schema 2020-12解释器。未实现：HTTP及其OAuth授权、资源/提示模板、服务端反向请求、分页、流式或多请求并发、任务扩展、通用客户端兼容套件、持久化checkpoint、业务幂等、A2A传输。不能把本教学子集宣传为完整MCP实现或认证方案。

请求ID不是业务幂等key。若增加写能力，须在业务首次执行前另存稳定操作身份，依赖原业务账本核验；不能用新会话、协议成功响应或取消通知代替恢复契约。这里没有写业务工具，所以报告仅说“暴露写工具数0”，不把工具调用计数伪装成真实业务账本。

## 超时实验的精确含义

服务`--fault delay`在只读查询后等待1秒。客户端工具等待上限降到0.05秒，发送notifications/cancelled，随后关闭连接并收尾自己的服务进程。顺序服务没有并行取消处理器，通知可能还未被消费；因此只证明“超时记录、停止接纳、进程清理”，不证明远端已取消或回滚。真实正常初始化仍使用2秒截止时间，避免把进程启动误判为工具超时。

退出流程先关闭stdin并等0.2秒，再terminate并等1秒，仍未退出才kill。这些是教学运行预算，不是MCP规范规定的固定秒数。仅针对本客户端创建的子进程。

## A2A 状态例

网页核心在`assets/mcp-agent-protocols-core.js`：创建合成父/子任务、记录Message、更新Task状态、生成Artifact并独立检查。完成但工件含D时父任务失败；完成后的取消返回TaskNotCancelableError，原工件保留；串错contextId/taskId拒绝。父任务如何传播失败是本应用策略，不声称协议自动提供该策略。

没有Agent Card发现、HTTP/gRPC/SSE、鉴权、真实跨代理交接、磁盘任务恢复或外部业务。浏览器的MCP演示同样不是stdio证据；真实往返以Python trace为准。

## 官方来源（核对2026-10-29）

- [MCP 2025-11-25 Lifecycle](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle)
- [MCP 2025-11-25 Transports](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)
- [MCP 2025-11-25 Tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)
- [MCP Message / ID规则](https://modelcontextprotocol.io/specification/2025-11-25/basic)
- [MCP Cancellation](https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/cancellation)
- [MCP Authorization](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization)
- [A2A 1.0.0 specification](https://a2a-protocol.org/v1.0.0/specification/)

固定版本是为了可复核，不声称它们是最新版。不同版本的生命周期、JSON-RPC操作名和状态表示应重新核对，不能混用旧版示例。
