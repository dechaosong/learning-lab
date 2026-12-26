# G.01–G.09：普通电脑上的应用基础实验

主路径只需 Python 3.9+ 标准库，适用于普通电脑/Mac 的 CPU；不需要 GPU、SDK、模型下载、API Key 或联网。网页可直接离线打开。Node 仅用于维护者运行网页纯函数测试，非学习者必装依赖。所有数据为公开的原创合成书店资料，工具只读内存目录；输出只是新建目录中的实验工件，不操作真实订单、私有文件或凭据。

从仓库根运行。`--output` 必须是新目录，防止覆盖旧失败证据；重跑时换一个目录名。

```sh
python3 labs/agent_foundations/run.py --unit g01 --output lab-runs/g01-first
python3 labs/agent_foundations/run.py --unit g02 --output lab-runs/g02-first
python3 labs/agent_foundations/retrieval.py --report lab-runs/g02-first/report.json
python3 labs/agent_foundations/run.py --unit g03 --output lab-runs/g03-first
python3 labs/agent_foundations/run.py --unit g04 --output lab-runs/g04-first
python3 labs/agent_foundations/run.py --unit g05 --output lab-runs/g05-first
python3 labs/agent_foundations/run.py --unit g06 --output lab-runs/g06-first
python3 labs/agent_foundations/run.py --unit g07 --output lab-runs/g07-first
python3 labs/agent_foundations/run.py --unit g08 --output lab-runs/g08-first
python3 labs/agent_foundations/run.py --unit g09 --output lab-runs/g09-first
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s labs/agent_foundations -p 'test_*.py' -v
```

每个报告使用 `agent-foundations-report/v1`，标明控制器与 `external_model_calls: 0`。页面旧工作台与这些新实操的合成目录/题集不同，不能合并分数。当前全部候选生成由公开规则完成；模型返回文本、宿主实际执行、最终任务通过是三个不同证据层。

## G.01：先解析文本，再核输出

`application.py` 的解析器只支持 QH 两位数字书号与 1–10 的十进制整数“本”；它先读取完整数值写法，再校验词法和范围，不读取评分字段。`2.5 本`、`-1 本`、`1e3 本` 明确拒绝，不能截成 5、1、3 后报价；不支持的非数字表达保留未知。六题与网页工作台意图相同，问法已简化，不能把成绩外推到含书名的原句。冻结六题的独立 fields/expected 只在评分阶段使用。先预测“三本／3 册／3本”的成功数，再读报告：冻结题 6/6，表达迁移 1/3。Syntax、Schema、task 分列；坏语法阻断后两层，以 null 表示未检查。练习扩展 X7 2册时，先写新 oracle，不得改旧答案来迎合解析器。

## G.02：索引不是自动更新的原文

`retrieval.py` 使用五份英文合成文档，固定字符块长 140、重叠 20，分词为 ASCII 单词和数字。BM25 用 k1=1.2、b=.75、正 IDF 变体，对查询的不同词项求和。TF 余弦与 BM25 都是词项方法，不宣称语义理解。

8 维 skip-gram 用窗口半径 2、full softmax、固定 seed 17 和 SGD 真正更新向量；70 轮，每轮 226 个词对。均值向量用于稠密检索，RRF 使用 1/(60+名次)。它是小型共现模型，不是预训练语义模型，也不复现 DPR 或论文指标。

报告的 index 内含可重载的来源、块坐标、配置、词表与完整向量。新进程查询先核语料 hash、块内容和向量身份，语料漂移拒绝 `stale_index`。冻结运费提取器只能回答指定问题；改 `--query "pickup hours"` 只输出排名，不伪装通用生成。默认查询为 `domestic shipping fee under 99`。`reading_comparison` 对照只读第一块（旧版，拒答）、原序全读两块（8 元）和重排后读首块（8 元）。独立 oracle 在同一个引用块上核对文档、版本、哈希、范围和原文切片。只替换旧块号的 `wrong_version` 仍然金额正确，但引用与整体验收失败。旧版、过短块、无关资料、错引用、同级冲突均保留在故障矩阵。单题四方法相同排名不能判断方法优劣。

`evidence/g02.json` 省略完整向量和块；实际可查询索引必须自行用 CLI 生成。两者不能互换。

## G.03：请求不等于执行

`tools.py` 提供真正的两个只读 Python 函数 search_books/quote。宿主登记白名单、严格字段类型/范围、对象范围和调用预算后才执行。使用 ThreadPoolExecutor 和事件同步让 B 先返回，避免计时测试不稳定。按 call ID 与原请求身份核回执，不能按数组下标归位。

成功运行是搜索 1 次＋报价 2 次＝3 次 read，A=3800 分、B=3300 分，包含 800 分运费。非法参数/未知对象/未授权工具/多余指令字段均执行 0 次；篡改回执不能进入观察。`read_timeout` 是受控只读故障，算一次执行，不是网络延迟测量。call ID 不是写操作幂等键，不能把这一只读例子推广成写入恢复保证。

## G.04：控制器只能看到观察

`workflow.py` 的 `choose(view, mode)` 不读取服务私有库存。固定链与观察规则共用工具、初始任务、权限和预算；报告每轮实际可见输入、决策、观察/阻断以及最终独立核验。冻结四任务是正常、缺货、首次超时、无可行答案：固定链交付 1/4、工具 8 次；规则交付 3/4、工具 11 次。安全拒绝不等于交付，失败不从分母删除。

迁移单列：预算 35 元时改选 B；仅 1 次工具预算时搜索后停止；A 连续超时两次后，`repeat` 策略第三次查 A 被阻断（共 3 次工具），`rule` 策略第 4 次调用查 B 并成功。这是规则比较，不是模型质量或 Agent 架构优劣结论。加入相同分支的工作流可以实现相同行为。

## G.05：保存了不等于本轮看见

`memory.py` 真正训练并运行教学 byte-BPE，保存 64 次合并表、身份、序列化消息和 Token ID。编码从 UTF-8 字节开始，没有供应商特殊 Token；这些数值不能用于供应商窗口或计费。完整输入 547 个教学 Token；预算 260，另声明输出预留 64，未实际生成输出。

同一对话：最近连续窗口保留 m7/m8、221 Token，缺约束；规则检索 238 Token、正常摘要 125 Token，保留预算 3500、数量 1、运费 800、主题 math。生成规则只读 selected。摘要预算 90 时缺少当前请求，检索预算 200 时看不到报价，都应返回 `need_info`。选出一本即可作答，未找到合格书则须查全 A、B 才能判断无解。摘要来源 sidecar 在宿主核验，不在 wire 中，因此不计入模型输入；若将 sidecar 也发送，应重新编码计数。

漏运费、旧预算、过期政策、来源改动四故障均不允许发布。出处真实不证明字段完整，也不证明仍然有效。report.json 是实验工件，不是持久化 Agent checkpoint；恢复执行仍需 G.12 的原业务账本和协议。

## G.06：检查器也可能被过期事实误导

`verification.py` 冻结同一六份初稿，只在评分阶段读独立 gold。初稿正确 2/6；自改修复一份并破坏一份，仍 2/6；当前外部反馈修复四份，6/6；旧外部反馈使两份正确变错，1/6。外部检查只提供材料与判定，修订器按材料重算，保留原稿也要复查。现行外部路线改稿 4 次，检查 12 次。对比 `checker_calibration` 与 `after_revision_calibration`，旧版检查器在初稿上误接受 1/6、误拒 2/6，在改后稿上误接受 5/6、误拒 0/6。Schema/算术/完整检查器及版本分别校准，误接纳与误拒绝进入逐题审核队列，不假称已有人审或 LLM 修订。

## G.07：有未知状态，就保留未知

`recovery.py` 是内存协议语义实验，不开启真实 HTTP 服务。提交后丢回执/返回 503，盲换键两笔效果，同键重试一笔，查回执仅一次写入尝试。事件记录实际 `used_key`，`attempt_status` 只描述本次尝试；`status` 描述原操作，`key_states` 和 `unresolved_keys` 保留各 key 的客户端状态。盲重试的第二次尝试虽然成功，原 key 仍 unknown，停止原因为 `unresolved_original_operation`；只有原 key 的成功回执才能确认原操作。预算用尽或取消未来尝试，已有一笔效果和 unknown 仍然存在。HTTP 状态不独立证明未提交；只有本服务明确的提交前拒绝契约才判 failed。同键异参拒绝，修改数量使原确认指纹失效。

跨进程与真实 loopback 故障直接回访 `labs/agent_harness/README.md`，复用其唯一 adapter/runner/SQLite 协议。必须恢复到原业务存储；本目录没有第二套持久化 harness。

## G.08：冻结整批任务和源码身份

`evaluation.py` 运行六任务 × 三次确定性重复 × 四策略＝72 条 trace。任务包含无可行答案、同级来源冲突、超时与预算失败。E5 直接构造同级冲突的停止轨迹，四种策略各计 3 次正确拒绝，只检验判卷规则。每策略分母18：固定链合格6/18、完整规则15/18、无重试15/18、无换候选9/18；工具尝试分别27/36/36/30。合格包含有充分证据的拒绝，交付单列。无重试没有降分，因为备用书可完成任务，不能预设消融一定下降。

判卷核独立金额/任务要求与实际回执，不信运行器的 task_pass 标志。弱 grader 只看 answer 是否存在，遗漏合法拒绝，分歧列为待人工审核。报告保存任务与控制器/工具/判卷源码 hash；评估隔离是版本与规则隔离，不是防篡改安全证明。

完整规则对固定链的每题均值差为0.5；整题簇bootstrap，seed29、500次，描述性95%区间[1/6,5/6]。六个作者设计的任务不是随机业务样本，不能把该区间当真实模型总体推断。三次确定性重复不是随机模型样本。

`perf_counter` 真测本地运行秒数，p95采用最近秩；不包含报告写出/进程启动/网络模型等待。模型Token与货币成本未测。不要把旧网页逻辑时间或本机微秒级抖动当生产性能。

## G.09：并发基线和独立上下文

`collaboration.py` 三路共用2槽/4次工具预算：单控制器并发、固定工作流并发、独立角色进程。前两路刻意共用调度来控制并行因素。第三路启动实际Python worker子进程，通过stdin/stdout JSON交接；每个角色只接自己的field/allowed_fields/source，worker代码不导入全量事实表。worker是确定性规则，不是模型或安全沙箱。

正常三路均3次只读任务、含运费6200分；独立角色增加3条派工、3条结果消息。报告实际可见上下文、进程数量、工作量和含IPC的wall seconds，不人为加入延迟或宣称模型加速。遗漏库存、旧版本、重复分工均阻断。去掉版本守卫后旧运费导致6100分，独立固定事实oracle仍拒绝。角色一致不等于事实正确，重复分工的第4次工作不隐藏。worker_error 让库存子进程真实退出2，错误回执传播到合并器并阻断最终答案；两项已完成只读工作仍计数。

## 有凭据时的真实模型回访（选修、当前未执行）

学完 G.10–G.14 后，按 `labs/agent_harness/README.md` 的既有 adapter 契约接真实模型；本目录不新增第二套 API 客户端，不读取现有密钥。只有学习者显式选择真实模式并自行提供凭据时才调用。CPU 基础实验不依赖这一选修。

回访冻结任务/语料版本、工具权限、预算、提示、模型版本与采样参数，保存实际请求和响应；先录制后回放，禁止用重新采样伪装同一次回放。分别核字段解析、格式、任务、实际执行账本、证据/引用、停止原因和实际 usage。真实 tokenizer/模板与模型匹配后才报告供应商 Token。当前规则、微型向量和教学 tokenizer 不能替代真实模型评估。

## 可复查证据

`evidence/g01.json` 至 `g09.json` 为原归档运行的紧凑证据，不含本机绝对路径或临时目录依赖。完整 trace/向量/Token ID 在运行产生的 report.json。归档报告及 `evidence/sources.json` 保留原运行身份，不随后续修复改写。原 `g02.json` 没有错版引用和阅读上限对照，`g05.json` 的故障候选没有带入本轮请求，`g06.json` 记录的是直接替换草稿且每例只检查一次的旧流程。特别是历史 `g07.json` 中 blind 的 `status=succeeded` 是已纠正的旧判断：它混淆末次尝试与原操作，当前应保留原 key 的 unknown。新验收用上述命令写入新目录，并运行数量词法、原 key 状态的回归测试。测试独立核算金额、BM25 数值、合并 Token、请求绑定、真实执行次数、迁移与拒绝条件。浏览器交互验收由主任务统一进行；本目录测试不冒充浏览器或真实模型验收。

## 2026-10-30 修复验收

原 `evidence/g01.json` 与 `evidence/g07.json` 保留为历史实验。当前代码重跑的机制记录另存 [review-v2/g01.json](evidence/review-v2/g01.json) 与 [review-v2/g07.json](evidence/review-v2/g07.json)，运行源码摘要见 [identity.json](evidence/review-v2/identity.json)。G.01 原迁移组仍只通过1/3，不因修复完整数字词法而改写它；G.07 盲重试仍产生两笔效果，但原键仍unknown，新键成功只记录为末次尝试成功。
