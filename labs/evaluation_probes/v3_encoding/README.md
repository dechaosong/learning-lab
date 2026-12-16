# H.05–H.07 v3：基线与答案编码对照

这是独立新协议；v1/v2 的源码、输入、严格失败和全部记录保持原样。新旧任务、提示和评分不同，不能把各版分数串成性能提升曲线。

## 先冻结，再运行

全新 validation/test 各 12 题、16 个所需字段，共 24 题、32 字段。使用不含 split 名的 cargo ID 与新的 receipt 记录，长度为 10/18 行，覆盖直接事实、修订、否定、缺失、双对象、双对象缺失。按最高 receipt 编号选择事实，不能用最后一行代替最新版本。对象名跨划分隔离；模板和语法共享，因素没有完全交叉，不是总体随机样本或预训练去污染证明。

两项基线都只接收 `records` 与 `requested_keys`，不能读取参考答案：

- `constant_unknown`：每个字段始终回答 UNKNOWN；这是任务答案，不是拒答。
- `record_rule`：精确匹配公开记录语法和完整对象名，取最大 receipt 编号的 verified color，没有正记录则 UNKNOWN。它是本语法的特定规则，不代表开放语言理解或通用抽取。

三方案固定为本轮原始字母编码、预定置换、直接颜色文本。“本轮原始”只是 v3 的对照起点，**不是 v2 复现**：数据、提示和含 EOS 的序列评分均已改变。映射始终按 RED、BLUE、GREEN、YELLOW、UNKNOWN 的语义顺序呈现，输入记录与问题相同，无示例、无 pilot 搜索：

| 语义值 | original | permuted | direct |
|---|---|---|---|
| RED | A | C | RED |
| BLUE | B | D | BLUE |
| GREEN | C | A | GREEN |
| YELLOW | D | E | YELLOW |
| UNKNOWN | E | B | UNKNOWN |

每个方案都完整作答，不选阈值、不选赢家。先完成全部 validation，写入“全部方案原样保留”的决定，然后每方案的 test 仅执行一次。validation 在本版用于展示诊断，不用于调整提示、映射或评分。看过公开 test 后开发新方案需要新协议和新留出。

## 同一个完整序列评分合同

先用模型自身 chat template 加 generation prompt。每个候选使用 `tokenizer.encode(output, add_special_tokens=False)` 的完整独立字符串 token IDs，追加**恰好一个** `tokenizer.eos_token_id`；将这些 IDs 接到 prompt IDs 后，不重新分词整段字符串。实际 tokenization 与模板单独保存。

对于长度为 P 的 prompt、含 EOS 的候选 token 序列 c₀…cₘ，评分为：

`S(c) = Σᵢ log p(cᵢ | prompt, c₀…cᵢ₋₁)`。

首个答案 token 使用第 P−1 个 logit，EOS 也计分；完整 prompt+候选+EOS 不截断、不超过 1024 和模型窗口。三个编码均按**总和**排序，不对直接文本偷偷用长度平均。候选概率同时反映词元长度、措辞与终止偏好，不能将差异全部归因于语义理解。

五候选组成一批，右侧 padding 的 attention mask 为 0；只评分各自实际候选位置，不评分 padding。每个目标 token 保存原始 target logit、全词表 logsumexp、二者之差 logprob、logit/target 位置、token ID/piece 与 EOS 标记。每个字段保存五个序列和总分，分数在候选间做 softmax 仅作为排序量；整题取字段最大值的最小值。**它们未校准，不能跨编码共用阈值声称等可靠。** 本版覆盖固定 100%，只报告事实错误率和预定配对比较。

## 分母、成本与检查

整题正确要求全部所需字段正确；字段正确率为 `correct/requested`，缺失字段计错。另列 emitted precision `correct/emitted`、完整性 `emitted/requested` 与宿主合法格式。空输出的字段正确率是 0，emitted precision 无分母。合法字段和齐全键由宿主保证，不证明自由生成能力。

主实验预定 **96 次批前向 / 480 个候选序列**：2 划分×16 字段×3 编码，每批 5 候选。每个字段的 prompt 长度、重复五次的 prompt 输入量、完整非 padding 输入 token、包含 EOS 的候选 token、padding 槽均单独记录。`prompt_tokens_unique_per_field` 是每个字段/编码计一次，**不是全实验去重**；实际工作量要看五候选重复输入量。额外仅对第一个 validation 字段的 direct 方案做 5 次单候选核验，检查 batch/single 每个 token 的 logprob 绝对误差不超过预定 `1e-3`，额外前向与成本单列。test 不补跑。

计时包含模型调用及目标分数提取，不含加载、分词和写盘；单次测量无独立热身、性能重复或峰值内存测量，不是吞吐基准。模型只使用已有缓存 SmolLM2-135M-Instruct revision `12fd25f77366fa6b3b4b768ec3050bf629380bac`，CPU FP32、2 threads、eval/no-grad、无训练/下载/API。正常完成的设计会保存缓存各文件哈希与前后权重 digest；本次最终元数据汇总失败，digest 未落盘，恢复时观察的缓存身份与缺失值边界见下文。

预运行交叉复核发现并修正了一个实现口径不一致：最初 `field_accuracy` 使用 emitted 分母，协议要求 requested 分母；首次模型前向前已统一，并另设 `emitted_precision`，增加部分缺失/全空输出测试。另将预定的 5 次 batch/single 核验从字母方案改为 direct，以覆盖实际多 Token 和不等长 padding；最初仅准备输入的目录保留，实际执行使用新的冻结目录。这些是源码预审修正，**不是模型失败或已运行成绩**。全部模型运行失败、部分输出和较差结果都保留；不覆盖输出目录，不因结果不好追加方案或挑题。

## 本地复现

```sh
.venv/bin/python -m unittest labs.evaluation_probes.v3_encoding.test_encoding -v
.venv/bin/python -m labs.evaluation_probes.v3_encoding.run --prepare --out lab-runs/my-encoding-v3
# 审阅 locked-input.json；之后源码、协议与数据必须保持一致。
.venv/bin/python -m labs.evaluation_probes.v3_encoding.run --out lab-runs/my-encoding-v3
```

`--prepare` 不加载模型、不前向。真正运行若发现冻结后源文件变化，直接拒绝；重复执行同一目录也拒绝。新实验使用新目录，失败不得重用。完整小规模记录随后保存到本目录独立 `evidence/`，浏览器仅读取存档，不加载模型。标准库/Python 数值测试和 Node 独立复算负责合同验收，不能替代教学结论或泛化评估。

## 本次完整结果

| 方法 | validation 整题 / 字段正确 | test 整题 / 字段正确 |
|---|---|---|
| 恒答 UNKNOWN | 2/12 · 4/16 | 2/12 · 4/16 |
| 固定语法规则 | 12/12 · 16/16 | 12/12 · 16/16 |
| 本轮原始字母编码 | 2/12 · 4/16 | 3/12 · 6/16 |
| 预定置换 | 2/12 · 5/16 | 1/12 · 2/16 |
| 直接颜色文本 | 2/12 · 4/16 | 2/12 · 5/16 |

三模型方案在 test 的**整题事实错误率**分别为 9/12、11/12、10/12，覆盖均 100%。原字母/置换在两划分各 16 个字段的预测全部不同；这是当前预定映射的观察，不隔离所有标签、选项位置和措辞原因。直接文本没有显示必然优势；保留所有方案，不按 test 选赢家。

参考答案并非类别平衡：validation 为 GREEN 2、YELLOW 5、RED 4、BLUE 1、UNKNOWN 4；test 为 YELLOW 2、RED 5、BLUE 4、GREEN 1、UNKNOWN 4。这是预先固定的数据构造，不据此补题或改基线。固定语法规则全对只能说明它覆盖本协议语法。

实际最大 prompt 为 648 token。主实验 96 批 / 480 候选，按字段和编码各计一次的 prompt 合计 49,107 token，重复五候选后的 prompt 为 245,535，再加 1,152 个候选/EOS token，得到 **246,687 个非 padding 输入 token**；总槽 246,815，含 128 个 padding 槽。模型与分数提取合计 69.888 秒。额外 5 次 direct 单候选核验用了 1,996 个输入 token、0.571 秒，五个候选逐 token logprob 最大绝对误差均 0。额外前向不混入主方案分数或成本。字母候选含 EOS 长度均 2，直接文本依次 2/3/3/4/4；原始 ID/piece 与分数均可查。

## 汇总失败与离线恢复

首次真实运行目录是 `lab-runs/evaluation-encoding-v3-20261030-frozen-r2`。全部 96 次主前向及 5 次对齐前向完成、10 个 split/method 文件和 test access 日志落盘后，最终报告构造因误写 `transformers.__version()` 而发生 AttributeError。真实记录不因此丢弃，也没有重新推理。

- `evidence/execution-r2/` 保留 **120 个原始输出文件**，包含部分字段文件、完整方法文件、冻结输入、测试前决定、全部 stdout/stderr 与 `failure.json`。
- `evidence/frozen-sources/` 保存与原 lock 哈希一致的 **6 份实际执行源码**；当前 `run.py` 仅修复版本属性为 `transformers.__version__`。原执行版本不被冒充为当前修复版本。
- `evidence/preflight-initial-lock.json` 保留早期只准备输入、未前向的冻结记录；后来将对齐方案改为 direct 后才使用 r2 真正执行。
- `recover.py` 不导入或调用模型。它核对原始文件哈希、96 个字段、10 个方法、5 个 alignment、token/EOS/shift/序列总和、冻结先后与 validation seal，再从存档重建最终报告和网页 asset。恢复的 stdout/stderr 也保留。

**身份边界：**原 runner 在报告构造前已执行 before/after weight equality guard；堆栈位置支持“经过该检查”的判断，但前后 digest 字符串未成功落盘。因此报告的 `weights_sha256`、`weights_unchanged` 保留 `null`，不补造原始值。运行库版本与缓存文件身份是在恢复时读取/校验，明确标为 post-run recovery observation。模型 ID/revision、原始 tokenization 与执行源码仍由原锁和存档关联。

可在一个新目录重放**无模型**恢复（不覆盖正式证据）：

```sh
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python -m labs.evaluation_probes.v3_encoding.recover \
  --archive labs/evaluation_probes/v3_encoding/evidence/execution-r2 \
  --out lab-runs/my-v3-offline-recovery \
  --asset lab-runs/my-v3-offline-recovery/evidence.js
```

正式 `report.json`、网页 asset 与 `source-sha256.json` 分别对账恢复数据、当前源码和原执行源码。修复不改变协议、数据、分数、预测或任何测试选择。
