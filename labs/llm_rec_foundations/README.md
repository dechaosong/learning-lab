# F.01–F.04：表示、比较协议与重排验收

普通电脑/Mac 的 CPU 主路径，不联网、不调用模型 API、不下载权重。本目录真实运行 NumPy TF-IDF、共现、验证选权重、规则重排与输出审计；**没有运行预训练语言模型，也没有把规则或词袋称为 LLM embedding**。真实冻结文本编码器接 F.09，真实批量重排接 F.10。先完成[环境准备](../../environment-setup.html)。

```sh
.venv/bin/python labs/llm_rec_foundations/run.py --out lab-runs/llm_rec_foundations
.venv/bin/python -m unittest discover -s labs/llm_rec_foundations -p 'test_*.py' -v
```

从仓库根运行；只用已固定的 NumPy 与标准库。核心实验本机约0.061秒（不含解释器/NumPy导入；共享负载可变），完整命令通常秒级；证据约4.5MB，无 GPU 需求。未测峰值RSS，无硬件速度或费用排名。默认契约固定切分/K/失败处理，入口拒绝不支持的改动；`alpha_grid` 可调整，但不得看测试后反复选择。

## 当前实验与旧存档

新版 [报告](evidence-v2/report.json)、[摘要](evidence-v2/summary.json) 与 [720 条冻结输入](evidence-v2/requests.jsonl) 使用 v2 协议。每条输入明确 K、偏好 ID 与字段、类型和可选值。新旧输入哈希不同，不能混用响应。2,160 条规则输出重算后逐条 JSON 内容相同，沿用原 [排列输出](evidence/permutations.jsonl)。[旧报告](evidence/report.json) 的重复 C 故障曾错误计入两个覆盖位置。新版对无效输出保留可查事实，排名计 0，覆盖为 null。

F.02 与 F.03 在原四条测试外增加一条新历史诊断。t5 在 44 时刻输入 B、F，45 时刻标签 D、E 可见。在冻结的 α = 0.5 下前两名为 A、E，Recall@2 为 0.5，NDCG@2 约为 0.386853。该请求只写入 `semantic.novel_history`，不参与选型或原汇总。

## F.01 接口地图

`fixtures.json.routes` 保留原网页七类情境的模型来源、输出、更新对象与边界；包括五条语言能力路线与传统/从零生成等对照。`method-cards.json` 是读取原论文后整理的 TIGER/HSTU/OneRec v1/v2 方法卡。程序将它们和数值报告一并输出，不声称执行这些论文模型。

画数据流时必须分别填写：输入字段/时点、语言组件来源、被训练的参数、输出类型、合法候选空间、验证指标。TIGER 的语义ID构建与推荐生成器是不同组件；HSTU 的序列转导不自动等于自然语言ID解码；OneRec 的架构、MoE或DPO名词也不是语言预训练来源证明。五条路线的更新对象分别为特征缓存、表示及索引、排序输入/提示、对话状态/工具、生成参数及ID映射；查询改变不等于权重更新。

## F.02 固定比较

数据来源是旧 F.03/F.04 公开原创快照的独立 JSON 副本，二者不是同一物品字段版本。F.02/F.03 新增8条固定合成请求：验证t31–34、测试t40–43，各4条。历史和显式请求事先给定；成熟标签视为请求后1时点可见，选择仅使用验证标签，最晚t35可完成选型，早于首个测试请求t40。为了演示可复算，部分验证/测试情境重复，**这是协议教学，不是独立真实用户泛化证据**。

训练统计统一只读 event≤30 且 known≤30。7篇当时可见文本拟合词表/DF/IDF；H于31上架，查询时可以被旧词表编码，但不得反过来重估训练IDF。行为二值矩阵由截止前事件构成，按用户—物品去重；热门为有行为的不同用户数，非曝光CTR。候选是请求时可见目录减去给定历史，同一请求所有合法方法共用候选。K=2、二元增益、完整正例IDCG；零正例查询指标null并保留总分母。验证4条中3条指标有定义，不能写成4个成功。融合alpha候选0/.5/1按验证宏NDCG选，平局选较小alpha，冻结其fit/protocol/validation哈希后才读测试。

报告分别列词面、行为、融合和热门；热启动/冷启动由是否有历史定义，长尾由至少一个目标训练行为用户数≤1定义，长尾与冷启动可重叠，不能将切片人数相加。未来标签泄漏分支在每个测试目标热度加100，单列INVALID，不参与选型；未来文本审计用event38/known55/request40，实际判定拒绝。未使用预训练模型，预训练污染为不适用；F.09/F.10若无法获得模型语料边界须记unknown，不能写clean。

时间以真实本地纳秒计时转为毫秒，离线拟合/编码与每请求打分独立存储，未测价钱/模型token/网络；离线摊销不能加到在线p95。小数组微秒波动不支持成本优劣结论。

## F.03 表示与缺失

`fit_tfidf` 使用空格分词、原始词频、平滑IDF `1+ln((1+n)/(1+df))`；没有语言模型、语义同义词或训练embedding。用户词面向量为历史去重物品向量均值，无历史时使用显式请求。行为表示为item×user二值行向量；用户行为画像平均历史物品的行向量。余弦零范数返回None，合法零相似度保留0。

文本/行为均可用时按alpha混合，缺失分量只对仍有正权重的分量重归一；两路均无正权重时按训练热门回退，排在有定义相似度的物品之后，不能把两种单位混加。alpha=1而文本缺失时，不偷偷启用权重为0的行为分量。报告保留每项原分、缺失、回退与完整顺序。

A/B共享“星空”词，词面相似度1/3，行为相似度0；A/C没有词面重合，但行为相似度约.8165。这个反例揭示词面和偏好关联的区别；不能从词袋推断深层语义能力。旧网页的人工主题表仍标为代理。真实冻结编码器接口需记录 model_id/revision、tokenizer、pooling、归一化、截断长度与文本SHA，换模型后重建索引；本目录仅导出契约，没有偷偷下载模型。

## F.04 全排列与模型响应接口

六候选B/C/D/E/G/H、完整标签C/D、K=2；先冻结字段和来源，再枚举6!=720个排列。每排列运行原字段规则、人工位置项、人工篇幅项：2160条输出全部保存。字段规则按topic/level/minutes评分；位置项每前移一位额外2分，篇幅项把B描述追加45次固定短语。这些偏差是人为注入的，不是模型实测。规则mode、输入排列、描述注入、原始JSON、逐断言核验均记录在 [permutations.jsonl](evidence/permutations.jsonl)。

另存8类故障：语法、schema、池外ID、重复、遗漏、错误字段值、真实但无关引用、空解释。语法/schema/ID错误按预注册策略NDCG=0，并保留全部请求分母；事实错误独立于排名合法性，排名满分也可能解释事实率0。解释为空的事实率null；循环pairwise B>C>D>B真实检测并拒绝声称存在一致全序。若选择确定性回退，需要单列回退率和指标，不能把回退结果当模型原输出。

[requests.jsonl](evidence-v2/requests.jsonl) 是当前 720 条冻结请求，含input_sha和提示/候选/schema。真实运行由F.10在事先声明预算、模型和生成参数后执行；也可事先固定其中一个子集并单独保存请求文件，不能根据响应结果选子集。本目录只提供对已有响应的离线评估：

```sh
.venv/bin/python labs/llm_rec_foundations/evaluate_responses.py \
  --requests lab-runs/your-frozen-requests.jsonl \
  --responses lab-runs/your-model-responses.jsonl \
  --manifest lab-runs/your-model-manifest.json \
  --out lab-runs/your-model-evaluation.json
```

评估器先重算每条冻结请求的 `digest(input)`，与声明的 `input_sha` 不一致时以 `request_input_identity_mismatch` 拒绝整批；不能在输入已漂移时继续产生成绩。请求完整性通过后，响应每行必须有 `request_id,input_sha,raw_output`；manifest必须有 `model_id,revision,tokenizer_revision,prompt_version,dtype,device,generation_config`。缺失响应、重复响应、身份错误均记失败，未知请求ID直接拒绝整批。SHA一致只证明内容一致性，不能证明请求或模型来源真实；提供manifest不等于独立验证模型来源，报告明确标记此边界。评估器只读这些文件并写指定输出，不会启动模型或发网络请求。无真实模型响应时只能标not_run。

[验收记录](VERIFICATION.md) · [新版报告](evidence-v2/report.json) · [新版摘要](evidence-v2/summary.json) · [协议](protocol.json) · [固定数据](fixtures.json)。

原始来源：[TIGER](https://arxiv.org/html/2305.05065v3)、[HSTU](https://arxiv.org/html/2402.17152v3)、[OneRec](https://arxiv.org/abs/2502.18965)、[OneRec-V2](https://arxiv.org/html/2508.20900v4)、[采样评估](https://research.google/pubs/on-sampled-metrics-for-item-recommendation/)、[Sentence-BERT](https://aclanthology.org/D19-1410/)、[Recformer](https://arxiv.org/abs/2305.13731)、[Zero-shot推荐重排](https://arxiv.org/html/2305.08845v2)、[Pairwise Ranking Prompting](https://aclanthology.org/2024.findings-naacl.97/)。只用于概念和接口核对，不迁移论文性能声明。
