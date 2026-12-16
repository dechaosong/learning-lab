# E.P1 真实线性层 LoRA 实操

先完成仓库0.03环境；使用项目Python 3.12 / torch 2.9.1，无新增依赖、网络请求或预训练权重。所有数据为本站原创合成输入与线性标签。

```sh
.venv/bin/python -m unittest labs.lora_paper.test_layer -v
.venv/bin/python -m labs.lora_paper.run --output lab-runs/my-lora-rank --steps 300
```

输出目录必须不存在；脚本不覆盖已有实验。输出18个仅含适配器的checkpoint及完整`report.json`。只加载自己生成的文件，使用`weights_only=True`。

## 读代码顺序

1. `layer.py:task` 固定底座6×8，生成秩2或6的目标增量和互不重叠的64/32/32输入行。两任务使用相同输入、底座；标签不同，不能混成同一任务的分数。
2. `LoRALinear` 中W为冻结Parameter，A/B是优化器唯一参数。初始A取共同矩阵的行前缀，B为零；所有rank从同一输入输出函数开始。
3. `loss` 对样本与6个输出元素一起平均半平方误差。不是交叉熵，没有token、padding或SFT模板。
4. `run` 固定SGD lr=.2、300步，每步64行；无momentum、decay、Dropout、裁剪。r=1/2/4，α=r保持有效scale=1。三种子只改变A初始化，不改变数据；没有validation选择或test调参，所有run都报告。
5. 每次更新后底座逐位不变。训练后检查合并输出，保存A/B、rank、scale、底座hash，再重建层、核验身份并重载。此文件不含优化器/RNG/采样游标，**不是完整训练恢复checkpoint**。

## 实际记录与核对

[完整CPU报告](evidence/report.json)包含18条试验、参数数、更新/样本读取预算、首步梯度、训练轨迹与三个split结果。float64合并最大绝对差1.3323e−15，重载最大差0；冻结底座未更新。`source-sha256.json`记录归档源码。

5个独立测试涵盖首步手算（loss4.5、B梯度−33、A梯度0）、输入梯度穿过冻结层、有限差分、两因子全零停滞、重复合并反例、错底座/非有限因子拒绝及14/28/56参数账本。只看输出shape不能替代这些检查。

rank2目标下rank2未达到零误差，说明可表达与有限预算下优化完成不同。rank4有56个可训练参数，已超过原权重48个；本例没有完整权重训练对照，所以不作效率优越结论。未测显存、GPU、真实LLM、真实语言任务或PEFT兼容。

## 独立作业

- 手算输入改为[2,−1]，解释Ax=0为何使B首步梯度也为0。
- 不改变数据，只改更新预算；另建输出目录，保留18条结果与新协议。
- 改变底座一项但保持shape，验证旧adapter拒绝；不要删除身份检查以“成功加载”。
- 解释合并后再加adapter为何不等价，以及保存适配器与完整训练续跑分别需要哪些状态。

参考：[LoRA v2](https://arxiv.org/abs/2106.09685v2)。本实验使用独立PyTorch实现，合成任务和SGD配方不是论文复现。
