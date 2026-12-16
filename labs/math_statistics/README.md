# M.07–M.12 数值与统计实操

先完成[0.03](../../environment-setup.html)，从仓库根目录运行：

```sh
.venv/bin/python labs/math_statistics/run.py --output lab-runs/math_statistics
.venv/bin/python -m unittest discover -s labs/math_statistics -p 'test_*.py' -v
```

复用PyTorch2.9.1、NumPy2.3.5、CPU float64、单线程；仅固定公开数值或固定种子的合成数据。无依赖安装、SciPy执行、真实数据下载、模型API或GPU。重跑会替换指定目录中本实验同名输出。`report.json`保存全部数据与中间结果；`svd-errors.csv/.svg`保存截断误差；`seed-effects.csv`保留全部训练种子结果。

M.07/M.08/M.09/M.11保留原课程主体，只补框架桥接和具体迁移；M.10/M.12深化矩形SVD、目标区别及统计单位。所有原网页交互与题目保留。本实操不能代替原页的完整边界教学或独立作业。

## M.07 随机变量、期望、方差与协方差

复用原联合分布X=[0,1,2,3]、Y=[0,2,1,3]、权重[1,2,1,4]，核对E[X]=2、E[X²]=5.25、Var(X)=1.25及协方差。另把固定θ处的标量梯度设为等概率1或3，完整枚举4次独立有放回抽样的16组批均值：方差.25；只抽1次后复制4份：方差1。NumPy种子29另外实际采样2000组，模拟方差单独报告，不要求与理论精确相等。

奖励[1,2,3,4]用torch.var(correction=0)得描述方差1.25、correction=1得样本方差5/3；单点的无偏样本方差未定义，不填0。固定β=.5的梯度EMA与平方EMA前两步保留未修正和偏差修正值；原始二阶矩不是中心方差。单位随原量变化：X的方差是X单位平方，Cov(X,Y)是两单位之积。

迁移：梯度条件期望等于全量梯度需均匀抽样、固定参数等条件；训练历史相关、复制用户或非均匀抽样须另推导，不能直接除batch大小。

## M.08 似然、最大似然与MAP

固定有序Bernoulli记录1110，θ=.75、logit=ln3。BCEWithLogits sum核对−ln(.75³×.25)，mean再除4，不添加无序计数事件的组合系数。Beta(2,2)先验更新为Beta(5,3)，使用torch.distributions.Beta.log_prob核对网格密度；θ坐标MAP=2/3、后验预测5/8、峰密度560/243。密度大于1不是概率越界，no-data和无界边界用文字报告，不假装都有唯一有限MAP。

另一个Gaussian权重先验例与Bernoulli参数分开：4条½(w−1)²、先验方差2；sum惩罚w²/4，整体除4后的mean惩罚w²/16。两者最优w=8/9；只除数据项保留w²/4，最优w变2/3。w=3处实际目标和梯度全部保留，证明确实是不同目标。相同最优点不保证同学习率更新轨迹相同；AdamW不自动等价于这个MAP目标。

## M.09 熵、交叉熵与KL散度

固定p=[.5,.25,.25]、q=[.25,.25,.5]，复制成[N=2,C=3]。`kl_div(logq,p)`计算数学KL(p||q)，input必须是logq；`cross_entropy(logits,p)`接受logits与归一化软目标。保存每项KL、sum、batchmean和元素mean：sum=2×单行KL、元素mean=batchmean/3。没有类别权重、label smoothing或ignore项；其他张量轴和有效分母需另定义。

这组p/q由于对称交换恰好双向KL相同，不能用它证明KL对称。另用p=[.8,.2]、q=[.5,.5]实际调用双向KL展示不相等。logits梯度在目标固定且每行和1时为q−p；实操零logit单行梯度[−1/6,1/12,1/12]。

极端logits[1000,0,−1000]的稳定log-softmax为[0,−1000,−2000]，原p的CE为750 nat；末项exp显示0不代表数学支持为0。精确支持冲突产生无限项，两个精确0项需按约定处理；本实操记录边界，不把NaN填成0伪装有效结果。

## M.10 投影、秩、SVD与低秩近似

固定矩形A=[[3,0],[0,1],[0,0]]，NumPy `full_matrices=False`返回U[3,2]、s[2]、Vh[2,2]。r=0/1/2逐阶重构，误差√10/1/0，平方等于舍弃奇异值平方和。CSV保留重构矩阵，SVG给出阶数/误差，不要求奇异向量符号与另一库相同。退化奇异值下的方向不唯一边界仍看原页。

B=[1,2,3]^T、A=[2,−1]的BA为3×2秩1，因子5参数、密集6元素。仅证明秩上界，没有训练下游目标，更不是对预训练W0做SVD。LoRA仍保留W0，低秩参数不等于全模型存储。PCA例另先中心化，再计算奇异值；记录被减掉的特征均值。diag(1,1e−12)的代数秩2，数值rank在tol1e−14/1e−10下为2/1；任务质量不能由阈值或秩直接推出。

## M.11 优化几何：Taylor、曲率、凸性与Hessian

真实torch.func.hessian和eigvalsh核对f(u,v)=½u²+50v²，H=diag(1,100)、κ=100，固定正定二次的统一稳定步长区间0<η<.02。独立二阶方向差分核对d=[.6,.8]的d^THd=64.36。

从[1,1]走8步：原坐标SGD η=.015；z=[u,10v]坐标SGD η=.5，映回原坐标等于P=diag(1,.01)的预条件更新；不稳定η=.025作为失败对照。三条轨迹保留每步点和真实loss，不称为同超参公平性能排名。理想预条件依赖本例已知二次结构，不推断Adam等于逆Hessian。

鞍点例s=.5(u²−v²)、[1,2]，实际线性求解得Newton p=[−1,−2]，g·p=3，loss从−1.5到0；方向非下降。一般非线性函数的一点H不能保证后续全程稳定。奇异/退化和区域凸性边界继续沿用原页。

## M.12 统计估计、置信区间与实验检验

真实CPU训练程序：A为Linear(2,1)，B为Linear(2,8)-tanh-Linear(8,1)；48个固定训练样本、合成目标x1*x2+.3*x1，mean半平方损失，Adam lr=.03、60次全批更新。种子11/22/33均实际重新训练两个模型；每条读取2880训练样本。目标是演示估计单位，架构参数/算力不同，不做算法排名。无验证集选择或按结果删seed；预先固定seed11作为条件于模型的区间对象。

三个问题分别报告：

1. **固定模型、独立任务**：16个独立合成任务，两模型同一task ID上的loss配对。效应A−B，正数表示B的loss较小。配对bootstrap每次抽同一索引到两模型；2000重抽样、seed29、percentile区间，nearest-rank取2.5%/97.5%端点。此小样本近似覆盖不保证95%，也不是SciPy默认BCa。
2. **固定数据、训练随机性**：列出三个种子的真实loss和效应，报告描述性样本标准差。不把16任务×3种子当48份独立训练，不用3个seed给可靠总体CI。
3. **独立用户、相关会话**：另生成8个独立用户的特征基点，每人3条有共享基点的会话；对每用户平均loss差重抽样，单位8用户。错误地按24会话独立重抽的区间并列保留。用户均值等权与会话等权是不同估计目标；本例会话数相同，不替不等会话情形承诺等价。

另把16任务每条复制4份。正确按来源聚合再配对重抽样，保持原区间；错误逐行重抽64份会虚构精度。本报告保留每个差值、单位、重抽样次数及结果，不只给最终区间。没有A/B随机分派设计，所以不自动附p值；网页原配对随机化实验有自己的明确分派契约，两者不混用。

独立迁移：解释任务、种子、用户三层各自条件于什么；说明同一任务跨多个seed的依赖；为新的平均用户或平均任务目标选择单位。重抽样不能纠正测试集选择偏差，也不把频率区间解释成固定参数的后验概率。

## 官方依据

- [torch.var](https://docs.pytorch.org/docs/2.9/generated/torch.var.html)、[PyTorch distributions](https://docs.pytorch.org/docs/2.9/distributions.html)。
- [CrossEntropyLoss](https://docs.pytorch.org/docs/2.9/generated/torch.nn.CrossEntropyLoss.html)、[KLDivLoss](https://docs.pytorch.org/docs/2.9/generated/torch.nn.KLDivLoss.html)。
- [NumPy2.3 SVD](https://numpy.org/doc/2.3/reference/generated/numpy.linalg.svd.html)、[torch.func.hessian](https://docs.pytorch.org/docs/2.9/generated/torch.func.hessian.html)。
- [SciPy bootstrap说明](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.bootstrap.html)：用于核对配对重抽样及方法区别；本实操自行实现公开percentile算法，不依赖SciPy、不声称运行BCa。

本次实际 CPU 运行的可版本控制记录：[完整数值报告](evidence/report.json)、[紧凑汇总](evidence/summary.json)。源代码身份与环境见报告元数据；这些是固定教学样本证据，不代替浏览器或学习效果验收。
