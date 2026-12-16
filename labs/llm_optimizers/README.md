# E.18：LLM优化器与完整训练配方

普通电脑/Mac的CPU主路径，无下载、GPU、远程训练或外部API。环境沿用根目录 `requirements-labs.txt` 与Mac锁文件：Python3.12.14、PyTorch2.9.1、NumPy2.3.5。官方Muon内部NS用BF16，模型/梯度仍FP32；此处没有AMP。

在仓库根目录执行：

```sh
.venv/bin/python -m unittest labs.llm_optimizers.test_optimizers -v
.venv/bin/python -m labs.llm_optimizers.run --out lab-runs/my-llm-optimizers
```

必须选择不存在的输出目录；18个小run，耗时依机器而变。失败会保存 `complete:false`、已完成run及异常，不删除失败再声称全通过。先检查报告complete，再讨论结果。

## 先读协议

[protocol.json](protocol.json)在运行前写定。每法2候选×3配对种子，每run100update×8样本×10目标=8,000训练目标，共144,000训练目标读取。无padding，唯一shift在复用的 `batch` 中；两次microbatch按总目标数除后反向。独立验收另检查不等大小3+2累计。

复用E.15 Decoder代码，重新初始化；D32/H4/L1/FF64/context16/vocab13，共9,824参数。数据是原创CC0合成mod8，按起点划分12/6/6模板，所有split保留相同符号和规则族，不证明自然语言泛化。报告存全部数据及批次ID。

AdamW β(.9,.999)、eps1e-8；Adafactor beta2_decay−.8、eps(1e-8,.001)、d1；Muon momentum.95、Nesterov、5次NS、original尺度。所有矩阵decay.01、所有向量0；每步统一global clip1。warmup10，cosine至100步的.1倍。Muon只更新blocks中的4矩阵，其余由AdamW更新，辅助lr为主lr的.1。两套优化器不共享参数。

每法按3种子最终验证NLL均值选候选，平局小lr；三法选择全部写入后才评价最终test。不是每种子各选最好，也不是选最好训练步。checkpoint保留终点权重和优化器，最终test通过同进程重新构建模型并加载权重，检查digest；未验证新进程训练恢复。

## 读取记录

- `report.json`：协议、数据、环境、来源SHA、全部18run、9份选中测试结果和失败清单。
- `diagnostics`：Adafactor手算对照、Muon与SVD极因子的差异、不等microbatch对照。
- `parameter_groups`：每个参数的形状、数量、归属及衰减。
- `state_tensors`：官方优化器实际状态张量的键/形状/dtype/逻辑字节，包括step。
- `history`：更新前批次NLL、全局裁剪前范数、分组lr与读取量。它不是验证曲线。
- `changed`：训练前后确有改变的张量名。每步同时要求每个参数grad存在且有限；这不要求每个元素每步都变化。
- `train_seconds`：调度到内存记录的训练段，排除创建、评价、写盘；每run一次、共享CPU，不能视为独立性能基准。

网页使用压缩镜像，不调用模型。资源表只数逻辑状态，不是RSS或GPU峰值。3seed、2候选和短合成任务只能支持条件性观察；某seed失败或某指标更差都必须保留。

## 实查结果与排障

18/18完成；每run15/15参数张量改变，配对初值SHA与批次SHA一致。6项独立Python检查通过，手算Adafactor误差0，3+2累计差2.23517e-8。实际状态：AdamW78,652B、Adafactor3,300B、Muon组合45,868B；共同权重39,296B。候选选择 .003 / .01 / .03。完整原始证据在 [evidence/report.json](evidence/report.json)。

Adafactor .03/seed11验证NLL2.22102，比.01的1.68551更差，正确率却更高；保留预定NLL选择。Muon/seed33最终test NLL1.64177，比AdamW1.44240更差；不声明全种子获胜。

如果没有 `torch.optim.Muon`，先核对0.03环境，不能用不明第三方同名实现静默替换。出现非有限值先查lr、数据/shape与梯度，再另存新协议，原失败记录保留。GPU/AMP、长训练、真实文本、大模型和新进程续训均未验证，属于另立协议的扩展。

源码依据：PyTorch2.9官方Adafactor/Muon接口及本地2.9.1源文件SHA，论文1804.04235与2502.16982。2026-10-29核对；依赖版本改变须重新验证，不把latest结果追认成旧记录。

协议修改验证：独立审查发现早期预算字段仅记录、执行仍有固定常数，已改为从protocol读取步数、batch、微批、调度、clip、decay和辅助lr，并按实际读取累计。3步×5样本的独立变更测试实际计150目标；共享参数别名被明确拒绝。最终证据来自修复后重新执行的18run，数值与原固定协议一致。
