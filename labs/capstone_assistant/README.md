# P.03：真实小模型控制器与持久只读工具

保留原网页12题规则项目，不改旧core。新增实验实际加载固定SmolLM2-135M-Instruct，用受约束生成选择目标档案和工具；严格合法性及独立业务结果检查另写，没有调用旧`propose`、`validateAction`、`executionMatches`或旧轨迹重放作为模型正确条件。

## 能力边界先说明

模型不是自由规划万能助手。自然语言输入为固定英文请求，模型在公开的4种完整目标档案中分类；工具阶段只在当前合法且未完成的动作菜单里选择。前缀约束保证输出属于有限JSON语言，工具参数由host按冻结目标和已验证观察填入。依赖、重试、预算、排名及带字段引用的理由都由host完成。

每次记录`menu_size`、`branching_token_positions`和`forced_token_positions`。Q1意图阶段4选1、第一工具2选1，后续单选步骤全部Token由语法约束强制；不能把这些步骤算成模型独立规划能力，更不能据此声称自由JSON遵循率100%。未评估隐藏思维链或自由文案质量。

## CPU入口

普通电脑 / Mac；Python3.12、torch2.9.1、transformers4.57.1，复用E.16缓存与只读`labs/rlvr/model.py`加载器。固定公开revision `12fd25f77366fa6b3b4b768ec3050bf629380bac`，CPU FP32/2线程；无外部API、网络服务、共享安装或GPU。

```sh
# 真模型：两轮分别重新前向生成，不是复制首轮记录；每轮12题
.venv/bin/python labs/capstone_assistant/bounded.py --output lab-runs/my-p03-model
# 录制回放：stdlib，完全不加载模型，不重新采样
python3 labs/capstone_assistant/runner.py --task Q01 --recording labs/capstone_assistant/evidence/q01-recording.json --output lab-runs/my-p03-replay
# 真实客户端崩溃/服务提交后丢回执/账本丢失检查，使用录制决策
python3 labs/capstone_assistant/recovery.py --recording labs/capstone_assistant/evidence/q01-recording.json --output lab-runs/my-p03-recovery
# 明确的规则fixture隔离host故障，不能计入模型成绩
python3 labs/capstone_assistant/mechanism_checks.py --output lab-runs/my-p03-host-probes
```

目录必须新建。`bounded.py`给模型suite240秒上限；每题最多7次模型调用、每次48新Token/700输入Token；工具预算沿用该题原有maxCalls/maxPoints，单工具最多2次尝试。每次本地工具子进程最多10秒。强制Token也计入实际生成与调用成本。

## 固定任务与新合法性边界

`source-data.json`只复制旧项目原创合成目录、12题目标/故障和规则基线摘要。字段、时点40、来源版本和公开推荐分数与原项目一致；不是P.01训练模型，也不是线上目录。无原始人口数据或真实用户资料。

新合同接受合法的不同工具顺序：policy或catalog均可先；details必须已有非空catalog，只能读本任务主题下的已知ID；finish要求足够观察或已证实冲突。独立测试实际执行catalog→details→policy→finish，仍通过结果判卷，证明没有把“与旧规则走同一条路”当成功条件。

动作只允许policy/catalog/details，字段精确、at必须整数40、主题/对象范围固定。空目录不调用空details。模型不能通过输出参数获得文件访问、代码执行或外部消息权限。故障包括首次超时、持续超时、旧政策、错请求回执、伪造字段、冲突政策、缺失时长、未来候选与预算耗尽。

SQLite服务只查询合成数据并保存执行回执，没有下单、预约或库存业务写入。客户端第一次执行前保存稳定`Qxx:call-N`和规范action；服务以同一事务保存key、参数身份和实际结果。重复同key同参返回原回执，不新增账本行；同key异参拒绝。超时失败回执也保留，再试使用新操作key。

服务每个命令都在新的stdlib子进程运行，原SQLite文件继续使用。客户端观察与服务真实回执核对，再检查来源/版本/时点。传输副本污染可从同一已落盘回执恢复，不重复执行工具。此设计验证本地受信任合成服务，不是远端认证系统。

## 真实模型结果与失败分母

两轮各12题，分别真实重新生成。每轮意图匹配8/12；6交付、1合理冲突拒绝、5失败，均不删分母。45次模型调用、25次工具执行，平均逻辑点数5.5（包含失败）；它不是API价格或墙钟时延。

模型把冷启动Q02/Q10、自然Q08、音乐Q11都误判成personalized，因此四题在进入工具前就失败。这里是有公开gold结构化目标的评测，按gold停止错误解析；没有gold的真实产品需要确认约束，不能假装自动知道正确意图。Q12意图正确但持续超时，尝试耗尽；Q07证实政策冲突后合理拒绝。两轮greedy结果相同只描述当前固定版本，不证明对改写、采样或新任务稳健。

原规则full基线8交付/2拒绝/2失败，只作为旧结构化输入基线保留。新实验新增自然语言有限档案分类、模型推理及不同host边界，不能把二者计数差解释成严格等预算模型优劣消融。另有非模型fixture保证正确意图并变更工具顺序，单独覆盖自然缺资料、空目录、冷启动预算等被模型意图失败挡住的host分支；fixture结果绝不混入模型分母。

业务oracle用独立冻结目标列表和原始字段复算分数/限制，逐字段核对5条解释引用与真实服务ledger。它不调用控制器或排序器，不信模型自报成功。含未来项、错引用、伪造回执都不能通过。新排序器只读取已接纳观察，oracle才读取完整冻结源。

## 录制、重放与恢复证据

每次模型生成记录输入/输出Token IDs、原始JSON、上下文和菜单hash、强制/分支Token数；每题报告含全部观察、错误、预算、服务账本和业务判卷。回放要求上下文与菜单身份一致，逐字使用原响应；它验证执行重现，不是再次测试模型。

在真实Q1录制决策上分别运行：

- 客户端收到首回执但未更新checkpoint时退出75；新进程先完成pending操作，再取下一条录制响应。
- 服务事务提交后退出76而不返回回执；客户端保留pending与unknown=true。恢复沿用同key取回结果，最终仍只有3条服务执行账本。
- 把原业务回执存储换成空SQLite，storage UUID不同，恢复立即拒绝。客户端checkpoint不能掩盖服务账本丢失。

恢复后结果、判卷、逐字响应、ledger、调用数与点数都与不中断回放相同。此故障验证使用录制控制器，不再采样；未宣称受控崩溃中重新生成决策还能逐字一致，也未验证断电或损坏介质。

## 最小检查、迁移与未测项

```sh
python3 -m unittest discover -s labs/capstone_assistant -p 'test_*.py'
node --test tests/recommender-assistant-project.test.cjs tests/capstone-projects.test.cjs
```

测试覆盖重复JSON字段、错误工具/范围/类型、不同合法顺序、伪回执、未来项、同键冲突、空目录与回放上下文错误。新增自然语言改写时，先冻结独立档案标签；若四档案不足，应显式拒绝或扩展版本，不强行映射为已有用户偏好。真正开放参数生成需要新的schema、范围和业务验收，不可直接取消当前菜单后沿用全部checker。

未测：任意自由文本、中文自然语言解析、自由生成工具参数/推荐理由、在线个性化收益、外部认证、真实业务写入、GPU。完整原始模型记录和失败均在`evidence/`；大checkpoint/SQLite留在`lab-runs`，公开包不含真实凭据。
