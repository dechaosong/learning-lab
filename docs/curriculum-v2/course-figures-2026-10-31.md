# 逐课程图解补充与复核（2026-10-31）

本轮逐页审阅全部143课的正文、已有图形与相关交互，126课各补一幅原创SVG，17课保留已有充分图解并记录具体理由。课程数保持143，未改变原实验算法、练习或历史实测。

## 补了什么

重点补充原来依赖文字或结果表才能理解的机制：矩阵轴与广播、概率与梯度几何、张量拆拼和残差、参数与缓存归属、量化与分片、反馈和候选集合、调用与状态恢复。图放在对应概念旁，配读图说明、替代文本和大图入口；手机保持可读字号，图内可横向滚动并支持键盘。

| 范围 | 逐课审阅 | 新增图 | 保留现有图解 |
| --- | ---: | ---: | ---: |
| 0 | 3 | 3 | 0 |
| A | 12 | 11 | 1 |
| B | 14 | 13 | 1 |
| C | 11 | 11 | 0 |
| D | 18 | 11 | 7 |
| E | 19 | 17 | 2 |
| H | 8 | 7 | 1 |
| I | 13 | 11 | 2 |
| F | 10 | 10 | 0 |
| G | 18 | 17 | 1 |
| M | 14 | 13 | 1 |
| P | 3 | 2 | 1 |

例如：B.03直接画出错误广播造成的九个配对；D.09追踪Pre-Norm残差主路；E.06区分监督位置与梯度路径；I.05画出实际裁剪区域；C.11区分可观察曝光反馈与未观察结果；G.12把客户端unknown与服务端已提交放在同一张图。

## 怎么验收

- Node全套493/493通过；143课共1716个布局状态、1010道标准练习及88课的定向控件检查通过，143课本地文件导航通过。
- 126幅图逐图查看浏览器截图，并核对公式、形状、连线与图注；图片加载、文字viewBox边界、390/1280两档布局、键盘横滚和本地文件打开均通过。改过的图重新截图复核，最终报告绑定当前文件。
- 视觉复核修正了残差断口、CPT线穿过SFT导致的依赖误读、不可观察反馈误入更新、响应方向、连线压字及轴标题拥挤。机器检查通过不意味着图的教学语义已经正确，因此两类检查分别记录。
- 638份实操文件、197份此前证据、158份原测试、381份原assets均与本轮输入一致；没有重跑模型或生成新的训练成绩。145个HTML、3338个本地引用和385个锚点检查通过，目录重生成保持原版本。
- 首轮图片检查脚本对屏外懒加载图片等待未结束；改为滚动到图再等待decode，后续通过。此项是检查器修正，未改变课程运算逻辑。

[验证汇总](evidence/course-figures-2026-10-31/validation.json) · [逐课完整审阅记录](evidence/course-figures-2026-10-31/course-review.json) · [逐图浏览器报告](evidence/course-figures-2026-10-31/figures-browser.json) · [视觉复核记录](evidence/course-figures-2026-10-31/visual-review.json)

本轮为本地实现与技术/视觉复核；真实读者试学和理解迁移效果未验证。没有提交、推送或部署。

## 逐课结论

完整记录另外保存已有图、具体缺口和保留依据。下表链接当前课程与新增原图；保留项不以图片数量单独判断。

### 0 篇

| 课程 | 本轮处理与教学用途 |
| --- | --- |
| [0.01 AI、模型与学习任务地图](../../ai-task-map.html) | [新增图](../../assets/course-figures/cf-001-training-loop.svg)：将训练和推理区别落实到一条具体反馈边。 |
| [0.02 如何学习与先修自测](../../learning-guide.html) | [新增图](../../assets/course-figures/cf-002-shared-reference.svg)：帮助代码自测从文字规则转成可追踪的对象关系。 |
| [0.03 实验环境与 Python / PyTorch 代码桥接](../../environment-setup.html) | [新增图](../../assets/course-figures/cf-003-reduction-axes.svg)：把形状与轴的语义转换为几何汇合。 |

### A 篇

| 课程 | 本轮处理与教学用途 |
| --- | --- |
| [A.01 线性回归与梯度下降](../../linear-regression.html) | 保留：现有连续图解已覆盖模型参数、残差、局部导数和有限步长效果，能在数据空间与参数空间来回对应；本轮不再重复相同曲线。 |
| [A.02 数据集、基线与有效实验](../../data-experiments.html) | [新增图](../../assets/course-figures/cf-a02-split.svg)：逐行看清谁可以参与拟合，谁只能参与选择或最后评估。 |
| [A.03 多变量回归与特征缩放](../../multivariable-regression.html) | [新增图](../../assets/course-figures/cf-a03-units.svg)：先固定函数，再比较优化；不要让初始模型随单位一起改变。 |
| [A.04 逻辑回归与二分类](../../logistic-regression.html) | [新增图](../../assets/course-figures/cf-a04-bce.svg)：把 y=1 和 y=0 的损失曲线放在同一坐标中。 |
| [A.05 多分类、Softmax 与交叉熵](../../softmax-classification.html) | [新增图](../../assets/course-figures/cf-a05-softmax.svg)：同一批候选共同竞争分母；原始分数和概率不是同一种量。 |
| [A.06 指标、阈值与概率可靠性](../../classification-metrics.html) | [新增图](../../assets/course-figures/cf-a06-confusion.svg)：先圈出预测正的一行，再圈出真实正的一列。 |
| [A.07 泛化、偏差方差与正则化](../../generalization-regularization.html) | [新增图](../../assets/course-figures/cf-a07-penalty.svg)：同样画二维参数空间，观察尖角与平滑边界。 |
| [A.08 错误分析与模型改进](../../error-analysis.html) | [新增图](../../assets/course-figures/cf-a08-slices.svg)：把 8 条记录摆出来，看到样本数怎样决定总体权重。 |
| [A.09 决策树](../../decision-trees.html) | [新增图](../../assets/course-figures/cf-a09-pruning.svg)：训练不纯度是截距，叶子数是代价线的斜率。 |
| [A.10 集成学习](../../ensemble-learning.html) | [新增图](../../assets/course-figures/cf-a10-aggregate.svg)：两种集成都有多棵树，但新树的训练目标和最终组合方式不同。 |
| [A.11 聚类与无标签结构](../../clustering.html) | [新增图](../../assets/course-figures/cf-a11-local-minima.svg)：把中心与每点的误差连起来，直接比较 SSE=36 与 SSE=4。 |
| [A.12 降维与 PCA](../../pca.html) | [新增图](../../assets/course-figures/cf-a12-variance-label.svg)：区分无监督重构目标和下游分类需要的信息。 |

### B 篇

| 课程 | 本轮处理与教学用途 |
| --- | --- |
| [B.01 神经元、MLP 与激活函数](../../neural-networks.html) | [新增图](../../assets/course-figures/cf-b01-xor.svg)：左边看输入区域，右边看中间变量 s 怎样被 ReLU 重新组合。 |
| [B.02 计算图与反向传播](../../backpropagation.html) | 保留：现有可操作计算图、双分支图和共享参数图已覆盖链式乘法、分支累加及求导/更新的区别，并有独立差分检查；新增同构方框不会补机制缺口。 |
| [B.03 向量化、张量与批量](../../batch-tensors.html) | [新增图](../../assets/course-figures/cf-b03-broadcast.svg)：默认三样本的预测与标签，直接画出广播后的全部残差。 |
| [B.04 完整训练循环与自动微分](../../training-loop.html) | [新增图](../../assets/course-figures/cf-b04-states.svg)：把正文七参数锚点沿同一列逐项对齐。 |
| [B.05 优化器与学习率](../../optimizers-learning-rate.html) | [新增图](../../assets/course-figures/cf-b05-batch-vector.svg)：两条样本梯度的向量平均，与先走一步再重算梯度不同。 |
| [B.06 初始化与梯度稳定性](../../initialization-gradients.html) | [新增图](../../assets/course-figures/cf-b06-clipping.svg)：把原始梯度与同方向缩放后的更新梯度画在同一坐标中。 |
| [B.07 归一化与残差](../../normalization-residuals.html) | [新增图](../../assets/course-figures/cf-b07-groups.svg)：用轮廓圈出本页 B×2 矩阵的 BN 列组与 LN 行组。 |
| [B.08 深度网络的泛化](../../deep-generalization.html) | [新增图](../../assets/course-figures/cf-b08-dropout-paths.svg)：把四个激活和这一次抽到的掩码逐项连起来。 |
| [B.09 Embedding 与表示学习](../../embeddings-representation.html) | [新增图](../../assets/course-figures/cf-b09-shared-row.svg)：读取次数可以增加，参数行数不会因此增加。 |
| [B.10 SGD、Momentum 与 Nesterov 动量](../../momentum-nesterov.html) | [新增图](../../assets/course-figures/cf-b10-momentum-buffer.svg)：把外部给定梯度的缓冲递推画在二维状态空间。 |
| [B.11 自适应优化：AdaGrad、RMSProp 与 Adam](../../adaptive-optimizers.html) | [新增图](../../assets/course-figures/cf-b11-squared-history.svg)：共用纵轴刻度，比较两种算法真正保存的二阶状态。 |
| [B.12 CNN、局部连接与视觉归纳偏置](../../convolutional-networks.html) | [新增图](../../assets/course-figures/cf-b12-window.svg)：从输入的绿色 3×3 窗口，经固定核得到输出左上角。 |
| [B.13 RNN、LSTM 与序列建模基础](../../recurrent-networks.html) | [新增图](../../assets/course-figures/cf-b13-gradient-product.svg)：只改变历史系数，观察跨时间的导数连乘。 |
| [B.14 训练诊断、实验复现与完整恢复](../../training-diagnostics.html) | [新增图](../../assets/course-figures/cf-b14-microbatch.svg)：把一条和三条记录画成真实数量，拒绝均值再随意平均。 |

### C 篇

| 课程 | 本轮处理与教学用途 |
| --- | --- |
| [C.01 推荐任务与反馈：先定义一次推荐](../../recommendation-feedback.html) | [新增图](../../assets/course-figures/cf-c01-feedback-maturity.svg)：上方漏斗剔除未曝光候选；下方用 E3 的时间轴区分已观察到正事件与完整窗口成熟。 |
| [C.02 推荐实验协议：切分、候选和完整分母](../../recommendation-evaluation.html) | [新增图](../../assets/course-figures/cf-c02-candidate-denominator.svg)：外层目录包含正例 D 与 E，召回框只包含 E；两个分母分别得到 1/2 与 1/1。 |
| [C.03 非个性化与内容基线：先把简单方法做对](../../recommendation-baselines.html) | [新增图](../../assets/course-figures/cf-c03-two-statistics.svg)：同一个时间可见快照分叉为全体用户频率与当前用户去重历史；A、C 的平均向量为 [1,0.5,0]。 |
| [C.04 邻域协同过滤：从共同交互到推荐证据](../../collaborative-filtering.html) | [新增图](../../assets/course-figures/cf-c04-bipartite-matrix.svg)：左侧五个用户与五件物品的十条边逐一对应右侧矩阵的十个 1；行相似与列相似产生不同邻居。 |
| [C.05 矩阵分解：从点积到真实参数更新](../../matrix-factorization.html) | [新增图](../../assets/course-figures/cf-c05-factor-product-mask.svg)：2×2 用户矩阵乘 2×3 物品转置矩阵得到六个预测分数，绿色三格是训练观测。 |
| [C.06 推荐目标与负采样：采样也定义了任务](../../recommendation-objectives.html) | [新增图](../../assets/course-figures/cf-c06-loss-comparison-units.svg)：三个并列区域显示独立标签、正负对的分数差，以及五项共享的 softmax 分母。 |
| [C.07 双塔召回与索引：模型误差和近似误差](../../two-tower-retrieval.html) | [新增图](../../assets/course-figures/cf-c07-offline-online.svg)：离线物品塔生成并索引物品向量，在线用户塔生成查询，再在同一向量空间检索 Top-K。 |
| [C.08 排序与特征交互：LR、FM及深度扩展](../../ranking-feature-interactions.html) | [新增图](../../assets/course-figures/cf-c08-fm-feature-graph.svg)：四个字段构成六条边；本页隐向量仅使 u–s 与 d–p 两条边非零，再与线性部分相加。 |
| [C.09 兴趣与序列推荐：池化、DIN和SASRec](../../sequence-recommendation.html) | [新增图](../../assets/course-figures/cf-c09-causal-shift.svg)：左侧下三角表示 A、B、C 各位置能读到的历史；右侧目标分别向前错一位成为 B、C、E。 |
| [C.10 多目标与重排：列表价值和硬约束](../../multi-objective-reranking.html) | [新增图](../../assets/course-figures/cf-c10-greedy-prefix.svg)：已选前缀与每个剩余候选共同决定冗余项，过滤硬约束后选最大增量，再更新前缀循环。 |
| [C.11 反馈偏差、探索与线上评估](../../feedback-exploration.html) | [新增图](../../assets/course-figures/cf-c11-exposure-loop.svg)：回路展示策略如何选择曝光并用可见点击更新；未曝光结果留白，位置检查概率解释点击偏差。 |

### D 篇

| 课程 | 本轮处理与教学用途 |
| --- | --- |
| [D.01 从 NLP 到语言模型](../../llm-introduction.html) | [新增图](../../assets/course-figures/cf-d01-information-locations.svg)：左侧参数矩阵和中部上下文进入同一模型计算；右侧外部资料经检索进入上下文，输出为下一Token分布。 |
| [D.02 语言建模、概率与困惑度](../../language-model-probability.html) | [新增图](../../assets/course-figures/cf-d02-probability-path.svg)：三个条件概率依次为二分之一、四分之一和一，联合概率八分之一，平均负对数似然为ln2，困惑度为2。 |
| [D.03 Tokenizer：把文字变成模型的输入](../../tokenizer.html) | [新增图](../../assets/course-figures/cf-d03-bpe-merges.svg)：从9个码点token，经a与b合并得到5项，再合并两个ab得到3项；空格一直保留。 |
| [D.04 从词袋到上下文表示](../../text-representations.html) | 保留：已有神经语言模型固定窗口、ELMo双向状态、Embedding查表及可操作二维向量图，分别覆盖表示学习、上下文化与几何相似度；再补单一查表或箭头图会重复既有解释。 |
| [D.05 一次 Attention 到底算了什么](../../attention.html) | 保留：加性Attention读取路径、当前Query的真实Value加权几何与非方形Q/K/V梯度图已经覆盖来源、匹配、汇总和反向，不缺独立结构关系。 |
| [D.06 多头、自注意力与交叉注意力](../../multi-head-attention.html) | [新增图](../../assets/course-figures/cf-d06-head-concat.svg)：同一输入分成两个QKV投影分支，各自得到三乘三注意力矩阵与三乘二输出，再沿特征轴拼成三乘四。 |
| [D.07 Mask：哪些位置可以看到哪些信息](../../attention-masks.html) | [新增图](../../assets/course-figures/cf-d07-mask-axes.svg)：左侧四乘四因果可见矩阵，右侧四个下一Token目标及其loss mask，提示末位置预测第一个回答目标。 |
| [D.08 模型如何知道顺序：位置编码与 RoPE](../../positional-encoding.html) | 保留：可操作旋转图直接显示Q/K角度、范数和位置差，配合共同平移与缓存位置图覆盖RoPE主机制；静态旋转图不会增加新的解释。 |
| [D.P1 论文插页：Attention Is All You Need](../../transformer-paper.html) | 保留：原结构图明确画了Encoder/Decoder、三类Attention、Post-Norm和残差；另有Mask、点积手算、训练/生成时序，核心独立机制均有对应图。 |
| [D.09 拼起一个教学 Decoder：从 ID 到概率](../../transformer-decoder.html) | [新增图](../../assets/course-figures/cf-d09-prenorm-residual.svg)：两个子层入口先做LayerNorm，Attention和FFN输出分别与主通路相加，最后归一化并投影为六项词表logits。 |
| [D.10 BERT、T5、GPT：三类架构怎样选](../../model-families.html) | 保留：迁移史结构对照与BERT/T5/GPT目标及可见矩阵共同覆盖主干、监督对象、Q/KV来源和冻结范围，现有图已超过只列模型名称的层次。 |
| [D.11 现代 Decoder 的结构细节](../../modern-decoder-details.html) | [新增图](../../assets/course-figures/cf-d11-swiglu-branches.svg)：输入分别经过gate和up投影，gate经过SiLU后与up逐元素相乘，再由down投影回原宽度。 |
| [D.12 语言模型的一次训练](../../language-model-training.html) | [新增图](../../assets/course-figures/cf-d12-head-gradient.svg)：固定底座产生N乘4隐藏表示，4乘6输出头生成logits，交叉熵梯度经H转置回到24参数输出头。 |
| [D.13 模型怎样一句一句生成](../../generation-sampling.html) | [新增图](../../assets/course-figures/cf-d13-sampling-intervals.svg)：六项原始分布的累计区间与top-k等于2后区间并列，同一随机数0.5从狗区间移到猫区间。 |
| [D.14 上下文学习、指令与推理能力](../../context-instructions.html) | 保留：归纳头的两阶段读取与固定预算推理树均可真实改变路径、答案和成本；已有图覆盖本章新增机制且保留失败分支，无需再做同主题静态流程。 |
| [D.15 MHA、MQA 与 GQA](../../grouped-query-attention.html) | [新增图](../../assets/course-figures/cf-d15-q-kv-wiring.svg)：并排画出8对8、8对2连续分组、8对1共享映射，左侧Q保持8个而右侧KV节点减少。 |
| [D.16 MoE：总参数与激活参数](../../moe-routing.html) | [新增图](../../assets/course-figures/cf-d16-dispatch-combine.svg)：一个token由Router选择专家0与2，分别执行FFN，结果按0.7和0.3加权合并，另两位专家不执行。 |
| [D.P2 论文插页：稀疏MoE，从2017门控到现代专家模型](../../moe-paper.html) | 保留：noisy top-k结构图和两套可操作路由图已把门值、梯度、硬负载与软概率直接连接；再加专家框图会复述现有可验证关系。 |

### E 篇

| 课程 | 本轮处理与教学用途 |
| --- | --- |
| [E.01 预训练数据从哪里来，怎样处理](../../training-data.html) | [新增图](../../assets/course-figures/cf-e01-source-splits.svg)：三个相关文档汇为来源家族A进入训练分区，B进入验证，C进入测试；红色虚线表示把A副本泄漏到测试的错误路径。 |
| [E.02 从零训练一个小语言模型](../../pretraining.html) | [新增图](../../assets/course-figures/cf-e02-full-backprop.svg)：四个参数模块的前向路径与反向梯度方向相反，所有模块在本章全参数训练中可更新。 |
| [E.03 Scaling Law 与计算预算](../../scaling-compute-budget.html) | [新增图](../../assets/course-figures/cf-e03-constant-compute.svg)：三个矩形宽表示参数规模N、高表示token读取D，分别为1乘8、2乘4、4乘2，面积都是8。 |
| [E.04 继续预训练、SFT、RAG，什么时候用哪种](../../method-selection.html) | [新增图](../../assets/course-figures/cf-e04-adaptation-destinations.svg)：Prompt与检索结果连入模型输入，CPT和SFT经不同训练目标连入参数更新，再影响模型前向。 |
| [E.05 SFT 的样本、角色与对话模板](../../sft-samples.html) | [新增图](../../assets/course-figures/cf-e05-message-boundaries.svg)：三条消息各自展开为角色、正文与结束标记，红色截断线穿过序列尾部，提示截断可删除完整回答边界。 |
| [E.06 SFT 的监督位置、损失与更新](../../sft-loss.html) | [新增图](../../assets/course-figures/cf-e06-prompt-gradient.svg)：回答交叉熵通过回答隐藏表示和Attention返回prompt embedding，prompt自己的logit到直接损失的边则被关闭。 |
| [E.07 全量微调、冻结与 LoRA](../../lora.html) | [新增图](../../assets/course-figures/cf-e07-rank-bottleneck.svg)：冻结的6乘4底座与可训练2乘4的A、6乘2的B并行，低秩分支经缩放后加回输出。 |
| [E.P1 论文插页：LoRA 与参数高效适配](../../lora-paper.html) | [新增图](../../assets/course-figures/cf-ep1-lora-first-gradient.svg)：固定输入和上游梯度下A非零、B为零，低秩输出为零但B梯度非零，A梯度因乘B而为零。 |
| [E.08 QLoRA：低精度底座上的微调](../../qlora.html) | [新增图](../../assets/course-figures/cf-e08-codes-to-compute.svg)：八个NF4索引按高低半字节打包为四字节，再经码本与scale反量化，底座输出与可训练LoRA支路相加。 |
| [E.09 偏好数据与奖励模型](../../preference-learning.html) | [新增图](../../assets/course-figures/cf-e09-reward-pair.svg)：同prompt的两条候选分别经过同一奖励模型得到2和0.5，差值1.5经过sigmoid形成偏好概率。 |
| [E.10 DPO：直接从偏好更新模型](../../dpo.html) | [新增图](../../assets/course-figures/cf-e10-dpo-four-scores.svg)：chosen与rejected各自比较当前和参考logprob，两次相减后再比较差值，乘beta得到偏好logit。 |
| [E.11 理解 LLM 强化学习所需的基础](../../rl-foundations.html) | [新增图](../../assets/course-figures/cf-e11-policy-environment-tree.svg)：起点随机选择L或R，两个分支再各选两个动作，动作对应环境成功概率四分之一、四分之三、二分之一和一。 |
| [E.12 PPO 与典型 RLHF 流程](../../ppo-rlhf.html) | [新增图](../../assets/course-figures/cf-e12-ppo-clip-curves.svg)：并排绘制正优势与负优势下未裁剪和裁剪后的目标，平坦区域分别位于ratio大于1.2和小于0.8。 |
| [E.13 GRPO、可验证奖励与推理后训练](../../group-relative-policy.html) | [新增图](../../assets/course-figures/cf-e13-group-normalization.svg)：四条响应原始奖励柱图与标准化优势柱图上下对应，只有第三条优势为正，其余为负，优势和为零。 |
| [E.14 训练工程与显存去哪了](../../training-memory-engineering.html) | [新增图](../../assets/course-figures/cf-e14-checkpoint-recompute.svg)：同一四层链上方保存所有激活，下方只保留a0、a2、a4，在反向时重新计算两段内部激活。 |
| [E.15 PyTorch小Decoder：从数据到可恢复训练](../../pytorch-decoder-lab.html) | 保留：四类图分别覆盖完整张量前向、一次shift与分母、状态内存、跨进程恢复，已与本地实操验收的独立步骤对应，不需要附加重复流程。 |
| [E.16 预训练小模型适配：SFT、LoRA与交付](../../pretrained-adaptation.html) | 保留：同底座三条适配路线、真实57位置监督对齐与adapter绑定图已经分别解释比较条件、训练目标和交付依赖；正文范围明确，没有未画出的关键计算缺口。 |
| [E.17 真实生成式RLVR：采样、验证与有限预算更新](../../generative-rlvr.html) | [新增图](../../assets/course-figures/cf-e17-token-probabilities.svg)：两个目标token的old、current和reference概率分为三行，actor ratio由current除old得到1.2和0.8，参考比较独立。 |
| [E.18 LLM 优化器设计与训练配方](../../llm-optimizer-recipes.html) | [新增图](../../assets/course-figures/cf-e18-polar-geometry.svg)：左图对单位圆应用对角矩阵diag3,1得到长轴三倍的椭圆，右图极分解方向为单位矩阵，两个奇异值均为1。 |

### H 篇

| 课程 | 本轮处理与教学用途 |
| --- | --- |
| [H.01 Prefill、Decode 与 KV Cache](../../kv-cache.html) | [新增图](../../assets/course-figures/cf-h01-cache-append.svg)：左右两份缓存分别含三个和四个位置，末位logits先选出新token，新token在下一次前向时才计算并追加KV。 |
| [H.02 推理为什么慢，怎样提高吞吐](../../inference-throughput.html) | [新增图](../../assets/course-figures/cf-h02-logical-physical-pages.svg)：请求A的三逻辑页映射到物理页4、1、7，请求B两页映射到0、6，其余物理页空闲。 |
| [H.03 量化：用更少的位表示模型](../../quantization.html) | [新增图](../../assets/course-figures/cf-h03-quantization-grid.svg)：四个实数沿箭头映射到有符号四比特整数格点，超出负2到1.75边界的值发生裁剪。 |
| [H.04 蒸馏：大模型怎样帮助小模型](../../distillation.html) | [新增图](../../assets/course-figures/cf-h04-teacher-student-bars.svg)：三类教师概率0.7、0.2、0.1与学生0.4、0.4、0.2成对柱图，并给出KL方向与学生logit梯度。 |
| [H.05 长上下文：装得下是否就用得好](../../long-context.html) | [新增图](../../assets/course-figures/cf-h05-context-visibility.svg)：十六列来源位置在三条策略下分别全部可见、仅最后四个可见、只保留证据2与9和query15，证据位置特别标色。 |
| [H.06 如何评估模型，识别进步与退化](../../llm-evaluation.html) | [新增图](../../assets/course-figures/cf-h06-paired-correctness.svg)：两圆重叠示意默认8题中两模型都对4题、仅A对1题、仅B对2题、都错1题，准确率差为八分之一。 |
| [H.07 幻觉、可靠性与何时拒答](../../reliability.html) | 保留：覆盖/正确率曲线和校准分箱解释可靠性统计，二维特征叠加与干预图解释机制证据边界；两类主题各有可操作图，继续增加静态卡片无实际收益。 |
| [H.08 多模态 LLM 的第一步](../../multimodal.html) | [新增图](../../assets/course-figures/cf-h08-patch-tensor-chain.svg)：四乘四图像分成四个二乘二patch，展平为四乘四，经过四乘三编码与三乘四投影，四个视觉位置再与两个文本位置连接。 |

### I 篇

| 课程 | 本轮处理与教学用途 |
| --- | --- |
| [I.01 LLM 架构总览：模型、训练过程与运行系统](../../llm-architecture-overview.html) | [新增图](../../assets/course-figures/cf-i01-state-ownership.svg)：解释权重和KV为何随不同对象增长，帮助阅读内存账本。 |
| [I.02 从真实配置文件读懂一个 Decoder 模型](../../model-config-architecture.html) | [新增图](../../assets/course-figures/cf-i02-tied-weights.svg)：把共享权重的对象身份和矩阵使用方向画清。 |
| [I.03 架构演进：Dense、注意力变体与混合序列模型](../../architecture-evolution.html) | 保留：已有六组图覆盖可见性、KV表示、递归状态及输入选择；配合相同输入的计算对照。MoE轴已回链D.16/D.P2/I.04，不再重复画一张框图。 |
| [I.04 MoE 从模型路由到设备上的专家通信](../../moe-systems.html) | [新增图](../../assets/course-figures/cf-i04-moe-backward.svg)：补前向dispatch/combine图缺失的训练梯度路径和参数归属。 |
| [I.05 多模态 LLM 的端到端架构](../../multimodal-architecture.html) | [新增图](../../assets/course-figures/cf-i05-image-crop.svg)：把预处理导致证据丢失、二维网格到576位置直接可视化。 |
| [I.06 单设备训练：显存层次、计算与 profiling](../../single-device-training.html) | [新增图](../../assets/course-figures/cf-i06-profiler-nesting.svg)：用共享时间轴解释total重复计数，补原有逻辑阶段图。 |
| [I.P1 论文插页：FlashAttention 的 IO 视角](../../flash-attention-paper.html) | [新增图](../../assets/course-figures/cf-ip1-causal-tiles.svg)：给存储流程与在线归一化补一张真实二维分块和因果mask几何图。 |
| [I.07 数据并行：DDP、全局 batch 与梯度同步](../../distributed-data-parallel.html) | [新增图](../../assets/course-figures/cf-i07-token-weights.svg)：解释同步成功仍可能优化错目标的具体原因。 |
| [I.08 FSDP 与 ZeRO：训练状态的分片生命周期](../../sharded-training.html) | [新增图](../../assets/course-figures/cf-i08-reduce-scatter.svg)：把collective从名词转成具体逐元素计算与状态归属。 |
| [I.09 TP、PP、EP 与混合并行的组合](../../hybrid-parallelism.html) | [新增图](../../assets/course-figures/cf-i09-expert-groups.svg)：把新增MoE训练衔接的四rank集合画成明确拓扑。 |
| [I.10 LLM 推理服务：调度器、KV 管理和执行器](../../inference-service-architecture.html) | [新增图](../../assets/course-figures/cf-i10-request-lifecycle.svg)：把错误与截止分支接入服务组件图，展示KV清理责任。 |
| [I.11 推理性能：从 Attention 内核到端到端服务](../../inference-performance.html) | [新增图](../../assets/course-figures/cf-i11-request-clocks.svg)：补指标定义的同轴示意，避免TTFT计入TPOT或最后token当完成。 |
| [I.12 架构综合练习：为一个约束设计训练和服务方案](../../architecture-capstone.html) | 保留：三图分别支持本章三类交付，直接配合真实小模型记录和单位账本；继续增加流程图会重复结构。预算表需精确读取，不改为缺少数值的装饰图。 |

### F 篇

| 课程 | 本轮处理与教学用途 |
| --- | --- |
| [F.01 LLM4Rec路线地图：语言能力放在哪一段](../../llm-recommendation-map.html) | [新增图](../../assets/course-figures/cf-f01-two-axes.svg)：二维坐标把是否使用预训练语言模型与结果由打分检索还是 ID 解码产生分开。 |
| [F.02 LLM4Rec比较协议：信息、候选与成本对齐](../../recommendation-comparison.html) | [新增图](../../assets/course-figures/cf-f02-visibility-timeline.svg)：上轨展示训练截止 30 和请求 40 的信息边界，下轨隔离 (40,50] 标签；可见于 55 的 E2 不能进入请求。 |
| [F.03 语义与行为表示：相似不等于偏好](../../semantic-behavior.html) | [新增图](../../assets/course-figures/cf-f03-semantic-behavior-spaces.svg)：同一历史分叉到三维主题画像与五维共同用户画像，各自与候选比较后才合并标量分数。 |
| [F.04 LLM重排与推荐解释：排名和依据分别验收](../../llm-reranking-explanations.html) | [新增图](../../assets/course-figures/cf-f04-ranking-interfaces.svg)：独立打分、候选之间两两比较，以及整张列表的排列，分别对应三种排序接口。 |
| [F.05 生成式推荐：从序列监督到物品ID](../../generative-recommendation.html) | [新增图](../../assets/course-figures/cf-f05-id-target-alignment.svg)：E 的 110 编码沿四个位置展开：输入 BOS、1、1、0，对应目标 1、1、0、EOS，概率沿路径连乘。 |
| [F.06 Semantic ID与残差量化：编码的语义来自哪里](../../semantic-id-quantization.html) | [新增图](../../assets/course-figures/cf-f06-quantization-identity.svg)：A 与 B 都量化到 0:0 并重构为 [1,1.5]，目录映射用不同后缀恢复唯一身份。 |
| [F.07 有效物品生成：约束解码、目录与版本](../../valid-item-generation.html) | [新增图](../../assets/course-figures/cf-f07-trie-path-probability.svg)：根节点的 EOS 被屏蔽；a0 的 b0 分支局部概率更大，但 b1 分支经 s0、EOS 得到更大的路径概率。 |
| [F.08 推荐SFT、偏好和排序目标](../../recommendation-training.html) | [新增图](../../assets/course-figures/cf-f08-independent-objectives.svg)：初始二维参数复制给 SFT、BPR、DPO 三份独立模型；只有 DPO 额外读取冻结参考概率。 |
| [F.09 真实文本表示推荐实验](../../text-recommendation-lab.html) | [新增图](../../assets/course-figures/cf-f09-masked-text-pooling.svg)：T×384 表示矩阵按 attention mask 排除 PAD 后取均值，再做 L2 归一化，得到单个 384 维物品向量。 |
| [F.10 真实LLM重排与可选适配实验](../../llm-reranking-lab.html) | [新增图](../../assets/course-figures/cf-f10-generation-vs-host-ranking.svg)：同一模型分成自由 JSON 生成和单位置 ID logits 两路；后一条由宿主排序组装，不承担自由解释生成。 |

### G 篇

| 课程 | 本轮处理与教学用途 |
| --- | --- |
| [G.01 单次LLM应用：任务契约与三层校验](../../llm-application.html) | [新增图](../../assets/course-figures/cf-g01-validation-layers.svg)：三个嵌套区域表示 JSON 语法、schema 类型和业务事实；报价任务还必须核对 3900×2=7800 分。 |
| [G.02 RAG：从切块到可核查引用](../../rag.html) | 保留：此前增补已用三幅互补图直接解释查询检索、模型侧融合与概率混合；切换路径可观察真实数值变化。再加流程条会重复已有机制。 |
| [G.03 工具调用：模型建议到实际执行](../../tool-calling.html) | [新增图](../../assets/course-figures/cf-g03-tool-call-swimlane.svg)：三条泳道展示两个独立查书建议，经宿主校验执行和按 ID 关联后，才产生依赖结果的报价调用。 |
| [G.04 工作流与Agent循环：ReAct到有界执行](../../agent-workflows.html) | [新增图](../../assets/course-figures/cf-g04-agent-state-loop.svg)：从决策经过权限预算守卫、执行和观察，再由独立核验分成完成、继续或停止的状态路径。 |
| [G.P1 论文插页：ReAct 与行动—观察循环](../../react-paper.html) | [新增图](../../assets/course-figures/cf-gp1-react-observation-loop.svg)：动作提交到环境后产生真实观察，观察更新文档与查找状态，再决定继续检索还是提出最终答案。 |
| [G.05 上下文、状态与记忆：模型这一轮看见什么](../../context-state-memory.html) | [新增图](../../assets/course-figures/cf-g05-context-budget-selection.svg)：两条等长 24 槽窗口均先占固定 12 槽，尾部截断保留闲聊，字段检索用 11 槽取回预算与价格。 |
| [G.06 反思与验证：谁提供了新证据](../../agent-verification.html) | [新增图](../../assets/course-figures/cf-g06-revision-transitions.svg)：2×2 转移矩阵把六份草稿分到错误保留、修复、破坏和正确保留四格，保留各自的分母。 |
| [G.07 失败恢复与执行边界：先区分尝试和生效](../../agent-recovery.html) | [新增图](../../assets/course-figures/cf-g07-unknown-same-key.svg)：服务端已扣库存但成功响应丢失，客户端保留未知状态；同键同参数重试取回原回执而不重复扣减。 |
| [G.08 Agent评估：结果、过程、重复性和成本](../../agent-evaluation.html) | [新增图](../../assets/course-figures/cf-g08-evaluation-denominators.svg)：三行四列保留全部十二次试验，右侧分别汇总试验通过率、每题至少一次和每题全部通过率。 |
| [G.09 多Agent协作：分工收益与协调代价](../../multi-agent-collaboration.html) | [新增图](../../assets/course-figures/cf-g09-dependencies-and-slots.svg)：三项查询在依赖图中并列汇合，但两槽时间条把 stock 与 shipping 顺序排入同一槽。 |
| [G.10 真实模型接入：从回放到可评估调用](../../model-adapters.html) | [新增图](../../assets/course-figures/cf-g10-adapter-execution-boundary.svg)：提供方完整响应先转换为统一提议，再交由宿主独立检查参数权限预算，适配器不直接执行。 |
| [G.11 最小Agent harness：运行系统的责任分工](../../agent-harness.html) | [新增图](../../assets/course-figures/cf-g11-harness-boundaries.svg)：三块权限区域通过提议与回执连接，观察回路只把已核验结果送回控制器，持久化由宿主维护。 |
| [G.12 持久执行与恢复：checkpoint和业务账本](../../durable-agent-execution.html) | [新增图](../../assets/course-figures/cf-g12-durable-two-truths.svg)：左侧检查点未知，右侧原子事务已提交，中间响应丢失；恢复沿稳定业务身份核实服务端。 |
| [G.13 Agent工具边界：隔离、权限和不可信输入](../../agent-tool-boundaries.html) | [新增图](../../assets/course-figures/cf-g13-data-capability-boundary.svg)：文档数据可以影响控制器提议，但只有宿主白名单与参数路径约束决定实际能访问的对象。 |
| [G.14 harness观测与回归：从trace找到第一处失败](../../agent-trace-evaluation.html) | [新增图](../../assets/course-figures/cf-g14-trace-identities.svg)：任务包含持久运行，运行包含两次调用尝试；两次尝试共享业务身份并汇合到一笔效果。 |
| [G.15 MCP与A2A：互操作不替代运行责任](../../mcp-agent-protocols.html) | [新增图](../../assets/course-figures/cf-g15-mcp-lifelines.svg)：三条泳道按 MCP 2025-11-25 展示初始化握手、无 ID 的 initialized 通知、工具列表和调用的请求响应配对。 |
| [G.16 长期Agent任务：初始化、交接与增量验收](../../long-running-agents.html) | [新增图](../../assets/course-figures/cf-g16-artifact-handoff.svg)：进程一提取 A/B/C 并保存工件，进程二从持久存储恢复依赖，计算三项总额 50 后生成交付清单。 |
| [G.17 Jev与有类型决策模型：路由、评分和不确定性](../../typed-agent-decisions.html) | [新增图](../../assets/course-figures/cf-g17-choice-score-gate.svg)：两条概率分布均有最大值 0.6 和三个候选，公式都得到 0.4，再经过阈值与独立权限检查。 |

### M 篇

| 课程 | 本轮处理与教学用途 |
| --- | --- |
| [M.01 函数、下标、求和、指数与对数](../../math-notation.html) | [新增图](../../assets/course-figures/cf-m01-squared-errors.svg)：把每个残差的平方画成面积，再汇总为均方误差。 |
| [M.02 向量、范数、点积、夹角](../../vectors-geometry.html) | 保留：现有二维等比例向量图覆盖长度、方向、带符号投影、共同/单边旋转，另有投影距离反例；重点概念均已有几何表达，保留。 |
| [M.03 矩阵乘法、转置、张量形状与轴](../../matrix-shapes.html) | [新增图](../../assets/course-figures/cf-m03-row-column.svg)：让共同长度 3 在图上对应三次逐项乘加。 |
| [M.04 导数、偏导与梯度](../../derivatives-gradients.html) | [新增图](../../assets/course-figures/cf-m04-kink.svg)：同一图中保留左右两条坡度，与跨尖点的中心割线。 |
| [M.05 链式法则、Jacobian 与反向累加](../../chain-rule-jacobian.html) | [新增图](../../assets/course-figures/cf-m05-jvp-vjp.svg)：用非方阵避免把方向变化率和标量目标梯度误认成同一向量。 |
| [M.06 概率、条件概率、独立性与 Bayes](../../probability-bayes.html) | [新增图](../../assets/course-figures/cf-m06-base-rate.svg)：只改先验比例，观察筛中集合中绿色真相关的占比。 |
| [M.07 随机变量、期望、方差与协方差](../../random-variables-moments.html) | [新增图](../../assets/course-figures/cf-m07-moments.svg)：从概率质量柱看到均值，再比较两个二阶量。 |
| [M.08 似然、最大似然与 MAP](../../likelihood-map.html) | [新增图](../../assets/course-figures/cf-m08-posterior.svg)：把完整归一化密度画出来，再标出 MAP 与后验均值。 |
| [M.09 熵、交叉熵与 KL 散度](../../entropy-cross-entropy-kl.html) | [新增图](../../assets/course-figures/cf-m09-entropy-ledger.svg)：用同一刻度堆出三类加权贡献，再比较总和。 |
| [M.10 投影、秩、SVD 与低秩近似](../../low-rank-svd.html) | [新增图](../../assets/course-figures/cf-m10-rank-one.svg)：用可手算矩阵把秩一近似和残差同时摆出来。 |
| [M.11 优化几何：Taylor、曲率、凸性与 Hessian〔进阶〕](../../curvature-hessian.html) | [新增图](../../assets/course-figures/cf-m11-degenerate.svg)：把两个退化函数沿 u/v 的切片画在相同坐标中。 |
| [M.12 统计估计、置信区间与实验检验](../../statistical-evidence.html) | [新增图](../../assets/course-figures/cf-m12-coverage.svg)：固定真均值，看每一种原始样本产生的区间能否碰到它。 |
| [M.13 指数移动平均、矩估计与偏差修正](../../exponential-moving-average.html) | [新增图](../../assets/course-figures/cf-m13-weights.svg)：在同一时刻展开所有历史权重，再检查偏差修正的作用。 |
| [M.14 数值稳定、浮点精度与可靠归约](../../numerical-stability.html) | [新增图](../../assets/course-figures/cf-m14-float-spacing.svg)：把 1 附近的可表示值画成离散数轴。 |

### P 篇

| 课程 | 本轮处理与教学用途 |
| --- | --- |
| [P.01 综合项目：可复现的小型推荐系统](../../small-recommender-project.html) | [新增图](../../assets/course-figures/cf-p01-recommender-components.svg)：上层训练产生表示、精确索引和排序工件，下层在线请求经过召回去重、LR 排序和 MMR，独立评价不回流标签。 |
| [P.02 一个语言模型怎样学习](../../tiny-language-model-project.html) | 保留：本页已有训练曲线、序列对齐和两幅完整项目交付/状态恢复图，分别承担模型、训练与跨进程解释；本轮无需重复相同机制。 |
| [P.03 综合项目：有证据、可恢复的推荐助手](../../recommender-assistant-project.html) | [新增图](../../assets/course-figures/cf-p03-assistant-evidence-architecture.svg)：控制器通过宿主访问只读工具，已核验观察回流给控制器与透明推荐器，最终列表和引用由独立 grader 验收。 |
