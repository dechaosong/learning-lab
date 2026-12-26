# B.14 真实MLP故障诊断与恢复

先完成[0.03](../../environment-setup.html)和[B.14](../../training-diagnostics.html)。复用`../optimizers/train.py`的49参数MLP、公开合成数据、完整checkpoint协议；只在本地CPU运行，不接外部服务，不下载数据。浏览器三参数模型用于手算，不能与本实操首步数字混用。

从仓库根目录运行：

```sh
.venv/bin/python labs/training_diagnostics/diagnose.py suite --output lab-runs/training_diagnostics
.venv/bin/python -m unittest discover -s labs/training_diagnostics -p 'test_*.py' -v
```

环境为仓库`.venv`，参考Python3.12/PyTorch2.9.1、CPU float64、单线程、确定性算法；固定AdamW、lr=.01、seed11、总进度17更新。故障路径默认只运行5步；完整恢复则从6步到17步。数据身份SHA-256和实际环境入报告。

## 四条训练路径

- `clean`：原标签、正常zero_grad。
- `labels`：仅循环移动训练标签，保留样本ID/输入与独立原始真值。报告每一条实际碰到的错误ID、输入、标签与更新前logit；有限loss不保证数据对齐。
- `accumulate`：故意把optimizer.zero_grad替换为no-op。每步保存旧模型、旧梯度缓冲与RNG，另用模型副本和相同Dropout随机状态独立求fresh梯度；保留fresh、旧buffer、预期裁剪前向量和实际裁剪后向量；逐坐标核对fresh+旧buffer及固定阈值5的裁剪。首步正常、第二步开始偏离。
- `nonfinite`：把第一批中一个输入设为NaN，前向算出非有限损失后、反传前拦截（detected_at），再检查失败批的 ID（batch_ids）和异常输入位置（nonfinite_inputs，feature 从 0 起）；尝试1、有效更新0、读取16。JSON不写非法NaN，故障位置与错误文字用结构化字段保存。

这些是公开故障注入，不是通用自动根因检测器。已知错误与独立不变量必须同时能复算，不能只看“选择了哪个故障”就算诊断通过。

## 单批拟合探针

固定训练集前16个ID，用同一49参数网络，eval关闭Dropout但保持自动微分；Adam lr=.03、β=(.9,.99)、无衰减，200次更新/3200样本读取。报告第0、1、10、50、100、200步loss和准确率。这是单独的容量与训练链路探针，不与17步恢复/5步故障路径排名，也不使用验证或测试选择停止点。若连这批都无法拟合，先排查梯度、模式、标签与容量；拟合成功仍不证明切分或泛化正确。

## 两项独立对照

1. 对同一已训练模型与输入重复前向：train+no_grad对照eval+no_grad，记录最大绝对差。这个探针不继续训练，结束后还原RNG；no_grad不替代eval。
2. 在eval模式固定同一函数，用1+4样本微批分别求均值梯度。正确加权 `(g1+4*g4)/5` 对齐全批；错误等权 `(g1+g4)/2` 保留可见差异。eval用于固定Dropout函数，不宣称任意不同掩码训练微批都逐位等价。

## 五条新进程恢复路径

- `full`：从完整第6步checkpoint恢复，继续11步；与连续17步运行比较完整状态、参数、批ID、loss、学习率，覆盖1样本尾批、洗牌及调度变化。
- `weights_only`：只载模型权重，优化器、RNG、采样与进度重新开始，再走相同11次更新。终点模型步11而非17是故障证据，不替它补回计数。此路径同时遗漏多类状态，不能把全部参数差异只归因于optimizer。
- `optimizer_reset`：恢复全部状态后仅重建optimizer历史矩/计数，保留相同参数组、当前学习率、scheduler、RNG及采样。它与full的下一批和lr相同，却产生参数差异，用于隔离历史状态作用。
- `step_reset`：保留两矩，仅把各参数的 Adam 内部计数清零，观察偏差修正变化。
- `moments_reset`：只清零两矩，保留内部计数。两项都保留外层进度、学习率、随机流与批序。对照 `final_model_step` 与逐参数的 `final_adam_steps`，再核对参数差。旧版存档仅含前三种模式，新增字段和对照需在新目录运行。

checkpoint只在完整update、scheduler与zero_grad之后保存；没有半步梯度累积、AMP或多worker恢复承诺。子进程仅加载本套件自己生成的checkpoint，使用weights_only=True。所有路径各自写到指定输出目录；相同命令重跑会替换该目录里的同名演示结果。

`report.json`保存完整逐步数值和错样本；`summary.json`只保留故障计数、模式/归约差异、恢复首个分歧与参数最大差异。不要为取得漂亮结果删除错误样本、失败路径或seed；这些差异正是验收对象。

独立交付：解释一个标签错位样本；从fresh+buffer推导一次错误更新；指出模式探针里no_grad遗漏了什么；比较五条恢复路径，写明哪条证据隔离了optimizer因素，最后提出最小修复而不是扩大训练预算。
