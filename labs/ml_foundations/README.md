# A.01–A.06：从页面手算到真实数组与损失接口

普通电脑或 Mac 的 CPU 即可；GPU 是后续选修，不是本实操前置。先完成 [0.03 环境](../../environment-setup.html)，使用项目 `.venv`，不安装全局依赖。固定 NumPy 2.3.5 / PyTorch 2.9.1、float64、单 CPU 线程；最大数据集合 224 个一维样本，模型至多 9 参数。首次导入框架可能比计算更慢；本次整套运行在工具记录中不足 1 秒，这不是跨机器性能承诺，给普通电脑预留约一分钟和框架运行时内存即可。无外部数据、网络、模型 API 或下载。

从**仓库根目录**运行：

```sh
.venv/bin/python labs/ml_foundations/run.py --out lab-runs/ml_foundations
.venv/bin/python -m unittest discover -s labs/ml_foundations -p 'test_*.py' -v
```

`report.json` 保存全部步骤、划分ID、错误行和分母；`summary.json` 是紧凑摘录；`regression-curves.csv` / `separable-curves.csv` 保存两组曲线；`reliability.csv` 与 `reliability.svg` 保存实际测试分箱。命令会覆盖指定输出目录中的同名报告，使用另一个 `--out` 可保留新一轮。源码和 CSV 的 SHA256、实际版本保存在 metadata。所有数据是公开教学数据，运行流程的“test”表示职责隔离，并非对读者不可见的盲测。

## A.01 保留原例，新增独立最小二乘对照

五点、初值 `w=-.6,b=2.8,eta=.1` 与网页一致，MSE 分母5，不带1/2。`A01.original.history` 包含步0到40；先手算 `g=[-7.48,4.2]`，同步更新得到 `[.148,2.38]`，MSE=5.342368，再核对输出。`numpy.linalg.lstsq` 直接求带截距设计矩阵的最小二乘，避免显式逆矩阵。解析解 `[1.27,.7]`，最小MSE=.0022；优化收敛不要求残差为0。

迁移点 `x=[-1,0,1,2], y=[0,1,1,4]` 先独立解两条正规方程，再看 `transfer`：解析 `[1.2,.9]`，MSE=.45，300步迭代比较。它是另一组拟合练习，不是前一模型的测试成绩。`rank_deficient` 的全1特征与截距重合，`rank=1`；预测可确定而参数不唯一，lstsq返回最小范数解不代表恢复真实机制。

## A.02 可审查的数据与 Pipeline

[data.csv](data.csv) 与网页8行完全相同，记录 ID、实体、时间、缺失值和标签。`split_manifest` 提供种子17随机行切分、按实体切分、按时间切分；三者不是竞赛候选，各自回答不同部署问题。报告保留每行归属、实体交叉、时间顺序；随机行划分不自动满足后两种目标。

`TablePipeline` 是本实验的 NumPy 类，**不是执行 scikit-learn Pipeline**。先切分，再从训练观察值求缺失均值；填补后总体方差包含缺失行的0贡献；变换验证/测试时复用统计。拟合岭回归目标为 `Σ(yhat-y)^2 + λw²`，截距不罚，使用增广最小二乘。若改成平均MSE，匹配正则强度需 `λ_mean=λ_sum/n`。候选 `[0,1,10]` 只比较验证MSE，12位小数相同时取较小λ；冻结选择后才算最终测试与训练均值基线。

`invalid_all_data` 是明确无效的对照：预处理读取全部特征（不必读取测试标签也会泄漏），实际重新训练并保留误差，不能挑较好数字当有效结论。合法默认均值2，泄漏均值5；泄漏不必令分数变好。独立测试将测试标签整体加1000，验证候选和所选参数必须不变；测试误差应改变。全缺失训练特征拒绝拟合，常数列scale回退1。

迁移：要预测“老用户下一次”，时间优先；要预测“未见用户”，实体隔离优先。若两者都需要，必须设计同时满足的划分。读者已查看本CSV的测试结果后，研究结论需要另收未来/独立样本、锁定方案再一次评价，不能靠改名重新获得盲测。

## A.03 相同函数，不同坐标的优化轨迹

训练四行、验证两行与网页一致，初始 `w=[.5,.25],b=1`，两路从相同预测出发，目标半MSE，均100步、η=.1。训练均值 `[2,2]`、标准差 `[1,1]`；标准坐标初始 `theta=[.5,.25],beta=2.5`。首步原梯度 `[-18.5,-19.75,-8.5]`，标准梯度 `[-1.5,-2.75,-8.5]`。逐步报告标准坐标和反变换原参数，在未见输入 `[5,-2]` 上也检查预测恒等。

第二特征单位改为100倍时先把对应权重除100，以保持初始函数；同η的原坐标首步仍可能大幅增加损失。常数列标准化后为0，不能据此识别其独立系数。导出曲线只比较这个固定设计与预算，不声称标准化在所有问题上必然更快；条件数/曲率接 M.11。

## A.04 从 Bernoulli 到 PyTorch

`logistic_train` 使用真实 autograd，目标 `mean BCE + λw²/2`，截距不罚，η=.5。原6行重叠数据首步 `w=5/24,b=0`。`extreme` 用±1000搭配正确/错误标签，手写稳定式与 `binary_cross_entropy_with_logits` 逐样本对照 `[0,1000,1000,0]`，不用概率裁剪替换原目标。

可分数据分别 λ=0 / .1 各200步；保留每步权重、梯度和目标。无正则下持续增大的权重与下降的BCE并不表示存在有限最大似然解，也不表示概率已校准；不根据验证/测试选择迭代次数。原页面阈值控件仍只改变决策，不更新权重。

## A.05 类别、样本与有效位置三种轴

原三类6样本，`X[6,2] @ W[3,2].T + b[3] → logits[6,3]`；零初值、η=.3，九参数首步由框架求导。手写梯度可用 `(P-one_hot).T@X/6` 对照。另用两行非零logits核对整数硬标签、one-hot标签、软标签、sum/mean；软标签每行非负且和1。PyTorch不会替学习者充分检查概率目标，构造合法目标是调用者责任。

错误例用 `q[0]` 广播到所有行：形状合法但第二行语义错误，实际错误损失与修正后损失都保留。`masked` 的三行目标 `[2,-100,0]` 仅两行有效，分母2，不除3或类别数3。无权重整数标签时API `ignore_index` 满足这个口径；类别权重与软标签需要另声明归约。`all_ignored` 返回 loss=null、update_allowed=false，先阻止无监督目标的更新，不把框架NaN记成0。

## A.06 固定模型 → 校准 → 阈值 → 最终评价

种子619，一维合成 `x~N(0,1), y~Bernoulli(sigmoid(1.4x-.2))`，独立抽取 train64 / calibration48 / threshold48 / test64，ID互斥。只在train拟合100步逻辑回归；固定乘3的logit置信度扭曲是**事先声明的教学故障**，没有按测试挑倍率。

冻结模型后，只用calibration拟合 `logT`，Adam η=.05、120步、T范围[.1,10]，不早停、不按测试选择温度。只用threshold集合按 `FP+2FN` 从[.2,.35,.5,.65,.8]选阈值，相同时取较小值。之后才报告test；模型从此不再训练。报告同时保留原始/校准后的NLL、二元Brier、AUC、5箱ECE和每箱数量、完整混淆矩阵、全部错例；空precision/recall为null。另列10箱ECE，不能跨不同分箱直接宣称优劣。

本次选择阈值.2后测试全判正，30个FP、0个FN，64条全部进入代价分母。它是固定验证选择的真实结果，不是“校准成功”的口号。正温度保持精确实数排序，但有限浮点饱和可能合并分数；本次AUC不变经过检查。较低NLL/Brier也不单独证明概率可靠性，可靠性图是小样本描述，没有置信区间。

`shifted_failure` 单独构造4条校准全对、4条评价全反标签的分布变化反例；拟合使T降低，校准NLL下降而评价NLL升高。保留所有4条分母，不把这个反例混入主实验或推广成“校准总会失败”。温度不能修复排序/标签/分布错误。

## 来源与验收

- [NumPy lstsq](https://numpy.org/doc/2.3/reference/generated/numpy.linalg.lstsq.html)
- [PyTorch BCEWithLogitsLoss](https://docs.pytorch.org/docs/2.9/generated/torch.nn.BCEWithLogitsLoss.html) / [CrossEntropyLoss](https://docs.pytorch.org/docs/2.9/generated/torch.nn.CrossEntropyLoss.html)
- [scikit-learn 预处理与泄漏](https://scikit-learn.org/stable/common_pitfalls.html) / [概率校准](https://scikit-learn.org/stable/modules/calibration.html)
- [Guo等，2017：温度缩放论文](https://proceedings.mlr.press/v70/guo17a.html)。这里只实现标量温度拟合，不复现论文神经网络数据集/效果。

独立检查覆盖手算梯度、最小二乘、测试标签非干扰、未见点坐标不变、极值稳定、有效分母、AUC排序不变及校准失败。它们不代替页面浏览器与学习者迁移验收。实际运行记录见 [VERIFICATION.md](VERIFICATION.md)。
