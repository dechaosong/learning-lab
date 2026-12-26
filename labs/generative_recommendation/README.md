# F.05–F.08：从序列概率到目录约束

普通电脑/Mac CPU主路径，不调用外部API、不远程训练、不自动下载。网页旧计数/概率表/两参数头交互完整保留；本目录是明确区分的神经接口实验。先完成[环境准备](../../environment-setup.html)。

```sh
# 仅使用E.16已验证的固定缓存；缺缓存直接失败，不联网补齐。
.venv/bin/python labs/generative_recommendation/text_vectors.py
# 小模型训练、RQ、搜索、适配；不再次加载135M模型。
.venv/bin/python labs/generative_recommendation/run.py
.venv/bin/python -m unittest discover -s labs/generative_recommendation -p 'test_*.py' -v
```

从仓库根运行。基础依赖torch2.9.1、numpy2.3.5；冻结前向复用E.16现有transformers4.57.1/PEFT环境，只读其加载/哈希验证函数，无源码改动或新安装。也可让小实验读取已归档向量：

```sh
.venv/bin/python labs/generative_recommendation/run.py \
  --vectors labs/generative_recommendation/evidence/text-vectors.json \
  --out lab-runs/generative_recommendation-from-saved
```

后一方式复用真实前向证据，不能记为本次重新运行大模型。已缓存SmolLM2-135M-Instruct revision `12fd25f77366fa6b3b4b768ec3050bf629380bac`（Apache-2.0），134,515,008参数，FP32权重载荷约538MB。冻结前向只读12段英文描述，每段≤32 token，另4条完整assistant响应评分，每条≤160总token；CPU单线程、无生成、无反传。实测单进程峰值RSS约1.13GB，核心段约0.78秒（含缓存哈希、加载与本次前向，不含模块导入）；共享主机负载可变，需另预留解释器和系统内存，不能作为硬件性能保证。读取模型时官方旧参数`torch_dtype`给出弃用提示，加载与全部前向仍完成；未因此修改共享加载器。

小GRU训练共9次×100更新；适配9次×30更新；核心实验约秒级。无GPU需求；不要把CPU结果外推GPU/MPS性能。完整报告保留全部失败/无效生成与原始向量。

## 时间留出与未见历史

原 h1–h4 虽晚于训练截止，历史与目标配对分别在训练中出现 3、2、6、4 次。F.08 的 p1–p4 同样逐条复用了这些历史和目标。原 [归档](evidence/report.json) 的未见历史组为空，仅能观察重复情境。

当前脚本在原评测之外加入 t = 51–55 的独立合成请求。AB → E 属于已见历史的新配对，BA → A、ED → B、BC → C、CE → D 属于未见历史，所有目标物品均已见过。训练后见 `trials[].history_probes`，适配对照见 `adaptation[].probes_before` 和 `probes_after`。两组分别报告请求、完整顺序、命中数与宏 Recall/NDCG@2，绝不混入原测试、选型或参数更新。网页同题使用全目录计数模型，不能代替 GRU 结果。

## F.05 相同样本，三种编码

`fixtures.json`复制网页公开24条训练转移、4条固定留出、目录A–E；训练time/visible≤40，留出time=50。均为原创合成、历史长度2、相同上下文可有不同结果；不是独立真实用户泛化数据。固定种子11/22/33、SGD lr=.1、100步，无超参选型、无早停；初始/最终留出均作诊断，未用于调整预算。协议中不支持的固定约定会拒绝，更新预算/种子/正学习率实际消费。

计数模型单独以alpha=.5复算，逐路径概率与原JS导出的独立参考核对；不冒充神经网络。神经模型为历史item embedding(5×12)→GRU encoder→以历史隐藏状态初始化的GRU decoder→词表softmax，不是Transformer/SASRec复现。三编码如下：

| 编码 | 每响应目标（含EOS） | 24样本有效token/更新 | 参数量 |
|---|---|---:|---:|
| 原子ID | A/E等一个物品token，再EOS | 48 | 2094 |
| 人工变长 | A=00、B=01、C=10、D=11、E=110，再EOS | 78 | 2019 |
| 文本RQ+后缀 | 两级整数码+s后缀，再EOS | 96 | 2319 |

数据顺序与更新数相同，但有效目标数、词表、参数量、外部表示来源不同；这是监督接口对照，不是同FLOPs公平性能竞赛。历史始终按原子item输入，只有输出编码变化。BOS只作为输入，不在输出类别；PAD target=-100，无效槽不入token平均。Teacher forcing输入是`BOS + gold_response[:-1]`，目标为`gold_response + EOS`；不能把目标同时放到自己的输入位置。

目录内排序用**完整响应log probability之和**，包含EOS，没有长度归一。token均值只是本实验SFT训练归约，不能取代路径概率。完整列举五项打分与无约束生成分别记录；合法率、Recall、NDCG是不同量。原子ID也可能生成多项后才EOS，不能天然假设100%合法。

## F.06 真实文本向量与小RQ

12段[英文原创描述](texts.json)，前8条A–H用于码本拟合，V1/V2留出、N1/N2新物品仅冻结编码。SmolLM2只读取普通文本、不套chat模板、不加special token、不截断；取最后一层decoder hidden对全部有效token做mean pooling，576维，不做L2归一。这是**真实固定权重前向，但不是为句向量相似度训练的Sentence-BERT/句编码器**；decoder的因果上下文、文本长度和表面格式都影响几何，不以距离替代语义或偏好真值。模型权重before/after摘要一致。

对FP32前向结果转成float64，固定两级、每级K=2、最多12轮Lloyd更新；第一级拟合x，第二级只拟合第一级残差。farthest-first确定性初始化；空簇保留中心，不重新抽样。报告每轮训练平方L2均值、非训练四条的误差、每物品误差/角色、各码本计数、利用率与perplexity。另对相同文本做训练期TF-IDF及同预算RQ，不把不同维度/尺度的原始SSE当质量排名。

每级两个码字都被使用，但分配为7/1，perplexity约1.4576；原始二级码仅3种，A–F六项碰撞。两级训练平均平方L2由138.4103降到107.8790，不能推导推荐更好。这个量是每向量坐标平方误差之和再按向量平均，**没有除以576维**。原始码碰撞需稳定后缀；新增相同文本N2与F向量相同也不能共用物品身份。

这里没有可训练的连续encoder/decoder、straight-through、codebook/commitment联合损失，所以不是RQ-VAE。TIGER原文包含Sentence-T5表示及联合RQ-VAE训练；本实验只复算残差最近中心部分。码本、后缀表、模型、存储dtype都占空间，小目录不宣称整体压缩率收益。

## F.07 同模型的两种约束概率

使用F05种子11的同一人工变长神经模型，搜索前固定全部候选与权重：

1. `raw`：trie只过滤不允许的token，保留原log-softmax分数，不重新归一；五个合法叶概率和约.584015，其余为无效EOS与达到长度上限仍未结束的概率。
2. `renormalized`：每步除以当前允许token的概率质量；所有合法叶概率和1。不同前缀归一因子不同，改变了概率模型，排序也可能改变，不只是搜索优化。

报告完整枚举与beam1/2/5、展开边、每层前缀、EOS、未结束状态。统一最大响应4token，无额外length penalty；finished假设继续占beam槽。不能用renormalized的beam结果与raw全目录最优混算搜索损失。独立反例raw A=.36、B=.045，局部重归一后B在前；有明确原始分布，非篡改分数制造“模型提升”。

RQ输出模型另用五层身份：model/vocabulary/codebook/mapping/catalog SHA。交换第一级中心索引使A从`0/0/s0`变`1/0/s0`，旧模型组合拒绝；重建trie不能修复旧模型学到的编码含义。追加N1/N2只使用冻结码本，已有后缀稳定、词表已包含新suffix，先拒绝旧trie，再显式建立匹配的新目录/映射bundle。无新增训练；新ID能获得概率不代表学会偏好。报告所有七项候选及旧/新身份。

## F.08 实际多token SFT/BPR/DPO

在每个已训练人工码GRU的同一参数快照上分别复制policy，冻结同一reference；4个人工指定、截止前已可见的偏好对，全部原始pair保留，非随机未知项伪装成真实负反馈。没有在线负采样，也不调用奖励模型。固定lr=.03、30步、beta=.2、3种子，共9次；预算按pair/示范条数及更新数报告，SFT只读chosen，BPR/DPO还读rejected，所以计算量不相同。

- SFT：chosen的全部有效响应token负logp总和/有效token总数；prompt与padding不监督，长响应贡献更多token。
- BPR式序列评分：把完整序列logp和作为标量score，`softplus(-(logp_chosen-logp_rejected))`，再按pair均值；这是明确的序列评分接口，并非声称原BPR算法要求使用语言概率。
- DPO：`softplus(-beta*((policy_c-policy_r)-(ref_c-ref_r)))`，每项均是完整响应logp和。reference不更新且无梯度；相同初始policy/ref时值log2，梯度通常非零。不能把每响应token均值换进来却仍称相同DPO目标。

保留loss下降而指标不变：seed11的SFT/BPR留出NDCG均停在.657732；seed33的DPO训练loss下降，留出从.657732降至.5。四个留出请求和人工偏好上下文重叠，仅展示目标与指标不等价，不能声称对全新用户有效。完整候选始终五项，最终测试不筛掉失败响应。

另由同一次SmolLM2冻结加载导出[真实底座SFT样本](evidence/real-base-sft.jsonl)与[偏好对](evidence/real-base-preference.jsonl)，按官方chat template验证prefix一致性，再计算assistant全部token logp；包含模板终止符。两个chosen/rejected长度分别5/7和7/5，不能用手写空格分词猜长度。真实底座只打分、0训练更新；不把小GRU更新冒称LLM微调。完整语言模型SFT/LoRA训练沿用E.16，先冻结同任务预算后才能开展。

[验收记录](VERIFICATION.md) · [完整报告](evidence/report.json) · [向量及真实底座前向](evidence/text-vectors.json) · [摘要](evidence/summary.json) · [协议](protocol.json)。

原始来源：[DSI](https://arxiv.org/abs/2202.06991)、[TIGER §3](https://arxiv.org/html/2305.05065v3)、[EnCodec残差量化实现](https://github.com/facebookresearch/encodec/blob/main/encodec/quantization/core_vq.py)、[BPR](https://arxiv.org/abs/1205.2618)、[DPO](https://arxiv.org/abs/2305.18290)、[固定SmolLM2快照](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/tree/12fd25f77366fa6b3b4b768ec3050bf629380bac)。源码及说明为原创教学，不复用论文实验成绩。

### 五条诊断请求的 CPU 复核

使用上方 `--vectors` 命令，复用已有的 12 条文本向量。脚本训练三种编码各三个种子的小型 GRU，再从手工编码快照做三种偏好或监督目标的对照。输出目录中的 `history-probes.json` 只抽取这五条诊断请求的结果、参数摘要、协议及源码版本，见 [单独存档](evidence/history-probes.json)。旧训练结果和文本模型前向记录保持原样。

先查种子 11 的 DPO 对照，找到 `new_history` 里 n5 对应的完整顺序。目标 D 从第 2 名跌出前二，分组命中数由 2 变为 1。另两个种子并未出现同样的命中回退。四条合成新历史只能用于定位行为，不能代表线上人群。
