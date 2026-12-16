# D.11：将局部替换放回完整Decoder

先完成E.15后回访。核心仅用项目PyTorch2.9.1，Mac/普通电脑CPU单线程；不需Transformers、GPU、下载权重或API。旧D.11浏览器子块及E.15源码均不修改。

```sh
.venv/bin/python -m labs.decoder_foundations.run --out lab-runs/decoder-foundations
.venv/bin/python -m unittest labs.decoder_foundations.test_decoder -v
```

新输出覆盖同名本实验文件；保留旧实验请换`--out`。3种子×4变体×80步，共960个极小更新；无性能计时，不能把命令完成速度当论文对照。

## 固定契约

只读复用E15 Decoder容器、Attention、数据/评价与cache检查。D12/H3/L2/FF中间24/context16/V13，Pre-Norm、学习位置、独立无bias head，无dropout。为匹配两/三矩阵FFN，控制基线移除原E15 FFN bias；它不是不加说明的原配置复现。

四个变体：

| 标识 | Norm / 位置 / FFN | 参数 |
|---|---|---:|
| ln_pre | LN / Pre / 无bias ReLU h24 |2928|
| rms_pre | RMS / Pre / 同FFN |2868|
| swiglu_pre | LN / Pre / 无bias SwiGLU h16 |2928|
| ln_post | LN / Post / 同FFN |2928|

RMS根号内eps1e-5，只有γ。2层各2处加final共5处Norm，各少D12个β，合计60。Post变体保留final LN，不是2017原始Encoder–Decoder。SwiGLU两支路gate/up加down；2×12×24=3×12×16=576矩阵参数/层，每token线性MAC也576，但门控/激活/Norm/残差另计，不等于总FLOPs或延迟相等。

全参数=2VD+CD+L(4D²+576+4D)+2D=2928；RMS减60。所有形状匹配、同名的共同参数在同seed下相同；SwiGLU独立新形状矩阵不与plain作逐元素等价映射，不能称无损权重转换。

种子2/7/19，采样种子seed+1000；每run80更新、batch8、AdamW .003、decay0、clip1，无warmup/schedule。18训练/6验证模板按起点切分，每run640样本读取。同seed同采样序列；固定比较、不用验证挑最佳模型，无独立test。没有dropout，所以train/eval模式本身不改变前向，梯度开启和optimizer更新才构成训练。

## 证据与失败

`evidence/report.json`保留全部12run，4个训练检查点、初始/最终验证、训练集、shape、参数、梯度覆盖和cache检查。每个run全部可训练张量有有限grad并至少一次非零，训练后均改变；未要求每个标量每步非零。原E15标签只在batch中shift一次。

SwiGLU seed2验证NLL1.61693优于基线1.80145；seed7为1.72346、比基线1.70795差；seed19也略差。不能只挑第一个seed宣传更好。RMS少了参数且统计不同，属于明确声明的小差异比较，不能称四种方法完全同总参数。

同输入整段/cached logits、未来扰动检查由原E15函数真实运行。独立tests另外检验手算参数、同初值Attention、RMS常量输入和中央有限差分梯度；保存实验中有一项反方向结果必须保留。

此实验不保存训练checkpoint、不提供完整恢复证据；不比较自然语言任务、GPU速度或论文训练规模。结构/优化/小任务结果分别解读，E15旧恢复结果不能套用成本实验的恢复验收。
