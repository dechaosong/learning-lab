# 六章基础模型的真实PyTorch桥接

先完成[0.03](../../environment-setup.html)。从仓库根目录运行，复用仓库`.venv`，不另建环境、不下载数据：

```sh
.venv/bin/python labs/foundations/run.py suite --output lab-runs/foundations
.venv/bin/python -m unittest discover -s labs/foundations -p 'test_*.py' -v
```

参考Python3.12、PyTorch2.9.1，CPU float64、单线程、确定性算法。脚本只用标准库与PyTorch。每次执行会替换指定目录中的本实验同名产物；输出不纳入Git。`report.json`按B01/B02/B03/B04/B06/B07保存完整数值；`training.csv`为60轮真实训练日志，`initialization-diagnostics.csv/.svg`为逐层诊断表和可离线打开的数值图。网页原实验仍是独立JS实现，不会调用这些脚本。

## B.01 神经元、MLP与激活函数

复用网页2→2→1九参数见证：W两行[1,1]，b=[0,−1]，v=[2,−4]，c=−1，四行XOR输入。对照Python标量循环和Tensor的`X @ W.T`，导出Z、H、logit、概率；另对照linear与折叠单仿射。保留tanh全零、双ReLU负区两种起点的梯度，并导出sigmoid/tanh/ReLU值与导数表。

验收：四个logit为[−1,1,1,−1]；linear为[3,1,1,−1]。全零tanh九项梯度为0；死ReLU仅输出bias梯度非0。解释这是存在性和局部梯度证据，不能替代训练成功或泛化证据。独立变式：同步置换两个隐藏单元的W行、b与v，验证输出不变；只换W一般不成立。

## B.02 计算图与反向传播

与原页active预设一致：x=2,y=4,w=1,b=1,v=2,c=−1，ReLU后接仿射，半平方损失。报告解析、autograd与中心差分（h=1e−5），同时保留更新前参数与η=.1更新后参数。共享参数另用F(w)=3w+w²，保留正确梯度7与漏路径结果3；VJP固定f=[x1*x2,x1+x2]、x=[2,3]、上游[2,−1]。

验收：loss=.5，梯度[4,2,3,1]，更新后[.6,.8,1.7,−1.1]；VJP=[5,3]。独立检查用沿[.2,−.7]方向的标量差分，不把另一份autograd输出当唯一参考。ReLU零点不可微，中心差分1/2与框架约定0不同不构成错误；所有三路梯度检查均避开折点。

## B.03 向量化、张量与批量

复用原页X三行、W、b、v、c、y，注意原页W=[输入,输出]，与B.01/PyTorch Linear权重存储方向不同。保存逐样本预测、半平方loss、完整梯度、1+2微批正确加权梯度和错误等权梯度。故意将y.squeeze(-1)，得到合法却错误的[3,3]残差，错误loss也保留。

序列另用[B,T,D]=[2,3,2]和mask，三项有效值[3,7,11]，有效均值7；补齐输入是9而非0，明确表明padding必须被排除。此处有效值是对特征求和的示例量，并非真实语言模型token loss。检查分母可迁移到masked loss；不同任务的有效单位须另声明。

验收：预测[4.75,−1.25,5.25]；逐行半平方loss[3.78125,.03125,2.53125]。正确加权微批与全批梯度一致，错误路径需保留可见差异。固定函数中没有BN/Dropout，不能由此保证随机训练分批逐位相同。

## B.04 完整训练循环与自动微分

先独立核对网页七参数tanh网络首个全批梯度，顺序[w1,b1,w2,b2,v1,v2,c]=[.4,.1,−.6,.2,.5,−.3,.05]，mean半平方损失与η=.15。然后重新从同一起点训练：真实TensorDataset/DataLoader，batch3、shuffle、generator seed29、num_workers0、60轮、SGD无动量无衰减。四行合成训练数据与三行留出直接公开于源码，与原页一致。

每轮3+1两批共两次更新，报告120更新和240样本读取、每轮ID顺序与独立标签对齐检查。online_train_loss按实际批大小加权，但来自不同更新前模型；fixed_train_loss和validation_loss来自轮末同一模型。留出只评估，固定60轮，不按其选择模型，不称为盲测或泛化结论。网页小批过拟合与错标签交互保留；更详细单批和故障对照见[诊断实操](../training_diagnostics/README.md)。

保存`seven.pt`包含模型和配置，再由全新Python进程重建结构、加载、eval+no_grad，逐值比较留出预测。此文件仅是推理重载，不是完整续训checkpoint。完整优化器/RNG/采样游标恢复复用[优化器实操](../optimizers/README.md)，不要混淆两个承诺。脚本仅载入本任务刚生成的checkpoint，使用weights_only=True。

## B.06 初始化与梯度稳定性

2→8→8→1 ReLU MLP，16个固定合成样本，目标x1−.5*x2，mean半平方损失。种子29；zero、Xavier normal gain1、隐藏He normal fan_in/ReLU+输出Xavier各配关闭裁剪和全局阈值.1；纯SGD η=.05且只更新一次。每组重新初始化、使用相同样本，两个裁剪配置来自相同起点，不作方法排名。

forward hook记录激活并retain_grad。报告每层激活均值、总体方差、二阶矩、零值比例、激活梯度norm，以及每个参数更新前norm、更新norm、更新/参数比。分母0时记null，不能读成比值0。图表为实际数值表，不使用任意归一化色阶掩盖量纲差异。原始梯度在同起点裁剪对照中应相同，裁剪后纯SGD总位移≤.005；这不推广到Adam。零初始化下隐藏链仍停滞，裁剪不能恢复被ReLU阻断的导数。

验收：方差+均值平方=二阶矩；同初始化裁剪对照的原始层统计相同；总位移上界成立；给出局部观测支持的排查路径。Xavier/He推导依赖独立近似，不要求有限网络各层实测方差严格恒定。

## B.07 归一化与残差

默认X=[[1,3],[3,7]]，BN/LN eps1、γ1、β0；BN momentum=.5、running初值mean0/variance1。核对train输出、eval输出、running mean[1,2.5]与variance[1.5,4.5]；eval前后状态逐项比较。只更换第二行，检查第一行train BN改变、LN不变。

三维数据显式[B,T,D]→[B,D,T]后调用BN1d，再转回，与独立沿(B,T)的总体方差公式比较。记录二维singleton训练BN抛错。这个实验等长、无padding，不能据此认为普通BN会自动忽略补齐项。

残差验证F(x)=−x的直接/分支相消；另固定x=[1,3]、F=.5x、LN eps1，分别计算Pre/Post-LN输出及上游[1,2]的VJP。比较的是接口与局部导数，不是Transformer训练性能；同维恒等与异维投影需要分别写公式。

## 官方依据与复核边界

- [PyTorch autograd教程](https://docs.pytorch.org/tutorials/beginner/basics/autogradqs_tutorial.html)：图、叶子与VJP；教程网站版本可变化，本实验固定运行2.9.1。
- [PyTorch 2.9 DataLoader](https://docs.pytorch.org/docs/2.9/data.html)、[广播语义](https://docs.pytorch.org/docs/2.9/notes/broadcasting.html)。
- [PyTorch 2.9 nn.init](https://docs.pytorch.org/docs/2.9/nn.init.html)、[Glorot 2010](https://proceedings.mlr.press/v9/glorot10a.html)、[He 2015](https://arxiv.org/abs/1502.01852)。
- [PyTorch 2.9 BatchNorm1d](https://docs.pytorch.org/docs/2.9/generated/torch.nn.BatchNorm1d.html)、[LayerNorm](https://docs.pytorch.org/docs/2.9/generated/torch.nn.LayerNorm.html)、[BN原论文](https://arxiv.org/abs/1502.03167)、[残差原论文](https://arxiv.org/abs/1512.03385)。

本实操只验证公开微型模型、局部导数和状态契约；不能由单种子/单步得出真实任务的初始化、归一化或网络结构排名。没有GPU、混合精度、跨设备、多worker或中途DataLoader恢复承诺。

本次实际 CPU 运行的可版本控制记录：[完整数值报告](evidence/report.json)、[紧凑汇总](evidence/summary.json)。源代码身份与环境见报告元数据；这些是固定教学样本证据，不代替浏览器或学习效果验收。
