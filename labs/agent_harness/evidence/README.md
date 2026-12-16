# 已运行的本地合成证据

采集日期：2026-10-29；Python 3.9.6 / SQLite 3.54.0，外部模型调用 **0**。这是已运行结果快照，不是本次打开网页的新测量，也不是 LLM 评估。JSON 不依赖本机绝对目录。

| 文件 | 实际证据 | 查看方式 |
|---|---|---|
| `process-demo-report.json` | 真客户端退出72、服务退出82；重启3次工具尝试/1效果；原始响应及观察回放相等 | 直接阅读；完整数据库由 demo.py 重新生成 |
| `evaluation-report.json` | 9公开场景×3条件，基线任务4/9、预期行为9/9；去验证器错误完成+1；v2任务3/9；回放通过 | G.14 的“导入CLI报告”选择此文件 |
| `manifest.json` | 冻结场景及运行时源文件 SHA-256，运行前后未变 | 对比当前源码，修改后旧证据不能冒充新运行 |
| `commit-503-unknown.json` | 服务已提交后返回503，客户端status/unknown保留，尝试2 | G.14 的trace文件输入，第一条错误为unknown |
| `commit-503-recovered.json` | 原账本/原操作键恢复、3尝试，保留早期unknown事件 | G.14导入，最终成功不抹掉历史故障 |
| `v2-regression-trace.json` | 正常只读场景最终集合退化成A/B/D，独立oracle拒绝 | G.14导入，定位oracle_rejected对应finished事件 |
| `storage-identity-report.json` | 原库效果1；换空库被拒绝、无新工具尝试，unknown仍true；空库效果0 | 独立只读SQL计数的紧凑报告 |
| `boundary-report.json` | 12个边界样例符合预期，业务效果0、范围外哨兵未变 | 合成只读正常/拒绝/回执事件 |

评估原始JSON中的绝对trace路径已转换为 `trace_in_regenerated_output` 相对标识；只随包保存上述精选trace。其余大trace/数据库通过 `../ACCEPTANCE.md` 中的命令生成，不需要下载或真实凭据。报告中的耗时只覆盖该次本地宿主执行、故障重启与oracle，排除初次服务启动；不是API性能估计。Token和金额为null。

此版本本地测试：Python **22/22**（原15+新增7），Node相关机制 **19/19**（harness5、边界/trace5、ReAct9）。Python覆盖真实子进程退出、并发同键、同键异参、坏观察、预算、录制游标与HTTP局部协议；Node覆盖浏览器核心机制，不能代替真实浏览器布局/交互验收。

未验证外部真实模型、隐藏任务、真实业务、断电/损坏/分布式副本或读者学习效果。图中的Jev为后续适配位置，没有在此接入Jev服务。
