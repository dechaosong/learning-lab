# I.12 架构交付：单CPU的mod8任务与请求循环

## 决策与约束

用10,336参数Pre-Norm Decoder学习合成数列。普通电脑CPU单线程、不依赖GPU。固定一次200步全量训练；任务不需要检索库，无预训练底座，因而不采用RAG/LoRA。本结论仅适用于这个任务和资源约束。

预先固定门槛：验证accuracy≥0.5，验证NLL低于用训练集拟合并加一平滑的bigram在同一验证集的NLL；7次服务均6/6完成，42个完成请求混合nearest-rank p95<5ms；FP32权重+逻辑预留KV≤64KiB。最后一个约束不是程序总内存上限。无独立最终test，无验证调参搜索。

## 三图

```mermaid
flowchart LR
  A[token B×T] --> B[词嵌入+学习位置 D32]
  B --> C[Pre-Norm MHA H4 d8]
  C --> D[残差 + Pre-Norm FFN 32→64→32]
  D --> E[残差 + final LN]
  E --> F[独立head 32→13]
```

Q/K/V/O无bias，FFN有bias，所有LN有γ/β，head不共享embedding；L1，context32，ReLU，无dropout。

```mermaid
flowchart LR
  A[mod8 24模板] --> B[按起点隔离18训练 / 6验证]
  B --> C[一次shift X与Y]
  C --> D[CPU全参数AdamW batch8×200]
  D --> E[固定权重]
  E --> F[验证60目标 + bigram基线]
```

seed73，采样Generator2026；lr .003、warmup10、矩阵decay .01、一维不衰减、clip1。1600次样本读取不等于1600个独立样本。

```mermaid
flowchart LR
  A[6请求burst] --> B[验证+队列]
  B --> C[slots2准入]
  C --> D[16逻辑块×4槽]
  C --> E[CPU逐请求prefill/decode]
  E --> F[真实token时间戳]
  F --> G[完成/取消/截止清理]
  G --> D
```

KV使用普通张量，Prefill的K/V可能是非连续视图，无tensor batching、HTTP或vLLM。固定36个输出token，greedy、忽略EOS。训练后服务先完整预热一次，再7次重复。

## 可复算账本

参数=2VD+CD+L(4D²+2DF+F+D+4D)+2D=10,336。权重41,344B，训练后梯度41,344B，Adam m/v82,688B加15个step标量60B，总持久逻辑载荷165,436B。张量逐项求和存于proposal.json。

训练attention scores [8,4,10,10]单张FP32载荷12,800B；并非所有激活或峰值。KV每token=2LD×4=256B；16块×4槽=64槽，逻辑预留16,384B。权重+预留KV57,728B，满足65,536B限制。该预算不包含激活、临时复制、优化器或Python开销，且不是进程RSS。

## 结果与取舍

证据：`evidence/proposal.json`。验证46/60正确（76.67%），NLL1.14233065，PPL3.13406；bigram NLL1.86946933，PPL6.48485。全部15参数张量发生改变；cache与因果检查通过。42/42请求完成，混合p95 E2E1.37525ms。全部预设toy门槛通过；不是自然语言质量、其他电脑速度或生产尾延迟承诺。

I.11随机权重42次性能记录与本训练后7次运行分开，权重摘要各自保存。checkpoint已保存，但本模块未执行其新进程重载。训练后optimizer仍在进程中，不可由57,728B声称进程内存低于64KiB。

## 可推翻条件和失败预案

质量不过：检查shift/mask/分组切分/优化，再预注册新预算；不可事后降低门槛。速度不过：分解排队与执行，增加计时窗口，保留失败请求；不可删除长尾。容量超额：调整长度或准入，并说明拒绝策略，不能只改报表dtype。更长序列会改变位置约束、KV载荷、prefill计算与等待，全部服务结果需重测。

没有测量：allocator/RSS峰值、GPU allocated/reserved、跨卡通信、网络、官方引擎和真实自然文本质量。单CPU无跨rank通信；多卡扩展必须重新画进程组、通信路径、状态所有权并收集真实trace。GPU是选修扩展，不是本方案核心验收前置条件。
