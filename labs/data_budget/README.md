# 数据、预算与选型：普通电脑 CPU 实操

从仓库根运行，先完成 [0.03 环境](../../environment-setup.html)。依赖主实验锁及可选预训练依赖锁；E01只使用已固定的 tokenizer，E03 只创建随机小 Decoder，E04 使用 E16 已下载的公开 135M 权重。没有 GPU、外部模型 API 或远程训练。缺少 snapshot 时先按 [E16 下载指南](../pretrained_adaptation/README.md)获取并校验，核心网页仍可离线阅读。

```sh
.venv/bin/python -m unittest labs.data_budget.test_data_budget -v
.venv/bin/python -m labs.data_budget.run --out lab-runs/my-data-budget
.venv/bin/python -m labs.data_budget.selection_probe --out lab-runs/my-selection
```

输出目录必须新建。`run.py` 默认 9 次小模型训练，每次80步，共57,600个训练目标读取（9×80×8×10），三处验证不计入训练读取。模型最大36,032参数；E04模型134,515,008参数、CPU FP32、1线程，权重逻辑载荷约538MB，未单独测该命令RSS。两条命令通常数秒至数十秒；这是同一台机器的运行量级，非跨设备性能承诺。

## E01：来源、许可与处理账本

`sources/` 保存 CPython 3.12.0 三份原始RST文档及完整 `LICENSE`，来自不可变commit `0fb18b02c8ad56299d6a2910be0bab8ad601ef24`。原文版权归 Python Software Foundation 及相关贡献者；遵循随附许可证与历史通知。上游来源为 [CPython](https://github.com/python/cpython/tree/0fb18b02c8ad56299d6a2910be0bab8ad601ef24/Doc/tutorial)。`sources/manifest.json` 列每个原文件URL、字节数、SHA和许可。源文件未改动，派生操作包括固定段落抽取、换行/尾空白清洗与明确标记的三个教学故障副本。重新下载可用：

```sh
.venv/bin/python labs/data_budget/fetch_sources.py --out lab-runs/cpython-sources-copy
```

该命令访问4个公开URL；普通训练和检查不联网。主运行逐文件校验固定manifest，tokenizer文件与E16已核验的manifest一致才加载。训练来源 introduction/controlflow，验证来源 datastructures，分别取前12个长度≥120字符的段落。此规则先于模型评价，不是自然分布抽样；RST保留，也没有语言质量/隐私检测。12条验证正文不进入训练池。三个注入副本分别被精确去重、近似去重、来源隔离识别；39条完整 ledger 可追到输入和匹配ID。

正文保留缩进。比较键使用NFKC与空白合并，但不会写回正文。近似比较为词二元组集合Jaccard，阈值.75，输入顺序贪心保留；不宣称可识别所有释义/答案泄漏。已知验证来源优先隔离。此小实验使用全文件来源边界，不构造大规模近似图；原网页的连通分组案例继续保留。

Token混合按512个读取位置、3:1配额严格执行384/128，记录原文ID、Token offset、ID、cycle。3:1文档抽取实际是264/27个Token；两个比例不可替换。没有EOS、packing或监督mask，不能据此声称已训练512个目标。`cleaning_audit` 保留合法缩进代码被错误合并的对照，以及最短200字符过滤的13个候选移除项；这是已读样本的误删审计，不是全网误删率。

## E03：局部学习曲线，不外推规模定律

完整协议和24个模板在 [report.json](evidence/report.json)。只读复用 `labs/transformer/decoder_lab.py`，width16/32/64，1层4头，FFN2×width，其余config写入每次记录。每规模3seed，batch8、80步、AdamW lr=.003、无decay/schedule、clip1；各seed内三个宽度的采样顺序相同。初始化参数布局不同，不能叫相同初始化。每次完整80步更新日志与20/40/80步验证都保留，没有失败删行、超参选择或最终测试。

9个三seed均值用 `ln L=a+b ln N+c ln D` 描述性拟合。N包含所有实际参数，D为重复目标读取；没有不可约损失项、没有扩大独立语料，也没有公平搜索每规模最佳超参。因此不能由本例得到真实compute-optimal allocation。范围N2,864–36,032/D1,600–6,400；最大NLL残差.11999988。width32在80步的1.194404优于width64的1.200921，保留这一反例。`6ND`字段只是指定口径的代理运算预算，非profiler FLOPs。

来源：[Kaplan et al.](https://arxiv.org/abs/2001.08361)、[Chinchilla](https://arxiv.org/abs/2203.15556)。阅读重点是实验范围、优化协议与训练/推理成本目标，而非把经验指数套到所有模型。

## E04：固定真实模型的三条件诊断

[selection-report.json](evidence/selection-report.json) 包含原创5份政策、4问题、当前版本oracle、12条真实响应及Token。SmolLM2固定revision见协议，greedy最多8新Token，无重试/挑答案，权重前后摘要相同。弱检索故意缺日期/别名处理，以词频重叠和输入顺序破并列；不是强RAG基线。人工证据4/4命中、实际检索0/4，三个条件严格答案均0/4，失败与EOS/长度停止保留。

事实答案只认当前版本的整数原文（两边空白可去）；UNKNOWN适当弃答单列；解释/复述不被悄悄清洗成正确整数。**没有同任务SFT/CPT效果比较**。网页提交第四条件的可证伪方案卡；E16的颜色SFT是不同任务，不混入本表。这个结果支持排查该协议下的理解/格式/预算，并不证明CPT必要或RAG无用。

## 验收与证据

6个独立Python检查涵盖配额余数/无效值、缩进与去重键分离、三类注入故障隔离、已知幂函数系数/秩不足、修改训练协议后的实际读取数、检索与oracle不同边界。2个Node检查只负责页面选记录/指标分母，不替代理论验证。

便携报告来自本机实际运行 `lab-runs/data-budget-v2` 和 `lab-runs/method-selection-v1`；它们包含源hash/环境和全部结果。重跑时产生自己的新目录，不覆盖证据。未测试GPU、跨平台逐位一致性、自然互联网语料质量、真实领域问答或广泛模型能力。
