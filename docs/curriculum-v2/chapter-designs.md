# 逐章课程大纲与改造清单

版本：2026-10-29 规划稿，2026-10-31 增补 MoE 精读，2026-12-02 增补精确推测解码选读。静态审阅基线：`learning-lab main@8ff3a71`。本稿记录目标设计与验收要求。实施已恢复；逐章状态与证据见implementation-status.json，不以文件存在作为通过证据。

现有 **104 个单元全部保留**，其中 24 个标记为保留、80 个标记为深化；新增 36 个单元及 6 个穿插论文小课，共规划 **146 个单元**。数量是当前范围清单，不是学习效果指标或必须一次学完的要求。

“保留”表示主要理论结构与现有交互继续使用，仍补统一的先修、假设、迁移练习或延伸阅读；“深化”表示保留编号、页面和已有知识，并重构讲解、图解或实操；“新增”表示补足单独的学习目标。章节标题为建议显示标题，既有文件路径不变。

逐章改造判断继承前轮对正文结构、关键论证与实现入口的静态审阅。本轮复核旧单元映射、先修、样板边界和关键来源；这些检查不替代全部公式、交互与实操的逐项验收。

概念先修按知识依赖设置，数学可以随用回补；实操有额外门槛或需回访时在章内单列。所有 Python/PyTorch 实操共同先修为 0.03；只读概念或操作已有浏览器实验不要求先安装环境。带“选修”的先修只适用于对应扩展。实操均为拟交付任务，不表示当前仓库已具备这些脚本。

Agent的G.01–09首访以概念和规则实验为主；真实模型任务在G.10–14后回访。D.11的完整结构替换在E.15后回访，E.14的完整测量在I.06验收。不同访问阶段不改变原章号或删除内容。

论文共 5 篇设置独立精读插页，分别嵌入 D/E/G/I；其他论文标记“简述/延伸”，可以讲清机制但不要求逐篇精读。外部链接辅助加深，正文必须自足；动态文档在正式制作时锁定所用版本，链接可访问不等于外部代码已被运行验证。

## 分篇索引

| 篇 | 原有单元 | 保留 | 深化 | 新增（含插页） | 规划合计 |
|---|---:|---:|---:|---:|---:|
| 0 导学与实验准备 | 2 | 1 | 1 | 1 | 3 |
| A 机器学习 | 12 | 7 | 5 | 0 | 12 |
| B 深度学习 | 9 | 0 | 9 | 5 | 14 |
| C 推荐系统 | 11 | 4 | 7 | 0 | 11 |
| D LLM 原理 | 16 | 2 | 14 | 3 | 19 |
| E LLM 训练、适配与后训练 | 14 | 1 | 13 | 5 | 19 |
| H 推理、评估与多模态 | 8 | 0 | 8 | 2 | 10 |
| I LLM 架构与训练/推理系统 | 0 | 0 | 0 | 13 | 13 |
| F LLM4Rec | 8 | 0 | 8 | 2 | 10 |
| G 应用与 Agent | 9 | 0 | 9 | 9 | 18 |
| M 数学工具箱 | 12 | 9 | 3 | 2 | 14 |
| P 综合项目 | 3 | 0 | 3 | 0 | 3 |

下面按原课程分篇展开，新增 I 篇放在 H 篇之后，既有分篇顺序保持。论文插页出现在所属章节之间。编号顺序用于定位，学习顺序以先修为准。

## 0 · 导学与实验准备

### 0.01 AI、模型与学习任务地图〔保留〕

现有入口：[课程页面](../../ai-task-map.html)。

**审阅与改造判断：** 已有四轴任务工作台与训练/推理数值例；保留情境与规则，补同一系统内不同组件的责任图和跨篇导航，避免把Agent执行等同于强化学习。 本章不强配论文。

**小节：**

1. 输入、目标、反馈与阶段
2. 监督、自监督、无监督与奖励信号
3. AI、ML、DL 与系统用途的交叉关系
4. 训练、推理、上下文与参数变化
5. 把推荐助手拆成可检验任务

**概念先修：** 无课程先修要求。

**实操与交付：** 为销量预测、文本生成和工具助手各写任务卡；画出组件输入输出，标出哪一步改变参数、哪一步只读取上下文，交付三张卡和一张系统图。

**本章验收：** 能按证据描述训练信号；解释提示变化、工具成功与权重更新的区别。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Google 机器学习导论](https://developers.google.com/machine-learning/intro-to-ml/what-is-ml)。

### 0.02 如何学习与先修自测〔深化〕

现有入口：[课程页面](../../learning-guide.html)。

**审阅与改造判断：** 已有三层读法、四组先修诊断、透明路线规则；保留所有课程入口，补Python实现诊断和阶段作品标准，将按需回补与完整目录明确并列。 本章不强配论文。

**小节：**

1. 概念、手算、实现三层读法
2. 代数、概率、矩阵与代码诊断
3. 预测—单步—对照—解释的实验方法
4. 完整目录与不同起点的学习顺序
5. 实验记录、论文阅读与阶段作品

**概念先修：** 0.01。

**实操与交付：** 完成先修题后挑一章做单因素对照；提交原始输入、预期、实际结果和解释，并据薄弱点写个人学习顺序，不以自测分数锁课。

**本章验收：** 能区分看完、算对和独立实现；按具体错误选择回补章并重做验证。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Google MLCC 先修与预备工作](https://developers.google.com/machine-learning/crash-course/prereqs-and-prework)。

### 0.03 实验环境与 Python / PyTorch 代码桥接〔新增〕

**审阅与改造判断：** 现有导学不运行Python；需独立桥接浏览器机制到本地代码，保留免安装阅读入口。环境任务先用CPU，设备分支单列，不把安装成功当作掌握训练。 本章不强配论文。

**小节：**

1. Python函数、数组、文件与异常回补
2. 独立环境、依赖版本与运行命令
3. NumPy到Tensor：shape、dtype与device
4. 配置、随机种子、日志与输出目录
5. 复算网页例子及最小自动检查
6. CPU主路径与可选加速设备检查

**概念先修：** 0.02；外部Python基础。

**实操与交付：** 在隔离课程目录运行线性预测脚本，将同一数据转换为Tensor；输出环境清单、配置与结果文件，处理一次形状错误并复现同一CPU结果。

**本章验收：** 能从干净课程环境按命令生成指定产物；知道设备可用性与数值一致性需要分别检查。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Python 官方教程（面向已有编程基础者）](https://docs.python.org/3/tutorial/)；[PyTorch Learn the Basics](https://docs.pytorch.org/tutorials/beginner/basics/intro.html)。

## A · 机器学习

### A.01 线性回归与梯度下降〔保留〕

现有入口：[课程页面](../../linear-regression.html)。

**审阅与改造判断：** 已有完整手算、收敛边界和标准Python循环；保留五点教学例与全部实验，补解析解对照和一个新数据练习，不重复讲成只有动画。 本章不强配论文。

**小节：**

1. 预测任务、特征与参数
2. 残差、MSE与归约约定
3. 偏导、梯度与同步更新
4. 学习率、震荡与收敛条件
5. 解析解、代码复算与样本外边界

**概念先修：** 0.01；M.01。

**实操与交付：** 运行原Python例，逐步核对首步与最终参数；换一组非共线数据，对照解析最小二乘与迭代结果，交付参数表及损失定义说明。

**本章验收：** 独立算一次同步更新；区分优化收敛、拟合残差与泛化证据。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [scikit-learn 线性模型](https://scikit-learn.org/stable/modules/linear_model.html)。

### A.02 数据集、基线与有效实验〔深化〕

现有入口：[课程页面](../../data-experiments.html)。

**审阅与改造判断：** 已有实体/时间切分、泄漏诊断、训练内预处理和岭回归选择；补真实表格Pipeline与数据版本记录，将已公开教学测试和独立最终评价区分。 本章不强配论文。

**小节：**

1. 预测时点与数据可见性
2. 训练、验证、测试的职责
3. 随机、实体和时间切分
4. 缺失填补、缩放与Pipeline
5. 基线、超参选择与实验账本
6. 独立评估与重复使用测试的代价

**概念先修：** A.01。

**实操与交付：** 用带实体ID和时间字段的小数据文件构建三类切分；实现训练内预处理，对照故意泄漏方案，提交切分清单、数据摘要与验证选择记录。

**本章验收：** 能指出哪条信息越界，并依据未来使用情境选择切分单位。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [scikit-learn 常见实验陷阱](https://scikit-learn.org/stable/common_pitfalls.html)。

### A.03 多变量回归与特征缩放〔保留〕

现有入口：[课程页面](../../multivariable-regression.html)。

**审阅与改造判断：** 已有原始/标准化双轨、同函数起点及常数列处理；保留量纲和因果边界，补向量化实现与反变换核对，使两路差异有可导出的数值依据。 本章不强配论文。

**小节：**

1. 多特征线性预测与矩阵表达
2. 量纲、训练均值与标准差
3. 标准化坐标和参数反变换
4. 同函数起点下的梯度路径
5. 常数列、相关特征与条件数入口

**概念先修：** A.01；A.02；M.02；M.03。

**实操与交付：** 手写两特征向量化回归；核对变换前后同一预测，保存两路首步梯度与学习曲线，并说明相同学习率不等于相同坐标位移。

**本章验收：** 能只用训练统计变换新样本；证明参数反变换保持预测。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [scikit-learn 线性模型](https://scikit-learn.org/stable/modules/linear_model.html)。

### A.04 逻辑回归与二分类〔深化〕

现有入口：[课程页面](../../logistic-regression.html)。

**审阅与改造判断：** 已有log-odds、稳定BCE、实际训练及可分无正则反例；补从Bernoulli似然到损失的连贯推导和框架接口对照，不将概率输出直接称为校准。 本章不强配论文。

**小节：**

1. 从线性分数到log-odds
2. Bernoulli似然与BCE
3. 稳定softplus与极端logits
4. 批梯度、正则与可分数据
5. 概率、阈值与校准的不同职责

**概念先修：** A.03；M.06；M.08。

**实操与交付：** 将页面二分类用PyTorch重算；对照手写稳定BCE与BCEWithLogitsLoss，提交单步参数、极端logit结果与可分数据权重增长曲线。

**本章验收：** 能由似然推导BCE和梯度，解释阈值变化为何不更新模型。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [scikit-learn 线性模型](https://scikit-learn.org/stable/modules/linear_model.html)。

### A.05 多分类、Softmax 与交叉熵〔深化〕

现有入口：[课程页面](../../softmax-classification.html)。

**审阅与改造判断：** 已有软目标、平移不变性、稳定log-softmax与九参数训练；补batch/类别/有效位置归约和真实API对齐，为后续语言模型loss建立明确桥梁。 本章不强配论文。

**小节：**

1. 互斥多分类与多标签的区别
2. Softmax竞争与共同平移不变性
3. 交叉熵、软目标与梯度：预测概率减目标概率
4. log-sum-exp及极端值
5. 类别求和、样本平均与有效标签
6. 手写模型与CrossEntropyLoss对照

**概念先修：** A.04；M.03；M.09。

**实操与交付：** 手写三分类损失并与框架比较；核对硬/软标签、sum/mean和极端logits，交付损失/梯度对照表及一次错误广播的修复说明。

**本章验收：** 能说明类别轴与样本轴各做什么；不会重复Softmax或误除类别数。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [PyTorch Learn the Basics](https://docs.pytorch.org/tutorials/beginner/basics/intro.html)。

### A.06 指标、阈值与概率可靠性〔深化〕

现有入口：[课程页面](../../classification-metrics.html)。

**审阅与改造判断：** 已有并列分数ROC/AP、Brier/ECE和验证阈值锁定；保留全部指标，补真实校准器拟合与独立评价，强调分箱与样本量对ECE的影响。

**小节：**

1. 混淆矩阵与任务代价
2. 阈值选择和并列分数组
3. ROC AUC、PR与Average Precision
4. 概率评分、可靠性图与ECE
5. 校准数据边界及温度缩放
6. 类别比例变化与指标报告

**概念先修：** A.04；A.05；A.02；M.06。

**实操与交付：** 在固定模型预测上用独立校准集拟合温度，再评留出集；提交NLL、Brier、可靠性图及阈值成本表，保留校准失败案例。

**本章验收：** 能区分排序、决策与概率可靠性；不给空分母补0，不用测试选温度。

**重点论文：** [On Calibration of Modern Neural Networks](https://proceedings.mlr.press/v70/guo17a.html)（简述）。

**深入阅读/进一步实操：** [scikit-learn 概率校准](https://scikit-learn.org/stable/modules/calibration.html)。

### A.07 泛化、偏差方差与正则化〔深化〕

现有入口：[课程页面](../../generalization-regularization.html)。

**审阅与改造判断：** 已有多项式、L1近端更新、L2及多种子偏差方差分解；补学习曲线与容量/优化未收敛的辨析，保留固定预算和失败成员，不以泛化口号代替分析。 本章不强配论文。

**小节：**

1. 容量、拟合误差与目标风险
2. 训练/验证曲线的多种解释
3. 偏差、方差与噪声的条件
4. L2收缩与L1近端阈值
5. 数据量、正则和优化预算对照
6. 多种子报告与改进决策

**概念先修：** A.02；A.03；M.07。

**实操与交付：** 复现多项式容量和样本量网格，在相同预算下比较L1/L2；交付训练/验证曲线、多种子分布及下一步实验理由，记录未收敛候选。

**本章验收：** 能解释低训练误差为何不保证泛化；区分正则目标和单纯拟合损失。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [scikit-learn 线性模型](https://scikit-learn.org/stable/modules/linear_model.html)。

### A.08 错误分析与模型改进〔保留〕

现有入口：[课程页面](../../error-analysis.html)。

**审阅与改造判断：** 已有审校证据、组别错误与三次预算重新拟合；保留流程，补从合成记录迁移到真实错误样本的分层报告模板与数据修复前后追踪。 本章不强配论文。

**小节：**

1. 样本ID、标签与证据时点
2. 整体指标和子群失败
3. 标签错误、特征问题与分布变化
4. 可证伪干预及有限实验预算
5. 固定验证选择与最终测试
6. 错误簇到下一轮数据计划

**概念先修：** A.02；A.06；A.07。

**实操与交付：** 对同一模型整理二十条错误样本，先复核标签再定义两种干预；提交错误分类表、证据链接、验证对照与预算账本。

**本章验收：** 能基于错误证据提出改动；区分修标签、改模型和改评价标准。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [scikit-learn 常见实验陷阱](https://scikit-learn.org/stable/common_pitfalls.html)。

### A.09 决策树〔保留〕

现有入口：[课程页面](../../decision-trees.html)。

**审阅与改造判断：** 已有逐节点阈值搜索、Gini、预剪枝和代价复杂度路径；保留完整树课，补多特征迁移与框架输出对照，不将教学tie-break误当统一实现。 本章不强配论文。

**小节：**

1. 路径规则、区域与叶预测
2. Gini及加权划分评分
3. 逐节点贪心搜索与停止条件
4. 预剪枝和代价复杂度后剪枝
5. 验证选择与多特征迁移

**概念先修：** A.02；A.06；A.07。

**实操与交付：** 先手算一刀，再在固定数据训练多特征树；导出树规则和剪枝曲线，对照教学实现的阈值与解并列约定，提交一个过拟合反例。

**本章验收：** 能解释一条路径的联合条件；用训练生成候选、验证选复杂度。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [scikit-learn 决策树](https://scikit-learn.org/stable/modules/tree.html)。

### A.10 集成学习〔保留〕

现有入口：[课程页面](../../ensemble-learning.html)。

**审阅与改造判断：** 已有真正的Bagging/随机森林/Boosting逐轮训练与OOB分母；保留三路，补树深度、特征抽样和训练成本对照，不按同树数声称等资源。 本章不强配论文。

**小节：**

1. 回归树与共同预测目标
2. Bootstrap、相关性与Bagging
3. 节点级特征抽样和随机森林
4. 残差拟合与Gradient Boosting
5. OOB覆盖、验证与资源比较

**概念先修：** A.09；M.07。

**实操与交付：** 在同一切分上比较单树与三种集成，记录树深度、样本读取、耗时和OOB覆盖；输出误差/成本表并解释相关性与顺序的不同作用。

**本章验收：** 能复算一轮Boosting；知道OOB缺失记录不能算零误差。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [scikit-learn 集成学习](https://scikit-learn.org/stable/modules/ensemble.html)。

### A.11 聚类与无标签结构〔保留〕

现有入口：[课程页面](../../clustering.html)。

**审阅与改造判断：** 已有两阶段Lloyd、初始化局部解、空簇与量纲反例；保留无标签边界，补K-means++、多次初始化与表示变换的独立对照。 本章不强配论文。

**小节：**

1. 聚类目标与标签语义边界
2. 分配—均值更新及平方和
3. 初始化、局部最优与K-means++
4. 尺度、异常点与空簇策略
5. 簇数选择、稳定性与量化入口

**概念先修：** M.02；M.07；A.02。

**实操与交付：** 用同一小数据实施手写Lloyd并与框架对照；改变尺度和初始化，保存中心、分配及SSE，解释簇编号置换为何不改变结果。

**本章验收：** 能完成一轮聚类；不由SSE最低或颜色分组推断真实类别。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [scikit-learn 聚类与 K-means](https://scikit-learn.org/stable/modules/clustering.html#k-means)。

### A.12 降维与 PCA〔保留〕

现有入口：[课程页面](../../pca.html)。

**审阅与改造判断：** 已有中心化、投影/重构、标准化和退化反例；保留全部PCA机制，补真实多维SVD实现及下游任务评价，不将解释方差等同预测价值。 本章不强配论文。

**小节：**

1. 中心化与协方差的尺度
2. 主轴、投影和重构
3. 解释方差与最小重构误差
4. 标准化改变保留目标
5. 退化轴、符号不唯一及新样本变换
6. PCA与下游预测的独立验证

**概念先修：** A.11；M.02；M.03；M.07。二维几何工作台不要求先学SVD。

**实操先修与回访：** 多维SVD代码实操先完成0.03与M.10；M.10只依赖M.02/M.03，可在几何工作台后回补，再返回A.12核对8×3实现。

**实操与交付：** 用训练集拟合PCA并投影留出集；导出重构误差与解释方差，比较降维前后分类表现，记录主轴符号变化下预测等价性。

**本章验收：** 能核对中心化与重构；区分无监督压缩质量和监督任务成绩。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [scikit-learn PCA](https://scikit-learn.org/stable/modules/decomposition.html#pca)。

## B · 深度学习

### B.01 神经元、MLP 与激活函数〔深化〕

现有入口：[课程页面](../../neural-networks.html)。

**审阅与改造判断：** 已有九参数XOR网络、线性折叠及全零失败；补向量化MLP与可学习表示的联系，区分表达能力、优化可达性与未知数据表现。 本章不强配论文。

**小节：**

1. 仿射层、非线性与参数计数
2. XOR及多层线性折叠
3. 逐层前向与中间表示
4. ReLU、tanh、sigmoid的饱和和零梯度
5. 手写MLP与框架对齐

**概念先修：** A.04；A.05；M.03。

**实操与交付：** 把同一九参数网络写成Tensor前向；核对见证参数、XOR输出和线性折叠结果，导出激活表与两种失败起点的解释。

**本章验收：** 能算参数数目并追踪前向；知道能表示不等于一定训练成功。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [D2L 多层感知机](https://d2l.ai/chapter_multilayer-perceptrons/mlp.html)。

### B.02 计算图与反向传播〔深化〕

现有入口：[课程页面](../../backpropagation.html)。

**审阅与改造判断：** 已有逐节点反传、分支累加与有限差分；补共享参数和向量VJP的桥接，不用更大计算图掩盖局部导数与累计语义。首次标量阅读由本章解释局部变化率、偏导和四条求导规则；M.04用于概念不清时回补及系统推导，M.03/M.05用于选读VJP与配套实操，不把完整Jacobian前置到标量主线。 本章不强配论文。

**小节：**

1. 计算图、局部导数与缓存
2. 标量链式法则的前反向
3. 分支与共享参数的梯度累加
4. 有限差分及不可微点边界
5. 从标量反传到VJP
6. 求梯度与参数更新分离

**概念先修：** B.01；预测、损失与参数更新可回顾A.01。本章从局部变化率、偏导和四条求导规则讲起，首次标量手算不要求完整Jacobian。理解“其他独立输入保持不变”和局部导数仍是必要条件；不清楚时先回补M.04。

**系统推导与实操先修：** 独立推导局部规则、解释不可导点和有限差分需M.04；向量VJP选读与包含VJP的配套实操另需M.03、M.05。PyTorch实操先完成0.03；页末纯Python例只需基础语法与本章标量推导，不把矩阵基础前置到该例。

**实操与交付：** 手写四参数网络反传，在非ReLU零点比较解析、有限差分和autograd梯度；提交梯度表并修复一处共享参数漏累加错误。

**本章验收：** 能追踪每个梯度来源；解释差分误差和更新前后的状态。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [PyTorch 自动微分教程](https://docs.pytorch.org/tutorials/beginner/basics/autogradqs_tutorial.html)。

### B.03 向量化、张量与批量〔深化〕

现有入口：[课程页面](../../batch-tensors.html)。

**审阅与改造判断：** 已有形状合法但语义错误的广播、方阵转置陷阱及不等批归约；补真实框架的batch/sequence轴约定和梯度累积对齐实验。 本章不强配论文。

**小节：**

1. 样本、特征和序列轴约定
2. 矩阵乘法与向量化前向
3. 广播反向及标签丢轴故障
4. sum、mean与有效元素数
5. 不等长批次和加权汇总
6. 标量循环与Tensor实现一致性

**概念先修：** B.02；M.03。

**实操与交付：** 用不等大小微批复算全批梯度，制造并修复[B,1]与[B]相减问题；交付shape表、逐样本损失和加权归约验证。

**本章验收：** 能在代码运行成功时仍识别轴错误；按有效元素正确汇总梯度。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [NumPy 广播规则](https://numpy.org/doc/stable/user/basics.broadcasting.html)。

### B.04 完整训练循环与自动微分〔深化〕

现有入口：[课程页面](../../training-loop.html)。

**审阅与改造判断：** 已有真实JS自动微分、小数据过拟合和漏清梯度故障；补可执行PyTorch训练循环及真实DataLoader，明确当前页面伪代码与框架API的区别。 本章不强配论文。

**小节：**

1. 数据迭代、前向、损失与backward
2. 叶张量、计算图与梯度缓冲
3. zero_grad与optimizer.step边界
4. train/eval与no_grad职责
5. 单batch过拟合与标签对齐诊断
6. 评估、保存及新进程加载入口

**概念先修：** B.03；0.03。

**实操与交付：** 将七参数网络迁移PyTorch并复核首步；再用小型公开数据完成训练/验证循环，保存模型及配置，提交损失日志与标签对齐检查。

**本章验收：** 能定位损失、梯度和参数何时变化；正确使用eval与no_grad。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [PyTorch 训练循环](https://docs.pytorch.org/tutorials/beginner/basics/optimization_tutorial.html)。

### B.05 优化器与学习率〔深化〕

现有入口：[课程页面](../../optimizers-learning-rate.html)。

**审阅与改造判断：** 已有SGD/Momentum/Adam、固定批序与读取预算；保留三路实验及学习率计划，增加优化器全景和公平调参协议；深推导分流至B.10/B.11。

**小节：**

1. 梯度、批序和优化器状态
2. SGD、Momentum与Adam的共同接口
3. 学习率、warmup与衰减进度
4. 样本/token、更新与耗时预算
5. 机制对照和方法选择的不同协议
6. 从优化轨迹到验证指标

**概念先修：** B.04；M.04；M.07。

**实操与交付：** 先复算三路首步，再在同一MLP和切分上给各方法相同调参次数；用验证选配置，输出种子、失败、读取量、耗时与留出指标。

**本章验收：** 能说明同学习率不等于公平方法比较；不将固定轮转称为随机无偏采样。

**重点论文：** [Adam: A Method for Stochastic Optimization](https://arxiv.org/abs/1412.6980)（简述）。

**深入阅读/进一步实操：** [D2L 第 12 章：优化算法](https://d2l.ai/chapter_optimization/index.html)。

### B.06 初始化与梯度稳定性〔深化〕

现有入口：[课程页面](../../initialization-gradients.html)。

**审阅与改造判断：** 已有Xavier/He、逐层激活/梯度统计及全局裁剪；补方差传播推导的独立近似假设和真实MLP hook诊断，不把裁剪视为饱和修复。

**小节：**

1. 前向激活与反向梯度的不同量
2. 对称性、零初始化和随机尺度
3. Xavier/He的方差传播条件
4. 层深、激活饱和及梯度范数
5. 全局norm裁剪与优化器更新
6. 真实网络hook和故障定位

**概念先修：** B.04；M.05；M.07。

**实操与交付：** 给MLP逐层记录激活、梯度与更新/参数比例；对照三种初始化和裁剪设置，提交诊断图及一条由观测支持的修复路径。

**本章验收：** 能解释fan与激活假设；分开观察梯度、更新量和损失。

**重点论文：** [Understanding the difficulty of training deep feedforward neural networks](https://proceedings.mlr.press/v9/glorot10a.html)（简述）；[Delving Deep into Rectifiers](https://arxiv.org/abs/1502.01852)（简述）。

**深入阅读/进一步实操：** [D2L 多层感知机](https://d2l.ai/chapter_multilayer-perceptrons/mlp.html)。

### B.07 归一化与残差〔深化〕

现有入口：[课程页面](../../normalization-residuals.html)。

**审阅与改造判断：** 已有BN/LN轴、running variance及残差两路真实梯度；补高维张量和Pre/Post-LN桥接，保留恒等通路仍可能抵消的反例与原论文范围。

**小节：**

1. 数据标准化与激活归一化
2. BN的批统计、运行状态和模式
3. LN的特征轴及仿射参数
4. 残差恒等/投影通路与反传
5. 深层网络及Pre/Post-LN接口
6. 框架状态和小批失败对照

**概念先修：** B.03；B.04；B.06；M.05。

**实操与交付：** 用同一输入比较BN/LN的训练与评估输出；复算残差两路梯度并改变批组成，提交统计量表、状态变化记录和一处轴错误诊断。

**本章验收：** 能准确标出归约轴和状态更新；不以跳连存在保证梯度非零。

**重点论文：** [Batch Normalization](https://arxiv.org/abs/1502.03167)（简述）；[Deep Residual Learning for Image Recognition](https://arxiv.org/abs/1512.03385)（简述）。

**深入阅读/进一步实操：** [PyTorch 自动微分教程](https://docs.pytorch.org/tutorials/beginner/basics/autogradqs_tutorial.html)。

### B.08 深度网络的泛化〔深化〕

现有入口：[课程页面](../../deep-generalization.html)。

**审阅与改造判断：** 已有Dropout、Adam+L2/AdamW、早停与完整内存状态恢复；补参数组、真实文件checkpoint和新进程续训，避免误称AdamW是新增概念。

**小节：**

1. Dropout缩放、随机流与评估模式
2. L2惩罚和解耦权重衰减
3. AdamW参数组、学习率与衰减预算
4. 早停、最佳模型及验证选择
5. 权重、优化器、调度器与RNG恢复
6. 泛化消融与收益边界

**概念先修：** A.07；B.04；B.05；B.07。

**实操与交付：** 对同一MLP做Dropout与AdamW消融；比较仅恢复权重和完整状态的新进程续训，提交checkpoint清单、下一步差异及独立评价表。

**本章验收：** 能手算Adam+L2与AdamW差异；恢复后追踪随机流、进度和累计预算。

**重点论文：** [Dropout: A Simple Way to Prevent Neural Networks from Overfitting](https://jmlr.org/papers/v15/srivastava14a.html)（简述）；[Decoupled Weight Decay Regularization](https://arxiv.org/abs/1711.05101)（简述）。

**深入阅读/进一步实操：** [PyTorch 2.9 可复现性边界](https://docs.pytorch.org/docs/2.9/notes/randomness.html)。

### B.09 Embedding 与表示学习〔深化〕

现有入口：[课程页面](../../embeddings-representation.html)。

**审阅与改造判断：** 已有Embedding查表、共享行梯度、二选一对比目标和语义/行为区别；补编码器迁移、负例与温度作用，不把当前查表实验称为SimCLR。

**小节：**

1. ID、one-hot与Embedding参数表
2. 点积、余弦、范数与坐标不唯一
3. 共享索引的梯度累加
4. 正负例、温度与对比目标
5. 静态向量、编码器与上下文表示
6. 表示评价和新ID泛化

**概念先修：** B.03；B.04；A.05；M.02。

**实操与交付：** 将固定三元组查表训练迁移PyTorch；对照重复ID梯度与邻居变化，单独建立未见ID任务，提交行为/语义评价和不能外推的结论。

**本章验收：** 能将相似性追溯到数据和目标；区分新边与新ID泛化。

**重点论文：** [A Simple Framework for Contrastive Learning of Visual Representations](https://proceedings.mlr.press/v119/chen20j.html)（简述）。

**深入阅读/进一步实操：** [D2L 多层感知机](https://d2l.ai/chapter_multilayer-perceptrons/mlp.html)。

### B.10 SGD、Momentum 与 Nesterov 动量〔新增〕

**审阅与改造判断：** B.05已有SGD与Momentum；新增承接其入口，完整解释随机估计、动量约定与NAG，原章内容不删。固定梯度手算与目标函数轨迹分开。

**小节：**

1. 随机梯度、全批与小批估计
2. 窄谷、噪声与动量递推
3. 指数平均和未归一化缓冲约定
4. NAG前瞻位置与框架等价形式
5. 相同批次、不同位置的梯度
6. 手写状态与框架单步对照

**概念先修：** B.05；M.04；M.07；M.13。

**实操与交付：** 先计算三步二维动量；在显式二次目标实现SGD/Momentum/NAG，各自在实际评估位置求导，交付状态表、轨迹及与框架约定的映射。

**本章验收：** 能解释NAG在哪里求梯度；不会把固定梯度序列当作真实训练轨迹。

**重点论文：** [On the importance of initialization and momentum in deep learning](https://proceedings.mlr.press/v28/sutskever13.html)（简述）。

**深入阅读/进一步实操：** [D2L 第 12 章：优化算法](https://d2l.ai/chapter_optimization/index.html)。

### B.11 自适应优化：AdaGrad、RMSProp 与 Adam〔新增〕

**审阅与改造判断：** B.05已有Adam基础但缺AdaGrad/RMSProp的推导链；新增逐坐标状态和自适应步长章，与B.08 AdamW衔接，不把二阶原始矩写成方差。

**小节：**

1. AdaGrad累计平方与稀疏坐标
2. RMSProp遗忘历史的指数平均
3. Adam的一二阶矩与偏差修正
4. ε位置、有效步长和数值稳定
5. Adam局限与AdamW连接
6. 同接口实现及公平搜索预算

**概念先修：** B.10；M.13；M.14。

**实操与交付：** 先冻结算法变体、初值和框架版本，手写AdaGrad/RMSProp/Adam并核对三步状态；使用稀疏及非平稳梯度解释步长变化，再按预先声明的主预算、候选数和配对种子比较小网络，交付全部状态与实验账本。

**本章验收：** 能写清初始累积量、是否centered/带动量/修正偏差以及ε位置；区分算法单因素与完整配方比较，不以稀疏机制例证明普遍优越。

**重点论文：** [Adaptive Subgradient Methods for Online Learning and Stochastic Optimization](https://jmlr.org/papers/v12/duchi11a.html)（简述）；[Adam: A Method for Stochastic Optimization](https://arxiv.org/abs/1412.6980)（简述）。

**深入阅读/进一步实操：** [D2L 第 12 章：优化算法](https://d2l.ai/chapter_optimization/index.html)。

### B.12 CNN、局部连接与视觉归纳偏置〔新增〕

**审阅与改造判断：** 现有B篇以MLP为主；新增CNN桥接局部连接、权重共享和视觉表示，为多模态输入铺路，范围限基本卷积与小分类器，不扩成完整视觉课程。 本章不强配论文。

**小节：**

1. 图像轴、通道与局部连接
2. 卷积/互相关、核与权重共享
3. padding、stride和输出形状
4. 感受野、池化与平移边界
5. CNN与MLP的参数和归纳偏置
6. 小图像任务与错误样本分析

**概念先修：** B.03；B.04；B.06；B.07。

**实操与交付：** 手算一个卷积窗口并与Conv2d对齐；在同一小图像切分比较CNN与MLP，提交shape/参数表、平移对照及错误样本分析。

**本章验收：** 能计算输出形状和参数量；区分局部共享、平移等变与严格不变。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [D2L 卷积神经网络](https://d2l.ai/chapter_convolutional-neural-networks/index.html)。

### B.13 RNN、LSTM 与序列建模基础〔新增〕

**审阅与改造判断：** 新增递归状态与门控序列模型桥接，解释历史信息如何压入状态及BPTT限制；衔接现有D篇Attention，不将RNN历史写成已被无条件淘汰。 本章不强配论文。

**小节：**

1. 序列输入、共享权重与隐藏状态
2. 展开计算图与BPTT
3. 长程梯度、截断与状态边界
4. LSTM/GRU门控和记忆通路
5. padding、变长序列与评估
6. 从状态瓶颈到Attention动机
7. 循环Seq2Seq、teacher forcing与Attention的固定状态瓶颈

**概念先修：** B.02；B.03；B.04；B.06；B.09。

**实操与交付：** 实现短序列RNN并与LSTM比较固定记忆任务；记录序列长度、梯度与准确率，检查批间隐藏状态重置，交付一份失败分析。 画出编码器末状态如何初始化解码器，分别标明训练与生成时前缀的来源。

**本章验收：** 能追踪跨时间梯度及状态生命周期；解释门控作用而不承诺无限记忆。 能用新增图解解释机制及其适用边界，不以模型名字或单项数值替代理解。

**重点论文：** [Sequence to Sequence Learning with Neural Networks](https://arxiv.org/abs/1409.3215v3)（简述）；[Learning to Forget: Continual Prediction with LSTM](https://sferics.idsia.ch/pub/juergen/FgGates-NC.pdf)（延伸）。

**深入阅读/进一步实操：** [D2L 循环神经网络](https://d2l.ai/chapter_recurrent-neural-networks/index.html)；[D2L LSTM](https://d2l.ai/chapter_recurrent-modern/lstm.html)。


**2026-10-31发展脉络与图解：** 新增循环Seq2Seq、固定状态接口与teacher forcing/生成双路径图；区分1997 LSTM与后来的forget gate配方。

**新增操作与理解验收：** 画出编码器末状态如何初始化解码器，分别标明训练与生成时前缀的来源。
### B.14 训练诊断、实验复现与完整恢复〔新增〕

**审阅与改造判断：** 已有B.04/B.06/B.08分散诊断；新增综合实践把数据、训练、数值和恢复串成一次可独立验收的任务，作为进入真实LLM训练前的检查站。 本章不强配论文。

**小节：**

1. 任务契约、数据快照与基线
2. 单batch过拟合和独立梯度核对
3. loss、梯度、更新与激活诊断
4. 不等微批、有效元素与累积
5. NaN、模式错误和错误标签定位
6. 完整checkpoint、复现与实验报告

**概念先修：** B.04；B.05；B.06；B.07；B.08；M.14。

**实操与交付：** 在提供的MLP故障包中独立定位标签错位、漏清梯度及恢复漏状态；交付修复补丁、最小复现、完整训练报告和新进程续训结果。

**本章验收：** 能从最后一个正确中间量定位错误；区分单元正确、训练成功和泛化有效。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [PyTorch 2.9 可复现性边界](https://docs.pytorch.org/docs/2.9/notes/randomness.html)；[PyTorch 训练循环](https://docs.pytorch.org/tutorials/beginner/basics/optimization_tutorial.html)。

## C · 推荐系统

### C.01 推荐任务与反馈：先定义一次推荐〔保留〕

现有入口：[课程页面](../../recommendation-feedback.html)。

**审阅与改造判断：** 已实现曝光日志去重、请求绑定、成熟窗口和冲突隔离；保留机制底座，补从原始文件构建样本的练习与延迟到达说明，不把未曝光补为负例。

**小节：**

1. 请求、用户、物品与链路
2. 显式反馈与隐式代理目标
3. 曝光实例键、去重和错误关联
4. 标签窗口、成熟与迟到日志
5. 样本契约与目标、约束

**概念先修：** A.02；基本集合和比例。

**实操与交付：** 将一份小型事件文件转成曝光样本表，输出去重/隔离原因和成熟标签；用未知、等待、成熟负例三类记录解释分母。

**本章验收：** 能追溯一个标签的原始事件；故障记录不进入错误请求，等待项不补零。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Google 推荐系统课程](https://developers.google.com/machine-learning/recommendation/overview)。

### C.02 推荐实验协议：切分、候选和完整分母〔深化〕

现有入口：[课程页面](../../recommendation-evaluation.html)。

**审阅与改造判断：** 已有时间/用户切分、采样候选、Recall/NDCG及零正例口径；需显式连接F.02的完整任务分母，区分候选内质量与端到端召回，并形成可运行协议文件。

**小节：**

1. 时间、用户与留出切分的不同问题
2. 事件时刻、可见时刻与训练冻结
3. 全目录、采样与召回候选协议
4. Recall、NDCG逐查询手算
5. 零正例、宏平均与完整任务分母
6. 冻结协议与泄漏诊断

**概念先修：** C.01；A.02；M.12概念层。

**实操与交付：** 制作protocol.json与逐查询指标表；同一排序器分别用全目录和采样候选评价，插入未来日志与缺失正例，指出不可比较的数字。

**本章验收：** 能同时报告全集与计分分母，解释候选内NDCG不能替代端到端质量。

**重点论文：** [On Sampled Metrics for Item Recommendation](https://research.google/pubs/on-sampled-metrics-for-item-recommendation/)（简述）；[A Critical Study on Data Leakage in Recommender System Offline Evaluation](https://arxiv.org/abs/2010.11060v4)（简述）。

**深入阅读/进一步实操：** [scikit-learn ndcg_score](https://scikit-learn.org/stable/modules/generated/sklearn.metrics.ndcg_score.html)。

### C.03 非个性化与内容基线：先把简单方法做对〔保留〕

现有入口：[课程页面](../../recommendation-baselines.html)。

**审阅与改造判断：** 已真实计算全期/近期计数、去重画像和余弦，并处理新用户与零向量；保留全部内容，增加可配置脚本和同协议基线报告，强调seen过滤不等于个性化评分。

**小节：**

1. 冻结可用事件与物品目录
2. 全期热门与近期热门
3. 人工属性、画像均值与余弦
4. seen过滤与重复消费任务
5. 新用户、新物品与零向量回退

**概念先修：** C.01；C.02；M.02。

**实操与交付：** 实现热门、近期热门和内容均值三个基线；记录统计窗口、过滤策略与回退原因，在固定查询集上分别报告冷启动结果。

**本章验收：** 新用户与零向量有明确回退；只改变窗口不会暗改其他条件。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Google 推荐系统课程](https://developers.google.com/machine-learning/recommendation/overview)。

### C.04 邻域协同过滤：从共同交互到推荐证据〔保留〕

现有入口：[课程页面](../../collaborative-filtering.html)。

**审阅与改造判断：** 已有UserCF/ItemCF、完整相似图、邻居截断与无支持状态；重点补稀疏实现和用户历史过滤顺序练习，保留未定义与零支持的区别。

**小节：**

1. 二元交互矩阵与观测含义
2. 余弦、共同次数与活跃度
3. 完整图选邻居再聚合
4. UserCF与ItemCF计算路径
5. 稀疏性、热门与冷启动边界

**概念先修：** C.01；C.02；M.02；M.03。

**实操与交付：** 在同一小矩阵写两种协同过滤并手算一例；构造先按用户历史裁图的错误版本，展示邻域分母改变造成的差异。

**本章验收：** 能复算邻居集合、分子分母；无邻居和零分不会混成不喜欢。

**重点论文：** [Item-based Collaborative Filtering Recommendation Algorithms](https://ra.ethz.ch/cdstore/www10/papers/519/sdm2.html)（简述）。

**深入阅读/进一步实操：** [Surprise：k-NN inspired algorithms](https://surprise.readthedocs.io/en/stable/knn_inspired.html)。

### C.05 矩阵分解：从点积到真实参数更新〔深化〕

现有入口：[课程页面](../../matrix-factorization.html)。

**审阅与改造判断：** 已有二维因子真实梯度、同步更新、留出与零初始化失败；深化为PyTorch数值对照和小数据实验，显式评分与隐式加权目标分开，不能把未观测条目当零星评分。

**小节：**

1. 潜在因子、形状与可识别性直觉
2. 观测掩码、误差与正则
3. 解析梯度和同步参数更新
4. 显式评分与隐式置信目标
5. 初始化、留出与过拟合
6. 小实现与数值对照

**概念先修：** C.04；A.01；B.02；M.03。

**实操与交付：** 复刻现有一步更新并与自动微分对齐，再在固定切分数据上训练；保存参数、loss与留出指标，加入零初始化和遗漏mask故障。

**本章验收：** 解析与自动微分梯度在容差内一致；训练下降不被误报为泛化改善。

**重点论文：** [Collaborative Filtering for Implicit Feedback Datasets](https://yifanhu.net/PUB/cf.pdf)（简述）。

**深入阅读/进一步实操：** [Google：Matrix factorization](https://developers.google.com/machine-learning/recommendation/collaborative/matrix)。

### C.06 推荐目标与负采样：采样也定义了任务〔深化〕

现有入口：[课程页面](../../recommendation-objectives.html)。

**审阅与改造判断：** 已有五个独立分数的BCE/BPR/listwise真实更新与同采样序列对照；补接共享MF参数及采样概率账本，避免把独立logit优化称为通用推荐模型。

**小节：**

1. 正例、未知项与假负例
2. Pointwise、pairwise、listwise归约
3. BPR手算与稳定数值
4. 均匀、热门及无放回采样
5. 采样偏移与校正适用条件
6. 共享模型上的目标消融

**概念先修：** C.05；A.05；M.06；M.09。

**实操与交付：** 把三种目标接入同一MF模型；冻结训练监督、采样序列和评价全集，比较梯度、损失与排序指标，并记录假负例诊断。

**本章验收：** 能解释三种loss的分母和更新对象；不直接比较不同目标的loss绝对值。

**重点论文：** [BPR: Bayesian Personalized Ranking from Implicit Feedback](https://arxiv.org/abs/1205.2618)（简述）。

**深入阅读/进一步实操：** [PyTorch BCEWithLogitsLoss](https://docs.pytorch.org/docs/stable/generated/torch.nn.BCEWithLogitsLoss.html)。

### C.07 双塔召回与索引：模型误差和近似误差〔深化〕

现有入口：[课程页面](../../two-tower-retrieval.html)。

**审阅与改造判断：** 已有共享线性塔真实训练、分区检索和索引版本守卫；保留小算例，补真实向量索引对照及离线建库/在线查询生命周期，不把教学扫描数当延迟。

**小节：**

1. ID查表与特征编码器
2. 双塔训练目标与共享参数
3. 点积、余弦和归一化
4. 精确搜索与近似检索
5. 索引版本、新物品与重建
6. 召回质量、延迟与资源测量

**概念先修：** C.06；B.03；B.09；M.03。

**实操与交付：** 训练一个小双塔并构建精确索引和可选ANN索引；固定查询集测近似召回与实际时延，更新参数后验证旧索引失效。

**本章验收：** 分别定位表示质量和近似搜索损失；模型、目录、索引身份一致。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [TensorFlow Recommenders：Basic retrieval](https://www.tensorflow.org/recommenders/examples/basic_retrieval)；[Faiss：Faster search](https://github.com/facebookresearch/faiss/wiki/Faster-search)。

### C.08 排序与特征交互：LR、FM及深度扩展〔深化〕

现有入口：[课程页面](../../ranking-feature-interactions.html)。

**审阅与改造判断：** 现有LR/FM为固定权重真实前向，DeepFM/DCN是结构讲解；补一次FM梯度更新与统一曝光训练实验，明确推演、训练、效果三层证据。

**小节：**

1. 请求与候选的特征契约
2. LR logit与概率校准边界
3. FM二阶展开与高效恒等式
4. 一次训练更新与参数共享
5. DeepFM和DCN的表达差异
6. 同候选排序实验

**概念先修：** C.06；C.07；B.03；B.09。

**实操与交付：** 实现LR与FM并核对显式交叉和高效计算；在同曝光样本与候选集训练，记录消融、参数量及校准缺口，深模型作为扩展。

**本章验收：** 能解释一个交叉项贡献并复算；召回漏项不会被归因于排序网络。

**重点论文：** [Factorization Machines](https://www.ismll.uni-hildesheim.de/pub/pdfs/Rendle2010FM.pdf)（简述）；[DeepFM](https://arxiv.org/abs/1703.04247)（延伸）。

**深入阅读/进一步实操：** [libFM 作者项目](https://libfm.org/)。

### C.09 兴趣与序列推荐：池化、DIN和SASRec〔深化〕

现有入口：[课程页面](../../sequence-recommendation.html)。

**审阅与改造判断：** 现有固定向量聚合、候选条件注意力与因果mask可复算，但没有训练DIN/SASRec；补序列样本构建、padding/loss排除和轻量SASRec训练对照。

**小节：**

1. 历史窗口与序列监督
2. 均值和近期加权的假设
3. 候选条件兴趣与DIN
4. 因果自注意力与SASRec
5. 位置、padding及标签对齐
6. 顺序扰动与未来泄漏实验

**概念先修：** C.08；D.05；D.06；D.07；D.12。

**实操与交付：** 构造时间合法的下一物品样本，训练均值基线与轻量序列模型；扰动历史顺序、插入padding、改变未来物品，核查可见性与指标。

**本章验收：** 能区分候选条件查询与历史自注意力；未来输入不能改变过去有效位置。

**重点论文：** [Self-Attentive Sequential Recommendation](https://arxiv.org/abs/1808.09781)（简述）；[Deep Interest Network for Click-Through Rate Prediction](https://arxiv.org/abs/1706.06978)（简述）。

**深入阅读/进一步实操：** [Google 推荐系统课程](https://developers.google.com/machine-learning/recommendation/overview)。

### C.10 多目标与重排：列表价值和硬约束〔保留〕

现有入口：[课程页面](../../multi-objective-reranking.html)。

**审阅与改造判断：** 已有逐项MMR、硬约束、列表指标与小规模穷举；保留全部机制，补目标单位和贪心反例作业，不把人工效用或Pareto前沿当线上收益。

**小节：**

1. 分数尺度、单位与目标归一化
2. 单项效用与列表依赖
3. MMR逐项选择
4. 硬约束、短列表与不可行
5. 多样性、覆盖与Pareto
6. 贪心和穷举反例

**概念先修：** C.08；C.02；基本集合运算。

**实操与交付：** 为固定候选写MMR与小规模穷举对照，输出每轮选择依据、约束证书和收益损失表；构造贪心非最优及无法填满列表的例子。

**本章验收：** 能证明列表满足硬约束；用同一目标比较贪心和最优而不偷换效用。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Google：Re-ranking](https://developers.google.com/machine-learning/recommendation/dnn/re-ranking)。

### C.11 反馈偏差、探索与线上评估〔深化〕

现有入口：[课程页面](../../feedback-exploration.html)。

**审阅与改造判断：** 已有公开概率位置模拟、两臂探索、IPS及A/B；补支持集、倾向概率和方差诊断，按任务分开三套模拟，线上实验只规划不执行真实流量。

**小节：**

1. 曝光与位置选择机制
2. 探索、利用与反馈回路
3. 日志倾向概率和支持集
4. IPS、方差与截断偏差
5. 随机化单位、主指标和护栏
6. 重复模拟与结论边界

**概念先修：** C.02；C.10；M.06；M.07；M.12。

**实操与交付：** 生成可审查的bandit日志，比较已知真值、朴素均值和IPS；构造零支持及高方差例子，再写一份含停止规则的A/B协议。

**本章验收：** 能说明IPS成立所需条件；日志不支持的策略不能凭空估计。

**重点论文：** [Unbiased Learning-to-Rank with Biased Feedback](https://arxiv.org/abs/1608.04468)（简述）；[Counterfactual Risk Minimization](https://arxiv.org/abs/1502.02362)（延伸）。

**深入阅读/进一步实操：** [Vowpal Wabbit：Contextual bandits](https://vowpalwabbit.org/docs/vowpal_wabbit/python/latest/tutorials/python_Contextual_bandits_and_Vowpal_Wabbit.html)。

## D · LLM 原理

### D.01 从 NLP 到语言模型〔保留〕

现有入口：[课程页面](../../llm-introduction.html)。

**审阅与改造判断：** 已有任务匹配、三句语料及参数/上下文/外部记忆辨析；保留问题驱动顺序，补同一任务贯穿后续数据、训练、推理、评估的导航与可跳过诊断。

**小节：**

1. 从分类、抽取、检索、生成定义任务
2. NLP发展脉络：统计NLP、NNLM、ELMo、ULMFiT、GPT、BERT、T5
3. 词袋到二元组：交换词序观察信息丢失
4. LM、预训练、LLM与对话模型的不同分类轴
5. 参数、上下文、临时缓存与外部系统
6. 三句自监督语料、贯穿任务地图与学习路线

**概念先修：** 无；会使用浏览器。

**实操与交付：** 为通知问答画输入、输出、数据与评价表，标出模型、检索和存储职责；提交两个“记住了”反例及后续学习路线。 先交换猫与狗，再解释词袋为何无法区分；把ELMo/BERT/T5按表示、目标、迁移分开，沿图选择后续课程。

**本章验收：** 面对一个新应用，能先定义任务与评测，准确指出输入变化、状态变化和参数更新。 能用新增图解解释机制及其适用边界，不以模型名字或单项数值替代理解。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Stanford CS336 课程与作业](https://cs336.stanford.edu/spring2025/)；[Jurafsky与Martin：N-gram语言模型](https://web.stanford.edu/~jurafsky/slp3/3.pdf)。


**2026-10-31发展脉络与图解：** 以规则/统计NLP、共享表示、序列建模、上下文预训练和规模/适配串联发展脉络；早期NNLM只作概述，词袋/二元组交换实验显示信息保留差异。

**新增操作与理解验收：** 先交换猫与狗，再解释词袋为何无法区分；把ELMo/BERT/T5按表示、目标、迁移分开，沿图选择后续课程。
### D.02 语言建模、概率与困惑度〔保留〕

现有入口：[课程页面](../../language-model-probability.html)。

**审阅与改造判断：** 已有unigram/bigram真实计数、零概率/未定义区分及NLL/PPL手算；补与神经语言模型共享的评分接口和跨分词器比较的反例练习。

**小节：**

1. 从BOS/EOS与固定词表构建计数模型
2. 概率链与序列对数似然
3. 零概率、未见上下文和加性平滑
4. 交叉熵、有效目标数与PPL
5. 同语料不同分词的比较边界

**概念先修：** D.01；A.05（Softmax按需回补）。

**实操与交付：** 手算一条含EOS序列，再改变语料、平滑与EOS计分规则核对每步；产出计数表、概率路径和明确分母的评分报告。

**本章验收：** 独立计算NLL/PPL，说明零概率与未定义的区别，并拒绝不满足同口径的PPL排名。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Jurafsky与Martin：N-gram语言模型](https://web.stanford.edu/~jurafsky/slp3/3.pdf)。

### D.03 Tokenizer：把文字变成模型的输入〔深化〕

现有入口：[课程页面](../../tokenizer.html)。

**审阅与改造判断：** 已有码点级BPE训练、重叠计数、encode/decode、词表错配和截断；深化真实字节BPE/规范化差别，补分词器产物与模型接口共同版本化。

**小节：**

1. 码点、字素、UTF-8字节与Token的长度
2. 逐轮BPE计数、并列规则与编码顺序
3. 字节起点、特殊Token与规范化
4. 论文导读：子词BPE及SentencePiece的不同职责
5. 词表、merge规则、模型Embedding的一致性
6. 中文与emoji往返、截断和模板边界实验

**概念先修：** D.02。

**实操与交付：** 保留两轮手算；另用固定版本Tokenizer编码中英文、emoji与空白，保存词表及配置，提交往返检查、未知字符和错词表诊断。

**本章验收：** 可复算合并与编码，识别训练分词器和调用分词器，解释ID兼容为何不能只查词表长度。

**重点论文：** [Neural Machine Translation of Rare Words with Subword Units](https://aclanthology.org/P16-1162/)（简述）；[SentencePiece](https://aclanthology.org/D18-2012/)（延伸）。

**深入阅读/进一步实操：** [Hugging Face BPE教程](https://huggingface.co/learn/llm-course/chapter6/5)；[SentencePiece官方实现](https://github.com/google/sentencepiece)。

### D.04 从词袋到上下文表示〔深化〕

现有入口：[课程页面](../../text-representations.html)。

**审阅与改造判断：** 已有词袋、查表、余弦和双语境人工均值混合；后者明确非Attention。补可训练Embedding的小任务和真实隐藏状态探针，避免以构造坐标证明语义能力。

**小节：**

1. one-hot、词袋与顺序信息丢失
2. 论文导读：CBOW、Skip-gram的训练信号
3. Embedding查表、参数共享与梯度累积
4. 点积、余弦与零向量边界
5. 人工混合到真实上下文表示的迁移
6. Bengio NNLM概述、ELMo双向LM与上下文层混合

**概念先修：** D.03；B.09（表示学习按需回补）。

**实操与交付：** 手算查表与相似度，构造同词双语境；在后续小Decoder中导出同ID的输入向量和两层隐藏状态，形成参数/激活对照表。 沿图追踪共享Embedding、两个独立LM方向和下游层混合；不把图示当成ELMo训练实验。

**本章验收：** 能解释同一Embedding参数为何生成不同隐藏状态，且不把投影距离或人工坐标直接当语义证据。 能用新增图解解释机制及其适用边界，不以模型名字或单项数值替代理解。

**重点论文：** [Efficient Estimation of Word Representations in Vector Space](https://arxiv.org/abs/1301.3781)（简述）；[A Neural Probabilistic Language Model](https://jmlr.org/papers/v3/bengio03a.html)（简述）；[Deep Contextualized Word Representations](https://aclanthology.org/N18-1202/)（简述）。

**深入阅读/进一步实操：** [PyTorch Embedding](https://docs.pytorch.org/docs/stable/generated/torch.nn.Embedding.html)。


**2026-10-31发展脉络与图解：** 补Bengio固定窗口NNLM概述与ELMo双向语言模型/层混合架构图，保留原词向量与CPU表示探针。

**新增操作与理解验收：** 沿图追踪共享Embedding、两个独立LM方向和下游层混合；不把图示当成ELMo训练实验。
### D.05 一次 Attention 到底算了什么〔深化〕

现有入口：[课程页面](../../attention.html)。

**审阅与改造判断：** 已有3×2真实QK/缩放/逐行Softmax/AV与干预，缩放假设和解释性边界清楚；增加梯度流、非方形形状和手写/框架数值对照。

**小节：**

1. Q/K/V由输入投影产生：参数与激活
2. 点积尺度与除以平方根dk的假设
3. 稳定Softmax及Key轴归一化
4. AV汇总与Q/K/V单因素干预
5. 论文机制小节：scaled dot-product attention
6. 手算、矩阵实现与梯度探针
7. Bahdanau加性Attention：解码步、遮挡与来源读取路径

**概念先修：** D.04；A.05；M.03。

**实操与交付：** 手算一行Attention，用非对称Q/K/V验证逐行归一化和输出形状，再用小PyTorch脚本核对前向与一项数值梯度，提交误差表。 改变给定状态、遮挡槽位，观察线宽和上下文；解释加性与缩放点积的差别及固定摘要对照边界。

**本章验收：** 能从输入追踪到输出并定位Softmax轴错误，说明高注意力权重不等于因果解释。 能用新增图解解释机制及其适用边界，不以模型名字或单项数值替代理解。

**重点论文：** [Attention Is All You Need：§3.2](https://arxiv.org/abs/1706.03762)（简述）；[Attention is not Explanation](https://aclanthology.org/N19-1357/)（延伸）；[Neural Machine Translation by Jointly Learning to Align and Translate](https://arxiv.org/html/1409.0473v7)（简述）。

**深入阅读/进一步实操：** [PyTorch scaled_dot_product_attention](https://docs.pytorch.org/docs/stable/generated/torch.nn.functional.scaled_dot_product_attention.html)。


**2026-10-31发展脉络与图解：** 新增Bahdanau加性Attention数值路径图：切换解码步、已编码来源遮挡与固定摘要代理，实时重算权重和上下文。

**新增操作与理解验收：** 改变给定状态、遮挡槽位，观察线宽和上下文；解释加性与缩放点积的差别及固定摘要对照边界。
### D.06 多头、自注意力与交叉注意力〔深化〕

现有入口：[课程页面](../../multi-head-attention.html)。

**审阅与改造判断：** 已有双头真实投影、拼接/输出投影及非方形cross-attention；补合并投影与reshape/transpose完整对应，统一轴标签并用不对称输入暴露错误。

**小节：**

1. Self与cross的Q/K/V来源
2. 每头独立投影、归一化与读取
3. 拼接沿特征轴、WO再混合
4. B/T/H/d四轴与合并投影实现
5. 论文图解：多头为何不是硬切原Embedding
6. 非方形cross-attention与轴顺序排错

**概念先修：** D.05；B.03；M.03。

**实操与交付：** 用两个头手算输出，再以不同Query/Key长度核对形状；在PyTorch对照逐头和合并投影，提交一个漏transpose的失败用例。

**本章验收：** 能画清自/交叉与单/多头两条分类轴，正确实现拼接、转置与输出投影。

**重点论文：** [Attention Is All You Need：§3.2.2–3.2.3](https://arxiv.org/abs/1706.03762)（简述）。

**深入阅读/进一步实操：** [PyTorch MultiheadAttention](https://docs.pytorch.org/docs/stable/generated/torch.nn.MultiheadAttention.html)。

### D.07 Mask：哪些位置可以看到哪些信息〔深化〕

现有入口：[课程页面](../../attention-masks.html)。

**审阅与改造判断：** 已有因果干预、padding行列、loss mask及全屏蔽行策略；补真实框架布尔语义对照、packing文档隔离和cache扩展时非方形mask。

**小节：**

1. 未来泄漏与因果可见性矩阵
2. 加性mask、布尔mask与Softmax位置
3. Padding Key、Query和label分别处理
4. Attention mask与loss mask的组合
5. 增量/分块decode及文档边界
6. 接口差异、全屏蔽行与干预测试；loss细节在D.12回访

**概念先修：** D.06。

**实操与交付：** 改变未来Token并对比过去输出；构造变长batch、全屏蔽行和两文档packing，记录接口True含义、有效标签数及预期不变量。

**本章验收：** 能分别修复读取泄漏与监督错误，并证明正常有效前缀不受未来内容干预。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [PyTorch scaled_dot_product_attention](https://docs.pytorch.org/docs/stable/generated/torch.nn.functional.scaled_dot_product_attention.html)；[Transformers padding与truncation](https://huggingface.co/docs/transformers/main/en/pad_truncation)。

### D.08 模型如何知道顺序：位置编码与 RoPE〔深化〕

现有入口：[课程页面](../../positional-encoding.html)。

**审阅与改造判断：** 已有正弦位置、二维旋转、多频率说明和相对位移推导；补多维配对约定与缓存位置对齐，将长上下文扩展效果交给H.05评估。

**小节：**

1. 无位置机制下的排列关系
2. 学习式与正弦绝对位置编码
3. 二维旋转、范数与点积手算
4. 论文导读：RoPE相对位移推导
5. 多频率、配对约定与实现对应
6. 缓存position及长长度边界

**概念先修：** D.05；D.07；M.01。

**实操与交付：** 由二维扩展到四维RoPE，检查共同平移与范数不变，再注入配对错位、缓存位置重置错误；提交公式、代码输出和容差说明。

**本章验收：** 能推导相对位移来自哪里，区分坐标可计算、缓存一致和长上下文质量三个结论。

**重点论文：** [RoFormer: Enhanced Transformer with Rotary Position Embedding](https://arxiv.org/abs/2104.09864)（简述）。

**深入阅读/进一步实操：** [Transformers RoPE实现（固定版本）](https://github.com/huggingface/transformers/blob/v4.44.2/src/transformers/modeling_rope_utils.py)。

### D.P1 论文插页：Attention Is All You Need〔新增〕

插入位置：D.08 之后、D.09 之前；属于 D 篇，不建立论文篇。

**审阅与改造判断：** 集中精读原始 Encoder–Decoder Transformer，补原始结构与本站 Pre-Norm Decoder-only 的区别。

**小节：**

1. RNN/CNN 的序列建模背景与论文提出的问题
2. 原图：Encoder、Decoder、self/cross-attention 与 Post-Norm
3. 缩放点积、多头和位置编码的证据链
4. teacher forcing、训练设置、结果表与消融的读法
5. 后续 Decoder、RoPE、RMSNorm、GQA 的改变和未解决问题

**概念先修：** D.05；D.06；D.07；D.08；B.07。

**实操与交付：** 重绘原论文模型图并走通一组源/目标序列，标出三个 mask 与 shape；写一页原始结构到 D.09 的差异说明。

**本章验收：** 能解释cross-attention的Q/K/V、原论文Post-Norm及输入/目标索引；识别参考实现的Pre-Norm改动，不混用数值契约。

**重点论文：** [Attention Is All You Need](https://arxiv.org/abs/1706.03762)（精读）。

**深入阅读/进一步实操：** [Annotated Transformer：模块实现参考；其代码采用Pre-Norm变体](https://nlp.seas.harvard.edu/annotated-transformer/)。

### D.09 拼起一个教学 Decoder：从 ID 到概率〔深化〕

现有入口：[课程页面](../../transformer-decoder.html)。

**审阅与改造判断：** 现有212参数单层单头Pre-Norm Decoder真实前向及未来泄漏反例，明确非原始完整Transformer。保留数值主线，承接D.P1原论文精读，补多层多头迁移和逐模块设计依据。

**小节：**

1. 承接D.P1：原始Encoder–Decoder与本章Decoder-only差异
2. 固定词表、Embedding、位置与模型配置
3. Pre-Norm Attention、残差、FFN与最终Norm
4. 隐藏状态、词表头、权重共享及logits
5. 212参数全流程逐节点追踪与未来泄漏反例
6. 从一层一头迁移到多层多头及E.15实现契约

**概念先修：** D.05；D.06；D.07；D.08；B.07；D.P1。

**实操与交付：** 承接D.P1的原论文总图，补绘本站Decoder带形状的图；手算一个输出节点并核对212参数账本，提交结构差异清单、未来泄漏对照及多层迁移规格。

**本章验收：** 能解释每个模块输入输出及其必要性，独立核对参数和因果性，准确说明本章变体与原始Transformer区别。

**重点论文：** [Attention Is All You Need](https://arxiv.org/abs/1706.03762)（简述）。

**深入阅读/进一步实操：** [Harvard NLP Annotated Transformer](https://github.com/harvardnlp/annotated-transformer)。

### D.10 BERT、T5、GPT：三类架构怎样选〔深化〕

现有入口：[课程页面](../../model-families.html)。

**审阅与改造判断：** 已有BERT/T5/GPT输入、可见性、监督位置对照，含BERT 80/10/10和T5哨兵边界；深化任务选择证据，补实际配置读取及相同原文的三目标构造。

**小节：**

1. 架构、预训练目标、下游任务三轴
2. 论文导读：BERT的MLM与历史NSP
3. 论文导读：T5片段破坏与Encoder–Decoder
4. GPT因果目标与Decoder-only
5. 同一原文的三套输入、mask、labels
6. 任务选择、成本与不可由架构直接推断的能力
7. ELMo/ULMFiT/GPT/BERT/T5的预训练迁移与架构图

**概念先修：** D.07；D.09；D.12（标签回补）。

**实操与交付：** 将一段文本转成MLM、span corruption、causal LM三份数组并验证监督目标；为分类、翻译、续写写选型卡，指出需要实测的能力。 对照冻结特征、逐步解冻与全模型微调；解释ELMo双向拼接与BERT层内双向交互的差别。

**本章验收：** 不凭型号选模型，能从信息可见性、目标和任务证据解释选择，并构造无泄漏标签。 能用新增图解解释机制及其适用边界，不以模型名字或单项数值替代理解。

**重点论文：** [BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding](https://arxiv.org/abs/1810.04805)（简述）；[Exploring the Limits of Transfer Learning with a Unified Text-to-Text Transformer](https://jmlr.org/papers/v21/20-074.html)（简述）；[Deep Contextualized Word Representations](https://aclanthology.org/N18-1202/)（简述）；[Universal Language Model Fine-tuning for Text Classification](https://aclanthology.org/P18-1031/)（简述）；[Improving Language Understanding by Generative Pre-Training](https://cdn.openai.com/research-covers/language-unsupervised/language_understanding_paper.pdf)（简述）。

**深入阅读/进一步实操：** [Hugging Face 模型类型](https://huggingface.co/learn/llm-course/chapter1/4)。


**2026-10-31发展脉络与图解：** 把ELMo、ULMFiT、GPT、BERT、T5放在预训练目标、信息可见性、任务接口和下游更新范围四轴比较。

**新增操作与理解验收：** 对照冻结特征、逐步解冻与全模型微调；解释ELMo双向拼接与BERT层内双向交互的差别。
### D.11 现代 Decoder 的结构细节〔深化〕

现有入口：[课程页面](../../modern-decoder-details.html)。

**审阅与改造判断：** 已有固定LLaMA版本配置、LN/RMSNorm、激活/SwiGLU、Pre/Post-Norm真实子块及预算反例；补将子块装回完整Decoder和同参数预算对照，结构扩展图交I篇。

**小节：**

1. 现代Decoder局部改动地图及配置字段示例；完整配置账本转I.02
2. LN/RMSNorm统计量与数值边界
3. ReLU/GELU/SiLU到SwiGLU两支路
4. Pre/Post-Norm与残差梯度连接
5. 论文导读：RMSNorm和GLU变体的动机与消融
6. 完整Decoder替换与参数/FLOPs公平预算

**概念先修：** D.09；B.07。

**实操先修与回访：** 0.03；局部数值练习可先做；完整Decoder替换实验在E.15完成后回访。

**实操与交付：** 核对Norm和三矩阵FFN，再在E.15同一Decoder逐项替换；提交形状、参数、梯度及固定预算留出对照，避免把结构变化当无损权重转换。

**本章验收：** 能解释每项替换改了什么计算和参数，以同预算实验判断取舍并陈述证据范围。

**重点论文：** [Root Mean Square Layer Normalization](https://arxiv.org/abs/1910.07467)（简述）；[GLU Variants Improve Transformer](https://arxiv.org/abs/2002.05202)（简述）。

**深入阅读/进一步实操：** [LLaMA v1官方模型实现](https://github.com/meta-llama/llama/blob/llama_v1/llama/model.py)。

### D.12 语言模型的一次训练〔深化〕

现有入口：[课程页面](../../language-model-training.html)。

**审阅与改造判断：** 已有真实前向与24参数LM head更新、双shift故障、有效Token归约；深化完整梯度路径的桥接和与框架loss对照，不误写成现有全模型训练。

**小节：**

1. 从原文构造只shift一次的输入与目标
2. Teacher forcing与自回归生成
3. Padding/EOS/ignore index及有效Token分母
4. Softmax交叉熵到LM head梯度
5. 冻结底座更新与全模型反传的差别
6. 手写损失和框架损失逐位置对账
7. 标签对齐、概率分布与head-only梯度更新路径图

**概念先修：** D.02；D.07；D.09；B.02。

**实操与交付：** 对变长两样本手算有效loss与一项head更新；用框架验证未shift、重复shift和EOS被误删三种故障，提交对齐表与更新前后差值。 推进真实训练步骤，指出本步参与损失的目标、可更新参数与更新前/后的账本；数值表作为核对。

**本章验收：** 能独立定位标签错位、分母错误与训练范围差别；说明当前实验只更新head。 能用新增图解解释机制及其适用边界，不以模型名字或单项数值替代理解。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [PyTorch CrossEntropyLoss](https://docs.pytorch.org/docs/stable/generated/torch.nn.CrossEntropyLoss.html)；[Transformers GPT2 forward契约](https://huggingface.co/docs/transformers/v4.57.1/en/model_doc/gpt2#transformers.GPT2LMHeadModel.forward)。


**2026-10-31发展脉络与图解：** 把既有真实head-only训练接入逐步计算图：标签对齐、冻结188/更新24参数、概率条与反向路径随原控件变化。

**新增操作与理解验收：** 推进真实训练步骤，指出本步参与损失的目标、可更新参数与更新前/后的账本；数值表作为核对。
### D.13 模型怎样一句一句生成〔深化〕

现有入口：[课程页面](../../generation-sampling.html)。

**审阅与改造判断：** 已有真实条件分布、温度/top-k/top-p顺序、抽样种子和停止对照；深化解码预算、重复生成评估与模型logits接入，保留固定分布的可手算优点。

**小节：**

1. 生成循环与首Token/后续Token
2. Greedy局部选择及序列概率反例
3. Temperature、top-k、top-p顺序与重归一化
4. 论文导读：nucleus sampling的退化动机
5. 随机种子、EOS、长度上限与失败结果
6. 从公开概率表接到同一小模型logits

**概念先修：** D.02；D.09。

**实操与交付：** 复算一次抽样区间，接入小Decoder生成多seed输出；保存原始/处理后概率、停止原因和Token预算，比较固定任务下质量与多样性。

**本章验收：** 能复算Token如何被选中，区分概率、采样结果与质量，不把一个seed表现当通用结论。

**重点论文：** [The Curious Case of Neural Text Degeneration](https://arxiv.org/abs/1904.09751)（简述）。

**深入阅读/进一步实操：** [Transformers generation strategies](https://huggingface.co/docs/transformers/main/en/generation_strategies)。

### D.14 上下文学习、指令与推理能力〔深化〕

现有入口：[课程页面](../../context-instructions.html)。

**审阅与改造判断：** 已有ICL/训练/额外推理计算三账本、聊天模板与装盒规则验证；现有候选枚举非LLM。补真实模型的受控少样本与多次采样实验，并区分解释文本与正确性证据。

**小节：**

1. ICL与参数学习：条件分布的变化
2. Base、指令适配与模板契约
3. 论文导读：few-shot与Chain-of-Thought的任务证据
4. 候选采样、自一致与外部验证的差别
5. 独立成功概率假设及验证器漏判
6. 模型/提示/采样预算固定的迁移实验
7. 归纳头、隐式贝叶斯、自一致与测试时计算预算路径

**概念先修：** D.13；H.06基础部分。

**实操与交付：** 保留装盒反例，再用固定本地小模型比较零/少样本和有无验证；交付相同题集、模板、生成预算、错误样例，单独标注机制模拟与实测。 断开重复模式观察归纳路径；在同预算下追踪访问、选择与独立判卷，复现多数错误和评分误导。

**本章验收：** 能判断一次提升改的是输入、权重还是推理预算，说明多数票、验证通过与事实正确的不同。 能用新增图解解释机制及其适用边界，不以模型名字或单项数值替代理解。

**重点论文：** [Language Models are Few-Shot Learners](https://arxiv.org/abs/2005.14165)（简述）；[Chain-of-Thought Prompting Elicits Reasoning in Large Language Models](https://arxiv.org/abs/2201.11903)（简述）；[In-context Learning and Induction Heads](https://transformer-circuits.pub/2022/in-context-learning-and-induction-heads/index.html)（简述）；[An Explanation of In-context Learning as Implicit Bayesian Inference](https://arxiv.org/abs/2111.02080)（延伸）；[Self-Consistency Improves Chain of Thought Reasoning in Language Models](https://arxiv.org/abs/2203.11171)（简述）；[Scaling LLM Test-Time Compute Optimally can be More Effective than Scaling Model Parameters](https://arxiv.org/abs/2408.03314)（简述）。

**深入阅读/进一步实操：** [Transformers chat templating](https://huggingface.co/docs/transformers/v4.57.1/chat_templating)。


**2026-10-31发展脉络与图解：** 补归纳头匹配/读取图与隐式贝叶斯条件；加入固定预算候选树，对比宽采样、修订、投票和best-of-N，单列oracle判卷。

**新增操作与理解验收：** 断开重复模式观察归纳路径；在同预算下追踪访问、选择与独立判卷，复现多数错误和评分误导。
### D.15 MHA、MQA 与 GQA〔深化〕

现有入口：[课程页面](../../grouped-query-attention.html)。

**审阅与改造判断：** 已有8个Query对8/2/1 KV头的真实前向、repeat/reshape故障及参数/KV账本；深化增量cache联动和原论文转换训练条件，不重复建一个概念入口。

**小节：**

1. MHA/MQA/GQA头映射与分组整除
2. 逐头前向、拼接和输出投影
3. 错误repeat与漏transpose的非退化反例
4. 参数、KV载荷、算力与带宽分别记账
5. 论文导读：MQA动机与GQA转换/训练证据
6. 与H.01缓存及框架实现联合核对

**概念先修：** D.06；H.01。

**实操与交付：** 用多Token非对称输入核对三种头映射，在全前缀/增量两路径比较logits；提交KV估算、错误映射用例及论文质量/速度结论的条件。

**本章验收：** 能正确映射头与估算KV，识别两个端点通过不足以检验GQA，且不承诺按头数比例加速。

**重点论文：** [GQA: Training Generalized Multi-Query Transformer Models from Multi-Head Checkpoints](https://arxiv.org/abs/2305.13245)（简述）；[Fast Transformer Decoding: One Write-Head is All You Need](https://arxiv.org/abs/1911.02150)（延伸）。

**深入阅读/进一步实操：** [PyTorch SDPA](https://docs.pytorch.org/docs/stable/generated/torch.nn.functional.scaled_dot_product_attention.html)。

### D.16 MoE：总参数与激活参数〔深化〕

现有入口：[课程页面](../../moe-routing.html)。

**审阅与改造判断：** 已有4专家真实FFN、top-k归一化、容量drop/queue、守恒及均衡反例，明确不同于Switch原式；深化Router梯度与训练、专家并行接口由I篇承接。

**小节：**

1. 共享FFN、稀疏专家与全专家混合
2. Router、top-k、gate与输出手算
3. 容量、丢弃、队列与请求守恒
4. 负载辅助项及均匀概率硬选择失衡
5. 论文导读：Switch原式与教学约定对照
6. 可训练路由小实验及专家并行接口

**概念先修：** D.09；D.11；A.05。

**实操与交付：** 保留热点和均衡反例，增加可选小Router训练，记录选择前负载、丢弃、辅助loss与任务loss；提交总/激活参数及通信假设三份账。

**本章验收：** 能区分门函数、请求数与Token数，解释辅助loss为何不足以单独证明均衡或质量。

**重点论文：** [Switch Transformers: Scaling to Trillion Parameter Models with Simple and Efficient Sparsity](https://jmlr.org/papers/v23/21-0998.html)（简述）。

**深入阅读/进一步实操：** [Switch论文关联MoE实现](https://github.com/tensorflow/mesh/blob/master/mesh_tensorflow/transformer/moe.py)。

**2026-10-31增补：** 论文回访：importance/load、主任务梯度与负载反例。连接[D.P2论文精读](../../moe-paper.html)，原交互、实操与失败记录保留；新增解释不扩张既有实验的已验证范围。

### D.P2 论文插页：稀疏MoE，从2017门控到现代专家模型〔新增〕

现有入口：[课程页面](../../moe-paper.html)。

**位置：** D.16之后；属于D篇，后续连接I.04与I.09，不增加核心路线必修负担。

**审阅与改造判断：** 以2017 noisy top-k、importance与条件负载估计为主线，对照Switch门值和辅助项，并串联Mixtral、DeepSeekMoE及V3；原创标量交互不冒充模型训练。

**小节：**

1. 条件计算、原论文LSTM背景与总/激活容量
2. noisy top-k、支持集softmax与固定扰动
3. 两种top-1门值、局部梯度和选择边界
4. importance与条件入选概率的双CV²目标
5. Switch辅助项的并列与无并列反例
6. Mixtral、共享/细粒度专家、V3选择偏置与系统边界
7. 专家路由计算图与硬负载/软概率可视化

**概念先修：** D.16、A.05、B.02；条件概率附录按需回补M.06。

**实操与交付：** 用同一组三专家数值对照门值与梯度；复算importance均匀而请求失衡、Switch标量低于均匀基准的反例；把逻辑路由接到I.04设备图。概率附录按需回补M.06，不要求重跑旧模型。 通过图中选路与条形解释：未选中logit仍可能有梯度，均匀软概率也可能出现硬负载热点。

**本章验收：** 能区分2017与Switch门函数、门值总量/硬负载/条件负载估计，复算主任务梯度与均衡反例，并说明总参数、激活计算和多设备效率的不同证据要求。 能用新增图解解释机制及其适用边界，不以模型名字或单项数值替代理解。

**重点论文：** [Outrageously Large Neural Networks: The Sparsely-Gated Mixture-of-Experts Layer](https://arxiv.org/html/1701.06538v1)（精读）；[Switch Transformers](https://jmlr.org/papers/v23/21-0998.html)（简述）；[Mixtral of Experts](https://arxiv.org/html/2401.04088v1)（延伸）；[DeepSeekMoE](https://arxiv.org/html/2401.06066v1)（延伸）；[DeepSeek-V3 Technical Report](https://arxiv.org/html/2412.19437v2)（延伸）。


**2026-10-31发展脉络与图解：** 将门控与负载交互增加实际专家路径、门值线宽、logit梯度和硬/软负载条形图，数值表折叠核对。

**新增操作与理解验收：** 通过图中选路与条形解释：未选中logit仍可能有梯度，均匀软概率也可能出现硬负载热点。
### D.17 掩码扩散语言模型〔新增选读〕

先修 D.07、D.10、D.13。从同一批有依赖的两格观测推导遮挡监督和重算条件的区别，再对照整段还原与单块细化。学习者需解释为什么两个位置各自概率最大的词未必组成联合概率最大的序列，并指出哪些前缀状态可以缓存。[课程与图解](../../diffusion-language-models.html)

## E · LLM 训练、适配与后训练

### E.01 预训练数据从哪里来，怎样处理〔深化〕

现有入口：[课程页面](../../training-data.html)。

**审阅与改造判断：** 已有文本清洗、精确/近似去重、连通同源隔离、混合配额及抽检；使用空白分词和合成语料。补真实公开小语料manifest、token级混合和清洗误删审计。

**小节：**

1. 来源、许可、时间与用途元数据
2. 清洗前后差异和代码/语言敏感规则
3. 精确/近似去重与同源分组切分
4. 论文导读：去重对记忆与评估的影响
5. 文档配额到Token配额、重复曝光
6. 污染检查、保留/移除抽检和数据manifest
7. DoReMi代理模型、excess loss和固定预算数据重配

**概念先修：** D.03；H.06基础部分。

**实操与交付：** 对有明确许可的公开小语料形成可复跑清洗流水线，输出来源manifest、去重组、切分、token配额与误删样本；与网页合成案例逐项对照。 在120次读取预算下观察40/40/40变为30/60/30，解释原始loss最高域为何不一定增权；不外推代理迁移收益。

**本章验收：** 能重建数据版本和每条移除原因，说明无检测命中不等于无污染，配比单位不混淆。 能用新增图解解释机制及其适用边界，不以模型名字或单项数值替代理解。

**重点论文：** [Deduplicating Training Data Makes Language Models Better](https://aclanthology.org/2022.acl-long.577/)（简述）；[DoReMi: Optimizing Data Mixtures Speeds Up Language Model Pretraining](https://arxiv.org/html/2305.10429v3)（简述）。

**深入阅读/进一步实操：** [HF 从零训练语言模型教程](https://huggingface.co/learn/llm-course/chapter7/6)。


**2026-10-31发展脉络与图解：** 补DoReMi reference/proxy到大模型配比的流程图，逐token clipped excess loss与一步固定预算重加权。

**新增操作与理解验收：** 在120次读取预算下观察40/40/40变为30/60/30，解释原始loss最高域为何不一定增权；不外推代理迁移收益。
### E.02 从零训练一个小语言模型〔深化〕

现有入口：[课程页面](../../pretraining.html)。

**审阅与改造判断：** 已有212参数全模型自动微分、动量SGD、warmup、裁剪、packing及完整JSON恢复；不是训练动画。补训练故障诊断与文件/新进程迁移入口，框架实操由E.15承接。

**小节：**

1. Tokenizer、config、参数、数据的身份契约
2. 文档边界、packing、标签与有效Token
3. 从自动微分到裁剪、动量和调度
4. 单batch过拟合与固定留出评估
5. 完整checkpoint、采样器/RNG与下一步恢复
6. 从浏览器引擎到PyTorch实操的对照表

**概念先修：** D.12；E.01；B.04；B.05。

**实操与交付：** 在现有引擎记录真实一步梯度与参数变化，制造错标签/学习率故障；比较未中断、完整恢复与只恢复权重，形成可转交E.15的训练契约。

**本章验收：** 能解释全模型哪些参数可更新，独立核对下一批、下一步学习率与恢复后数值，而非只看loss下降。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Stanford CS336](https://cs336.stanford.edu/spring2025/)；[PyTorch保存与加载](https://docs.pytorch.org/tutorials/beginner/saving_loading_models.html)。

### E.03 Scaling Law 与计算预算〔深化〕

现有入口：[课程页面](../../scaling-compute-budget.html)。

**审阅与改造判断：** 已有6ND口径、合成损失曲线有界求解、数据上限和推理生命周期成本；不拟合真实数据。补论文实验协议解读及小规模真实记录的有限拟合，避免外推。

**小节：**

1. 参数、Token、FLOPs、时间四种量纲
2. 6ND近似的由来与遗漏项
3. 论文导读：早期Scaling Law与Chinchilla差异
4. 固定预算的模型/数据分配及约束
5. 真实小实验拟合、残差和外推区间
6. 训练加推理生命周期账本

**概念先修：** E.02；M.01；H.06。

**实操与交付：** 先复算合成预算最优点，再整理E.15有限规模训练记录，按训练Token与验证NLL作图；提交拟合/未拟合标签、资源成本与不外推声明。

**本章验收：** 能在清楚的参数口径和预算下解释最优方案，区分假定曲线求解、经验拟合和真实能力证据。

**重点论文：** [Scaling Laws for Neural Language Models](https://arxiv.org/abs/2001.08361)（简述）；[Training Compute-Optimal Large Language Models](https://arxiv.org/abs/2203.15556)（简述）。

**深入阅读/进一步实操：** [Stanford CS336作业与课件](https://cs336.stanford.edu/spring2025/)。

**2026-10-31增补：** MoE的总参数/激活参数及Dense缩放式适用边界。连接[D.P2论文精读](../../moe-paper.html)，原交互、实操与失败记录保留；新增解释不扩张既有实验的已验证范围。

### E.04 继续预训练、SFT、RAG，什么时候用哪种〔保留〕

现有入口：[课程页面](../../method-selection.html)。

**审阅与改造判断：** 已有Prompt/RAG/CPT/SFT选择卡、oracle证据对照和保持集要求，工作台只做计划校验；保留结构，深化固定任务上的最小判别实验与可推翻条件。

**小节：**

1. 将失败拆成知识、行为、表示与系统问题
2. 上下文、参数、检索库分别承载什么
3. 论文导读：继续预训练与检索增强的适用证据
4. 固定基线与oracle evidence诊断
5. 训练数据、保持能力、成本与回退条件
6. 提交可证伪的选型方案卡

**概念先修：** D.14；H.06。

**实操与交付：** 为领域问答设计基线、人工正确证据、实际检索和SFT四条件；产出数据需求、固定评测、预算与改变推荐的条件，不用计划完整度冒充模型效果。

**本章验收：** 能根据错误证据选择最小干预，给出明确推翻条件，并说明RAG架构与是否训练不是同一概念。

**重点论文：** [Don't Stop Pretraining: Adapt Language Models to Domains and Tasks](https://arxiv.org/abs/2004.10964)（简述）；[Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks](https://arxiv.org/abs/2005.11401)（延伸）。

**深入阅读/进一步实操：** [TRL SFT Trainer](https://huggingface.co/docs/trl/sft_trainer)。

### E.05 SFT 的样本、角色与对话模板〔深化〕

现有入口：[课程页面](../../sft-samples.html)。

**审阅与改造判断：** 已有真实JSON解析、两套教学模板、UTF-8编码、截断与packing；模板不是生产协议。补真实Tokenizer模板审计、多轮/工具字段保真及数据验证脚本。

**小节：**

1. 指令—回答到结构化messages
2. 角色、内容、工具调用及回合边界
3. BOS/EOT/EOS与生成提示位置
4. 模板序列化、Token ID与反向检查
5. 截断、packing、空回答和多轮数据
6. 教学协议到真实模型模板的迁移

**概念先修：** D.03；D.14。

**实操与交付：** 用固定模型Tokenizer导出几条单轮、多轮、工具消息的序列与ID，加入重复BOS、空答案和截断故障；提交数据审计表，逐项标明后续监督范围。

**本章验收：** 能检查模板与底座匹配、边界及内容保真，区分结构合法、答案正确和是否参与loss。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Transformers chat templates](https://huggingface.co/docs/transformers/v4.57.1/en/chat_templating)；[TRL dataset formats](https://huggingface.co/docs/trl/dataset_formats)。

### E.06 SFT 的监督位置、损失与更新〔深化〕

现有入口：[课程页面](../../sft-loss.html)。

**审阅与改造判断：** 已有固定底座全212参数SFT、assistant-only/全序列、EOS、双shift和归约对照；补真实collator和模型内部shift逐位置核验，连接适配E.16。

**小节：**

1. 输入可见范围与目标监督范围
2. 只shift一次及padding/EOS/ignore index
3. assistant-only、多轮历史与结束符策略
4. Token mean和sample mean的梯度权重
5. 无prompt loss仍有prompt路径梯度
6. 真实collator对账与遗忘/保持评估

**概念先修：** E.05；D.12；B.02。

**实操与交付：** 构造回答长度不同的batch，逐位置导出labels与loss；比较两种归约及错误双shift，固定同一留出目标检测改善与退化，保存完整监督契约。

**本章验收：** 能从一条messages追踪到实际loss和梯度，证明被忽略的直接监督不等于切断整个计算路径。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [TRL SFT Trainer](https://huggingface.co/docs/trl/sft_trainer)；[PyTorch CrossEntropyLoss](https://docs.pytorch.org/docs/stable/generated/torch.nn.CrossEntropyLoss.html)。

### E.07 全量微调、冻结与 LoRA〔深化〕

现有入口：[课程页面](../../lora.html)。

**审阅与改造判断：** 已有同底座冻结/head全量/head LoRA真实更新、初始梯度和merge/身份核验；范围仅LM head。补内部层LoRA、trainable参数审计及真实adapter保存，工程任务放E.16。

**小节：**

1. 训练目标、可训练范围、参数化三轴
2. 低秩增量形状、rank、alpha与初始化
3. rank、目标层与缩放的预算/效果假设；为E.P1精读准备
4. 内部层梯度路径与冻结不等于no_grad
5. 全参数/head/内部LoRA同任务公平比较
6. adapter底座身份、merge及重载一致性

**概念先修：** E.06；M.10；B.02。

**实操与交付：** 手算rank-1增量及首步梯度；在同底座标出Q/V/FFN的可训练参数，比较预算与留出结果，导出adapter清单及merge/reload的logit误差。

**本章验收：** 能解释低秩限制的是增量，核对冻结参数与内部梯度，证明加载了正确底座并报告数值误差。

**重点论文：** [LoRA: Low-Rank Adaptation of Large Language Models](https://arxiv.org/abs/2106.09685)（简述）。

**深入阅读/进一步实操：** [PEFT LoRA](https://huggingface.co/docs/peft/v0.17.0/package_reference/lora)；[PEFT checkpoint format](https://huggingface.co/docs/peft/developer_guides/checkpoint)。

### E.P1 论文插页：LoRA 与参数高效适配〔新增〕

插入位置：E.07 之后、E.08 之前；属于 E 篇。

**审阅与改造判断：** 在已有低秩更新实算之后，精读问题设定、参数预算和实验条件；QLoRA 作为后续连接，不把所有 PEFT 论文展开。

**小节：**

1. 全参数微调的资源约束与论文问题
2. 低秩更新、冻结底座、初始化和缩放约定
3. 参数量、合并推理和适配器保存
4. rank、目标层和实验结果的适用范围
5. LoRA 到 QLoRA：量化底座引入的新问题

**概念先修：** E.05；E.06；E.07；M.03。

**实操与交付：** 把论文公式对应到一个真实线性层，核对可训练参数与合并前后输出；只改变 rank 做一次受控对比。

**本章验收：** 能解释低秩参数化与 SFT 目标相互独立，并指出合并等价性与性能结论各自的条件。

**重点论文：** [LoRA: Low-Rank Adaptation of Large Language Models](https://arxiv.org/abs/2106.09685)（精读）。

**深入阅读/进一步实操：** [Hugging Face PEFT：LoRA](https://huggingface.co/docs/peft/developer_guides/lora)。

### E.08 QLoRA：低精度底座上的微调〔深化〕

现有入口：[课程页面](../../qlora.html)。

**审阅与改造判断：** 已有NF4码本、真实bit打包、量化底座LoRA反传及全精度对照；双重量化/分页优化器仅解释。补真实框架存储/计算dtype与设备限制审计，不把toy称完整QLoRA。

**小节：**

1. NF4码本、块尺度与量化误差
2. 量化冻结底座和A/B梯度路径
3. 论文导读：NF4、double quantization、paged optimizer
4. 载荷、反量化计算和峰值显存分账
5. merge、再次量化及底座身份
6. 真实框架可选实验与兼容性验收

**概念先修：** E.07；H.03。

**实操与交付：** 复算8权重教学打包与训练，再在支持环境选做固定小底座QLoRA；提交码/dtype/参数/峰值报告及重载输出误差，不支持的路径明确跳过。

**本章验收：** 能区别已运行的NF4适配、未实现的双重量化/分页机制，说明4bit权重不是4bit全程计算或总显存。

**重点论文：** [QLoRA: Efficient Finetuning of Quantized LLMs](https://arxiv.org/abs/2305.14314)（简述）。

**深入阅读/进一步实操：** [bitsandbytes Linear4bit（固定参考版本）](https://huggingface.co/docs/bitsandbytes/v0.43.3/reference/nn/linear4bit)。

### E.09 偏好数据与奖励模型〔深化〕

现有入口：[课程页面](../../preference-learning.html)。

**审阅与改造判断：** 已有成对偏好、平局处理、线性奖励模型真实更新与长度捷径反例；不是神经RM。深化prompt成组切分、标注分歧与小模型奖励头迁移。

**小节：**

1. SFT示范、偏好比较与标量奖励
2. 标注规范、平局、分歧和顺序偏差
3. Bradley–Terry概率与稳定成对loss
4. 论文导读：InstructGPT奖励模型位置
5. 从线性特征到神经奖励头
6. 奖励利用、覆盖与留出判卷

**概念先修：** E.05；A.05；H.06。

**实操与交付：** 标注少量同prompt回答对并记录分歧，训练现有线性RM并复现长而错案例；另列神经RM输入/输出及group split方案，提交奖励与正确性双表。

**本章验收：** 能计算偏好概率和更新，定位奖励捷径，区分预测偏好、更新策略与真实任务正确率。

**重点论文：** [Training Language Models to Follow Instructions with Human Feedback](https://arxiv.org/abs/2203.02155)（简述）。

**深入阅读/进一步实操：** [TRL Reward Trainer](https://huggingface.co/docs/trl/reward_trainer)。

### E.10 DPO：直接从偏好更新模型〔深化〕

现有入口：[课程页面](../../dpo.html)。

**审阅与改造判断：** 已有标准sigmoid DPO、固定reference、逐Token logprob与真实共享参数更新，含sum/mean边界；补原推导关键假设和真实响应mask/参考缓存一致性。

**小节：**

1. 同prompt chosen/rejected与响应事件
2. 策略/参考logprob、EOS和序列求和
3. 论文导读：KL正则奖励最优策略到DPO目标
4. beta、稳定loss、共享参数和绝对概率
5. 真实batch响应mask与参考冻结审计
6. 离线覆盖、长度偏差和能力保持评估

**概念先修：** E.09；E.06；M.09。

**实操与交付：** 手算四概率目标，再对真实小模型两响应逐Token求和核对框架loss；提交reference不变证据、长度口径和留出比较，保留绝对概率未必同向的反例。

**本章验收：** 能解释DPO怎样更新策略且无需先训练显式RM，准确区分标准目标、实现变体和适用假设。

**重点论文：** [Direct Preference Optimization: Your Language Model is Secretly a Reward Model](https://arxiv.org/abs/2305.18290)（简述）。

**深入阅读/进一步实操：** [TRL DPO Trainer（固定参考版本）](https://huggingface.co/docs/trl/v0.24.0/dpo_trainer)。

### E.11 理解 LLM 强化学习所需的基础〔深化〕

现有入口：[课程页面](../../rl-foundations.html)。

**审阅与改造判断：** 已有bandit到两步MDP真实采样、REINFORCE、解析J对照与离策略重要性比；保留严谨折扣/分母，补token序列映射和采样方差可视化。

**小节：**

1. bandit、状态转移、轨迹与终止
2. 回报、折扣、价值和优势
3. 策略梯度推导及动作无关baseline
4. 冻结采样、同步更新与解析目标对照
5. on/off-policy、支持集及重要性权重
6. 从两步环境映射到文本Token轨迹

**概念先修：** D.13；B.02；M.06；M.07。

**实操与交付：** 手算一条轨迹的回报、score和梯度，再用多seed比较估计与解析J；把文本生成标成状态/动作/奖励/终止，提交方差及离策略支持失败诊断。

**本章验收：** 能区分样本优势与真实期望优势，解释baseline条件及为什么旧数据不能无条件当on-policy样本。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Spinning Up RL introduction](https://spinningup.openai.com/en/latest/spinningup/rl_intro.html)；[Spinning Up policy gradient](https://spinningup.openai.com/en/latest/spinningup/rl_intro3.html)。

### E.12 PPO 与典型 RLHF 流程〔深化〕

现有入口：[课程页面](../../ppo-rlhf.html)。

**审阅与改造判断：** 已有两步真实PPO、价值拟合、old/ref/current区分、clip符号及KL代理边界；缺真实token rollout衔接。深化GAE作为明确扩展及各损失归约检查。

**小节：**

1. 典型RLHF中SFT、RM、actor、critic职责
2. old/current/reference三份参数与冻结日志
3. 回报、MC优势、价值loss及GAE选读
4. 论文导读：PPO clipped objective和正负优势
5. KL放置、方向、估计与早停
6. 从两步轨迹到token rollout的审计

**概念先修：** E.09；E.11；M.09。

**实操与交付：** 复算一个正/负优势裁剪例，重跑同一冻结batch多epoch；构造token日志schema并核对old/ref、mask及归约，提交奖励升而独立目标降的诊断。

**本章验收：** 能说明clip是代理目标裁剪而非硬概率约束，完整核对一次采样—评分—优势—多遍更新的冻结边界。

**重点论文：** [Proximal Policy Optimization Algorithms](https://arxiv.org/abs/1707.06347)（简述）；[Training Language Models to Follow Instructions with Human Feedback](https://arxiv.org/abs/2203.02155)（延伸）。

**深入阅读/进一步实操：** [Spinning Up PPO](https://spinningup.openai.com/en/latest/algorithms/ppo.html)。

### E.13 GRPO、可验证奖励与推理后训练〔深化〕

现有入口：[课程页面](../../group-relative-policy.html)。

**审阅与改造判断：** 已有四规则真实GRPO式训练、组零方差、clip、精确KL与奖励漏洞，清楚区分原论文Token公式；深化Token归约/长度偏差及真正生成式RLVR桥接E.17。

**小节：**

1. 同prompt多样本与组内均值/标准差
2. 零方差、近零奖励和样本相关性
3. old/current/ref、Token比率与响应归约
4. 论文导读：DeepSeekMath GRPO与教学替代差异
5. 论文导读：R1训练阶段及证据限制
6. verifier、奖励漏洞和RLVR实操设计

**概念先修：** E.11；E.12；H.06。

**实操与交付：** 保留规则选择反例，逐项把原GRPO公式映射到token日志；设计独立判卷和留出题，提交采样成本、零方差组比例及奖励/正确率不一致案例。

**本章验收：** 能指出现有实验只学规则选择，解释组优势、token归约及KL估计条件，并设计不混淆奖励与能力的评估。

**重点论文：** [DeepSeekMath: Pushing the Limits of Mathematical Reasoning in Open Language Models](https://arxiv.org/abs/2402.03300)（简述）；[DeepSeek-R1: Incentivizing Reasoning Capability in LLMs via Reinforcement Learning](https://arxiv.org/abs/2501.12948)（简述）。

**深入阅读/进一步实操：** [DeepSeekMath官方仓库](https://github.com/deepseek-ai/DeepSeek-Math)；[TRL GRPO Trainer](https://huggingface.co/docs/trl/grpo_trainer)。

### E.14 训练工程与显存去哪了〔深化〕

现有入口：[课程页面](../../training-memory-engineering.html)。

**审阅与改造判断：** 保留已有dtype配方、累积/裁剪真实小梯度、重算及DP/TP/PP/ZeRO离散模拟。本章主责内存公式、训练循环语义和误差假设；I.06主责完整框架测量与生命周期，I.07–09承接分布式实操。

**小节：**

1. 单卡权重、梯度、优化器、激活和workspace
2. 混合精度、GradScaler与有限值排错
3. 有效Token加权累积、裁剪与调度顺序
4. 激活重算和训练状态checkpoint两义
5. DP/TP/PP/ZeRO账本复盘及I篇接口
6. 估算与实测为何不同；完整profiler与OOM报告转I.06

**概念先修：** E.02；B.03；B.04；B.05。

**实操先修与回访：** 0.03；真实模型账本在E.15后回访；完整测量在I.06验收。

**实操与交付：** 保留小梯度与资源账本实验，对E.15小模型列权重、梯度、优化器和激活的估算及假设，核对有效Token累积/裁剪顺序；在I.06复用同一配置增加实际测量，不重复提交另一份profile。

**本章验收：** 能逐项说明内存估算包含什么、遗漏什么；分清合成时间和硬件时间，核对累积目标与更新顺序；实测峰值解释由I.06承接。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [PyTorch AMP examples](https://docs.pytorch.org/docs/stable/notes/amp_examples.html)；[PyTorch activation checkpoint](https://docs.pytorch.org/docs/stable/checkpoint.html)。

### E.15 PyTorch小Decoder：从数据到可恢复训练〔新增〕

**审阅与改造判断：** 现有E.02/P.02已全参数JS训练与恢复；缺独立可运行Python/PyTorch课程。新增连接真实文件数据、框架autograd、AdamW和新进程checkpoint的连续实操。

**小节：**

1. 锁定环境、设备探测与CPU最小路径
2. 数据manifest、Tokenizer与可检查batch
3. 手写小Decoder对齐浏览器前向和梯度
4. AdamW参数组、warmup、裁剪及训练日志
5. 单batch过拟合、固定留出与故障诊断
6. 文件checkpoint、新进程恢复和生成报告

**概念先修：** 0.03；Python函数/类/文件/命令行；B.04；B.05；B.08；D.09；D.12；E.01；E.02；H.06基础部分。

**实操与交付：** 交付可复跑小Decoder训练脚本、依赖锁定、数据清单、日志和文件checkpoint。基础版在完整optimizer update边界保存，单进程加载；新进程续训多步并跨尾批、重新洗牌和调度变化，对齐批ID、loss、梯度、参数、优化器、调度器及随机状态，记录环境与容差。

**本章验收：** 无需网页即可完成数据到生成闭环，说明可训练参数、监督位置、恢复状态及设备差异；不以toy质量证明LLM能力。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [PyTorch Learn the Basics](https://docs.pytorch.org/tutorials/beginner/basics/intro.html)；[PyTorch保存与加载](https://docs.pytorch.org/tutorials/beginner/saving_loading_models.html)；[Stanford CS336](https://cs336.stanford.edu/spring2025/)。

### E.16 预训练小模型适配：SFT、LoRA与交付〔新增〕

**审阅与改造判断：** 现有SFT/LoRA/QLoRA具真实教学数值但未交付预训练底座的框架适配项目。新增固定公开小底座与真实模板的全参数/内部LoRA对照，量化为设备支持时选修。

**小节：**

1. 选择并固定公开底座、Tokenizer和资源上限
2. 真实chat template、样本质量与监督审计
3. 全参数SFT与内部层LoRA的同任务设置
4. 学习率搜索预算、训练日志与保持集
5. adapter保存、底座绑定、merge及重新加载
6. 质量/退化/成本报告与可选QLoRA分支

**概念先修：** E.15；E.05；E.06；E.07；H.06；E.08（量化选修）。

**实操与交付：** 为同一小底座完成冻结基线、全参数SFT和LoRA对照，固定数据与调参预算；提交数据/模型版本、可训练参数、任务及保持集结果、adapter与重载误差。

**本章验收：** 能从原始示范追踪到实际参数更新并独立重载，依据收益、退化和成本选择适配方式；硬件不足时缩小底座。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [TRL SFT Trainer](https://huggingface.co/docs/trl/sft_trainer)；[PEFT checkpoint format](https://huggingface.co/docs/peft/developer_guides/checkpoint)。

### E.17 真实生成式RLVR：采样、验证与有限预算更新〔新增〕

**审阅与改造判断：** E.13只训练四个现成答案规则；新增真实小语言模型采样与Token级更新的RLVR选修，先检验底座有可辨别成功率，资源不足保留明确降级的日志复算路径。

**小节：**

1. 任务、独立判卷器与训练/留出隔离
2. 底座能力和奖励分布预检
3. 真实rollout、Token logprob与冻结old/reference
4. 组优势、loss归约、clip/KL的实现契约
5. 有限预算训练与奖励漏洞对抗样例
6. 固定推理预算评估、失败分析和恢复

**概念先修：** E.13；E.15；E.16；H.06；Python自动化检查与日志读取。

**实操与交付：** 在小型可验证任务上实现一次真实采样—判卷—Token更新闭环；交付rollout日志、奖励器测试、训练与独立正确率、成本和失败报告，避免所有样本同奖仍声称学习。

**本章验收：** 能重算一个组的目标并核对参数变化，识别奖励漏洞、零方差与长度效应；日志复算不计为完成真实RL训练。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [TRL GRPO Trainer](https://huggingface.co/docs/trl/grpo_trainer)；[DeepSeekMath官方仓库](https://github.com/deepseek-ai/DeepSeek-Math)。

### E.18 LLM 优化器设计与训练配方〔新增〕

**审阅与改造判断：** B.10/B.11 学通用优化器，E.02 学训练循环；本章专门解释 LLM 中的状态预算、参数分组与优化器替代方案，避免把 Adafactor/Muon 只列成名词。

**小节：**

1. AdamW 在 LLM 中的状态、参数组和实现约定
2. 学习率、warmup、衰减与训练 token 预算
3. 梯度累积、裁剪、混合精度和更新尺度
4. Adafactor：行列统计、近似与额外条件
5. Muon：矩阵更新、非矩阵参数和尺度适配
6. 同数据小 Decoder 的搜索预算、收敛、泛化与资源报告

**概念先修：** B.08；B.11；E.14；E.15。

**实操与交付：** 以固定小 Decoder 和数据建立 AdamW 基线，再选 Adafactor 或 Muon 分组方案；同搜索预算比较验证损失、状态内存、耗时与失败，提交参数分组和配置。

**本章验收：** 能解释每类参数用什么更新、状态节约来自哪里；小模型结果不外推为某优化器普遍优于 AdamW。

**重点论文：** [Adafactor: Adaptive Learning Rates with Sublinear Memory Cost](https://arxiv.org/abs/1804.04235)（简述）；[Muon is Scalable for LLM Training](https://arxiv.org/abs/2502.16982)（简述）。

**深入阅读/进一步实操：** [Stanford CS336：优化器与语言模型训练](https://cs336.stanford.edu/spring2025/)。

## H · 推理、评估与多模态

### H.01 Prefill、Decode 与 KV Cache〔深化〕

现有入口：[课程页面](../../kv-cache.html)。

**审阅与改造判断：** 已有同212参数模型真实prefill/decode、全前缀logits等价、位置/旧前缀故障和KV账本；补多层/GQA和变长batch条件，保留首Token时序解释。

**小节：**

1. Prefill末位置分布与第一个新Token
2. 每层K/V缓存、增量位置和因果依赖
3. 全前缀与增量logits逐步等价
4. 多层/GQA容量和分页分配边界
5. 模型、前缀、位置和adapter改变后的失效
6. 变长batch、分块decode和框架对照

**概念先修：** D.09；D.13；D.08。

**实操与交付：** 对相同小模型记录每步缓存长度、位置、logits与输出，和无cache路径逐步比较；增加错位置、错前缀及adapter切换故障，提交等价误差和容量表。

**本章验收：** 能准确解释首Token来自prefill，识别选出Token尚未写入cache，验证缓存依赖与数值等价。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Transformers cache explanation](https://huggingface.co/docs/transformers/v4.57.1/cache_explanation)。

### H.02 推理为什么慢，怎样提高吞吐〔深化〕

现有入口：[课程页面](../../inference-throughput.html)。

**审阅与改造判断：** 保留请求离散事件、三种batch策略、页表模拟及FlashAttention/PagedAttention/推测解码。本章主责调度机制、指标定义与合成事件推演；I.10主责真实请求生命周期，I.11主责固定负载的重复性能测量。

**小节：**

1. TTFT、TPOT、吞吐、尾延迟与失败分母
2. 串行、固定batch和连续batch事件比较
3. FlashAttention的IO直觉；进阶精读转I.P1
4. 论文导读：PagedAttention页表与共享边界
5. 推测解码接受/拒绝、分布与成本
6. 从合成事件到实测指标的口径；真实trace与性能报告转I.10/I.11

**概念先修：** H.01；D.15；E.14。

**实操先修与回访：** 浏览器机制实验按概念先修完成；真实trace在I.10后回访；性能比较在I.11验收。

**实操与交付：** 保留五请求模拟，计算TTFT、TPOT、吞吐、拒绝/失败分母，标明合成时间；完成I.10/I.11后回访同一份真实trace，解释机制预测与测量差异，不重复独立压测。

**本章验收：** 能区分内核、内存管理与调度的职责，准确计算给定事件记录的指标；真实优化收益使用I.11同质量/同请求窗口的测量证据。

**重点论文：** [FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness](https://arxiv.org/abs/2205.14135)（简述）；[Efficient Memory Management for Large Language Model Serving with PagedAttention](https://arxiv.org/abs/2309.06180)（简述）。

**深入阅读/进一步实操：** [Orca（OSDI 2022）](https://www.usenix.org/conference/osdi22/presentation/yu)；[Fast Inference from Transformers via Speculative Decoding](https://arxiv.org/abs/2211.17192)。

### H.P1 论文插页：精确推测解码〔新增〕

[课程页面](../../speculative-decoding.html) 接在 H.02 后，先修 D.13、H.01、H.02。

**学习目标**是解释怎样在给定前缀上保留目标分布，以及这种做法何时可以节省时间。先追踪草稿提议与目标并行评分，再逐格拼回目标质量，最后重放首次拒绝和全部接受两条通路。

**实操与验收**要求用同一组输入比较残差补抽和直接按目标重抽，手算错误规则的输出偏差，指出失效的草稿后缀，并用给定成本解释加速或减速。论文与后续服务测量分别见 [ICML 原文](https://proceedings.mlr.press/v202/leviathan23a.html) 和 [I.11](../../inference-performance.html)。

### H.03 量化：用更少的位表示模型〔深化〕

现有入口：[课程页面](../../quantization.html)。

**审阅与改造判断：** 已有均匀量化、bit打包、反量化前向、静态/动态校准和PTQ/QAT边界；未运行整数GEMM。补真实小模型质量与算子路径检查，避免由载荷推速度。

**小节：**

1. scale、zero point、舍入与两种裁剪
2. per-tensor/channel/group及异常值
3. 权重/激活量化与校准集隔离
4. 论文导读：QAT模拟与整数推理的区别
5. 载荷、元数据、运行时占用和kernel支持
6. PTQ小模型同任务质量及性能核验

**概念先修：** D.09；M.01；H.06。

**实操与交付：** 先复算教学码与误差，再在受支持框架量化小模型并保留浮点基线；提交校准/评价分离、算子路径、文件与内存、质量及计时条件。

**本章验收：** 能还原整数码并区分量化误差来源，证明实际用了哪种计算路径而非只报告位宽。

**重点论文：** [Quantization and Training of Neural Networks for Efficient Integer-Arithmetic-Only Inference](https://arxiv.org/abs/1712.05877)（简述）。

**深入阅读/进一步实操：** [LiteRT Post-training quantization](https://developers.google.com/edge/litert/conversion/tensorflow/quantization/post_training_quantization)。

### H.04 蒸馏：大模型怎样帮助小模型〔深化〕

现有入口：[课程页面](../../distillation.html)。

**审阅与改造判断：** 已有教师/学生同温度、T²KL真实训练、CE常数差、独立真值和偏教师反例；补同词表Token分布蒸馏及不同Tokenizer时序列蒸馏接口。

**小节：**

1. 教师、学生、真值与容量分开定义
2. 温度、KL方向、T²及梯度归约
3. 论文导读：软目标蒸馏和序列蒸馏
4. 教师错误、数据覆盖及留出反例
5. LLM同上下文/同词表的Token对齐
6. 教师生成数据、过滤与独立质量评估

**概念先修：** D.12；E.06；M.09。

**实操与交付：** 复算默认一项梯度并重现偏教师误导；选做小语言模型同词表蒸馏，提交教师相似度、独立任务正确率和成本，异词表时改用明确的文本监督。

**本章验收：** 能推导损失与梯度的缩放，说明更像教师不必更正确，识别词表事件不能直接对齐的情况。

**重点论文：** [Distilling the Knowledge in a Neural Network](https://arxiv.org/abs/1503.02531)（简述）；[Sequence-Level Knowledge Distillation](https://aclanthology.org/D16-1139/)（简述）。

**深入阅读/进一步实操：** [PyTorch KLDivLoss](https://docs.pytorch.org/docs/stable/generated/torch.nn.KLDivLoss.html)。

### H.05 长上下文：装得下是否就用得好〔深化〕

现有入口：[课程页面](../../long-context.html)。

**审阅与改造判断：** 已有真实二维RoPE/插值Attention、位置/干扰/单双证据矩阵和独立成本账本；并非训练后长上下文能力。深化实际模型长度×位置×任务评估。

**小节：**

1. 窗口容量、证据利用与输出预算
2. RoPE插值及不同扩展设置的区别
3. 论文导读：Position Interpolation训练条件
4. 论文导读：Lost in the Middle的位置敏感性
5. 单/多证据、干扰和组合任务因子设计
6. 长输入、检索、滑窗、分块的质量/成本比较

**概念先修：** D.08；H.01；H.06。

**实操与交付：** 先验证二维共同平移不变量，再用固定小模型建立长度/证据位置/干扰矩阵；提交原始输出、判卷、失败、成本及模型实际可支持范围。

**本章验收：** 能区别装得下、位置可算与用得好，设计多因素评估而不以单次needle成功宣称长上下文能力。

**重点论文：** [Extending Context Window of Large Language Models via Positional Interpolation](https://arxiv.org/abs/2306.15595)（简述）；[Lost in the Middle: How Language Models Use Long Contexts](https://arxiv.org/abs/2307.03172)（简述）。

**深入阅读/进一步实操：** [Transformers RoPE配置实现（固定版本）](https://github.com/huggingface/transformers/blob/v4.44.2/src/transformers/modeling_rope_utils.py)。

### H.06 如何评估模型，识别进步与退化〔深化〕

现有入口：[课程页面](../../llm-evaluation.html)。

**审阅与改造判断：** 已有分组切分、总体/分组指标、NLL分母、配对bootstrap和规则裁判偏差；补统一真实模型评价产物与版本化脚本，基础部分继续在D.02后可进入。

**小节：**

1. 首次入口：任务、基线、数据用途与指标
2. 训练/验证/测试、同源分组与污染
3. 总体、分组、PPL及成本不同口径
4. 配对比较、重复生成与不确定性
5. 论文导读：HELM评估维度与LLM裁判偏差
6. 真实评测契约、逐题记录和退化报告

**概念先修：** D.02；D.13（扩展部分）；M.12（统计回补）。

**实操与交付：** 在训练前冻结一份评价schema，保存模型/模板/数据/解码版本和逐题输出；报告总体及关键分组、配对区间、失败与成本，并保留最终测试使用记录。

**本章验收：** 能区分训练拟合、验证选择和最终测试，给出可重算的收益/退化报告并说明样本及裁判局限。

**重点论文：** [Holistic Evaluation of Language Models](https://arxiv.org/abs/2211.09110)（简述）；[Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena](https://arxiv.org/abs/2306.05685)（简述）。

**深入阅读/进一步实操：** [Hugging Face Evaluate quick tour](https://huggingface.co/docs/evaluate/a_quick_tour)。

### H.07 幻觉、可靠性与何时拒答〔深化〕

现有入口：[课程页面](../../reliability.html)。

**审阅与改造判断：** 已有来源版本冲突、引用存在/支持/事实三分、拒答覆盖和Brier/ECE；使用人工答案与分数。补真实输出的claim级证据审计和阈值外部验证。

**小节：**

1. 流畅、引用存在、证据支持与事实正确
2. 来源时效、冲突范围及信息不足
3. 拒答覆盖率与作答风险
4. 校准分桶、Brier及自报置信度边界
5. 论文导读：神经网络校准与原子事实核验
6. 验证器错误、成本和真实输出审计
7. 特征叠加、表示碰撞、机制解释与SAE边界

**概念先修：** H.06；D.14；A.06。

**实操与交付：** 将固定模型回答拆为可核验主张，逐项标出处、支持和冲突；用验证集选拒答阈值后在新题上报告覆盖/错误/Brier及漏判，不以引用数量代替可靠性。 切换A与B+C观察表示碰撞，再分别移除分量或坐标，解释为何神经元不等于单一概念。

**本章验收：** 能区分有出处与有支持，说明拒答及校准指标的分母，独立评估核验器而非假定它正确。 能用新增图解解释机制及其适用边界，不以模型名字或单项数值替代理解。

**重点论文：** [On Calibration of Modern Neural Networks](https://proceedings.mlr.press/v70/guo17a.html)（简述）；[FActScore: Fine-grained Atomic Evaluation of Factual Precision in Long Form Text Generation](https://arxiv.org/abs/2305.14251)（简述）；[Toy Models of Superposition](https://transformer-circuits.pub/2022/toy_model/index.html)（简述）；[Towards Monosemanticity: Decomposing Language Models With Dictionary Learning](https://transformer-circuits.pub/2023/monosemantic-features/)（延伸）。

**深入阅读/进一步实操：** [TruthfulQA: Measuring How Models Mimic Human Falsehoods](https://aclanthology.org/2022.acl-long.229/)。


**2026-10-31发展脉络与图解：** 新增二维特征叠加与干预图：三个方向、同表示碰撞、分量移除/坐标消融及点积串扰；说明SAE与解释证据边界。

**新增操作与理解验收：** 切换A与B+C观察表示碰撞，再分别移除分量或坐标，解释为何神经元不等于单一概念。
### H.08 多模态 LLM 的第一步〔深化〕

现有入口：[课程页面](../../multimodal.html)。

**审阅与改造判断：** 已有真实4×4图像patch/投影/Attention、图像预算及CLIP/LLaVA/BLIP-2接口；不是多模态模型训练。补真实预处理/视觉Token探针和遮挡对照，结构全图由I篇承接。

**小节：**

1. 图像像素/patch与音视频轴及采样
2. 视觉encoder、projector和语言接口形状
3. 论文导读：CLIP对比对齐和LLaVA指令训练
4. BLIP-2查询压缩的机制对照
5. 分辨率、裁剪与视觉Token预算
6. 真实小VLM预处理、遮挡与证据核验

**概念先修：** D.06；D.09；E.05；H.06。

**实操与交付：** 先核对网格到投影的数值，再选择可运行小VLM或公开中间张量检查预处理；提交形状、位置预算和遮挡前后输出，明确实际运行与离线核算范围。

**本章验收：** 能从像素追到语言输入位置，区分接口宽度对齐、训练语义对齐和输出事实正确。

**重点论文：** [Learning Transferable Visual Models From Natural Language Supervision](https://arxiv.org/abs/2103.00020)（简述）；[Visual Instruction Tuning](https://arxiv.org/abs/2304.08485)（简述）。

**深入阅读/进一步实操：** [BLIP-2: Bootstrapping Language-Image Pre-training with Frozen Image Encoders and Large Language Models](https://arxiv.org/abs/2301.12597)。

### H.09 多模态生成：图像是怎样输出的？〔新增选读〕

先修 D.13、H.08。跟随一条图码前缀和一张连续潜变量，看清各自的预测头、训练目标与反馈。学习者可以让首格采到不同的图码，观察下一个条件概率，也可以在同一张四格画布上逐步积分并复算一格的更新。[课程与图解](../../multimodal-generation.html)

## I · LLM 架构与训练/推理系统

### I.01 LLM 架构总览：模型、训练过程与运行系统〔新增〕

**审阅与改造判断：** 独立架构篇的入口。连接 D/E/H 已有机制，先分清网络计算、学习过程和设备部署三种图，避免把它们画成一张无法阅读的大图。

**小节：**

1. 三个视角：网络结构、参数更新、运行系统
2. 文本到 token、隐藏状态、logits 的整体路径
3. 预训练、后训练与推理共用什么、改变什么
4. 参数、激活、梯度、优化器状态与 KV cache 的位置
5. 从问题选择下一张架构图

**概念先修：** B.01；B.02；D.01；D.02。

**实操与交付：** 给一个小型语言模型的训练与推理场景贴标签，分别画三张图，标出只在训练或推理中出现的状态。

**本章验收：** 能解释同一个模型为什么具有不同训练和推理部署图，不把 KV cache 当作训练参数。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Stanford CS336：从模型到训练系统](https://cs336.stanford.edu/spring2025/)。

**配图制作规格：**

- 三联总图：模型张量流、训练更新环、设备与服务拓扑；统一颜色但各自独立图例。
- 同一权重的训练/推理状态对照图：出现、持久化和释放时刻。

### I.02 从真实配置文件读懂一个 Decoder 模型〔新增〕

**审阅与改造判断：** D.09/11/15 负责机制推导，本章负责把公开模型配置、模块树、参数张量和计算路径对应起来；保留已有微型 Decoder。

**小节：**

1. 固定模型 revision：配置、权重与 tokenizer 的对应关系
2. 层数、隐藏宽度、头数、KV 头数和 FFN 宽度
3. 嵌入、共享权重、归一化与残差支路
4. 逐层 tensor shape 与参数账本
5. 配置能说明什么：不能从 config 推断完整训练配方

**概念先修：** D.09；D.11；D.15；M.03。

**实操与交付：** 固定模型revision与实现版本，制作配置公式、框架从config构造的模块/shape检查、加载指定权重的数值检查三层证据。前两层可独立完成，权重加载按资源选做；随机初始化或meta张量不得称为预训练模型数值验收。

**本章验收：** 配置推导与模块账本一致，明确bias、tie、norm、GQA约定；正确区分结构检查、实际存储与已加载权重后的数值证据。

**重点论文：** [Llama 2: Open Foundation and Fine-Tuned Chat Models](https://arxiv.org/abs/2307.09288)（简述）。

**深入阅读/进一步实操：** [Hugging Face：从配置构建模型](https://huggingface.co/docs/transformers/main_classes/configuration)。

**配图制作规格：**

- 配置字段→模块树→张量形状的三列连线图。
- 单个 Decoder block 展开图：残差、RMSNorm/LayerNorm、GQA、门控 FFN 分支逐项标注。

### I.03 架构演进：Dense、注意力变体与混合序列模型〔新增〕

**审阅与改造判断：** D.10 已解释 Encoder/Decoder 家族，D.15 已解释 GQA；本章补后续设计空间与约束，不把模型排行榜当架构史。旧章机制直接回链，本章验收设计比较与预算。

**小节：**

1. 从原始 Transformer 到现代 Decoder 的改动地图
2. 全注意力、局部窗口与稀疏连接的可见性
3. MQA/GQA/MLA：不同缓存表示与适用条件
4. 状态空间模型与 Attention 混合：基本直觉
5. 比较维度：表达能力、训练并行、缓存、长序列与实现成本
6. MoE的FFN条件计算与历史表示架构的正交关系
7. 核线性Attention递归状态与Mamba选择性参数通路

**概念先修：** D.10；D.11；D.15；H.01；H.05。

**实操与交付：** 为固定序列和配置制作三种可见性/状态存储图，计算各自预算；选择一种变体做数值或配置检查，不要求完整复现所有模型。 逐token写入固定状态，改变query并构造同键碰撞；说清核内等价与不可还原逐位置KV的限制。

**本章验收：** 能按给定模型配置解释一种架构取舍，明确复杂度假设；不把小例子的优势推广到所有模型。 能用新增图解解释机制及其适用边界，不以模型名字或单项数值替代理解。

**重点论文：** [DeepSeek-V2: A Strong, Economical, and Efficient Mixture-of-Experts Language Model](https://arxiv.org/abs/2405.04434)（简述）；[Mamba: Linear-Time Sequence Modeling with Selective State Spaces](https://arxiv.org/abs/2312.00752)（延伸）；[Transformers are RNNs: Fast Autoregressive Transformers with Linear Attention](https://proceedings.mlr.press/v119/katharopoulos20a.html)（简述）。

**配图制作规格：**

- 演进关系图：设计问题→改动；分支不画成必然替代关系。
- 全/窗口/稀疏可见性矩阵与 KV/压缩状态示意并排；区别逻辑可见性和物理存储。

**2026-10-31增补：** MoE的FFN条件计算与历史表示架构的正交关系。连接[D.P2论文精读](../../moe-paper.html)，原交互、实操与失败记录保留；新增解释不扩张既有实验的已验证范围。


**2026-10-31发展脉络与图解：** 补正核线性Attention的外积累计/归一化读取与显式同核加权对照；以Mamba结构图区分共享A与输入依赖Δ/B/C。

**新增操作与理解验收：** 逐token写入固定状态，改变query并构造同键碰撞；说清核内等价与不可还原逐位置KV的限制。
### I.04 MoE 从模型路由到设备上的专家通信〔新增〕

**审阅与改造判断：** 在 D.16 的真实路由和容量计算上增加设备映射、通信与负载视角；总参数、激活参数、实际计算和显存继续分开。

**小节：**

1. Dense 与 MoE 的参数/激活账本
2. router、top-k、容量与负载不均衡回顾
3. token dispatch、专家计算和 combine
4. 专家放在哪些设备：EP 与复制
5. 掉 token、排队、跨设备通信和部署权衡

**概念先修：** D.16；I.02。

**实操与交付：** 把同一批 token 的路由结果映射到两种专家放置方案，导出发送量和负载表；通信时间只能在声明模型下估算。

**本章验收：** 能追踪一个 token 的 dispatch/compute/combine，解释少算专家为何不等于少存全部权重。

**重点论文：** [Switch Transformers](https://arxiv.org/abs/2101.03961)（简述）；[DeepSeek-V3 Technical Report](https://arxiv.org/abs/2412.19437)（延伸）。

**配图制作规格：**

- token→router→专家→合并的带权流图。
- 同一逻辑路由映射到多设备的通信图：标清 token 数、容量和网络边界。

**2026-10-31增补：** 训练反向回传、同参数副本同步与设备负载。连接[D.P2论文精读](../../moe-paper.html)，原交互、实操与失败记录保留；新增解释不扩张既有实验的已验证范围。

### I.05 多模态 LLM 的端到端架构〔新增〕

**审阅与改造判断：** H.08 已有 patch、投影与 cross-attention 的实算。本章增加编码器、连接器、语言主干、输出头及分阶段训练的整体关系。旧章机制直接回链，本章验收整体架构图和处理器尺寸追踪。

**小节：**

1. 图片、音频、视频如何转成带位置信息的表示
2. 编码器、projector/Q-Former 与语言主干
3. 拼接视觉 token 和 cross-attention 的两条路线
4. 哪些参数冻结、哪些更新：训练阶段图
5. 多模态长度、对齐、幻觉与评估边界

**概念先修：** H.08；D.10；B.02；冻结/可训练参数基础；E.07为选读。

**实操与交付：** 读取一个公开视觉语言模型的处理器和配置，追踪一张合成图片的尺寸变化；给出冻结参数和视觉 token 数核对表。

**本章验收：** 能说明图像尺寸、视觉 token 数和文本上下文的关系，并区别对齐训练与模型已理解图片的结论。

**重点论文：** [Visual Instruction Tuning (LLaVA)](https://arxiv.org/abs/2304.08485)（简述）；[BLIP-2](https://arxiv.org/abs/2301.12597)（延伸）。

**深入阅读/进一步实操：** [Transformers 多模态对话模板](https://huggingface.co/docs/transformers/chat_templating_multimodal)。

**配图制作规格：**

- 输入图片→patch/grid→编码器→连接器→LLM 的尺寸流图。
- 两阶段训练结构图：冻结/可训练参数用图案和文字共同表示。

### I.06 单设备训练：显存层次、计算与 profiling〔新增〕

**审阅与改造判断：** E.14 保留训练显存教学。本章把账本接到框架 profiler 和实际分配，先建立 GPU/CPU 内存与计算知识，再进入分布式。

**小节：**

1. CPU、GPU、HBM、片上存储和数据传输
2. 一次 step：前向、反向、同步、更新的时间线
3. 参数/梯度/优化器/激活与临时工作区
4. 混合精度、累积、重计算与数值边界
5. 读 profiler：算力瓶颈、带宽瓶颈和数据等待

**概念先修：** E.14；B.05；M.14。

**实操先修与回访：** 0.03；E.15产物或等价可独立运行的训练脚本。

**实操与交付：** 记录小模型训练step的事件、dtype及内存生命周期，比较估算载荷、去重tensor storage、profiler追踪峰值与进程RSS；CUDA allocated/reserved/peak仅在相应设备实测时填写。一次profile提出热点假设，再以相同workload、预热、同步及重复测量检查一种优化，保留无收益结果。

**本章验收：** 能用profile提出有证据的热点/峰值假设，并用对照测量讨论收益与代价；CPU与CUDA指标分开，缺失项标未测，不将一种内存口径替代另一种。

**重点论文：** [Training Deep Nets with Sublinear Memory Cost](https://arxiv.org/abs/1604.06174)（简述）。

**深入阅读/进一步实操：** [PyTorch Profiler](https://docs.pytorch.org/tutorials/recipes/recipes/profiler_recipe.html)。

**配图制作规格：**

- GPU 存储层次图：容量/带宽仅给设备对应数据或符号变量。
- 训练时间线叠加内存生命周期图：重计算前后保持同一 workload。

### I.P1 论文插页：FlashAttention 的 IO 视角〔新增〕

插入位置：I.06 之后、I.11 之前；属于 I 篇，为进阶选读。

**审阅与改造判断：** 选择一个影响训练与推理系统的重要工作精读。课程只承诺解释分块与数值等价；完整高性能 GPU kernel 作为扩展作业。

**小节：**

1. Attention 数学计算与 HBM 读写不是同一个成本
2. 分块、在线 softmax 与中间矩阵
3. 前向输出和反向重计算的等价条件
4. 复杂度、实测速度和硬件条件
5. FlashAttention 后续版本与 PagedAttention 的职责区别

**概念先修：** D.05；D.07；H.02；I.06；M.14。

**实操与交付：** CPU 上对比分块和朴素 Attention 的输出；可用设备上测官方实现，分别报告正确性、内存与耗时。

**本章验收：** 能说明『exact』的数学含义与浮点容差，不把节省中间存储写成普遍降低 dense Attention 的二次计算量。

**重点论文：** [FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness](https://arxiv.org/abs/2205.14135)（精读）。

**深入阅读/进一步实操：** [FlashAttention 作者实现](https://github.com/Dao-AILab/flash-attention)。

**配图制作规格：**

- 分块与在线softmax：逐块追踪最大值、归一化和输出累加器。
- HBM/SRAM读写及反向重计算：区分数学等价、存储节约和实测速度。

### I.07 数据并行：DDP、全局 batch 与梯度同步〔新增〕

**审阅与改造判断：** 把 E.14 的 DP 概念展开为可运行的多进程协议，尤其补各 rank 的数据、梯度平均和全局 batch 语义。

**小节：**

1. 进程、rank、设备与数据分片
2. 复制模型和同步梯度
3. all-reduce 与通信/计算重叠
4. 有效batch、累积与全局Token均值：不等分母的缩放
5. sampler补齐/尾批、set_epoch、随机状态、保存和卡死

**概念先修：** I.06；E.02；B.05。

**实操先修与回访：** 0.03；E.15或等价训练脚本；I.06实测记录。

**实操与交付：** CPU双进程先与单进程全局batch核对梯度和一次更新，固定初值、样本、有效目标数、优化器与裁剪顺序，关闭dropout和批统计差异。另测不等Token数、累积漏缩放及sampler补齐重复样本，记录rank样本ID、梯度及尾批策略；双GPU为选做。

**本章验收：** 能解释DDP默认平均rank梯度为何不自动等于全局Token均值：rank数W、全局目标数N时，以W/N乘本地loss总和再平均可得到全局均值；明确N>0、collective一致及有效计数前提，并使错误本地mean的负例被检出。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [PyTorch Distributed Overview](https://docs.pytorch.org/tutorials/beginner/dist_overview.html)；[Getting Started with DDP](https://docs.pytorch.org/tutorials/intermediate/ddp_tutorial.html)。

**配图制作规格：**

- 两进程数据分片、模型副本和梯度归约图。
- 一个 step 的 compute/collective 时间线：同步阻塞与重叠。

### I.08 FSDP 与 ZeRO：训练状态的分片生命周期〔新增〕

**审阅与改造判断：** 从静态『每卡少存多少』推进到何时聚集、释放、通信及 checkpoint 重组；不把 FSDP 与所有 ZeRO 阶段视为完全等同实现。

**小节：**

1. 优化器、梯度、参数分片分别减少什么
2. all-gather、reduce-scatter 与参数可用时刻
3. 分片粒度、预取、CPU offload 与内存峰值
4. checkpoint、恢复和 world size 变化
5. 选择 DDP/FSDP/ZeRO 的约束

**概念先修：** I.07；I.06。

**实操与交付：** 生成一个分片 step 的逐时刻状态表；支持设备上运行官方最小例并核对峰值，没有设备则用实测 trace 阅读任务明确替代。

**本章验收：** 能指出每阶段各 rank 持有什么和何时通信，解释峰值为何不等于参数量简单除以卡数。

**重点论文：** [ZeRO: Memory Optimizations Toward Training Trillion Parameter Models](https://arxiv.org/abs/1910.02054)（简述）。

**深入阅读/进一步实操：** [PyTorch FSDP2 教程](https://docs.pytorch.org/tutorials/intermediate/FSDP_tutorial.html)。

**配图制作规格：**

- DDP/状态分片方案的所有权对照图。
- 前向/反向逐阶段 all-gather、释放、reduce-scatter 与显存曲线。

### I.09 TP、PP、EP 与混合并行的组合〔新增〕

**审阅与改造判断：** 避免一次背多种缩写。分别回答矩阵切在哪里、层放在哪里、专家放在哪里，再学习组合与硬件拓扑。

**小节：**

1. Tensor Parallel 的行/列切分和必要通信
2. Pipeline Parallel 的 microbatch 与气泡
3. Expert Parallel 与 MoE 路由连接
4. DP/TP/PP/EP 分组及带宽层级
5. 吞吐、显存、通信量和数值一致性的比较

**概念先修：** I.07；I.08；I.04；M.03。

**实操与交付：** 对一个两层小网络手算 TP 切分并对齐输出；画两阶段 PP 的 microbatch 日程，再为给定拓扑写组合方案。

**本章验收：** 能从矩阵/层/专家切分推导必要通信，并说明计划属于算术模拟、CPU 实测还是多 GPU 实测。

**重点论文：** [Megatron-LM: Training Multi-Billion Parameter Language Models Using Model Parallelism](https://arxiv.org/abs/1909.08053)（简述）；[GPipe](https://arxiv.org/abs/1811.06965)（延伸）。

**深入阅读/进一步实操：** [PyTorch Tensor Parallel 教程](https://docs.pytorch.org/tutorials/intermediate/TP_tutorial.html)。

**配图制作规格：**

- 矩阵行列分片及 all-reduce/all-gather 位置图。
- 流水线甘特图：microbatch、前向/反向与气泡。
- 多设备混合并行拓扑：不同进程组采用独立线型。

**2026-10-31增补：** 专家派发组与同一专家副本同步组的四rank例子。连接[D.P2论文精读](../../moe-paper.html)，原交互、实操与失败记录保留；新增解释不扩张既有实验的已验证范围。

### I.10 LLM 推理服务：调度器、KV 管理和执行器〔新增〕

**审阅与改造判断：** H.01/02 已有 cache 与批处理计算；本章说明真实服务组件如何协作，接通请求、排队、prefill/decode 和返回路径。旧章机制直接回链，本章验收服务组件与请求trace。

**小节：**

1. 请求入口、tokenization、队列与 admission
2. 调度器、模型执行器、worker 和设备
3. prefill/decode、连续批处理与内存块
4. prefix cache、抢占、取消与资源释放
5. 单实例到分布式：哪些状态不能随意共享

**概念先修：** H.01；H.02；I.02；I.06。

**实操与交付：** 固定一组不同长度的请求，追踪服务中的队列和 KV 生命周期；用兼容设备运行最小服务或阅读带来源的真实 trace。

**本章验收：** 能从组件图解释一次请求的等待、首 token 和结束清理；不把分页管理等同于注意力数学近似。

**重点论文：** [Efficient Memory Management for Large Language Model Serving with PagedAttention](https://arxiv.org/abs/2309.06180)（简述）。

**深入阅读/进一步实操：** [vLLM Architecture Overview](https://docs.vllm.ai/en/latest/design/arch_overview/)。

**配图制作规格：**

- API/队列/调度器/KV 管理器/worker 的组件图，数据流和控制流分开。
- 多请求 prefill/decode 时序与 KV 块分配/回收同步图。

### I.11 推理性能：从 Attention 内核到端到端服务〔新增〕

**审阅与改造判断：** 把 H.02 的优化概览接到可复核测量，解释内核更快为何未必让服务更快；分离数学等价、内存减少与业务吞吐。

**小节：**

1. TTFT、TPOT、端到端延迟、吞吐与负载定义
2. FlashAttention 的分块与 IO 思路：接论文插页
3. 静态/连续 batching、量化与推测解码的交互
4. prefill/decode 分离和通信成本：进阶案例
5. 固定 workload 的瓶颈定位与报告

**概念先修：** I.10；H.03；I.06；D.13。

**实操与交付：** 在固定输入输出长度、并发和采样设置下对比两种配置，包含预热、同步、重复测量与未完成请求；不预设哪种更快。

**本章验收：** 能给出可重现的负载与性能表，区分内核/模型/服务计时，不能用无队列模拟宣称生产吞吐。

**重点论文：** [FlashAttention](https://arxiv.org/abs/2205.14135)（简述）；[Fast Inference from Transformers via Speculative Decoding](https://arxiv.org/abs/2211.17192)（简述）。

**深入阅读/进一步实操：** [vLLM Benchmarking](https://docs.vllm.ai/en/latest/benchmarking/)。

**配图制作规格：**

- 标准 Attention 与分块 Attention 的 HBM 读写对照图。
- 并发扫描下的吞吐—延迟图：每点保留负载定义和重复测量。
- 推测解码/远端 KV 搬运的条件分支图，标清额外工作。

### I.12 架构综合练习：为一个约束设计训练和服务方案〔新增〕

**审阅与改造判断：** 综合新架构篇和 E/H 的任务交付。目标是会读图、算预算、提出并验证方案，而非承诺具备从零训练大型模型的资源。

**小节：**

1. 任务、质量指标、数据量、延迟与设备约束
2. 模型配置和训练/适配策略选择
3. 参数、状态、激活、KV 和通信预算
4. 测量后修正设计与失败预案
5. 写一份可被他人复核的架构说明

**概念先修：** I.02；I.06；I.10；I.11；E.04；H.06。

**实操与交付：** 给定小型模型与设备约束提交三张架构图、预算表和一组真实测量；多卡方案可作为注明假设的扩展，不冒充实测。

**本章验收：** 方案的每条性能结论能追溯到配置、公式或测量，并能回答更换序列长度或设备后哪些结论失效。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Stanford CS336 系统与实验路线](https://cs336.stanford.edu/spring2025/)。

**配图制作规格：**

- 模型结构、训练拓扑、服务拓扑三张最终交付图。
- 估算与实测差异图：误差来源和未测部分单独标记。

## F · LLM4Rec

### F.01 LLM4Rec路线地图：语言能力放在哪一段〔深化〕

现有入口：[课程页面](../../llm-recommendation-map.html)。

**审阅与改造判断：** 已有五路线判别、人工语义融合和概率树搜索，并明确TIGER分层；补论文方法到输入输出接口的映射，避免把所有生成式推荐归为预训练LLM。

**小节：**

1. 特征、表示、重排、对话、生成接口
2. 预训练语言模型与ID生成两个轴
3. 参数、输入和索引更新对象
4. 语义行为融合的尺度问题
5. TIGER、HSTU、OneRec演化地图

**概念先修：** C.01；C.02；C.07；D.01；D.13。

**实操与交付：** 为五个系统画数据流并标出模型来源、训练对象和候选空间；对论文方法卡分类，说明每条路线应采用哪种基线与验证。

**本章验收：** 能判别用了语言表示但不生成ID、以及生成ID但不使用预训练生成器。

**重点论文：** [Actions Speak Louder than Words: Trillion-Parameter Sequential Transducers for Generative Recommendations（HSTU）](https://arxiv.org/abs/2402.17152)（简述）；[OneRec](https://arxiv.org/abs/2502.18965)（延伸）。

**深入阅读/进一步实操：** [OneRec-V2](https://arxiv.org/abs/2508.20900)。

### F.02 LLM4Rec比较协议：信息、候选与成本对齐〔深化〕

现有入口：[课程页面](../../recommendation-comparison.html)。

**审阅与改造判断：** 已有事件/可见时点、完整正例分母和成本模拟；深化为真实实验清单，明确调参只用验证集，文本知识泄漏与模型预训练污染单独记录。

**小节：**

1. 任务契约与传统基线
2. 行为、文本和模型的信息截止
3. 候选协议与完整正例
4. 热启动、冷启动与长尾切片
5. 离线编码和在线调用成本
6. 调参与冻结测试报告

**概念先修：** C.02；C.11；F.01；H.06。

**实操与交付：** 建立真实实验的协议和数据清单；审核文本时间、候选与标签，记录训练/推理成本及失败分母，再展示一例泄漏导致的虚假提升。

**本章验收：** 能识别更容易的候选集与未来文本；不同单位的成本不会相加。

**重点论文：** [On Sampled Metrics for Item Recommendation](https://research.google/pubs/on-sampled-metrics-for-item-recommendation/)（简述）；[On the Difficulty of Evaluating Baselines](https://arxiv.org/abs/1905.01395)（简述）。

**深入阅读/进一步实操：** [NIST TREC：Evaluation measures](https://trec.nist.gov/pubs/trec15/appendices/CE.MEASURES06.pdf)。

### F.03 语义与行为表示：相似不等于偏好〔深化〕

现有入口：[课程页面](../../semantic-behavior.html)。

**审阅与改造判断：** 已有真实TF-IDF、规则摘要/主题代理、共现与缺失重归一；保留可解释算例，明确代理不是LLM embedding，新增真实冻结编码器路线连接F.09。

**小节：**

1. 词面表示与语义编码器
2. 历史汇聚和有来源的用户摘要
3. 共同行为与冷启动
4. 融合尺度、缺失与回退
5. 语义/行为消融
6. Recformer与表示对齐思路

**概念先修：** C.04；C.07；B.09；F.02。

**实操与交付：** 复算TF-IDF和共现邻居，再设计文本、行为、融合三组固定实验；替换真实编码器的工作放F.09，保留输入和版本接口。

**本章验收：** 能构造语义接近而行为偏好不同的反例；缺失分量不会默默当零。

**重点论文：** [Sentence-BERT](https://aclanthology.org/D19-1410/)（简述）；[Text Is All You Need（Recformer）](https://arxiv.org/abs/2305.13731)（延伸）。

**深入阅读/进一步实操：** [Language-Based User Profiles for Recommendation](https://arxiv.org/abs/2402.15623)。

### F.04 LLM重排与推荐解释：排名和依据分别验收〔深化〕

现有入口：[课程页面](../../llm-reranking-explanations.html)。

**审阅与改造判断：** 已有规则评分、位置/篇幅偏差注入与JSON/ID/证据分层校验；补真实模型接口和重复置换评价，不能把人为注入偏差幅度当作模型实测。

**小节：**

1. 固定候选与请求约束
2. Pointwise、pairwise、listwise接口
3. 顺序、篇幅与位置对照
4. JSON、ID、重复遗漏校验
5. 排序效果与解释支持两轴
6. 真实模型实验接口

**概念先修：** F.02；F.03；G.01；D.13。

**实操与交付：** 冻结候选与字段后创建多种呈现排列；输出排名、逐断言来源与错误分类，规则模拟和真实运行分别记录，真实批量实验接F.10。

**本章验收：** 解释支持不替代排序指标；未知ID、遗漏和循环配对有明确处理规则。

**重点论文：** [Large Language Models are Zero-Shot Rankers for Recommender Systems](https://arxiv.org/html/2305.08845v2)（简述）；[Large Language Models are Effective Text Rankers with Pairwise Ranking Prompting](https://aclanthology.org/2024.findings-naacl.97/)（延伸）。

**深入阅读/进一步实操：** [JSON Schema：Object](https://json-schema.org/understanding-json-schema/reference/object)。

### F.05 生成式推荐：从序列监督到物品ID〔深化〕

现有入口：[课程页面](../../generative-recommendation.html)。

**审阅与改造判断：** 已有真实计数/平滑模型、变长人工ID、EOS与beam评价；补与神经序列训练的接口映射，保持计数模型、概率表演示与真实神经模型的区分。

**小节：**

1. 下一物品样本与时序边界
2. 原子ID、变长编码与EOS
3. Teacher forcing与token损失
4. 计数平滑到神经模型接口
5. 模型、目录、候选和搜索空间
6. 贪心、beam及完整路径概率

**概念先修：** C.09；D.12；D.13；F.02。

**实操先修与回访：** Python实操先完成0.03；仅GRU神经桥追加B.13的隐藏状态与门控知识，计数模型主线可先做。按实际单层单向GRU追踪批、时间、特征轴及teacher forcing与逐步解码，原实验记录保留。

**实操与交付：** 复刻计数模型并核对完整路径概率；将同样本导出为序列训练格式，比较原子ID和多token编码的监督位置与无效生成。

**本章验收：** 能解释EOS与变长码；合法ID率不等于推荐召回率。

**重点论文：** [Transformer Memory as a Differentiable Search Index](https://arxiv.org/abs/2202.06991)（简述）；[Recommender Systems with Generative Retrieval](https://arxiv.org/abs/2305.05065v3)（简述）。

**深入阅读/进一步实操：** [SASRec](https://arxiv.org/abs/1808.09781)。

### F.06 Semantic ID与残差量化：编码的语义来自哪里〔深化〕

现有入口：[课程页面](../../semantic-id-quantization.html)。

**审阅与改造判断：** 已有两级K-means残差量化、训练/冻结、碰撞及映射；深化TIGER精读，逐项区别教学RQ与RQ-VAE，增加真实内容表示和码本利用率研究作业。

**小节：**

1. 连续内容向量与离散身份
2. 最近码字、K-means和码本利用
3. 残差逐级编码与重构
4. RQ-VAE中的编码器和训练损失
5. 碰撞、后缀和身份唯一
6. TIGER方法与实验边界精读

**概念先修：** A.11；M.02；F.03；F.05。

**实操与交付：** 用固定真实文本向量训练小码本并记录量化误差、码本利用和碰撞；手算两级残差，写TIGER方法对照表，不能把RQ实现称为复现RQ-VAE。

**本章验收：** 能区分码字向量与整数码；重构更好不被直接解释为推荐更好。

**重点论文：** [Recommender Systems with Generative Retrieval（TIGER）](https://arxiv.org/abs/2305.05065v3)（简述）。

**深入阅读/进一步实操：** [EnCodec：残差向量量化实现](https://github.com/facebookresearch/encodec/blob/main/encodec/quantization/core_vq.py)。

### F.07 有效物品生成：约束解码、目录与版本〔深化〕

现有入口：[课程页面](../../valid-item-generation.html)。

**审阅与改造判断：** 已有真实前缀树搜索、新物品及模型/码本/映射版本守卫；补约束重归一口径与神经生成接口，保持码本交换后语义改变的反例。

**小节：**

1. 语法合法、目录存在和唯一身份
2. 前缀树、EOS与允许token
3. 路径分数与约束重归一口径
4. 贪心、beam和搜索漏召回
5. 新物品、后缀稳定与目录更新
6. 模型、词表、码本和索引一致性

**概念先修：** F.05；F.06；D.13。

**实操与交付：** 为训练输出接入目录trie，报告无效ID、搜索工作和Recall；新增物品及交换码本索引，检验拒绝过期组合和兼容升级流程。

**本章验收：** 能解释约束前后概率口径；更新目录不能凭空令旧模型理解新编码。

**重点论文：** [Transformer Memory as a Differentiable Search Index](https://arxiv.org/abs/2202.06991)（延伸）。

**深入阅读/进一步实操：** [Transformers：PrefixConstrainedLogitsProcessor](https://huggingface.co/docs/transformers/main/en/internal/generation_utils#transformers.PrefixConstrainedLogitsProcessor)。

### F.08 推荐SFT、偏好和排序目标〔深化〕

现有入口：[课程页面](../../recommendation-training.html)。

**审阅与改造判断：** 现有两参数头真实SFT/BPR/DPO更新，冻结参考和统一评价已明确；补多token响应归约、微调数据适配及真实模型任务，避免声称已训练LLM。

**小节：**

1. 监督示范、成对偏好与曝光数据
2. 六候选模型的SFT/BPR/DPO推导
3. 参考策略、β与概率支持
4. 多token ID和响应归约
5. 目标、负例和特征消融
6. 真实推荐适配实验设计

**概念先修：** F.02；F.05；E.05；E.06；E.07；E.09；E.10。

**实操与交付：** 复算两参数头梯度后，把同一任务转为真实底座的SFT样本及偏好对；提出固定预算消融，保留训练下降但留出不变的结果。

**本章验收：** 能说明原子ID简化与完整响应概率差异；不把BPR与DPO一般性等同。

**重点论文：** [BPR: Bayesian Personalized Ranking from Implicit Feedback](https://arxiv.org/abs/1205.2618)（简述）；[Direct Preference Optimization](https://arxiv.org/abs/2305.18290)（简述）。

**深入阅读/进一步实操：** [TRL：SFT Trainer](https://huggingface.co/docs/trl/en/sft_trainer)。

### F.09 真实文本表示推荐实验〔新增〕

**审阅与改造判断：** 补现有F.03人工语义代理到真实冻结文本编码器的实践缺口；模型revision、文本时点、数据许可和训练/评价边界必须可查。

**小节：**

1. 选择有许可的小型行为与文本数据
2. 冻结编码器与文本预处理
3. 热门、ItemCF和MF基线
4. 真实embedding与融合验证
5. 冷启动、长尾和缺失切片
6. 质量、编码成本与复现报告

**概念先修：** F.02；F.03；C.05；C.07；Python与张量基础。

**实操与交付：** 交付数据清单、固定模型revision、编码缓存及基线/语义/融合报告；仅验证集选权重，独立测试并记录真实内存、时延与失败。

**本章验收：** 从干净环境重建结果；编码器真实执行且不以缓存演示冒充本次运行。

**重点论文：** [Sentence-BERT](https://aclanthology.org/D19-1410/)（简述）；[RLMRec](https://arxiv.org/abs/2310.15950)（延伸）。

**深入阅读/进一步实操：** [Sentence Transformers 官方文档](https://www.sbert.net/)。

### F.10 真实LLM重排与可选适配实验〔新增〕

**审阅与改造判断：** 补F.04规则重排到真实模型对照，并为F.08提供可选LoRA/SFT分支；重点统一候选、预算、失败计数，训练分支不作为重排入门先修。

**小节：**

1. 冻结真实候选和测试任务
2. 一个模型的结构化重排接入
3. 顺序置换、重复试验与失败
4. 解释证据和排名分别评分
5. 可选SFT/LoRA与偏好数据
6. 准确率、成本及退化报告

**概念先修：** F.02；F.04；G.10；适配选修另需F.08/E.07。

**实操与交付：** 完成规则/传统排序与真实LLM重排对照，保留完整响应和无效输出；选修在同底座做小适配，冻结调参后再测最终收益。

**本章验收：** 能报告包含失败的端到端质量及总成本；一次成功调用不算实验完成。

**重点论文：** [Large Language Models are Zero-Shot Rankers for Recommender Systems](https://arxiv.org/html/2305.08845v2)（简述）；[Adapting Large Language Models by Integrating Collaborative Semantics for Recommendation（LC-Rec）](https://arxiv.org/abs/2311.09049)（延伸）。

**深入阅读/进一步实操：** [TRL：SFT Trainer](https://huggingface.co/docs/trl/en/sft_trainer)。

## G · 应用与 Agent

### G.01 单次LLM应用：任务契约与三层校验〔深化〕

现有入口：[课程页面](../../llm-application.html)。

**审阅与改造判断：** 已有消息组装、规则候选和语法/schema/任务三层真实检查；规则B直接读取结构化标注且prompt不驱动生成，需显式接真实调用入门和自然语言解析独立评价。

**小节：**

1. 任务、输入、未知分支和完成条件
2. 消息角色与证据边界
3. 提示与少量示例的作用
4. JSON、schema和任务正确性
5. 确定性基线与真实调用接口

**概念先修：** D.01；D.03；D.13；D.14；基础JSON。

**实操与交付：** 保留规则基线，编写六题任务契约和三层校验；接入部分在G.10完成，分别统计自然语言字段解析、格式与任务结果。

**本章验收：** 能说明格式全过而任务仍错；输出文字不能证明外部动作发生。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [JSON Schema：Object](https://json-schema.org/understanding-json-schema/reference/object)；[Anthropic：Building effective agents](https://www.anthropic.com/research/building-effective-agents)。

### G.02 RAG：从切块到可核查引用〔深化〕

现有入口：[课程页面](../../rag.html)。

**审阅与改造判断：** 已有词频余弦、规则重排和正则摘取，检索及引用检查真实执行；补BM25/真实embedding、混合检索、索引更新和无答案集，不把人工向量当稠密模型。

**小节：**

1. 文档身份、版本和切块条件
2. 词频、BM25与稠密表示
3. 初检、混合检索和重排
4. 检索失败与生成失败拆分
5. 引用、当前支持和冲突
6. 真实RAG基线及数据更新
7. RAG-Sequence/Token边缘化与RETRO内部检索架构

**概念先修：** G.01；B.09概念层；C.07可选。

**实操先修与回访：** 首访完成概念、规则或给定记录实验；真实模型部分在G.10–14后回访；代码层共同先修0.03。

**实操与交付：** 在版本化小文档库对比词频/BM25/真实embedding检索，再接一个生成器；分别输出证据召回、引用支持、拒答覆盖和成本。 改变文档先验，比较两条固定文档路径和四条逐token潜变量路径；不把逐token混合写成逐token重新检索。

**本章验收：** 正确数值必须有当前完整证据；重排不能修复未召回材料。 能用新增图解解释机制及其适用边界，不以模型名字或单项数值替代理解。

**重点论文：** [Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks](https://arxiv.org/abs/2005.11401)（简述）；[Dense Passage Retrieval for Open-Domain Question Answering](https://arxiv.org/abs/2004.04906)（延伸）；[Improving Language Models by Retrieving from Trillions of Tokens](https://proceedings.mlr.press/v162/borgeaud22a.html)（简述）。

**深入阅读/进一步实操：** [Anthropic：Building effective agents](https://www.anthropic.com/research/building-effective-agents)。


**2026-10-31发展脉络与图解：** 补原RAG的检索器/生成器训练边界、Sequence/Token边缘化路径交互及RETRO内部chunk检索结构。

**新增操作与理解验收：** 改变文档先验，比较两条固定文档路径和四条逐token潜变量路径；不把逐token混合写成逐token重新检索。
### G.03 工具调用：模型建议到实际执行〔深化〕

现有入口：[课程页面](../../tool-calling.html)。

**审阅与改造判断：** 已有schema、阶段依赖、call ID和结果信封核验；规则限定调用数量与顺序，扩展模型接入时需保留业务契约并重新设计合法动作集合。

**小节：**

1. 工具描述与参数契约
2. 提议、校验、执行和观察
3. call ID与请求身份
4. 并发返回和依赖排序
5. 错误结果、超时与拒绝
6. 真实接口适配与只读白名单

**概念先修：** G.01；G.02；Python函数和JSON。

**实操先修与回访：** 首访完成概念、规则或给定记录实验；真实模型部分在G.10–14后回访；代码层共同先修0.03。

**实操与交付：** 实现两个本地只读工具及结果信封，打乱返回顺序并注入错误参数；真实模型只能提出动作，宿主负责范围检查和记录执行次数。

**本章验收：** 无效参数不执行；每条观察绑定一次真实调用，不能错配或重复消费。

**重点论文：** [Toolformer](https://arxiv.org/abs/2302.04761)（延伸）。

**深入阅读/进一步实操：** [JSON Schema：Object](https://json-schema.org/understanding-json-schema/reference/object)。

### G.04 工作流与Agent循环：ReAct到有界执行〔深化〕

现有入口：[课程页面](../../agent-workflows.html)。

**审阅与改造判断：** 已有固定链和观察驱动规则的真实状态机；将ReAct设为精读，补真实模型决策与可见信息追踪，保留预算、无进展、无可行等不同终止类型。

**小节：**

1. 任务目标、计划、状态和观察
2. 代码工作流与模型动态控制
3. ReAct方法图与实验边界精读
4. 最小行动—观察循环
5. 预算、重复动作与停止条件
6. 固定工作流和模型循环对照

**概念先修：** G.03；D.14；基础状态机。

**实操先修与回访：** 首访完成概念、规则或给定记录实验；真实模型部分在G.10–14后回访；代码层共同先修0.03。

**实操与交付：** 对同一选书任务运行固定工作流、规则循环和真实模型循环；保留每轮可见输入、动作与结果，比较缺货、超时和无解场景。

**本章验收：** 能追溯下一步依赖哪些已知事实；停止不等于任务成功。

**重点论文：** [ReAct: Synergizing Reasoning and Acting in Language Models](https://arxiv.org/abs/2210.03629v3)（简述）。

**深入阅读/进一步实操：** [Anthropic：Building effective agents](https://www.anthropic.com/research/building-effective-agents)。

### G.P1 论文插页：ReAct 与行动—观察循环〔新增〕

插入位置：G.04 之后、G.05 之前；属于 G 篇。

**审阅与改造判断：** 精读将任务规划和环境行动结合的历史贡献，明确论文方法并不提供完整持久化、权限和业务一致性保证。

**小节：**

1. 仅生成答案、仅行动与交替执行的任务差异
2. action/observation 轨迹和环境接口
3. 论文实验与消融能支持哪些结论
4. 工具错误、观察错误与不可靠自评
5. 从 ReAct 思路到现代 harness：还要补哪些系统机制

**概念先修：** G.03；G.04；H.06。

**实操与交付：** 分析一个公开任务轨迹，换成不同工具返回后修改后续动作；评分看动作、观察与结果，不要求暴露或评价模型隐藏思维链。

**本章验收：** 能指出轨迹如何依赖观察，解释 ReAct 的贡献和不能替代的恢复、验证与权限机制。

**重点论文：** [ReAct: Synergizing Reasoning and Acting in Language Models](https://arxiv.org/abs/2210.03629)（精读）。

**深入阅读/进一步实操：** [ReAct 作者项目与示例](https://react-lm.github.io/)。

### G.05 上下文、状态与记忆：模型这一轮看见什么〔深化〕

现有入口：[课程页面](../../context-state-memory.html)。

**审阅与改造判断：** 已有槽位预算、规则摘要、来源校验和JSON往返；页面持久层只是内存模拟。补真实token预算与检索/摘要消融，跨进程保存移至G.12。

**小节：**

1. 上下文、运行状态和存储的边界
2. token预算、保留字段与消息裁剪
3. 摘要的来源、失真和失效
4. 按需检索与长期记忆
5. 压缩前后任务约束核验
6. 写盘恢复接口与G.12衔接

**概念先修：** G.04；D.03；H.05概念层。

**实操先修与回访：** 首访完成概念、规则或给定记录实验；真实模型部分在G.10–14后回访；代码层共同先修0.03。

**实操与交付：** 对同一长对话比较最近窗口、检索和有来源摘要；记录真实token用量和被保留约束，构造摘要遗漏运费/改预算的失败。

**本章验收：** 能定位状态存在而模型未见的信息；摘要不能升级为原始事实。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Anthropic：Effective context engineering](https://www.anthropic.com/research/effective-context-engineering-for-ai-agents)；[Python JSON](https://docs.python.org/3/library/json.html)。

### G.06 反思与验证：谁提供了新证据〔深化〕

现有入口：[课程页面](../../agent-verification.html)。

**审阅与改造判断：** 已有自改、外部反馈修改和检查器缺陷的规则对照；补真实模型重复实验与checker校准，保留“正确被改错”，不将规则演示成绩归因于LLM能力。

**小节：**

1. 初稿、批评、修订与新增信息
2. 自反馈和外部验证区别
3. Schema、算术、事实检查层次
4. 检查器版本与误判
5. Reflexion及自纠错研究边界
6. 真实修订增益和回退

**概念先修：** G.04；G.05；H.06。

**实操先修与回访：** 首访完成概念、规则或给定记录实验；真实模型部分在G.10–14后回访；代码层共同先修0.03。

**实操与交付：** 冻结同一批初稿，比较直接答、自改和外部反馈修改；保留改对/改错矩阵，独立核查checker，并统计额外调用及总成本。

**本章验收：** 能证明修改实质改善而非变长；检查器过期和不完整可被检测。

**重点论文：** [Reflexion: Language Agents with Verbal Reinforcement Learning](https://arxiv.org/abs/2303.11366v4)（简述）；[Large Language Models Cannot Self-Correct Reasoning Yet](https://arxiv.org/abs/2310.01798v2)（简述）。

**深入阅读/进一步实操：** [Anthropic：Building effective agents](https://www.anthropic.com/research/building-effective-agents)。

### G.07 失败恢复与执行边界：先区分尝试和生效〔深化〕

现有入口：[课程页面](../../agent-recovery.html)。

**审阅与改造判断：** 已有内存库存账本、幂等键、确认指纹和回执丢失模拟；补真实网络故障语义与恢复矩阵，跨进程事务实现移至G.12，不能用内存回放证明持久可靠。

**小节：**

1. 入口拒绝、明确失败与未知结果
2. 幂等业务键和单次调用ID
3. 重试、退避、取消与预算
4. 确认绑定具体对象和参数
5. 不可信观察与提示注入
6. 故障矩阵与持久化缺口

**概念先修：** G.03；G.04；G.06。

**实操先修与回访：** 首访完成规则恢复实验；真实进程与业务账本故障在G.12后回访；代码层共同先修0.03。

**实操与交付：** 在教学沙箱比较盲重试、同键重试和查回执；输出尝试数、业务生效数与未知状态，列出客户端/服务端重启所需持久记录。

**本章验收：** 超时不自动当未执行；同键异参拒绝，变更草案会使确认失效。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [AWS：Making retries safe with idempotent APIs](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/)；[RFC 9110 Idempotent Methods](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2)。

### G.08 Agent评估：结果、过程、重复性和成本〔深化〕

现有入口：[课程页面](../../agent-evaluation.html)。

**审阅与改造判断：** 已有配对任务、规则重复试验、全分母与组件消融；补真实随机模型的运行批次、任务级不确定性、人工审核和回归集隔离，不把逻辑毫秒当实测。

**小节：**

1. 任务、trial、grader和环境
2. 最终结果与过程诊断
3. 失败分母、重复通过与配对对照
4. 组件消融和错误分类
5. 成本、时延分位数与不确定性
6. 冻结回归集和真实运行

**概念先修：** G.04；G.06；G.07；M.12。

**实操先修与回访：** 首访完成概念、规则或给定记录实验；真实模型部分在G.10–14后回访；代码层共同先修0.03。

**实操与交付：** 构建包含无答案、冲突、工具错误的冻结任务集；重复运行同版本系统，提交全部trace与任务级汇总，逐例审核grader分歧。

**本章验收：** 超时预算失败均计分母；高通过率能追溯任务版本和完整运行记录。

**重点论文：** [τ-bench](https://arxiv.org/abs/2406.12045v1)（简述）。

**深入阅读/进一步实操：** [Anthropic：Demystifying evals for AI agents](https://www.anthropic.com/research/demystifying-evals-for-ai-agents)。

### G.09 多Agent协作：分工收益与协调代价〔深化〕

现有入口：[课程页面](../../multi-agent-collaboration.html)。

**审阅与改造判断：** 已有串行控制器、并发工作流、多角色规则消息三路对照和版本冲突；补真实独立上下文协作，公平基线应允许单Agent并发工具，不以角色数证明收益。

**小节：**

1. 角色、上下文和执行结构
2. 独立任务、依赖图和并行条件
3. 派工契约、共享证据与消息
4. 重复工作、版本冲突与合并
5. 协调成本与失败传播
6. 单Agent并发基线及消融

**概念先修：** G.08；G.03；基本异步编程。

**实操先修与回访：** 首访完成概念、规则或给定记录实验；真实模型部分在G.10–14后回访；代码层共同先修0.03。

**实操与交付：** 对一项可分解任务比较单Agent并发工具、固定工作流和多Agent；冻结工具槽和预算，注入遗漏子任务与旧证据，报告质量及总工作量。

**本章验收：** 能说明收益来自并行等待还是独立推理；同意不等于独立正确证据。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Anthropic：Building effective agents](https://www.anthropic.com/research/building-effective-agents)；[Anthropic：Multi-agent research system](https://www.anthropic.com/research/multi-agent-research-system)。

### G.10 真实模型接入：从回放到可评估调用〔新增〕

**审阅与改造判断：** 现有G篇没有真实LLM调用；独立补模型适配、版本、错误和录制回放，将供应商接口变动隔离于稳定任务契约，单次连接成功不算Agent完成。

**小节：**

1. 模型接口、版本与配置清单
2. 消息、结构化输出和工具协议
3. 流式、超时、限流与取消
4. 响应录制和确定性执行回放
5. 离线回放与实际采样分开
6. 冻结任务集的接入验收

**概念先修：** G.01；G.03；Python/JSON/HTTP基础。

**实操与交付：** 实现一个模型适配器和无密钥回放模式；用本地只读工具跑冻结任务，保存请求/响应版本及错误，实际采样和回放分别标记。

**本章验收：** 真实响应可绑定输入与版本；流断或超时不被伪装为完整答案。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Anthropic：Tool use overview](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview)；[JSON Schema：Object](https://json-schema.org/understanding-json-schema/reference/object)。

### G.11 最小Agent harness：运行系统的责任分工〔新增〕

**审阅与改造判断：** 补从循环机制到可维护运行系统的缺口；harness作为课程操作性定义，包括模型适配、执行、状态、上下文、守卫、预算与trace，不等同提示词。

**小节：**

1. harness边界与组件职责
2. 不可变任务和动作提议接口
3. 执行前的工具白名单、schema、对象范围与业务契约
4. 状态转换、预算与停止
5. 上下文构建和trace事件
6. 手写运行器与框架对照

**概念先修：** G.04；G.05；G.07；G.10。

**实操与交付：** 构建一个模型接口、一个本地工具和一个任务的最小运行器；逐层替换规则与真实模型策略，输出完整trace和组件契约图。

**本章验收：** 同任务可替换控制器而不绕过业务守卫；检查器不依赖模型自报成功。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Anthropic：Building effective agents](https://www.anthropic.com/research/building-effective-agents)；[LangGraph：Persistence](https://docs.langchain.com/oss/python/langgraph/persistence)。

### G.12 持久执行与恢复：checkpoint和业务账本〔新增〕

**审阅与改造判断：** 现有G.05/G07仅内存恢复机制；补真实文件/SQLite跨进程保存与服务端事务幂等，区分harness checkpoint和业务执行记录，未知结果持续可见。

**小节：**

1. 状态与业务事实分开持久化
2. 事件、checkpoint和恢复位置
3. 幂等键、参数身份与事务账本
4. 调用前后及回执丢失故障
5. 客户端/服务端分别重启
6. 恢复校验、取消与到期策略

**概念先修：** G.07；G.11；文件I/O；SQL事务基础。

**实操与交付：** 实现本地沙箱业务服务与独立运行器存储；在调用前、业务提交后、回执到达前杀进程，分别重启两端并查账，验证不重复生效。

**本章验收：** 首次执行前持久化操作键与参数，重启沿用原键；能从业务账本证明未知回执重试不重复写入，异参冲突拒绝。 收到5xx或超时不自动等于未提交；无明确未提交证据时保持unknown。重启沿用原业务账本，存储丢失另作故障。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [SQLite：Atomic Commit](https://www.sqlite.org/atomiccommit.html)；[AWS：Idempotent APIs](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/)。

### G.13 Agent工具边界：隔离、权限和不可信输入〔新增〕

**审阅与改造判断：** 将G.07提示注入例子深化为可验证执行边界；仅用教学路径和合成工具，不把角色分隔、模型判定或一个拦截提示当安全保证。

**小节：**

1. 输入来源与数据/指令边界
2. 允许工具、对象与参数范围
3. 文件、网络和执行隔离
4. 确认对象、最小权限与结果校验
5. 间接提示注入和证据污染
6. 受控对抗样例与边界回归

**概念先修：** G.03；G.07；G.11。

**实操与交付：** 在专用临时目录和loopback服务设置只读工具，注入恶意文档、路径越界与伪回执；提交拒绝轨迹和正常任务不受损的对照。

**本章验收：** 越界动作由宿主阻止且无业务效果；高模型置信度不会扩大权限。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [OWASP：LLM Prompt Injection Prevention](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html)。

### G.14 harness观测与回归：从trace找到第一处失败〔新增〕

**审阅与改造判断：** 补真实模型harness的可重放证据与持续回归；与G.08统计概念分工，重点事件身份、执行重放、评估隔离和版本变更后的退化定位。

**小节：**

1. 事件schema、run/task/call身份
2. 模型响应录制与执行重放
3. 结果grader、过程断言和隔离
4. 回归集、隐藏验收及污染
5. 质量/成本/时延联合报告
6. 模型、prompt和工具升级诊断

**概念先修：** G.08；G.10；G.11；G.12。

**实操与交付：** 为最小harness制作回归命令与故障集，重放录制响应核对动作和结果；实际重复采样另做批次，并给出一次版本变更的退化报告。

**本章验收：** 重放不重新采样模型；完整分母含失败，grader不能被被测Agent改写。

**重点论文：** [τ-bench](https://arxiv.org/abs/2406.12045v1)（延伸）。

**深入阅读/进一步实操：** [Anthropic：Agent evals](https://www.anthropic.com/research/demystifying-evals-for-ai-agents)。

### G.15 MCP与A2A：互操作不替代运行责任〔新增〕

**审阅与改造判断：** 补协议专题，先有单Agent接口与生命周期再学习互操作；固定规范版本，区分MCP宿主/工具资源连接和A2A任务消息，不将协议接通当安全或正确证明。

**小节：**

1. MCP角色、能力发现和生命周期
2. 工具、资源、会话与错误
3. A2A任务、消息和工件
4. 认证、授权与对象范围
5. 超时、取消及协议版本
6. 本地互操作对照

**概念先修：** G.03；G.11；G.12；G.13；HTTP/JSON基础。

**实操与交付：** 将既有只读工具封装为本地MCP能力，核对同任务输入输出；选修A2A任务交接，记录取消和失败传播，不连接真实私有服务。

**本章验收：** 能指出协议层和harness层分别保证什么；版本不兼容有明确失败。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [MCP specification 2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25)；[A2A specification 1.0.0](https://a2a-protocol.org/v1.0.0/specification/)。

### G.16 长期Agent任务：初始化、交接与增量验收〔新增〕

**审阅与改造判断：** 补跨上下文、跨进程任务组织，保留在Agent篇；以资料核对或教学代码库任务作可选场景，关注外部验收和环境状态，不设独立AI Dev课程。

**小节：**

1. 任务拆分与可验收里程碑
2. 环境初始化和基线快照
3. 交接记录、证据和未决事项
4. 状态漂移与恢复后核对
5. 增量验证、回归与完成条件
6. 长任务harness案例和取舍

**概念先修：** G.05；G.12；G.14；G.09可选。

**实操与交付：** 把一个有限长任务拆成若干可验收单元，中途更换上下文并重启；交付工件、交接包及独立验收记录，核对已完成与待完成边界。

**本章验收：** 新上下文能依据工件继续且不重复副作用；清单完成不能替代最终验收。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Anthropic：Effective harnesses for long-running agents](https://www.anthropic.com/research/effective-harnesses-for-long-running-agents)；[Anthropic：Harness design for long-running apps](https://www.anthropic.com/research/harness-design-long-running-apps)。

### G.17 Jev与有类型决策模型：路由、评分和不确定性〔新增〕

**审阅与改造判断：** 官方文档确认Jev输入state与typed questions，输出Choice/Score/Noul；定位Agent决策组件。结构合法不代表事实正确，性能和校准须本地验证；产品定位若非用户所指则仅此专题待调整。

**小节：**

1. 生成文本与有界决策的接口差异
2. Choice/Score/Noul接口；Noul无独立confidence字段
3. 概率、confidence与校准区别
4. 原子问题及代码组合路由
5. 规则、结构化LLM和Jev对照
6. 拒绝覆盖、分布偏移与执行权限

**概念先修：** G.01；G.08；G.10；G.11；M.06；M.12。

**实操与交付：** 固定文档与模型版本，用离线fixture分别复算Choice选项/置信统计量、Score期望等级/有序分布置信统计量、Noul的yes概率；在冻结教学集比较规则和结构化决策接口。真实Jev API选做，概率校准与按confidence门控的风险—覆盖率分开评估，验证集定阈值后测留出。

**本章验收：** Choice概率(0.6,0.3,0.1)对应confidence 0.4；Score按0/1/2级的(0,0.57,0.43)对应期望1.43、confidence 0.355；Noul无独立confidence。类型合法、置信集中、事实正确和执行权限分别验收。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [TypeSafe：Jev introduction](https://docs.typesafe.ai/introduction)；[TypeSafe：Confidence定义与公式](https://docs.typesafe.ai/confidence)；[TypeSafe：Choice](https://docs.typesafe.ai/primitives/choice)；[TypeSafe：Score](https://docs.typesafe.ai/primitives/score)；[TypeSafe：Noul](https://docs.typesafe.ai/primitives/noul)。

## M · 数学工具箱

### M.01 函数、下标、求和、指数与对数〔保留〕

现有入口：[课程页面](../../math-notation.html)。

**审阅与改造判断：** 已有求和、均值、指数对数和连乘下溢边界；保留全部记号教学，补逐符号到Python表达式的映射与有效分母练习。 本章不强配论文。

**小节：**

1. 函数、输入与参数
2. 下标、集合与代码索引
3. 求和、均值和带权归约
4. 指数、对数与换底
5. 连乘转对数和表示边界

**概念先修：** 无课程先修要求。

**实操与交付：** 将三条公式分别展开为标量、循环和数组表达式；提交逐项值、单位、有效分母及长概率连乘的对数结果。

**本章验收：** 能从记号恢复实际操作；不把未计算项或空集合填入平均分母。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Deep Learning 第 3 章：概率与信息论](https://www.deeplearningbook.org/contents/prob.html)。

### M.02 向量、范数、点积、夹角〔保留〕

现有入口：[课程页面](../../vectors-geometry.html)。

**审阅与改造判断：** 已有范数、投影、旋转、缩放及零向量余弦边界；补高维手算和二维投影误导反例，保持相似度不能自动等同语义的限制。 本章不强配论文。

**小节：**

1. 向量坐标、维数和单位
2. 范数与欧氏距离
3. 点积、夹角与余弦
4. 投影、正负缩放和零向量
5. 共同旋转不变与高维表示

**概念先修：** M.01。

**实操与交付：** 构造点积相同但余弦不同的两组向量；对三维数据画二维投影并比较原空间排名，输出距离表及可解释边界。

**本章验收：** 能选择并计算相似度；解释零向量和降维图无法支持的结论。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Deep Learning 第 2 章：线性代数](https://www.deeplearningbook.org/contents/linear_algebra.html)。

### M.03 矩阵乘法、转置、张量形状与轴〔保留〕

现有入口：[课程页面](../../matrix-shapes.html)。

**审阅与改造判断：** 已有矩阵乘法、转置次序、广播与归约；补从行样本到层权重存储约定的转换，维持形状合法还需检查轴语义的主线。 本章不强配论文。

**小节：**

1. 矩阵元素、行列与轴含义
2. 行列点积及乘法形状
3. 转置、复合映射与次序
4. 广播和保留维度归约
5. batch矩阵到网络投影

**概念先修：** M.01；M.02。

**实操与交付：** 给非方形输入与权重写逐元素乘法并和NumPy比较；转换行/列样本约定，提交中间shape表和转置错误反例。

**本章验收：** 能写清所有收缩轴；不会以方阵shape相同证明计算相同。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Deep Learning 第 2 章：线性代数](https://www.deeplearningbook.org/contents/linear_algebra.html)；[NumPy 广播规则](https://numpy.org/doc/stable/user/basics.broadcasting.html)。

### M.04 导数、偏导与梯度〔保留〕

现有入口：[课程页面](../../derivatives-gradients.html)。

**审阅与改造判断：** 已有割线/切线、差分失效和真实梯度步；补多参数方向导数及差分步长扫描报告，保留局部下降不保证任意有限步下降的条件。 本章不强配论文。

**小节：**

1. 平均变化率与导数极限
2. 固定其余变量的偏导
3. 梯度、方向导数和局部线性化
4. 前向/中心差分及误差平衡
5. 不可微点和过大梯度步

**概念先修：** M.01；M.02。

**实操与交付：** 对同一多项式扫描差分步长，比较解析梯度与数值误差；再挑两种学习率核对真实损失，交付误差曲线和反例解释。

**本章验收：** 能区分函数值与变化率；合理设置差分而不追求无限小步长。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [D2L 微积分](https://d2l.ai/chapter_preliminaries/calculus.html)。

### M.05 链式法则、Jacobian 与反向累加〔深化〕

现有入口：[课程页面](../../chain-rule-jacobian.html)。

**审阅与改造判断：** 已有非方形Jacobian、JVP/VJP和共享路径差分核对；补框架API与不显式构造完整Jacobian的实现练习，强调种子定义目标。 本章不强配论文。

**小节：**

1. 复合函数与局部链式法则
2. Jacobian行列与形状
3. JVP传方向、VJP传敏感度
4. 共享变量和多路径累加
5. 独立有限差分及框架核对

**概念先修：** M.03；M.04。

**实操与交付：** 用2→3→1函数手算JVP/VJP，再调用自动微分核对；提交形状、种子和累加表，并解释改变反向种子为何不改变前向值。

**本章验收：** 能写出Jd与Jᵀc的输入输出；解释反传不必保存完整Jacobian。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [JAX Autodiff Cookbook](https://docs.jax.dev/en/latest/notebooks/autodiff_cookbook.html)。

### M.06 概率、条件概率、独立性与 Bayes〔保留〕

现有入口：[课程页面](../../probability-bayes.html)。

**审阅与改造判断：** 已有四格频数、条件方向、Bayes与基础比例反例；补条件连乘和序列建模小桥接，维持独立、互斥、因果的严格区别。 本章不强配论文。

**小节：**

1. 样本空间、事件与频数
2. 联合、边缘和条件分母
3. 概率链式法则
4. 独立、互斥和条件独立
5. Bayes与基础比例变化

**概念先修：** M.01。

**实操与交付：** 用频数表核对双向条件概率，改变基础比例再算后验；为三个token写条件连乘，交付明确分母和条件的推导表。

**本章验收：** 能说明P(A|B)与P(B|A)不同；不由相关性推出因果。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Deep Learning 第 3 章：概率与信息论](https://www.deeplearningbook.org/contents/prob.html)。

### M.07 随机变量、期望、方差与协方差〔保留〕

现有入口：[课程页面](../../random-variables-moments.html)。

**审阅与改造判断：** 已有随机变量、联合矩、实际采样及组内优势；保留独立性与样本方差边界，补小批梯度估计和EMA前置，避免与强化学习主课重复。 本章不强配论文。

**小节：**

1. 随机结果到数值变量
2. 期望、二阶原始矩与方差
3. 协方差、相关及零方差
4. 线性变换和样本均值波动
5. 描述统计、估计与独立单位
6. 组内标准化及随机梯度入口

**概念先修：** M.06。

**实操与交付：** 执行独立采样与复制样本两种实验，比较均值波动；手算一组梯度的一二阶矩及奖励标准化，输出单位和分母说明。

**本章验收：** 能分开E[X²]与Var(X)；知道复制观测不会增加独立信息。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Deep Learning 第 3 章：概率与信息论](https://www.deeplearningbook.org/contents/prob.html)。

### M.08 似然、最大似然与 MAP〔保留〕

现有入口：[课程页面](../../likelihood-map.html)。

**审阅与改造判断：** 已有Bernoulli MLE、Beta后验/MAP、密度变换与L2对应；保留端点和坐标依赖解释，补连接BCE和正则系数随sum/mean变化的迁移题。 本章不强配论文。

**小节：**

1. 固定数据与似然函数
2. MLE、log-likelihood及损失
3. 先验、后验、MAP与预测
4. 边界解、无数据与不唯一
5. 密度变换和MAP坐标依赖
6. Gaussian先验与L2系数

**概念先修：** M.01；M.06；M.07。

**实操与交付：** 复算1110的MLE、MAP及后验预测；改变先验并核对密度，另推导sum/mean目标的L2系数，提交解析与数值表。

**本章验收：** 能区分参数概率与数据似然；知道峰密度大于1不是概率非法。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [SciPy Beta 分布](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.beta.html)。

### M.09 熵、交叉熵与 KL 散度〔保留〕

现有入口：[课程页面](../../entropy-cross-entropy-kl.html)。

**审阅与改造判断：** 已有支持冲突、bit/nat、稳定log-softmax及真实logits下降；补接口方向和不同归约迁移题，避免重复现有严格数值边界讲解。 本章不强配论文。

**小节：**

1. 惊讶、熵和信息单位
2. 交叉熵与KL分解
3. 方向、支持与无限损失
4. Softmax交叉熵对logits的梯度：预测概率减目标概率及成立条件
5. 硬/软标签及batch归约
6. 稳定数值和显示零的解释

**概念先修：** M.01；M.06；M.08。

**实操与交付：** 复算三信号账本并核对框架CE/KL的输入顺序与归约；构造支持冲突和极端logits，提交有限/无限/显示零的分类表。

**本章验收：** 能说明CE最小值不必为0；不把KL当对称距离或将浮点零当数学零。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Deep Learning 第 3 章：概率与信息论](https://www.deeplearningbook.org/contents/prob.html)。

### M.10 投影、秩、SVD 与低秩近似〔深化〕

现有入口：[课程页面](../../low-rank-svd.html)。

**审阅与改造判断：** 已有二维SVD、最佳低秩重构及数值秩边界；补矩形矩阵/截断SVD和PCA/LoRA用途的明确区分，不暗示低秩更新等于分解预训练权重。 本章不强配论文。

**小节：**

1. 投影、列空间与秩
2. 奇异方向与矩形SVD
3. 截断和Frobenius最优性
4. 数值秩、容差与退化方向
5. PCA、观测矩阵分解与LoRA的目标差别

**概念先修：** M.02；M.03。

**实操与交付：** 将二维例迁移矩形矩阵，绘制截断阶数/重构误差曲线；另核对BA更新秩上界，提交两个目标为何不能互换的说明。

**本章验收：** 能核对SVD形状及误差；区分代数秩、数值秩和任务质量。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Deep Learning 第 2 章：线性代数](https://www.deeplearningbook.org/contents/linear_algebra.html)。

### M.11 优化几何：Taylor、曲率、凸性与 Hessian〔进阶〕〔保留〕

现有入口：[课程页面](../../curvature-hessian.html)。

**审阅与改造判断：** 已有Taylor切片、Hessian、鞍点、Newton失败及真实更新；保留进阶定位，补条件数与预条件的解释入口，不将局部曲率直接外推全网络。 本章不强配论文。

**小节：**

1. 一阶与二阶Taylor近似
2. Hessian、特征方向和方向曲率
3. 凸性、局部极值及退化反例
4. 二次目标的稳定步长与条件数
5. Newton与预条件的局限

**概念先修：** M.04；M.05；M.10。

**实操与交付：** 在可解析二次目标计算特征值和稳定步长区间，比较原坐标与缩放坐标轨迹；再构造Newton非下降例，提交条件和真实损失。

**本章验收：** 能给局部结论写出假设；解释平坦、鞍点和病态尺度的差别。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [Boyd 与 Vandenberghe：Convex Optimization](https://web.stanford.edu/~boyd/cvxbook/bv_cvxbook.pdf)。

### M.12 统计估计、置信区间与实验检验〔深化〕

现有入口：[课程页面](../../statistical-evidence.html)。

**审阅与改造判断：** 已有完整bootstrap枚举、覆盖率与配对随机化检验；补真实多种子/样本/用户三层不确定性的选择，保留检验设计前提，不机械套p值。 本章不强配论文。

**小节：**

1. 估计量、标准误和独立单位
2. Bootstrap区间及覆盖解释
3. 配对比较与随机化分派
4. 零假设、效应量与p值边界
5. 重复使用验证和多重比较
6. 模型实验中的样本与训练随机性

**概念先修：** M.06；M.07。

**实操与交付：** 对一个固定模型比较任务级配对bootstrap，另报告训练种子波动；提交区间、效应量、抽样单位和设计假设，展示复制行导致的错误。

**本章验收：** 能为问题选重抽样单位；不会把95%区间解释为固定参数的后验概率。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [SciPy bootstrap](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.bootstrap.html)。

### M.13 指数移动平均、矩估计与偏差修正〔新增〕

**审阅与改造判断：** 现有M篇已有矩与期望，但EMA及偏差修正分散在B.05；新增可随用回补的数学专题，支持动量、RMSProp/Adam与运行统计。 本章不强配论文。

**小节：**

1. 普通均值、滑动均值与EMA
2. 递推展开和几何级数
3. β、记忆长度近似与响应滞后
4. 零初始化偏差及修正条件
5. 一阶矩、二阶矩和中心化方差
6. 非平稳序列与优化器状态

**概念先修：** M.01；M.07。

**实操与交付：** 对常量、突变和带噪序列逐项算EMA及偏差修正；提交权重和、响应曲线与三步Adam矩表，明确平稳期望假设和非平稳局限。

**本章验收：** 能推导1−βᵗ；解释二阶EMA不是中心化方差，也不是完整Hessian。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [D2L 第 12 章：优化算法](https://d2l.ai/chapter_optimization/index.html)。

### M.14 数值稳定、浮点精度与可靠归约〔新增〕

**审阅与改造判断：** 数值稳定内容已散落M.01/M.09等章；新增统一连接dtype、归约误差与梯度检查的工具专题，为真实框架实验服务，不替代既有数学边界。 本章不强配论文。

**小节：**

1. 浮点表示、舍入及动态范围
2. 溢出、下溢和灾难性消减
3. 稳定Softmax、log-sum-exp与范数
4. 归约次序、有效项和容差
5. float64参考与梯度检查
6. dtype变化和混合精度入口

**概念先修：** M.01；M.03；M.04。

**实操与交付：** 对极端logits、近等数相减及长向量归约比较float32/64；输出参考值、绝对/相对误差和容差，定位一处NaN的首次发生操作。

**本章验收：** 能区分模型错误与数值误差；不用逐位相等作为跨设备一致性的通用要求。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [PyTorch 2.9 数值精度](https://docs.pytorch.org/docs/2.9/notes/numerical_accuracy.html)。

## P · 综合项目

### P.01 综合项目：可复现的小型推荐系统〔深化〕

现有入口：[课程页面](../../small-recommender-project.html)。

**审阅与改造判断：** 已有28参数MF、曝光BCE排序、召回重排与完整分母消融；保留浏览器可解释项目，扩展脚本化真实数据、写盘恢复和冷启动验证，人工内容向量不能充当LLM结果。

**小节：**

1. 版本化数据与时点审计
2. 热门、协同和MF训练
3. 召回与冻结排序特征
4. MMR约束和候选上限
5. 端到端评价与单组件消融
6. 工件保存、恢复与交付报告

**概念先修：** C.01至C.10；B.03；C.11概念层。

**实操与交付：** 把现有八阶段链导出为可重复脚本，保存输入、模型、标准化及索引身份；用固定数据和冷启动切片评估，重新加载后重现列表与指标。

**本章验收：** 召回遗漏保留完整正例分母；上游更新使派生索引和排序状态失效。

**重点论文：** [Collaborative Filtering for Implicit Feedback Datasets](https://yifanhu.net/PUB/cf.pdf)（延伸）。

**深入阅读/进一步实操：** [Google 推荐系统课程](https://developers.google.com/machine-learning/recommendation/overview)。

### P.02 一个语言模型怎样学习〔深化〕

现有入口：[课程页面](../../tiny-language-model-project.html)。

**审阅与改造判断：** 已有独立语料/初始化的212参数全训练、严格JSON恢复、生成、同任务全量/LoRA及Node示例；基础可独立结业。保留浏览器路线，新增E.15/16框架路线与文件交付，不删除原功能。

**小节：**

1. 任务契约、固定词表/公开语料与数据切分
2. 浏览器路线：标签、全模型训练和基线
3. 生成、错误诊断、完整恢复与训练报告
4. 框架路线：E.15模型及文件/新进程恢复
5. 适配扩展：E.16全参数与LoRA公平对照
6. 复现包、证据边界与独立口头答辩

**概念先修：** D.02；D.09；D.12；E.02；D.13；H.06基础部分；E.06/E.07（适配扩展）；E.15/E.16（框架路线）。

**实操与交付：** 交付一份可复跑项目包：数据与模型身份、配置、日志、checkpoint、生成样例、恢复比较、留出报告；浏览器和框架分别验收，适配扩展单列完成状态。

**本章验收：** 他人按说明可复现下一次更新及评价结果；能说明训练/留出/适配的差异，不由六词表成功外推通用语言能力。

**重点论文：** 本章不另设必读论文，以概念、实践或官方资料为主。

**深入阅读/进一步实操：** [PyTorch保存与加载](https://docs.pytorch.org/tutorials/beginner/saving_loading_models.html)；[Stanford CS336](https://cs336.stanford.edu/spring2025/)。

### P.03 综合项目：有证据、可恢复的推荐助手〔深化〕

现有入口：[课程页面](../../recommender-assistant-project.html)。

**审阅与改造判断：** 已有12题规则闭环、5策略消融与独立结果判卷；validateAction精确匹配propose，grade依赖executionMatches确定重放。接LLM须拆开规则一致性与业务正确性，不能直接沿用全部checker。

**小节：**

1. 固定任务、目录和推荐约束
2. 工具提议与合法动作集合重构
3. 回执、来源、时点和观察核验
4. 推荐结果与解释独立判卷
5. 录制响应重放及实际模型重复运行
6. 持久恢复、失败分母和项目交付

**概念先修：** P.01概念层；G.03；G.08；G.10；G.11；G.12；G.14。

**实操与交付：** 保留原规则项目作为基线，新增模型控制器接口与自然语言解析评价；录制真实响应供执行重放，独立结果标准和沙箱业务守卫继续验证，并完成故障集。

**本章验收：** 能拒绝伪造回执和越界动作；结果判卷不依赖规则策略同轨迹或模型自报成功。

**重点论文：** [ReAct](https://arxiv.org/abs/2210.03629v3)（延伸）。

**深入阅读/进一步实操：** [Anthropic：Building effective agents](https://www.anthropic.com/research/building-effective-agents)；[Google 推荐系统课程](https://developers.google.com/machine-learning/recommendation/overview)。

