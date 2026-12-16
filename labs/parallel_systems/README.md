# I.08 / I.09：官方CPU分片与TP，独立PP日程

统一环境Python3.12/torch2.9.1。每进程CPU单线程；不使用CUDA/MPS、外部网络、预训练权重或新依赖。从仓库根运行，Gloo需要本机loopback socket权限：

```sh
.venv/bin/python -m labs.parallel_systems.fsdp_probe
.venv/bin/python -m labs.parallel_systems.fsdp_step
.venv/bin/python -m labs.parallel_systems.tensor_pipeline
.venv/bin/python -m unittest labs.parallel_systems.test_parallel -v
```

可用`--out`改输出目录。默认`lab-runs/parallel-systems/`存本地checkpoint、完整Chrome profiler trace、张量结果和报告；`evidence/`保存本次轻量报告、FSDP真实CPU内存时间线与过滤事件摘录。通常数秒。初始化超时30–45秒，不自动转远程后端。macOS绑定`lo0`，Linux绑定`lo`。

## I.08 官方FSDP2

先探测官方`torch.distributed.fsdp.fully_shard`的当前CPU支持，probe实际前向/反向/SGD成功。主程序不是手写分片模拟：使用官方DTensor和FSDP2，自底向上包装两层Linear以及根模块，显式`reshard_after_forward=True`。

固定模型4→4→2、Tanh、30 FP32参数，seed123；全局4样本MSE mean，各rank2样本。AdamW lr.01/decay.01/foreachFalse；无dropout、随机采样、scheduler或梯度累积。第1步预热并初始化状态；DCP保存模型、AdamW、已完成步数，然后profile第2步。

rank0模型暴露参数对象的去重storage字节为60→100→80→60→60→60。优化器136B：两矩各60B，4个step标量共16B。反向后grad60B，当前可见持久集合256B。**在聚集期间，模型暴露对象计数不包含FSDP内部仍持有的分片/通信buffer，因此该表不是完整瞬时参数所有权总量。** 单独CPU profiler追踪峰值516B，含被追踪到的临时张量。它不是RSS、CUDA allocated/reserved、显存或完整进程峰值；profiler也引入开销。

每个组前向/反向各聚集一次，总4次Gloo all_gather；两个组各reduce-scatter一次。真实事件摘录保留时间戳和持续时间，完整trace由运行生成，不伪造硬件曲线。静态ZeRO账本仅FP32 P/G/m/v，不含step标量、padding、激活、预取或workspace。

官方DCP在全新进程恢复：2→2下一步参数/梯度/Adam状态差0；2→1最大梯度差1.49e-8、参数9.31e-10、状态1.86e-9；与独立单进程全局batch从头两步对照也通过2e-6绝对容差。这里全局数据与分母相同；不能推广到world变化时样本顺序、RNG和学习率也能自动恢复。协议没有这些动态状态，真实训练必须额外存取。只验证完整step边界恢复。

CUDA/NCCL、CPUOffloadPolicy、混合精度、预取收益、GPU内存峰值和多机吞吐未测。在线FSDP教程当前文档版本可能比本环境新；行为以2.9文档与本次实测为准。

## I.09 官方TP和PP算术

`parallelize_module`使用ColwiseParallel(第一Linear)与RowwiseParallel(第二Linear)，两个rank处理**同一批**3样本；float64、seed51、4→4→2、Tanh、SGD.03。独立单进程完整矩阵作参考，输出/下一参数误差0、输入梯度6.94e-18、参数梯度1.39e-17，小于预先设置1e-12。

实际TP step中2次Gloo all_reduce；完整梯度的诊断all-gather在profiler之外，不混入必要通信次数。保存证据前把已完成的AsyncCollectiveTensor转普通CPU Tensor，以继续用`torch.load(weights_only=True)`；首次运行曾因异步Tensor类型不能安全反序列化而失败，此后修复并重跑，不降低安全加载模式。

逻辑矩阵写为[in,out]，PyTorch Linear.weight是[out,in]：第一层本地weight[2,4]、第二层[2,2]、第二层bias[2]复制。前向输出求和、反向复制输入梯度求和；bias只加一次。逻辑collective张量为[3,2]和[3,4]，分别48/96B，不能当成真实网络发送量。

PP只构造GPipe flush日程：均衡stage、F/B均1u、通信0、无重算。m4/p2时10u，16忙device·u/20容量=80%；每stage不重叠、前反向和上下游依赖自动检查。没有运行多设备PP，日程不是硬件时间。

拓扑示例8rank：rank=4dp+2pp+tp，DP2/PP2/TP2。MoE EP示例重用已有DP轴，不能再乘EP2宣称16rank；实际EP路由、专家owner和训练归约需要另行定义。没有执行8rank混合训练。globalbatch=DP×每micro样本×累积micro数，TP/PP/EP不增加独立样本。

官方来源：

- https://docs.pytorch.org/docs/2.9/distributed.fsdp.fully_shard.html
- https://docs.pytorch.org/docs/2.9/distributed.checkpoint.html
- https://docs.pytorch.org/docs/2.9/distributed.tensor.parallel.html
- https://arxiv.org/abs/1910.02054v3
- https://arxiv.org/abs/1909.08053v4
- https://arxiv.org/abs/1811.06965v5
