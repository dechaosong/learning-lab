# 单设备测量与CPU数据并行

复用 `labs/transformer/decoder_lab.py`，不另建基础模型。概念先修E.14/B.05/M.14；实操先修0.03及E.15。项目 `.venv` 的Python3.12、torch2.9.1即可；不安装新依赖、不启GPU或外部服务。

## I.06：profile是假设来源，重复计时才是限定范围的比较

```sh
.venv/bin/python labs/training_systems/profile_step.py --output lab-runs/training-systems/profile
.venv/bin/python labs/training_systems/benchmark_step.py --repeats 9 --output lab-runs/training-systems/benchmark.json
```

固定E15两层64宽Decoder，B4/T10、float32、CPU一线程、无dropout；先做相同一步预热，再记录一更新。`profile_step.py`保存两路Chrome trace和CPU memory timeline，比较普通前向与`use_reentrant=False`激活重算；检查梯度与下一参数最大差≤1e−6。保留没有省整体峰值的结果，不改变负载来制造收益。

四类口径分别报告：静态元素载荷；参数/梯度/AdamW实际唯一storage（别名/view去重）；profiler追踪CPU峰值；操作系统进程生命周期RSS高水位。它们不是同一个“占用”。CUDA allocated/reserved/peak本次均未测，报告为null。GPU选做须另固定设备、预热与同步边界、峰值重置窗口、实际dtype、完整记录。不能把CPU RAM称为HBM，也不假定所有GPU都是HBM。

`benchmark_step.py`在profiler外做9对计时，交替运行顺序；每次从同一预热后模型/AdamW状态开始，构造/拷贝在计时外。记录forward+backward+optimizer的每次ns、中位数和范围；不含加载数据、设备传输或GPU同步，不预设winner。一次profile的top self CPU算子是热点线索，不足以证明算力/带宽瓶颈。profiler total time有嵌套，不能简单全加。

## I.07：真实进程、同一目标与有效分母

```sh
.venv/bin/python labs/training_systems/ddp_step.py --output lab-runs/training-systems/ddp
.venv/bin/python labs/training_systems/ddp_token_weights.py --output lab-runs/training-systems/ddp-tokens
```

两个真实CPU进程，Gloo后端；固定回环接口（macOS lo0 / Linux lo）、临时file rendezvous和30秒timeout，不连接远端。受限沙箱可能拒绝loopback bind；这属于环境阻塞，需要获准的本地运行环境，不能用fixture代替后仍标记真实DDP通过。异常后销毁进程组，父进程接收失败。

`ddp_step.py`：一层16宽/2头，SGD0.05、无动量/衰减/裁剪、无dropout，同seed初值。rank0样本0/1、rank1样本2/3，各20有效目标；全局参考40目标。比较本地梯度平均、DDP同步梯度、两rank一致性、全局batch参考及下一参数。保存rank*.pt、完整梯度JSON、样本ID与真实collective trace。单进程两microbatch正确累积对照及漏除2负例另列；并未测多rank no_sync吞吐或AMP。

`ddp_token_weights.py`：固定3/7有效目标两个rank，分别运行错误local-mean与正确`local_loss_sum * world_size / global_target_count`。token总数真实all-reduce，再由DDP默认平均梯度；正确结果对全局token mean比较。两个rank梯度相同不证明目标正确。这里只用无padding的变长序列；迁移到padding/assistant mask时，分母应数有效labels，空目标rank还需避免空mean并保持collective一致。

同一脚本记录实际DistributedSampler：5样本2rank，drop_last=false补齐6次观察，true只留4次；分别记录重复/遗漏、epoch0/1与set_epoch效果。不要混淆sampler的drop_last与DataLoader每rank尾batch的drop_last。评估补齐重复样本可能污染分母，需要去重或明确不重复的评测分片方案。

等量时有效样本batch可写local microbatch×world size×累积次数；变长/尾批/重复时应另外列实际样本多重集合及有效token。`no_sync`选读必须把forward也放进上下文，最后微批同步；完整同步/累积后才按协议裁剪，AMP先unscale。DDP多步恢复还需各rank采样与RNG状态，本目录只验收单次更新等价；E15另提供单进程跨尾批/洗牌/调度恢复，不能混称多rank恢复。

## 检查、交付与边界

```sh
.venv/bin/python -m unittest discover -s labs/training_systems -p 'test_*.py' -v
node --test tests/training-systems.test.cjs
```

测试包括独立标量梯度、共享storage去重、AdamW实际state字节、重算梯度、sampler尾部。真实Gloo命令自己包含数值断言；一般单测不隐式启动网络进程。输出目录会被同名重跑覆盖，新配置请用新目录。

`evidence/`保存真实报告、重复原始计时和逐rank梯度；大trace和张量文件保留在本地lab-runs，命令可重建。交付时附一个性能假设、反例/未测项与每rank分母推导。CPU双进程正确不等于多GPU、多节点、通信重叠收益或生产吞吐已验证。

来源：[PyTorch2.9 Profiler](https://docs.pytorch.org/docs/2.9/profiler.html)、[CUDA内存管理](https://docs.pytorch.org/docs/2.9/notes/cuda.html#memory-management)、[DDP](https://docs.pytorch.org/docs/2.9/generated/torch.nn.parallel.DistributedDataParallel.html)、[DistributedSampler](https://docs.pytorch.org/docs/2.9/data.html#torch.utils.data.distributed.DistributedSampler)。
