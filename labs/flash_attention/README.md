# FlashAttention 的 CPU 数值走读

原创 CPU 教学实现。以下论文用于比较算法，本实验没有运行作者的 GPU 内核。

- [初代 FlashAttention](https://arxiv.org/pdf/2205.14135#page=6) 的算法 1 分存 m 和 l。定理 2 给出该算法的 IO 量，命题 3 排除在整个容量范围同时严格渐近改进。
- [FlashAttention-2](https://arxiv.org/pdf/2307.08691#page=6) 算法 1–2 使用单个 LSE。这里借用其前向 Q 外循环和延迟归一化，反向循环顺序与论文不同。
- [I/O Complexity of Attention](https://arxiv.org/pdf/2402.07443#page=7) 定理 3.1 在标准矩阵乘法下比较两项。用 [I.P1 容量实验](../../flash-attention-paper.html#flashIO) 检查 d² 两侧。
- 作者实现固定 [v2.8.3](https://github.com/Dao-AILab/flash-attention/tree/v2.8.3)，README包含后续版本、兼容环境与数值容差要求。本实验没有安装或编译它。
- [PagedAttention](https://arxiv.org/abs/2309.06180)处理服务KV cache分页与共享，不替代在线softmax推导。

## 运行

先按仓库0.03环境页配置Python3.12/torch2.9.1。仓库根执行：

```sh
.venv/bin/python -m unittest labs.flash_attention.test_attention -v
.venv/bin/python -m labs.flash_attention.run --out lab-runs/flash-attention
```

CPU 单线程，固定种子，离线写入 JSON。当前 [v2 报告](evidence/v2/report.json) 记录环境、形状、容差、误差、保存张量及计时。保留 [v1 原始记录](evidence/report.json) 供对照，它只覆盖旧的单 LSE 实现和当时的 12 组输入。重跑请给 `--out` 一个新目录。

## 数学与接口契约

输入二维Q[N,d]、K[M,d]、V[M,dv]，同dtype的CPU float32/64；无bias/dropout/padding/GQA。非因果支持N≠M；因果仅N=M，j≤i。张量必须非空、有限；不支持高阶梯度。多batch/head可独立按数学计算，但这里没有相应API。mask不是外部自由输入，因果每行必有至少key0，因此不会出现全mask行；浏览器单行实验另含全mask拒绝。

`naive` 计算完整分数和概率，反向交给 PyTorch。`blocked` 通过自定义 Function 保存 Q、K、V、O、m、l，只重算局部概率 exp(S−m)/l，累加 Q、K、V 梯度。保存量共 (N+M)(d+dv)+2N 个元素。例如 FP32、N=M=17、d=8、dv=5 时共 1,904 B，比单 LSE 多 68 B。

FP32 非因果输入 Q=[[1e8]]、K=[[1],[1]]、V=[[0],[2]]，上游梯度为 1。前向输出为 1。旧实现把 m+ln(2) 存成 1e8，反向得到 dV=[1,1]。分存后 dV=[0.5,0.5]、dQ=0、dK=[−5e7,5e7]。单测在不同平移量、精度和分块下核对解析解。该修正不解决点积溢出、指数下溢或累加舍入。以下报告的 FP64、FP32 绝对容差分别为 1e-10、5e-6，只适用于该组输入。

## 证据与边界

12组：两dtype；因果17×17和非因果13×19；block1/4/32，包含尾块和单块。前向最大误差2.384185791015625e-7，梯度最大误差3.5762786865234375e-7。7个unittest通过，包含独立数值梯度。

计时单独使用float32、64×64、d=dv=16、block16、仅前向且输入不跟踪梯度，预热1次后交替顺序重复9次。朴素中位30125ns、分块283667ns。CPU小矩阵Python循环更慢；这不是GPU FlashAttention加速/减速证据。运行时检查有限值会有额外开销，属于本教学核时间。

保存张量的逻辑字节数包括输入引用，不是新增分配；不统计allocator、RSS、峰值或HBM读写。工作区每块仍有score、probability及其他临时量，输出、输入、梯度buffer仍要保存。代码的query外循环与原论文实现的IO调度不完全相同，不能套原论文IO定理声称本CPU代码测得相同IO复杂度。

## 独立扩展与GPU验收（未执行）

先改变block验证尾块、因果输出和梯度；故意把dK的`+=`改为覆盖，用多个query块找错。再为一个有mask的query手算dV，避免只看loss。

GPU选做在独立兼容环境固定官方tag/commit、GPU、驱动、CUDA、torch、输入形状/dtype、mask、dropout和随机状态。参考计算与设备实现比较输出及Q/K/V梯度，说明绝对/相对误差与参考精度。预热、设备同步、重复计时；单独记录allocated/reserved/max_memory_allocated与基线，报告全流程边界。需要dropout时复用前向随机mask。不要据本CPU结果宣称GPU吞吐或显存收益。本轮不提供未运行的GPU数据。
