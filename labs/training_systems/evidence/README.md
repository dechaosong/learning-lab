# CPU测量与真实DDP证据

环境均为Python3.12.14 / torch2.9.1 / macOS arm64 / CPU一线程。模型、batch、dtype和具体边界在各report.json中；本目录保留原始JSON报告、逐rank梯度、CPU memory timeline与重复计时。大Chrome trace和.pt位于本地忽略的`lab-runs/training-systems`，可用上级README命令重新生成。

- `profile/report.json`：69,248参数，实际参数276,992B、梯度276,992B、AdamW tensor554,084B（含25个float32 step标量）。普通/重计算的profiler追踪CPU峰值均1,239,508B；梯度/更新参数最大差0；bmm调用12→16。不宣称总峰值改善。RSS是进程生命周期高水位，CUDA allocated/reserved/peak均null。
- `benchmark.json`：9对不带profiler重复计时，交替顺序、相同预热后状态；基线中位数696,500ns，重计算1,217,875ns。保留每次记录与范围，不推成GPU或普适速度结论。
- `ddp/report.json`：两真实Gloo rank样本[0,1]/[2,3]，各20目标。rank同步梯度差0，对单进程全局梯度差2.98e−8、下一参数差1.49e−8；捕获真实all-reduce事件。漏累积除数负例梯度差0.142416。
- `ddp-tokens/report.json`：不等有效目标3/7，错误local-mean虽rank同步差0，对全局目标梯度差0.154522、参数差0.007726；正确W/N加权两项均0。实查DistributedSampler 5样本/2rank：补齐产生6次观察、1个重复；drop_last产生4次观察、遗漏1项；set_epoch改变顺序。

首次Gloo运行被sandbox的loopback bind限制阻止；经已授权单次本地命令自动审批后，使用lo0与临时file rendezvous完成真实验收，没有改为模拟平均替代。新增不等token实验也采用相同获准边界。没有GPU、跨机器网络、DDP多步恢复或no_sync吞吐证据。

新增Python5项、Node5项检查通过；其断言涵盖独立标量梯度、storage别名、AdamW实际张量字节、重算数值和sampler语义。Transformer增量恢复3项单测另见`labs/transformer/evidence/epoch-resume.json`，不能冒充多rank恢复。
