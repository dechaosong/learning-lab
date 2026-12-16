# G.16 有限长任务：真实进程交接

Python3.9+标准库；工作器是确定性规则，不是LLM。只在初始化器新建的合成目录里生成三份JSON工件和独立SQLite工件账本。不调用Git、模型、网络或外部消息，不读取真实资料或凭据。

```sh
python3 labs/long_running_agents/demo.py --output /tmp/long-work-evidence
python3 -m unittest discover -s labs/long_running_agents -p 'test_*.py' -v
node --test tests/long-running-agents.test.cjs
```

demo输出紧凑报告和两份最终handoff；完整工件工作目录是脚本自建临时目录，运行结束清理。要保留完整SQLite与文件：

```sh
python3 labs/long_running_agents/worker.py init --root /tmp/long-work-manual
python3 labs/long_running_agents/worker.py run --root /tmp/long-work-manual --limit 1 --crash after-ledger
python3 labs/long_running_agents/worker.py run --root /tmp/long-work-manual
python3 labs/long_running_agents/oracle.py --root /tmp/long-work-manual
```

第二条故意退出75，下一条启动全新进程；也可用`--crash after-handoff`得到退出76。`init`拒绝覆盖已有目录；每个实验使用新目录。

## 合同与文件

任务`long-demo-001`、schema`long-work-v1`、来源`reports-v1`。source.json含A12/B18/C20（include=true）与D30（false）。依次生成extract.json、summary.json（count3、total50）和delivery.json（前两份hash、ready_for_review）。

- baseline.json：固定任务、输入SHA-256、worker代码SHA-256、里程碑与约束。
- artifacts.sqlite：`artifacts(name PRIMARY KEY, sha256, body)`；工件字节与唯一发布身份同一事务提交，synchronous=FULL。
- 工件文件：账本内容的投影；临时文件写入/fsync后原子替换。重启时缺失文件可由已存字节重建，不新增发布记录；已有文件hash不符则停止。
- handoff.json：task/baseline身份、completed工件与hash、pending、unresolved、next_action。它是摘要，不是正确性证明。
- oracle.py：独立固定来源与目标内容，读取实际工件和只读SQLite；不导入worker、不相信完成清单或worker状态。

输入、工作器版本、交接身份、已有工件发生漂移时，运行器停止新增步骤。交接包落后于已提交账本可以重建；声称账本没有的工件已完成则拒绝。完整后再运行新增发布0，最终发布总数3。这里的发布仅指本地合成工件登记，不是外部业务幂等证明。

## 运行证据与限制

`evidence/report.json`保存一次实际本地子进程试验：两个中断点恢复、来源漂移停止、假完成清单拒绝；无本机绝对路径依赖。代码hash随报告保存，代码变更后需要重验。7项Python测试还覆盖工件篡改、独立oracle与符号链接范围；3项Node测试只验证网页内存机制。

工作目录必须由可信宿主独占：只检查固定单层文件名、普通文件与符号链接，未验证并发恶意替换、硬链接、任意代码沙箱。SQLite原子性依赖本机文件系统与硬件假设；未验收断电、目录fsync耐久性、磁盘损坏或备份回滚。hash是身份检查，不是认证签名。

没有真实LLM上下文理解、自动任务规划或外部副作用。新进程证明磁盘交接可继续，不证明新模型会正确理解任何交接材料。若任务/来源/代码要改变，应建立新基线、重新冻结验收与回归范围，不隐式更新旧实验。
