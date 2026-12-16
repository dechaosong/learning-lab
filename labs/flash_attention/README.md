# FlashAttention 的 CPU 数值走读

这是原创教学实现，不是作者 GPU kernel，也不是训练好的模型。官方来源核对于2026-10-29：

- 原论文固定 [2205.14135v2](https://arxiv.org/html/2205.14135v2)，重点§3、定理2与附录B。
- 作者实现固定 [v2.8.3](https://github.com/Dao-AILab/flash-attention/tree/v2.8.3)，README包含后续版本、兼容环境与数值容差要求。本实验没有安装或编译它。
- [PagedAttention](https://arxiv.org/abs/2309.06180)处理服务KV cache分页与共享，不替代在线softmax推导。

## 运行

先按仓库0.03环境页配置Python3.12/torch2.9.1。仓库根执行：

```sh
.venv/bin/python -m unittest labs.flash_attention.test_attention -v
.venv/bin/python -m labs.flash_attention.run --out lab-runs/flash-attention
```

CPU固定单线程、固定seed；不联网、不下载权重、不写外部服务。生成一个JSON报告，约一秒完成。`evidence/report.json`是一次真实运行的完整轻量记录，包含环境、输入种子、形状、块大小、容差、逐组误差、保存张量shape/字节和所有计时值。

## 数学与接口契约

输入二维Q[N,d]、K[M,d]、V[M,dv]，同dtype的CPU float32/64；无bias/dropout/padding/GQA。非因果支持N≠M；因果仅N=M，j≤i。张量必须非空、有限；不支持高阶梯度。多batch/head可独立按数学计算，但这里没有相应API。mask不是外部自由输入，因果每行必有至少key0，因此不会出现全mask行；浏览器单行实验另含全mask拒绝。

`naive`直接计算完整score→softmax→AV，反向由PyTorch自动微分提供。`blocked`是自定义Function：前向保存Q/K/V/O/LSE；反向只重算当前块概率，按softmax雅可比公式计算并累加Q/K/V梯度。不会保存完整N×M概率。只把循环交给普通autograd未必有相同保存空间性质。

数值测试不是逐位相等。运行报告预设float64绝对容差1e-10、float32绝对容差5e-6；测试另有有界随机输入的绝对/相对容差。独立gradcheck使用有限差分；均匀score的因果输出应为value前缀均值；未来value梯度应为0。这些检查防止两条实现共同漏mask或漏缩放。大正score会让直接exp溢出，平移后的两条稳定实现仍一致。容差只对本组形状、输入范围和dtype验收，不是任意长度/设备通用保证。

## 证据与边界

12组：两dtype；因果17×17和非因果13×19；block1/4/32，包含尾块和单块。前向最大误差2.384185791015625e-7，梯度最大误差4.76837158203125e-7。6个unittest通过，包含独立数值梯度。

计时单独使用float32、64×64、d=dv=16、block16、仅前向且输入不跟踪梯度，预热1次后交替顺序重复9次。朴素中位30125ns、分块281250ns。CPU小矩阵Python循环更慢；这不是GPU FlashAttention加速/减速证据。运行时检查有限值会有额外开销，属于本教学核时间。

保存张量的逻辑字节数包括输入引用，不是新增分配；不统计allocator、RSS、峰值或HBM读写。工作区每块仍有score、probability及其他临时量，输出、输入、梯度buffer仍要保存。代码的query外循环与原论文实现的IO调度不完全相同，不能套原论文IO定理声称本CPU代码测得相同IO复杂度。

## 独立扩展与GPU验收（未执行）

先改变block验证尾块、因果输出和梯度；故意把dK的`+=`改为覆盖，用多个query块找错。再为一个有mask的query手算dV，避免只看loss。

GPU选做在独立兼容环境固定官方tag/commit、GPU、驱动、CUDA、torch、输入形状/dtype、mask、dropout和随机状态。参考计算与设备实现比较输出及Q/K/V梯度，说明绝对/相对误差与参考精度。预热、设备同步、重复计时；单独记录allocated/reserved/max_memory_allocated与基线，报告全流程边界。需要dropout时复用前向随机mask。不要据本CPU结果宣称GPU吞吐或显存收益。本轮不提供未运行的GPU数据。
